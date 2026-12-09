# KAIRO — Functional & Integration Tests

## Automated coverage (54 Vitest tests, 4 files)

### `tests/deterministic.test.ts` — 17 tests
Priority model P0–P5, deterministic source tagging, user overrides, CI-failure detection, merge
detection, requested-changes detection, repository/PR grouping, duplicate grouping, merged-PR
stabilisation, repeatability.

### `tests/gmailParse.test.ts` — 6 tests
Sender name/address split, UTF-8 decoding, multipart text/HTML separation, attachment detection,
malformed payload survival, display-name fallback.

### `tests/firebaseTokenVerifier.test.ts` — 11 tests
Valid token, malformed structure, expiry, audience, issuer, tampered signature, foreign key,
`alg` confusion, unknown `kid`, unverified email, missing subject.

### `tests/apiAuth.test.ts` — 20 tests
Health endpoint, API 404s, `no-store`, unauthenticated rejection on all five AI routes, removed
simulated-token bypass, malformed header, forged token, unauthenticated device/session/sync routes,
authenticated request reaching the handler, prototype-pollution rejection, oversized array, oversized
body, rate-limit enforcement.

Result: **54 passed** (three consecutive runs).

## Journeys verified in a real browser

See `WEB-RESULTS.md` (12 Playwright tests).

## Gmail integration — NOT VERIFIED

Every Gmail journey below requires an OAuth consent with a real Google account. No Firebase project,
no OAuth client, and no controlled test mailbox were available, so these were **not exercised**:

OAuth authorize/callback · token refresh · connection state · initial sync · incremental sync ·
pagination · thread grouping · label discovery/creation · message retrieval · Gmail search ·
rate limits · revoked scopes · empty inbox · large inbox.

The client implementation was reviewed and its parsing/decoding paths are unit-tested, but
**no claim is made that Gmail works end-to-end.** This is a release blocker, not a pass.

## Intelligence / chat / drafts — partially verified

| Behaviour | Status |
|---|---|
| Deterministic classification is deterministic | Verified |
| Gemini used only for ambiguous mail | Verified by code path (deterministic match short-circuits) |
| AI failure surfaces an error instead of fabricated output | Verified (`503 ai_not_configured`, no `results`) |
| Grounding / prompt-injection resistance | Reviewed, **not** executable without a Gemini key |
| Classification precision/recall | **Not measured** — no labelled corpus or model access |

## Gmail actions

| Action | Status |
|---|---|
| Confirmation before send | Verified in code and UI flow |
| No permanent-delete workflow | Verified by source search |
| Audit log of consequential operations | Implemented (`localStorage`, capped at 500) |
| Archive / label / draft execution against Gmail | **Not verified** (no credentials) |

## Defects found and fixed during functional testing

| Defect | Severity | Fix | Regression test |
|---|---|---|---|
| Merged PR could stay "action required" after a stale CI notice | P2 | merged state now overrides pending status | `does not leave a merged PR marked as action required…` |
| AI routes returned fabricated classifications/briefings/drafts on failure | P2 | provider errors now surface as 503/502 | `fails closed when Gemini is not configured` |
| Device modal showed invented devices + a real address | P2 | empty state with explicit message | Playwright + source change |
| Draft composer claimed a "heuristic fallback" that never existed | P2 | honest error message | source review |
| Native builds called `/api` on their own origin | P2 | `VITE_API_BASE_URL` resolution with a clear error | source review |
| Demo inbox served to anonymous visitors | P1 | welcome screen only; no demo data path | Playwright `never exposes the workspace shell…` |
