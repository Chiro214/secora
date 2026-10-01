import crypto from 'crypto';

/**
 * Standardized Finding factory for all audit modules.
 * Produces objects conforming to the SECORA finding schema.
 */
export function createFinding({
    title,
    category,
    severity,
    cvssScore,
    endpoint,
    method,
    parameter = null,
    reproductionCurl,
    evidence,
    remediation
}) {
    return {
        id: `SECORA-${crypto.randomUUID().split('-')[0].toUpperCase()}`,
        title,
        category,
        severity,
        cvssScore,
        endpoint,
        method,
        ...(parameter && { parameter }),
        reproductionCurl,
        evidence,
        remediation
    };
}

/**
 * Build a cURL reproduction string from request details.
 */
export function buildCurl({ method, url, headers = {}, body = null }) {
    let cmd = `curl -X ${method} '${url}'`;
    for (const [k, v] of Object.entries(headers)) {
        cmd += ` -H '${k}: ${v}'`;
    }
    if (body) {
        const bodyStr = typeof body === 'string' ? body : JSON.stringify(body);
        cmd += ` -d '${bodyStr}'`;
    }
    return cmd;
}

/**
 * Build a standardized evidence block from baseline and audit request/response pairs.
 */
export function buildEvidence({ baselineRequest, baselineResponse, auditRequest, auditResponse, diffSummary }) {
    return {
        baselineRequest,
        baselineResponse,
        auditRequest,
        auditResponse,
        diffSummary
    };
}
