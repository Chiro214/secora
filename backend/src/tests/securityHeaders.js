// backend/src/tests/securityHeaders.js — Precision Hardened
import axios from 'axios';
import { captureHeaders } from '../utils/screenshotCapture.js';

const SECURITY_HEADERS = [
    'strict-transport-security',
    'content-security-policy',
    'x-frame-options',
    'x-content-type-options',
    'referrer-policy',
    'permissions-policy'
];

export async function testSecurityHeaders(endpoint) {
    const findings = [];
    
    try {
        const response = await axios.get(endpoint.url, {
            timeout: 10000,
            maxRedirects: 5,
            validateStatus: () => true
        });
        
        const headers = response.headers || {};
        const missingHeaders = SECURITY_HEADERS.filter(h => !headers[h]);

        let headerScreenshot = null;
        if (missingHeaders.length > 0) {
            try {
                const findingId = `hdr-${endpoint.id || 'check'}`;
                headerScreenshot = await captureHeaders(endpoint.url, headers, missingHeaders, findingId);
            } catch (e) {
                console.warn(`Header screenshot capture failed:`, e.message);
            }
        }

        function buildEvidence(textEvidence) {
            const ev = [textEvidence];
            if (headerScreenshot) {
                ev.push({
                    type: 'SCREENSHOT',
                    title: `Security Headers Analysis — ${endpoint.url}`,
                    content: headerScreenshot.base64
                });
            }
            return ev;
        }

        // 1. Strict-Transport-Security (HSTS)
        if (!headers['strict-transport-security'] && endpoint.url.startsWith('https:')) {
            findings.push({
                assetId: endpoint.assetId,
                endpointId: endpoint.id,
                title: 'Missing Strict-Transport-Security Header',
                description: 'The Strict-Transport-Security (HSTS) header is not set on this HTTPS endpoint, allowing potential SSL-stripping and man-in-the-middle attacks.',
                category: 'SECURITY_MISCONFIG',
                severity: 'MEDIUM',
                cvss: 5.3,
                owasp: 'A05:2021',
                cwe: 'CWE-319',
                remediation: 'Add the Strict-Transport-Security header: Strict-Transport-Security: max-age=31536000; includeSubDomains; preload',
                references: ['https://owasp.org/www-project-secure-headers/'],
                detectedBy: 'security-headers-test',
                confidence: 100,
                exploit: { screenshots: headerScreenshot ? [headerScreenshot] : [] },
                evidence: buildEvidence({
                    type: 'RESPONSE',
                    title: 'Missing HSTS Header',
                    content: `URL: ${endpoint.url}\nStatus: ${response.status}\nHeaders: ${JSON.stringify(headers, null, 2)}`
                })
            });
        }
        
        // 2. Content-Security-Policy (CSP)
        if (!headers['content-security-policy']) {
            const reportOnly = headers['content-security-policy-report-only'];
            if (reportOnly) {
                findings.push({
                    assetId: endpoint.assetId,
                    endpointId: endpoint.id,
                    title: 'Content-Security-Policy in Report-Only Mode',
                    description: 'A Content-Security-Policy-Report-Only header is configured. While violations are monitored, policies are not actively enforced in user browsers. Transition directives to the standard Content-Security-Policy header to enforce defense-in-depth blocking.',
                    category: 'SECURITY_MISCONFIG',
                    severity: 'LOW',
                    cvss: 3.4,
                    owasp: 'A05:2021',
                    cwe: 'CWE-693',
                    remediation: 'Migrate validated directives from Content-Security-Policy-Report-Only to Content-Security-Policy: default-src \'self\'; script-src \'self\';',
                    references: ['https://developer.mozilla.org/en-US/docs/Web/HTTP/CSP'],
                    detectedBy: 'security-headers-test',
                    confidence: 100,
                    exploit: { screenshots: headerScreenshot ? [headerScreenshot] : [] },
                    evidence: buildEvidence({
                        type: 'RESPONSE',
                        title: 'CSP Report-Only Active',
                        content: `URL: ${endpoint.url}\nContent-Security-Policy-Report-Only: ${reportOnly}`
                    })
                });
            } else {
                findings.push({
                    assetId: endpoint.assetId,
                    endpointId: endpoint.id,
                    title: 'Missing Content-Security-Policy Header',
                    description: 'No Content-Security-Policy header was detected. CSP provides essential defense-in-depth against Cross-Site Scripting (XSS), malicious framing, and unauthorized data exfiltration.',
                    category: 'SECURITY_MISCONFIG',
                    severity: 'MEDIUM',
                    cvss: 4.3,
                    owasp: 'A05:2021',
                    cwe: 'CWE-693',
                    remediation: 'Implement a Content-Security-Policy header: Content-Security-Policy: default-src \'self\'; script-src \'self\'; object-src \'none\';',
                    references: ['https://developer.mozilla.org/en-US/docs/Web/HTTP/CSP'],
                    detectedBy: 'security-headers-test',
                    confidence: 100,
                    exploit: { screenshots: headerScreenshot ? [headerScreenshot] : [] },
                    evidence: buildEvidence({
                        type: 'RESPONSE',
                        title: 'Missing CSP Header',
                        content: `URL: ${endpoint.url}\nNo CSP header present in response`
                    })
                });
            }
        }
        
        // 3. Clickjacking Protection (X-Frame-Options or CSP frame-ancestors)
        const xfo = (headers['x-frame-options'] || '').toUpperCase();
        const csp = (headers['content-security-policy'] || '').toLowerCase();
        const hasClickjackingDefense = xfo.includes('DENY') || xfo.includes('SAMEORIGIN') || 
            (csp.includes('frame-ancestors') && (csp.includes("'none'") || csp.includes("'self'")));

        if (!hasClickjackingDefense) {
            findings.push({
                assetId: endpoint.assetId,
                endpointId: endpoint.id,
                title: 'Missing Clickjacking Protection Header',
                description: 'Neither X-Frame-Options (DENY/SAMEORIGIN) nor Content-Security-Policy frame-ancestors is present to protect the page from clickjacking (UI redressing).',
                category: 'SECURITY_MISCONFIG',
                severity: 'MEDIUM',
                cvss: 4.3,
                owasp: 'A05:2021',
                cwe: 'CWE-1021',
                remediation: 'Add X-Frame-Options: DENY or Content-Security-Policy: frame-ancestors \'none\'',
                references: ['https://owasp.org/www-community/attacks/Clickjacking'],
                detectedBy: 'security-headers-test',
                confidence: 100,
                exploit: { screenshots: headerScreenshot ? [headerScreenshot] : [] },
                evidence: buildEvidence({
                    type: 'RESPONSE',
                    title: 'Missing Clickjacking Protection',
                    content: `URL: ${endpoint.url}\nNo X-Frame-Options or frame-ancestors directive found`
                })
            });
        }
        
        // 4. X-Content-Type-Options
        if (!headers['x-content-type-options']) {
            findings.push({
                assetId: endpoint.assetId,
                endpointId: endpoint.id,
                title: 'Missing X-Content-Type-Options Header',
                description: 'The X-Content-Type-Options header is not set to "nosniff", allowing older browsers to perform MIME-type sniffing and execute content incorrectly.',
                category: 'SECURITY_MISCONFIG',
                severity: 'LOW',
                cvss: 3.7,
                owasp: 'A05:2021',
                cwe: 'CWE-16',
                remediation: 'Add X-Content-Type-Options: nosniff',
                references: ['https://developer.mozilla.org/en-US/docs/Web/HTTP/Headers/X-Content-Type-Options'],
                detectedBy: 'security-headers-test',
                confidence: 100,
                exploit: { screenshots: headerScreenshot ? [headerScreenshot] : [] },
                evidence: buildEvidence({
                    type: 'RESPONSE',
                    title: 'Missing X-Content-Type-Options',
                    content: `URL: ${endpoint.url}\nNo X-Content-Type-Options header`
                })
            });
        }
        
        // 5. Information disclosure headers
        if (headers['server']) {
            findings.push({
                assetId: endpoint.assetId,
                endpointId: endpoint.id,
                title: 'Server Header Information Disclosure',
                description: `The Server response header reveals server software and version details: ${headers['server']}`,
                category: 'INFORMATION_DISCLOSURE',
                severity: 'LOW',
                cvss: 2.7,
                owasp: 'A01:2021',
                cwe: 'CWE-200',
                remediation: 'Remove or sanitize the Server header in web server configuration.',
                references: [],
                detectedBy: 'security-headers-test',
                confidence: 100,
                exploit: { screenshots: headerScreenshot ? [headerScreenshot] : [] },
                evidence: buildEvidence({
                    type: 'RESPONSE',
                    title: 'Server Header Disclosure',
                    content: `URL: ${endpoint.url}\nServer: ${headers['server']}`
                })
            });
        }
        
        if (headers['x-powered-by']) {
            findings.push({
                assetId: endpoint.assetId,
                endpointId: endpoint.id,
                title: 'X-Powered-By Header Information Disclosure',
                description: `The X-Powered-By header discloses backend technology details: ${headers['x-powered-by']}`,
                category: 'INFORMATION_DISCLOSURE',
                severity: 'LOW',
                cvss: 2.7,
                owasp: 'A01:2021',
                cwe: 'CWE-200',
                remediation: 'Disable the X-Powered-By header in application framework settings.',
                references: [],
                detectedBy: 'security-headers-test',
                confidence: 100,
                exploit: { screenshots: headerScreenshot ? [headerScreenshot] : [] },
                evidence: buildEvidence({
                    type: 'RESPONSE',
                    title: 'X-Powered-By Disclosure',
                    content: `URL: ${endpoint.url}\nX-Powered-By: ${headers['x-powered-by']}`
                })
            });
        }
        
    } catch (error) {
        console.error(`Error testing headers for ${endpoint.url}:`, error.message);
    }
    
    return findings;
}

export default testSecurityHeaders;
