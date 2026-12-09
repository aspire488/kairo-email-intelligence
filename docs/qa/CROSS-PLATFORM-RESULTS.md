# KAIRO — Cross-Platform Consistency

> **Update 2026-12-09:** the Windows desktop (Tauri) app was removed. KAIRO ships as the web app (installable from the browser) and the Android app. Desktop rows below are kept as a historical record.

| Capability | Web | Android (S23) | Windows desktop |
|---|---|---|---|
| Build artifact produced | yes (`dist/`) | yes (debug APK) | **no** (blocked) |
| Installed/launched | browser | yes | **no** |
| Signed-out welcome screen | verified | verified (screenshot) | n/a |
| Google sign-in | not configured | not configured | n/a |
| Gmail connection/sync | unverified | unverified | n/a |
| Chat, search, briefing | unverified | unverified | n/a |
| Priority classification UI | unverified | unverified | n/a |
| Session revocation | unverified | unverified | n/a |
| Data after restart | unverified | unverified | n/a |

## Consistency work completed in code

1. **Single API client** — `src/lib/api.ts` + `src/lib/apiBase.ts` are now used by every server call
   (chat, classify, briefing, draft, search, devices, session). Previously each call site did its own
   relative `fetch`, which could never work in a native shell.
2. **Explicit failure on misconfigured installed builds** — native/desktop builds without
   `VITE_API_BASE_URL` raise a clear message instead of silently targeting their own origin.
3. **Device-scoped sessions** — a stable per-installation `deviceId` is generated and sent, so the
   server binds the Gmail session to that device rather than handing out "any active session".
4. **Platform-aware sign-in** — native uses the redirect flow (WebViews cannot show popups); web uses
   the popup flow.

## Verdict

Cross-platform *product* consistency **cannot be asserted**. Only one of three release surfaces could
be built, and no surface could authenticate. The underlying data-consistency and multi-client
synchronisation questions remain open.
