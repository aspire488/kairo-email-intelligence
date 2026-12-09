# KAIRO — Android / Samsung Galaxy S23 Results

## Device

| Property | Value |
|---|---|
| Model | Samsung SM-S911B (Galaxy S23) |
| Android | 15 (API 35) |
| ABI | arm64-v8a |
| Screen | 1080 × 2340 |
| Connection | Wireless debugging over ADB (authorized) |

## Build (genuine native artifact)

The Capacitor Android platform in the repository was **hollow** (no Gradle wrapper, no resources, no
`@capacitor/android` dependency), so a real build was impossible. The platform was regenerated with
`npx cap add android`, then hardened (see below) and built with Gradle.

| Property | Value |
|---|---|
| Package | `ai.kairo.app` |
| Version | 1.0.0 (versionCode 1) |
| minSdk / target / compile | 24 / 36 / 36 |
| Signing | debug key (`CN=Android Debug`) — **not a release artifact** |
| Size | 4,359,519 bytes |
| SHA-256 | `aba4a0709db9432b74d758e1318a668246d490541c861fe26c430b091a77a051` |
| Path | `release/kairo-1.0.0-debug.apk` |

`adb install -r` → **Success**.

## Manifest hardening

- `allowBackup="false"`, `fullBackupContent="false"` (mailbox cache is no longer backup-eligible).
- `usesCleartextTraffic="false"`.
- Permissions declared: `INTERNET`, `VIBRATE`, `POST_NOTIFICATIONS`, `USE_BIOMETRIC`.
- Removed the unverified `https://kairo.ai/app` app-link filter (no `assetlinks.json` exists).
  The `kairo://` scheme filter remains.

## Device sessions exercised

| # | Scenario | Result | Evidence |
|---|---|---|---|
| 1 | Fresh install (`adb install -r`) | Success | install transcript |
| 2 | Cold launch | `Status: ok`, ~1.1 s | `android/01-launch-overview.png`, `06-welcome-screen.png` |
| 3 | Background → foreground | Resumed without reload or crash | `android/02-foreground-resume.png` |
| 4 | Rotation to landscape | Re-rendered, no clipping | `android/03-landscape.png` |
| 5 | Cold restart after force-stop | Relaunched cleanly | `android/04-cold-restart.png` |
| 6 | Crash / ANR scan (`logcat`) | **None found** | logcat excerpt |
| 7 | Memory | 176 MB PSS total | `dumpsys meminfo` |

## Layout defect found on the device (and fixed)

The first device build showed the header metadata wrapping to four lines and colliding with the top
bar at 360 dp — a defect invisible on desktop viewports. Fixed by collapsing the breadcrumb metadata
and labels below the `sm` breakpoint. Rebuilt and re-installed; the layout now holds
(`android/05-header-after-fix.png`, `06-welcome-screen.png`).

## Sign-in state on device

The APK was built **without** Firebase credentials, so the welcome screen correctly reports
"Sign-in is not configured on this build" and disables the Google button. This is the intended
fail-closed behaviour, not a rendering failure.

## Not verified on device

- Google sign-in, Gmail authorization, inbox sync, chat, search, OSS intelligence, notifications:
  **not exercised** — require real credentials, and the native build has no `VITE_API_BASE_URL`.
- Network loss/recovery: toggling the phone's Wi-Fi would sever the wireless ADB link used for testing,
  so offline behaviour was **not** tested on the device.
- Release-signed APK / AAB: release signing requires the owner's keystore; no release artifact exists.

**Conclusion:** the app installs and runs stably on the physical S23, but the Android release gate is
**not** met because the authenticated product journeys were never exercised on the device.
