# KAIRO Security Model

This page lists the trust boundaries, the controls in place, and the known open items. Status key: Implemented / Tested (automated) / Partially implemented / Requires configuration / Unsupported.

## Trust boundaries

1. Browser or native client.
2. KAIRO server (Express, SQLite).
3. Google: Firebase authentication and Gmail API.
4. Gemini API.
5. Email content. Treated as untrusted third-party data.

## Authentication and authorization

| Control | Status |
|---|---|
| Firebase ID-token verification: RS256, `kid` lookup with forced certificate refresh on miss, signature, `iss`, `aud`, `exp`, `iat`, `auth_time`, `sub` up to 128 characters | Implemented, Tested (automated) |
| Certificate fetch timeout of 5 s | Implemented |
| Every route except `/api/health` requires authentication | Implemented, Tested (automated) |
| Per-user isolation keyed by verified uid. User B cannot read, list, or revoke user A's sessions or sync data | Tested (automated) |
| Gmail token ownership check | Implemented |
| Device listings never include tokens | Implemented |
| Maximum 20 devices per user | Implemented |
| `DELETE /api/account/data` wipes the user's server data | Implemented |

## Data protection

| Control | Status |
|---|---|
| Gmail tokens encrypted at rest with AES-256-GCM when `KAIRO_DATA_KEY` is set | Implemented. Requires configuration |
| Without `KAIRO_DATA_KEY`, tokens are kept in memory only | Implemented |
| Hourly retention cleanup: expired sessions, and sync documents idle for more than 180 days | Implemented |
| Android secure storage uses Capacitor Preferences, not Keystore-encrypted storage | Known limit |

## Request handling

| Control | Status |
|---|---|
| Rate limits keyed on `req.ip` (honours trust proxy; `X-Forwarded-For` is not trusted directly) and on uid | Implemented |
| 512 kb request body limit | Implemented |
| Per-item validation on AI inputs | Implemented |
| Prototype-pollution key rejection | Implemented |
| CORS allowlist: Tauri and Capacitor origins plus `KAIRO_ALLOWED_ORIGINS`. No wildcard, no credentials | Implemented |
| CSRF: not applicable, because the API uses bearer tokens | Not applicable |
| Security headers and production Content Security Policy | Implemented |
| Generic error bodies | Implemented |
| Access log excludes query strings and bodies | Implemented |

## AI safety

- Email content is wrapped in escaped `<email>` blocks, and bodies are capped in length.
- Model output is schema-validated. Unknown ids are dropped, enum values are checked, confidence is clamped, and a deterministic fallback applies.
- Chat actions are limited to `create_draft`, `archive`, `apply_label`, and `open_thread`. Every action requires user approval. Nothing runs on the server.
- Gmail search queries are validated against an operator allowlist before use.
- Gemini calls use a 30 s timeout and `maxOutputTokens`.

Status: Implemented, Tested (automated).

## Gmail scope

- The app requests `gmail.modify`. It is needed for archive, labels, drafts, and send.
- `gmail.modify` is a restricted scope. Public launch requires Google OAuth verification. Status: Requires configuration.

## Hard limits

- The app never performs permanent delete.
- The app never sends email automatically.

## Known open items

- The Firebase web API key appears in git history (commit `3206b8a`). The owner must restrict or rotate it in Google Cloud. A history rewrite is optional and is the owner's decision.
- Dev-only dependency `@capacitor/cli` pulls in `tar` 7.x, which has a high-severity advisory. No patched 7.x release exists. Build-time only.
- Single-process SQLite. Status: Partially implemented.
- Android secure storage is not Keystore-encrypted (see Data protection).

## Reporting

Report suspected vulnerabilities to the repository owner. Not verified: a published security contact or `SECURITY.md` in this repository.
