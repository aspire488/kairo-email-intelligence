# KAIRO — Release Readiness

> **Update 2026-12-09:** the Windows desktop (Tauri) app was removed. KAIRO ships as the web app (installable from the browser) and the Android app. Desktop rows below are kept as a historical record.

## Gate status

| Gate | Required | Actual | Status |
|---|---|---|---|
| Build | all required builds succeed | web + Android APK succeed; Windows installer blocked by OS policy | **FAIL** |
| Type safety | no type errors | `tsc --noEmit` exit 0 | PASS |
| Tests | relevant suites pass | 54 unit/integration + 12 browser, three consecutive runs | PASS |
| Security | no open P0/P1 | 2 P0 + 5 P1 found and fixed; 0 open P0/P1 | PASS |
| Authentication | protected routes verified | every protected route rejects anonymous callers (tests) | PARTIAL — no real sign-in |
| Gmail | core integration verified | not exercised at all | **FAIL** |
| Web | browser journeys pass | 12/12, but only the signed-out surface | PARTIAL |
| Android | installed and exercised on S23 | installed, launched, rotated, restarted; authenticated journeys not run | PARTIAL |
| Windows | packaged app installed and exercised | no artifact produced | **FAIL** |
| Regression | no unresolved critical regressions | all checks green after fixes | PASS |
| Documentation | matches implementation | QA reports + README/.env updated | PASS (this review) |
| Deployment | production configuration verified | no hosting credentials; config checklist only | **FAIL** |

## Blocking items

1. **No Firebase/Google credentials.** Sign-in, Gmail authorization, sync, chat, search, and device
   management are unverifiable. The app correctly disables sign-in and says why.
2. **Windows installer not produced** — host application-control policy blocks compiled Rust build
   scripts (`os error 4551`). Requires a machine policy change by the owner.
3. **No release signing** for Android. Only a debug-signed APK exists; release keystore is absent.
4. **No deployed staging environment.** No provider credentials were supplied, so no staging URL,
   OAuth redirect verification, HTTPS check, or deployed smoke test was possible.
5. **`VITE_API_BASE_URL` unset** for installed builds, so native/desktop clients cannot reach an API.

## Required configuration to finish sign-in

```bash
# .env (git-ignored)
VITE_FIREBASE_API_KEY=…
VITE_FIREBASE_AUTH_DOMAIN=<project>.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=<project>
VITE_FIREBASE_APP_ID=…
FIREBASE_PROJECT_ID=<project>          # must match
GEMINI_API_KEY=…                       # enables AI routes
VITE_API_BASE_URL=https://<api-host>   # required for Android/desktop builds
```

Console steps: create/choose the Firebase project → Authentication → enable **Google** provider →
add authorized domains (`localhost`, the deployed host) → Project settings → Web app → copy config →
restrict the API key to the required APIs and allowed origins → enable Gmail API in Google Cloud.

Then: `npm run check:auth` → `npm run build` → `npx cap sync android` → rebuild APK → reinstall.

## Security follow-ups (non-blocking)

- `localStorage` caches up to 50 email bodies for offline reading (unencrypted).
- `secureStorage.ts` comment implied encrypted storage on Android; Capacitor Preferences is plaintext.
  No sensitive value currently flows through it.
- Prompt-injection resistance is prompt-level and unproven without model access.
- History-level secret sweep and credential rotation remain the owner's responsibility.
