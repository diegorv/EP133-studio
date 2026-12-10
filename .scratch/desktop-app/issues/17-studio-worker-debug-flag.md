# 17: 5b: tell the Worker at start-up whether logging is on

**Status:** ready-for-agent

**Kind:** task · **Size:** S · **Wave:** 2 · **Plan refs:** Phase 5, D4, D1, R9

**What to build:**

Generic Studio change, test-first, in its own commit (D1, D4, R9).

Starting point, once 07 and 09 have landed:
- `apps/studio/src/api/debug-log.ts` exports `isDebugLogEnabled()` (07). It returns true in dev mode or when the page has a host sink (`globalThis.__ep133DebugSink`). `appendDebugLines` and `debugLog` check it on each call, and `flush` hands batches to the sink.
- `apps/studio/src/api/ep133/worker.ts` still decides logging on its own. Its `trace()` and the file-exchange path in `exchange()` (`file_describe_request` when the request starts, the `if` around `file_describe_reply` and the failure line in `finish`) call `isDebugLogEnabled()`. In a Worker scope no sink exists and initialization scripts don't run, so this is only the dev-mode value. A release desktop build never gets Worker lines.
- The Worker posts each trace to the page as a `log` Worker message. `BrowserTransport.handleMessage` in `apps/studio/src/api/browser-transport.ts` passes it to `appendDebugLines`, so it reaches the sink once the Worker sends it. This path needs no change.
- 09 moved the `frame` branch of `scope.onmessage` into a dispatch function in `apps/studio/src/api/ep133/unexpected-frames.ts`. The Worker passes it `trace`.

Build:
1. `apps/studio/src/api/ep133/messages.ts`: add `{ type: "debug"; enabled: boolean }` to `PageMessage`.
2. New module `apps/studio/src/api/ep133/worker-trace.ts`. It holds the per-Worker flag and the gated trace. For example, `createWorkerTrace(notify: (message: WorkerMessage) => void)` returns `{ trace(message: string): void; setEnabled(enabled: boolean): void; enabled(): boolean }`.
   - The flag starts off. `trace` posts `{ type: "log", line: debugLine("worker", message) }` only while it is on.
   - The module may import `debugLine` from `../debug-log` and types from `./messages`. It must not import `./generated/koii_wasm.js` or `worker.ts`. The generated bindings are absent until `build:wasm` runs, and `worker.ts` calls `init()` and sets `scope.onmessage` on import, so Vitest cannot load either.
3. `worker.ts`:
   - create one module-level instance with the existing `notify`, and replace the body of `trace()` with it (or use it in place of `trace`);
   - replace every `isDebugLogEnabled()` call in the file with the instance's `enabled()`, including the two in `exchange()`, so the WASM describe calls run only when the flag is on;
   - add a `debug` branch to `scope.onmessage` that calls `setEnabled(data.enabled)` and returns;
   - remove the `isDebugLogEnabled` import. Keep importing `summarize` (and `debugLine` if still used).
   - Don't touch 09's dispatch function. It still gets `trace` from `worker.ts`, which is now gated by the flag.
4. `browser-transport.ts`, in `connect()`: right after `new Worker(...)`, and before `this.session = session` and `resolve()`, post `{ type: "debug", enabled: isDebugLogEnabled() } satisfies PageMessage`. Frames reach the Worker only once `this.session === session`, and jobs only after `connect()` resolves, so this message comes first. A Worker handles messages in the order they were posted, so it sets the flag before it handles any frame or run.

Behaviour that stays the same: dev mode in Chrome still logs Worker lines to `apps/studio/logs/ep133-debug.log`; a production web build with no sink logs nothing; the text of every trace line is unchanged.

The flag is read once per Worker. A sink installed after `connect()` gets page lines at once (07), and Worker lines from the next connect. The desktop bootstrap (44) installs the sink before the Studio loads, so this is enough.

Out of scope: 07's sink contract and `flush`, the desktop sink (44), which lines are traced, `browser-studio-transport.ts`, and PLAN.md wording (04).

Tests, written first and failing:
- New `apps/studio/src/api/__tests__/worker-trace.test.ts`, with a spy as `notify`: `trace` posts nothing before `setEnabled(true)`; after it, one `trace("hello")` posts one `log` message whose line ends with `[worker] hello`; after `setEnabled(false)` it is silent again, and `enabled()` follows each change.
- In `apps/studio/src/api/__tests__/browser-transport.test.ts`, with the existing `browser()` fake Worker (its `postMessage` is the `workerMessage` spy):
  - Under Vitest (MODE `test`, no sink), after `connect()` the first `workerMessage` call is `{ type: "debug", enabled: false }`. Starting a job then posts the `run` message as the second call.
  - With `vi.stubGlobal("__ep133DebugSink", sink)` before `connect()`, the first call is `{ type: "debug", enabled: true }`. Do the same with `vi.stubEnv("MODE", "development")` and no sink. Add `vi.unstubAllEnvs()` to the file's `afterEach`.
  - End to end: with a fake sink stubbed, connect, `reply({ type: "log", line })` with a line built by `debugLine("worker", ...)`, then `disconnect()`. `vi.waitFor` until the sink has received an array containing that line. The batch also has 07's header line and the `disconnect` line, so match with `expect.arrayContaining`. The flush timer is 250 ms, inside `vi.waitFor`'s default timeout.
- The `debug` branch in `worker.ts` itself has no automated test, because the file can't be imported under Vitest. Keep it to the one `setEnabled` call. The manual dev-mode check below covers it.

Commands, from the repo root after `pnpm install`:
- One file: `pnpm --filter @ep133/studio exec vitest run src/api/__tests__/worker-trace.test.ts`
- Studio suite: `pnpm test:studio`
- Typecheck and lint: `pnpm --filter @ep133/studio typecheck` and `pnpm lint:studio`. Typecheck covers `worker.ts`, which imports the generated WASM bindings, so run `pnpm --filter @ep133/studio build:wasm` first if `apps/studio/src/api/ep133/generated` is missing.

**Blocked by:**

- [07: 5b: debug log decided at runtime, with a host sink](07-studio-debug-log-runtime-sink.md)
- [09: 5d: count unexpected frames in the Worker and report them to the transport](09-studio-unexpected-frame-counter.md)

**Unblocks:** 44

**Parallel notes:** 09 lands first and this ticket builds on it: both edit `scope.onmessage` in `worker.ts`, `messages.ts`, `browser-transport.ts` and its tests. The browser transport and its tests are also edited by 05 and 27 (polyfill option), in other hunks, so rebase. 06's tests pin the `connect()` error strings; leave them alone.

## Acceptance criteria

- [x] `worker-trace.test.ts` shows the trace is silent before `setEnabled(true)`, posts a `[worker]` log line after it, and is silent again after `setEnabled(false)`
- [x] A `browser-transport.test.ts` case shows `{ type: "debug", enabled: false }` as the first message posted to the Worker, before the first `run`; other cases show `enabled: true` with a stubbed sink and with MODE `development`
- [x] A `browser-transport.test.ts` case shows a Worker `log` line reaching a fake host sink
- [x] `grep -rn "isDebugLogEnabled\|debugLogEnabled" apps/studio/src/api/ep133` prints nothing, and `grep -rn "debugLogEnabled" apps/studio/src` prints nothing
- [ ] Manual check, in Chrome with `pnpm dev:studio` (from the repo root): connect the EP-133, run a sample-library refresh, and `apps/studio/logs/ep133-debug.log` gets `[worker]` lines, including `->` and `<-` file-protocol lines
- [x] One commit, with the tests in it. `git show --stat HEAD` lists only files under `apps/studio/`, and `git show HEAD | grep -i tauri` prints nothing
- [x] `pnpm test:studio`, `pnpm --filter @ep133/studio typecheck` and `pnpm lint:studio` pass

## Comments

Verified by automated tests: the trace switch and both connection cases (off by default, on with a sink or in development mode), including the first-message order, plus a Worker log line reaching a fake sink. `worker.ts` cannot be imported under Vitest, so its three `isDebugLogEnabled()` call sites, the new `debug` branch and the silent-until-told default were checked by reading the diff; the manual dev-mode check with a device waits for the repo owner.
