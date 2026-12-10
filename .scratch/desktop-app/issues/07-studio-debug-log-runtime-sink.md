# 07: 5b: debug log decided at runtime, with a host sink

**Status:** ready-for-agent

**Kind:** task · **Size:** S · **Wave:** 1 · **Plan refs:** Phase 5, D1, D4, R9

**What to build:**

Generic Studio change, test-first (D1, D4, R9). Today `apps/studio/src/api/debug-log.ts` exports `debugLogEnabled = import.meta.env.MODE === "development"`, fixed when the module loads, and `flush` always POSTs the batch to the dev-server route `/__ep133-debug-log` (served only by `ep133DebugLogPlugin` in `apps/studio/vite.config.ts`, so it 404s in a production build).

- In `debug-log.ts`, replace the `debugLogEnabled` constant with an exported function `isDebugLogEnabled()`, evaluated on every call. It returns true in dev mode (`import.meta.env.MODE === "development"`) or when a host sink exists. Remove the constant; the new name makes any missed reader a type error.
- Sink contract, defined and documented in a doc comment in `debug-log.ts` (the module header plus an exported `DebugSink` type):
  - Name: `globalThis.__ep133DebugSink` (the name in PLAN D4).
  - Signature: `(lines: string[]) => void`. Each entry is one line built by `debugLine` (`<ISO time> [<source>] <message>`), without a trailing newline. The first batch starts with the existing `=== Studio loaded at <location.href>` header line.
  - "A sink exists" means `typeof globalThis.__ep133DebugSink === "function"`, checked on each call. The host can install it at any time before or after the Studio loads.
  - The Studio calls it synchronously and ignores its return value. A sink that does async work must handle its own errors.
  - It is a page-scope hook. Worker scopes have no sink, so there `isDebugLogEnabled()` is the dev-mode value.
- `appendDebugLines` and `debugLog` check `isDebugLogEnabled()` where they read the constant today. `flush` reads the sink once: if one exists, it passes the batch inside try/catch and does not POST; if the sink throws, that batch is dropped silently and later batches still go to the sink. With no sink, `flush` POSTs exactly as today. A sink also replaces the POST in dev mode. The 250 ms batching stays as it is.
- Callers outside `debug-log.ts`:
  - `apps/studio/src/api/browser-studio-transport.ts`: `tracedCommand` calls `isDebugLogEnabled()`.
  - `apps/studio/src/api/ep133/worker.ts`: its three reads (in `trace` and the file-exchange request/finish path) become `isDebugLogEnabled()` calls. Behaviour in the Worker is unchanged (dev mode only). Ticket 17 replaces these calls with a per-Worker flag.
  - `apps/studio/src/api/browser-transport.ts` never reads the constant; it only calls `debugLog` and `appendDebugLines` (Worker `log` messages), which pick up the sink automatically. No edit there.
- Rewrite the header comment of `debug-log.ts` ("Dev-only trace ... tests and production builds skip it") to say: on in dev mode or when a host sink exists; the dev server writes to `apps/studio/logs/ep133-debug.log`; the sink receives batches otherwise. The comment on `ep133DebugLogPlugin` in `vite.config.ts` is still true; leave it.
- Out of scope: the Worker flag message (17), the desktop sink (44), a batch size cap (44 adds one if it needs it), PLAN.md wording (04).

Tests, written first and failing:
- New `apps/studio/src/api/__tests__/debug-log.test.ts`. The module keeps state (`pending`, `timer`, `started`), so each test uses `vi.resetModules()` and a dynamic `import("../debug-log")`, with `vi.useFakeTimers()`, `vi.stubGlobal("fetch", ...)`, `vi.stubGlobal("__ep133DebugSink", ...)` and `vi.stubEnv("MODE", "development")` for dev mode (MODE is `test` under Vitest). Restore with `vi.unstubAllGlobals()` and `vi.unstubAllEnvs()`.
- One case in `apps/studio/src/api/__tests__/browser-studio-transport.test.ts`: with a fake sink installed, `transport.command("check", ...)` produces `[command] check ...` and `check ok in` lines at the sink. This proves `tracedCommand` decides at runtime.

Commands (from the repo root, after `pnpm install`): `pnpm test:studio`, `pnpm --filter @ep133/studio typecheck`, `pnpm lint:studio`.

**Blocked by:** None (can start immediately)

**Unblocks:** 17, 44

**Parallel notes:** `browser-studio-transport.ts` is also edited by 05, 18 and 29; this ticket only touches its debug-log import and `tracedCommand`, so rebase. `ep133/worker.ts` is also edited by 09 and 17; here it is a three-token change. 17 builds on `isDebugLogEnabled()` and the Worker calls left here. 44 implements the sink contract on the desktop side and must match it exactly.

## Acceptance criteria

- [x] `debug-log.test.ts` passes and covers: MODE `test` with no sink logs nothing and never calls fetch; dev mode with no sink POSTs one batch to `/__ep133-debug-log` with the same body as today (header first, lines joined by `\n`, trailing newline); a sink present outside dev mode gets the lines as a `string[]` (header first, then lines in call order) and fetch is never called; a sink in dev mode replaces the POST; a sink installed after the module loaded is picked up; a throwing sink throws nothing out of `debugLog` or the flush timer, and the next batch still reaches the sink; lines across two batches keep their order
- [x] The browser studio transport test shows command trace lines reaching a fake sink
- [x] The sink contract (name, signature, line format, call-time check, synchronous call, page scope only) is in the doc comments of `debug-log.ts`, and its header comment no longer says the log is dev-only
- [x] `grep -rn "debugLogEnabled" apps/studio/src` prints nothing; `grep -rni tauri apps/studio/src` prints nothing
- [x] Without a sink the web app behaves as before: dev mode still writes `apps/studio/logs/ep133-debug.log` in Chrome, and a production build logs nothing
- [x] One commit touching only `apps/studio`; `pnpm test:studio`, the Studio typecheck and `pnpm lint:studio` pass

## Comments

Verified with `pnpm test:studio` (27 files, 148 tests), the Studio typecheck and `pnpm lint:studio`. The dev-mode route was checked end to end by starting the dev server and POSTing one same-origin batch to `/__ep133-debug-log` (204, line appended to `apps/studio/logs/ep133-debug.log`). Chrome itself was not used, and no production build was run: production silence rests on the `MODE test` no-sink unit case, which takes the same non-dev branch.
