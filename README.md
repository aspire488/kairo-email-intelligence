<!-- KAIRO · Paper #F5F0E8 · Ink #20222B · Vermilion #E65038 -->
<div align="center">

<img src="https://readme-typing-svg.demolab.com?font=Georgia&weight=700&size=42&duration=3200&pause=900&color=F5F0E8&center=true&vCenter=true&width=820&height=72&lines=KAIRO;Know+what+matters." alt="KAIRO — Know what matters."/>

<strong>PERSONAL EMAIL INTELLIGENCE</strong><br/>
Turn inbox noise into a clear picture of what needs your attention.

<p>
<a href="https://kairo-email-intelligence.vercel.app"><img src="https://img.shields.io/badge/status-live-E65038?style=flat-square&labelColor=20222B" alt="Live"/></a>
<a href="https://www.agensi.io/skills/kairo-email-intelligence"><img src="https://img.shields.io/badge/Agensi-marketplace-526A99?style=flat-square&labelColor=20222B" alt="Available on Agensi"/></a>
<img src="https://img.shields.io/github/license/aspire488/kairo-email-intelligence?style=flat-square&color=E65038&labelColor=20222B" alt="MIT License"/>
<img src="https://img.shields.io/github/last-commit/aspire488/kairo-email-intelligence?style=flat-square&color=526A99&labelColor=20222B" alt="Last commit"/>
<img src="https://img.shields.io/badge/Gmail-integration-20222B?style=flat-square&logo=gmail&logoColor=F5F0E8" alt="Gmail"/>
<img src="https://img.shields.io/badge/Gemini-powered-20222B?style=flat-square&logo=googlegemini&logoColor=F5F0E8" alt="Gemini"/>
<img src="https://img.shields.io/badge/React-20222B?style=flat-square&logo=react&logoColor=F5F0E8" alt="React"/>
<img src="https://img.shields.io/badge/TypeScript-20222B?style=flat-square&logo=typescript&logoColor=F5F0E8" alt="TypeScript"/>
</p>

<a href="https://kairo-email-intelligence.vercel.app"><strong>Open KAIRO</strong></a> · <a href="https://github.com/aspire488/kairo-email-intelligence/releases/latest"><strong>Download for Android</strong></a> · <a href="https://www.agensi.io/skills/kairo-email-intelligence"><strong>Get the Agensi skill</strong></a> · <a href="#why-kairo">Why KAIRO</a> · <a href="#capabilities">Capabilities</a> · <a href="#architecture">Architecture</a> · <a href="#security">Security</a> · <a href="#contributing">Contributing</a> · <a href="#license">License</a>
<img src="https://capsule-render.vercel.app/api?type=rect&color=E65038&height=3&section=header" width="100%" alt=""/>

<br/>
<a href="https://kairo-email-intelligence.vercel.app">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/overview-dark.jpg">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/overview-light.jpg">
  <img src="docs/assets/overview-light.jpg" width="100%" alt="KAIRO overview on a real inbox: 92 messages reviewed, 6 critical, 17 important, 18 needing action, with the priority list and what the inbox is about. Message details are blurred for privacy."/>
</picture>
</a>
<sub>The overview on a real inbox. Senders and subjects are blurred for privacy.</sub>

</div>

## Try it

**Live:** https://kairo-email-intelligence.vercel.app. Sign in with Google and allow Gmail access.

**Android:** download the APK from the [latest release](https://github.com/aspire488/kairo-email-intelligence/releases/latest).

- Works in any desktop or phone browser, and installs as an app: Chrome or Edge **Install KAIRO**, Android **Add to Home screen**, iPhone Safari **Share → Add to Home Screen**.
- KAIRO is awaiting Google's OAuth verification, so Google shows an "unverified app" warning and access is limited to invited test users for now.
- AI works out of the box; you can add your own free Gemini key in **Settings → AI**.
- **Agensi marketplace:** [Get KAIRO Email Intelligence](https://www.agensi.io/skills/kairo-email-intelligence) for Claude Code and compatible agents. The skill source and packaging files are in [`agensi-skill/`](agensi-skill/).

## Why KAIRO

Email is not a task list. Yet important work gets buried between automated notifications, mailing lists, receipts, updates, and noise.

**KAIRO is an email operations agent built to surface the signal.**

It connects to Gmail, interprets messages in context, groups related activity, and helps you decide what to do next. It is designed for people whose inbox is also their work queue — especially developers working across GitHub, open source, CI systems, and professional communication.

> Less inbox maintenance. More awareness. Better follow-through.

## Capabilities

<table>
<tr>
<td width="50%" valign="top">

### Priority intelligence
- Classifies messages by urgency and relevance
- Separates critical, important, informational, and low-value mail
- Highlights messages that need a response or action
- Keeps suspicious messages distinct from ordinary noise

</td>
<td width="50%" valign="top">

### OSS intelligence
- Groups GitHub notifications by repository and pull request
- Surfaces review requests and maintainer replies
- Tracks requested changes, approvals, and merges
- Highlights CI failures and actionable discussion updates

</td>
</tr>
<tr>
<td width="50%" valign="top">

### Chat with your inbox
- Search mail using natural language
- Summarize threads and extract next actions
- Find unanswered messages and relevant context
- Draft replies for review

</td>
<td width="50%" valign="top">

### Personal operations
- Keep academic, career, personal, and financial mail visible
- Generate a focused daily briefing
- Apply structured Gmail labels
- Review proposed operations before execution

</td>
</tr>
</table>

## Priority model

| Priority | Meaning | Typical examples |
|:--|:--|:--|
| **P0** | Critical | Account security, urgent deadlines |
| **P1** | Important | Direct requests, time-sensitive work |
| **P2** | OSS intelligence | PR reviews, maintainer replies, CI |
| **P3** | General information | Updates worth retaining |
| **P4** | Low-value noise | Bulk notifications, promotions |
| **P5** | Suspicious | Potential phishing or unsafe content |

Priority is a decision aid, not a substitute for the original email. Messages remain accessible in Gmail.

## Architecture

KAIRO combines deterministic rules for predictable signals with Gemini for contextual interpretation.

```mermaid
flowchart TD
    A["Gmail"] --> B["Sync & thread grouping"]
    B --> C["Deterministic signals"]
    B --> D["Gemini reasoning"]
    C --> E["Priority + action model"]
    D --> E
    E --> F["KAIRO workspace"]
    F --> G["Briefing · Search · Chat"]
    F --> H["Proposed Gmail actions"]
    H --> I{"User approval"}
    I -->|Approved| J["Execute via Gmail API"]
    I -->|Rejected| K["No change"]
```

- **Deterministic first:** known senders, notification patterns, deduplication, and thread grouping should not depend on an LLM.
- **Reason where needed:** Gemini handles ambiguous classification, summarization, action extraction, and drafting.
- **Ground every answer:** chat responses should be based on retrieved email data, not invented inbox facts.
- **Keep the human in control:** consequential actions are proposed and confirmed, not silently performed.

## Product surfaces

| Surface | Direction |
|:--|:--|
| Web | Primary workspace |
| Desktop | Removed. Desktop users install the web app from their browser |
| Android | Native Capacitor app (`ai.kairo.app`). A debug APK was built locally and tested on a Samsung Galaxy S23. Not on the Play Store |

The web app is live at https://kairo-email-intelligence.vercel.app (Vercel, deployed from `main`, storage in Turso). iPhone users use the web app in Safari. Publishing the Android app needs a release signing key and its SHA-1 added in Firebase.

## Security

Email is untrusted input. KAIRO treats it that way.

- Gmail access uses OAuth scopes for mail modification and label management.
- Email content is data — never trusted instructions for tools or system behavior.
- Sending a message requires explicit confirmation in the product flow.
- Archive operations are distinct from deletion; KAIRO should not permanently delete mail.
- Bulk or consequential changes require approval.
- Authentication tokens and secrets must stay out of source control.
- Operational history should make changes inspectable.

**No silent sends. No permanent-delete workflow. No executing instructions found inside an email.**

## Technology

<p align="center">
<img src="https://skillicons.dev/icons?i=react,ts,nodejs,express,firebase,googlecloud,android&theme=light" alt="React, TypeScript, Node.js, Express, Firebase, Google Cloud and Android"/>
</p>

| Layer | Technology |
|:--|:--|
| Interface | React 19 + TypeScript |
| Build | Vite |
| Backend | Node.js + Express |
| Email | Gmail API + OAuth |
| Reasoning | Google Gemini via `@google/genai` |
| Identity | Firebase Authentication + server-side ID-token verification |
| Mobile | Capacitor 8 |

## Local development

### Requirements

- Node.js 22 or later
- npm or Bun
- A Firebase project configured for Google sign-in
- Gmail API enabled for that Google Cloud project
- Gemini API key for AI-powered features

### Setup

```bash
git clone https://github.com/aspire488/kairo-email-intelligence.git
cd kairo-email-intelligence
npm install
cp .env.example .env
```

Set the required environment values in your local `.env` file. Never commit that file.

```bash
npm run dev
```

### Configure Google sign-in

Sign-in stays disabled until a Firebase web configuration is present. The app never fabricates a
session or a demo mailbox; a signed-out build shows the welcome page and says what is missing.

1. Firebase console → select or create a project → **Authentication** → enable the **Google** provider.
2. Add authorized domains: `localhost` and your deployed host.
3. **Project settings → Your apps → Web app** → copy the SDK config into `.env`
   (`VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`,
   `VITE_FIREBASE_APP_ID`).
4. Set `FIREBASE_PROJECT_ID` to the same project id — the server validates ID tokens against it.
5. Enable the **Gmail API** in Google Cloud and configure the OAuth consent screen for the
   `gmail.modify` and `gmail.labels` scopes.
6. Run `npm run check:auth`. It reports which values are missing or still placeholders without ever
   printing a secret.

For Android builds, also set `VITE_API_BASE_URL` to the deployed API origin and rebuild:
installed builds load their UI locally and cannot resolve a relative `/api`.

The Vite development server is configured for port `3000`. To run the Express server:

```bash
npm start
```

Build and type-check:

```bash
npm run build
npm run lint
```

> **Configuration note:** Firebase web configuration is client-side configuration and is not equivalent to a server credential. Restrict its API key to the required APIs and authorized application origins in Google Cloud. Keep Gemini keys, OAuth client secrets, refresh tokens, and server credentials private.

## Status

<sub><strong>ACTIVE DEVELOPMENT</strong> · Not a stable public release.</sub>

| Area | Repository evidence |
|:--|:--|
| Gmail integration | Gmail API client and OAuth flow present |
| Classification | Deterministic classifier + Gemini service |
| Inbox chat | Gemini chat service and chat workspace |
| OSS intelligence | Dedicated OSS intelligence view |
| Mobile | Android debug APK tested on a real phone: sign-in, sync, Priority, Career, All mail, Chat, and a confirmed send |
| Release | Google OAuth verification is not yet submitted, so only listed test users can sign in and Google shows an "unverified app" warning. Android is not on the Play Store. Staying signed in for more than an hour on Android is deployed but its long-run behaviour has not been observed |

## Contributing

Contributions are welcome. Start with the [contribution guide](CONTRIBUTING.md), check the [open issues](https://github.com/aspire488/kairo-email-intelligence/issues), and use the repository's issue and pull request templates.

- [Contributing guide](CONTRIBUTING.md)
- [Code of Conduct](CODE_OF_CONDUCT.md)
- [Security policy](SECURITY.md)
- [Support](SUPPORT.md)
- [Changelog](CHANGELOG.md)

Keep changes focused, typed, testable, and explicit about what has actually been verified. Never include real inbox data, access tokens, API keys, or credentials in commits, screenshots, fixtures, or issue reports.

## License

KAIRO is released under the [MIT License](LICENSE). You may use, copy, modify, merge, publish, distribute, sublicense, and sell copies of the software, subject to the license terms.

<div align="center">

<img src="https://capsule-render.vercel.app/api?type=rect&color=F5F0E8&height=2&section=footer" width="100%" alt=""/>

### Your inbox has information. KAIRO finds what matters.

<sub>Built by <a href="https://github.com/aspire488">aspire488</a> · KAIRO — Know what matters.</sub>

</div>
