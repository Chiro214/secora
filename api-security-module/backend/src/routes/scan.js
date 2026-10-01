import express from 'express';
import {
    createScan, getScan, updateScan,
    computeAuditMetrics, generateApiReportHTML,
    renderPDF, generateApiReportDOCX
} from '../services/reportService.js';
import { Parser } from '../engine/parser.js';
import { AdaptiveQueue } from '../engine/adaptiveQueue.js';
import { SessionManager } from '../engine/sessionManager.js';
import { AuthorizationAudit } from '../engine/modules/authorizationAudit.js';
import { AuthenticationAudit } from '../engine/modules/authenticationAudit.js';
import { InputSanitizationAudit } from '../engine/modules/inputSanitizationAudit.js';
import { ConfigurationAudit } from '../engine/modules/configurationAudit.js';

const router = express.Router();

/**
 * POST /api/scan/start
 *
 * Starts the full API security audit suite and returns a scanId.
 * The scan runs asynchronously; use GET /api/scan/:id/status to poll progress.
 *
 * Body:
 *   targetUrl (required) — base URL of the API under test
 *   spec (optional) — OpenAPI 3.x JSON string
 *   specFormat (optional) — 'json' | 'yaml'
 *   auth (optional) — { userA: { token }, userB: { token } }
 *   resourceMap (optional) — { '/path/{id}': 'resource-id' }
 *   adminPaths (optional) — ['/admin', '/internal']
 *   protectedEndpoint (optional) — e.g. '/api/me'
 *   logoutEndpoint (optional) — e.g. '/api/auth/logout'
 */
router.post('/start', async (req, res) => {
    try {
        const { targetUrl, spec, specFormat, auth, resourceMap, adminPaths, protectedEndpoint, logoutEndpoint } = req.body;

        if (!targetUrl) {
            return res.status(400).json({ error: 'targetUrl is required' });
        }

        const scanId = createScan(req.body);
        res.status(202).json({ scanId, status: 'queued' });

        // ── Run scan asynchronously ──────────────────────────────────────────
        setImmediate(async () => {
            const startTime = Date.now();
            updateScan(scanId, { status: 'running', startedAt: new Date().toISOString(), progress: 5 });

            try {
                // Parse spec if provided
                let endpoints = [];
                if (spec) {
                    const parser = new Parser();
                    endpoints = parser.parseOpenAPI(spec, specFormat || 'json');
                }

                // Initialize engine components
                const queue = new AdaptiveQueue({ concurrency: 20 });
                const session = new SessionManager();

                // Inject pre-existing tokens if provided
                if (auth?.userA?.token) {
                    session.contexts.USER_A.token = auth.userA.token;
                    session.contexts.USER_A.lastRefreshed = Date.now();
                }
                if (auth?.userB?.token) {
                    session.contexts.USER_B.token = auth.userB.token;
                    session.contexts.USER_B.lastRefreshed = Date.now();
                }

                const baseUrl = targetUrl;
                const allFindings = [];
                let testsExecuted = 0;

                // ── Module 1: Authorization Audit ────────────────────────────
                updateScan(scanId, { progress: 10, status: 'running:authorization' });
                const authzAudit = new AuthorizationAudit({ queue, session, baseUrl });

                if (endpoints.length > 0) {
                    const bolaFindings = await authzAudit.testBOLA(endpoints, resourceMap || {});
                    allFindings.push(...bolaFindings);
                    testsExecuted += endpoints.filter(e => e.path.includes('{')).length;

                    updateScan(scanId, { progress: 25 });

                    const bflaFindings = await authzAudit.testBFLA(endpoints, adminPaths);
                    allFindings.push(...bflaFindings);
                    testsExecuted += endpoints.length;

                    updateScan(scanId, { progress: 35 });

                    const boplaFindings = await authzAudit.testBOPLA(endpoints, resourceMap || {});
                    allFindings.push(...boplaFindings);
                    testsExecuted += endpoints.filter(e => ['PUT', 'PATCH', 'POST'].includes(e.method)).length;
                }

                // ── Module 2: Authentication Audit ───────────────────────────
                updateScan(scanId, { progress: 45, status: 'running:authentication' });
                const authnAudit = new AuthenticationAudit({ queue, session, baseUrl });

                const tokenEndpoint = protectedEndpoint || '/api/me';
                const tokenFindings = await authnAudit.testTokenIntegrity(tokenEndpoint);
                allFindings.push(...tokenFindings);
                testsExecuted += 4; // 4 token vectors

                if (logoutEndpoint) {
                    const revocationFindings = await authnAudit.testSessionRevocation(tokenEndpoint, logoutEndpoint);
                    allFindings.push(...revocationFindings);
                    testsExecuted += 1;
                }

                // ── Module 3: Input Sanitization Audit ───────────────────────
                updateScan(scanId, { progress: 60, status: 'running:input-sanitization' });
                const inputAudit = new InputSanitizationAudit({ queue, session, baseUrl });

                if (endpoints.length > 0) {
                    const inputFindings = await inputAudit.testStructuredInputValidation(endpoints);
                    allFindings.push(...inputFindings);
                    testsExecuted += endpoints.filter(e => ['POST', 'PUT', 'PATCH'].includes(e.method)).length * 6;

                    updateScan(scanId, { progress: 70 });

                    const sanitizationFindings = await inputAudit.testServerSideSanitization(endpoints);
                    allFindings.push(...sanitizationFindings);
                    testsExecuted += endpoints.filter(e => e.parameters?.length > 0).length * 4;

                    updateScan(scanId, { progress: 80 });

                    const disclosureFindings = await inputAudit.testInformationDisclosure(endpoints);
                    allFindings.push(...disclosureFindings);
                    testsExecuted += Math.min(endpoints.length, 10) * 3;
                }

                // ── Module 4: Configuration Audit ────────────────────────────
                updateScan(scanId, { progress: 85, status: 'running:configuration' });
                const configAudit = new ConfigurationAudit({ queue, baseUrl });

                const corsFindings = await configAudit.testCORSPolicy(endpoints.length > 0 ? endpoints : [{ path: '/', method: 'GET' }]);
                allFindings.push(...corsFindings);
                testsExecuted += 2;

                updateScan(scanId, { progress: 90 });

                const inventoryFindings = await configAudit.testRouteInventory();
                allFindings.push(...inventoryFindings);
                testsExecuted += 17; // 17 probe targets

                // ── Compute final metrics ────────────────────────────────────
                const durationMs = Date.now() - startTime;
                const scanMeta = {
                    targetUrl, targetName: targetUrl,
                    endpointsTested: endpoints.length,
                    testsExecuted, durationMs
                };

                const metrics = computeAuditMetrics(allFindings, scanMeta);

                // Pre-generate report HTML (PDF is expensive, generate on demand)
                const reportHTML = generateApiReportHTML(allFindings, scanMeta);

                // Generate DOCX eagerly (it's fast)
                let docxBuffer = null;
                try {
                    docxBuffer = await generateApiReportDOCX(allFindings, scanMeta);
                } catch (e) {
                    console.error('DOCX generation failed:', e.message);
                }

                updateScan(scanId, {
                    status: 'completed',
                    progress: 100,
                    findings: allFindings,
                    metrics,
                    _reportHTML: reportHTML,
                    docxBuffer,
                    completedAt: new Date().toISOString()
                });

                session.cleanup();
                console.log(`Scan ${scanId} completed: ${allFindings.length} findings in ${durationMs}ms`);

            } catch (err) {
                console.error(`Scan ${scanId} failed:`, err);
                updateScan(scanId, { status: 'failed', error: err.message, completedAt: new Date().toISOString() });
            }
        });

    } catch (error) {
        console.error('Start scan error:', error);
        res.status(500).json({ error: 'Failed to start scan' });
    }
});

/**
 * GET /api/scan/:id/status
 */
router.get('/:id/status', (req, res) => {
    const scan = getScan(req.params.id);
    if (!scan) return res.status(404).json({ error: 'Scan not found' });

    res.json({
        id: scan.id,
        status: scan.status,
        progress: scan.progress,
        startedAt: scan.startedAt,
        completedAt: scan.completedAt,
        totalFindings: scan.findings?.length || 0,
        metrics: scan.metrics,
        error: scan.error
    });
});

/**
 * GET /api/scan/:id/report/html
 */
router.get('/:id/report/html', (req, res) => {
    const scan = getScan(req.params.id);
    if (!scan) return res.status(404).json({ error: 'Scan not found' });
    if (scan.status !== 'completed') {
        return res.status(400).json({ error: `Scan is ${scan.status}. HTML available only after completion.` });
    }

    res.setHeader('Content-Type', 'text/html');
    res.send(scan._reportHTML);
});

/**
 * GET /api/scan/:id/report/pdf
 */
router.get('/:id/report/pdf', async (req, res) => {
    const scan = getScan(req.params.id);
    if (!scan) return res.status(404).json({ error: 'Scan not found' });
    if (scan.status !== 'completed') {
        return res.status(400).json({ error: `Scan is ${scan.status}. PDF available only after completion.` });
    }

    try {
        // Render PDF from stored HTML
        if (!scan.pdfBuffer) {
            const pdfBuffer = await renderPDF(scan._reportHTML);
            updateScan(req.params.id, { pdfBuffer });
            scan.pdfBuffer = pdfBuffer;
        }

        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename="secora-api-report-${scan.id.split('-')[0]}.pdf"`);
        res.send(scan.pdfBuffer);
    } catch (err) {
        console.error('PDF generation failed:', err);
        res.status(500).json({ error: 'PDF generation failed: ' + err.message });
    }
});

/**
 * GET /api/scan/:id/report/docx
 */
router.get('/:id/report/docx', (req, res) => {
    const scan = getScan(req.params.id);
    if (!scan) return res.status(404).json({ error: 'Scan not found' });
    if (scan.status !== 'completed') {
        return res.status(400).json({ error: `Scan is ${scan.status}. DOCX available only after completion.` });
    }
    if (!scan.docxBuffer) {
        return res.status(500).json({ error: 'DOCX report was not generated.' });
    }

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    res.setHeader('Content-Disposition', `attachment; filename="secora-api-report-${scan.id.split('-')[0]}.docx"`);
    res.send(scan.docxBuffer);
});

export default router;
