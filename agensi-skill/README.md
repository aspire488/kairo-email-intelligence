# KAIRO Email Intelligence (agent skill)

Gives an AI agent a deterministic, auditable way to triage Gmail: P0-P5 priorities, open-source PR/CI tracking, query building, briefings and draft-only replies. Email is treated as untrusted data and nothing is ever sent.

## Install
Upload `kairo-email-intelligence.zip` to your agent's skills directory (SKILL.md must sit at the ZIP root). Requires Node.js 18 or newer. No `npm install`.

## Try it offline
```
echo '[{"id":"1","from":"GitHub <notifications@github.com>","subject":"[o/r] Fix (#12)","snippet":"requested your review"}]' | node scripts/kairo.mjs classify -
node scripts/kairo.mjs search-query "unread from alice last week"
```

## Commands
`classify`, `oss`, `briefing`, `search-query` run offline. `auth`, `fetch`, `draft` need Gmail access (Mode B in SKILL.md): create a Google OAuth "Desktop app" client in your own Google Cloud project (see Google's native-app OAuth documentation) and export `KAIRO_GOOGLE_CLIENT_ID` and `KAIRO_GOOGLE_CLIENT_SECRET`.

## Network access
Only `accounts.google.com`, `oauth2.googleapis.com` and `gmail.googleapis.com`, and only for auth, fetch and draft. No telemetry.

## Optional Agensi tools
Email finding, verification and company enrichment are optional and used only if the agent has an Agensi MCP server connected. The code adapter (`src/agensi/adapters.ts`, source repo only) always reports `unavailable`; Agensi tool schemas are pending external verification.

## License
MIT. See LICENSE.
