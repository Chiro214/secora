import { createFinding, buildCurl, buildEvidence } from './findingFactory.js';

/**
 * Authorization Audit Module
 *
 * Covers OWASP API Security:
 *   API1:2023 — Broken Object-Level Authorization (BOLA / IDOR)
 *   API5:2023 — Broken Function-Level Authorization (BFLA)
 *   API3:2023 — Broken Object Property Level Authorization (BOPLA / Mass Assignment)
 *
 * Two-Stage Deterministic Validation:
 *   Stage 1: Execute requests with the appropriate session context.
 *   Stage 2: Differential analysis against baseline to confirm genuine policy violations.
 */
export class AuthorizationAudit {
    /**
     * @param {object} options
     * @param {object} options.queue        - AdaptiveQueue instance for dispatching HTTP requests.
     * @param {object} options.session      - SessionManager instance for multi-tenant auth contexts.
     * @param {string} options.baseUrl      - Base URL of the target API (e.g. https://api.example.com).
     */
    constructor({ queue, session, baseUrl }) {
        this.queue = queue;
        this.session = session;
        this.baseUrl = baseUrl.replace(/\/$/, '');
    }

    // ─── BOLA / IDOR ───────────────────────────────────────────────────────────

    /**
     * Test object-level authorization by requesting resources owned by User A
     * using User B's credentials.
     *
     * @param {Array} endpoints - Parsed endpoint objects from parser.js that contain
     *                            path parameters (e.g. /users/{id}, /orders/{orderId}).
     * @param {object} resourceMap - Map of path → sample resource IDs belonging to User A.
     *                               e.g. { '/users/{id}': '42', '/orders/{orderId}': 'ord-99' }
     * @returns {Array} Array of Finding objects.
     */
    async testBOLA(endpoints, resourceMap) {
        const findings = [];

        // Filter to endpoints that have path parameters (resource identifiers)
        const paramEndpoints = endpoints.filter(ep =>
            ep.path.includes('{') && ep.method === 'GET'
        );

        for (const ep of paramEndpoints) {
            const resourceId = resourceMap[ep.path];
            if (!resourceId) continue;

            const resolvedPath = ep.path.replace(/\{[^}]+\}/, resourceId);
            const url = `${this.baseUrl}${resolvedPath}`;

            // ── Stage 1: Baseline — User A fetches their own resource ────────
            const tokenA = this.session.getToken('USER_A');
            let baselineRes;
            try {
                baselineRes = await this.queue.add({
                    method: 'GET',
                    url,
                    headers: { Authorization: `Bearer ${tokenA}` },
                    validateStatus: () => true
                });
            } catch {
                continue; // Network error, skip
            }

            // If User A cannot access their own resource, skip (no valid baseline)
            if (baselineRes.status !== 200) continue;

            // ── Stage 2: Audit — User B attempts to access User A's resource ─
            const tokenB = this.session.getToken('USER_B');
            let auditRes;
            try {
                auditRes = await this.queue.add({
                    method: 'GET',
                    url,
                    headers: { Authorization: `Bearer ${tokenB}` },
                    validateStatus: () => true
                });
            } catch {
                continue;
            }

            // Differential analysis: genuine BOLA requires 200 AND matching data
            if (auditRes.status === 200) {
                const baselineBody = typeof baselineRes.data === 'string'
                    ? baselineRes.data : JSON.stringify(baselineRes.data);
                const auditBody = typeof auditRes.data === 'string'
                    ? auditRes.data : JSON.stringify(auditRes.data);

                // Verify actual data exposure, not just a generic 200
                const hasDataOverlap = this._detectDataOverlap(baselineRes.data, auditRes.data);

                if (hasDataOverlap) {
                    findings.push(createFinding({
                        title: `BOLA — Cross-tenant data exposure on ${ep.path}`,
                        category: 'API1:2023 Broken Object Level Authorization',
                        severity: 'CRITICAL',
                        cvssScore: 9.1,
                        endpoint: ep.path,
                        method: 'GET',
                        parameter: ep.path.match(/\{([^}]+)\}/)?.[1],
                        reproductionCurl: buildCurl({
                            method: 'GET', url,
                            headers: { Authorization: `Bearer <USER_B_TOKEN>` }
                        }),
                        evidence: buildEvidence({
                            baselineRequest: { method: 'GET', url, role: 'USER_A' },
                            baselineResponse: { status: baselineRes.status, body: baselineBody.substring(0, 500) },
                            auditRequest: { method: 'GET', url, role: 'USER_B' },
                            auditResponse: { status: auditRes.status, body: auditBody.substring(0, 500) },
                            diffSummary: 'User B received a 200 OK with data matching User A\'s private resource.'
                        }),
                        remediation: 'Enforce object-level authorization checks on every data access. Validate that the authenticated user owns or has explicit permission to the requested resource ID before returning data.'
                    }));
                }
            }
        }

        return findings;
    }

    // ─── BFLA ───────────────────────────────────────────────────────────────────

    /**
     * Test function-level authorization by invoking admin/privileged routes
     * with low-privilege and unauthenticated contexts.
     *
     * @param {Array} endpoints - Parsed endpoint objects from parser.js.
     * @param {Array} adminPaths - List of path prefixes considered admin (e.g. ['/admin', '/internal']).
     * @returns {Array} Array of Finding objects.
     */
    async testBFLA(endpoints, adminPaths = ['/admin', '/internal', '/manage', '/system']) {
        const findings = [];

        const privilegedEndpoints = endpoints.filter(ep =>
            adminPaths.some(prefix => ep.path.toLowerCase().startsWith(prefix))
        );

        for (const ep of privilegedEndpoints) {
            const url = `${this.baseUrl}${ep.path}`;

            // ── Stage 1: Baseline — confirm admin route works for USER_A ─────
            const tokenA = this.session.getToken('USER_A');
            let baselineRes;
            try {
                baselineRes = await this.queue.add({
                    method: ep.method, url,
                    headers: { Authorization: `Bearer ${tokenA}` },
                    validateStatus: () => true
                });
            } catch { continue; }

            // We need the baseline to succeed (200-299) for the test to be meaningful
            if (baselineRes.status >= 300) continue;

            // ── Stage 2: Audit — attempt with USER_B (low privilege) ─────────
            const tokenB = this.session.getToken('USER_B');
            for (const { role, token } of [
                { role: 'USER_B', token: tokenB },
                { role: 'UNAUTHENTICATED', token: null }
            ]) {
                let auditRes;
                const headers = token ? { Authorization: `Bearer ${token}` } : {};
                try {
                    auditRes = await this.queue.add({
                        method: ep.method, url, headers,
                        validateStatus: () => true
                    });
                } catch { continue; }

                // Genuine BFLA: low-priv or unauthed user gets a success response
                if (auditRes.status >= 200 && auditRes.status < 300) {
                    const auditBody = typeof auditRes.data === 'string'
                        ? auditRes.data : JSON.stringify(auditRes.data);

                    findings.push(createFinding({
                        title: `BFLA — Privileged route ${ep.path} accessible as ${role}`,
                        category: 'API5:2023 Broken Function Level Authorization',
                        severity: role === 'UNAUTHENTICATED' ? 'CRITICAL' : 'HIGH',
                        cvssScore: role === 'UNAUTHENTICATED' ? 9.8 : 8.1,
                        endpoint: ep.path,
                        method: ep.method,
                        reproductionCurl: buildCurl({ method: ep.method, url, headers }),
                        evidence: buildEvidence({
                            baselineRequest: { method: ep.method, url, role: 'USER_A' },
                            baselineResponse: { status: baselineRes.status },
                            auditRequest: { method: ep.method, url, role },
                            auditResponse: { status: auditRes.status, body: auditBody.substring(0, 500) },
                            diffSummary: `${role} received ${auditRes.status} on a privileged endpoint that should require admin access.`
                        }),
                        remediation: 'Implement role-based access control (RBAC). Deny access to administrative endpoints for non-privileged users and unauthenticated requests. Return 401 or 403 accordingly.'
                    }));
                }
            }
        }

        return findings;
    }

    // ─── BOPLA / Mass Assignment ────────────────────────────────────────────────

    /**
     * Test property-level binding by injecting elevated fields into PUT/PATCH/POST
     * payloads and verifying whether they persist server-side.
     *
     * @param {Array} endpoints - Parsed endpoint objects from parser.js.
     * @param {object} resourceMap - Map of path → sample resource IDs for GET verification.
     * @param {Array} elevatedFields - Fields to inject (default: common privilege fields).
     * @returns {Array} Array of Finding objects.
     */
    async testBOPLA(endpoints, resourceMap, elevatedFields = ['is_admin', 'role', 'tier', 'verified', 'permissions']) {
        const findings = [];

        const writableEndpoints = endpoints.filter(ep =>
            ['PUT', 'PATCH', 'POST'].includes(ep.method) && ep.requestBody
        );

        for (const ep of writableEndpoints) {
            const resolvedPath = ep.path.replace(/\{[^}]+\}/, resourceMap[ep.path] || '1');
            const url = `${this.baseUrl}${resolvedPath}`;
            const tokenA = this.session.getToken('USER_A');

            // ── Stage 1: Read current entity state ───────────────────────────
            const getPath = ep.path.replace(/\{[^}]+\}/, resourceMap[ep.path] || '1');
            const getUrl = `${this.baseUrl}${getPath}`;
            let beforeRes;
            try {
                beforeRes = await this.queue.add({
                    method: 'GET', url: getUrl,
                    headers: { Authorization: `Bearer ${tokenA}` },
                    validateStatus: () => true
                });
            } catch { continue; }

            if (beforeRes.status !== 200) continue;

            // Build injection payload from elevated fields
            const injectionPayload = {};
            for (const field of elevatedFields) {
                injectionPayload[field] = field === 'role' ? 'superadmin' : true;
            }

            // ── Stage 1 (cont.): Submit PATCH/PUT with injected fields ───────
            let writeRes;
            try {
                writeRes = await this.queue.add({
                    method: ep.method, url,
                    headers: {
                        Authorization: `Bearer ${tokenA}`,
                        'Content-Type': 'application/json'
                    },
                    data: injectionPayload,
                    validateStatus: () => true
                });
            } catch { continue; }

            // ── Stage 2: Verify whether fields persisted ─────────────────────
            let afterRes;
            try {
                afterRes = await this.queue.add({
                    method: 'GET', url: getUrl,
                    headers: { Authorization: `Bearer ${tokenA}` },
                    validateStatus: () => true
                });
            } catch { continue; }

            if (afterRes.status !== 200) continue;

            const persistedFields = this._detectPersistedFields(
                beforeRes.data, afterRes.data, elevatedFields
            );

            if (persistedFields.length > 0) {
                findings.push(createFinding({
                    title: `Mass Assignment — Elevated fields persisted on ${ep.path}`,
                    category: 'API3:2023 Broken Object Property Level Authorization',
                    severity: 'HIGH',
                    cvssScore: 8.6,
                    endpoint: ep.path,
                    method: ep.method,
                    parameter: persistedFields.join(', '),
                    reproductionCurl: buildCurl({
                        method: ep.method, url,
                        headers: { Authorization: `Bearer <USER_A_TOKEN>`, 'Content-Type': 'application/json' },
                        body: injectionPayload
                    }),
                    evidence: buildEvidence({
                        baselineRequest: { method: 'GET', url: getUrl, role: 'USER_A', note: 'Entity state before injection' },
                        baselineResponse: { status: beforeRes.status, body: JSON.stringify(beforeRes.data).substring(0, 500) },
                        auditRequest: { method: ep.method, url, role: 'USER_A', body: injectionPayload },
                        auditResponse: { status: afterRes.status, body: JSON.stringify(afterRes.data).substring(0, 500) },
                        diffSummary: `Fields [${persistedFields.join(', ')}] were injected via ${ep.method} and persisted in the entity state. Server-side allowlisting did not reject these properties.`
                    }),
                    remediation: 'Implement strict server-side property allowlisting. Only explicitly permitted fields should be accepted in write operations. Use DTOs or schema validation to reject unexpected properties like role, is_admin, verified, etc.'
                }));
            }
        }

        return findings;
    }

    // ─── Helpers ────────────────────────────────────────────────────────────────

    /**
     * Detect whether two response bodies contain overlapping sensitive data,
     * beyond just both returning 200 OK.
     */
    _detectDataOverlap(baselineData, auditData) {
        if (!baselineData || !auditData) return false;

        const baseStr = typeof baselineData === 'string' ? baselineData : JSON.stringify(baselineData);
        const auditStr = typeof auditData === 'string' ? auditData : JSON.stringify(auditData);

        // Simple heuristic: if the audit response contains at least 60% of the baseline
        // content tokens, there's likely genuine data leakage rather than a generic message.
        const baseTokens = new Set(baseStr.match(/\b\w{4,}\b/g) || []);
        const auditTokens = new Set(auditStr.match(/\b\w{4,}\b/g) || []);

        if (baseTokens.size === 0) return false;

        let overlap = 0;
        for (const token of baseTokens) {
            if (auditTokens.has(token)) overlap++;
        }

        return (overlap / baseTokens.size) >= 0.6;
    }

    /**
     * Compare entity state before and after injection to find persisted elevated fields.
     */
    _detectPersistedFields(beforeData, afterData, elevatedFields) {
        if (!beforeData || !afterData) return [];
        const before = typeof beforeData === 'object' ? beforeData : {};
        const after = typeof afterData === 'object' ? afterData : {};

        const persisted = [];
        for (const field of elevatedFields) {
            const hadBefore = before[field] !== undefined;
            const hasAfter = after[field] !== undefined;

            if (!hadBefore && hasAfter) {
                // Field appeared after injection
                persisted.push(field);
            } else if (hadBefore && hasAfter && before[field] !== after[field]) {
                // Field value changed to injected value
                persisted.push(field);
            }
        }
        return persisted;
    }
}
