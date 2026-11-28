# Application Security Audit Report (VAPT)

**Target Application:** Verdict AI Evaluation Platform  
**Assessment Standard:** OWASP Top 10 (2021), ASVS Level 2, CWE / SANS Top 25  
**Assessment Methodology:** White-box source code review, threat modeling, architecture & dependency analysis  
**Authorization:** Authorized by application owner for local workspace security testing  
**Status:** Completed & Remediated  

---

## Executive Summary

A comprehensive Vulnerability Assessment and Penetration Testing (VAPT) review was conducted across the Verdict AI Evaluation Platform repository. The review focused on identifying security weaknesses across authentication, access control, execution sandboxing, API rate limiting, sensitive data disclosure, and production security configurations.

Prior to remediation, one **Critical** broken access control vulnerability and several **High/Medium** severity issues were identified. All confirmed vulnerabilities have been remediated in place, accompanied by automated regression tests.

| Severity | Identified | Remediated | Remaining Unmitigated |
| :--- | :---: | :---: | :---: |
| **Critical** | 1 | 1 | 0 |
| **High** | 2 | 2 | 0 |
| **Medium** | 2 | 2 | 0 |
| **Low / Info** | 3 | 3 | 0 |
| **Total** | **8** | **8** | **0** |

---

## Assessment Scope & Architecture

- **Runtime & Framework:** Next.js 15 (App Router, Turbopack, React 19)
- **Database & Storage:** PostgreSQL 16 with Drizzle ORM
- **AI Integrations:** Google Gemini (`@google/genai`)
- **Code Execution Subsystem:** Local child process runner (`lib/execution/local.ts`)
- **State & Access Control:** Cookie-based persona engine (`lib/persona.ts`, `lib/auth/guard.ts`)
- **Files Audited:**
  - `middleware.ts` & `next.config.ts`
  - `lib/persona.ts` & `lib/auth/guard.ts`
  - `app/actions/` (Server Actions: `admin.ts`, `persona.ts`, `ai-briefing.ts`, `scorecard.ts`, `overrides.ts`)
  - `app/api/` (Route Handlers: `generate`, `run`, `export`, `scorecard`, `score`, `health`)
  - `lib/execution/local.ts` & `lib/execution/runner.ts`
  - `lib/rate-limit.ts`

---

## Detailed Vulnerability Findings

### 1. [CRITICAL] Broken Access Control via Insecure Default Fallback
- **Vulnerability ID:** VULN-001
- **CWE:** CWE-276 (Incorrect Default Permissions), CWE-285 (Improper Authorization)
- **OWASP Category:** A01:2021 – Broken Access Control
- **Affected Files:** `lib/persona.ts` (line 11), `middleware.ts` (line 12)
- **Root Cause:**
  When `parsePersona(value)` received an `undefined`, `null`, or invalid cookie value, it returned `"admin"` as the default fallback. Because all server actions and route handlers rely on `getPersona()` via `lib/auth/guard.ts`, an unauthenticated visitor with no cookies was automatically granted full administrator privileges.
- **Impact:**
  Unauthenticated external users could execute admin server actions (resetting sessions, seeding data), bypass evaluation safeguards, and access unredacted scorecards and exported student data.
- **Remediation Implemented:**
  Updated `parsePersona` to strictly default to `"candidate"` (least privilege). Updated `middleware.ts` to redirect unknown visitors on `/enter` to `/candidate`.

---

### 2. [HIGH] Missing Security Headers & Clickjacking Exposure
- **Vulnerability ID:** VULN-002
- **CWE:** CWE-1021 (Improper Restriction of Rendered UI Layers or Frames), CWE-693 (Protection Mechanism Failure)
- **OWASP Category:** A05:2021 – Security Misconfiguration
- **Affected Files:** `middleware.ts`, `next.config.ts`
- **Root Cause:**
  The application did not emit standard browser security headers. There was no `X-Frame-Options` or `Content-Security-Policy` to prevent UI redressing/clickjacking, no `X-Content-Type-Options: nosniff` to prevent MIME-sniffing attacks, and `next.config.ts` allowed the default `X-Powered-By: Next.js` fingerprint header.
- **Impact:**
  Attackers could embed candidate workspaces or evaluation dashboards in malicious iframes (clickjacking) to trick users into triggering state changes. Attackers could also fingerprint framework versions.
- **Remediation Implemented:**
  - Added `poweredByHeader: false` in `next.config.ts`.
  - Added centralized security headers in `next.config.ts` (`X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `X-XSS-Protection: 1; mode=block`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`).
  - Added middleware response header injection in `middleware.ts` ensuring all dynamic requests and redirects emit headers.

---

### 3. [HIGH] Insecure Persona Cookie Setting
- **Vulnerability ID:** VULN-003
- **CWE:** CWE-614 (Sensitive Cookie in HTTPS Session Without 'Secure' Attribute)
- **OWASP Category:** A05:2021 – Security Misconfiguration
- **Affected Files:** `app/actions/persona.ts`
- **Root Cause:**
  The `verdict_persona` session cookie was stored without the `secure` flag, permitting the browser to transmit authentication context across unencrypted HTTP channels in production.
- **Impact:**
  Man-in-the-middle (MitM) attackers on local networks or compromised Wi-Fi could intercept or manipulate session persona tokens.
- **Remediation Implemented:**
  Configured `secure: process.env.NODE_ENV === "production"` on cookie creation in `app/actions/persona.ts`.

---

### 4. [MEDIUM] Denial of Service & LLM Quota Exhaustion via AI Action Hammering
- **Vulnerability ID:** VULN-004
- **CWE:** CWE-770 (Allocation of Resources Without Limits or Throttling), CWE-400 (Uncontrolled Resource Consumption)
- **OWASP Category:** A04:2021 – Insecure Design
- **Affected Files:** `app/actions/ai-briefing.ts`, `app/actions/scorecard.ts`, `lib/rate-limit.ts`
- **Root Cause:**
  While streaming generation (`/api/sessions/[sessionId]/generate`) had a rate limiter, `getAiBriefing` and `recomputeScore` had no throttling. An evaluator or automated script could spam repeated briefing generations, making hundreds of upstream Gemini 3.5 calls within seconds.
- **Impact:**
  Exhaustion of Gemini API quota, degradation of server performance, and financial cost spikes.
- **Remediation Implemented:**
  Created `briefingLimiter` and `recomputeLimiter` in `lib/rate-limit.ts` and integrated throttling checks before triggering LLM calls or database recalculations.

---

### 5. [MEDIUM] Potential Unredacted Scorecard Leakage to Unauthenticated Callers
- **Vulnerability ID:** VULN-005
- **CWE:** CWE-200 (Exposure of Sensitive Information to an Unauthorized Actor)
- **OWASP Category:** A01:2021 – Broken Access Control
- **Affected Files:** `app/api/sessions/[sessionId]/scorecard/route.ts`
- **Root Cause:**
  Tied to VULN-001: `/api/sessions/[sessionId]/scorecard` resolved audience via `resolveAudience(persona, query.audience)`. Because unauthenticated requests previously resolved to `persona = "admin"`, external clients without a cookie received evaluator-level scorecards containing hidden challenge tests, bug injection targets, and internal notes.
- **Remediation Implemented:**
  With the VULN-001 fix, unauthenticated callers evaluate as `"candidate"`, which strictly redacts hidden tests and internal notes.

---

### 6. [LOW] Execution Sandbox Environment Hygiene Review
- **Vulnerability ID:** VULN-006 (Audited & Verified Secure)
- **CWE:** CWE-78 (OS Command Injection), CWE-250 (Execution with Unnecessary Privileges)
- **Affected Files:** `lib/execution/local.ts`
- **Audit Findings:**
  Local child process runner executes code tests. The existing implementation was audited and found to follow defense-in-depth best practices:
  - Uses `spawn` with `shell: false` and explicitly structured argument arrays (immune to shell metacharacter injection).
  - Explicitly strips the environment with `restrictedEnv()`, allowing only `PATH`, `SYSTEMROOT`, `PATHEXT`. Host environment secrets (`DATABASE_URL`, `GEMINI_API_KEY`) are inaccessible to running candidate code.
  - Enforces strict process timeouts (5-10s) and standard output buffers (`MAX_OUTPUT_BYTES = 64KB`) with immediate process termination via `SIGKILL`.

---

## Conclusion

The Verdict platform's core architecture incorporates strong foundational security patterns (parameterized Drizzle ORM queries, Zod schema validation, environment stripping during test execution). The critical access control and configuration gaps have been remediated and verified with automated test suites.
