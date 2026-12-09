# Changelog

All notable changes to KAIRO will be documented here.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Until the first stable release, entries may describe unreleased development work.

## [Unreleased]

### Added (full product pass, branch `feat/kairo-full-product-agensi-launch`)
- SQLite session and sync store with AES-256-GCM encryption (`KAIRO_DATA_KEY`); memory-only without the key.
- Per-user Gemini key (Settings, AI), stored encrypted server-side; `GET/PUT/DELETE /api/ai/key`.
- Local rule-based chat answers when AI is unavailable.
- Navigation built from each user's mail.
- `DELETE /api/account/data`, hourly cleanup, per-user device cap of 20.
- Agensi skill package in `agensi-skill/` (`npm run package:agensi`, `npm run validate:agensi`).
- `docs/FINAL_HANDOVER.md` and `docs/TESTING.md`.

### Changed (full product pass)
- Redesign in light and dark themes.
- Classifier reads `List-Unsubscribe`, `List-Id`, `Precedence` and Gmail `CATEGORY_*` labels.
- Firebase ID token verification checks RS256, `kid`, `iss`, `aud`, `exp`, `iat`, `auth_time`.
- Gemini calls: schema validation, action allowlist, 30 s timeout, one retry on 429/503.
- Open source grouping by repo and workflow; "Run failed:" detected as CI failure.

### Fixed (full product pass)
- Fake demo data, hardcoded "Upcoming milestones" and the fake biometric gate removed from the UI.
- Gmail query validation, Gmail token ownership check, CORS allowlist, rate limits.
- Draft reply hidden for automated senders; briefing errors shown to the user.

### Security (full product pass)
- A Firebase web key was committed in a tracked Android bundle (commit `3206b8a`). The owner must restrict or rotate it in Google Cloud. This was not done.

### Removed
- Removed the Tauri desktop app; desktop users install KAIRO from the browser instead.

### Added
- Repository contribution, security, support, and community standards.
- MIT License.
- Dedicated signed-out welcome page with Google sign-in as the only entry point.
- Firestore-free Firebase ID-token verification on the server, driven by `FIREBASE_PROJECT_ID`.
- Rate limiting, security headers, strict body limits, and typed API error handling.
- Vitest unit/integration suite and Playwright browser suite.
- `npm run check:auth` configuration preflight.
- Real Capacitor Android platform, Tauri build script, capabilities, and generated icons.

### Changed
- Documentation and repository metadata.
- `build:android`, `build:desktop`, and `build:ios` now run real native builds instead of a web build.
- API clients use a single authenticated helper that resolves the correct origin per platform.

### Fixed
- Unauthenticated access to all `/api/ai/*` routes, and removal of the simulated-token bypass.
- Fabricated classifiers, briefings, and drafts returned when Gemini was unavailable; failures now
  surface as `503`/`502`.
- Merged pull requests being re-flagged as action-required by stale CI notifications.
- Demo inbox and fabricated device records shown to anonymous visitors.
- Android `allowBackup`, cleartext traffic, and hardcoded release keystore passwords.
- Mobile header overflow, unlabeled icon buttons, and an off-canvas drawer that stayed focusable.
