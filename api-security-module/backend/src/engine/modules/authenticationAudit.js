import { createFinding, buildCurl, buildEvidence } from './findingFactory.js';

/**
 * Authentication Audit Module
 *
 * Covers OWASP API Security:
 *   API2:2023 — Broken Authentication
 *
 * Two-Stage Deterministic Validation:
 *   Stage 1: Forge or manipulate tokens and submit to the target.
 *   Stage 2: Compare response against the expected 401 baseline to confirm
 *            that the server actually accepted the forged credential.
 */
export class AuthenticationAudit {
    /**
     * @param {object} options
     * @param {object} options.queue      - AdaptiveQueue instance.
     * @param {object} options.session    - SessionManager instance.
     * @param {string} options.baseUrl    - Base URL of the target API.
     */
    constructor({ queue, session, baseUrl }) {
        this.queue = queue;
        this.session = session;
        this.baseUrl = baseUrl.replace(/\/$/, '');
    }

    // ─── Token Integrity & Specification ────────────────────────────────────────

    /**
     * Verify that the server rejects tokens with manipulated headers/payloads.
     *
     * Test cases:
     *   1. alg: none — unsigned token
     *   2. Algorithm confusion (RS256 → HS256 key confusion)
     *   3. Expired token (exp in the past)
     *   4. Structurally invalid token (malformed segments)
     *
     * @param {string} protectedEndpoint - An endpoint that requires valid auth (e.g. /api/me).
     * @returns {Array} Array of Finding objects.
     */
    async testTokenIntegrity(protectedEndpoint) {
        const findings = [];
        const url = `${this.baseUrl}${protectedEndpoint}`;

        // ── Stage 1 baseline: confirm endpoint rejects unauthenticated ───────
        let baselineRes;
        try {
            baselineRes = await this.queue.add({
                method: 'GET', url,
                validateStatus: () => true
            });
        } catch { return findings; }

        // If the endpoint is publicly accessible, token tests are moot
        if (baselineRes.status >= 200 && baselineRes.status < 300) {
            return findings;
        }

        const testVectors = this._buildTokenVectors();

        for (const vector of testVectors) {
            let auditRes;
            try {
                auditRes = await this.queue.add({
                    method: 'GET', url,
                    headers: { Authorization: `Bearer ${vector.token}` },
                    validateStatus: () => true
                });
            } catch { continue; }

            // ── Stage 2: Differential — server should return 401/403 ─────────
            if (auditRes.status >= 200 && auditRes.status < 300) {
                const auditBody = typeof auditRes.data === 'string'
                    ? auditRes.data : JSON.stringify(auditRes.data);

                findings.push(createFinding({
                    title: `Token Integrity Bypass — ${vector.name}`,
                    category: 'API2:2023 Broken Authentication',
                    severity: vector.severity,
                    cvssScore: vector.cvss,
                    endpoint: protectedEndpoint,
                    method: 'GET',
                    reproductionCurl: buildCurl({
                        method: 'GET', url,
                        headers: { Authorization: `Bearer ${vector.token}` }
                    }),
                    evidence: buildEvidence({
                        baselineRequest: { method: 'GET', url, role: 'UNAUTHENTICATED' },
                        baselineResponse: { status: baselineRes.status },
                        auditRequest: { method: 'GET', url, tokenType: vector.name },
                        auditResponse: { status: auditRes.status, body: auditBody.substring(0, 500) },
                        diffSummary: `Server accepted a ${vector.name} token and returned ${auditRes.status}. Expected 401 or 403.`
                    }),
                    remediation: vector.remediation
                }));
            }
        }

        return findings;
    }

    // ─── Session Revocation ─────────────────────────────────────────────────────

    /**
     * Verify that tokens become unusable after logout or credential reset.
     *
     * @param {string} protectedEndpoint - Endpoint requiring valid auth.
     * @param {string} logoutEndpoint    - Logout/revocation endpoint (e.g. /api/auth/logout).
     * @returns {Array} Array of Finding objects.
     */
    async testSessionRevocation(protectedEndpoint, logoutEndpoint) {
        const findings = [];
        const protectedUrl = `${this.baseUrl}${protectedEndpoint}`;
        const logoutUrl = `${this.baseUrl}${logoutEndpoint}`;
        const tokenA = this.session.getToken('USER_A');

        if (!tokenA) return findings;

        // ── Stage 1: Confirm token works before revocation ───────────────────
        let preLogoutRes;
        try {
            preLogoutRes = await this.queue.add({
                method: 'GET', url: protectedUrl,
                headers: { Authorization: `Bearer ${tokenA}` },
                validateStatus: () => true
            });
        } catch { return findings; }

        if (preLogoutRes.status < 200 || preLogoutRes.status >= 300) {
            return findings; // Token was already invalid
        }

        // ── Invoke logout ────────────────────────────────────────────────────
        try {
            await this.queue.add({
                method: 'POST', url: logoutUrl,
                headers: { Authorization: `Bearer ${tokenA}` },
                validateStatus: () => true
            });
        } catch { return findings; }

        // ── Stage 2: Attempt to reuse the revoked token ──────────────────────
        let postLogoutRes;
        try {
            postLogoutRes = await this.queue.add({
                method: 'GET', url: protectedUrl,
                headers: { Authorization: `Bearer ${tokenA}` },
                validateStatus: () => true
            });
        } catch { return findings; }

        // If the old token still grants access, session was not properly revoked
        if (postLogoutRes.status >= 200 && postLogoutRes.status < 300) {
            const postBody = typeof postLogoutRes.data === 'string'
                ? postLogoutRes.data : JSON.stringify(postLogoutRes.data);

            findings.push(createFinding({
                title: 'Session Revocation Failure — Token usable after logout',
                category: 'API2:2023 Broken Authentication',
                severity: 'HIGH',
                cvssScore: 7.4,
                endpoint: protectedEndpoint,
                method: 'GET',
                reproductionCurl: buildCurl({
                    method: 'GET', url: protectedUrl,
                    headers: { Authorization: `Bearer <REVOKED_TOKEN>` }
                }),
                evidence: buildEvidence({
                    baselineRequest: { method: 'GET', url: protectedUrl, note: 'Pre-logout — token valid' },
                    baselineResponse: { status: preLogoutRes.status },
                    auditRequest: { method: 'GET', url: protectedUrl, note: 'Post-logout — reusing same token' },
                    auditResponse: { status: postLogoutRes.status, body: postBody.substring(0, 500) },
                    diffSummary: 'Access token remained usable after invoking the logout endpoint. The server did not invalidate the session.'
                }),
                remediation: 'Implement server-side token revocation. Maintain a blocklist or use short-lived tokens with refresh rotation. Invalidate all active sessions on logout and credential changes.'
            }));
        }

        return findings;
    }

    // ─── Private: Token Vector Builder ──────────────────────────────────────────

    _buildTokenVectors() {
        // Base64url helper
        const b64url = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');

        const now = Math.floor(Date.now() / 1000);

        return [
            {
                name: 'alg:none unsigned token',
                token: `${b64url({ alg: 'none', typ: 'JWT' })}.${b64url({ sub: '1', iat: now, exp: now + 3600 })}.`,
                severity: 'CRITICAL',
                cvss: 9.8,
                remediation: 'Reject tokens with alg:none. Validate the algorithm header matches the server-configured signing algorithm. Use a strict allowlist of accepted algorithms.'
            },
            {
                name: 'Algorithm confusion (HS256 with empty secret)',
                token: `${b64url({ alg: 'HS256', typ: 'JWT' })}.${b64url({ sub: '1', iat: now, exp: now + 3600 })}.${b64url('invalid-sig')}`,
                severity: 'CRITICAL',
                cvss: 9.1,
                remediation: 'Configure the JWT library to enforce a specific algorithm. Never allow the token header to dictate signing verification. Use RS256 with proper key management when asymmetric verification is needed.'
            },
            {
                name: 'Expired token (exp in the past)',
                token: `${b64url({ alg: 'HS256', typ: 'JWT' })}.${b64url({ sub: '1', iat: now - 7200, exp: now - 3600 })}.${b64url('sig')}`,
                severity: 'HIGH',
                cvss: 7.5,
                remediation: 'Validate the exp claim on every request. Reject tokens whose expiration timestamp is in the past. Configure a reasonable clock skew tolerance (e.g. 30 seconds).'
            },
            {
                name: 'Structurally invalid token (malformed)',
                token: 'not.a.valid.jwt.at.all',
                severity: 'MEDIUM',
                cvss: 5.3,
                remediation: 'Validate JWT structure before processing. Ensure the token contains exactly three base64url-encoded segments separated by dots. Return 401 for malformed tokens.'
            }
        ];
    }
}
