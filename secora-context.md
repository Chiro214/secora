# Secora — AI-Powered Web Vulnerability Analyzer (In-Depth Technical Context)

This document provides a highly detailed, comprehensive A-Z overview of the **Secora** project, specifically focusing on the internal architecture, database schema, data flow, background queuing, and vulnerability engines. This is intended to give an LLM (like Claude) complete contextual awareness of how the system operates under the hood.

---

## 1. High-Level Architecture & Components

The application is built on a decoupled, microservices-inspired architecture using a **Next.js Frontend** and a **Node.js/Express Backend**.

### Frontend (Next.js App Router)
- **Framework:** Next.js (React 19) with TypeScript.
- **UI:** TailwindCSS v4 with Framer Motion for deep cyber-themed 3D animations (e.g., `Globe3D`, `CyberGrid`).
- **Communication:** Makes REST API calls to the backend and listens to real-time `Socket.io` events to update scan progress dynamically.
- **Key Modules:** 
  - **Dashboard:** Threat overview and live scan status.
  - **Scans & Targets:** Initiate scans (Full VAPT, Quick Recon) on domains/IPs.
  - **Vulnerabilities:** AI Fix Panel that shows remediation code.

### Backend (Node.js/Express)
- **API Layer:** Express.js handling auth, organization management, and initiating scans.
- **Database Layer:** Prisma ORM connected to a PostgreSQL/SQLite database (using `better-sqlite3`).
- **Scan Engine Pipeline:** The core logic located in `backend/src/engines/scanPipeline.js`.
- **Background Jobs (BullMQ):** Uses Redis to queue scans asynchronously. Workers process the queue without blocking the API.
- **OAST Server:** A standalone Out-of-Band Security Testing server that listens for blind payloads (DNS/HTTP callbacks).
- **WebSockets:** Emits granular phase updates to the frontend via Socket.io.

---

## 2. Database Schema & Data Models (`schema.prisma`)

The system relies on heavily relational models to track assets, vulnerabilities, and scans.

1. **User & Auth:** `Organization`, `User`, `UserRole` (Admin, Pentester, Viewer).
2. **Targets & Assets:**
   - `Target`: The root entity (e.g., `example.com`). Tracks scope (`allowSubdomains`, `excludePatterns`) and ownership verification.
   - `Asset`: Discovered hosts, IPs, or services associated with a Target (e.g., `api.example.com`).
   - `Endpoint`: Specific URLs discovered during crawling, including methods, parameters, and headers.
3. **Scans & Findings:**
   - `Scan`: Tracks scan execution, profile (FULL_VAPT, QUICK_RECON), status, and duration.
   - `Finding`: A discovered vulnerability. Contains `severity`, `category` (OWASP), `cvssVector`, `cveId`, `businessImpact`, and `complianceMappings`.
   - `Evidence`: Proof of the finding (raw Request, Response, Payload, or OAST Callback data).
4. **OAST & Advanced:**
   - `OASTCallback`: Logs out-of-band hits to correlate with blind vulnerabilities.
   - `Macro`: Pre-recorded authentication sequences (login steps) that the scanner uses to test authenticated areas.
   - `CustomTemplate`: YAML-based custom vulnerability rules.

---

## 3. The Complete Scan Lifecycle (Data Flow)

When a user clicks "Start Scan", the following intricate flow occurs:

### Step 1: Enqueuing the Job
1. Frontend calls `POST /api/scans` with the Target ID and Scan Profile.
2. The Express API saves a new `Scan` record in Prisma with status `QUEUED`.
3. The API pushes the job into the **BullMQ `scanQueue`** (Redis) and returns a 200 OK to the client.

### Step 2: Worker Processing (`worker.js`)
1. The BullMQ Worker picks up the job. The worker has a defined concurrency (e.g., 2 simultaneous scans).
2. If a job fails continuously, the worker routes it to a Dead Letter Queue (DLQ).
3. The worker invokes `executeScanPipeline()` in `backend/src/engines/scanPipeline.js`.

### Step 3: Phase 0 - OAST Server Initialization
- The pipeline starts the Out-of-Band Security Testing (OAST) server. This gives the scan a unique callback domain/IP. If a payload (like Log4Shell) triggers an external DNS/HTTP request, the OAST server catches it and logs it in `OASTCallback` to prove the vulnerability exists.

### Step 4: Phase 1 - Network Reconnaissance
- Executes `networkScanEngine()`. Scans ports and services using custom logic or Nmap integrations.
- Discovered hosts are saved as `Asset` models.
- **Event Emitted:** `emitScanProgress('NETWORK_SCAN')` and `emitAssetDiscovered()`.

### Step 5: Phase 2 - Web Discovery & Crawling
- **API Schema Parsing:** Looks for Swagger/OpenAPI docs and maps API endpoints.
- **JS Crawler:** Uses Puppeteer to render a headless browser. It crawls the target, handles React/SPA routing, and extracts hidden endpoints.
- **Parameter Discovery:** Uses heuristics to find hidden query parameters.
- Discovered URLs are saved as `Endpoint` models.

### Step 6: Phase 3 - Vulnerability Testing (`vulnTest.js`)
This is the heaviest phase. The engine runs over 20+ specific test modules concurrently using `Promise.all` logic.
- **WAF Detection:** Pre-checks if a Web Application Firewall is present to adjust payloads.
- **Authentication Macros:** If the user provided a Macro, it sets up an Axios interceptor to maintain authenticated session state (handling tokens/cookies automatically).
- **Concurrent Test Modules run against all endpoints:**
  - *Standard:* SQLi, XSS, SSRF, XXE, Open Redirect, CSRF, File Upload.
  - *Advanced:* Log4Shell, Prototype Pollution, Deserialization, HTTP/2 Attacks, Cache Poisoning, DNS Rebinding.
  - *API Specific:* GraphQL Fuzzing (Aliasing/Batching), JWT Downgrade, WebSocket fuzzing.
- **Exploit Chaining:** At the end of the tests, it analyzes findings to see if multiple low-severity issues can be chained into a high-severity exploit (e.g., CORS Misconfig + XSS = Account Takeover).
- Findings are saved in Prisma along with `Evidence`.

### Step 7: Phase 4 & 5 - CVE Matching & Correlation
- Matches discovered software versions against a local CVE database.
- Deduplicates identical findings across similar endpoints to reduce report noise.

### Step 8: Phase 6 - AI Remediation & Enterprise Reporting
- **CVSS Engine:** Computes official CVSS 3.1 scores based on finding severity.
- **Business Impact:** Maps technical flaws to business risks.
- **OpenAI Integration:** Sends the finding details and the target's technology stack to GPT-4. The AI generates specific, code-level remediation snippets tailored to the user's framework (e.g., if Next.js is detected, it provides React/Next.js specific fixes).
- **Compliance:** Maps findings to PCI-DSS, GDPR, and OWASP Top 10.

### Step 9: Completion
- The scan is marked `COMPLETED`. 
- Results are cached in a JSON file locally for debugging.
- Frontend receives final WebSocket events to update the UI.

---

## 4. Specific Engine Deep-Dives

### The `vulnTestEngine` (Vulnerability concurrency)
Located in `vulnTest.js`, this engine utilizes a `runConcurrent` helper to throttle requests. 
```javascript
async function runConcurrent(items, limit, asyncFn) { ... }
```
It tests endpoints by passing a unified `testOptions` object that contains the `oastClient`, `wafEvasion` flags, and `accounts` for stateful testing.

### AI Remediation
Secora goes beyond generic fixes. By passing the discovered `technologies` array (e.g., `['Express', 'Node.js', 'React']`) from the JS Crawler to the OpenAI prompt, the remediation engine returns highly accurate patches.

### The Macro Engine
Located in `macroEngine.js`, this allows a pentester to record a sequence of actions (Click Login, Type User, Type Pass, Click Submit). Puppeteer executes this, extracts the session cookies/JWTs, and injects them into the Axios instance used by the vulnerability scanners, ensuring scans occur behind the authentication wall.

## 5. Development Summary
- **Primary Entry Points:** `backend/src/server.js` (API), `worker.js` (Queue Processing).
- **Core Orchestrator:** `scanPipeline.js`
- **Extensibility:** Custom vulnerabilities can be written in YAML and processed by `customRulesEngine.js`.
