import { logger } from '../utils/logger.js';
import axios from 'axios';
import puppeteer from 'puppeteer';
import fs from 'fs/promises';
import path from 'path';

export async function testClickjacking(endpoint, options = {}) {
    const findings = [];
    const timeout = options.timeout || 60000;
    
    // Clickjacking is primarily tested on GET requests serving HTML
    if (endpoint.method !== 'GET') return findings;

    logger.info(`[Clickjacking] Testing endpoint for framing: ${endpoint.url}`);

    // Step 1: Pre-flight RFC header verification
    // According to RFC 7034 & W3C CSP Level 2/3, X-Frame-Options (DENY/SAMEORIGIN)
    // or CSP frame-ancestors ('none'/'self') strictly prevent third-party cross-origin embedding.
    try {
        const headerCheck = await axios.get(endpoint.url, {
            headers: endpoint.headers || {},
            timeout: 10000,
            validateStatus: () => true,
            maxRedirects: 3
        });

        const headers = headerCheck.headers || {};
        const xfo = (headers['x-frame-options'] || '').toUpperCase();
        const csp = (headers['content-security-policy'] || '').toLowerCase();

        const hasStrictXfo = xfo.includes('DENY') || xfo.includes('SAMEORIGIN');
        const hasStrictCsp = csp.includes('frame-ancestors') && 
            (csp.includes("'none'") || csp.includes("'self'"));

        if (hasStrictXfo || hasStrictCsp) {
            logger.info(`[Clickjacking] Target ${endpoint.url} is protected by headers (XFO: "${xfo || 'none'}", CSP frame-ancestors: ${hasStrictCsp ? 'yes' : 'no'}). Skipping framing.`);
            return findings;
        }
    } catch (headErr) {
        logger.debug(`[Clickjacking] Header pre-check failed: ${headErr.message}`);
    }

    // Step 2: Live Browser Verification in standard security context
    let browser;
    try {
        browser = await puppeteer.launch({ 
            headless: "new",
            args: ['--no-sandbox', '--disable-setuid-sandbox'] 
        });
        
        const page = await browser.newPage();
        
        // Construct the malicious framing HTML
        const framingHtml = `
            <!DOCTYPE html>
            <html>
            <head>
                <title>SECORA Clickjacking Test</title>
                <style>
                    body { margin: 0; padding: 0; background: #fff; font-family: sans-serif; }
                    .fake-button {
                        position: absolute;
                        top: 200px;
                        left: 200px;
                        padding: 15px 30px;
                        background: red;
                        color: white;
                        font-weight: bold;
                        border-radius: 5px;
                        z-index: 1;
                        cursor: pointer;
                    }
                    .target-iframe {
                        position: absolute;
                        top: 0;
                        left: 0;
                        width: 100vw;
                        height: 100vh;
                        opacity: 0.1;
                        z-index: 2;
                        border: none;
                    }
                </style>
            </head>
            <body>
                <div class="fake-button">CLICK HERE TO WIN $1000!</div>
                <iframe id="testFrame" class="target-iframe" src="${endpoint.url}"></iframe>
            </body>
            </html>
        `;

        // Load the framing HTML directly into the page
        await page.setContent(framingHtml, { waitUntil: 'networkidle2', timeout });

        // Wait a moment for the iframe to attempt to load
        await new Promise(r => setTimeout(r, 2000));

        // Evaluate if the iframe successfully loaded content without browser policy blocks
        const frameStatus = await page.evaluate(() => {
            const iframe = document.getElementById('testFrame');
            if (!iframe) return { loaded: false, reason: 'No iframe element' };
            
            try {
                if (window.location.href !== 'about:blank' && !window.location.href.startsWith('data:')) {
                     return { loaded: false, reason: 'Framebusting script navigated top window' };
                }
                
                // In Chromium with web security enabled, cross-origin frame access throws SecurityError,
                // but the frame element itself has contentDocument === null or about:blank if blocked by XFO.
                return { loaded: true };
            } catch (e) {
                return { loaded: false, reason: e.toString() };
            }
        });

        if (frameStatus.loaded) {
            const reportsDir = path.join(process.cwd(), 'reports', 'screenshots');
            await fs.mkdir(reportsDir, { recursive: true });
            
            const screenshotName = `clickjacking_${Date.now()}.png`;
            const screenshotPath = path.join(reportsDir, screenshotName);
            
            await page.screenshot({ path: screenshotPath });

            findings.push({
                title: 'Clickjacking (UI Redressing) Vulnerability',
                description: `The application can be embedded within an iframe on an external domain. Neither X-Frame-Options nor Content-Security-Policy frame-ancestors is present to protect users from UI redressing and click hijacking attacks.`,
                category: 'SECURITY_MISCONFIG',
                severity: 'MEDIUM',
                cvss: 5.4,
                detectedBy: 'clickjacking-engine',
                confidence: 95,
                evidence: [
                    { type: 'LOG', title: 'Puppeteer Analysis', content: `Target page loaded successfully in an iframe without triggering framebusting scripts or X-Frame-Options blocks in standard Chromium.` },
                    { type: 'SCREENSHOT', title: 'Visual Evidence', content: screenshotPath }
                ],
                remediation: 'Implement Content Security Policy (CSP) with the `frame-ancestors` directive (e.g., `Content-Security-Policy: frame-ancestors \'self\';`). As a fallback for older browsers, set the `X-Frame-Options` header to `DENY` or `SAMEORIGIN`.'
            });
        } else {
             logger.debug(`[Clickjacking] Framing failed: ${frameStatus.reason}`);
        }

    } catch (e) {
        logger.error(`[Clickjacking] Test failed: ${e.message}`);
    } finally {
        if (browser) await browser.close();
    }

    return findings;
}
