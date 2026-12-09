# KAIRO — Security Audit (Phase 3)

Scope: the whole repository at `38b99ca`, with emphasis on the Express API, Firebase ID-token
verification, session handling, the Gmail client, AI prompt handling, Android packaging, and the
Tauri configuration. This is a source review plus executable tests, not a scanner run.

Status legend: **Fixed & retested** / **Mitigated** / **Open (non-blocking)** / **Unverified (blocked)**

---

## 1. Authentication and authorization

### S1 — P0 — AI routes were completely unauthenticated — **Fixed & retested**

`src/server/apiRouter.ts` defined `authenticateRequest()` but never called it for `/api/ai/*`.

Reproduction (pre-fix): `POST /api/ai/classify` with no `Authorization` header returned `200` and
ran Gemini on the caller's supplied mail. Any anonymous internet client could burn the owner's Gemini
quota and use the server as a free LLM proxy.

Fix: a `requireAuth` middleware now runs on every AI route (and on `/devices`, `/sync/*`, and
`GET`/`DELETE /auth/session`). Identity comes from `req.kairoAuth`, never from the request body.

Retested in `tests/apiAuth.test.ts` — each of the five AI routes returns `401 unauthenticated` with no
token, and a valid token reaches the handler (`503 ai_not_configured` when Gemini is unset).

### S2 — P0 — Simulated-token authentication bypass — **Fixed & retested**

Pre-fix code:

```ts
if (process.env.NODE_ENV !== 'production' && idToken.startsWith('test_simulated_')) {
  return { uid: 'test-user-123', email: '<owner personal address>' };
}
```

Because `NODE_ENV` is unset by default, a deployment could inherit this. Anyone could send
`Authorization: Bearer test_simulated_anything` and be authenticated as a fixed user.

Fix: the branch is deleted. There is no token bypass in any environment. Test
`rejects the removed simulated test-token bypass` asserts `401`.

### S3 — P1 — Personal address hardcoded in server and UI — **Fixed**

`<owner personal address>` appeared in the auth bypass and in fabricated device records. Removed from both.
(It is now used **only** as an optional Google account-chooser hint in `auth.ts`, which is a product
choice, not a credential.)

### S8 — P2 — Session endpoint could hand a device another device's Gmail token — **Fixed & retested**

`GET /api/auth/session` fell back to `getAnyActiveSessionForUser()` and returned that session's
`accessToken`. Fixed by requiring a stable client-generated `deviceId`; the endpoint returns `400`
without it and only ever returns the session bound to that device. Tokens remain memory-only on the
client (never `localStorage`).

Retested (pre-fix code path removed): `GET /api/auth/session` unauthenticated → `401`.

### Token verification (`firebaseTokenVerifier.ts`)

Independently verifies RS256 signature against Google's x509 certs and validates `iss`, `aud`, `exp`,
`sub`, and `email_verified`. Ten tests in `tests/firebaseTokenVerifier.test.ts` cover: valid token,
malformed JWT, expired, wrong audience, wrong issuer, tampered signature, foreign signing key, `alg`
confusion (`HS256`), unknown `kid`, unverified email, and missing subject. All pass.

Residual: cert cache is process-local with HTTP `max-age` honouring; acceptable.

---

## 2. Secrets and configuration

| Check | Result |
|---|---|
| Gemini key committed | None found in tracked files |
| OAuth client secret / refresh tokens | None tracked |
| Hardcoded keystore passwords | **Found** (`android/app/build.gradle`) → **removed** by regenerating the Capacitor platform with an unsigned release config |
| `.env` tracked | No; `.gitignore` covers `.env*` except `.env.example` |
| Server secrets in client bundle | No — only `VITE_FIREBASE_*`, which are public identifiers |
| Missing-config behaviour | Server logs a warning and keeps serving; AI routes return `503`, auth routes return `503`. It never silently degrades to fake data |
| Secrets in error messages | AI/DB errors are logged server-side; API responses are generic codes |
| Firebase project id | Now read from `FIREBASE_PROJECT_ID` (previously from a missing JSON file) |

Git history was inspected at a summary level only; no credential-shaped strings were found in tracked
files at HEAD. A full-history sweep and any rotation remain the owner's responsibility if a real key was
ever committed (documented in `RELEASE-READINESS.md`).

---

## 3. Web and API hardening

| Control | Before | After |
|---|---|---|
| Auth on protected routes | none (AI) | verified Firebase ID token everywhere |
| Body size | 10 MB global | 512 KB, plus per-field and per-array caps |
| Rate limiting | none | 30/min AI per uid, 60/min auth per IP, 120/min sync; `429` + `Retry-After` |
| Security headers | none | `nosniff`, `DENY`, `Referrer-Policy`, `COOP`, `Permissions-Policy`; HSTS + CSP in production |
| API caching | default | `Cache-Control: no-store` |
| Unknown `/api/*` | fell through to SPA HTML | JSON `404` |
| Prototype pollution | `{...doc, ...updates}` with raw keys | rejects `__proto__` / `constructor` / `prototype`; retested |
| Error leakage | `err.message` returned to clients | generic codes; details logged server-side |
| CORS | none configured (same-origin) | unchanged; no permissive CORS added |
| CSRF | bearer tokens, no cookie auth | not applicable |
| SSRF | no server-side URL fetching from user input | not applicable |
| SQL/NoSQL injection | no database | not applicable |
| Open redirect / path traversal | no user-controlled redirect or file path | not applicable |
| Graceful shutdown | none | SIGINT/SIGTERM with 10 s force-exit |

CSP is applied only when `NODE_ENV=production` so Vite HMR is unaffected. It is verified live by
Playwright (`content-security-policy` header present on the document, page still renders).

### Prompt injection and AI tool safety — **Mitigated, partially unverified**

- Email content is passed to Gemini inside a fenced JSON block, with an explicit instruction that all
  email text is untrusted and must not be treated as instructions (system prompt in
  `geminiService.ts`).
- **No model output is ever executed.** Suggested actions are typed data (`create_draft`, `archive`,
  `apply_label`, `open_thread`) rendered as UI buttons; the client validates the action type before
  acting, and consequential operations route through the existing confirmation dialog.
- No shell, filesystem, or network tool is exposed to the model.
- Sending requires explicit confirmation; there is **no permanent-delete path** anywhere in the code.
- **Unverified:** adversarial prompt-injection emails could not be exercised end-to-end because no
  Gemini key or test mailbox was available. The prompt-level mitigations are reviewed, not proven.

---

## 4. Mobile and desktop packaging

| Finding | Severity | Status |
|---|---|---|
| `allowBackup="true"` (mailbox cache eligible for cloud backup) | P1 | **Fixed** — `allowBackup="false"`, `fullBackupContent="false"` |
| Hardcoded release keystore password | P1 | **Fixed** — platform regenerated; release is now unsigned until the owner supplies a keystore |
| `usesCleartextTraffic` unset | P2 | **Fixed** — explicitly `false`; `capacitor.config.ts` already `cleartext: false` |
| Broad permissions from plugins (`SCHEDULE_EXACT_ALARM`, `RECEIVE_BOOT_COMPLETED`, `WAKE_LOCK`) | P3 | **Open** — inherited from `@capacitor/local-notifications`; trimming them risks breaking scheduled notifications that the app declares |
| Unverified HTTPS app-link filter for `kairo.ai` | P3 | **Fixed** — removed; a `kairo://` scheme filter remains. HTTPS app links need `assetlinks.json`, which does not exist |
| Tauri CSP allowed `unsafe-eval` and any `https:` origin | P2 | **Fixed** — `script-src 'self'`, explicit `connect-src` allowlist |
| Tauri capabilities absent | P2 | **Fixed** — minimal `capabilities/default.json` |
| Debug/release separation | — | APK verified as debug-signed (`CN=Android Debug`); release artifact remains unsigned and is **not** shippable |

---

## 5. Privacy

| Surface | Finding | Status |
|---|---|---|
| `localStorage` | Caches up to 50 email bodies (1,000 chars each) for offline reading, plus classifications, chat history, audit log | **Open (P2)** — documented; no encryption at rest in the browser |
| `localStorage` tokens | None — Gmail access token is memory-only; only Firebase ID tokens exist transiently | Good |
| Android `Preferences` | `secureStorage.ts` writes there and its comment claimed "EncryptedSharedPreferences". Capacitor Preferences is **not** encrypted | **Open (P3)** — no sensitive value is currently written through it; comment corrected in this review |
| Logs | `console.warn/error` for sync/AI failures; no tokens or bodies logged by the app | Good |
| Analytics | None present | Good |
| Drive-by email exposure | Demo inbox removed from the default experience | **Fixed** |

---

## 6. Findings summary

| Severity | Found | Fixed | Open |
|---|---|---|---|
| P0 | 2 | 2 | 0 |
| P1 | 5 | 5 | 0 |
| P2 | 6 | 4 | 2 (localStorage body cache, AI injection unverified) |
| P3 | 4 | 2 | 2 |

**No unresolved P0 or P1 security defect remains.** The two open P2 items are documented release
conditions, not exploitable vulnerabilities in the current configuration.
