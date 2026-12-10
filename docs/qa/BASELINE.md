# KAIRO — Baseline (Phase 0)

Captured before any source change.

## Repository

| Item | Value |
|---|---|
| Remote | `https://github.com/aspire488/kairo-email-intelligence` |
| Branch | `main` |
| Commit SHA | `38b99ca7a76cd7a56f494637429d97b534ec7be5` |
| Working tree | Clean at clone |
| Tracked files | 82 |
| Local path | `D:\kairo` |

**Important:** the local working directory (`/d/kairo`) was **empty** when the review began. No local
repository existed, so the project was cloned from the named remote at the SHA above. All findings and
changes below refer to that commit as the baseline.

## Machine and toolchain (as found)

| Tool | Version | Notes |
|---|---|---|
| OS | Windows 10.0.26200.9711 (Windows 11) | |
| Node.js | v24.18.0 | |
| npm | 11.16.0 | |
| Git | 2.54.0.windows.1 | |
| Rust / Cargo | 1.98.1 | |
| Java | 21.0.12.1 LTS | |
| Android SDK | `C:\Users\…\AppData\Local\Android\Sdk` | platforms `android-35` only; build-tools 34.0.0 / 35.0.0 |
| ADB | 1.0.41 (37.0.1) | |
| Gradle | not on PATH | project wrapper (`gradlew`) is the supported path |
| Chrome | installed | used directly by Playwright; no browser download needed |
| Disk | `D:` 175 GB free, `C:` 3.6 GB free | |

### Connected device

| Property | Value |
|---|---|
| Model | Samsung SM-S911B (Galaxy S23) |
| Android | 15 (API 35) |
| ABI | arm64-v8a |
| Resolution | 1080 × 2340 |
| Transport | Wireless debugging (`adb-RZCW92Q7WWX-…_adb-tls-connect._tcp`) |
| Authorization | Already authorized |

## Machine constraints honoured

- `C:` was **not** filled or modified. No SDK was relocated.
- Capacitor 8 requires API 36, which was absent from the installed SDK. A **workspace-local** SDK root
  was created at `D:\kairo\.tooling\android-sdk` (175 MB copied from the existing install plus
  `platforms;android-36` and `build-tools;36.0.0` downloaded there). Nothing outside the project
  volume changed.
- Gradle caches were redirected to `D:\GradleCache` (`GRADLE_USER_HOME`).
- Playwright uses the installed Chrome (`channel: 'chrome'`) instead of downloading browsers.

## Initial state: honest assessment

The repository was **far** from production-ready. It was a scaffold, not a shippable product.

### Build / dependency defects (all reproduced)

| # | Defect | Evidence |
|---|---|---|
| B1 | `npm install` failed: root `esbuild@^0.25.0` conflicts with Vite 8's `esbuild@^0.27/0.28` peer | ERESOLVE transcript |
| B2 | No npm lockfile (only `bun.lock`) despite npm scripts | `ls package-lock.json` → missing |
| B3 | `src/server/firebaseTokenVerifier.ts` imported `../../firebase-applet-config.json`, a file **not in the repo** | server crash / `tsc` failure |
| B4 | `package.json` version `0.0.0` | mismatch with declared 1.0.0 everywhere else |
| B5 | `build:android` and `build:ios` (and the former `build:desktop`) were **all just `npm run build`** (a web build) | `package.json` |
| B6 | No test framework, no tests, no test script; `lint` was only `tsc --noEmit` | `package.json`, file tree |
| B7 | Android platform was **hollow**: no `gradlew`, no `settings.gradle`, no `res/`, no `@capacitor/android` dependency | `git ls-files android` |
| B8 | Desktop app (Tauri) was missing `build.rs`, `icons/`, `capabilities/`, and `@tauri-apps/cli`. The desktop app was later removed | `src-tauri` tree (deleted) |
| B9 | `android/app/build.gradle` contained **hardcoded keystore passwords** | source |

### Security defects (all confirmed by source review)

| # | Severity | Defect |
|---|---|---|
| S1 | **P0** | `/api/ai/classify`, `/api/ai/briefing`, `/api/ai/draft-reply`, `/api/ai/smart-search`, `/api/ai/chat` had **no authentication at all** |
| S2 | **P0** | `authenticateRequest` accepted any `Bearer test_simulated_*` token as `uid: test-user-123` whenever `NODE_ENV !== 'production'` (default when unset) |
| S3 | **P1** | Hardcoded personal address `<owner personal address>` in server and UI fallbacks |
| S4 | **P1** | No rate limiting anywhere; 10 MB JSON body limit on every route |
| S5 | **P1** | No security headers, no CSP, no HSTS, no cache policy on API responses |
| S6 | **P1** | Android `allowBackup="true"` with mailbox cache in WebView storage |
| S7 | **P1** | Hardcoded release keystore passwords |
| S8 | **P2** | `GET /api/auth/session` returned *any* active session's Gmail token to any device of the same user (no device binding) |
| S9 | **P2** | No prototype-pollution guard on `/api/sync/push` object merges |
| S10 | **P2** | AI failures returned **fabricated data** (all mail classified `IMPORTANT`, canned briefings, canned drafts) |

### Product-integrity defects

| # | Severity | Defect |
|---|---|---|
| P1 | **P1** | The app defaulted to `SANDBOX_ACTIVE` and shipped a **demo inbox** to anyone who opened it |
| P2 | **P2** | `DeviceManagementModal` displayed fabricated devices tied to a real personal email |
| P3 | **P2** | `ReplyComposerModal` claimed "Draft generated with heuristic fallback" while producing nothing |
| P4 | **P2** | Stale CI notifications resurrected **merged** PRs as "action required" |
| P5 | **P2** | Native shells issued `/api/...` calls against their own origin; no `VITE_API_BASE_URL` support |
| P6 | **P3** | Icon-only buttons had no accessible names; off-canvas drawer stayed focusable when closed |
| P7 | **P3** | Header metadata collided with the top bar at 360 dp on the S23 |
