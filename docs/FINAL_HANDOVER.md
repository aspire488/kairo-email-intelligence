# Final Handover

Branch: `feat/kairo-full-product-agensi-launch`. Date: 2026-12-09.

This branch covers two products with separate verdicts: the KAIRO app, and the Agensi skill (`agensi-skill/`).

## Verdicts

- KAIRO web app: deployed over HTTPS at https://kairo-email-intelligence.vercel.app (Vercel + Turso), verified with the owner's Gmail: sign-in, sync, triage, chat and light/dark. Ready for the owner and invited testers. Not ready for the general public until Google OAuth verification for `gmail.modify` is granted (until then Google shows an unverified-app warning and caps users at 100 test users).
- Installable web app (PWA): manifest and icons ship with the site; desktop and phone installs from the browser are not yet verified on a device.
- KAIRO Android: a debug APK was tested on a real Samsung Galaxy S23. It is not on the Play Store. iOS was dropped; iPhone users use the web app in Safari. The Tauri desktop app was removed.
- Agensi skill: the package is ready for submission review. The optional Agensi integrations are pending schema verification. It has not been uploaded.

## Condition at the start

- The session store was in-memory Maps despite its "durable" name.
- AI routes lacked input validation.
- The send flow did not handle the `gmail.send` scope.
- The UI showed fake demo data and hardcoded "Upcoming milestones".
- The biometric gate was fake.
- A Firebase web key was committed in a tracked Android bundle (commit `3206b8a`).
- The desktop, Android and iOS build scripts only ran the web build.

## What was repaired or implemented

Server and security:

- SQLite session and sync store (`node:sqlite`, WAL). Data is encrypted with AES-256-GCM using `KAIRO_DATA_KEY`. Without the key, the store is memory-only.
- Firebase ID token verification: RS256, `kid` refresh, `iss`/`aud`/`exp`/`iat`/`auth_time` checks, 60 s clock skew.
- Gmail token ownership check through Google tokeninfo.
- CORS allowlist, rate limits, a cap of 20 devices per user.
- `DELETE /api/account/data`, and an hourly cleanup job.
- Gmail query validation allowlist.

AI and classification:

- Gemini hardening: escaped email blocks, schema validation, action allowlist, 30 s timeout, one retry on 429/503.
- Bring-your-own Gemini key per user (Settings, AI). It is checked with Google, stored encrypted on the server, and never returned to the browser. Endpoints: `GET/PUT/DELETE /api/ai/key`.
- The deterministic P0-P5 classifier now reads `List-Unsubscribe`, `List-Id`, `Precedence` and Gmail `CATEGORY_*` labels.
- Chat answers from KAIRO rules when AI is unavailable (`src/lib/localAssistant.ts`) and cites real message ids. The chat payload is trimmed to 40 bounded excerpts. Chat renders markdown safely.

Mail handling and UI:

- HTML entity decoding.
- Navigation is built from each user's mail (`buildMailboxProfile`), so OSS, School, Career and similar sections show only if present.
- OSS grouping by `[owner/repo]` and workflow, dates from `internalDate`, and "Run failed:" detected as a CI failure.
- "Draft reply" is hidden for automated senders. Briefing errors are shown to the user.
- Redesign in light and dark: Geist, one vermilion accent `#E65038`, paper `#F5F0E8`, Phosphor icons, Ctrl+K command menu, grouped sidebar.

## Test results

- vitest: 17 files, 148 tests pass.
- `tsc`: clean. `vite build`: passes.
- Playwright e2e: 11 passed, 1 skipped. The skipped test is "sign-in unconfigured". It skips when the local build has Firebase configured. CI covers it.
- `npm audit --omit=dev`: 0 vulnerabilities.

Live test on the owner's own Gmail, read-only, 2026-12-09:

- Signed in and synced an 8,770-message account (35-message working sample).
- Checked Overview, Priority, Open source, Newsletters, Search, Chat, daily briefing, Activity log, Settings AI section, light and dark themes.
- Search: AI turned "tickets I bought this week" into `ticket OR tickets newer_than:7d` and returned 5 real results.
- Chat and the briefing used Gemini. The chat answer was grounded and referenced messages.
- No archive, label or send action was executed.
- The Gmail API had to be enabled in the Google Cloud project first.

See [TESTING.md](TESTING.md) for commands.

## Platforms

See [APP_PLATFORM_STATUS.md](APP_PLATFORM_STATUS.md). In short:

- Web: built and live-tested.
- Android: debug APK built locally and tested on a real Samsung Galaxy S23.
- Desktop: removed. Desktop users install the web app from their browser.
- iOS: dropped. iPhone users use the web app in Safari.

## Agensi skill

- Package: `dist/agensi/kairo-email-intelligence.zip`, 19,956 bytes.
- sha256: `5ec5f74490f8c479ca28f31e4f7249eb7d19b2a9cca45cc32d5af4396c674f3a`.
- `SKILL.md` is at the package root. `npm run validate:agensi` passes. Packaging is deterministic.
- The email find, verify and company enrichment adapters return "unavailable". The Agensi tool schemas are not publicly documented. This is pending verification with Agensi.

## Remaining blockers

1. Google OAuth verification for `gmail.modify` is not yet submitted. Until then only listed test users can sign in and Google shows an "unverified app" warning.
2. Android is not on the Play Store. That needs a release signing key and its SHA-1 added in Firebase.
3. The old Firebase browser key in git history (Google Cloud project "project kio") still needs restricting or deleting. The owner must do this.
4. Staying signed in for more than an hour on Android is implemented and deployed, but its long-run behaviour has not yet been observed.
5. Verify the Agensi tool schemas with Agensi.
