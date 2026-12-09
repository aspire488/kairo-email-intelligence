# App Platform Status

This page records what is built, tested, and pending for each KAIRO platform. Status key: Implemented / Tested (automated) / Partially implemented / Requires configuration / Unsupported.

Last updated 2026-12-09. See [FINAL_HANDOVER.md](FINAL_HANDOVER.md) for verdicts and [TESTING.md](TESTING.md) for commands.

| Platform | Build script | CI job | Status | Notes |
|---|---|---|---|---|
| Web | `npm run build` (`vite build`) | `checks` (push and workflow_dispatch) | Built and live-tested | Live test was read-only on the owner's Gmail. Ready for private or self-hosted use only |
| Desktop (Tauri, Windows NSIS) | `npm run build:desktop` | `desktop` (workflow_dispatch, `windows-latest`) | Not verified | Local build blocked by Windows Application Control policy (os error 4551), not bypassed. CI job not yet run. Tauri CSP `connect-src` must include the deployed API origin |
| Android (Capacitor) | `scripts/build-android.sh` (`gradlew assembleDebug`) | `android` (workflow_dispatch) | Debug APK built locally, not verified on a phone | `app-debug.apk`, 4,652,997 bytes, sha256 `5862fd3bd83939e39d9fb70d28c97fbd5ad88f79306d8436839bf91cfbc97407`. Earlier QA results: `docs/qa/ANDROID-S23-RESULTS.md` |
| iOS (Capacitor) | `scripts/build-ios.sh` | None | Unsupported here | Requires macOS and Xcode |
| Agensi skill | `npm run package:agensi` | `agensi` | Package built and validated | `npm run validate:agensi` passes. Not uploaded. Optional integrations pending schema verification. See AGENSI_INTEGRATION.md |

Native builds need `VITE_API_BASE_URL` to point to a deployed HTTPS KAIRO server.

## Notes by platform

### Web

- Build: `vite build` passes. Playwright e2e: 11 passed, 1 skipped.
- The `checks` job is the main CI gate.

### Desktop

- Tauri 2, Windows NSIS bundle only.
- Not built locally (os error 4551). Run the `desktop` CI job to build it.

### Android

- Capacitor 8. The debug build is produced by the Gradle wrapper.
- A debug APK was built locally. It has not been run on a phone.

### iOS

- Unsupported in this environment. Building needs macOS with Xcode.

### Native sign-in

- Google sign-in in Tauri and Capacitor: not verified. On Android it uses `signInWithRedirect`, which Google may block in a WebView. Reliable native sign-in needs a native Google sign-in plugin and SHA-1 registration in Firebase (pending).

### Biometric unlock

- Not supported. No biometric plugin is installed.
