# KAIRO — Performance Results

Measurements taken locally; no throttling, no production network conditions.

## Web bundle (production build)

| Asset | Size | Gzip |
|---|---|---|
| `index-*.js` | 518 KB | 141 KB |
| `index-*.css` | 45.6 KB | ~8 KB |
| `web-*.js` (Capacitor bridge) | 0.9–4.4 KB | ~1.3 KB |

Vite warns that the main chunk exceeds 500 KB. The signed-out page loads no API data, so the app is
usable immediately, but an authenticated session would pay the full bundle before first render.

**Recommendation (not implemented):** route-level `React.lazy` splitting for chat/search/settings to
cut the initial payload roughly in half.

## Web runtime

| Metric | Observation |
|---|---|
| Welcome page first paint (local) | sub-second |
| Signed-out network requests to the API | zero |
| Uncaught page errors across 12 journeys | zero |
| Horizontal overflow at 6 widths | none |

## Android (Samsung SM-S911B)

| Metric | Value |
|---|---|
| Cold start (`am start -W`) | ~1.1 s TotalTime |
| Process PSS after launch | 176 MB |
| Crash / ANR in logcat | none |
| Rotation / background / cold restart | no reload failure |

## Reliability runs

| Run | Result |
|---|---|
| `vitest run` ×3 consecutive | green each time |
| `playwright test` full suite | 12/12 green |
| Android install + launch after final build | success, no crash |

## Not measured

Authenticated inbox rendering at scale, search latency, memory growth over time, request duplication
under sync, and Gemini round-trip latency — all require a configured mailbox and/or AI key.
