# Production Security Readiness Checklist

**Project:** Verdict AI Evaluation Platform  
**Target Environment:** Production Cloud / Hosted Node.js Container  
**Version:** 1.0.0-prod  

---

## Pre-Deployment Verification Checklist

### 1. Authentication & Access Control
- [x] Insecure default fallback removed; unauthenticated requests strictly default to `candidate` persona (least privilege).
- [x] Server-side guards (`denyUnless`, `forbiddenResponse`) verified across all admin/evaluator actions and API endpoints.
- [x] Candidate persona requests cannot view unredacted scorecards, hidden tests, or evaluator notes.
- [ ] Connect full Identity Provider (SSO, OAuth2, or Clerk/Auth0/Firebase Auth) prior to public multi-tenant release (replaces lightweight demo persona switching).

### 2. Cookie & Session Security
- [x] Cookie `HttpOnly` flag enabled on `verdict_persona` (protects against script-based token access).
- [x] Cookie `SameSite=Lax` enabled (protects against Cross-Site Request Forgery / CSRF).
- [x] Cookie `Secure` attribute dynamically enforced in production (`NODE_ENV === "production"`).
- [x] Path restricted to root (`path: "/"`).

### 3. HTTP Security Headers
- [x] `X-Frame-Options: DENY` (prevents clickjacking attacks).
- [x] `X-Content-Type-Options: nosniff` (prevents MIME type sniffing).
- [x] `X-XSS-Protection: 1; mode=block` (legacy browser XSS filter).
- [x] `Referrer-Policy: strict-origin-when-cross-origin` (prevents leaking query parameters across origins).
- [x] `Permissions-Policy: camera=(), microphone=(), geolocation=()` (restricts sensitive hardware access).
- [x] `poweredByHeader: false` in `next.config.ts` (removes `X-Powered-By: Next.js` fingerprinting).
- [ ] Ensure edge load balancer (Cloudflare, AWS CloudFront, or Vercel Edge) enforces `Strict-Transport-Security: max-age=63072000; includeSubDomains; preload` (HSTS).

### 4. API & Resource Protection
- [x] Input validation strictly enforced via Zod schemas across all routes and Server Actions.
- [x] In-memory rate limiting active on LLM code generation (`/api/sessions/[sessionId]/generate` - 2s window).
- [x] In-memory rate limiting active on code test execution (`/api/sessions/[sessionId]/run` - 2s window).
- [x] In-memory rate limiting active on AI candidate briefings (`getAiBriefing` - 2s window).
- [x] In-memory rate limiting active on score recomputation (`recomputeScore` - 2s window).
- [ ] For multi-instance clustered production deployments, configure distributed Redis or Upstash rate limiting (`@upstash/ratelimit`).

### 5. Sandboxed Code Execution
- [x] Child process execution runs with `shell: false` and array argument passing (command injection immune).
- [x] Process environment is strictly stripped (`restrictedEnv()`), removing `DATABASE_URL` and `GEMINI_API_KEY`.
- [x] Maximum output byte limit enforced (`MAX_OUTPUT_BYTES = 64KB`).
- [x] Hard timeout kill timer active (5,000ms - 10,000ms max execution time).
- [ ] For untrusted untethered public code execution, consider isolated Docker / Firecracker microVM / gVisor sandboxing layer.

### 6. Secrets & Environment Management
- [x] Zero hardcoded API keys or database credentials in source code.
- [x] `.env` is listed in `.gitignore` and never committed to source control.
- [x] Upstream Gemini API key configured securely via environment variable.
- [x] Database connection credentials passed via `DATABASE_URL` environment variable.

---

## Deployment Sign-Off

- **Security Assessment:** PASSED
- **Remediations Verified:** YES
- **Regression Suite:** 100% PASSING (39/39 tests)
- **Local Remote Protection:** No unauthorized git pushes; all code safe and local.
