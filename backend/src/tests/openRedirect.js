// backend/src/tests/openRedirect.js
import axios from 'axios';
import { captureRedirect } from '../utils/screenshotCapture.js';

const REDIRECT_PARAMS = ['url', 'redirect', 'next', 'return', 'returnTo', 'redir', 'target', 'dest', 'destination', 'continue', 'view', 'to', 'out', 'go'];
const EXTERNAL_DOMAINS = ['evil.com', 'attacker.com', 'malicious.site'];

export async function testOpenRedirect(endpoint) {
    const findings = [];
    const url = new URL(endpoint.url);

    for (const param of REDIRECT_PARAMS) {
        let paramVulnerable = false;

        for (const domain of EXTERNAL_DOMAINS) {
            if (paramVulnerable) break;

            const testUrls = [
                `${endpoint.url}${url.search ? '&' : '?'}${param}=https://${domain}`,
                `${endpoint.url}${url.search ? '&' : '?'}${param}=//${domain}`,
                `${endpoint.url}${url.search ? '&' : '?'}${param}=http://${domain}/path`
            ];

            for (const testUrl of testUrls) {
                try {
                    const response = await axios.get(testUrl, {
                        maxRedirects: 0,
                        validateStatus: (status) => status >= 200 && status < 400,
                        timeout: 5000
                    });

                    // Open Redirect requires an HTTP 3xx redirection status code
                    const isRedirectStatus = response.status >= 300 && response.status < 400;
                    const location = response.headers.location || response.headers['Location'];

                    if (isRedirectStatus && location) {
                        try {
                            // Resolve the redirect URL relative to the original request
                            const resolved = new URL(location, testUrl);
                            
                            // True Open Redirect exists ONLY if the destination hostname resolves to the external attacker domain
                            const isExternalAttackerDomain = resolved.hostname === domain || resolved.hostname.endsWith('.' + domain);

                            if (isExternalAttackerDomain) {
                                paramVulnerable = true;
                                const findingId = `open-redirect-${param}-${domain.replace(/\./g, '')}`;

                                let screenshot = null;
                                try {
                                    screenshot = await captureRedirect(testUrl, location, response.status, param, findingId);
                                } catch (e) {
                                    console.warn(`Screenshot capture failed for ${findingId}:`, e.message);
                                }

                                const evidence = [{
                                    type: 'RESPONSE',
                                    title: 'Redirect Response',
                                    content: `URL: ${testUrl}\nStatus: ${response.status}\nLocation: ${location}\nResolved Destination Host: ${resolved.hostname}`
                                }];
                                if (screenshot) {
                                    evidence.push({
                                        type: 'SCREENSHOT',
                                        title: `Open Redirect Visual Proof — ${findingId}`,
                                        content: screenshot.base64
                                    });
                                }

                                findings.push({
                                    type: 'OPEN_REDIRECT',
                                    severity: 'MEDIUM',
                                    title: `Open Redirect via '${param}' parameter`,
                                    description: `The application accepts external untrusted URLs in the '${param}' parameter and issues an HTTP ${response.status} redirect to '${resolved.hostname}' without domain whitelist validation.`,
                                    evidence,
                                    exploit: {
                                        screenshots: screenshot ? [screenshot] : [],
                                        url: testUrl,
                                        parameter: param,
                                        redirectTo: location,
                                        statusCode: response.status
                                    },
                                    cvss: 6.1,
                                    remediation: `Validate redirect destinations against a strict server-side allowlist of trusted domains. Prefer relative path redirects or tokenized destination keys.`
                                });

                                break;
                            }
                        } catch { /* invalid URL */ }
                    }
                } catch (error) {
                    // Ignore errors (timeouts, connection refused, etc.)
                }
            }
        }
    }

    return findings;
}

export default testOpenRedirect;
