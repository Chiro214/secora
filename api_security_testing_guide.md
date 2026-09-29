# API Security Testing Guide: OWASP API Top 10 & Enterprise-Level Tests

This document outlines a comprehensive API Security Testing strategy, combining the latest OWASP API Security Top 10 (2023) with advanced enterprise-level security tests. As discussed, this can be integrated into Secora as a separate module to prevent the codebase from becoming too complex and confusing to manage.

---

## Part 1: OWASP API Security Top 10 (2023)

### API1:2023 - Broken Object Level Authorization (BOLA)
**Description:** Attackers substitute the ID of their own resource in the API call with an ID of a resource belonging to another user.
**Advanced Tests:**
- Parameter pollution (passing multiple IDs in query parameters).
- ID sequence predictability checks (e.g., UUID vs. Sequential Integers).
- Replacing ID in headers (e.g., `X-User-Id`).
- Testing with different HTTP methods (e.g., swapping GET for PUT/DELETE on another user's ID).

### API2:2023 - Broken Authentication
**Description:** Authentication mechanisms are often implemented incorrectly, allowing attackers to compromise authentication tokens or exploit implementation flaws to assume other users' identities.
**Advanced Tests:**
- JWT token manipulation (Null signature, 'none' algorithm, signature verification bypass).
- Token brute-forcing and entropy analysis.
- OAuth 2.0 flow vulnerabilities (e.g., weak redirect URIs, state parameter missing).
- Microservice authentication bypass (spoofing internal headers).

### API3:2023 - Broken Object Property Level Authorization (BOPLA)
**Description:** Combines Mass Assignment and Excessive Data Exposure. The API exposes properties the user shouldn't see or allows users to update properties they shouldn't access.
**Advanced Tests:**
- Attempting to overwrite internal fields like `isAdmin`, `role`, `balance`, `created_at` in POST/PUT requests.
- Analyzing JSON responses to check if PII or unnecessary fields are exposed.
- Fuzzing JSON payloads with unexpected types or hidden fields.

### API4:2023 - Unrestricted Resource Consumption
**Description:** APIs not enforcing rate limits or resource limits, leading to DoS or increased operational costs.
**Advanced Tests:**
- Querying excessive pagination (e.g., `?limit=1000000`).
- CPU/Memory exhaustion via heavy computational queries (e.g., deep GraphQL queries or complex regex).
- Concurrent request testing (Race conditions) to bypass rate limits.

### API5:2023 - Broken Function Level Authorization
**Description:** Complex access control policies with different hierarchies can lead to authorization flaws.
**Advanced Tests:**
- Normal user attempting to access administrative endpoints (e.g., `/api/v1/users` -> `/api/v1/admin/users`).
- HTTP Method overriding (e.g., sending `X-HTTP-Method-Override: DELETE` as a regular user).
- Modifying resource states that should only be available to managers/admins.

### API6:2023 - Unrestricted Access to Sensitive Business Flows
**Description:** APIs vulnerable to automated threats (bots) that exploit business logic.
**Advanced Tests:**
- Scalping (e.g., buying all inventory automatically).
- Credential stuffing and automated account creation tests.
- CAPTCHA bypass or lack of bot-protection on critical flows like checkout or login.

### API7:2023 - Server Side Request Forgery (SSRF)
**Description:** The API fetches a remote resource without validating the user-supplied URL.
**Advanced Tests:**
- Fetching internal cloud metadata (e.g., `http://169.254.169.254/latest/meta-data/` for AWS).
- Port scanning internal networks via API endpoints that accept URLs.
- Blind SSRF testing using out-of-band (OOB) techniques.

### API8:2023 - Security Misconfiguration
**Description:** Insecure default configurations, open cloud storage, misconfigured HTTP headers, or verbose error messages containing sensitive info.
**Advanced Tests:**
- CORS misconfigurations (e.g., `Access-Control-Allow-Origin: *` with credentials).
- Verbose stack traces and error messages returning database schemas.
- Discovering exposed API metrics and debug endpoints (e.g., `/actuator/env`, `/metrics`).

### API9:2023 - Improper Inventory Management
**Description:** Deprecated or test API versions running in production environments.
**Advanced Tests:**
- Discovering shadow APIs (e.g., switching from `/v2/` to `/v1/` or `/v3/`).
- Finding staging/UAT environments exposed to the internet.
- Analyzing API documentation (Swagger/OpenAPI) for undocumented endpoints.

### API10:2023 - Unsafe Consumption of APIs
**Description:** Developers tend to trust data received from third-party APIs more than user input, leading to exploitation if the third-party API is compromised.
**Advanced Tests:**
- Webhook poisoning.
- SQL/NoSQL injection via third-party service callbacks.
- Injecting malicious payloads into fields that will be parsed by another internal microservice.

---

## Part 2: Enterprise-Level API Security Tests

To provide a robust, enterprise-grade API testing suite, the following advanced vectors should be included in the Secora scanner:

### 1. GraphQL Specific Vulnerabilities
- **Introspection Query Exploitation:** Extracting the entire GraphQL schema if introspection is left enabled.
- **Query Depth & Complexity Attacks:** Sending deeply nested queries to crash the GraphQL server.
- **Batching Attacks:** Bypassing rate limits by batching multiple queries into a single HTTP request.

### 2. Business Logic Vulnerabilities
- **Order Modification:** Changing price parameters during an e-commerce checkout.
- **Race Conditions (Time-of-Check to Time-of-Use):** Redeeming a single use coupon multiple times concurrently.
- **Workflow Bypass:** Skipping required steps in an API workflow (e.g., jumping straight to step 3 without doing step 1 and 2).

### 3. API Gateway and WAF Bypasses
- **HTTP Desync (Request Smuggling):** Sending ambiguous HTTP requests to desynchronize the WAF/Gateway from the backend API server.
- **Header Injection & Spoofing:** Bypassing IP restrictions using `X-Forwarded-For`, `X-Real-IP`, or `True-Client-IP`.

### 4. Advanced Data Validation & Injection
- **NoSQL Injection (MongoDB):** Injecting logical operators (e.g., `{"$ne": 1}`) into JSON payloads to bypass login or extract data.
- **XML External Entity (XXE) in SOAP/REST:** For APIs that still accept `application/xml`, attempting to read local files on the server.
- **Server-Side Template Injection (SSTI):** Injecting template syntax in API parameters if the API dynamically generates emails or PDFs.

### 5. WebSockets Security
- **Cross-Site WebSocket Hijacking (CSWSH):** Exploiting missing CSRF protections during the WebSocket handshake.
- **Unencrypted WebSockets (ws:// vs wss://):** Traffic interception.
- **Data Injection over WebSockets:** Sending malicious payloads via active WebSocket connections.

---
## Integration Strategy for Secora
*As requested by the client, it's highly recommended to build this out as a separate scanning engine or microservice initially, and then integrate it via a standardized report interface to keep the core Secora codebase clean and manageable.*

---

## Part 3: Advanced/Enterprise+ Tier Tests

### 1. Authentication/Token-Layer
- **JWT algorithm confusion:** Exploiting backend misconfigurations that allow swapping asymmetric for symmetric algorithms.
- **JWT kid header injection:** Manipulating the Key ID (kid) parameter to force the server to use an attacker-controlled key.
- **Refresh token replay/reuse:** Attempting to use the same refresh token multiple times if revocation is not strictly enforced.
- **Session fixation across API tokens:** Reusing pre-authenticated session tokens or forcing a known token onto a victim.

### 2. Authorization/Logic-Layer
- **User enumeration via timing/error messages:** Identifying valid accounts by measuring response times or analyzing differing error responses.
- **IDOR via indirect/hashed references:** Bypassing authorization by predicting or reversing hashed resource identifiers.
- **Privilege escalation via state-machine skipping:** Forcing an API into an unintended state by skipping mandatory workflow steps.
- **Chained horizontal+vertical authorization attacks:** Combining lateral movement (accessing another user's resources) with privilege escalation.

### 3. Protocol/Transport-Layer
- **HTTP/2 request smuggling:** Exploiting discrepancies between how front-end proxies and back-end servers handle HTTP/2 frames.
- **Content-Type confusion WAF bypass:** Evading Web Application Firewalls by supplying an unexpected but accepted Content-Type (e.g., text/plain for JSON).
- **Mutual TLS validation bypass:** Accessing internal APIs by circumventing or spoofing client certificate validation checks.

### 4. Data/Injection-Layer
- **GraphQL alias-based rate limit bypass:** Evading rate limits by requesting the same data multiple times under different aliases in a single query.
- **Insecure deserialization:** Executing arbitrary code by providing manipulated serialized objects (e.g., Java, Python, .NET).
- **Prototype pollution via JSON:** Injecting properties into object prototypes in Node.js/JavaScript backends to alter application logic.
- **ReDoS:** Sending crafted payloads (e.g., extremely long strings) that cause inefficient regular expressions to consume excessive CPU.

### 5. Infra/Cloud-Native
- **Multi-cloud metadata SSRF chaining (AWS/GCP/Azure):** Exploiting Server-Side Request Forgery to extract cloud instance metadata credentials.
- **API key leakage in client bundles/APKs:** Identifying hardcoded secrets or API keys left in compiled frontend code or mobile applications.
- **Multi-tenant data bleed:** Accessing data belonging to a different tenant in a shared SaaS environment due to inadequate data isolation.
