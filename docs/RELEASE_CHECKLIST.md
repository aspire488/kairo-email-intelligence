# Release Checklist

Use one checklist per release. Tick each box only after you have seen the evidence. Status key: Implemented / Tested (automated) / Partially implemented / Requires configuration / Unsupported.

## A. KAIRO app

- [ ] Tests green (`npm test`)
- [ ] CI green (`checks` job; `desktop` and `android` if those platforms ship)
- [ ] Production dependency audit clean (command not verified in this repository). Known exception: dev-only `@capacitor/cli` → `tar` 7.x advisory (see SECURITY_MODEL.md)
- [ ] Firebase web API key restricted in Google Cloud, and rotated if the owner decides so
- [ ] Google OAuth verification completed for `gmail.modify` (required for more than 100 users or public launch)
- [ ] `KAIRO_DATA_KEY` set (64 hex characters) in the production environment
- [ ] `KAIRO_DB_PATH` points to a persistent volume
- [ ] Tauri `connect-src` in `src-tauri/tauri.conf.json` includes the deployed API origin
- [ ] Native Google sign-in verified on devices (Tauri and Android)
- [ ] iOS build run on macOS with Xcode
- [ ] Manual QA pass completed; results recorded in `docs/qa/`

## B. Agensi skill

- [ ] `npm run validate:agensi` green
- [ ] `npm run test:agensi` green
- [ ] `npm run package:agensi` run; ZIP, `manifest.json`, and `.sha256` created in `dist/agensi/`
- [ ] Checksum recorded in the release notes
- [ ] Manual test in a real agent with a Gmail connector (Mode A)
- [ ] Agensi tool schemas verified with `find_tools` (see AGENSI_INTEGRATION.md)
- [ ] Owner reviews the listing text
- [ ] Owner uploads the package manually. Nothing is uploaded automatically

## Before deploying

- [ ] Deployment is run by hand. See DEPLOYMENT.md for steps and the backup of the database file
