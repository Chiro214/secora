import { createFinding, buildCurl, buildEvidence } from './findingFactory.js';

/**
 * Configuration Audit Module
 *
 * Covers OWASP API Security:
 *   API8:2023 — Security Misconfiguration
 *   API9:2023 — Improper Inventory Management
 *
 * Two-Stage Deterministic Validation:
 *   Stage 1: Probe configuration surfaces (CORS, known paths).
 *   Stage 2: Confirm that the misconfiguration is genuine and exploitable,
 *            not a false positive from generic server behavior.
 */
export class ConfigurationAudit {
    constructor({ queue, baseUrl }) {
        this.queue = queue;
        this.baseUrl = baseUrl.replace(/\/$/, '');
    }

    // ─── CORS Policy Audit ──────────────────────────────────────────────────────

    /**
     * Check for insecure CORS configurations:
     *   - Origin reflection (echoes back whatever Origin is sent)
     *   - Wildcard (*) with Access-Control-Allow-Credentials: true
     *   - Null origin acceptance
     *
     * @param {Array} endpoints - Parsed endpoints (we test a sample).
     * @returns {Array} Array of Finding objects.
     */
    async testCORSPolicy(endpoints) {
        const findings = [];

        // Test a sample of endpoints (first 5 unique paths)
        const uniquePaths = [...new Set(endpoints.map(ep => ep.path))].slice(0, 5);

        const testOrigins = [
            { origin: 'https://evil-attacker.com', name: 'Arbitrary origin reflection' },
            { origin: 'null', name: 'Null origin acceptance' }
        ];

        for (const path of uniquePaths) {
            const url = `${this.baseUrl}${path}`;

            for (const test of testOrigins) {
                let res;
                try {
                    res = await this.queue.add({
                        method: 'OPTIONS', url,
                        headers: {
                            Origin: test.origin,
                            'Access-Control-Request-Method': 'GET'
                        },
                        validateStatus: () => true
                    });
                } catch { continue; }

                const allowOrigin = res.headers?.['access-control-allow-origin'];
                const allowCredentials = res.headers?.['access-control-allow-credentials'];

                // ── Stage 2: Validate genuine misconfiguration ───────────────
                const isReflected = allowOrigin === test.origin;
                const isWildcard = allowOrigin === '*';
                const credsAllowed = allowCredentials === 'true';

                if (isReflected && credsAllowed) {
                    findings.push(createFinding({
                        title: `CORS Misconfiguration — ${test.name} on ${path}`,
                        category: 'API8:2023 Security Misconfiguration',
                        severity: 'HIGH',
                        cvssScore: 8.1,
                        endpoint: path,
                        method: 'OPTIONS',
                        reproductionCurl: buildCurl({
                            method: 'OPTIONS', url,
                            headers: { Origin: test.origin, 'Access-Control-Request-Method': 'GET' }
                        }),
                        evidence: buildEvidence({
                            baselineRequest: { note: 'CORS preflight with arbitrary origin' },
                            baselineResponse: { note: 'Expected: no Access-Control-Allow-Origin or specific allowlist' },
                            auditRequest: { method: 'OPTIONS', url, origin: test.origin },
                            auditResponse: {
                                status: res.status,
                                headers: {
                                    'access-control-allow-origin': allowOrigin,
                                    'access-control-allow-credentials': allowCredentials
                                }
                            },
                            diffSummary: `Server reflects ${test.name} with credentials enabled. This allows cross-origin credential theft from authenticated sessions.`
                        }),
                        remediation: 'Configure CORS with an explicit allowlist of trusted origins. Never reflect arbitrary Origin headers when credentials are enabled. Remove Access-Control-Allow-Credentials: true when using wildcard origins.'
                    }));
                } else if (isWildcard && credsAllowed) {
                    findings.push(createFinding({
                        title: `CORS Misconfiguration — Wildcard with credentials on ${path}`,
                        category: 'API8:2023 Security Misconfiguration',
                        severity: 'HIGH',
                        cvssScore: 7.5,
                        endpoint: path,
                        method: 'OPTIONS',
                        reproductionCurl: buildCurl({
                            method: 'OPTIONS', url,
                            headers: { Origin: 'https://example.com', 'Access-Control-Request-Method': 'GET' }
                        }),
                        evidence: buildEvidence({
                            baselineRequest: { note: 'CORS preflight probe' },
                            baselineResponse: { note: 'Expected: restrictive origin policy' },
                            auditRequest: { method: 'OPTIONS', url },
                            auditResponse: {
                                status: res.status,
                                headers: {
                                    'access-control-allow-origin': allowOrigin,
                                    'access-control-allow-credentials': allowCredentials
                                }
                            },
                            diffSummary: 'Server uses wildcard Access-Control-Allow-Origin: * combined with Allow-Credentials: true. While browsers block this combination, it signals insecure configuration.'
                        }),
                        remediation: 'Replace wildcard origin with an explicit allowlist. Wildcard and credentials are mutually exclusive per the CORS spec.'
                    }));
                }
            }
        }

        return findings;
    }

    // ─── Route Inventory Audit ──────────────────────────────────────────────────

    /**
     * Probe for publicly accessible legacy, staging, and management endpoints
     * that should not be exposed in production.
     *
     * @returns {Array} Array of Finding objects.
     */
    async testRouteInventory() {
        const findings = [];

        const probeTargets = [
            // Legacy API versions
            { path: '/v1/', name: 'Legacy API v1', category: 'API9:2023 Improper Inventory Management', severity: 'MEDIUM', cvss: 5.3 },
            { path: '/api/v1/', name: 'Legacy API v1 (prefixed)', category: 'API9:2023 Improper Inventory Management', severity: 'MEDIUM', cvss: 5.3 },
            // Management / debug endpoints
            { path: '/actuator', name: 'Spring Actuator', category: 'API8:2023 Security Misconfiguration', severity: 'HIGH', cvss: 7.5 },
            { path: '/actuator/health', name: 'Actuator Health', category: 'API8:2023 Security Misconfiguration', severity: 'MEDIUM', cvss: 5.3 },
            { path: '/actuator/env', name: 'Actuator Environment', category: 'API8:2023 Security Misconfiguration', severity: 'CRITICAL', cvss: 9.1 },
            { path: '/.env', name: 'Environment file', category: 'API8:2023 Security Misconfiguration', severity: 'CRITICAL', cvss: 9.8 },
            { path: '/.git/config', name: 'Git configuration', category: 'API8:2023 Security Misconfiguration', severity: 'HIGH', cvss: 7.5 },
            { path: '/.git/HEAD', name: 'Git HEAD reference', category: 'API8:2023 Security Misconfiguration', severity: 'HIGH', cvss: 7.5 },
            { path: '/debug', name: 'Debug endpoint', category: 'API8:2023 Security Misconfiguration', severity: 'HIGH', cvss: 7.5 },
            { path: '/graphql', name: 'GraphQL endpoint', category: 'API9:2023 Improper Inventory Management', severity: 'INFO', cvss: 3.1 },
            { path: '/swagger-ui.html', name: 'Swagger UI', category: 'API9:2023 Improper Inventory Management', severity: 'LOW', cvss: 3.7 },
            { path: '/api-docs', name: 'API documentation', category: 'API9:2023 Improper Inventory Management', severity: 'LOW', cvss: 3.7 },
            { path: '/_debug', name: 'Internal debug', category: 'API8:2023 Security Misconfiguration', severity: 'HIGH', cvss: 7.5 },
            { path: '/status', name: 'Status page', category: 'API9:2023 Improper Inventory Management', severity: 'INFO', cvss: 2.0 },
            { path: '/metrics', name: 'Metrics endpoint', category: 'API8:2023 Security Misconfiguration', severity: 'MEDIUM', cvss: 5.3 },
            { path: '/admin', name: 'Admin panel', category: 'API8:2023 Security Misconfiguration', severity: 'HIGH', cvss: 8.1 },
            { path: '/console', name: 'Console access', category: 'API8:2023 Security Misconfiguration', severity: 'CRITICAL', cvss: 9.1 }
        ];

        for (const target of probeTargets) {
            const url = `${this.baseUrl}${target.path}`;

            let res;
            try {
                res = await this.queue.add({
                    method: 'GET', url,
                    validateStatus: () => true,
                    timeout: 5000
                });
            } catch { continue; }

            // ── Stage 2: Confirm genuine accessibility ───────────────────────
            // A 200 alone isn't enough — verify it's not a catch-all/SPA fallback
            if (res.status >= 200 && res.status < 300) {
                const body = typeof res.data === 'string'
                    ? res.data : JSON.stringify(res.data);

                // Heuristic: skip if this looks like a generic SPA fallback (HTML with
                // standard React/Vue/Angular root element)
                const isSPAFallback = /<div\s+id=["'](root|app|__next)["']/i.test(body);
                if (isSPAFallback && !target.path.includes('api')) continue;

                // Skip very small generic responses that are likely 200 catch-alls
                if (body.length < 5) continue;

                findings.push(createFinding({
                    title: `Exposed Endpoint — ${target.name} at ${target.path}`,
                    category: target.category,
                    severity: target.severity,
                    cvssScore: target.cvss,
                    endpoint: target.path,
                    method: 'GET',
                    reproductionCurl: buildCurl({ method: 'GET', url }),
                    evidence: buildEvidence({
                        baselineRequest: { note: 'Route inventory probe — no authentication used' },
                        baselineResponse: { note: 'Expected: 404 Not Found or 403 Forbidden' },
                        auditRequest: { method: 'GET', url },
                        auditResponse: { status: res.status, bodyLength: body.length, body: body.substring(0, 300) },
                        diffSummary: `${target.name} is publicly accessible at ${target.path} and returned ${res.status} with ${body.length} bytes of content.`
                    }),
                    remediation: target.path.includes('.git') || target.path.includes('.env')
                        ? 'Block access to sensitive files at the reverse proxy / web server level. Add rules to nginx/Apache/CDN to deny requests to dotfiles and version control directories.'
                        : target.path.includes('actuator') || target.path.includes('metrics')
                            ? 'Disable management endpoints in production or restrict access to internal networks only. Use Spring Security or equivalent to protect actuator endpoints.'
                            : 'Remove or restrict access to non-production endpoints before deployment. Maintain an accurate API inventory and decommission legacy versions.'
                }));
            }
        }

        return findings;
    }
}
