// backend/src/routes/binaryScans.js
// Dedicated Enterprise APK & EXE Binary Security & CERT-In Compliance Audit Router
import express from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import prisma from '../config/prisma.js';
import { authenticateToken } from '../middleware/auth.js';
import { logger } from '../utils/logger.js';
import { analyzeAPK } from '../engines/apkBinaryAnalyzer.js';
import { analyzePE } from '../engines/peBinaryAnalyzer.js';
import { calculateCVSS } from '../reporting/cvssCalculator.js';
import { mapToCompliance, generateComplianceSummary } from '../reporting/complianceMapper.js';
import { generateExecutiveSummary } from '../reporting/executiveSummary.js';
import { generateBusinessImpact } from '../reporting/businessImpact.js';
import { generateRemediation } from '../reporting/remediationEngine.js';

const router = express.Router();

const UPLOAD_DIR = path.resolve('uploads', 'binary');
if (!fs.existsSync(UPLOAD_DIR)) {
    fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

const storage = multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
    filename: (_req, file, cb) => {
        const safe = file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
        cb(null, `bin-${Date.now()}-${crypto.randomBytes(4).toString('hex')}-${safe}`);
    }
});

const upload = multer({
    storage,
    limits: { fileSize: 15 * 1024 * 1024 * 1024 }, // 15 GB streaming support
    fileFilter: (_req, file, cb) => {
        const ext = path.extname(file.originalname).toLowerCase();
        if (ext !== '.apk' && ext !== '.exe') {
            return cb(new Error('Only .apk and .exe binary files are supported.'));
        }
        cb(null, true);
    }
});

const VALID_CATEGORIES = new Set([
    'INJECTION', 'BROKEN_AUTH', 'SENSITIVE_DATA', 'XXE', 'BROKEN_ACCESS',
    'SECURITY_MISCONFIG', 'XSS', 'INSECURE_DESERIALIZATION', 'VULNERABLE_COMPONENTS',
    'INSUFFICIENT_LOGGING', 'SSRF', 'OPEN_REDIRECT', 'INFORMATION_DISCLOSURE',
    'NETWORK', 'CSRF', 'IDOR', 'FILE_UPLOAD', 'BUSINESS_LOGIC', 'OTHER'
]);

const VALID_EVIDENCE_TYPES = new Set([
    'REQUEST', 'RESPONSE', 'PAYLOAD', 'SCREENSHOT', 'LOG', 'CODE_SNIPPET', 'OAST_CALLBACK'
]);

function mapCertInControls(finding, fileType) {
    const base = mapToCompliance(finding, ['pci-dss', 'iso27001', 'owasp']);
    const certIn = [];
    if (fileType === 'APK') {
        if (finding.category === 'SENSITIVE_DATA') {
            certIn.push({ id: 'CERT-In-MOB-02', desc: 'Secure Data Storage & Cryptographic Controls' });
        } else if (finding.category === 'BROKEN_ACCESS' || finding.category === 'BROKEN_AUTH') {
            certIn.push({ id: 'CERT-In-MOB-04', desc: 'Platform Component & Authentication Hardening' });
        } else {
            certIn.push({ id: 'CERT-In-MOB-01', desc: 'Android Release Build & Code Integrity Compliance' });
        }
    } else {
        if (finding.category === 'SENSITIVE_DATA') {
            certIn.push({ id: 'CERT-In-BIN-03', desc: 'Credential Hygiene & Secret Protection' });
        } else if (finding.category === 'INJECTION' || finding.category === 'INSECURE_DESERIALIZATION') {
            certIn.push({ id: 'CERT-In-BIN-02', desc: 'Memory-Safe Runtime & Banned API Elimination' });
        } else {
            certIn.push({ id: 'CERT-In-BIN-01', desc: 'Enterprise Binary Hardening (ASLR, DEP/NX, CFG, /GS & Authenticode)' });
        }
    }
    return { 'CERT-In Audit Guidelines': certIn, ...base };
}

function buildCertInScorecard(fileType, metadata, findings) {
    const posture = metadata?.posture || {};
    if (fileType === 'APK') {
        const hasSecrets = findings.some(f => f.category === 'SENSITIVE_DATA' && f.title.startsWith('Hardcoded '));
        const hasTlsBypass = findings.some(f => f.title.includes('TLS Certificate Validation Bypass'));
        return [
            { control: 'CERT-In-MOB-01', title: 'Release Build Non-Debuggable', status: !posture.debuggable ? 'PASS' : 'FAIL', detail: posture.debuggable ? 'android:debuggable="true"' : 'Disabled' },
            { control: 'CERT-In-MOB-01', title: 'APK Signature Scheme v2/v3 & Production Cert', status: posture.v2OrV3Signed && !metadata.signing?.certificate?.isDebugCert ? 'PASS' : 'FAIL', detail: posture.v2OrV3Signed ? 'v2/v3 Active' : 'Missing v2/v3 or Debug Cert' },
            { control: 'CERT-In-MOB-02', title: 'No Hardcoded API Keys / Secrets', status: !hasSecrets ? 'PASS' : 'FAIL', detail: hasSecrets ? 'Secrets found in binary' : 'Clean' },
            { control: 'CERT-In-MOB-02', title: 'ADB Backup Disabled', status: !posture.allowBackup ? 'PASS' : 'FAIL', detail: posture.allowBackup ? 'allowBackup="true"' : 'Disabled' },
            { control: 'CERT-In-MOB-03', title: 'Transport Security & TLS Verification', status: !posture.usesCleartextTraffic && !hasTlsBypass && !posture.networkConfigUserCaTrusted ? 'PASS' : 'FAIL', detail: posture.networkConfigHasPinning ? 'Pinning Present' : 'Cleartext / Trust Issues' },
            { control: 'CERT-In-MOB-04', title: 'Exported Components Guarded', status: posture.exportedComponentsCount === 0 ? 'PASS' : 'WARN', detail: `${posture.exportedComponentsCount} unguarded` }
        ];
    }
    const hasSecrets = findings.some(f => f.title.startsWith('Hardcoded '));
    const hasRwx = findings.some(f => f.title.includes('(RWX)'));
    return [
        { control: 'CERT-In-BIN-01', title: 'Authenticode Digital Signature', status: posture.authenticodeSigned && !metadata.authenticodeCert?.selfSigned ? 'PASS' : 'FAIL', detail: posture.authenticodeSigned ? 'Signed' : 'Unsigned' },
        { control: 'CERT-In-BIN-01', title: 'ASLR & DEP/NX Memory Protections', status: posture.aslr && posture.depNx ? 'PASS' : 'FAIL', detail: `ASLR=${posture.aslr}, DEP=${posture.depNx}` },
        { control: 'CERT-In-BIN-01', title: 'Control Flow Guard & /GS Stack Cookies', status: posture.cfg && posture.gsCookie ? 'PASS' : 'WARN', detail: `CFG=${posture.cfg}, /GS=${posture.gsCookie}` },
        { control: 'CERT-In-BIN-02', title: 'W^X Section Integrity (No RWX Sections)', status: !hasRwx ? 'PASS' : 'FAIL', detail: hasRwx ? 'RWX section detected' : 'Compliant' },
        { control: 'CERT-In-BIN-03', title: 'No Hardcoded Secrets or PDB Leaks', status: !hasSecrets && !metadata.pdbPath ? 'PASS' : 'WARN', detail: metadata.pdbPath ? 'PDB path leaked' : (hasSecrets ? 'Secrets found' : 'Clean') }
    ];
}

// POST /api/binary-scans/upload
router.post('/upload', authenticateToken, (req, res, next) => {
    req.setTimeout(0);
    res.setTimeout(0);
    upload.single('binary')(req, res, (err) => {
        if (err) return res.status(400).json({ error: err.message });
        next();
    });
}, async (req, res) => {
    const file = req.file;
    if (!file) return res.status(400).json({ error: 'No .apk or .exe file uploaded.' });

    const ext = path.extname(file.originalname).toLowerCase();
    const fileType = ext === '.apk' ? 'APK' : 'EXE';
    const auditProfile = req.body.auditProfile || 'CERTIN_ENTERPRISE';
    const userId = req.user.id;

    try {
        const startTime = Date.now();

        const target = await prisma.target.create({
            data: {
                name: `${file.originalname} (${fileType})`,
                type: 'URL',
                value: `binary://${fileType.toLowerCase()}/${file.originalname}`,
                description: `Enterprise ${fileType} Binary Audit`,
                verified: true,
                verificationMethod: 'binary-upload',
                verifiedAt: new Date(),
                userId
            }
        });

        const scan = await prisma.scan.create({
            data: {
                targetId: target.id,
                userId,
                profile: 'COMPLIANCE_SNAPSHOT',
                status: 'RUNNING',
                progress: 5,
                currentPhase: 'Initializing Binary Sandbox',
                startedAt: new Date(),
                config: {
                    scanMode: 'BINARY_ENTERPRISE',
                    fileType,
                    fileName: file.originalname,
                    fileSize: file.size,
                    auditProfile
                }
            }
        });

        await prisma.auditLog.create({
            data: {
                userId,
                action: 'BINARY_SCAN_STARTED',
                resource: 'scan',
                resourceId: scan.id,
                ipAddress: req.ip || 'unknown',
                metadata: { fileName: file.originalname, fileType, fileSize: file.size, auditProfile }
            }
        });

        res.status(202).json({ scanId: scan.id, fileName: file.originalname, fileType, status: 'RUNNING' });

        (async () => {
            try {
                const updatePhase = async (progress, currentPhase) => {
                    await prisma.scan.update({ where: { id: scan.id }, data: { progress, currentPhase } });
                };

                const analysis = fileType === 'APK'
                    ? await analyzeAPK(file.path, { onProgress: updatePhase })
                    : await analyzePE(file.path, { onProgress: updatePhase });

                await updatePhase(82, 'SBOM CVE Matching & CERT-In Compliance Mapping');

                // Match SBOM components against Secora PostgreSQL CVE Database
                const sbomNames = (analysis.sbomComponents || []).map(c => c.name).filter(n => n && n.length >= 3).slice(0, 12);
                let matchedCves = [];
                if (sbomNames.length > 0) {
                    try {
                        matchedCves = await prisma.cVE.findMany({
                            where: {
                                OR: sbomNames.map(name => ({ product: { contains: name, mode: 'insensitive' } }))
                            },
                            orderBy: { cvssScore: 'desc' },
                            take: 5
                        });
                    } catch { /* ignore if CVE table empty */ }
                }

                for (const cve of matchedCves) {
                    analysis.findings.push({
                        title: `Component CVE Match: ${cve.cveId} (${cve.product || 'Embedded Library'})`,
                        category: 'VULNERABLE_COMPONENTS',
                        severity: cve.severity || 'HIGH',
                        cvss: cve.cvssScore || 7.5,
                        cveId: cve.cveId,
                        owasp: 'A06:2021 Vulnerable and Outdated Components',
                        description: cve.description,
                        remediation: `Update the embedded ${cve.product || 'component'} to the latest patched version.`,
                        detectedBy: 'secora-cve-feed',
                        confidence: 80,
                        references: cve.references || [],
                        evidence: [{ type: 'LOG', title: 'SBOM CVE Correlation', content: `Matched Product: ${cve.product}\nCVE: ${cve.cveId}\nCVSS: ${cve.cvssScore}` }]
                    });
                }

                const enrichedFindings = [];
                for (const raw of analysis.findings) {
                    const safeCategory = VALID_CATEGORIES.has(raw.category) ? raw.category : 'SECURITY_MISCONFIG';
                    const computedCvss = calculateCVSS({ ...raw, category: safeCategory });
                    const finalCvss = typeof raw.cvss === 'number' ? raw.cvss : computedCvss.score;
                    const complianceMappings = mapCertInControls({ ...raw, category: safeCategory }, fileType);
                    const businessImpact = generateBusinessImpact({ ...raw, category: safeCategory });
                    const rem = generateRemediation({ ...raw, category: safeCategory });
                    const remediationText = raw.remediation || rem.summary || 'Follow CERT-In hardening guidelines.';

                    const cleanEvidence = (raw.evidence || []).map(ev => ({
                        type: VALID_EVIDENCE_TYPES.has(ev.type) ? ev.type : 'LOG',
                        title: ev.title || 'Binary Evidence',
                        content: String(ev.content || '').slice(0, 8000)
                    }));

                    const created = await prisma.finding.create({
                        data: {
                            scanId: scan.id,
                            title: raw.title,
                            description: raw.description,
                            category: safeCategory,
                            severity: raw.severity || 'MEDIUM',
                            cvss: finalCvss,
                            cvssVector: computedCvss.vector,
                            cveId: raw.cveId || null,
                            cwe: raw.cwe || null,
                            owasp: raw.owasp || null,
                            remediation: remediationText,
                            references: raw.references || [],
                            detectedBy: raw.detectedBy || 'secora-binary-engine',
                            confidence: raw.confidence || 95,
                            businessImpact,
                            complianceMappings,
                            evidence: { create: cleanEvidence }
                        },
                        include: { evidence: true }
                    });
                    enrichedFindings.push(created);
                }

                await updatePhase(95, 'Generating CERT-In Scorecard & Executive Summary');

                const durationSec = Math.max(1, Math.round((Date.now() - startTime) / 1000));
                const executiveSummary = generateExecutiveSummary({
                    target: { name: file.originalname, value: `${fileType}: ${file.originalname}` },
                    findings: enrichedFindings,
                    duration: durationSec,
                    technologies: fileType === 'APK'
                        ? ['Android APK', analysis.metadata.packageName]
                        : [analysis.metadata.peFormat, analysis.metadata.architecture, analysis.metadata.subsystem]
                });
                const complianceSummary = generateComplianceSummary(enrichedFindings, ['pci-dss', 'iso27001', 'owasp']);
                const certInScorecard = buildCertInScorecard(fileType, analysis.metadata, enrichedFindings);

                const stats = {
                    scanMode: 'BINARY_ENTERPRISE',
                    fileType,
                    fileName: file.originalname,
                    fileSize: analysis.fileSize,
                    hashes: analysis.hashes,
                    sbomComponents: analysis.sbomComponents || [],
                    binaryMetadata: analysis.metadata,
                    certInScorecard,
                    executiveSummary,
                    complianceSummary,
                    findingsCount: enrichedFindings.length,
                    criticalCount: enrichedFindings.filter(f => f.severity === 'CRITICAL').length,
                    highCount: enrichedFindings.filter(f => f.severity === 'HIGH').length,
                    mediumCount: enrichedFindings.filter(f => f.severity === 'MEDIUM').length,
                    lowCount: enrichedFindings.filter(f => f.severity === 'LOW').length,
                    infoCount: enrichedFindings.filter(f => f.severity === 'INFO').length
                };

                await prisma.scan.update({
                    where: { id: scan.id },
                    data: {
                        status: 'COMPLETED',
                        progress: 100,
                        currentPhase: 'Completed',
                        completedAt: new Date(),
                        duration: durationSec,
                        stats
                    }
                });

                logger.info(`[BinaryScans] Scan ${scan.id} completed (${file.originalname}): ${enrichedFindings.length} findings`);
            } catch (err) {
                logger.error(`[BinaryScans] Analysis failed for ${scan.id}: ${err.message}`);
                await prisma.scan.update({
                    where: { id: scan.id },
                    data: { status: 'FAILED', currentPhase: 'Failed', error: err.message, completedAt: new Date() }
                });
            } finally {
                if (fs.existsSync(file.path)) {
                    try { fs.unlinkSync(file.path); } catch { /* ignore */ }
                }
            }
        })();
    } catch (err) {
        if (file && fs.existsSync(file.path)) {
            try { fs.unlinkSync(file.path); } catch { /* ignore */ }
        }
        logger.error(`[BinaryScans] Upload error: ${err.message}`);
        res.status(500).json({ error: `Binary scan failed to start: ${err.message}` });
    }
});

// GET /api/binary-scans
router.get('/', authenticateToken, async (req, res) => {
    try {
        const scans = await prisma.scan.findMany({
            where: { userId: req.user.id, config: { path: ['scanMode'], equals: 'BINARY_ENTERPRISE' } },
            include: { target: { select: { name: true, value: true } } },
            orderBy: { createdAt: 'desc' },
            take: 30
        });
        res.json(scans);
    } catch (err) {
        logger.error(`[BinaryScans] List error: ${err.message}`);
        res.status(500).json({ error: 'Failed to fetch binary scans' });
    }
});

// GET /api/binary-scans/:id
router.get('/:id', authenticateToken, async (req, res) => {
    try {
        const scan = await prisma.scan.findFirst({
            where: { id: req.params.id, userId: req.user.id },
            include: { target: true, findings: { include: { evidence: true }, orderBy: [{ cvss: 'desc' }, { createdAt: 'asc' }] } }
        });
        if (!scan) return res.status(404).json({ error: 'Binary scan not found' });
        res.json(scan);
    } catch (err) {
        logger.error(`[BinaryScans] Get detail error: ${err.message}`);
        res.status(500).json({ error: 'Failed to fetch binary scan details' });
    }
});

// GET /api/binary-scans/:id/sarif — SARIF v2.1.0 Export
router.get('/:id/sarif', authenticateToken, async (req, res) => {
    try {
        const scan = await prisma.scan.findFirst({
            where: { id: req.params.id, userId: req.user.id },
            include: { findings: true }
        });
        if (!scan) return res.status(404).json({ error: 'Binary scan not found' });

        const sarif = {
            version: '2.1.0',
            $schema: 'https://raw.githubusercontent.com/oasis-tcs/sarif-spec/master/Schemata/sarif-schema-2.1.0.json',
            runs: [{
                tool: {
                    driver: {
                        name: 'Secora Enterprise Binary Auditor',
                        version: '2.0.0',
                        informationUri: 'https://www.cert-in.org.in/'
                    }
                },
                results: scan.findings.map(f => ({
                    ruleId: f.cwe || f.category,
                    level: ['CRITICAL', 'HIGH'].includes(f.severity) ? 'error' : f.severity === 'MEDIUM' ? 'warning' : 'note',
                    message: { text: `${f.title}: ${f.description}` },
                    locations: [{
                        physicalLocation: {
                            artifactLocation: { uri: scan.stats?.fileName || 'binary-artifact' }
                        }
                    }]
                }))
            }]
        };
        res.setHeader('Content-Disposition', `attachment; filename="secora-binary-${scan.id}.sarif"`);
        res.json(sarif);
    } catch (err) {
        res.status(500).json({ error: 'Failed to generate SARIF export' });
    }
});

// DELETE /api/binary-scans/:id
router.delete('/:id', authenticateToken, async (req, res) => {
    try {
        const scan = await prisma.scan.findFirst({ where: { id: req.params.id, userId: req.user.id } });
        if (!scan) return res.status(404).json({ error: 'Binary scan not found' });
        await prisma.scan.delete({ where: { id: scan.id } });
        res.json({ message: 'Binary scan deleted' });
    } catch (err) {
        res.status(500).json({ error: 'Failed to delete binary scan' });
    }
});

export default router;
