# KAIRO — Web Results

Engine: installed Google Chrome (Playwright `channel: 'chrome'`), headless.
Server: production build (`npm start`, `NODE_ENV=production`) on `http://127.0.0.1:3100`.
Result: **12 / 12 passed** (14.7 s). Traces/screenshots in `docs/qa/evidence/`.

## Responsive matrix

| Viewport | Overflow | Screenshot |
|---|---|---|
| 360 × 780 | none | `screenshots/welcome-360-mobile.png` |
| 390 × 844 | none | `screenshots/welcome-390-mobile.png` |
| 768 × 1024 | none | `screenshots/welcome-768-tablet.png` |
| 1024 × 768 | none | `screenshots/welcome-1024-laptop.png` |
| 1440 × 900 | none | `screenshots/welcome-1440-desktop.png` |
| 1920 × 1080 | none | `screenshots/welcome-1920-large.png` |

Assertion: `documentElement.scrollWidth <= innerWidth + 1` and zero uncaught page errors.

## Functional checks

| Test | Result |
|---|---|
| Branding, promises, Google sign-in action present | pass |
| No workspace shell, no demo mailbox, no "Sandbox" before sign-in | pass |
| Sign-in disabled with explicit "not configured" message when Firebase is unset | pass |
| Keyboard focus visible on the sign-in action | pass |
| Reduced-motion preference honoured | pass |
| Security headers on the document (`nosniff`, `DENY`, CSP, referrer policy) | pass |

## Accessibility work triggered by testing

| Finding | Fix |
|---|---|
| Mobile menu button had no accessible name | `aria-label` + `aria-expanded` |
| Off-canvas drawer stayed in the tab order when closed | `inert` while closed below the md breakpoint |
| Icon-only collapse/close/sign-out buttons unlabeled | `aria-label` added |

## Not covered

Authenticated workspace (inbox, priority views, chat, search, settings) — requires Google sign-in
credentials that were not available. Those routes and components compile and unit-tested logic exists,
but **their authenticated behaviour is unverified in a browser.**

## Performance observations (production build)

- Initial JS: 518 KB minified / 141 KB gzip (single chunk; Vite warns > 500 KB).
- CSS: ~45 KB / ~8 KB gzip.
- First contentful paint on the welcome page: sub-second locally (no network throttling applied).
- No duplicated requests observed on load; the signed-out page issues **no** API calls.
