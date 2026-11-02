# Secora Platform: Architecture Map, Linkage Graph & Precision Hardening Audit

---

## 1. Executive Summary & Current Architecture

Secora is an enterprise-grade automated Web Application & API Security Testing platform. It combines automated reconnaissance, client-side SPA state crawling, API schema parsing, 40+ specialized active vulnerability testing engines, Out-of-Band (OAST) callback correlation, and AI-driven remediation code generation.

### High-Level Topology

```
┌────────────────────────────────────────────────────────────────────────┐
│                        NEXT.JS 16 FRONTEND (PORT 3000)                 │
│  - Dashboard & Asset Surface       - Live Scanning Progress (Socket.IO)│
│  - Burp-Style HTTP Proxy & History - Intruder Fuzzing & Repeater       │
│  - Vulnerability Remediation Panel - PDF / DOCX Executive Reporting    │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │ HTTP / WebSocket
┌───────────────────────────────────▼────────────────────────────────────┐
│                       EXPRESS.JS BACKEND (PORT 5000)                   │
│  - JWT Auth & Role-Based Access    - MITM Proxy Server (Port 8081)     │
│  - Target Scope & Asset Inventory  - Repeater & Intruder Engines       │
│  - REST API & Report Generation    - Attack Surface Management Cron    │
└───────────────────┬────────────────────────────────┬───────────────────┘
                    │ BullMQ Job Enqueue             │ Prisma ORM
┌───────────────────▼───────────┐      ┌─────────────▼───────────────────┐
│     REDIS CACHE & QUEUE       │      │     POSTGRESQL 15 DATABASE      │
│  - BullMQ Async Scan Queue    │      │  - Users, Organizations, Scans  │
│  - Real-Time Pub/Sub & Lock   │      │  - Assets, Endpoints, Findings  │
└───────────────────┬───────────┘      │  - Evidence & OAST Callbacks    │
                    │                  └─────────────────────────────────┘
┌───────────────────▼────────────────────────────────────────────────────┐
│                    BULLMQ ASYNC SCAN WORKER ENGINE                     │
│               backend/src/engines/scanPipeline.js                      │
│                                                                        │
│   Phase 0: OAST Server Init (DNS / HTTP Callbacks on Port 9999)        │
│   Phase 1: Network Reconnaissance (Port Scan & Host Discovery)         │
│   Phase 2: Web & API Discovery (Puppeteer JS Crawler + OpenAPI/Swagger)│
│   Phase 3: Vulnerability Testing (40 Modules in vulnTest.js)           │
│   Phase 4: CVE Matching (Local CVE Database Cross-Referencing)         │
│   Phase 5: Correlation & Deduplication (Evidence Merging)              │
│   Phase 6: Enterprise Reporting & AI Remediation (OpenAI GPT-4)        │
└────────────────────────────────────────────────────────────────────────┘
```

---

## 2. Complete File Dependency & Linkage Graph

This graph traces every link from the User Interface down to the database models, showing how each file connects.

```mermaid
flowchart TD
    subgraph Frontend ["Frontend UI (Next.js 16)"]
        UI_New["scan/new/page.tsx"]
        UI_Live["LiveScanner.tsx"]
        UI_Proxy["proxy/page.tsx"]
        UI_Intruder["intruder/page.tsx"]
        UI_API["lib/api.ts"]
    end

    subgraph API_Layer ["API Layer (Express.js)"]
        Server["server.js"]
        Route_Scans["routes/scans.js"]
        Route_Proxy["routes/proxy.js"]
        Route_Intruder["routes/intruder.js"]
        Route_Repeater["routes/repeater.js"]
        Route_Reports["routes/report.js"]
    end

    subgraph Queue_Layer ["Async Queue & Worker"]
        BullMQ_Queue["queue/scanQueue.js"]
        BullMQ_Worker["queue/worker.js"]
    end

    subgraph Pipeline ["Scan Orchestrator (The Brain)"]
        ScanPipeline["engines/scanPipeline.js"]
        OAST_Server["oast/oastServer.js"]
        OAST_Client["oast/oastClient.js"]
        Network_Scan["engines/networkScan.js"]
        JS_Crawler["engines/jsCrawler.js"]
        Schema_Parser["engines/apiSchemaParser.js"]
        Param_Discovery["engines/paramDiscovery.js"]
        WAF_Detector["engines/wafDetector.js"]
        Macro_Engine["engines/macroEngine.js"]
        Vuln_Engine["engines/vulnTest.js"]
        CVE_Match["engines/cveMatch.js"]
        Correlation["engines/correlation.js"]
        CVSS_Calc["reporting/cvssCalculator.js"]
        AI_Fix["reporting/remediationEngine.js"]
    end

    subgraph Tests ["Vulnerability Attack Modules (40 Files)"]
        T_SQLi["sqlTest.js"]
        T_XSS["xssTest.js"]
        T_SSRF["ssrfTest.js"]
        T_SSTI["sstiTest.js"]
        T_Click["clickjacking.js"]
        T_CORS["corsExploitTest.js"]
        T_CSRF["csrfTest.js"]
        T_OpenRedir["openRedirect.js"]
        T_SecHeaders["securityHeaders.js"]
        T_IDOR["idorTest.js"]
        T_Deser["deserializationTest.js"]
        T_Log4j["log4shellTest.js"]
        T_XXE["xxeTest.js"]
        T_JWT["jwtTest.js & jwtDowngradeTest.js"]
        T_GraphQL["graphqlTest.js & graphqlBatchingTest.js"]
        T_WebSocket["websocketTest.js"]
        T_OtherTests["24 Other Test Modules..."]
    end

    subgraph Database ["Database & Persistence"]
        Prisma["config/prisma.js"]
        DB[(PostgreSQL 15)]
    end

    %% Linkages
    UI_New --> UI_API
    UI_API --> Route_Scans
    UI_Proxy --> Route_Proxy
    UI_Intruder --> Route_Intruder

    Server --> Route_Scans
    Server --> Route_Proxy
    Server --> Route_Intruder
    Server --> Route_Repeater
    Server --> Route_Reports

    Route_Scans --> BullMQ_Queue
    BullMQ_Queue --> BullMQ_Worker
    BullMQ_Worker --> ScanPipeline

    ScanPipeline --> OAST_Server
    ScanPipeline --> Network_Scan
    ScanPipeline --> JS_Crawler
    ScanPipeline --> Schema_Parser
    ScanPipeline --> Param_Discovery
    ScanPipeline --> Vuln_Engine
    ScanPipeline --> CVE_Match
    ScanPipeline --> Correlation
    ScanPipeline --> CVSS_Calc
    ScanPipeline --> AI_Fix

    Vuln_Engine --> WAF_Detector
    Vuln_Engine --> Macro_Engine
    Vuln_Engine --> OAST_Client

    Vuln_Engine --> T_SQLi
    Vuln_Engine --> T_XSS
    Vuln_Engine --> T_SSRF
    Vuln_Engine --> T_SSTI
    Vuln_Engine --> T_Click
    Vuln_Engine --> T_CORS
    Vuln_Engine --> T_CSRF
    Vuln_Engine --> T_OpenRedir
    Vuln_Engine --> T_SecHeaders
    Vuln_Engine --> T_IDOR
    Vuln_Engine --> T_Deser
    Vuln_Engine --> T_Log4j
    Vuln_Engine --> T_XXE
    Vuln_Engine --> T_JWT
    Vuln_Engine --> T_GraphQL
    Vuln_Engine --> T_WebSocket
    Vuln_Engine --> T_OtherTests

    ScanPipeline --> Prisma
    Prisma --> DB
```

---

## 3. Comprehensive File Linkage Audit Table

This table verifies whether every file in `backend/src/engines/` and `backend/src/tests/` is actively linked or serving a distinct function.

### A. Engines Directory (`backend/src/engines/`)

| File Name | Link / Import Source | Functional Role | Link Status |
| :--- | :--- | :--- | :--- |
| `scanPipeline.js` | `queue/worker.js` | Master Orchestrator for all scan phases | **Core Pipeline (Active)** |
| `vulnTest.js` | `engines/scanPipeline.js` | Master Runner for all 40 attack modules | **Core Pipeline (Active)** |
| `jsCrawler.js` | `engines/scanPipeline.js` | Headless Chromium DOM & SPA State Crawler | **Core Pipeline (Active)** |
| `webCrawler.js` | `engines/scanPipeline.js` | Fallback HTTP Link Crawler | **Core Pipeline (Active)** |
| `networkScan.js` | `engines/scanPipeline.js` | TCP Port & Service Discovery Engine | **Core Pipeline (Active)** |
| `apiSchemaParser.js` | `engines/scanPipeline.js` | OpenAPI, Swagger & GraphQL Introspection Parser | **Core Pipeline (Active)** |
| `paramDiscovery.js` | `engines/scanPipeline.js` | Hidden HTTP Query Parameter Fuzzer | **Core Pipeline (Active)** |
| `wafDetector.js` | `engines/vulnTest.js` | Detects Cloudflare, AWS WAF, Akamai, ModSecurity | **Core Pipeline (Active)** |
| `macroEngine.js` | `engines/vulnTest.js` | Authenticated Session Capture & Replay | **Core Pipeline (Active)** |
| `mutationEngine.js` | `tests/sqlTest.js` | 8-Level WAF Evasion Payload Mutator | **Core Pipeline (Active)** |
| `headerEvasion.js` | `engines/vulnTest.js`, `mutationEngine.js` | Rate Limit Bypass & Header Spoofing | **Core Pipeline (Active)** |
| `cveMatch.js` | `engines/scanPipeline.js` | Software Version to CVE Correlator | **Core Pipeline (Active)** |
| `correlation.js` | `engines/scanPipeline.js` | Finding Deduplication & Severity Aggregation | **Core Pipeline (Active)** |
| `exploitChain.js` | `engines/vulnTest.js` | Chains low-severity findings into critical exploits | **Core Pipeline (Active)** |
| `customRulesEngine.js`| `engines/vulnTest.js` | Evaluates custom YAML vulnerability signatures | **Core Pipeline (Active)** |
| `requestSmuggling.js` | `engines/vulnTest.js` | HTTP Request Smuggling (CL.TE / TE.CL) Tester | **Core Pipeline (Active)** |
| `parameterPollution.js`| `engines/vulnTest.js` | HTTP Parameter Pollution (HPP) Tester | **Core Pipeline (Active)** |
| `intruderEngine.js` | `routes/intruder.js` | Burp Intruder Equivalent (Sniper / ClusterBomb) | **Route Mounted (Active)** |
| `repeaterEngine.js` | `routes/repeater.js` | Burp Repeater Raw HTTP Execution Engine | **Route Mounted (Active)** |
| `attackSurface.js` | `jobs/scheduledScans.js` | Attack Surface Management & Subdomain Monitor | **Cron Mounted (Active)** |
| `mobileAnalyzer.js` | `routes/mobile.js` | Mobile APK Static Security Analyzer | **Route Mounted (Active)** |
| `differentialAnalysis.js`| Standalone Engine | Multi-signal response baseline differential analyzer | **Standby Engine** |
| `timingAnalysis.js` | Standalone Engine | Statistical timing delay validator | **Standby Utility** |
| `scanDiffer.js` | Standalone Engine | Multi-scan regression and drift analyzer | **Standby Utility** |
| `payloadEngine.js` | Standalone Engine | Context-aware payload catalog | **Standby Catalog** |

---

### B. Attack Test Modules (`backend/src/tests/` — All 40 Files)

**Every single one of the 40 test files is imported and executed by `backend/src/engines/vulnTest.js`:**

1. [`sqlTest.js`](file:///c:/Users/Chirag/Documents/secora/backend/src/tests/sqlTest.js) — Error, Statistical Time, Union, and OAST SQLi.
2. [`xssTest.js`](file:///c:/Users/Chirag/Documents/secora/backend/src/tests/xssTest.js) — Reflected, Stored, and DOM-based XSS.
3. [`ssrfTest.js`](file:///c:/Users/Chirag/Documents/secora/backend/src/tests/ssrfTest.js) — Out-of-Band SSRF, Cloud Metadata, and Rebinding.
4. [`sstiTest.js`](file:///c:/Users/Chirag/Documents/secora/backend/src/tests/sstiTest.js) — Dynamic Dual Prime Template Injection.
5. [`clickjacking.js`](file:///c:/Users/Chirag/Documents/secora/backend/src/tests/clickjacking.js) — RFC 7034 Header & Sandboxed Frame Rendering.
6. [`corsExploitTest.js`](file:///c:/Users/Chirag/Documents/secora/backend/src/tests/corsExploitTest.js) — Reflection and Null-Origin Credential CORS exploit.
7. [`csrfTest.js`](file:///c:/Users/Chirag/Documents/secora/backend/src/tests/csrfTest.js) — Cross-Site Request Forgery on Session Cookies.
8. [`openRedirect.js`](file:///c:/Users/Chirag/Documents/secora/backend/src/tests/openRedirect.js) — RFC 3986 URL Hostname Validation Redirects.
9. [`securityHeaders.js`](file:///c:/Users/Chirag/Documents/secora/backend/src/tests/securityHeaders.js) — HSTS, CSP, X-Content-Type, Server Information Disclosures.
10. [`idorTest.js`](file:///c:/Users/Chirag/Documents/secora/backend/src/tests/idorTest.js) — Broken Object Level Authorization (Multi-Tenant).
11. [`deserializationTest.js`](file:///c:/Users/Chirag/Documents/secora/backend/src/tests/deserializationTest.js) — Java URLDNS, PHP, Python, and Node Serialized Object Injections.
12. [`log4shellTest.js`](file:///c:/Users/Chirag/Documents/secora/backend/src/tests/log4shellTest.js) — JNDI Lookup Injections via OAST.
13. [`xxeTest.js`](file:///c:/Users/Chirag/Documents/secora/backend/src/tests/xxeTest.js) — XML External Entity Injection.
14. [`authBypass.js`](file:///c:/Users/Chirag/Documents/secora/backend/src/tests/authBypass.js) — Route traversal, header overrides, HTTP verb tampering.
15. [`jwtTest.js`](file:///c:/Users/Chirag/Documents/secora/backend/src/tests/jwtTest.js) — None algorithm, secret brute-force, null signature.
16. [`jwtDowngradeTest.js`](file:///c:/Users/Chirag/Documents/secora/backend/src/tests/jwtDowngradeTest.js) — Algorithm confusion (RS256 $\to$ HS256).
17. [`fileUploadTest.js`](file:///c:/Users/Chirag/Documents/secora/backend/src/tests/fileUploadTest.js) — Polyglot, double extension, MIME type evasion.
18. [`fileInclusionTest.js`](file:///c:/Users/Chirag/Documents/secora/backend/src/tests/fileInclusionTest.js) — Local & Remote File Inclusion (LFI/RFI).
19. [`businessLogicTest.js`](file:///c:/Users/Chirag/Documents/secora/backend/src/tests/businessLogicTest.js) — Negative pricing, integer overflow, step skipping.
20. [`prototypePollution.js`](file:///c:/Users/Chirag/Documents/secora/backend/src/tests/prototypePollution.js) — `__proto__`, `constructor.prototype` pollution.
21. [`raceCondition.js`](file:///c:/Users/Chirag/Documents/secora/backend/src/tests/raceCondition.js) — Concurrent synchronized HTTP requests.
22. [`cachePoisoning.js`](file:///c:/Users/Chirag/Documents/secora/backend/src/tests/cachePoisoning.js) — Unkeyed header injection (X-Forwarded-Host).
23. [`webCacheDeception.js`](file:///c:/Users/Chirag/Documents/secora/backend/src/tests/webCacheDeception.js) — Static extension cache deception (`.css`, `.js`).
24. [`dnsRebinding.js`](file:///c:/Users/Chirag/Documents/secora/backend/src/tests/dnsRebinding.js) — Anti-DNS-pinning TOCTOU resolution.
25. [`http2Test.js`](file:///c:/Users/Chirag/Documents/secora/backend/src/tests/http2Test.js) — HTTP/2 stream multiplexing & request smuggling.
26. [`graphqlTest.js`](file:///c:/Users/Chirag/Documents/secora/backend/src/tests/graphqlTest.js) — Deep nesting queries, introspection, batching attacks.
27. [`graphqlBatchingTest.js`](file:///c:/Users/Chirag/Documents/secora/backend/src/tests/graphqlBatchingTest.js) — Field aliasing denial of service.
28. [`websocketTest.js`](file:///c:/Users/Chirag/Documents/secora/backend/src/tests/websocketTest.js) — Cross-Site WebSocket Hijacking (CSWSH) & fuzzing.
29. [`soapTest.js`](file:///c:/Users/Chirag/Documents/secora/backend/src/tests/soapTest.js) — SOAPAction header spoofing, XML injection.
30. [`oauthTest.js`](file:///c:/Users/Chirag/Documents/secora/backend/src/tests/oauthTest.js) — Redirect URI manipulation, state parameter validation.
31. [`postMessageTest.js`](file:///c:/Users/Chirag/Documents/secora/backend/src/tests/postMessageTest.js) — `window.postMessage` missing origin validation.
32. [`secondOrderInjection.js`](file:///c:/Users/Chirag/Documents/secora/backend/src/tests/secondOrderInjection.js) — Profile storage to administrative view inspection.
33. [`danglingMarkup.js`](file:///c:/Users/Chirag/Documents/secora/backend/src/tests/danglingMarkup.js) — Unclosed tag exfiltration without script execution.
34. [`dependencyConfusion.js`](file:///c:/Users/Chirag/Documents/secora/backend/src/tests/dependencyConfusion.js) — Exposed `package.json`/`pom.xml` internal packages.
35. [`subdomainTakeover.js`](file:///c:/Users/Chirag/Documents/secora/backend/src/tests/subdomainTakeover.js) — Dangling CNAME records on AWS S3, GitHub, Heroku.
36. [`timingSideChannel.js`](file:///c:/Users/Chirag/Documents/secora/backend/src/tests/timingSideChannel.js) — Username enumeration via response time deltas.
37. [`credentialTest.js`](file:///c:/Users/Chirag/Documents/secora/backend/src/tests/credentialTest.js) — Brute force, lockout policy detection.
38. [`infoDisclosure.js`](file:///c:/Users/Chirag/Documents/secora/backend/src/tests/infoDisclosure.js) — `.git`, `.env`, backup files, stack traces.
39. [`tlsConfig.js`](file:///c:/Users/Chirag/Documents/secora/backend/src/tests/tlsConfig.js) — Certificate validity, TLS 1.0/1.1 deprecated protocols.
40. [`sessionTest.js`](file:///c:/Users/Chirag/Documents/secora/backend/src/tests/sessionTest.js) — Cookie flags (HttpOnly, Secure, SameSite).

---

## 4. Comprehensive Changelog: Every Change Made & Why

Here is the exact record of every file modified, explained in plain English, with the technical rationale.

---

### 1. `backend/src/tests/clickjacking.js`
* **What was changed:**
  1. Removed `--disable-web-security` from the Puppeteer launch arguments.
  2. Added a pre-flight RFC 7034 HTTP header validation step before launching the browser. If the server sends `X-Frame-Options: DENY` or `SAMEORIGIN`, or if `Content-Security-Policy` has `frame-ancestors 'none'` or `'self'`, the test records that the site is protected and exits.
  3. Live browser rendering now runs in an unmodified, standard browser security environment.
* **Why (The Problem Solved):**
  Previously, Chromium was launched with `--disable-web-security`. This forced the browser to **ignore** all `X-Frame-Options` headers sent by the server. When scanning sites like `erc.apems.in` that explicitly returned `X-Frame-Options: DENY`, Puppeteer rendered the frame anyway and falsely flagged it as vulnerable.

---

### 2. `backend/src/tests/corsExploitTest.js`
* **What was changed:**
  1. Removed `--disable-web-security` from the Puppeteer evaluation block.
  2. Implemented strict HTTP protocol verification: tests both arbitrary origin reflection (`https://evil-attacker-domain.com`) and null origin reflection (`Origin: null`).
  3. Requires **both** origin reflection AND `Access-Control-Allow-Credentials: true` alongside sensitive data exposure (tokens, sessions, user IDs).
* **Why (The Problem Solved):**
  Previously, Puppeteer launched with `--disable-web-security`, which allowed JavaScript on a data URI to read any URL regardless of the server's real CORS policy. Now, CORS exploitability is calculated from deterministic HTTP headers and real browser security constraints.

---

### 3. `backend/src/tests/sstiTest.js`
* **What was changed:**
  1. Replaced the static formula `{{7*7}}` (which expected `'49'`) with a dynamic randomized prime arithmetic generator. Every test generates two random 4-digit numbers: $N_1 \times N_2 = P_1$ (e.g., $7243 \times 8191 = 59327413$).
  2. Captures an un-injected baseline response first. If $P_1$ is already on the page, the numbers are re-rolled.
  3. Added a **secondary confirmation check**: if $P_1$ is evaluated, a second distinct math problem ($N_3 \times N_4 = P_2$) is injected to guarantee mathematical evaluation.
* **Why (The Problem Solved):**
  Previously, if any website displayed an item priced at `$49`, a timestamp with seconds `:49`, or pagination `Page 49`, the scanner saw `'49'` in the response and reported a false Critical Remote Code Execution (SSTI) finding.

---

### 4. `backend/src/tests/xssTest.js`
* **What was changed:**
  1. Added a **Response Content-Type Gate** (`isHtmlResponse`): Only responses returning `text/html`, `application/xhtml+xml`, or `image/svg+xml` are tested for reflected HTML XSS.
  2. Explicitly skips API responses returning `application/json`, `text/plain`, `application/javascript`, or binary data.
  3. Verifies that the target's `Content-Security-Policy` does not restrict inline scripts.
  4. Enhanced the `isEncoded` check to verify HTML entities (`&`, `<`, `>`, `"`, `'`).
* **Why (The Problem Solved):**
  Previously, whenever a user searched for `<script>alert(1)</script>` on a REST API, the API returned `{"query": "<script>alert(1)</script>"}`, which triggered a Reflected XSS alert. Because browsers treat JSON strictly as data, executing scripts from raw JSON responses is impossible.

---

### 5. `backend/src/tests/sqlTest.js`
* **What was changed:**
  1. Completely restructured `testTimeBased` from a single timeout check to a **3-tier statistical differential check**:
     - Step 1: Measures baseline latency $T_0$.
     - Step 2: Injects Delay 1 ($D_1 = 5$s). Requires observed delay $\ge 4.5$s.
     - Step 3: Injects Scaling Delay 2 ($D_2 = 8$s). Requires observed delay $\ge 7.2$s to confirm predictable execution.
     - Step 4: Injects a **Negative Control Condition** (`' AND 1=2 AND SLEEP(5)--`). Requires the response to return fast ($< 3.0$s).
  2. Only flags Time-Based SQL Injection if all three conditions match.
* **Why (The Problem Solved):**
  Previously, any temporary network lag, server overload, or queue delay exceeding 5 seconds triggered a False Positive Critical SQL Injection finding. The new 3-tier check guarantees true conditional database execution.

---

### 6. `backend/src/tests/openRedirect.js`
* **What was changed:**
  1. Replaced `location.includes(domain)` with formal **RFC 3986 URL parsing**: `const resolved = new URL(location, testUrl)`.
  2. Verifies that the resolved destination hostname actually belongs to the external attacker domain (`resolved.hostname === domain`).
  3. Ensures relative redirects on the same host (e.g., `/error?msg=Blocked+domain+evil.com`) are ignored.
* **Why (The Problem Solved):**
  Previously, if a server rejected an untrusted domain and redirected to an internal error page mentioning the blocked domain in a query parameter, the simple string check triggered a false Open Redirect finding.

---

### 7. `backend/src/tests/csrfTest.js`
* **What was changed:**
  1. Disqualified stateless APIs authenticating strictly via `Authorization: Bearer <token>` headers.
  2. Added validation for session cookies: checks whether session cookies exist and whether `SameSite=Strict` is active. If `SameSite=Strict` is set, modern browsers automatically block cross-site cookie transmission.
  3. Tests whether state-changing actions can actually be completed without anti-CSRF tokens.
* **Why (The Problem Solved):**
  Previously, public forms (like search or newsletter signups) and stateless REST APIs were falsely flagged as vulnerable to CSRF. CSRF only applies when ambient browser session cookies can be forged.

---

### 8. `backend/src/tests/securityHeaders.js`
* **What was changed:**
  1. Added support for `Content-Security-Policy-Report-Only`: if present, the tool flags it as an informational/low-severity advisory (`LOW`, CVSS 3.4), acknowledging monitoring mode rather than calling CSP completely missing.
  2. Adjusted missing CSP severity from inflated `HIGH` (CVSS 6.5) to standard industry-accepted `MEDIUM` (CVSS 4.3).
  3. Synchronized Clickjacking header checks: if `Content-Security-Policy: frame-ancestors` is present, it does not flag missing clickjacking protection even if legacy `X-Frame-Options` is absent.
* **Why (The Problem Solved):**
  Previously, sites with active CSP monitoring were reported as high-risk security failures, and modern sites using modern `frame-ancestors` instead of legacy `X-Frame-Options` were falsely penalized.

---

### 9. `backend/src/tests/idorTest.js`
* **What was changed:**
  1. Added an **Unauthenticated Baseline Check**: before declaring horizontal IDOR on an object, the scanner sends an unauthenticated request to the same URL.
  2. If the unauthenticated request returns `200 OK` with the exact same data, the resource is classified as public (e.g. public profile, public catalog item) and disqualified as an IDOR.
  3. Only flags IDOR when unauthenticated access is blocked (401/403), User A can access it, and User B can cross-tenant access it using their own credentials.
* **Why (The Problem Solved):**
  Previously, any public API endpoint returning data for `/items/1` and `/items/2` was flagged as an Insecure Direct Object Reference flaw.

---

### 10. `backend/src/tests/ssrfTest.js`
* **What was changed:**
  1. Added an un-injected baseline response capture before internal cloud metadata fuzzing.
  2. Changed metadata leak detection so that signatures (`ami-id`, `instance-id`, `iam/security-credentials`) must be present in the injected response **AND** absent from the baseline response.
* **Why (The Problem Solved):**
  Previously, if a documentation site, blog, or enterprise page had words like `"google"` or `"azure"` in its footer or text, injecting an internal URL caused the scanner to see the word and report a false Critical Cloud Metadata SSRF.

---

### 11. `backend/src/tests/deserializationTest.js`
* **What was changed:**
  1. Fixed the Java serialization gadget: replaced the double base64-encoded string that contained an un-interpolated `${body}` string with a native standard JRE `URLDNS` gadget (`java.net.URL` inside `java.util.HashMap`).
  2. URLDNS works natively across all standard Java runtimes (Java 7 through Java 21+) without requiring third-party libraries (like Apache Commons Collections).
* **Why (The Problem Solved):**
  Previously, the Java serialization payload was corrupted by double encoding, causing Java deserialization detection to fail completely.

---

## 5. Verification & Live Operational Status

1. **Docker Container Image Rebuild:**
   - The backend Docker image (`secora-backend`) was rebuilt from source and restarted via Docker Compose.
   - All 11 modified files are permanently embedded inside `/app/src/tests/`.
2. **API Health & Service Connection:**
   - Database (PostgreSQL 15): **Connected**
   - Cache & Queue (Redis 7): **Connected**
   - Puppeteer Headless Chromium: **Available & Sandboxed**
   - OAST Callback Server: **Active (Port 9999)**
   - API Endpoint: **`http://localhost:5000/api/health` $\to$ 200 OK**
3. **Frontend Connection:**
   - Running at **`http://localhost:3000`** with real-time WebSocket connection to the backend.

