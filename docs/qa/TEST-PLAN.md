# KAIRO — Test Plan

## Surfaces under test

| Surface | How it is exercised |
|---|---|
| Deterministic classifier & OSS aggregation | Vitest unit tests with labelled fixtures |
| Gmail message parsing | Vitest unit tests (UTF-8, multipart, attachments, malformed) |
| Firebase ID-token verification | Vitest with a locally generated RSA keypair and stubbed cert endpoint |
| API authorization & hardening | Vitest integration tests against a real Express listener on an ephemeral port |
| Web application | Playwright in the installed Chrome against the production build |
| Android application | Real APK installed on the connected Samsung SM-S911B via ADB |
| Windows desktop | Attempted Tauri build; blocked by OS policy (see Windows results) |

## Commands

```bash
npm run typecheck        # tsc --noEmit
npm test                 # vitest run
npm run build            # vite build
npm run test:e2e         # playwright test (starts `npm start` on :3100)
npm run check:auth       # configuration preflight
npm audit                # dependency advisories
```

Android:

```bash
export ANDROID_HOME="D:\\kairo\\.tooling\\android-sdk"
export GRADLE_USER_HOME=/d/GradleCache
cd android && ./gradlew assembleDebug
adb install -r app/build/outputs/apk/debug/app-debug.apk
```

## Test data policy

- No real mailbox was read, modified, or mailed during this review.
- Classification and parsing fixtures are synthetic.
- Gmail API journeys (OAuth, sync, labels, drafts, archiving) are **not** verified: this environment has
  no Google/Firebase credentials and no controlled test mailbox.

## Regression protocol

1. Reproduce, capture output, identify root cause.
2. Smallest correct fix.
3. Add or adjust a regression test.
4. Re-run the failed test, then the full suite.
5. Re-run three consecutive times for flakiness (`vitest run` ×3 was green).

## Exit criteria used

| Gate | Criterion |
|---|---|
| Types | `tsc --noEmit` exits 0 |
| Unit/integration | all tests pass, three consecutive runs |
| Build | `vite build` exits 0 |
| Web | every Playwright test passes |
| Android | APK installs and launches on the physical device without crash/ANR |
| Security | no open P0/P1 |
