# 60: Studio Web MIDI contract test against the factory (R6)

**Status:** done

**Kind:** task · **Size:** M · **Wave:** 4 · **Plan refs:** R6, D8, Phase 2

**What to build:**

R6 guard: a desktop vitest that fails when an upstream rebase changes the Web MIDI calls the Studio makes. The factory tests (15, 28) check the factory against the spec. This test checks it against the Studio code that actually runs in the app. One new file, `apps/desktop/src/webmidi/__tests__/studio-contract.test.ts`, run by 15's desktop vitest (`environment: "node"`, no jsdom). CI already runs it: 15 put `pnpm test:desktop` in job `test` of `.github/workflows/desktop.yml`. It has two parts.

**Part 1, behaviour.** Import the real `BrowserTransport` by relative path: `../../../../studio/src/api/browser-transport`. Its runtime graph is plain TS: `@ep133/core/device` (Vite and tsc resolve it from `apps/studio/node_modules`, a pnpm workspace link to `packages/core/src/device.ts`), `./debug-log` and `./transport`. `./ep133/messages` and `./types` (which imports `@ep133/core/model`) are type-only imports. Nothing in it uses the Studio's `@/` alias.

Drive it against `createWebMidi` with 15's shared fakes (invoke, `createChannel`, clock, log) and a port list holding an input and an output, both named `"EP-133"`. The test must be able to apply a new port list (unplug, replug). If 15's helper has no controllable port source, add one there: a `PortSource` whose `sync` applies the current list and keeps `apply`.

Stubs, all with `vi.stubGlobal` and undone with `vi.unstubAllGlobals()` in `afterEach`. Node has no `window`, `document` or `Worker`, and Node 22's own `navigator` has no `requestMIDIAccess`.
- `window`: an `EventTarget` with `isSecureContext: true`. `connect()` reads `window.isSecureContext` and adds a `pagehide` listener.
- `document`: an `EventTarget` (`freeze` listener).
- `navigator`: `{ requestMIDIAccess: vi.fn((options) => factory.requestMIDIAccess(options)), locks }`, where `locks` is the fake from `apps/studio/src/api/__tests__/browser-transport.test.ts` (`request(name, options, job)` runs `job(null)` while held).
- `Worker`: a fake class as in that file, with `postMessage` as a `vi.fn`, `terminate`, and a way to call its `onmessage` with a `WorkerMessage`.

Sequence:
1. `await navigator.requestMIDIAccess({ sysex: false })` and keep the access, as `refreshMidiPorts()` in `apps/studio/src/api/browser-studio-transport.ts` does before any connect.
2. `new BrowserTransport(onDisconnect)` and `await transport.connect()`.
3. Start a job (`transport.readSampleDirectory(vi.fn())`). `BrowserTransport.handleMessage` ignores worker `send` messages when no job is pending, so the next step needs one. Reply `{ type: "send", bytes: new Uint8Array([0xf0, 0x7e, 0x7f, 0xf7]) }`. Then finish the job with `{ type: "done", id: 1, result: { kind: "directory", sounds: [], chunkBytes: 0 } }`.
4. Deliver `[0xf0, 0x01, 0xf7]` through the channel that `midi_open_input` received as `onMessage`.
5. `transport.sendMidi([0x90, 60, 100], 250)`, then `transport.clearMidi()`.
6. Apply a list without the EP-133 ports.
7. Wait for the ports to close, apply the list with them again, and `await transport.connect()`. Then `transport.disconnect()` immediately followed by `await transport.connect()`, as the Studio's own reconnect test does. Finish with `await transport.close()`.

Asserts:
- `navigator.requestMIDIAccess` was called with `{ sysex: true }` by `connect()`, and that access has `sysexEnabled === true`.
- `midi_open_input` was invoked once with `{ id, onMessage }`, where `onMessage` is a channel from `createChannel`, and `midi_open_output` once with `{ id }`. The step 1 access still lists both ports, and its output's `connection` is `"closed"`.
- Step 3's bytes reach `midi_send` as `{ id, bytes: [0xf0, 0x7e, 0x7f, 0xf7], atMs: null }`. The pump is async, so use `vi.waitFor`.
- Step 4's payload reaches the fake Worker's `postMessage` as `{ type: "frame", bytes }` with `bytes` equal to `Uint8Array [0xf0, 0x01, 0xf7]`, plus a transfer list.
- `sendMidi` reaches `midi_send` with `atMs` equal to the fake clock's `timeOrigin + 250`. `clearMidi()` queues `{ id: <output id>, clear: true }`.
- After the unplug, `onDisconnect` was first called with `"The EP-133 disconnected."`, and `midi_close_input` and `midi_close_output` were each invoked once.
- After the replug, `connect()` resolves, `isConnected()` is true, and `midi_open_input` (with a new channel) and `midi_open_output` are invoked again. The immediate reconnect resolves and leaves `isConnected()` true.

Also mirror the generic-port path of `connectMidi()` in `browser-studio-transport.ts` (a port that is not the simulator and does not match `EP133_PORT_PATTERN`). That module cannot be imported cheaply: it imports `@/components/ui/download` (which imports `@/components/ui/toast`, with `@ep133/ui/toast`, `lucide-react` and the i18n store) and loads `./ep133/generated/koii_wasm.js`, which exists only after `build:wasm`. So write the same calls in the test, against a fresh factory with an input and an output named `"IAC Driver Bus 1"`:
- `requestMIDIAccess({ sysex: true })`; filter `inputs` and `outputs` to `state === "connected"`; pick the output by exact `name`, and the input with the same name;
- `await output.open()`, `await input.open()`, then `input.onmidimessage = (ev) => …` reading `new Uint8Array(ev.data)`;
- `output.send([0x90, 60, 100], 250)` (the Studio's `sendMidi` closure) and `output.clear?.()` (`clearScheduler`);
- `input.onmidimessage = null`, `await input.close()`, `await output.close()` (`closeHardwareMidi`).

Assert one open invoke per port (the `onmidimessage` setter does not open a second time), a channel payload reaching the handler as a `Uint8Array`, the send and the clear reaching `midi_send`, nothing reaching the handler after it is set to `null`, and one close invoke per port.

**Part 2, source pin.** Read every `.ts` and `.tsx` file under `apps/studio/src` with `node:fs`, sorted by path. Skip `__tests__` directories, `*.test.ts(x)` files and `src/api/ep133/generated/`, which is gitignored and absent in CI. Collect each trimmed line that matches

```
/requestMIDIAccess|midimessage|statechange|MIDIAccess|MIDIInput|MIDIOutput|MIDIPort|MIDIMessageEvent|sysexEnabled|\.clear\?\.\(\)/
```

as `"<path relative to apps/studio/src>: <trimmed line>"`, for example `"api/browser-transport.ts: input.addEventListener("midimessage", onFrame);"`. No line numbers, so unrelated edits do not break the test. Keep source order within a file and keep duplicates: a reordered or repeated call is a change worth checking. Compare the list with `toEqual` against an inline `EXPECTED_STUDIO_MIDI_LINES` array, built from the code when this ticket is implemented. On a mismatch, fail with a message passed as `expect`'s second argument: the Studio's Web MIDI calls changed; re-check `createWebMidi` in `apps/desktop/src/webmidi/` against the changed call, extend part 1 if the call is new, then update `EXPECTED_STUDIO_MIDI_LINES`. Today only `api/browser-transport.ts` (11 lines) and `api/browser-studio-transport.ts` (11 lines, two of them the same `navigator.requestMIDIAccess` guard) match.

**Typecheck.** `apps/studio/src/api/debug-log.ts` reads `import.meta.env.MODE`. The Studio gets that type from `apps/studio/src/vite-env.d.ts` (`/// <reference types="vite/client" />`), which desktop `tsc` does not see, so `pnpm --filter @ep133/desktop typecheck` fails once the test imports Studio code. 07 keeps `import.meta.env.MODE` inside `isDebugLogEnabled()`, so this stays true after 07. The fix:
- Add `vite` `^8.4.0` (the Studio's version) to `apps/desktop` devDependencies, run `pnpm install` at the repo root, and commit `pnpm-lock.yaml`. 36 adds the same devDependency for its library build; whichever lands second keeps one entry.
- Add `apps/desktop/src/vite-env.d.ts` with `/// <reference types="vite/client" />`, as the Studio does. It covers any `import.meta.env` key the Studio reads later, with no hand-kept declaration. Do not set `compilerOptions.types` to `["vite/client"]`: that stops tsc from including `@types/node` automatically, and 15's GC test and this test's `node:fs` need it.
- If tsc then reports a missing `values` on `MIDIInputMap` or `MIDIOutputMap`, add `"DOM.Iterable"` to the desktop `lib`, as `apps/studio/tsconfig.app.json` has.
- Do not exclude the test or the Studio files from tsc.

If part 1 fails against the factory as 28 left it, the factory is wrong. Add a focused test in the matching factory test file in `apps/desktop/src/webmidi/__tests__/`, see it fail, and fix it in `src/webmidi/`, in its own commit.

Out of scope: any change under `apps/studio` or `apps/desktop/src-tauri`; the factory's spec behaviour (15, 28, 35); the toast string pins (06); proving CI goes red (42); `apps/site/src/lib/web-midi.ts`, which the desktop app does not load.

Commands, from the repo root: `pnpm install`, `pnpm test:desktop`, `pnpm --filter @ep133/desktop typecheck`. One file: `pnpm --filter @ep133/desktop exec vitest run src/webmidi/__tests__/studio-contract.test.ts`.

**Blocked by:**

- [28: Per-access ports and honouring sysex:false](28-webmidi-per-access-ports.md)

**Unblocks:** nothing

**Parallel notes:** 05, 07, 09, 17, 18 and 29 edit `browser-transport.ts` or `browser-studio-transport.ts`. 05 rewrites both `requestMIDIAccess({ sysex: true }).catch(…)` lines, so it changes the pin list. Whichever of those lands after this ticket updates `EXPECTED_STUDIO_MIDI_LINES` and re-checks the factory. That update is the intended workflow, not a blocker. 35, 47, 49, 50 and 53 change the factory; this test must keep passing without loosening. 46 replaces `atMs` with `deadlineUs`, so it updates this test's two `midi_send` timestamp assertions along with 15's. 36 also adds `vite` to `apps/desktop/package.json` and `pnpm-lock.yaml`; rebase.

## Acceptance criteria

- [x] `apps/desktop/src/webmidi/__tests__/studio-contract.test.ts` exists, imports `BrowserTransport` from `apps/studio/src/api/browser-transport.ts` by relative path, and passes against the current Studio code.
- [x] Part 1 asserts every item in "Asserts" above and the generic-port mirror. Globals are stubbed with `vi.stubGlobal` and restored with `vi.unstubAllGlobals()`.
- [x] Part 2 fails with the re-check message when a matching Studio line changes, and `EXPECTED_STUDIO_MIDI_LINES` holds paths and trimmed lines with no line numbers.
- [x] Mutation checks, each done by hand and reverted: changing `{ sysex: true }` to `{ sysex: false }` in `BrowserTransport.connect()` fails part 1. Changing `input.addEventListener("midimessage", onFrame)` to `input.onmidimessage = onFrame` fails part 2 while part 1 still passes.
- [x] `apps/desktop/src/vite-env.d.ts` references `vite/client`, `vite` is a devDependency of `@ep133/desktop`, and `pnpm install --frozen-lockfile` passes. `apps/desktop/tsconfig.json` has no `exclude` for the test and no `types` field.
- [x] From the repo root, `pnpm test:desktop` and `pnpm --filter @ep133/desktop typecheck` pass.
- [x] `git diff --stat main` shows no change under `apps/studio/` or `apps/desktop/src-tauri/`.

## Comments

Implemented against ticket 35's factory; no factory change was needed and part 1 passed
on the first run.

What was verified:

- `pnpm test:desktop` (7 files, 62 tests) and `pnpm --filter @ep133/desktop typecheck` pass.
  `pnpm install --frozen-lockfile` passes after adding `vite ^8.4.0`.
- `apps/desktop/tsconfig.json` lost its `types: ["node"]`. @types/node still enters the
  program because it is a direct devDependency and tsc auto-includes every `@types`
  package when `types` is absent. `DOM.Iterable` was **not** needed: `MIDIInputMap` and
  `MIDIOutputMap` extend `ReadonlyMap`, whose `values()` comes from the ES lib.
- Mutations, each hand-applied and reverted with `git checkout -- <file>`:
  1. `{ sysex: true }` -> `{ sysex: false }` in `BrowserTransport.connect()`: the
     behaviour test failed on `toHaveBeenCalledWith({ sysex: true })` (and the pin test,
     since the line changed).
  2. `input.addEventListener("midimessage", onFrame)` -> `input.onmidimessage = onFrame`:
     only the pin test failed (1 failed, 2 passed).
  3. Dropping the factory's frame forwarding in `ports.ts`
     (`channel.onmessage = () => {}`): both part 1 tests failed (no `{ type: "frame" }`
     post, no `Uint8Array` reaching the generic-port handler).

Deviations from the ticket text:

- The ticket's step 6/7 close wording matched 35's factory, so nothing was loosened. The
  open ports of the aborted session are set to `pending` by the port-list change, and the
  transport's cleanup (`input.close()`/`output.close()` in the lock job's `finally`)
  closes and releases them: one `midi_close_input` and one `midi_close_output`, asserted
  right after the unplug and before the replug. The "wait for the ports to close" step is
  a `vi.waitFor` on those two invokes; close runs after the listeners are removed, so the
  replug's `statechange` cannot reach the old session.
- `EXPECTED_STUDIO_MIDI_LINES` is flat (all 22 lines, sorted by path then source order)
  rather than grouped per file; the ticket only requires paths with no line numbers.
- The generic-port mirror is a second `it` with its own factory, port source and globals.
  Its handler is a local copy of the `connectMidi()` closure with a recording array (the
  module cannot be imported), as the ticket describes.
- `sendMidi([0x90, 60, 100], 250)` and `clearMidi()` asserted as two `midi_send` batches:
  the pump is started synchronously by `send()` and takes the batch before `clear()`
  queues its entry. The assertions pin that split (three `midi_send` calls after step 3),
  not a merged batch.

Interleavings the test relies on:

- Pinned: the pump takes the send batch before `clearMidi()` runs; each queued message
  carries `atMs = timeOrigin + 250` and the clear entry `{ id, clear: true }`;
  `vi.waitFor` eventually sees `midi_send` and the close invokes.
- Pinned: the replug is only applied after the close invokes, so the transport's session
  cleanup, not the factory's `settlePending`, is what ends the dead session.
- Pinned: `disconnect()` immediately followed by `connect()` waits for the closing
  session and resolves to a live one.
- Reasoned only: the exact microtask turn counts inside the pump and the abort cleanup
  (the test uses `vi.waitFor` instead); the case where the port returns while the
  transport's cleanup is still in flight (the ticket's "wait for the ports to close"
  avoids it); the number of opens/closes performed by the final immediate reconnect,
  which is not asserted, only `isConnected()`; the frame listener being removed before
  `close()` in the lock job (no frame is delivered in that window).
