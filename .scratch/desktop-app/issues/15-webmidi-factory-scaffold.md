# 15: Desktop TS/Vitest scaffold and the createWebMidi factory with POC parity

**Status:** done

**Kind:** task · **Size:** M · **Wave:** 2 · **Plan refs:** Phase 2, Phase 3, D4, D8, R6

**What to build:**

Phase 2 polyfill, D4 and D8, test-first. The POC shim (`apps/desktop/src-tauri/polyfill.js`) is one IIFE that reads `window.__TAURI__`, patches `navigator`, and starts a 5 s stats timer as it loads, so it cannot be unit-tested. This ticket rewrites its behaviour as a TypeScript factory with injected dependencies and a vitest suite, and adds the package scaffold and CI step that run it. The factory is not wired into the app: `polyfill.js`, `main.rs` and `tauri.conf.json` stay as they are. 36 builds the factory into the embedded IIFE, writes the bootstrap and deletes `polyfill.js`.

Scaffold, in `apps/desktop` (the `@ep133/desktop` package that 01 creates; not under `src-tauri`, which is a standalone Cargo workspace):
- `package.json`: add `"type": "module"`; devDependencies `typescript` `^7.0.2`, `vitest` `^5.1.2` and `@types/node` `^26.6.11` (the Studio's versions; the GC test below imports `node:v8` and `node:vm`), and `@tauri-apps/api` `~2.13.0`, the same line as 01's `@tauri-apps/cli` and the `tauri` crate (2.13.0 in `src-tauri/Cargo.lock`). Scripts `"test": "vitest run"` and `"typecheck": "tsc --noEmit"`, as in `apps/mcp-relay`. Keep 01's `tauri` script. Vite is not added here; 36 adds it with its library config.
- `tsconfig.json`: one file, like `apps/mcp-relay/tsconfig.json`, with `lib` `["ES2023", "DOM"]`, `strict`, `noEmit`, `moduleResolution` `bundler`, `isolatedModules`, `skipLibCheck`, and `include` `["src", "vitest.config.ts"]`.
- `vitest.config.ts`: `environment: "node"` (no jsdom), `include: ["src/**/*.test.ts"]`. No `globals`; tests import from `vitest`, as `apps/studio/src/api/__tests__/browser-transport.test.ts` (the D8 template) does.
- Root `package.json`: `"test:desktop": "pnpm --filter @ep133/desktop test"`, and `&& pnpm --filter @ep133/desktop typecheck` appended to `typecheck`.
- Run `pnpm install` at the repo root and commit `pnpm-lock.yaml`.
- `.github/workflows/desktop.yml` (02's): in job `test`, right after the `pnpm test:studio` step, add `pnpm --filter @ep133/desktop typecheck` and `pnpm test:desktop`. Nothing else in the workflow changes. These are the R6 tests: from here on a broken factory test fails CI.

Modules, in `apps/desktop/src/webmidi/`. 28, 35, 47, 49 and 50 extend these files, so keep the split:
- `create-web-midi.ts`: `createWebMidi(deps)` returns `{ requestMIDIAccess }`, plus the dependency types.
- `ports.ts`: the input and output port classes, the port registry, and `applyPortList`.
- `send-queue.ts`: the batching queue and its pump.
- `poll-port-source.ts`: `createPollPortSource({ invoke, timers })`.
- Tests in `src/webmidi/__tests__/`, with the fakes (invoke that can hold a call unresolved, channel, clock, timers, log) in one shared helper file.

Dependencies. D4 lists `{ invoke, createChannel, clock, timers, log }`. Here the poll moves into an injected port source, so `timers` goes to the poll source and the factory takes `ports` instead:

```ts
type Invoke = (command: string, args?: Record<string, unknown>) => Promise<unknown>;
interface PortInfo { id: string; name: string }
interface PortList { inputs: PortInfo[]; outputs: PortInfo[] }
interface PortSource {
  // Called by every requestMIDIAccess. Resolves once `apply` has seen a current list.
  sync(apply: (list: PortList) => void): Promise<void>;
}
interface WebMidiDeps {
  invoke: Invoke;
  createChannel(): { onmessage: (bytes: number[]) => void };
  clock: { now(): number; timeOrigin: number };
  log(message: string): void;
  ports: PortSource;
}
// createPollPortSource({ invoke: Invoke; timers: { setInterval(handler: () => void, ms: number): unknown } }): PortSource
```

36 passes the page's `performance` as `clock`. `invoke` and `() => new Channel()` from `@tauri-apps/api/core` must satisfy these types, so 36 passes them with no adapter. Check that with type-only imports in a file `tsc` covers. Do not import `@tauri-apps/api` at runtime here: its `Channel` constructor needs `window.__TAURI_INTERNALS__`. The factory's own objects do not need to match lib.dom's `MIDIAccess` types; 36 casts when it installs `requestMIDIAccess` on `navigator`.

Rust contract. `apps/desktop/src-tauri/src/main.rs` defines the commands; Tauri maps camelCase argument keys to its snake_case parameters. Tests pin these exact names and shapes:
- `midi_ports` (no args) returns `{ inputs: [{ id, name }], outputs: [{ id, name }] }`;
- `midi_open_input` `{ id, onMessage: <channel> }`, `midi_close_input` `{ id }`, `midi_open_output` `{ id }`, `midi_close_output` `{ id }`;
- `midi_send` `{ messages, sentMs }`, where each message is `{ id, bytes: number[], atMs: number | null }` or `{ id, clear: true }`. `atMs` is `clock.timeOrigin + timestamp` when the timestamp is truthy, otherwise `null`. `sentMs` is `clock.timeOrigin + clock.now()` when the batch goes out. This is the POC's epoch mapping; 46 replaces it.
- `midi_stats` is never invoked. Rust logs its own stats (33). The POC's `bridge 5s:` line, with its page-side batch counters and invoke round trip, goes away with it.

Behaviour. POC parity, with three deliberate changes (marked *new*); do not fall back to the POC behaviour for those:
- Nothing runs at import or at `createWebMidi`/`createPollPortSource`: no timer, no invoke, no read or write of `window`, `navigator`, `performance`, `console`, `fetch` or the global timer functions. Standard constructors (`EventTarget`, `Event`, `DOMException`, `Uint8Array`, `Map`, `WeakRef`) are fine. All state lives inside each factory instance.
- `requestMIDIAccess(options = {})` awaits `ports.sync(applyPortList)` and then returns an access: an `EventTarget` with `sysexEnabled = Boolean(options.sysex)` and `inputs`/`outputs` maps that hold only connected ports, keyed by id. `sysex: false` is not enforced (28). If `sync` rejects, `requestMIDIAccess` rejects with the same error (35 maps it to `InvalidStateError`).
- The poll source: each `sync` invokes `midi_ports` and passes the result to `apply`. The first `sync` also starts one 1000 ms interval that does the same and ignores failures. Later `sync` calls do not start another.
- `applyPortList` is the only way port lists enter the factory; 47's push source calls the same function. Ports are keyed by type and id. A new id creates a port. A known id missing from the list goes to `state = "disconnected"`; one that is listed again goes back to `"connected"` (same object). Port objects are shared by every access (28 makes them per access). Then every live access's maps are refreshed, and only then are events fired.
- *New:* each changed port gets a `statechange` event (an `Event` with `port` set) on the port itself, then on every live access, in that order. The POC fires on the accesses only. PLAN Phase 2 asks for both.
- *New:* port transitions are logged through `log`, one line each, because 36 deletes the POC's logging and 03's HC-15, 40, 49 and 57 read port ids from these lines (R4):
  - `port input appeared id=<id> name="<name>"` for a new port or one that comes back;
  - `port output disappeared id=<id> name="<name>"`;
  - `port input renamed id=<id> name="<old>" -> "<new>"` when a known id comes with a new name. The port's `name` is updated, and no `statechange` fires for a rename.
  A list that changes nothing logs nothing, so the one-second poll writes no lines while idle.
- *New:* accesses are not kept alive by the factory. The POC adds every access to a module-level `Set` that is never pruned. Hold them as `WeakRef`s and drop dead refs when a list is applied.
- Ports have `type`, `id`, `name`, `manufacturer` and `version` (both `""`), `state` and `connection` (`"closed"` until opened). `open()` invokes the open command once, even when called again before it settles, then sets `connection = "open"` and resolves with the port. `close()` on an open port sets `connection = "closed"` and invokes the close command. On a closed port it resolves with no invoke.
- Inputs: open creates the channel with `createChannel()` at open time and passes it as `onMessage`. Each channel payload (a number array from Rust's `Vec<u8>`) reaches `midimessage` listeners as an `Event` whose `data` is a `Uint8Array`. Setting `onmidimessage` to a function replaces the previous handler and opens the port, ignoring an open failure; setting it to `null` removes the handler. The Studio uses both `addEventListener("midimessage", …)` (`browser-transport.ts`) and `onmidimessage` (`browser-studio-transport.ts`).
- Outputs: `send(data, timestamp)` throws `new DOMException(…, "InvalidStateError")` when the port is not connected; otherwise it queues `{ id, bytes: Array.from(data), timestamp }`. `clear()` removes this output's queued messages that have a truthy timestamp and are not yet handed to `invoke` (its untimed messages and other outputs' messages stay), then queues `{ id, clear: true }` so Rust drops what it has scheduled. Implicit open on send, the pending state and the other error names are 35's.
- One queue for all outputs. The pump sends the whole queue as one `midi_send` batch and awaits it before taking the next, so at most one `midi_send` is in flight and Rust receives messages in `send()`/`clear()` order. 31's async `midi_send` option relies on this. A rejected `midi_send` is logged through `log` (`midi_send failed: <error>`) and the pump carries on with the next batch. Per-port failure handling is 50's.

Out of scope: the bootstrap, the IIFE build, Vite, `build:polyfill` and any change under `apps/desktop/src-tauri` (36); per-access ports and `sysex` enforcement (28); DOMException mapping, implicit open on send and the pending state (35); the monotonic clock (46); the push port source (47); reopen after replug (49); send-failure reporting (50).

**Blocked by:**

- [01: Desktop package in the workspace and a one-command release .app build](01-desktop-package-release-config.md)
- [02: CI baseline: desktop workflow with Studio and Rust tests](02-ci-baseline-workflow.md)

**Unblocks:** 28, 31, 36, 42, 47

**Parallel notes:** Pure TS in `apps/desktop`, so it runs in parallel with all Rust and Studio work. Shared files: `apps/desktop/package.json` (01, 12, 36, 45), `pnpm-lock.yaml` (01, 36, 45), the root `package.json`, and the desktop workflow (02, 14, 36). 14 is in the same wave and edits the workflow too; whoever merges second rebases. 28, 35, 47, 49 and 50 later edit the `src/webmidi/` modules; serialize them. Because the rename is handled here, 47 and 49 find a port's name already updated on an unchanged id. 32 logs transitions in the POC; it can use the same line format so the log reads the same before and after 36.

## Acceptance criteria

- [x] Tests are written first and seen failing, in `apps/desktop/src/webmidi/__tests__/`. Each behaviour item below is at least one named vitest test.
- [x] No side effects: with `vi.useFakeTimers()`, a dynamic import of the modules plus `createWebMidi(…)` and `createPollPortSource(…)` leaves `vi.getTimerCount()` at 0, makes no invoke, and leaves `"requestMIDIAccess" in navigator` false (Node 22 has a global `navigator`). `grep -nE '(^|[^.[:alnum:]_])(window|navigator|performance|console|fetch|__TAURI__)([^[:alnum:]_]|$)' apps/desktop/src/webmidi/*.ts` prints nothing.
- [x] Poll: the first `requestMIDIAccess` invokes `midi_ports` and starts one 1000 ms interval; a second call invokes `midi_ports` again but starts no second interval; advancing 1000 ms invokes `midi_ports` once more.
- [x] Contract: the fake invoke records the exact command names and argument objects listed above, including `onMessage` for the channel, `atMs` from `clock.timeOrigin + timestamp` (and `null` for timestamp `0` or none), and `sentMs` from the fake clock. `midi_stats` is never invoked.
- [x] Send order across batches: sends on two outputs reach `midi_send` in `send()` order, across more than one batch.
- [x] `keeps one midi_send in flight` (31 cites this name): with the first `midi_send` held unresolved, further `send()` and `clear()` calls cause no second invoke; once it resolves, they go out as one batch in call order. A rejected `midi_send` is logged and the next batch is still sent.
- [x] `clear()`: with a `midi_send` held unresolved, clearing output A removes A's queued timed messages, keeps A's untimed ones and output B's timed ones, and appends `{ id: A, clear: true }`.
- [x] `send()` on a port the list marked disconnected throws a `DOMException` named `InvalidStateError` and queues nothing.
- [x] Port diff: unplug, replug and a list with a new port each fire `statechange` with `event.port` set, on the port first and then on each access, and the access maps already show the new state when the events fire. A rename updates `name` and fires no `statechange`.
- [x] Transition log: unplug, replug and rename produce exactly the lines in the format above; applying an unchanged list logs nothing.
- [x] Input: setting `onmidimessage` invokes `midi_open_input` once, with a channel from `createChannel`; a channel payload `[0xf0, 1, 0xf7]` reaches the handler and an `addEventListener` listener as a `Uint8Array`; setting `null` stops delivery to that handler; a failed open does not throw. Two `open()` calls before the first settles make one invoke.
- [x] Accesses are not retained: a test drops its only reference to an access, yields a macrotask, forces a collection (`v8.setFlagsFromString("--expose-gc")`, then `vm.runInNewContext("gc")()`), and its own `WeakRef` to the access derefs to `undefined`. Applying a changed list afterwards does not throw.
- [x] A type-only check, covered by `pnpm --filter @ep133/desktop typecheck`, shows that `invoke` and `new Channel()` from `@tauri-apps/api/core` satisfy `WebMidiDeps`.
- [x] From the repo root: `pnpm install --frozen-lockfile`, `pnpm test:desktop` and `pnpm --filter @ep133/desktop typecheck` pass. `pnpm-lock.yaml` has `@tauri-apps/api` 2.13.x under the `apps/desktop` importer. Root `package.json` has `test:desktop`, and its `typecheck` script includes `@ep133/desktop`.
- [ ] `.github/workflows/desktop.yml` runs the desktop typecheck and `pnpm test:desktop` in job `test`, right after `pnpm test:studio`, and still parses (`actionlint`, or `ruby -ryaml -e 'YAML.load_file(ARGV[0])' .github/workflows/desktop.yml`). The green run on the fork is the author's (02's CI question); 42 proves a broken factory test turns it red.
- [x] `git diff --stat main` shows no change under `apps/desktop/src-tauri/` or `apps/studio/`.

## Comments

Verified locally: the scaffold, the four modules and their 21 tests, the desktop and root typechecks, both greps, `actionlint`, the frozen install and a `git diff --stat main` with no `src-tauri` or `apps/studio` changes.

The green run on the remote waits for the repo owner (agents do not push).

