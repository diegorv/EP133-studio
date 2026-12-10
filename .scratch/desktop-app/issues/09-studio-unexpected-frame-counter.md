# 09: 5d: count unexpected frames in the Worker and report them to the transport

**Status:** ready-for-agent

**Kind:** task · **Size:** M · **Wave:** 1 · **Plan refs:** Phase 5, D5, D1, R9

**What to build:**

The first 5d slice: counting and plumbing, with no UI yet. Generic Studio change, test-first (D1, D5, R9).

How it works today:
- `BrowserTransport` (`apps/studio/src/api/browser-transport.ts`) posts every SysEx message from the EP-133 input (first byte `0xf0`) to the Worker as a `frame` page message. Other MIDI never reaches the Worker.
- In `apps/studio/src/api/ep133/worker.ts`, the `frame` branch of `scope.onmessage` passes the bytes to the module-level `receive` callback, if one is set. Otherwise it calls `trace("ignored frame from the EP-133 (<n> bytes)")`. `trace()` posts a `log` message only when debug logging is on.
- `receive` is set only while `exchange()` waits for a reply, or while `silence()` waits with an `onFrame` callback. Both clear it in their `finish`. Between two exchanges of a running job (for example the `silence(6, signal)` page pacing in the read loop) it is unset.
- `exchange()` never resends. After `file_timeout_ms()` the WASM `FileProtocol` waits about 2.5 s more and ignores a matching reply in that time. The second expiry throws, and `exchange()` finishes with that error. A reply that arrives after that has no receiver. The `sample-names` job catches per-slot errors and keeps going, so this can happen mid-job.
- A frame that arrives during an open exchange but doesn't match it is dropped by the WASM receive path, which returns `None`. It is never traced. It stays out of scope (see 30).
- A Worker is created in `connect()` and terminated in `disconnect()`, so module-level Worker state already lasts exactly one session.
- Nothing on the page posts the `cancel` page message today. The `cancel` branch in the Worker, and the abort paths it triggers, are unreachable but stay supported.

Build:
1. New pure module `apps/studio/src/api/ep133/unexpected-frames.ts`. It must not import `./generated/koii_wasm.js` or `worker.ts`: the generated bindings are absent until `pnpm --filter @ep133/studio build:wasm` runs, and `worker.ts` runs `init()` on import, so Vitest cannot load either. Type-only imports from `./messages` are fine.
   - Exported placeholder constants, with a comment saying ticket 30 replaces them with H2's numbers: `UNEXPECTED_FRAME_THRESHOLD = 5`, `UNEXPECTED_FRAME_WINDOW_MS = 2000`, `UNEXPECTED_FRAME_GRACE_MS = 3000`.
   - A counter built from `{ threshold, windowMs, graceMs, now }`. `now` is an injected clock: tests pass a fake, and the Worker passes `() => performance.now()`.
     - `startGrace()`: no frame counts until `graceMs` after the latest call.
     - `frame()`: inside the grace window, the frame is not counted. Otherwise it is counted, and the count is the number of counted frames in the last `windowMs` (a sliding window). It returns whether the frame counted, the current count, and whether to report.
     - Report rule: report when a frame brings the count up to `threshold`. While the count stays at or above it, don't report again. Once old frames drop out of the window and the count falls below `threshold`, the next crossing reports again.
     - No reset API: one counter lives in the Worker's module scope, so a new session gets a new counter.
   - A frame-dispatch function, for example `handleFrame(bytes, { receive, counter, trace, notify })`. This is the seam for testing the frame branch without a real Worker:
     - with a receiver, it delivers the bytes and does nothing else;
     - with no receiver, it calls `trace` with the existing `ignored frame from the EP-133 (<n> bytes)` text, unchanged. Then it calls `counter.frame()` and traces either `unexpected frames: <count> in <windowMs> ms` or `frame inside the grace window, not counted`;
     - when the counter says to report, it calls `notify` with the new Worker message.
     The dispatch function never checks whether logging is on. The Worker's `trace()` is the only gate, so counting and reporting can never depend on the debug log.
2. `apps/studio/src/api/ep133/messages.ts`: add `{ type: "unexpected-frames"; count: number; windowMs: number }` to `WorkerMessage`.
3. `worker.ts`:
   - make one module-level counter from the placeholder constants;
   - the `frame` branch of `scope.onmessage` calls the dispatch function, passing the current `receive`, the counter, `trace` and `notify`;
   - call `counter.startGrace()` when `exchange()`'s `finish` runs with an error (second timeout expiry, device error, protocol error or abort), when `silence()`'s `finish` runs with an error, and in the `cancel` branch;
   - a successful `finish(reply)` does not start a grace window, because the device sends one reply per request.
4. `browser-transport.ts`:
   - add `onUnexpectedFrames?: (report: { count: number; windowMs: number }) => void` to `BrowserTransportOptions`;
   - in `handleMessage`, handle `unexpected-frames` after the `log` branch and before the `!pending` early return. Forward it only when `this.session === session`, so a message from a terminated Worker is dropped.

Out of scope:
- Supplying the option from `apps/studio/src/api/browser-studio-transport.ts` (its `makeHardware` call passes only `onMidiMessage`), the toast, i18n, the real thresholds and any connect-screen note. Ticket 30 does all of these.
- Any change to the WASM crates.
- How `trace()` decides that logging is on. That is 07 and 17.

Tests, written first and failing:
- New `apps/studio/src/api/__tests__/unexpected-frames.test.ts`, with a fake clock:
  - no report below the threshold, and one report when a frame brings the count up to it;
  - no second report while the count stays at or above the threshold;
  - frames older than `windowMs` drop out of the count, and the next crossing reports again;
  - frames inside the grace window are not counted and don't report, and counting resumes after `graceMs`.
- In the same file, for the dispatch function, with spies:
  - with a receiver, the bytes reach it, and there is no count, trace or notify;
  - with a no-op `trace`, standing in for logging off, enough frames still produce one `unexpected-frames` notify carrying the count and `windowMs`;
  - with a recording `trace`, standing in for logging on, the ignored-frame line is followed by the `unexpected frames: <count> in <windowMs> ms` line, or by the grace line inside a grace window.
- In `apps/studio/src/api/__tests__/browser-transport.test.ts`, with the existing `browser()` fake Worker:
  - connect with `new BrowserTransport(vi.fn(), { onUnexpectedFrames })`, start no job, `reply({ type: "unexpected-frames", count: 5, windowMs: 2000 })`, and expect the option to be called with `{ count: 5, windowMs: 2000 }`;
  - after `disconnect()`, the same reply does not call it.
- The wiring in `worker.ts` itself has no test, because the file can't be imported under Vitest. Keep it to the calls listed above.

Commands, from the repo root after `pnpm install`:
- One file: `pnpm --filter @ep133/studio exec vitest run src/api/__tests__/unexpected-frames.test.ts`
- Studio suite: `pnpm test:studio`
- Typecheck and lint: `pnpm --filter @ep133/studio typecheck` and `pnpm lint:studio`. Typecheck needs the generated WASM bindings, so run `pnpm --filter @ep133/studio build:wasm` first if `apps/studio/src/api/ep133/generated` is missing.

**Blocked by:** None (can start immediately)

**Unblocks:** 17, 19, 30

**Parallel notes:** 07 (wave 1) also edits `worker.ts`: it changes the gate inside `trace()` and the debug reads in `exchange()`. 17 (wave 2) adds a page-to-Worker message next to `frame`/`cancel` in `messages.ts` and a branch in `scope.onmessage`. These are separate hunks in the same files, so whichever lands second rebases. Keep all gating inside `trace()` so neither ticket has to touch the dispatch function. The browser transport and its tests are also edited by 05, 17 and 27.

## Acceptance criteria

- [x] `unexpected-frames.test.ts` covers the threshold, the report-once-per-crossing rule, the sliding window and the grace window with a fake clock, and fails before the module exists
- [x] Dispatch tests show a frame with a receiver is only delivered, and a frame without one is counted and reported with a no-op `trace` (logging off) and also traced with the counter line when `trace` records (logging on)
- [x] A `browser-transport.test.ts` case shows `unexpected-frames` reaching `onUnexpectedFrames` with no job pending, and another shows it dropped after `disconnect()`
- [x] `worker.ts` routes the `frame` branch through the dispatch function, starts a grace window on the error/abort finishes of `exchange()` and `silence()` and on `cancel`, and still emits the unchanged `ignored frame from the EP-133` trace
- [x] `grep -rn "unexpected-frames\|onUnexpectedFrames" apps/studio/src` shows no use in `browser-studio-transport.ts` or any store (that wiring is 30)
- [x] One commit, and `git show --stat HEAD` lists only files under `apps/studio/`. `git show HEAD | grep -i tauri` prints nothing
- [x] `pnpm test:studio`, `pnpm --filter @ep133/studio typecheck` and `pnpm lint:studio` pass

## Open questions

- 5d definition (09/30): is "no receiver and outside a grace window" the right meaning of "unexpected"? The counter counts every SysEx frame from the EP-133 port that has no receiver, including any the device sends on its own, such as its internal-error frames. The warning will also show in Chrome when the official Sample Tool or another tab talks to the device; is that acceptable? If H2 shows interference during open exchanges, do you want the WASM receive path changed (koii-wasm rebuild) to count dropped frames? None of this blocks 09, because the definition and constants are placeholders until 30.

## Comments

Verified the counter and dispatch tests (fake clock, including a frame exactly at the window edge and at the end of the grace window), the transport forwarding and drop-after-disconnect cases, and the unchanged trace text. The `worker.ts` wiring was checked by reading the diff, since that file has no test: the `frame` branch goes through `handleFrame`, `startGrace()` runs in both `finish` error paths and in `cancel`, and a successful `finish(reply)` does not start it.
