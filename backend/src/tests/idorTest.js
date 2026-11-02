// backend/src/tests/idorTest.js — Precision Hardened
// Insecure Direct Object Reference (IDOR / BOLA) detection
import axios from 'axios';

const ID_PATTERNS = [
    /\/(\d+)(?:\/|$|\?)/,                    // numeric: /users/123
    /\/([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})(?:\/|$|\?)/i, // UUID
    /[?&]id=(\d+)/i,                          // ?id=123
    /[?&]user_?id=(\d+)/i,                    // ?userId=123
    /[?&]account_?id=(\d+)/i                  // ?accountId=123
];

export async function testIDOR(endpoint, options = {}) {
    const findings = [];
    const timeout = options.timeout || 10000;
    const accounts = options.accounts || null; // { primary: { headers }, secondary: { headers } }

    if (!accounts) return findings; // True IDOR requires multi-account credentials

    const url = endpoint.url;

    // Test API Versioning IDOR
    const versionMatch = url.match(/\/v(\d+)\//i);
    if (versionMatch) {
        const originalVersion = versionMatch[0]; // e.g., /v2/
        const versionsToTest = ['/v1/', '/v2/', '/v3/', '/beta/', '/v1.0/', '/v2.0/'];
        
        for (const v of versionsToTest) {
            if (v.toLowerCase() === originalVersion.toLowerCase()) continue;
            
            const testUrl = url.replace(originalVersion, v);
            try {
                const resp = await axios.get(testUrl, {
                    timeout, validateStatus: () => true,
                    headers: { ...accounts.secondary.headers }
                });

                if (resp.status >= 200 && resp.status < 300) {
                    findings.push({
                        assetId: endpoint.assetId, endpointId: endpoint.id,
                        title: 'API Versioning Authorization Bypass',
                        description: `The endpoint ${url} enforcing authorization can be bypassed by accessing an older/different API version: ${testUrl}.`,
                        category: 'BROKEN_ACCESS', severity: 'HIGH', cvss: 7.5,
                        owasp: 'A01:2021', cwe: 'CWE-639',
                        remediation: 'Ensure consistent authorization policies are enforced across all active API versions. Deprecate and remove unsupported versions.',
                        detectedBy: 'idor-engine', confidence: 95,
                        evidence: [
                            { type: 'REQUEST', title: 'Version Substitution', content: `Original: ${url}\nTested: ${testUrl}\nBypassed via version: ${v}` },
                            { type: 'RESPONSE', title: 'Valid Response', content: `Status: ${resp.status}\nBody: ${JSON.stringify(resp.data).substring(0, 300)}` }
                        ]
                    });
                }
            } catch { /* continue */ }
        }
    }

    // Find ID parameters in URL
    for (const pattern of ID_PATTERNS) {
        const match = url.match(pattern);
        if (!match) continue;

        const originalId = match[1];
        const isNumeric = /^\d+$/.test(originalId);

        // Test Horizontal IDOR (User B accessing User A's private resource)
        try {
            // Request with primary account's auth
            const primaryResp = await axios.get(url, {
                timeout, validateStatus: () => true,
                headers: { ...accounts.primary.headers }
            });

            if (primaryResp.status !== 200) continue;
            const primaryBody = JSON.stringify(primaryResp.data);

            // Step 1: Check if the resource is public without authentication
            const unauthResp = await axios.get(url, { timeout, validateStatus: () => true });
            const unauthBody = JSON.stringify(unauthResp.data);
            
            // If an unauthenticated user gets 200 with the exact same data, it is a public resource, not an IDOR
            if (unauthResp.status === 200 && similarity(primaryBody, unauthBody) > 0.8) {
                continue;
            }

            // Step 2: Request with secondary account's auth (should be forbidden on private resources)
            const secondaryResp = await axios.get(url, {
                timeout, validateStatus: () => true,
                headers: { ...accounts.secondary.headers }
            });

            // IDOR confirmed if secondary user successfully reads User A's private resource
            if (secondaryResp.status === 200) {
                const secondaryBody = JSON.stringify(secondaryResp.data);

                // Verify that response contains data, not a generic error/login page
                if (secondaryBody.length > 50 && similarity(primaryBody, secondaryBody) > 0.6) {
                    findings.push({
                        assetId: endpoint.assetId, endpointId: endpoint.id,
                        title: 'Insecure Direct Object Reference (BOLA / Horizontal IDOR)',
                        description: `Endpoint ${url} allows Tenant/User B to access Tenant/User A's private data using Object ID '${originalId}'. The server failed to enforce object-level ownership checks.`,
                        category: 'BROKEN_ACCESS', severity: 'HIGH', cvss: 8.5,
                        owasp: 'A01:2021', cwe: 'CWE-639',
                        remediation: 'Implement object-level authorization (BOLA defense). Ensure the data layer validates that the authenticated user owns the requested record.',
                        references: ['https://owasp.org/API-Security/editions/2023/en/0xa1-broken-object-level-authorization/'],
                        detectedBy: 'idor-engine', confidence: 98,
                        evidence: [
                            { type: 'REQUEST', title: 'Cross-Tenant Access Evidence', content: `URL: ${url}\nObject ID: ${originalId}\nUser A status: ${primaryResp.status}\nUser B status: ${secondaryResp.status}\nUnauthenticated status: ${unauthResp.status}` },
                            { type: 'RESPONSE', title: 'Data Leakage Preview', content: `User B accessed User A's resource successfully.\nResponse similarity: ${(similarity(primaryBody, secondaryBody) * 100).toFixed(0)}%\nData sample: ${secondaryBody.substring(0, 300)}` }
                        ]
                    });
                }
            }
        } catch { /* continue */ }
    }
    return findings;
}

function similarity(a, b) {
    if (!a || !b) return 0;
    const longer = a.length > b.length ? a : b;
    const shorter = a.length > b.length ? b : a;
    if (longer.length === 0) return 1;
    const costs = [];
    for (let i = 0; i <= shorter.length; i++) costs[i] = i;
    for (let i = 1; i <= longer.length; i++) {
        let lastVal = i;
        for (let j = 1; j <= shorter.length; j++) {
            const newVal = shorter[j - 1] === longer[i - 1] ? costs[j - 1] : Math.min(costs[j - 1] + 1, Math.min(lastVal + 1, costs[j] + 1));
            costs[j - 1] = lastVal;
            lastVal = newVal;
        }
        costs[shorter.length] = lastVal;
    }
    return (longer.length - costs[shorter.length]) / longer.length;
}

export default testIDOR;
