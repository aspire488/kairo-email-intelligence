# KAIRO Deployment

This page covers configuration, build, run, backup, and upgrade for the KAIRO server and web app. Status key: Implemented / Tested (automated) / Partially implemented / Requires configuration / Unsupported.

Do not deploy automatically. Each deployment is a manual step.

## Environment variables

Source: `.env.example`. Copy it with `cp .env.example .env` for local use. `.env` is git-ignored.

| Variable | Purpose | Required |
|---|---|---|
| `GEMINI_API_KEY` | Server-side Gemini key. Without it the AI routes return 503 | For AI features |
| `FIREBASE_PROJECT_ID` | Firebase project whose ID tokens the server validates. Must match `VITE_FIREBASE_PROJECT_ID` | Yes |
| `VITE_FIREBASE_*` | Public Firebase web config, embedded in the client bundle at build time | Yes for the web app |
| `VITE_API_BASE_URL` | API origin for native builds (Capacitor Android). Leave empty when the same host serves the app and API | Native builds |
| `NODE_ENV` | Set to `production` in production | Yes |
| `PORT` | Server port. Default in `.env.example`: `3000` | No |
| `HOST` | Bind address. Default in `.env.example`: `0.0.0.0` | No |
| `APP_URL` | Deployed application URL | No |
| `TURSO_DATABASE_URL` / `TURSO_AUTH_TOKEN` | Turso (libSQL) database URL and token. When set, replaces the local file. Required on Vercel | Vercel |
| `KAIRO_DB_PATH` | SQLite file path. Default `./.data/kairo.db`. Must be on a persistent volume | Yes in production |
| `KAIRO_DATA_KEY` | 64 hex characters (32 bytes) for encrypting Gmail tokens at rest | Recommended |
| `GOOGLE_OAUTH_CLIENT_ID` | The "Web client (auto created by Google Service)" OAuth client ID from Google Cloud Credentials. Not secret. Lets the native Android app stay signed in (refresh tokens). Without it and the secret, Android users re-sign in about hourly | No |
| `GOOGLE_OAUTH_CLIENT_SECRET` | That client's secret. Secret. Google shows it only once; if lost, add a new one with "Add secret" | No |
| `KAIRO_ALLOWED_ORIGINS` | Extra comma-separated origins allowed to call `/api` | No |

Generate `KAIRO_DATA_KEY`:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Expected output: one line of 64 hex characters. Store it in your secret manager. If you lose it, stored Gmail tokens cannot be decrypted and users must sign in again.

Without `KAIRO_DATA_KEY`, tokens stay in memory only, and users re-authenticate after a restart.

## Build and run

Prerequisite: Node.js 22.13 or later.

```bash
npm ci
npm run build
NODE_ENV=production npm start
```

`npm start` runs `tsx server.ts`. Status: Implemented. Commands not run in this session: Not verified.

## Vercel + Turso

Vercel functions have no persistent disk, so storage lives in Turso. `api/index.ts` serves `/api/*`; `vercel.json` serves `dist/` and the SPA fallback.

1. Create a Turso database; copy its URL and an auth token.
2. In Vercel project settings, set: `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, `KAIRO_DATA_KEY`, `FIREBASE_PROJECT_ID`, `GEMINI_API_KEY`, `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`, `NODE_ENV=production`, `APP_URL`, and all `VITE_FIREBASE_*` values (build time).
3. `KAIRO_DATA_KEY` must be a stable 32-byte value (64 hex chars or base64). Never rotate it casually and never leave it unset on Vercel: without it, tokens and saved Gemini keys live in per-instance memory and vanish on cold starts.
4. Add the Vercel domain to Firebase Authentication authorized domains.

The schema is created on first request. Local dev and Render keep using the file database.

## Firebase setup

1. Enable the Google sign-in provider.
2. Add your deployed domain to the authorized domains list.
3. Restrict the web API key in Google Cloud to the APIs and origins it needs.

## Google Cloud setup

1. Enable the Gmail API.
2. Configure the OAuth consent screen with the `gmail.modify` scope.
3. `gmail.modify` is a restricted scope. Google OAuth verification is needed for more than 100 users or for public launch.

## Backup

The database is SQLite in WAL mode. Choose one:

- Stop the server, then copy the database file.
- Or use SQLite's online backup while the server runs. Not verified in this repository.

Copy the `-wal` and `-shm` files with the database if the server is running and you copy the file directly. Not verified.

## Upgrade and rollback

- Upgrade: deploy the new build and keep the existing database file.
- Rollback: deploy the previous build and keep the database file.
- Schema: tables use `CREATE TABLE IF NOT EXISTS`. There are no migrations yet. A rollback to a build with an older schema is not verified.
