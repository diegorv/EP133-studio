# 49: Reopen a port that comes back after a replug

**Status:** done

**Kind:** task · **Size:** M · **Wave:** 5 · **Plan refs:** Phase 2, R4, H1

**What to build:**

Test-first. Phase 2 polyfill ("Reopen a port that comes back"), in the `createWebMidi` factory in `apps/desktop/src/webmidi/` (`ports.ts`, `send-queue.ts`, `create-web-midi.ts`; built by 15, made per-access by 28, given the pending state by 35). Build it unless the author has answered the open question below with "drop". In that case set `Status: wontfix` and add a `## Comments` line that quotes the answer.

Who uses it. The EP-133 file session (`BrowserTransport.connect()` in `apps/studio/src/api/browser-transport.ts`) closes both ports on the first `statechange` that shows a port as not `"connected"`. It reconnects through a new `requestMIDIAccess`, matching by name, so it never has a pending port when the device comes back. The plain MIDI path for other devices (`connectMidi` in `apps/studio/src/api/browser-studio-transport.ts`) works differently. It keeps `midiOutput` and `midiInput` open through an unplug, listens for no `statechange`, and swallows `send()` errors. After 39, Rust has closed the vanished connection. So that path's output stays dead after a replug until the user reconnects, unless this ticket reopens it.

This ticket matches by id only. If 41 records that ids change across a replug, a port that comes back under a new id is a new port here. The name fallback is a separate gated ticket. 15 already handles a new name on an unchanged id (a `renamed` log line and no `statechange`).

The spec (https://webaudio.github.io/web-midi-api/, `MIDIPortConnectionState` and `MIDIConnectionEvent`) says that when a device comes back, the UA reopens each pending port *before* it fires `statechange`, so the event shows the final `connection`: `"open"`, or `"closed"` if the reopen failed. 35's "Pending return" step (pending objects go to `"closed"` and the close command is invoked) is replaced by these rules:

- Return. When `applyPortList` lists a known id that was `"disconnected"`, `state` becomes `"connected"` and every live access's maps are refreshed in the same pass, as in 15. An object for that id whose `connection` is `"closed"` gets its `statechange` in that pass (port, then access), as it does today.
- Reopen. Objects whose `connection` is `"pending"` are reopened. That covers both cases in 35: opened before the unplug, and `open()` called while disconnected. The factory invokes the open command once per type and id, through 28's native-connection record, however many pending objects there are across accesses: `midi_open_output` `{ id }`, or `midi_open_input` `{ id, onMessage }` with a new channel from `createChannel()`. 28's fan-out then delivers from the new channel. Nothing is closed first. In `apps/desktop/src-tauri/src/main.rs`, `midi_open_input` and `midi_open_output` `insert` into a map keyed by id, which replaces any old entry, and after 39 Rust holds none (39's contract: "using the port again needs a new `midi_open_input` or `midi_open_output`").
- Held event. Each pending object's `statechange` (on the object, then on its access) waits until that open settles:
  - on success, each object still pending becomes `"open"` and holds a reference in 28's count, and `log` writes `port output reopened id=<id>` (or `input`);
  - on failure, each object still pending becomes `"closed"` and holds no reference, the close command is invoked once for the id (as 35's return step does, to clear any stale Rust entry), and `log` writes `port output reopen failed id=<id>: <message>`.
  The connection is set before the event fires, so each object fires one event that already shows `state` `"connected"` and its final `connection`.
- While the reopen is in flight:
  - `open()` on one of those objects waits for it, as 28 does for an opening native connection. It resolves with the object, or rejects with 35's `NotAllowedError`.
  - `send()` on such an output queues the message, because `state` is `"connected"`. 35's pump already waits for an in-flight native output open whose id has queued messages, and it drops them with its `output open failed` line if the open fails.
  - `close()` on such an object sets `"closed"` at once, and the object stays closed when the open settles. Its held event still fires. If the open resolves and no object holds the id, the close command is invoked once.
- Gone again. If a list marks the id disconnected before the reopen settles, 35's disconnect rule and 15's events run as usual. When the open then settles, the still-pending objects stay `"pending"` and their held events are dropped. A successful open stays counted, and 39 closes it on the Rust side. The next return reopens again.
- `connection` changes made by the page (`open()`, `close()`, implicit open on `send()`) still fire no `statechange` (15, 35).

Out of scope:
- Matching a returning port by name when its id changes (the split ticket gated on 41).
- Renames on an unchanged id (15).
- Rust changes, and the cleanup of vanished connections and their queued scheduled sends (39).
- A replug faster than one listing, which never shows the id as gone (39 and 57 record it).
- Send-failure reporting (50).
- Any change under `apps/desktop/src-tauri/` or `apps/studio/`.

**Blocked by:**

- [35: Web MIDI conformance: DOMExceptions, implicit open on send, pending state](35-webmidi-errors-implicit-open-pending.md)

**Unblocks:** 62

**Parallel notes:** 28, 35, 47 and 50 edit the same `src/webmidi/` modules; serialize them. The poll (15) and the push (47) both go through `applyPortList`, so this needs no push-specific code, and 47 can land before or after it. 50 also marks ports disconnected outside the port list. Whichever of 49 and 50 lands second makes sure a port that 50's rule lets the list flip back to `"connected"` goes through the return path here. 39 is not required: without it, the reopen still works because Rust's open replaces the old entry.

## Acceptance criteria

- [x] Tests are written first and seen failing, in `apps/desktop/src/webmidi/__tests__/` with 15's shared fakes (an invoke that can hold or reject a call, the fake port source, `createChannel`, `log`). Each item below is at least one named vitest test. The first one written is the output round trip.
- [x] Output round trip: open an output, then apply a list without it. The `statechange` shows `"disconnected"` and `"pending"`. Apply the list with it again while `midi_open_output` is held. The access maps already list the port as `"connected"`, and no `statechange` has fired for it yet. Resolve the open. `statechange` fires on the port and then on the access, and both already see `"connected"` and `"open"`. The test also checks: exactly one `midi_open_output` `{ id }` since the return, no close command, the log line `port output reopened id=<id>`, and a later `send()` reaching `midi_send`.
- [x] Input round trip: the same for an input. The reopen calls `createChannel()` again. A payload on the new channel reaches both an `addEventListener("midimessage", …)` listener and the `onmidimessage` handler that were set before the unplug.
- [x] Shared reopen: pending outputs for one id on accesses A and B, and a closed one on access C. The return invokes `midi_open_output` once. C's event fires in the same pass with `"closed"`. A's and B's events fire after the open resolves, each with its own object and `"open"`. Afterwards, closing A invokes nothing and closing B invokes `midi_close_output` once.
- [x] Reopen fails: with the held open rejected (`"MIDI output not found"`), each pending object is `"closed"` when its `statechange` fires. `midi_close_output` is invoked once, the log has `port output reopen failed id=<id>: MIDI output not found`, and the next `send()` invokes `midi_open_output` again (35's implicit open).
- [x] Opened while disconnected: `open()` on a closed, disconnected output (35: `"pending"`, no native reference), then the return, invokes `midi_open_output` once and ends `"open"`.
- [x] During the reopen: `open()` resolves only after the held open resolves. A `send()` queued during it reaches `midi_send` after the open resolves, in `send()` order with other outputs' messages. In a separate test, `close()` on the only pending object leaves it `"closed"`, and once the open resolves, `midi_close_output` is invoked once.
- [x] Gone again: with the reopen held, apply a list without the port, then resolve the open. The object stays `"pending"` with `state` `"disconnected"`, and no event fires for the settled open. A later return invokes the open command again.
- [x] Studio reconnect: access A from `requestMIDIAccess({ sysex: true })`, then open its EP-133 input and output. Unplug. On A's `statechange`, close both, as `BrowserTransport.connect()` does; each close invokes its close command once. On the return, the factory invokes no open command, and A's events fire in that pass with `"closed"`. A new `requestMIDIAccess({ sysex: true })` lists both ports as `"connected"` and `"closed"`, and opening them invokes `midi_open_input` and `midi_open_output` once each.
- [x] Two of 35's tests are rewritten to these rules. "Pending return" follows the Reopen and Held event rules. The return half of "Open while disconnected" expects one `midi_open_output` and `"open"`, as in "Opened while disconnected" above; its first half (resolves with the object, invokes nothing, `"pending"`) is kept. 15's and 28's tests and 35's other tests pass unchanged. No assertion is dropped or loosened otherwise.
- [x] From the repo root, `pnpm test:desktop` and `pnpm --filter @ep133/desktop typecheck` pass, and 15's side-effect `grep` still prints nothing.
- [x] `git diff --stat main` shows no change under `apps/desktop/src-tauri/` or `apps/studio/`.

## Comments

Open question answered with the Default: automatic reopen stays. The plain MIDI path (`connectMidi`) needs it after 39; the EP-133 file session is unaffected because it closes its ports on the unplug and reconnects through a new `requestMIDIAccess`.

Behaviour as built. `applyPortList` starts one reopen per type and id when the id returns: through `createNativeConnections.reopen`, so several pending objects across accesses share one `midi_open_output`/`midi_open_input`, and a later return joins a reopen that is still in flight. Each pending object gets a `PendingReturn`; its `statechange` waits for the open and then fires port-then-access. A descriptor `generation` is bumped on every state change, so a return that is overtaken by another disconnect drops its events and leaves its objects `"pending"`. The reopen sets the record `open = false` for its duration and always invokes, so a pre-unplug connection (or one leaked by a dropped access) is never reused; a release that empties the holders while the open is in flight defers its close to `closeIfUnheld`, so Rust never sees close-before-open. The old input channel is silenced before the new one is created.

Deviations from the acceptance wording. Besides the two tests named in the criteria, four later review tests in `conformance.test.ts` (commits `d61c5da` and `405da9a`) also pinned the old pending-to-closed return. They were rewritten to assert the new behaviour exactly, with no assertion dropped or loosened: d61c5da's output/input "settles ... when the port returns" now assert the reopen, no close and delivery on the new channel; 405da9a's shared-output tests now assert one shared reopen, the second open joining it, and close accounting across both accesses. `studio-contract.test.ts` needed no change: the Studio closes both ports on the unplug, so the factory correctly invokes no reopen on the return, which is what that test already observed.

Verified locally: 73 Vitest tests (62 existing, 11 new in `reopen-returning-port.test.ts`, with six existing conformance tests rewritten) pass three runs in a row; the desktop typecheck passes; 15's side-effect grep prints nothing; and after rebasing onto current `main` (which had advanced with 39) `git diff --stat main` touches only `apps/desktop/src/webmidi/` and this ticket. Fail-first: 8 of the 9 original new tests failed before the change (the Studio reconnect test passed at once and was proven with a mutation that makes closed objects join the reopen). Mutations restored byte-identically and each caught: no reopen on return, reusing a record that still looks open, no generation guard, never closing an unheld reopened id, close during a reopen not deferred, the old input channel still fanning out, `open()` not waiting, every return opening for itself, skipping the reopen when no live object remains, and a closed object joining the reopen.

Interleavings considered. Pinned by tests: the port vanishing again while the reopen is held (gone-again test and the leave-return-before-settle test); `close()` on a pending object during the reopen on success; two accesses sharing one id during the reopen (shared-reopen test plus the conformance open-while-in-flight test); `send()` queued during the reopen (order across outputs); the reopen rejecting; an access dropped while it holds a reference (GC test: the held id still reopens, and the next access reuses the reopened connection); and two lists applied before the held open resolves. Reasoned, not tested: `close()` during the reopen combined with the reopen rejecting (the deferred close is invoked once through `closeDeferred`, but no test drives that pair); an access dropped and the reopen failing (the stale holder count is left as it was, 39 owns the vanished Rust connection); `open()` while disconnected followed by a failed reopen (no native reference, so no close command to invoke); and a fresh object for the id opening during a reopen (covered by the conformance test through acquire waiting on the record).


## Open questions

- Keep automatic reopen as the plan says, or drop it as YAGNI? The EP-133 file session does not need it, because it closes its ports on a disconnect and reconnects through Auto-connect. The plain MIDI path (`connectMidi`, used for devices other than the EP-133) does need it. It holds its ports through an unplug with no `statechange` listener, so after 39 its output stays dead after a replug until the user reconnects from the connection menu. Keeping it costs the async reopen in the factory and its tests. Dropping it means 35's return-to-closed rule stays, and that path needs a manual reconnect. Default until answered: build it.
