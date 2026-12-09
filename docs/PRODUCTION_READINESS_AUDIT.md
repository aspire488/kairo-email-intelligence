# KAIRO Production Readiness Audit (Original Condition)

- Date: 2026-12-09
- Branch: `feat/kairo-full-product-agensi-launch` (start point, before work on this branch)
- Purpose: record the original state of the repo. This page is a snapshot, not a status update.
- Terms: "Not verified" means no evidence was gathered for that item.

## Baseline checks

| Check | Result |
|-------|--------|
| `tsc --noEmit` | Clean |
| `vitest` | 6 files, 64 tests pass |
| `vite build` | Passes, with a single 797 kB JS chunk and the >500 kB size warning |
| CI workflows | None. No `.github/workflows` existed. |

Existing QA reports in `docs/qa/` cover Android (Samsung S23), web, Windows desktop, and a security audit. They exist. This audit did not re-verify them.

## Feature matrix

Columns: **Implemented** (code exists), **Tested** (automated test covers it), **Working** (verified to behave correctly end to end).

| Feature | Implemented | Tested | Working | Findings |
|---------|-------------|--------|---------|----------|
| Gmail auth | Yes | Not verified | Not verified | Firebase Google popup in `src/lib/auth.ts`. Scopes: `gmail.modify` and `gmail.labels` (labels scope is redundant). Hardcoded personal `login_hint`. Access token kept in memory only (good). Native (Tauri/Capacitor) OAuth flow not verified. |
| Inbox sync | Yes | Not verified | Not verified | `listGmailMessages` and `getGmailMessage` are wired. Search results overwrite inbox state. Per-message failures are swallowed. |
| Classification | Yes | Partial | Not verified | Deterministic rules are tested. Gemini output is not schema-validated; IDs and enums are trusted. |
| Priority inbox | Yes | Not verified | Partial | Archive goes through a confirmation, then the real Gmail API. Failures are shown with `alert()`. |
| OSS intelligence | Yes | Yes | Not verified | `aggregateOSSContributions` and `detectDuplicateEmails` in `src/lib/deterministic.ts` are unit tested. |
| Gemini chat | Yes | Not verified | Not verified | `suggestedActions` passed through unvalidated. Prompt-injection defense is instruction text only. |
| Smart search | Yes | Not verified | Not verified | Model-generated `gmailQuery` is sent to Gmail unvalidated. |
| Daily briefing | Yes | Not verified | Not verified | Output is not validated. |
| Drafting and sending | Yes | Not verified | Broken | Real draft and send calls. Cancelling a send leaves the composer stuck (promise never settles). Signed-out path shows "Message transmitted." (false success). Raw email headers are not CR/LF-sanitised (header injection). |
| Gmail operations | Partial | Not verified | Not verified | Archive, apply label, draft, and send are wired. Get thread, mark read/unread, and star are NOT wired. |
| Label provisioning | Yes | Not verified | Broken | `ensureKairoLabels` swallows per-label errors and reports success. |
| Audit log | Yes | Not verified | Partial | Works locally. Clear has no confirmation. |
| Offline mode | Partial | Not verified | Broken | Cache is written (50 emails, 1000-char bodies, plaintext `localStorage`) but never read. |
| Cross-device sync | Yes | Not verified | Broken | `src/server/durableSessionStore.ts` uses in-memory Maps despite its name. Data is lost on restart and the store is unbounded. |
| Device management | Yes | Not verified | Not verified | Routes are authenticated and per-user isolated (verified by code review only). |
| Account isolation | Yes | Not verified | Broken | All `localStorage` keys are global. Logout clears only in-memory state, so the next user on the same browser sees prior preferences, chat, audit log, and cached bodies. |
| Notifications | Yes | Not verified | Not verified | `src/lib/notifications.ts` exists. Not verified. |
| Biometric gate | Yes (fake) | Not verified | Broken | Modal always succeeds after 700 ms. No biometric plugin installed. |
| Demo mode | No | No | No | `isDemoMode` is hardcoded `false`. Demo toggle and usability-environment toggle are no-ops. `DEMO_EMAILS` is unused. |
| Desktop (Tauri) | Yes | Not verified | Not verified | Strict CSP (no `unsafe-inline` scripts), but `connect-src` lacks the API origin. Capabilities include `global-shortcut` and `autostart`. |
| Android (Capacitor) | Yes | Not verified | Not verified | `allowBackup=false`, cleartext disabled. Capacitor Preferences is described as secure but is not Keystore-encrypted. |
| iOS | Scaffolding only | No | No | Cannot be built on Windows. |
| Agensi skill | No | No | No | Did not exist. |

## Security findings (original)

| Priority | Finding |
|----------|---------|
| P0 | Firebase web API key is present in a tracked file: `android/app/src/main/assets/public/assets/index-D8pTdaSO.js`. It has been in history since commit `3206b8a` and is still tracked at HEAD. It is a public client key; the risk is quota abuse. Needs restriction or rotation in Google Cloud, and optionally a history rewrite by the owner. |
| P0 | Rate-limit key can be spoofed via `X-Forwarded-For`. |
| P1 | Server accepted any string as a user's Gmail token (no ownership check). |
| P1 | No per-item validation on AI routes. |
| P1 | `npm audit`: 6 transitive vulnerabilities. `cross-spawn` (critical), `websocket-driver` (critical), `ws` (high), `tar` (high), `glob` and `minimatch` (moderate). |
| P2 | Token verifier lacks `iat`, `auth_time`, and `sub` length checks. Certificate fetch has no timeout. No refresh on `kid` miss. |
| P2 | No CORS for native shells. Fails closed. |

Verified OK (by code review):

- Every non-health route requires authentication.
- Sessions and sync are isolated per verified `uid`.
- Security headers are set.
- Error bodies are generic.
- Request body limit is 512 kB.
- Access log excludes query strings and bodies.

## Not verified

- Live Gmail, Gemini, and Firebase behavior (no credentials or project config used).
- Notifications, native OAuth, and Gmail token handling on device.
- Anything marked "Not verified" in the matrix.

## Blockers needing the owner

1. Restrict or rotate the Firebase web API key (P0).
2. Complete Google OAuth consent-screen verification for the restricted scope `gmail.modify` before public launch.
3. Provide a Gemini API key and Firebase project config for live runs.
4. Provide macOS for iOS builds.
