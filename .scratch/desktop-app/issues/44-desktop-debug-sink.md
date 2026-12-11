# 44: The desktop bootstrap supplies the Studio debug sink

**Status:** done

**Kind:** task · **Size:** XS · **Wave:** 5 · **Plan refs:** Phase 5, D4

**What to build:**

Test-first. The desktop side of 5b. Today `apps/studio/src/api/debug-log.ts` keeps the Studio log off outside development mode, so the release `.app` has no Studio lines. After 07, the Studio logs whenever `typeof globalThis.__ep133DebugSink === "function"`. It calls the sink synchronously with `(lines: string[])`, ignores the return value, and drops a batch if the sink throws. A sink that does async work must handle its own errors. Each entry is one `<ISO time> [<source>] <message>` line with no trailing newline. 25's app command `log_lines(lines: Vec<String>)` logs each entry in order at info level with target `page`. This ticket connects the two.

Starting point, once 07, 17 and 36 have landed: 15's `Invoke` type in `apps/desktop/src/webmidi/create-web-midi.ts`, 15's vitest scaffold in `apps/desktop` (node environment, tests matching `src/**/*.test.ts`), and 36's bootstrap entry. That entry runs as an initialization script in the top frame, before the Studio's scripts, and has a hook point outside the Web MIDI early return.

1. New module `apps/desktop/src/debug-sink.ts`: `createDebugSink(invoke: Invoke): (lines: string[]) => void`.
   - Each call runs `invoke("log_lines", { lines })` once, with the array unchanged: no prefix, no join and no added newline. 25's plugin adds its own timestamp and level.
   - It returns `undefined` and never throws. It catches a synchronous throw from `invoke` and attaches a `.catch` to the returned promise, so a rejected call is not an unhandled rejection. A failure is dropped silently. Do not log it through `log_lines`, which would call the same failing path again.
   - Same module also exports `installDebugSink(target: object, invoke: Invoke): void`. It sets `target.__ep133DebugSink` to `createDebugSink(invoke)` with `Object.defineProperty` (writable, configurable), with no cast, replacing any value already there. `target` is typed `object` for the same reason as 45's `win`: lib.dom declares no `__ep133DebugSink`. It makes no invoke.
   - Same rules as 15's factory and 45's shim: nothing runs at import or at `createDebugSink`, no runtime import of `@tauri-apps/api`, and no read of `window`, `globalThis`, `__TAURI__` or `fetch`. The target comes in as an argument.
2. In `apps/desktop/src/main.ts` (36's entry, the only module that reads globals), add `{ name: "debugSink", install: () => installDebugSink(globalThis, invoke) }` to the `shims` list passed to `bootstrap`, with the `invoke` that `main.ts` already imports from `@tauri-apps/api/core`. The Studio reads `globalThis`, and in the top frame that is the same object as `window`. 36's bootstrap runs `shims` before its Web MIDI check, so the sink is installed whether or not native `requestMIDIAccess` exists. Because the bootstrap runs before the Studio loads, the sink is present at the Studio's first `debugLog` call. It is also present when `BrowserTransport.connect()` sends 17's `debug` flag to the Worker, so Worker lines reach the sink as well.
3. `apps/desktop/README.md`: in 25's "Logs" section, and anywhere 11 or 32 left text saying the desktop app's Studio debug log goes to `apps/studio/logs/ep133-debug.log`, say instead that the Studio's page and Worker lines go to the desktop log file, in release and under `pnpm tauri dev`. Under `tauri dev`, 07's sink replaces the POST to the Vite route. A Chrome tab on the dev server has no sink, so it still writes `apps/studio/logs/ep133-debug.log`.

No volume cap. The sink receives the same lines and the same 250 ms batches as the dev-mode log, which already writes them to a file through the Vite route. There is no per-frame trace: the busiest source is the Worker's file-protocol trace, two lines per exchange. 25's rotation (5 MB per file, five old files kept) bounds the disk use.

Tests, written first and failing, in `apps/desktop/src/__tests__/debug-sink.test.ts`, with a `vi.fn()` fake invoke:
- one sink call with two lines invokes `log_lines` once, with `{ lines: [first, second] }` and the same text in the same order;
- two calls make two invokes, in call order;
- a fake invoke that throws synchronously: the sink call returns `undefined` and throws nothing;
- a fake invoke that returns a rejected promise: the sink call returns `undefined`. Await a macrotask so the rejection settles. Vitest fails the run on an unhandled rejection, so this case fails without the `.catch`;
- importing the module and calling `createDebugSink` makes no invoke;
- `installDebugSink(target, fakeInvoke)` on a plain object sets `target.__ep133DebugSink` to a function and makes no invoke; calling that function with one line invokes `log_lines` once with `{ lines: [line] }`;
- through 36's `bootstrap` (imported from `../bootstrap`): a plain fake `win` with `top` set to itself and a native `navigator.requestMIDIAccess`, a `vi.fn()` `createWebMidi` and `log`, and `shims: [{ name: "debugSink", install: () => installDebugSink(target, fakeInvoke) }]`. After the call `target.__ep133DebugSink` is a function, `navigator.requestMIDIAccess` is the same function, and `createWebMidi` was not called.

Commands, from the repo root after `pnpm install`: `pnpm test:desktop`, `pnpm --filter @ep133/desktop typecheck`. Release build: `pnpm --filter @ep133/desktop tauri build`.

Out of scope:
- any change under `apps/studio`: the sink contract and `flush` (07), the Worker flag (17), and which lines are traced;
- `log_lines`, the log plugin and its rotation (25), and any change under `apps/desktop/src-tauri`. `log_lines` is an app command, so `capabilities/default.json` does not change;
- the polyfill's own log lines (36);
- `PLAN.md` wording (04).

**Blocked by:**

- [07: 5b: debug log decided at runtime, with a host sink](07-studio-debug-log-runtime-sink.md)
- [17: 5b: tell the Worker at start-up whether logging is on](17-studio-worker-debug-flag.md)
- [36: Build the TS polyfill into an embedded IIFE, retire the POC polyfill, keep CI green](36-polyfill-build-pipeline.md)

**Unblocks:** 51, 54, 57

**Parallel notes:** 36's bootstrap entry, `apps/desktop/package.json` and `pnpm-lock.yaml` are shared with 45 and 53. 45 installs its shim at the same hook point, so whoever merges second rebases. 25's "Logs" section of `apps/desktop/README.md` is also edited by 23, 24 and 32. 17 is in the blockers so that a release build with this sink also carries Worker lines, which the hardware runs that read this log (for example 54's KB/s figures and 37's desktop arms) need. Worker lines appear only with a device connected, so this ticket does not check them in the file: 17's `browser-transport.test.ts` case proves they reach the sink.

## Acceptance criteria

- [x] `debug-sink.test.ts` was seen failing before `debug-sink.ts` existed, and passes with every case listed above
- [x] `pnpm test:desktop` and `pnpm --filter @ep133/desktop typecheck` pass from the repo root
- [x] `grep -nE '(^|[^.[:alnum:]_])(window|globalThis|__TAURI__|fetch)([^[:alnum:]_]|$)' apps/desktop/src/debug-sink.ts` prints nothing, and `apps/desktop/src/main.ts` registers the `debugSink` shim with `installDebugSink(globalThis, invoke)`
- [x] Release check (agent, no device): build with `pnpm --filter @ep133/desktop tauri build`, note the line count of `~/Library/Logs/com.diegorv.koko.133studio/koko.133studio.log`, then open the `.app` from `apps/desktop/src-tauri/target/release/bundle/macos/` with no dev server running. Wait for the Studio to load, then quit. On start-up `App.tsx` calls the editor store's `init`, which runs the `check` command with no device. The new lines include one with `=== Studio loaded at tauri://localhost` and `[command] check` lines, each logged at info level with target `page`
- [x] `apps/desktop/README.md` says the desktop app's Studio page and Worker lines go to `~/Library/Logs/com.diegorv.koko.133studio/koko.133studio.log`, in release and under `pnpm tauri dev`. The only mention of `apps/studio/logs/ep133-debug.log` left in it is about Chrome
- [x] `git diff --stat main` shows no change under `apps/studio/` or `apps/desktop/src-tauri/`

## Comments

- Implemented `createDebugSink`/`installDebugSink` as specified. `installDebugSink` uses `Object.defineProperty` with `writable` and `configurable` only (not enumerable), so the key stays out of `Object.keys(globalThis)`. One test beyond the list pins that an existing `__ep133DebugSink` is replaced.
- Deviation: the rejected-invoke case uses a plain fake invoke instead of `vi.fn()`. The ticket says a `vi.fn()` fake that returns `Promise.reject(...)` fails the Vitest run without the `.catch`; measured here (Vitest 5.1.2), it does not: a rejected promise returned by a `vi.fn()` implementation is not reported as an unhandled rejection. A plain function that returns `Promise.reject(...)` is reported (exit 1) and is what the test uses. Fail-first and the `.catch` mutation below both rely on that.
- Fail-first: with `debug-sink.ts` absent the suite failed to import the module. Every listed case was then seen failing under a temporary mutation, restored afterwards: prefixed lines, dropping the second call, removing the `try`, removing the `.catch` (run fails with `Unhandled Rejection`, exit 1), invoking at `createDebugSink` time, making `installDebugSink` a no-op, moving the bootstrap shims inside the missing-Web-MIDI branch, and skipping an existing `__ep133DebugSink`. All restored; `diff` against the saved originals was empty and the suite was green afterwards.
- Commands: `pnpm install --frozen-lockfile` (ok), `pnpm test:desktop` (92 tests, 10 files, exit 0), `pnpm --filter @ep133/desktop typecheck` (exit 0), acceptance grep (no output, exit 1), `pnpm --filter @ep133/studio build:wasm` (ok), `pnpm --filter @ep133/desktop tauri build` (ok, bundle under `$CARGO_TARGET_DIR/release/bundle/macos/koko.133studio.app`).
- Release check: log had 89 lines before launch; no `ep133-desktop` process and nothing on port 5175. Opened the bundle with `open`, waited 12 s, then stopped the app by PID after checking its command line. After start-up the log had 102 lines, including (target `page`, info level):
  ```
  [2026-12-11][01:21:35][page][INFO] 2026-12-11T01:21:35.748Z [page] === Studio loaded at tauri://localhost/#beat
  [2026-12-11][01:21:35][page][INFO] 2026-12-11T01:21:35.748Z [command] check {"text":"@bpm 96\n@swing 54\n\nkick: ..."}
  [2026-12-11][01:21:35][page][INFO] 2026-12-11T01:21:35.840Z [command] check ok in 92 ms {"beats":4,"bpm":96,...}
  ```
  Startup also wrote the `[desktop] bootstrap`/port lines and `first requestMIDIAccess: inputs=1 outputs=1`, but no open or send before Connect was clicked.
- Extra Worker-lines check (the ticket expected this to wait for a device): in the same release run, selected `EP-133` in the `Hardware connection` combobox (headed click via `agent-desktop`). Worker lines then arrived at target `page`; the log grew from 102 to 238 lines. Samples:
  ```
  [2026-12-11][01:22:14][page][INFO] 2026-12-11T01:22:13.948Z [worker] -> init
  [2026-12-11][01:22:14][page][INFO] 2026-12-11T01:22:13.966Z [worker] <- 5 bytes: 0c 00 00 02 00 (18 ms)
  [2026-12-11][01:22:14][page][INFO] 2026-12-11T01:22:13.967Z [worker] -> get metadata node 2000 page 0
  [2026-12-11][01:22:14][page][INFO] 2026-12-11T01:22:13.970Z [worker] <- 18 bytes: {"active":9000} (3 ms)
  [2026-12-11][01:22:14][page][INFO] 2026-12-11T01:22:14.290Z [worker] job #4 pad-group done in 86 ms {"kind":"pad-group","group":"D",...}
  ```
  The Worker commands were `get` (56) and `init` (4) only; nothing was written to the device. The app was stopped by PID afterwards.
- Reasoned, not tested: `installDebugSink` non-enumerability (only writable/configurable were required and are pinned indirectly by the replacement test); the README wording has no test.

