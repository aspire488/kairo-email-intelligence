# App Platform Status

This page records what is built, tested, and pending for each KAIRO platform. Status key: Implemented / Tested (automated) / Partially implemented / Requires configuration / Unsupported.

Last updated 2026-12-10. See [FINAL_HANDOVER.md](FINAL_HANDOVER.md) for verdicts and [TESTING.md](TESTING.md) for commands.

| Platform | Build script | CI job | Status | Notes |
|---|---|---|---|---|
| Web | `npm run build` (`vite build`) | `checks` (push and workflow_dispatch) | Built and live-tested | Live test was read-only on the owner's Gmail. Ready for private or self-hosted use only |
| Desktop | None | None | Removed | The desktop app was removed. Desktop users install the web app from their browser |
| Android (Capacitor) | `scripts/build-android.sh` (`gradlew assembleDebug`) | `android` (workflow_dispatch) | Debug APK built locally and tested on a real Samsung Galaxy S23 | App id `ai.kairo.app`. Not published to the Play Store. Earlier QA results: `docs/qa/ANDROID-S23-RESULTS.md` |
| Agensi skill | `npm run package:agensi` | `agensi` | Package built and validated | `npm run validate:agensi` passes. Not uploaded. Optional integrations pending schema verification. See AGENSI_INTEGRATION.md |

Native builds need `VITE_API_BASE_URL` to point to a deployed HTTPS KAIRO server.

## Notes by platform

### Web

- Build: `vite build` passes. Playwright e2e: 11 passed, 1 skipped.
- The `checks` job is the main CI gate.

### Desktop

- Removed. The Tauri 2 app and its Windows installer are no longer part of KAIRO. Desktop users install the web app from their browser.

### Android

- Capacitor 8. The debug build is produced by the Gradle wrapper.
- A debug APK was built locally and tested on a real Samsung Galaxy S23: native Google sign-in, Gmail sync from the live server, Priority, Career, All mail, Chat, and sending a confirmed reply all worked.
- Not published to the Play Store. That needs a release signing key and its SHA-1 added in Firebase.

### iPhone

- No native iOS app. iPhone users use the web app in Safari and can Add to Home Screen.

### Native sign-in

- Android uses native Google sign-in. The server keeps the user signed in with a stored refresh token (30 day sessions; 59 minutes without one). Long-run behaviour beyond an hour has not yet been observed.

### Biometric unlock

- Not supported. No biometric plugin is installed.
