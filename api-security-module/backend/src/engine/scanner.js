/**
 * Engine for executing API Security Tests
 */

class ApiSecurityScanner {
    constructor(targetUrl, testConfig = {}, assetId = 'standalone-asset', endpointId = 'standalone-endpoint') {
        this.targetUrl = targetUrl;
        this.testConfig = testConfig; // Configuration specific to the selected tests
        this.assetId = assetId;
        this.endpointId = endpointId;
    }

    // Helper to enforce request timeouts
    async fetchWithTimeout(resource, options = {}) {
        const { timeout = 7500 } = options;
        const controller = new AbortController();
        const id = setTimeout(() => controller.abort(), timeout);
        
        try {
            const response = await fetch(resource, {
                ...options,
                signal: controller.signal
            });
            clearTimeout(id);
            return response;
        } catch (error) {
            clearTimeout(id);
            throw error;
        }
    }

    async runTests() {
        console.log(`Starting scan against: ${this.targetUrl}`);
        
        const findings = [];
        const testResults = [];
        const { idorConfig, workflowConfig, tenantBleedConfig } = this.testConfig;

        // 1. Basic IDOR Check
        if (idorConfig && idorConfig.attackerToken && idorConfig.victimResourceId && idorConfig.expectedVictimData) {
             const result = await this.checkIDOR(idorConfig);
             testResults.push({ test: "IDOR", status: result.status });
             if (result.finding) findings.push(result.finding);
        }

        // 2. Workflow Bypass Basic Check
        if (workflowConfig && workflowConfig.finalEndpoint && workflowConfig.freshToken) {
             const result = await this.checkWorkflowBypass(workflowConfig);
             testResults.push({ test: "Workflow Bypass", status: result.status });
             if (result.finding) findings.push(result.finding);
        }

        // 3. Multi-Tenant Data Bleed Basic Check
        if (tenantBleedConfig && tenantBleedConfig.tenantAToken && tenantBleedConfig.tenantBEndpoint && tenantBleedConfig.expectedTenantData) {
             const result = await this.checkTenantBleed(tenantBleedConfig);
             testResults.push({ test: "Tenant Bleed", status: result.status });
             if (result.finding) findings.push(result.finding);
        }

        return {
            testResults,
            findings,
            wafInfo: null // Matches the vulnTestEngine schema return shape
        };
    }

    async checkIDOR(config) {
        const url = `${this.targetUrl}/${config.victimResourceId}`;
        try {
            // Baseline Check: Confirm it's not a public endpoint
            const baselineResponse = await this.fetchWithTimeout(url);
            if (baselineResponse.ok) {
                console.log(`[IDOR] Baseline check failed: Endpoint ${url} appears to be publicly accessible.`);
                return {
                    status: "PUBLIC_NO_AUTH",
                    finding: this.buildFinding(
                        "Endpoint Accessible Without Authentication",
                        `Baseline check revealed that the endpoint ${url} is publicly accessible without any authentication tokens.`,
                        "MISCONFIGURATION", "LOW", 3.7, "API2:2023", "CWE-287",
                        "Verify if this endpoint is intentionally public. If sensitive data or state-changing actions are exposed, require authentication.",
                        ["https://owasp.org/API-Security/editions/2023/en/0x11-t10/"],
                        100,
                        [{ type: "REQUEST", title: "Unauthenticated Request", content: `GET ${url}` }]
                    )
                };
            }

            // Authenticated Check
            const response = await this.fetchWithTimeout(url, {
                headers: { 'Authorization': `Bearer ${config.attackerToken}` }
            });
            const responseBodyText = await response.text();
            
            // Check response.ok AND verify it actually contains victim data
            if (response.ok && responseBodyText.includes(config.expectedVictimData)) {
                return {
                    status: "FAIL", // Vulnerability found
                    finding: this.buildFinding(
                        "Broken Object Level Authorization (IDOR)",
                        `Successfully accessed victim resource ${config.victimResourceId} using the provided attacker token.`,
                        "AUTHORIZATION", "HIGH", 7.5, "API1:2023", "CWE-284",
                        "Ensure proper authorization checks are performed on every request. Validate that the logged-in user owns the requested resource.",
                        ["https://owasp.org/API-Security/editions/2023/en/0x11-t10/"],
                        100,
                        [
                            { type: "REQUEST", title: "IDOR Test Request", content: `GET ${url}` },
                            { type: "RESPONSE", title: "IDOR Test Response", content: `Status: ${response.status}\nBody: ${responseBodyText.substring(0, 500)}` }
                        ]
                    )
                };
            }
            return { status: "PASS", finding: null }; // Clean rejection
        } catch (e) {
            console.error(`[IDOR] Network/Connection error against ${url}:`, e.message);
            return { status: "ERROR", finding: null };
        }
    }

    async checkWorkflowBypass(config) {
        const method = (config.method || 'POST').toUpperCase();
        const isIdempotent = ['GET', 'HEAD', 'OPTIONS'].includes(method);
        
        try {
            // Baseline Check: Only run for idempotent methods or if explicitly flagged as safe
            if (isIdempotent || config.safeToDoubleCall) {
                const baselineResponse = await this.fetchWithTimeout(config.finalEndpoint, { method });
                if (baselineResponse.ok) {
                    console.log(`[Workflow Bypass] Baseline check failed: Endpoint ${config.finalEndpoint} appears to be publicly accessible.`);
                    return {
                        status: "PUBLIC_NO_AUTH",
                        finding: this.buildFinding(
                            "Endpoint Accessible Without Authentication",
                            `Baseline check revealed that the endpoint ${config.finalEndpoint} is publicly accessible without any authentication tokens.`,
                            "MISCONFIGURATION", "LOW", 3.7, "API2:2023", "CWE-287",
                            "Verify if this endpoint is intentionally public. If sensitive data or state-changing actions are exposed, require authentication.",
                            ["https://owasp.org/API-Security/editions/2023/en/0x11-t10/"],
                            100,
                            [{ type: "REQUEST", title: "Unauthenticated Request", content: `${method} ${config.finalEndpoint}` }]
                        )
                    };
                }
            }

            // Authenticated Check
            const response = await this.fetchWithTimeout(config.finalEndpoint, {
                method,
                headers: { 'Authorization': `Bearer ${config.freshToken}` }
            });
            const responseBodyText = await response.text();
            
            const isErrorBody = /error|failed|invalid/i.test(responseBodyText);
            
            if (response.ok && !isErrorBody) {
                let description = `Successfully accessed the final workflow endpoint ${config.finalEndpoint} with a fresh token that hasn't completed prerequisites.`;
                
                if (!isIdempotent && !config.safeToDoubleCall) {
                    description += " (Note: Public accessibility could not be independently verified via baseline request for this non-idempotent method without risking duplicate side effects.)";
                }

                return {
                    status: "FAIL", // Vulnerability found
                    finding: this.buildFinding(
                        "Workflow Bypass (State Machine Skipping)",
                        description,
                        "BUSINESS LOGIC", "HIGH", 7.5, "API6:2023", "CWE-841",
                        "Enforce strict state validation. The server must verify that the user's session is in the correct state to access this endpoint.",
                        ["https://owasp.org/API-Security/editions/2023/en/0x11-t10/"],
                        100,
                        [
                            { type: "REQUEST", title: "Workflow Bypass Test Request", content: `${method} ${config.finalEndpoint}` },
                            { type: "RESPONSE", title: "Workflow Bypass Test Response", content: `Status: ${response.status}\nBody: ${responseBodyText.substring(0, 500)}` }
                        ]
                    )
                };
            }
            return { status: "PASS", finding: null }; // Clean rejection
        } catch (e) {
            console.error(`[Workflow Bypass] Network/Connection error against ${config.finalEndpoint}:`, e.message);
            return { status: "ERROR", finding: null };
        }
    }

    async checkTenantBleed(config) {
        try {
            // Baseline Check: Confirm it's not a public endpoint
            const baselineResponse = await this.fetchWithTimeout(config.tenantBEndpoint);
            if (baselineResponse.ok) {
                console.log(`[Tenant Bleed] Baseline check failed: Endpoint ${config.tenantBEndpoint} appears to be publicly accessible.`);
                return {
                    status: "PUBLIC_NO_AUTH",
                    finding: this.buildFinding(
                        "Endpoint Accessible Without Authentication",
                        `Baseline check revealed that the endpoint ${config.tenantBEndpoint} is publicly accessible without any authentication tokens.`,
                        "MISCONFIGURATION", "LOW", 3.7, "API2:2023", "CWE-287",
                        "Verify if this endpoint is intentionally public. If sensitive data or state-changing actions are exposed, require authentication.",
                        ["https://owasp.org/API-Security/editions/2023/en/0x11-t10/"],
                        100,
                        [{ type: "REQUEST", title: "Unauthenticated Request", content: `GET ${config.tenantBEndpoint}` }]
                    )
                };
            }

            // Authenticated Check
            const response = await this.fetchWithTimeout(config.tenantBEndpoint, {
                headers: { 'Authorization': `Bearer ${config.tenantAToken}` }
            });
            const responseBodyText = await response.text();
            
            if (response.ok && responseBodyText.includes(config.expectedTenantData)) {
                return {
                    status: "FAIL", // Vulnerability found
                    finding: this.buildFinding(
                        "Multi-Tenant Data Bleed",
                        `Successfully accessed data belonging to another tenant at ${config.tenantBEndpoint} using Tenant A's token.`,
                        "AUTHORIZATION", "CRITICAL", 9.1, "API1:2023", "CWE-200",
                        "Enforce robust multi-tenant isolation. All queries must automatically filter by the tenant ID associated with the active token.",
                        ["https://owasp.org/API-Security/editions/2023/en/0x11-t10/"],
                        100,
                        [
                            { type: "REQUEST", title: "Tenant Isolation Test Request", content: `GET ${config.tenantBEndpoint}` },
                            { type: "RESPONSE", title: "Tenant Isolation Test Response", content: `Status: ${response.status}\nBody: ${responseBodyText.substring(0, 500)}` }
                        ]
                    )
                };
            }
            return { status: "PASS", finding: null }; // Clean rejection
        } catch (e) {
            console.error(`[Tenant Bleed] Network/Connection error against ${config.tenantBEndpoint}:`, e.message);
            return { status: "ERROR", finding: null };
        }
    }

    buildFinding(title, description, category, severity, cvss, owasp, cwe, remediation, references, confidence, evidence) {
        return {
            assetId: this.assetId,
            endpointId: this.endpointId,
            title, description, category, severity, cvss, owasp, cwe, remediation, references,
            detectedBy: "api-security-engine", confidence, evidence
        };
    }
}

export default ApiSecurityScanner;
