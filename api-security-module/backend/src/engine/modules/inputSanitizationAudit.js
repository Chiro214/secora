import { createFinding, buildCurl, buildEvidence } from './findingFactory.js';

/**
 * Input Sanitization Audit Module
 *
 * Covers OWASP API Security:
 *   API8:2023 — Security Misconfiguration (input handling)
 *   API10:2023 — Unsafe Consumption of APIs
 *
 * Two-Stage Deterministic Validation:
 *   Stage 1: Send structured malicious/boundary inputs.
 *   Stage 2: Differential analysis — compare response against a known-good baseline
 *            to confirm actual server-side processing failures.
 */
export class InputSanitizationAudit {
    constructor({ queue, session, baseUrl }) {
        this.queue = queue;
        this.session = session;
        this.baseUrl = baseUrl.replace(/\/$/, '');
    }

    // ─── Structured Input Validation ────────────────────────────────────────────

    /**
     * Test endpoints with boundary inputs, nested object depth,
     * type mismatches, and negative schema structures.
     *
     * @param {Array} endpoints - Parsed endpoints from parser.js.
     * @returns {Array} Array of Finding objects.
     */
    async testStructuredInputValidation(endpoints) {
        const findings = [];
        const tokenA = this.session.getToken('USER_A');

        const writableEndpoints = endpoints.filter(ep =>
            ['POST', 'PUT', 'PATCH'].includes(ep.method) && ep.requestBody
        );

        for (const ep of writableEndpoints) {
            const url = `${this.baseUrl}${ep.path}`;
            const headers = {
                'Content-Type': 'application/json',
                ...(tokenA ? { Authorization: `Bearer ${tokenA}` } : {})
            };

            // ── Stage 1 Baseline: send a valid empty object ──────────────────
            let baselineRes;
            try {
                baselineRes = await this.queue.add({
                    method: ep.method, url, headers,
                    data: {},
                    validateStatus: () => true
                });
            } catch { continue; }

            const vectors = this._buildInputVectors();

            for (const vector of vectors) {
                let auditRes;
                try {
                    auditRes = await this.queue.add({
                        method: ep.method, url, headers,
                        data: vector.payload,
                        validateStatus: () => true
                    });
                } catch { continue; }

                // ── Stage 2: Differential analysis ───────────────────────────
                const isUnhandled = this._isUnhandledError(auditRes);
                const accepted = auditRes.status >= 200 && auditRes.status < 300;

                if (isUnhandled || (accepted && vector.shouldReject)) {
                    const auditBody = typeof auditRes.data === 'string'
                        ? auditRes.data : JSON.stringify(auditRes.data);

                    findings.push(createFinding({
                        title: `Input Validation Failure — ${vector.name} on ${ep.path}`,
                        category: 'API8:2023 Security Misconfiguration',
                        severity: isUnhandled ? 'MEDIUM' : 'LOW',
                        cvssScore: isUnhandled ? 5.3 : 3.7,
                        endpoint: ep.path,
                        method: ep.method,
                        reproductionCurl: buildCurl({ method: ep.method, url, headers, body: vector.payload }),
                        evidence: buildEvidence({
                            baselineRequest: { method: ep.method, url, body: {} },
                            baselineResponse: { status: baselineRes.status },
                            auditRequest: { method: ep.method, url, vectorName: vector.name },
                            auditResponse: { status: auditRes.status, body: auditBody.substring(0, 500) },
                            diffSummary: isUnhandled
                                ? `Server returned an unhandled error (${auditRes.status}) instead of a clean 400 validation response.`
                                : `Server accepted ${vector.name} input that should have been rejected by schema validation.`
                        }),
                        remediation: 'Implement strict schema validation on all inputs. Use a validation library (e.g. Joi, Zod, ajv) to enforce expected types, max depths, and field constraints. Return clean 400 responses for invalid inputs.'
                    }));
                }
            }
        }

        return findings;
    }

    // ─── Server-Side Sanitization (NoSQL Operator Injection) ────────────────────

    /**
     * Check whether endpoints process database query operators, structured query
     * strings, and template variables without sanitization.
     *
     * @param {Array} endpoints - Parsed endpoints.
     * @returns {Array} Array of Finding objects.
     */
    async testServerSideSanitization(endpoints) {
        const findings = [];
        const tokenA = this.session.getToken('USER_A');

        // Test GET endpoints with query parameters
        const queryEndpoints = endpoints.filter(ep =>
            ep.method === 'GET' && ep.parameters?.some(p => p.in === 'query')
        );

        const operatorPayloads = [
            { name: 'NoSQL $gt operator', key: '$gt', value: '' },
            { name: 'NoSQL $ne operator', key: '$ne', value: '' },
            { name: 'NoSQL $regex operator', key: '$regex', value: '.*' },
            { name: 'Template variable', key: '{{constructor}}', value: '' }
        ];

        for (const ep of queryEndpoints) {
            const baseUrl = `${this.baseUrl}${ep.path}`;
            const headers = tokenA ? { Authorization: `Bearer ${tokenA}` } : {};

            // ── Stage 1 Baseline ─────────────────────────────────────────────
            let baselineRes;
            try {
                baselineRes = await this.queue.add({
                    method: 'GET', url: baseUrl, headers,
                    validateStatus: () => true
                });
            } catch { continue; }

            for (const op of operatorPayloads) {
                const param = ep.parameters[0];
                const testUrl = `${baseUrl}?${param.name}[${op.key}]=${op.value}`;

                let auditRes;
                try {
                    auditRes = await this.queue.add({
                        method: 'GET', url: testUrl, headers,
                        validateStatus: () => true
                    });
                } catch { continue; }

                // ── Stage 2: Compare response size/shape against baseline ─────
                const baselineBody = typeof baselineRes.data === 'string'
                    ? baselineRes.data : JSON.stringify(baselineRes.data);
                const auditBody = typeof auditRes.data === 'string'
                    ? auditRes.data : JSON.stringify(auditRes.data);

                // If operator injection returned more data than normal, it may have
                // bypassed filtering
                const sizeDiff = auditBody.length - baselineBody.length;
                const isAnomalous = auditRes.status === 200 && sizeDiff > baselineBody.length * 0.5;

                if (isAnomalous) {
                    findings.push(createFinding({
                        title: `Server-Side Injection — ${op.name} on ${ep.path}`,
                        category: 'API10:2023 Unsafe Consumption of APIs',
                        severity: 'HIGH',
                        cvssScore: 8.1,
                        endpoint: ep.path,
                        method: 'GET',
                        parameter: param.name,
                        reproductionCurl: buildCurl({ method: 'GET', url: testUrl, headers }),
                        evidence: buildEvidence({
                            baselineRequest: { method: 'GET', url: baseUrl },
                            baselineResponse: { status: baselineRes.status, bodyLength: baselineBody.length },
                            auditRequest: { method: 'GET', url: testUrl },
                            auditResponse: { status: auditRes.status, bodyLength: auditBody.length },
                            diffSummary: `Operator injection via ${op.name} returned ${auditBody.length} bytes vs baseline ${baselineBody.length} bytes (${sizeDiff > 0 ? '+' : ''}${sizeDiff}). Possible query filter bypass.`
                        }),
                        remediation: 'Sanitize all query parameters before database consumption. Strip MongoDB-style operators ($gt, $ne, $regex, etc.) from user input. Use parameterized queries and validate input types strictly.'
                    }));
                }
            }
        }

        return findings;
    }

    // ─── Information Disclosure ──────────────────────────────────────────────────

    /**
     * Inspect error responses for verbose output, stack traces, and framework metadata.
     *
     * @param {Array} endpoints - Parsed endpoints.
     * @returns {Array} Array of Finding objects.
     */
    async testInformationDisclosure(endpoints) {
        const findings = [];

        // Use a subset of endpoints and trigger errors intentionally
        const sampleEndpoints = endpoints.slice(0, 10);

        const errorTriggers = [
            { name: 'Malformed JSON body', method: 'POST', body: '{"broken json', contentType: 'application/json' },
            { name: 'Oversized Content-Length', method: 'GET', headers: { 'Content-Length': '999999999' } },
            { name: 'Invalid Content-Type', method: 'POST', body: 'test', contentType: 'application/xml' }
        ];

        const disclosurePatterns = [
            { pattern: /at\s+\S+\s+\(.*:\d+:\d+\)/i, name: 'Stack trace' },
            { pattern: /TypeError|ReferenceError|SyntaxError/i, name: 'Unhandled exception type' },
            { pattern: /ECONNREFUSED|ENOTFOUND/i, name: 'Internal network error' },
            { pattern: /password|secret|api[_-]?key/i, name: 'Credential exposure' },
            { pattern: /sequelize|prisma|mongoose|mongodb|postgres/i, name: 'Database framework metadata' },
            { pattern: /express|koa|fastify|django|flask|spring/i, name: 'Web framework metadata' },
            { pattern: /SELECT\s+.+\s+FROM|INSERT\s+INTO/i, name: 'SQL query disclosure' }
        ];

        for (const ep of sampleEndpoints) {
            const url = `${this.baseUrl}${ep.path}`;

            for (const trigger of errorTriggers) {
                let auditRes;
                try {
                    const config = {
                        method: trigger.method, url,
                        headers: { ...(trigger.contentType ? { 'Content-Type': trigger.contentType } : {}), ...(trigger.headers || {}) },
                        validateStatus: () => true
                    };
                    if (trigger.body) config.data = trigger.body;

                    auditRes = await this.queue.add(config);
                } catch { continue; }

                if (auditRes.status >= 400) {
                    const body = typeof auditRes.data === 'string'
                        ? auditRes.data : JSON.stringify(auditRes.data);

                    for (const dp of disclosurePatterns) {
                        if (dp.pattern.test(body)) {
                            findings.push(createFinding({
                                title: `Information Disclosure — ${dp.name} on ${ep.path}`,
                                category: 'API8:2023 Security Misconfiguration',
                                severity: dp.name.includes('Credential') ? 'HIGH' : 'MEDIUM',
                                cvssScore: dp.name.includes('Credential') ? 7.5 : 5.3,
                                endpoint: ep.path,
                                method: trigger.method,
                                reproductionCurl: buildCurl({
                                    method: trigger.method, url,
                                    headers: { ...(trigger.contentType ? { 'Content-Type': trigger.contentType } : {}) },
                                    body: trigger.body
                                }),
                                evidence: buildEvidence({
                                    baselineRequest: { note: 'Intentionally malformed request to trigger error handling' },
                                    baselineResponse: { note: 'Expected: clean error message without internal details' },
                                    auditRequest: { method: trigger.method, url, trigger: trigger.name },
                                    auditResponse: { status: auditRes.status, body: body.substring(0, 500) },
                                    diffSummary: `Error response contained ${dp.name}. Internal implementation details are being leaked to the client.`
                                }),
                                remediation: 'Configure error handling middleware to return generic error messages in production. Suppress stack traces, framework versions, database metadata, and internal paths. Log detailed errors server-side only.'
                            }));
                            break; // One finding per trigger per endpoint
                        }
                    }
                }
            }
        }

        return findings;
    }

    // ─── Helpers ────────────────────────────────────────────────────────────────

    _buildInputVectors() {
        return [
            {
                name: 'Deeply nested object (depth 50)',
                shouldReject: true,
                payload: this._buildNestedObject(50)
            },
            {
                name: 'Array type where object expected',
                shouldReject: true,
                payload: [1, 2, 3]
            },
            {
                name: 'Numeric string where number expected',
                shouldReject: false,
                payload: { id: '99999999999999999999' }
            },
            {
                name: 'Empty object',
                shouldReject: false,
                payload: {}
            },
            {
                name: 'Null values in all fields',
                shouldReject: true,
                payload: { name: null, email: null, id: null }
            },
            {
                name: 'Oversized string value (100KB)',
                shouldReject: true,
                payload: { data: 'A'.repeat(102400) }
            }
        ];
    }

    _buildNestedObject(depth) {
        let obj = { value: 'leaf' };
        for (let i = 0; i < depth; i++) {
            obj = { nested: obj };
        }
        return obj;
    }

    _isUnhandledError(response) {
        // A 500 with a stack trace or framework error is unhandled
        if (response.status >= 500) return true;
        const body = typeof response.data === 'string'
            ? response.data : JSON.stringify(response.data || '');
        return /stack|trace|internal server error|ECONNREFUSED/i.test(body);
    }
}
