import { v4 as uuidv4 } from 'uuid';
import { Document, Packer, Paragraph, TextRun, HeadingLevel, Table, TableRow, TableCell, WidthType, AlignmentType, BorderStyle } from 'docx';

/**
 * Report Service for API Security Module
 *
 * Generates executive PDF and editable DOCX reports from audit findings,
 * matching SECORA's standard enterprise styling from pdfGenerator.js / docxGenerator.js.
 */

// ═══════════════════════════════════════════════════════════════════════════════
// 1. Audit Metrics & Rollup
// ═══════════════════════════════════════════════════════════════════════════════

export function computeAuditMetrics(findings, scanMeta = {}) {
    const severity = { CRITICAL: 0, HIGH: 0, MEDIUM: 0, LOW: 0, INFO: 0 };
    let cvssSum = 0;
    let cvssMax = 0;

    for (const f of findings) {
        const sev = (f.severity || 'INFO').toUpperCase();
        if (severity[sev] !== undefined) severity[sev]++;
        const score = f.cvssScore || 0;
        cvssSum += score;
        if (score > cvssMax) cvssMax = score;
    }

    const avgCvss = findings.length > 0 ? +(cvssSum / findings.length).toFixed(1) : 0;

    // Aggregate risk: weighted formula aligned with CVSS v3.1 qualitative scale
    let riskRating = 'NONE';
    let riskColor = '#22c55e';
    if (severity.CRITICAL > 0) { riskRating = 'CRITICAL'; riskColor = '#dc2626'; }
    else if (severity.HIGH > 0) { riskRating = 'HIGH'; riskColor = '#ea580c'; }
    else if (severity.MEDIUM > 0) { riskRating = 'MEDIUM'; riskColor = '#ca8a04'; }
    else if (severity.LOW > 0) { riskRating = 'LOW'; riskColor = '#2563eb'; }

    return {
        totalFindings: findings.length,
        endpointsTested: scanMeta.endpointsTested || 0,
        testsExecuted: scanMeta.testsExecuted || 0,
        durationMs: scanMeta.durationMs || 0,
        severity,
        avgCvss,
        maxCvss: cvssMax,
        riskRating,
        riskColor
    };
}

// ═══════════════════════════════════════════════════════════════════════════════
// 2. PDF Executive Report Generation
// ═══════════════════════════════════════════════════════════════════════════════

export function generateApiReportHTML(findings, scanMeta = {}) {
    const metrics = computeAuditMetrics(findings, scanMeta);
    const reportId = uuidv4();
    const reportDate = new Date().toLocaleString();
    const target = scanMeta.targetUrl || 'Unknown Target';
    const targetName = scanMeta.targetName || new URL(target).hostname;

    // Group findings by OWASP category
    const byCategory = {};
    for (const f of findings) {
        const cat = f.category || 'Uncategorized';
        if (!byCategory[cat]) byCategory[cat] = [];
        byCategory[cat].push(f);
    }

    // Sort categories by max severity
    const sevOrder = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3, INFO: 4 };
    const sortedCategories = Object.entries(byCategory).sort((a, b) => {
        const maxA = Math.min(...a[1].map(f => sevOrder[f.severity] ?? 4));
        const maxB = Math.min(...b[1].map(f => sevOrder[f.severity] ?? 4));
        return maxA - maxB;
    });

    const durationStr = metrics.durationMs > 0
        ? `${Math.round(metrics.durationMs / 1000)}s`
        : 'N/A';

    return `
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <title>SECORA API Security Report - ${targetName}</title>
    <style>
        @page { size: A4; margin: 0; }
        * { margin: 0; padding: 0; box-sizing: border-box; }
        body {
            font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
            line-height: 1.6;
            color: #333;
            background: white;
        }
        .page { page-break-after: always; padding: 40px; }
        .cover-page {
            display: flex; flex-direction: column;
            justify-content: center; align-items: center;
            min-height: 100vh;
            background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
            color: white; text-align: center;
        }
        .cover-page h1 { font-size: 48px; margin-bottom: 10px; font-weight: 700; }
        .cover-page .subtitle { font-size: 20px; margin-bottom: 40px; opacity: 0.9; }
        .cover-page .target-info {
            font-size: 18px; margin-top: 40px; padding: 30px;
            background: rgba(255,255,255,0.1); border-radius: 10px;
        }
        .cover-page .date { margin-top: 40px; font-size: 14px; opacity: 0.8; }
        h1 { color: #667eea; font-size: 28px; margin-bottom: 20px; border-bottom: 3px solid #667eea; padding-bottom: 10px; }
        h2 { color: #764ba2; font-size: 22px; margin-top: 30px; margin-bottom: 15px; }
        h3 { color: #555; font-size: 16px; margin-top: 20px; margin-bottom: 10px; }
        .summary-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 15px; margin: 25px 0; }
        .summary-card {
            padding: 18px; border-radius: 8px; text-align: center;
            box-shadow: 0 2px 8px rgba(0,0,0,0.1);
        }
        .summary-card.critical { background: #fee2e2; border-left: 4px solid #dc2626; }
        .summary-card.high { background: #ffedd5; border-left: 4px solid #ea580c; }
        .summary-card.medium { background: #fef3c7; border-left: 4px solid #ca8a04; }
        .summary-card.low { background: #dbeafe; border-left: 4px solid #2563eb; }
        .summary-card.info { background: #f3f4f6; border-left: 4px solid #9ca3af; }
        .summary-card.total { background: #f3f4f6; border-left: 4px solid #6b7280; }
        .summary-card .label { font-size: 11px; text-transform: uppercase; color: #666; margin-bottom: 6px; }
        .summary-card .value { font-size: 32px; font-weight: bold; }

        .finding {
            margin: 25px 0; padding: 20px; border-radius: 8px;
            background: #f9fafb; border-left: 4px solid #ddd;
            page-break-inside: avoid;
        }
        .finding.critical { border-left-color: #dc2626; background: #fef2f2; }
        .finding.high { border-left-color: #ea580c; background: #fff7ed; }
        .finding.medium { border-left-color: #ca8a04; background: #fffbeb; }
        .finding.low { border-left-color: #2563eb; background: #eff6ff; }
        .finding-header { display: flex; justify-content: space-between; align-items: start; margin-bottom: 12px; }
        .finding-title { font-size: 18px; font-weight: bold; color: #111; flex: 1; }
        .severity-badge {
            padding: 5px 10px; border-radius: 4px;
            font-size: 11px; font-weight: bold; text-transform: uppercase; color: white; white-space: nowrap;
        }
        .severity-badge.critical { background: #dc2626; }
        .severity-badge.high { background: #ea580c; }
        .severity-badge.medium { background: #ca8a04; }
        .severity-badge.low { background: #2563eb; }
        .severity-badge.info { background: #6b7280; }
        .finding-meta { display: flex; gap: 12px; margin-bottom: 12px; font-size: 12px; color: #666; flex-wrap: wrap; }

        .evidence-box {
            background: white; padding: 12px; border-radius: 4px;
            margin-top: 12px; border: 1px solid #e5e7eb;
        }
        .evidence-box h4 { margin-bottom: 8px; color: #374151; font-size: 13px; }
        .evidence-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
        .evidence-panel { border: 1px solid #e5e7eb; border-radius: 4px; overflow: hidden; }
        .evidence-panel-header {
            background: #f3f4f6; padding: 6px 10px; font-size: 11px;
            font-weight: bold; color: #374151; border-bottom: 1px solid #e5e7eb;
        }
        .evidence-panel-body {
            padding: 8px 10px; font-family: 'Courier New', monospace;
            font-size: 10px; white-space: pre-wrap; word-break: break-all;
            max-height: 200px; overflow: hidden;
        }

        .curl-block {
            background: #1e293b; color: #e2e8f0; padding: 12px;
            border-radius: 6px; font-family: 'Courier New', monospace;
            font-size: 11px; white-space: pre-wrap; word-break: break-all; margin-top: 10px;
        }

        .remediation {
            background: #f0fdf4; border-left: 4px solid #22c55e;
            padding: 12px; margin-top: 12px; border-radius: 4px;
        }
        .remediation-title { font-weight: bold; color: #166534; margin-bottom: 6px; font-size: 13px; }

        .confidential {
            background: #fef2f2; border: 2px solid #dc2626;
            padding: 12px; margin: 20px 0; border-radius: 8px;
            text-align: center; color: #991b1b; font-weight: bold; font-size: 13px;
        }

        table { width: 100%; border-collapse: collapse; margin: 15px 0; }
        th, td { padding: 10px; text-align: left; border-bottom: 1px solid #e5e7eb; font-size: 13px; }
        th { background: #f3f4f6; font-weight: bold; color: #374151; }
        .footer-section {
            margin-top: 40px; padding-top: 20px; border-top: 2px solid #e5e7eb;
            text-align: center; color: #666; font-size: 12px;
        }

        .risk-gauge {
            background: ${metrics.riskColor}15; border: 2px solid ${metrics.riskColor};
            border-radius: 12px; padding: 25px; margin: 20px 0; text-align: center;
        }
    </style>
</head>
<body>
    <!-- Cover Page -->
    <div class="page cover-page">
        <h1>🛡️ SECORA</h1>
        <div class="subtitle">API Security Compliance Report</div>
        <div class="target-info">
            <div style="font-size: 13px; opacity: 0.8; margin-bottom: 8px;">TARGET API</div>
            <div style="font-size: 24px; font-weight: bold;">${targetName}</div>
            <div style="font-size: 14px; margin-top: 8px;">${target}</div>
        </div>
        <div class="date">
            Generated: ${reportDate}<br>
            Assessment Type: OWASP API Security Top 10 (2023) Compliance Audit<br>
            Endpoints Tested: ${metrics.endpointsTested} | Tests Executed: ${metrics.testsExecuted} | Duration: ${durationStr}
        </div>
    </div>

    <!-- Executive Summary -->
    <div class="page">
        <div class="confidential">⚠️ CONFIDENTIAL — This report contains sensitive security information</div>

        <h1>Executive Summary</h1>

        <div class="risk-gauge">
            <div style="font-size: 13px; color: #666; margin-bottom: 8px;">AGGREGATE RISK RATING</div>
            <div style="font-size: 36px; font-weight: bold; color: ${metrics.riskColor};">${metrics.riskRating}</div>
            <div style="font-size: 13px; color: #555; margin-top: 8px;">
                Average CVSS: ${metrics.avgCvss} | Maximum CVSS: ${metrics.maxCvss} | Total Findings: ${metrics.totalFindings}
            </div>
        </div>

        <h2>Findings Overview</h2>
        <div class="summary-grid">
            <div class="summary-card total">
                <div class="label">Total Findings</div>
                <div class="value">${metrics.totalFindings}</div>
            </div>
            <div class="summary-card critical">
                <div class="label">Critical</div>
                <div class="value">${metrics.severity.CRITICAL}</div>
            </div>
            <div class="summary-card high">
                <div class="label">High</div>
                <div class="value">${metrics.severity.HIGH}</div>
            </div>
            <div class="summary-card medium">
                <div class="label">Medium</div>
                <div class="value">${metrics.severity.MEDIUM}</div>
            </div>
            <div class="summary-card low">
                <div class="label">Low</div>
                <div class="value">${metrics.severity.LOW}</div>
            </div>
            <div class="summary-card info">
                <div class="label">Info</div>
                <div class="value">${metrics.severity.INFO}</div>
            </div>
        </div>

        <h2>Assessment Scope</h2>
        <table>
            <tr><th>Parameter</th><th>Value</th></tr>
            <tr><td>Target API</td><td>${target}</td></tr>
            <tr><td>Endpoints Evaluated</td><td>${metrics.endpointsTested}</td></tr>
            <tr><td>Tests Executed</td><td>${metrics.testsExecuted}</td></tr>
            <tr><td>Duration</td><td>${durationStr}</td></tr>
            <tr><td>Report Date</td><td>${reportDate}</td></tr>
            <tr><td>Report ID</td><td style="font-family: monospace; font-size: 12px;">${reportId}</td></tr>
        </table>
    </div>

    <!-- OWASP Category Summary Table -->
    <div class="page">
        <h1>Findings by OWASP API 2023 Classification</h1>
        <table>
            <tr>
                <th>OWASP Category</th>
                <th>Findings</th>
                <th>Max Severity</th>
                <th>Max CVSS</th>
            </tr>
            ${sortedCategories.map(([cat, catFindings]) => {
                const maxSev = catFindings.reduce((max, f) =>
                    (sevOrder[f.severity] ?? 4) < (sevOrder[max] ?? 4) ? f.severity : max,
                    'INFO'
                );
                const maxCvss = Math.max(...catFindings.map(f => f.cvssScore || 0));
                return `
                <tr>
                    <td><strong>${cat}</strong></td>
                    <td>${catFindings.length}</td>
                    <td><span class="severity-badge ${maxSev.toLowerCase()}">${maxSev}</span></td>
                    <td>${maxCvss.toFixed(1)}</td>
                </tr>`;
            }).join('')}
        </table>
    </div>

    <!-- Detailed Finding Dossiers -->
    ${findings.length > 0 ? `
    <div class="page">
        <h1>Detailed Findings</h1>
        ${findings.map((f, idx) => `
            <div class="finding ${(f.severity || 'info').toLowerCase()}">
                <div class="finding-header">
                    <div class="finding-title">${idx + 1}. ${f.title}</div>
                    <span class="severity-badge ${(f.severity || 'info').toLowerCase()}">${f.severity || 'INFO'}</span>
                </div>
                <div class="finding-meta">
                    <span><strong>Category:</strong> ${f.category || 'N/A'}</span>
                    <span><strong>CVSS:</strong> ${f.cvssScore || 'N/A'}</span>
                    <span><strong>Endpoint:</strong> ${f.endpoint || 'N/A'}</span>
                    <span><strong>Method:</strong> ${f.method || 'N/A'}</span>
                    ${f.parameter ? `<span><strong>Parameter:</strong> ${f.parameter}</span>` : ''}
                </div>

                ${f.evidence ? `
                <div class="evidence-box">
                    <h4>📋 Request / Response Evidence</h4>
                    <div class="evidence-grid">
                        <div class="evidence-panel">
                            <div class="evidence-panel-header">Baseline Request</div>
                            <div class="evidence-panel-body">${JSON.stringify(f.evidence.baselineRequest || {}, null, 2)}</div>
                        </div>
                        <div class="evidence-panel">
                            <div class="evidence-panel-header">Baseline Response</div>
                            <div class="evidence-panel-body">${JSON.stringify(f.evidence.baselineResponse || {}, null, 2)}</div>
                        </div>
                        <div class="evidence-panel">
                            <div class="evidence-panel-header">Audit Request</div>
                            <div class="evidence-panel-body">${JSON.stringify(f.evidence.auditRequest || {}, null, 2)}</div>
                        </div>
                        <div class="evidence-panel">
                            <div class="evidence-panel-header">Audit Response</div>
                            <div class="evidence-panel-body">${JSON.stringify(f.evidence.auditResponse || {}, null, 2)}</div>
                        </div>
                    </div>
                    ${f.evidence.diffSummary ? `
                    <div style="margin-top: 10px; padding: 8px; background: #fef3c7; border-radius: 4px; font-size: 12px;">
                        <strong>⚡ Differential Analysis:</strong> ${f.evidence.diffSummary}
                    </div>` : ''}
                </div>
                ` : ''}

                ${f.reproductionCurl ? `
                <div style="margin-top: 10px;">
                    <strong style="font-size: 12px;">🔄 Reproduction Command:</strong>
                    <div class="curl-block">$ ${f.reproductionCurl}</div>
                </div>
                ` : ''}

                ${f.remediation ? `
                <div class="remediation">
                    <div class="remediation-title">✓ Recommended Fix</div>
                    <div style="font-size: 13px;">${f.remediation}</div>
                </div>
                ` : ''}
            </div>
        `).join('')}
    </div>
    ` : `
    <div class="page">
        <h1>Detailed Findings</h1>
        <div style="text-align: center; padding: 60px 0; color: #22c55e;">
            <div style="font-size: 48px; margin-bottom: 20px;">✓</div>
            <h2 style="color: #22c55e;">No Vulnerabilities Found</h2>
            <p style="color: #666; margin-top: 15px;">
                The API security assessment did not identify any compliance violations.
            </p>
        </div>
    </div>
    `}

    <!-- Disclaimer -->
    <div class="page">
        <h1>Disclaimer & Recommendations</h1>

        <h2>Scope & Limitations</h2>
        <p style="margin: 15px 0;">
            This API security compliance assessment was conducted using automated OWASP API Security
            Top 10 (2023) testing modules. Results reflect the state of the target API at the time
            of testing and may not cover all possible attack vectors. Manual penetration testing is
            recommended for comprehensive security assurance.
        </p>

        ${metrics.severity.CRITICAL > 0 ? `
        <h2>Immediate Actions Required</h2>
        <ul style="margin: 15px 0; padding-left: 25px;">
            <li style="margin: 10px 0; color: #dc2626;">
                <strong>CRITICAL:</strong> Address ${metrics.severity.CRITICAL} critical vulnerabilities within 24-48 hours
            </li>
            ${metrics.severity.HIGH > 0 ? `<li style="margin: 10px 0; color: #ea580c;"><strong>HIGH:</strong> Remediate ${metrics.severity.HIGH} high-severity issues within 1-2 weeks</li>` : ''}
            ${metrics.severity.MEDIUM > 0 ? `<li style="margin: 10px 0; color: #ca8a04;"><strong>MEDIUM:</strong> Plan fixes for ${metrics.severity.MEDIUM} medium-severity findings within 1 month</li>` : ''}
        </ul>
        ` : ''}

        <div class="footer-section">
            <p><strong>Generated by SECORA API Security Compliance Engine</strong></p>
            <p style="margin-top: 10px;">
                This report is confidential and intended for authorized personnel only.<br>
                Unauthorized distribution or disclosure is prohibited.
            </p>
            <p style="margin-top: 15px; font-size: 10px; opacity: 0.7;">
                Report ID: ${reportId}
            </p>
        </div>
    </div>
</body>
</html>
    `.trim();
}

/**
 * Render HTML to PDF using Puppeteer (mirrors pdfGenerator.js patterns).
 */
export async function renderPDF(htmlContent) {
    let puppeteer;
    try {
        puppeteer = await import('puppeteer');
    } catch {
        throw new Error('PDF generation requires Puppeteer. Install with: npm install puppeteer');
    }

    const browser = await puppeteer.launch({
        headless: 'new',
        executablePath: process.env.PUPPETEER_EXECUTABLE_PATH || undefined,
        args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--disable-gpu']
    });

    try {
        const page = await browser.newPage();
        page.setDefaultNavigationTimeout(0);
        page.setDefaultTimeout(0);

        await page.setContent(htmlContent, { waitUntil: 'networkidle0', timeout: 0 });

        return await page.pdf({
            timeout: 0,
            format: 'A4',
            printBackground: true,
            margin: { top: '20mm', right: '15mm', bottom: '20mm', left: '15mm' },
            displayHeaderFooter: true,
            headerTemplate: `<div style="font-size: 10px; text-align: center; width: 100%; color: #666;">
                <span>SECORA API Security Report - Confidential</span></div>`,
            footerTemplate: `<div style="font-size: 10px; text-align: center; width: 100%; color: #666;">
                <span>Page <span class="pageNumber"></span> of <span class="totalPages"></span></span></div>`
        });
    } finally {
        await browser.close();
    }
}

// ═══════════════════════════════════════════════════════════════════════════════
// 3. DOCX Report Generation (mirrors docxGenerator.js patterns)
// ═══════════════════════════════════════════════════════════════════════════════

export async function generateApiReportDOCX(findings, scanMeta = {}) {
    const metrics = computeAuditMetrics(findings, scanMeta);
    const target = scanMeta.targetUrl || 'Unknown Target';
    const children = [];

    // Title
    children.push(new Paragraph({
        text: 'SECORA — API Security Compliance Report',
        heading: HeadingLevel.HEADING_1,
    }));
    children.push(new Paragraph({
        text: `Target: ${target}`,
        heading: HeadingLevel.HEADING_2,
    }));
    children.push(new Paragraph({
        text: `Report Date: ${new Date().toLocaleDateString()}`,
        heading: HeadingLevel.HEADING_3,
    }));
    children.push(new Paragraph({ text: '', spacing: { after: 200 } }));

    // Executive Summary
    children.push(new Paragraph({
        text: 'Executive Summary',
        heading: HeadingLevel.HEADING_1,
        spacing: { before: 400 }
    }));

    const summaryTable = new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
            _tableRow('Aggregate Risk Rating', metrics.riskRating, true),
            _tableRow('Total Findings', String(metrics.totalFindings)),
            _tableRow('Critical', String(metrics.severity.CRITICAL)),
            _tableRow('High', String(metrics.severity.HIGH)),
            _tableRow('Medium', String(metrics.severity.MEDIUM)),
            _tableRow('Low', String(metrics.severity.LOW)),
            _tableRow('Info', String(metrics.severity.INFO)),
            _tableRow('Average CVSS', String(metrics.avgCvss)),
            _tableRow('Maximum CVSS', String(metrics.maxCvss)),
            _tableRow('Endpoints Tested', String(metrics.endpointsTested)),
            _tableRow('Tests Executed', String(metrics.testsExecuted)),
        ]
    });
    children.push(summaryTable);
    children.push(new Paragraph({ text: '', spacing: { after: 200 } }));

    // Findings
    if (findings.length === 0) {
        children.push(new Paragraph({ text: 'No vulnerabilities were found during this assessment.' }));
    } else {
        children.push(new Paragraph({
            text: 'Detailed Findings',
            heading: HeadingLevel.HEADING_1,
            spacing: { before: 400 }
        }));

        findings.forEach((f, idx) => {
            children.push(new Paragraph({
                text: `${idx + 1}. ${f.title}`,
                heading: HeadingLevel.HEADING_2,
                spacing: { before: 400, after: 120 }
            }));

            const detailRows = [
                _tableRow('Severity', f.severity || 'INFO'),
                _tableRow('Category', f.category || 'N/A'),
                _tableRow('CVSS Score', String(f.cvssScore || 'N/A')),
                _tableRow('Endpoint', `${f.method || 'GET'} ${f.endpoint || 'N/A'}`),
            ];
            if (f.parameter) detailRows.push(_tableRow('Parameter', f.parameter));

            children.push(new Table({
                width: { size: 100, type: WidthType.PERCENTAGE },
                rows: detailRows
            }));

            // Evidence
            if (f.evidence) {
                children.push(new Paragraph({
                    text: 'Evidence — Differential Analysis',
                    heading: HeadingLevel.HEADING_3,
                    spacing: { before: 200, after: 100 }
                }));

                const evRows = [];
                if (f.evidence.baselineRequest) {
                    evRows.push(_tableRow('Baseline Request', JSON.stringify(f.evidence.baselineRequest)));
                }
                if (f.evidence.baselineResponse) {
                    evRows.push(_tableRow('Baseline Response', JSON.stringify(f.evidence.baselineResponse)));
                }
                if (f.evidence.auditRequest) {
                    evRows.push(_tableRow('Audit Request', JSON.stringify(f.evidence.auditRequest)));
                }
                if (f.evidence.auditResponse) {
                    evRows.push(_tableRow('Audit Response', JSON.stringify(f.evidence.auditResponse)));
                }
                if (f.evidence.diffSummary) {
                    evRows.push(_tableRow('Diff Summary', f.evidence.diffSummary));
                }
                if (evRows.length > 0) {
                    children.push(new Table({
                        width: { size: 100, type: WidthType.PERCENTAGE },
                        rows: evRows
                    }));
                }
            }

            // Reproduction
            if (f.reproductionCurl) {
                children.push(new Paragraph({
                    spacing: { before: 200 },
                    children: [
                        new TextRun({ text: 'Reproduction: ', bold: true }),
                        new TextRun({ text: f.reproductionCurl, font: 'Courier New', size: 18 })
                    ]
                }));
            }

            // Remediation
            if (f.remediation) {
                children.push(new Paragraph({
                    spacing: { before: 200 },
                    children: [
                        new TextRun({ text: 'Recommended Fix: ', bold: true, color: '166534' }),
                        new TextRun({ text: f.remediation })
                    ]
                }));
            }
        });
    }

    const doc = new Document({
        sections: [{
            properties: {},
            children
        }]
    });

    return await Packer.toBuffer(doc);
}

function _tableRow(label, value, bold = false) {
    return new TableRow({
        children: [
            new TableCell({
                children: [new Paragraph({ children: [new TextRun({ text: label, bold: true })] })],
                width: { size: 30, type: WidthType.PERCENTAGE }
            }),
            new TableCell({
                children: [new Paragraph({ children: [new TextRun({ text: value, bold })] })],
                width: { size: 70, type: WidthType.PERCENTAGE }
            })
        ]
    });
}

// ═══════════════════════════════════════════════════════════════════════════════
// 4. Scan Orchestration (in-memory store for scan state)
// ═══════════════════════════════════════════════════════════════════════════════

const scanStore = new Map();

export function createScan(scanConfig) {
    const scanId = uuidv4();
    scanStore.set(scanId, {
        id: scanId,
        status: 'queued',
        progress: 0,
        config: scanConfig,
        findings: [],
        metrics: null,
        pdfBuffer: null,
        docxBuffer: null,
        startedAt: null,
        completedAt: null,
        error: null
    });
    return scanId;
}

export function getScan(scanId) {
    return scanStore.get(scanId) || null;
}

export function updateScan(scanId, updates) {
    const scan = scanStore.get(scanId);
    if (scan) {
        Object.assign(scan, updates);
    }
}

export { scanStore };
