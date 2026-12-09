# KAIRO Architecture

KAIRO is one shared core with several interfaces: a web app, a Tauri desktop shell, a Capacitor mobile shell, and an agent skill. The shared logic lives in `src/lib` and is imported by each interface.

Status key: Implemented / Tested (automated) / Partially implemented / Requires configuration / Unsupported.

## Shared core

| Module | Purpose | Status |
|---|---|---|
| `src/lib/deterministic.ts` | P0–P5 classifier, `aggregateOSSContributions`, `detectDuplicateEmails` | Implemented |
| `src/lib/gmail.ts` | Gmail REST calls via `fetch`: MIME and base64url parsing, list, get, thread, labels, modify, archive, draft, send | Implemented |
| `src/lib/gmailQuery.ts` | Gmail query operator allowlist and deterministic natural-language-to-query conversion | Implemented |
| `src/types/index.ts` | Shared TypeScript types | Implemented |

Gmail send is implemented in the shared module. It is never triggered automatically (see SECURITY_MODEL.md).

## Web app

- Stack: React 19 and Vite.
- Entry points: `src/App.tsx`, `src/views`, `src/components`.
- Build: `npm run build` (runs `vite build`). Status: Implemented.

## Backend

- Stack: Express. `server.ts` mounts `src/server/apiRouter.ts`.
- Responsibilities:
  - Firebase ID-token authentication.
  - Gemini routes: `/ai/classify`, `/ai/briefing`, `/ai/draft-reply`, `/ai/smart-search`, `/ai/chat`.
  - Device sessions and cross-device sync.
- Persistence: `src/server/durableSessionStore.ts` on libSQL (`@libsql/client`): a local file by default (WAL), or Turso when `TURSO_DATABASE_URL` is set.
- Process model: single process. Status: Partially implemented (single-process SQLite is a known limit).
- Start: `NODE_ENV=production npm start` (runs `tsx server.ts`).

## Desktop

- Tauri 2, configuration in `src-tauri/`.
- Windows NSIS bundle via `npm run build:desktop`. Status: Requires configuration (see APP_PLATFORM_STATUS.md).

## Mobile

- Capacitor 8, native project in `android/`. An iOS project (`ios/`): not verified in this repository.
- Status: Partially implemented (see APP_PLATFORM_STATUS.md).

## Agent skill

- Location: `agensi-skill/`.
- `SKILL.md` plus a bundled Node CLI, `scripts/kairo.mjs`, built with esbuild from `agensi-skill/src/cli.ts`.
- The CLI imports the shared modules in `src/lib` directly. There is no duplicated logic.
- Independence: the app does not depend on the skill, and the skill does not depend on the app at runtime.
- Details: AGENSI_INTEGRATION.md.

## Gmail token flow

1. The client obtains a Google OAuth access token through a Firebase popup.
2. The token is held in client memory.
3. Optional relay: the client sends the token to `POST /api/auth/session`.
4. The server accepts the token only after it checks Google tokeninfo. The token email must match the Firebase identity, and the token must carry a Gmail scope.

Status: Implemented and Tested (automated) for the server checks. Native popup sign-in: not verified (see APP_PLATFORM_STATUS.md).

## Trust boundaries

See SECURITY_MODEL.md for boundaries and controls.
