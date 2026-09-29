# Secora Execution Flow: Sequential File Connection Tree

This document traces the exact file-by-file execution flow of a scan in Secora. It shows how the components connect from the moment a user clicks "Start Scan" on the frontend, down to the vulnerability testing engines, and back to the user interface.

```mermaid
graph TD
    UI[Frontend UI] --> API[Backend API]
    API --> Queue[Redis / BullMQ]
    Queue --> Worker[Queue Worker]
    Worker --> Engine[Scan Engine]
    Engine --> Phases[Pipeline Phases]
    Phases --> DB[(PostgreSQL/SQLite)]
    Phases -.-> WS[WebSocket Events]
    WS -.-> UI
```

## 1. User Initiation (Frontend)
The user configures and starts a scan through the Next.js UI.
- 📄 `frontend/app/scan/new/page.tsx`: The UI form where the user enters the target URL, selects a scan profile, and configures authentication macros.
- 📄 `frontend/components/scan/LiveScanner.tsx`: The component that will eventually show the live progress of the scan.
- 📄 `frontend/hooks/useScan.ts` / `frontend/lib/api.ts`: React hooks and Axios functions that make the POST request to the backend.

## 2. API Reception & Queuing (Backend API)
The Express API receives the request, stores the initial state, and hands the heavy lifting off to the queue.
- 📄 `backend/src/server.js`: The main Express server entry point that mounts the routes.
- 📄 `backend/src/routes/scans.js`: The route handler for `/api/scans`. It uses Prisma to create a `Scan` record in the database with status `QUEUED`.
- 📄 `backend/src/config/prisma.js`: The Prisma client instance used to write to the DB.
- 📄 `backend/queue/enqueue.js`: Helper function called by the route to push the job data (scanId, target) into the BullMQ Redis queue.

## 3. Background Processing (Worker)
The async worker picks up the job independently of the Express event loop.
- 📄 `backend/queue/worker.js`: The BullMQ worker process. It listens to the `scanQueue`, handles concurrency, manages Dead Letter Queues (DLQ), and passes the job to the scan wrapper.
- 📄 `backend/src/utils/scan.js`: A utility wrapper that extracts the job data and invokes the main orchestrator.

## 4. The Scan Orchestrator (The Brain)
- 📄 `backend/src/engines/scanPipeline.js`: **The master controller.** It sequentially triggers all phases of the scan. At each step, it calls `scanEvents.js` to push progress to the frontend.
- 📄 `backend/src/websocket/scanEvents.js`: Uses Socket.IO to emit real-time events (`emitScanProgress`, `emitFindingDiscovered`) back to the frontend.

## 5. Pipeline Phases (Triggered by `scanPipeline.js`)

### Phase 0: OAST Initialization
- 📄 `backend/src/oast/oastServer.js`: Spins up the Out-of-Band server (DNS/HTTP listener) to catch blind payload callbacks (like SSRF or Log4Shell).

### Phase 1: Reconnaissance
- 📄 `backend/src/engines/networkScan.js`: Port scans the target and maps out active IP addresses and services.

### Phase 2: Web Discovery & Crawling
- 📄 `backend/src/engines/apiSchemaParser.js`: Attempts to find and parse OpenAPI/Swagger/GraphQL schemas to map API endpoints.
- 📄 `backend/src/engines/jsCrawler.js`: Uses Puppeteer to load the target in a headless browser, execute JavaScript, click links, and discover dynamic client-side routes.
- 📄 `backend/src/engines/webCrawler.js`: A fallback HTTP-only crawler if JS rendering fails.
- 📄 `backend/src/engines/paramDiscovery.js`: Fuzzes endpoints to discover hidden parameters (e.g., `?debug=true`, `?admin=1`).

### Phase 3: Vulnerability Testing (`vulnTest.js`)
- 📄 `backend/src/engines/vulnTest.js`: The orchestrator for the actual payloads. It runs the following files concurrently:
  - 📄 `backend/src/engines/wafDetector.js`: Checks for Web Application Firewalls before attacking.
  - 📄 `backend/src/engines/macroEngine.js`: Replays authentication sequences to get cookies/JWTs and injects them into the test requests.
  - 📄 `backend/src/tests/*.js`: All individual exploit modules (e.g., `sqlTest.js`, `xssTest.js`, `ssrfTest.js`, `jwtTest.js`, `fileUploadTest.js`, etc.).
  - 📄 `backend/src/oast/oastClient.js`: Used inside the tests to generate unique callback URLs injected into the payloads.
  - 📄 `backend/src/engines/customRulesEngine.js`: Executes custom YAML-based templates against the endpoints.
  - 📄 `backend/src/engines/exploitChain.js`: Runs at the end of the tests to see if multiple low-severity findings can be chained into a critical exploit.

### Phase 4: CVE Matching
- 📄 `backend/src/engines/cveMatch.js`: Takes the technologies discovered by `jsCrawler.js` and cross-references them with the local CVE database.

### Phase 5: Correlation
- 📄 `backend/src/engines/correlation.js`: Deduplicates findings (e.g., merging 5 identical XSS alerts on the same parameter into 1 finding).

### Phase 6: Enterprise Reporting & AI Enrichment
- 📄 `backend/src/reporting/cvssCalculator.js`: Computes CVSS 3.1 vectors.
- 📄 `backend/src/reporting/businessImpact.js`: Maps the finding to potential business damage.
- 📄 `backend/src/reporting/remediationEngine.js`: **AI Fixes.** Calls OpenAI (`backend/src/utils/ai.js`) with the finding and tech stack to generate code-level fixes.
- 📄 `backend/src/reporting/complianceMapper.js`: Maps the finding to OWASP Top 10, PCI-DSS, etc.
- 📄 `backend/src/reporting/executiveSummary.js`: Generates a high-level summary of the entire scan.

## 6. Closing the Loop (Completion & Frontend)
- 📄 `backend/src/engines/scanPipeline.js`: Marks the Scan as `COMPLETED` in Prisma and emits the final Socket.IO event.
- 📄 `frontend/components/dashboard/LiveScanStatus.tsx`: Updates the UI to show 100% completion.
- 📄 `frontend/app/scan/[id]/page.tsx`: The detailed results page where the user can view the final findings.
- 📄 `frontend/components/vulnerabilities/AIFixPanel.tsx`: Displays the generated AI remediation to the user.
- 📄 `backend/src/routes/reports.js` & `backend/src/utils/pdfGenerator.js`: Allows the user to export the findings into a PDF/DOCX report.
