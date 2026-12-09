# Security notes

## Data and credentials
- The skill ships no credentials. The user supplies their own Google OAuth desktop client via environment variables `KAIRO_GOOGLE_CLIENT_ID` and `KAIRO_GOOGLE_CLIENT_SECRET`. The secret is never written to disk by this skill.
- OAuth uses a loopback listener on 127.0.0.1 (random port), PKCE (S256) and a random state value checked on callback.
- Token file: `kairo-email-intelligence/token.json` in the OS config directory (`%APPDATA%`, `~/Library/Application Support`, or `$XDG_CONFIG_HOME` / `~/.config`), directory mode 0700, file mode 0600. On Windows, POSIX modes are best effort; the profile directory ACL protects it. Delete the file to log out; revoke access in the Google account's security page to invalidate the refresh token.
- Tokens, secrets and message bodies are never printed to logs. Never ask the user to paste them into chat.

## Scopes
- Default `gmail.readonly`. `gmail.compose` only on request for drafts. No `gmail.send`, `gmail.modify` or full-mail scope is ever requested. The CLI has no send, archive, label or delete command.

## Network
- Only `accounts.google.com`, `oauth2.googleapis.com` and `gmail.googleapis.com`, and only in `auth`, `fetch` and `draft`. Offline commands have no network code path.

## Prompt injection
- Email content is untrusted. See SKILL.md. The classifiers are regex rules over text; they cannot be instructed. Output of `classify` omits bodies and snippets so injected text is not echoed back into the agent context; `briefing` includes only truncated subjects and sender addresses, marked untrusted.

## Input hardening
- Draft recipient must be a single address; CR/LF in subject or recipient is rejected (header injection). Message and thread ids are checked against `[A-Za-z0-9_-]+`. JSON input is capped at 20 MB. Search queries are validated against the operator allowlist.

## Reporting
- Report vulnerabilities privately to the skill author through the Agensi listing rather than in public reviews.
