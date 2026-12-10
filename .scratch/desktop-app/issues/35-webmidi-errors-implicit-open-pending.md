# 35: Web MIDI conformance: DOMExceptions, implicit open on send, pending state

**Status:** done

**Kind:** task · **Size:** M · **Wave:** 4 · **Plan refs:** Phase 2, Phase 5 (5a), D4

**What to build:**

Phase 2 polyfill ("Errors become `DOMException`s", "`send()` on a port that is connected but closed opens it implicitly") and D4 ("The polyfill rejects with proper `DOMException`s"), test-first in the `createWebMidi` factory in `apps/desktop/src/webmidi/` (`create-web-midi.ts`, `ports.ts`, `send-queue.ts`, built by 15 and made per-access by 28). The names follow the Web MIDI spec, https://webaudio.github.io/web-midi-api/. Every rejection or throw below is a `new DOMException(message, name)`. When the cause is an invoke or port-source failure, `message` is the cause's text (`error.message` for an `Error`, otherwise `String(error)`). Rust commands reject with plain strings such as `"MIDI output not found"` (`apps/desktop/src-tauri/src/main.rs`).

Error mapping:
- `requestMIDIAccess`: when `ports.sync` rejects (today only `invoke("midi_ports")` failing inside 15's poll source), reject with `InvalidStateError`. The spec gives that name to "the underlying systems raise any errors". It is never `NotAllowedError`, also for `{ sysex: true }`. The desktop app has no permission prompt, so the plan's "refused SysEx request" never happens here. This is what 05 (5a) relies on: both Studio `requestMIDIAccess({ sysex: true })` call sites show the "MIDI SysEx permission is required" copy only for `NotAllowedError`.
- `open()`: when the native open invoke (`midi_open_input` or `midi_open_output`) rejects, every `open()` waiting on it (28's rule) rejects with `NotAllowedError`. That is the spec's name for a port that cannot be opened ("This exception's .name should be "NotAllowedError" if the port is unavailable"). It does not reach 5a's permission copy: 05 checks only `requestMIDIAccess` rejections, and the Studio sends `open()` failures to the toast as their message (`errorDetailKey` in `apps/studio/src/components/ui/toast.tsx` matches text, not names). The `onmidimessage` setter still ignores an open failure (15).
- `send()` on an output whose `state` is `"disconnected"` throws `InvalidStateError` synchronously and queues nothing. 15 already does this; keep it. 28's `NotAllowedError` SysEx check runs first. A `send()` that throws starts no open.

Implicit open on `send()`. Rust's `midi_send` fails any message for an id with no open connection (`"MIDI output is not open"`), so the page must not hand such a message to Rust before the open finishes.
- `send()` on an output with `state === "connected"` and `connection === "closed"` calls that object's own `open()` (the same path as an explicit open, so it counts in 28's reference count and repeated calls make one invoke), catches its rejection, and queues the message as usual. `connection` stays `"closed"` until the open resolves.
- The pump in `send-queue.ts`, before it takes a batch, awaits every in-flight native output open whose id has a message in the queue. Every output's messages wait, not only that id's, so 15's rules hold: one queue, at most one `midi_send` in flight, and Rust gets messages in `send()`/`clear()` order. Timestamps are mapped when the batch goes out, as in 15, so a timed message that waited can arrive late, and Rust sends it at once.
- If that open fails, the pump drops the queued messages for that id, logs one line through `log` (`output open failed id=<id>: <message>`), and sends the other ids' messages in order. The object stays `"closed"`, so the next `send()` tries to open it again.

Pending connection state. In the spec, `"pending"` is a port that was opened and whose device then went away. A pending port's `state` is `"disconnected"`.
- When `applyPortList` marks a port disconnected, each object for that id whose `connection` is `"open"` goes to `"pending"`. Set both fields before 15's `statechange` fires, so each object fires one event that already shows both. Closed objects stay `"closed"`.
- A pending object still counts as open in 28's reference count. The native connection is not closed when the port disappears; 39 closes it on the Rust side.
- `open()` on a pending object resolves with the object and invokes nothing.
- `open()` on a closed object whose `state` is `"disconnected"` sets `connection = "pending"` and resolves with the object without invoking anything, as the spec's `open()` steps say. Today it invokes the open command, which fails in Rust. With this rule the Studio's own check after opening (`"The EP-133 disconnected while opening its MIDI ports."` in `BrowserTransport.connect()`) handles the case. This object holds no native reference.
- `close()` on a pending object sets `"closed"`. It invokes the close command only if the object held a native reference and was the last one for that id.
- When a pending port is listed again, each pending object goes to `"closed"` and releases its reference the same way, before the `statechange` for the return fires. This matches the spec's outcome for a reopen that fails. The next `send()` then opens the port again. 49 replaces this step with a real reopen.
- `send()` on a pending output throws `InvalidStateError`, because its `state` is `"disconnected"`.
- Changes to `connection` alone (`open()`, `close()`, pending through `open()`) fire no `statechange`, as in 15. Events still fire only for `state` changes from the port list.

Out of scope: reopening a returning port (49); per-port send-failure reporting and its synchronous throw (50); `TypeError` for malformed `send()` data; the `clear()` rules of 15 and 28; the Studio side of 5a (05); any change under `apps/desktop/src-tauri/` or `apps/studio/`.

**Blocked by:**

- [28: Per-access ports and honouring sysex:false](28-webmidi-per-access-ports.md)

**Unblocks:** 49, 50

**Parallel notes:** 28, 47, 49 and 50 edit the same `src/webmidi/` modules; serialize them. 47 can land before or after this ticket; whoever merges second rebases. 49 builds on the pending transition here and replaces the return-to-closed step. 50's "next `send()` throws `InvalidStateError`" reuses the disconnected check kept here. 05 is the Studio half of the 5a outcome. It needs nothing from this ticket and can land in any order.

## Acceptance criteria

- [x] Tests are written first and seen failing, in `apps/desktop/src/webmidi/__tests__/` with 15's shared fakes (an invoke that can hold a call unresolved or reject it, the fake port source, `log`). Each item below is at least one named vitest test. Each error assertion checks `instanceof DOMException`, `name` and `message`.
- [x] Bridge failure: with `ports.sync` rejecting with `"CoreMIDI: client creation failed"`, `requestMIDIAccess()` and `requestMIDIAccess({ sysex: true })` each reject with `InvalidStateError` and that message, never `NotAllowedError`.
- [x] Open failure: with `midi_open_output` rejecting with `"MIDI output not found"`, `open()` rejects with `NotAllowedError` and that message. With two waiting `open()` calls on different accesses, both reject that way. The same holds for `midi_open_input`. Setting `onmidimessage` while the open fails still throws nothing and leaves no unhandled rejection.
- [x] Disconnected send: a `send()` on a port the list marked disconnected throws `InvalidStateError` and invokes neither `midi_open_output` nor `midi_send`.
- [x] Implicit open keeps order: outputs A (closed) and B (open). `A.send(a1)`, `B.send(b1)`, `A.send(a2)` invoke `midi_open_output` for A once and no `midi_send` while the open is held. Once it resolves, the next `midi_send` carries `a1, b1, a2` in that order, A's `connection` is `"open"`, and closing A invokes `midi_close_output`.
- [x] Implicit open fails: with A's open rejected, no `midi_send` carries A's messages, B's messages go out in order, the log has exactly one line `output open failed id=<A's id>: <message>`, A stays `"closed"`, and the next `A.send()` invokes `midi_open_output` again.
- [x] Pending: an open output and an open input on an access, then a list without them. Each goes to `state` `"disconnected"` and `connection` `"pending"`, and the `statechange` on the port and on the access already sees both values. `send()` throws `InvalidStateError`. `open()` resolves with the same object and invokes nothing. No close command is invoked. A closed object for the same id on another access stays `"closed"`.
- [x] Pending close: `close()` on the pending output sets `"closed"` and invokes `midi_close_output` once when it was the last reference, and not when another access still holds the id open or pending.
- [x] Pending return: when the list shows the port again, each pending object is `"closed"` with `state` `"connected"` by the time its `statechange` fires, `midi_close_output` and `midi_close_input` are each invoked once for the id, and a later `send()` invokes `midi_open_output` again.
- [x] Open while disconnected: `open()` on a closed, disconnected output resolves with the object, invokes nothing, and leaves `connection` `"pending"`. When the port returns it goes to `"closed"` and no close command is invoked.
- [x] 15's and 28's tests still pass. Only tests that pinned the old behaviour change, and each such change follows a rule in this ticket (for example `open()` on a disconnected port no longer invokes). No assertion is dropped or loosened otherwise.
- [x] From the repo root, `pnpm test:desktop` and `pnpm --filter @ep133/desktop typecheck` pass, and 15's side-effect `grep` still prints nothing.
- [x] `git diff --stat main` shows no change under `apps/desktop/src-tauri/` or `apps/studio/`.

## Comments

Verified locally: 51 Vitest tests (34 existing plus 17 new, two existing adjusted for the new DOMException names) pass three runs in a row, the desktop typecheck passes, 15's side-effect grep prints nothing, and only `apps/desktop/src/webmidi/` changed. Weak spot a (stale open promise) failed before the fix; b (reopen racing a pending close) passed at once and was shown to be meaningful by removing the close wait, which made both b tests fail; c (rejected close) passed at once, so its test only pins the existing behaviour.

`main` advanced by ticket 23 while this branch sat at 3805804, so `git diff --stat main` also lists those main-side `src-tauri` changes in reverse; `git diff --stat HEAD -- apps/desktop/src-tauri apps/studio pnpm-lock.yaml package.json .github` is empty.
