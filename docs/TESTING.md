# Testing

How to reproduce the checks recorded in [FINAL_HANDOVER.md](FINAL_HANDOVER.md). Run all commands from the repository root.

## Install

```bash
npm ci
```

## Web app checks

```bash
npx tsc --noEmit
npm test
npm run build
npx playwright test
npm audit --omit=dev
```

Results on 2026-12-09:

| Command | Result |
|---|---|
| `npx tsc --noEmit` | clean |
| `npm test` (vitest) | 160 tests pass (count as of 2026-12-10) |
| `npm run build` | passes |
| `npx playwright test` | 11 passed, 1 skipped |
| `npm audit --omit=dev` | 0 vulnerabilities |

The skipped Playwright test is "sign-in unconfigured". It skips when the local build has Firebase configured. CI covers it.

## Agensi skill

```bash
npm run package:agensi
npm run validate:agensi
```

Output: `dist/agensi/kairo-email-intelligence.zip` (19,956 bytes, sha256 `5ec5f74490f8c479ca28f31e4f7249eb7d19b2a9cca45cc32d5af4396c674f3a`). Packaging is deterministic. Validation passes.

## Android debug build

```bash
npx cap sync android
cd android
./gradlew assembleDebug
```

A debug APK was built locally: `app-debug.apk`, 8,603,160 bytes, sha256 `19608b3ed4b5fdd9e845da81d1d989777fa36bcbd05c4f94ab06908f9451b288` (build of 2026-12-10). It was installed and tested on a real Samsung Galaxy S23: native Google sign-in, Gmail sync from the live server, Priority, Career, All mail, Chat, and sending a confirmed reply.

Native builds need `VITE_API_BASE_URL` to point to a deployed HTTPS KAIRO server.

## Live test (manual)

A manual, read-only test was run on the owner's own Gmail account on 2026-12-09:

- Sign-in, and sync of an 8,770-message account (35-message working sample).
- Overview, Priority, Open source, Newsletters, Search, Chat, daily briefing, Activity log, Settings AI section, light and dark themes.
- No archive, label or send action was executed.

Prerequisite: the Gmail API must be enabled in the Google Cloud project.

## Not tested

- Archive, label and send actions against a real mailbox.
- Android staying signed in for more than an hour. It is deployed but not yet observed over time.
- The Agensi email find, verify and company enrichment adapters. They return "unavailable".
