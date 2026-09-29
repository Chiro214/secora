import { Document, Packer, Paragraph, TextRun, HeadingLevel, Table, TableRow, TableCell, BorderStyle, WidthType } from 'docx';

/**
 * Generate DOCX Report
 */
export async function generateScanReportDOCX(report) {
    const findings = report.findings || [];
    
    // Create children for the document
    const children = [
        new Paragraph({
            text: "Secora Pro - Vulnerability Report",
            heading: HeadingLevel.HEADING_1,
        }),
        new Paragraph({
            text: `Target: ${report.target || 'Unknown'}`,
            heading: HeadingLevel.HEADING_2,
        }),
        new Paragraph({
            text: `Scan Date: ${new Date().toLocaleDateString()}`,
            heading: HeadingLevel.HEADING_3,
        }),
        new Paragraph({ text: "", spacing: { after: 200 } }),
    ];

    if (findings.length === 0) {
        children.push(new Paragraph({ text: "No vulnerabilities were found during this scan." }));
    } else {
        findings.forEach((finding, index) => {
            children.push(new Paragraph({
                text: `${index + 1}. ${finding.title}`,
                heading: HeadingLevel.HEADING_2,
                spacing: { before: 400, after: 120 }
            }));

            const detailsTable = new Table({
                width: { size: 100, type: WidthType.PERCENTAGE },
                rows: [
                    new TableRow({
                        children: [
                            new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: "Severity", bold: true })] })] }),
                            new TableCell({ children: [new Paragraph({ text: finding.severity || 'Unknown' })] }),
                        ]
                    }),
                    new TableRow({
                        children: [
                            new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: "Description", bold: true })] })] }),
                            new TableCell({ children: [new Paragraph({ text: finding.description || 'No description provided' })] }),
                        ]
                    }),
                    new TableRow({
                        children: [
                            new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: "Remediation", bold: true })] })] }),
                            new TableCell({ children: [new Paragraph({ text: finding.remediation || 'No remediation provided' })] }),
                        ]
                    })
                ]
            });
            children.push(detailsTable);
        });
    }

    const doc = new Document({
        sections: [{
            properties: {},
            children: children
        }]
    });

    return await Packer.toBuffer(doc);
}
