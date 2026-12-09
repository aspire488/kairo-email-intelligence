# Agensi Integration

This page covers the KAIRO email-intelligence skill for Agensi: what is packaged, how it reaches Gmail, and the listing terms. Status key: Implemented / Tested (automated) / Partially implemented / Requires configuration / Unsupported.

## Status summary

- Packaging, validation, and tests: Tested (automated) via the scripts below.
- Live Agensi tool integration: Partially implemented. The code adapter returns `unavailable`. Live integration is pending external verification.
- Submission: manual. The owner submits. Nothing has been uploaded.

## Commands

Run from the repository root.

```bash
npm run validate:agensi
npm run test:agensi
npm run package:agensi
```

`package:agensi` writes to `dist/agensi/`:

- `kairo-email-intelligence.zip`
- `manifest.json`
- a `.sha256` checksum file

The package build is deterministic and reproducible. Expected output and checksum values: not verified in this document. Record the checksum from your own build.

The ZIP must have `SKILL.md` at its root. The size limit is 50 MB.

## Skill structure

- `agensi-skill/SKILL.md`: instructions for the agent.
- `agensi-skill/scripts/kairo.mjs`: bundled Node CLI, built with esbuild from `agensi-skill/src/cli.ts`. It imports the shared modules in `src/lib`.
- The app does not depend on the skill, and the skill does not depend on the app.

## Gmail access

| Mode | Source | Scope | Notes |
|---|---|---|---|
| A | The agent's own Gmail connector, if present | Defined by the connector | Used first when available |
| B | Local loopback OAuth with PKCE, using the user's own Google Desktop OAuth client | `gmail.readonly` by default. `gmail.compose` only for drafts | Token file has mode `0600` in the OS config directory |

The skill has no send command.

## Agensi tools

- Agensi tools are reached through Agensi's MCP server. Users sign in with their own Agensi account.
- Generic tools: `find_tools`, `quote_tool`, `run_tool`, `check_job`, `read_result`.
- Known tool ids: `agensi:people.email.find`, `agensi:people.email.verify`.
- No Agensi-branded company-enrichment tool exists. Provider tools are reachable through `run_tool`.
- Input and output schemas are not publicly documented. The skill's code adapter returns `unavailable` until the real schema is verified.
- `SKILL.md` tells the agent to: read the real schema with `find_tools`, quote the cost, get user approval, run the tool, and report provenance.

## Agensi terms (read 2026-12-09)

Source: agensi.io/terms.

- No undisclosed network calls.
- No off-platform links in listings (section 6.3a).
- Maximum 10 Agensi tools per skill (section 6.5).
- The listing must describe at least 3 things the skill does.

## Commercial terms

From the owner's email with Agensi:

- Free initial listing. Paid listing possible later.
- Revenue split: 70% creator, 30% Agensi.
- Creator keeps IP. Listing is non-exclusive. Delisting is allowed.
- Review: automated scan plus manual review, 24–48 h according to agensi.io/sell.

## Open items

- Verify the Agensi tool input and output schemas before enabling live calls. Status: Requires configuration.
- Owner reviews the listing text before submission.
- Owner uploads the package manually.
