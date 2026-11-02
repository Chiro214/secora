// backend/src/tests/csrfTest.js — Precision Hardened
// Cross-Site Request Forgery detection
import axios from 'axios';

const CSRF_TOKEN_NAMES = ['csrf', 'xsrf', '_token', 'csrf_token', 'csrfmiddlewaretoken',
    'authenticity_token', '__RequestVerificationToken', 'antiforgery', '_csrf',
    'X-CSRF-Token', 'X-XSRF-Token'];

export async function testCSRF(endpoint, options = {}) {
    const findings = [];
    const timeout = options.timeout || 10000;

    // Only test state-changing methods
    const method = (endpoint.method || 'GET').toUpperCase();
    if (!['POST', 'PUT', 'DELETE', 'PATCH'].includes(method)) return findings;

    // Stateless APIs authenticating strictly via Authorization: Bearer headers cannot be attacked via ambient browser cookie CSRF
    const authHeader = endpoint.headers?.['authorization'] || endpoint.headers?.['Authorization'] || '';
    if (authHeader.toLowerCase().startsWith('bearer ')) {
        return findings;
    }

    try {
        // Step 1: Check root/origin response for session cookies and CSRF tokens
        const pageResp = await axios.get(endpoint.url.replace(/\/api\/.*/, '/'), {
            timeout, validateStatus: () => true
        });

        const rawCookies = pageResp.headers['set-cookie'] || [];
        const hasSessionCookie = rawCookies.some(c => /session|auth|token|jwt|sid/i.test(c));
        const hasSameSiteStrict = rawCookies.some(c => /samesite=strict/i.test(c));
        const hasSameSiteLax = rawCookies.some(c => /samesite=lax/i.test(c));
        
        // If cookies exist and are SameSite=Strict, modern browsers block cross-site request forgery
        if (hasSameSiteStrict) {
            return findings;
        }

        const html = typeof pageResp.data === 'string' ? pageResp.data : '';
        const hasTokenInForm = CSRF_TOKEN_NAMES.some(name =>
            html.toLowerCase().includes(name.toLowerCase())
        );

        // Step 2: Try state-changing request without any CSRF token using standard simple-request form encoding
        let requestConfig = {
            timeout, validateStatus: () => true,
            headers: {
                'Content-Type': 'application/x-www-form-urlencoded',
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)'
            }
        };

        let resp;
        const testData = 'action=update&status=active';

        if (method === 'POST') {
            resp = await axios.post(endpoint.url, testData, requestConfig);
        } else if (method === 'PUT') {
            resp = await axios.put(endpoint.url, testData, requestConfig);
        } else if (method === 'DELETE') {
            resp = await axios.delete(endpoint.url, requestConfig);
        } else {
            resp = await axios.patch(endpoint.url, testData, requestConfig);
        }

        // Must succeed with 2xx status AND must require session cookies
        const accepted = resp.status >= 200 && resp.status < 300;

        // If the request succeeds without a CSRF token AND the site relies on session cookies without SameSite=Strict
        if (accepted && hasSessionCookie && !hasSameSiteStrict) {
            const severity = hasTokenInForm ? 'MEDIUM' : 'HIGH';
            findings.push({
                assetId: endpoint.assetId, endpointId: endpoint.id,
                title: 'Cross-Site Request Forgery (CSRF)',
                description: `${method} ${endpoint.url} processes state-changing requests without CSRF token validation and lacks SameSite=Strict session cookies. An external site can trigger unauthorized actions via the user's active session.`,
                category: 'BROKEN_AUTH', severity, cvss: severity === 'HIGH' ? 6.5 : 4.3,
                owasp: 'A01:2021', cwe: 'CWE-352',
                remediation: 'Implement anti-CSRF synchronizer tokens for all state-changing endpoints. Set SameSite=Strict or SameSite=Lax on authentication cookies. Verify Origin/Referer headers.',
                references: ['https://owasp.org/www-community/attacks/csrf'],
                detectedBy: 'csrf-engine', confidence: 90,
                evidence: [
                    { type: 'REQUEST', title: 'CSRF Probe Request', content: `Method: ${method}\nURL: ${endpoint.url}\nCSRF Token Sent: NONE\nSameSite=Strict Cookie: NO` },
                    { type: 'RESPONSE', title: 'Request Accepted', content: `Status: ${resp.status}\nState-changing request accepted without anti-CSRF token.` }
                ]
            });
        }

        // Step 3: If token exists in HTML, test if it's strictly validated
        if (hasTokenInForm) {
            const modifiedData = 'action=update&csrf_token=TAMPERED_INVALID_TOKEN&_token=TAMPERED';
            try {
                let modResp;
                if (method === 'POST') {
                    modResp = await axios.post(endpoint.url, modifiedData, requestConfig);
                } else {
                    modResp = await axios({ method: method.toLowerCase(), url: endpoint.url, data: modifiedData, ...requestConfig });
                }

                if (modResp.status >= 200 && modResp.status < 300) {
                    findings.push({
                        assetId: endpoint.assetId, endpointId: endpoint.id,
                        title: 'CSRF Token Validation Bypass',
                        description: `${method} ${endpoint.url} contains a CSRF token parameter but accepts requests with an arbitrary/tampered token value.`,
                        category: 'BROKEN_AUTH', severity: 'HIGH', cvss: 6.5,
                        owasp: 'A01:2021', cwe: 'CWE-352',
                        remediation: 'Validate anti-CSRF tokens strictly on the server side against the user\'s current session. Reject requests with missing or invalid tokens.',
                        detectedBy: 'csrf-engine', confidence: 95,
                        evidence: [
                            { type: 'REQUEST', title: 'Tampered Token Probe', content: `Sent tampered CSRF token: TAMPERED_INVALID_TOKEN\nStatus: ${modResp.status} — accepted` },
                            { type: 'RESPONSE', title: 'Token Bypass Confirmed', content: 'Server accepted the state modification despite invalid token signature.' }
                        ]
                    });
                }
            } catch { /* rejected — properly protected */ }
        }
    } catch (err) {
        console.warn(`CSRF test error for ${endpoint.url}: ${err.message}`);
    }
    return findings;
}

export default testCSRF;
