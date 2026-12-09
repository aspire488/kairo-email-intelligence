# KAIRO — Windows Desktop Results

## Outcome: **NOT BUILT — blocked by OS application-control policy**

No Windows installer was produced, so nothing was installed and nothing was exercised. This is
reported as a blocker, not a pass.

## What was missing in the repository (fixed)

| Item | Status |
|---|---|
| `src-tauri/build.rs` (required by `tauri-build`) | added |
| `src-tauri/icons/*` (32, 128, 128@2x, `.ico`) | generated from the KAIRO palette |
| `src-tauri/capabilities/default.json` (Tauri 2 requirement) | added, minimal permissions |
| `@tauri-apps/cli` dependency | added |
| `src-tauri/target` inside the project volume | configured |
| CSP allowing `unsafe-eval` and any `https:` origin | tightened to an explicit allowlist |
| Bundle targets referencing macOS/Linux artifacts on Windows | reduced to `nsis` |
| Missing window `label` needed by capabilities | set to `main` |
| `build:desktop` script that only ran `vite build` | now runs `tauri build` |

## The blocker

Both `tauri build` and `tauri build --debug` fail while compiling dependencies:

```
error: failed to run custom build command for `serde_core v1.0.229`
  could not execute process `D:\kairo\src-tauri\target\debug\build\serde_core-…\build-script-build`
  An Application Control policy has blocked this file. (os error 4551)
```

Confirmed machine-wide, not project-specific:

- `cargo new` + `cargo build` (no build script) **succeeds**.
- The same crate **with** a `build.rs`, in either profile, fails with the identical `os error 4551`.

So Windows is refusing to execute locally compiled **build-script binaries**. This is a
Smart App Control / WDAC policy on the host. Resolving it requires changing machine security policy
(e.g. disabling Smart App Control or adding a WDAC exception), which is outside the authorized scope of
this task and would weaken host protection. It was not attempted.

## What the owner must do to unblock

1. Decide whether this host may run locally built unsigned binaries (Smart App Control → Off, or a
   WDAC/AppLocker allow rule for `D:\kairo\src-tauri\target`).
2. Ensure the NSIS bundler can download its toolchain.
3. Run `npm run build:desktop`, then install `src-tauri/target/release/bundle/nsis/KAIRO_1.0.0_x64-setup.exe`.
4. Re-run the desktop checklist below.

## Desktop checklist still outstanding

First launch · sign-in · Gmail connection · window resize · minimise/maximise · close/reopen ·
session persistence · chat/search · inbox navigation · OS permissions · network failure · offline
recovery · update path · uninstall behaviour.

## Additional desktop gap that is independent of the blocker

The Tauri app loads its UI from the local bundle, so `/api` calls cannot resolve without a configured
`VITE_API_BASE_URL`. `src/lib/apiBase.ts` now fails with an explicit message instead of silently
calling the wrong origin, but a desktop release still needs a deployed API origin baked in at build
time.
