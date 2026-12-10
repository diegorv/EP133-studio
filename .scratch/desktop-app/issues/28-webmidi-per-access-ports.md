# 28: Per-access ports and honouring sysex:false

**Status:** done

**Kind:** task · **Size:** M · **Wave:** 3 · **Plan refs:** Phase 2, D4, D8

**What to build:**

Phase 2 polyfill ("Honour `sysex: false`", "`NotAllowedError` … for SysEx sent through an access that did not ask for it") and D4, test-first in the `createWebMidi` factory that 15 builds in `apps/desktop/src/webmidi/` (`create-web-midi.ts`, `ports.ts`, `send-queue.ts`). After 15, every access shares one port object per port id, as in the POC (`apps/desktop/src-tauri/polyfill.js`, module-level `ports` map), and `sysexEnabled` is stored but never checked.

Why per-access ports are needed. The Studio holds two accesses on the same ports at once. `refreshMidiPorts()` in `apps/studio/src/api/browser-studio-transport.ts` calls `requestMIDIAccess({ sysex: false })` and keeps that access to list outputs. `BrowserTransport.connect()` in `apps/studio/src/api/browser-transport.ts` then calls `requestMIDIAccess({ sysex: true })`, opens the EP-133 input and output from that access, and sends SysEx through them. With shared port objects a port has only one SysEx flag. Either the `sysex: false` access could send SysEx, or the EP-133 session's SysEx sends would throw and connect would break. So each access gets its own port objects, and the native connection is shared underneath them.

Port objects:
- Each access has its own input and output objects, keyed by type and id. Two accesses never return the same object for an id. Within one access an id always maps to the same object, also across an unplug and replug (15's rule, now per access).
- Each object has its own `connection` (`"closed"` until that object is opened). `state` and `name` follow the factory's port list, so all objects for an id show the same values.
- `applyPortList` still refreshes every live access's maps before any event fires. For each changed port and each live access, `statechange` fires on that access's own port object and then on the access, and `event.port` is that access's object.
- The factory still holds accesses only through `WeakRef` (15). It may hold a port object strongly only while that object is open or opening, so a dropped access whose ports are closed can be collected.

One native connection per port id, reference counted. Rust keeps one connection per id (`midi_open_input` and `midi_open_output` in `apps/desktop/src-tauri/src/main.rs` insert into a map keyed by id, so a second open replaces the first), so the count lives in the factory:
- `open()` on an object invokes `midi_open_input` or `midi_open_output` only when no other object for that type and id is open or opening. Otherwise it waits for that native open (or reuses the open connection), then sets its own `connection = "open"`. Several `open()` calls before the native open settles make one invoke.
- A failed native open rejects every `open()` waiting on it. None of those objects counts as open, no close is invoked for it, and the next `open()` invokes again.
- `close()` on an open object sets its `connection = "closed"`. It invokes `midi_close_input` or `midi_close_output` only when it was the last open object for that id. `close()` on an object that is not open resolves with no invoke (15).
- After the last close, the next `open()` invokes the open command again. For an input it creates a new channel with `createChannel()`.
- Input fan-out: the native input's channel delivers each payload to every input object for that id whose `connection` is `"open"`, each as its own `midimessage` `Event` with its own `Uint8Array`. A listener on one access never sees another access's bytes detached. Objects that are not open get nothing. `onmidimessage` still opens its own object (15), so it counts like `open()`.

Honour `sysex: false` (Web MIDI spec, https://webaudio.github.io/web-midi-api/, `send()` and `MIDIOptions.sysex`):
- `send(data, timestamp)` on an output of an access with `sysexEnabled === false` throws `new DOMException(…, "NotAllowedError")` synchronously when `data` contains a `0xF0` byte, and queues nothing. Data bytes are below `0x80`, so any `0xF0` starts a SysEx message, also inside a multi-message array. The check runs before 15's disconnected check, in the spec's order. Outputs of a `sysex: true` access are not checked.
- An input of a `sysex: false` access does not receive a payload whose first byte is `0xF0`. The spec says these are masked silently, so this is not an error. Rust still delivers everything (`Ignore::None`), and the filter is in the fan-out.
- `sysexEnabled` stays `Boolean(options.sysex)`.

`clear()` and `close()` across accesses. Rust schedules and clears by port id only (`midi_send` with `clear: true`, and `midi_close_output` drops the id's scheduled messages). So `clear()` keeps 15's id-based rule: it drops queued timed messages for that id from every access, page-side and in Rust. A `close()` that is not the last for its id invokes nothing, so that access's already scheduled messages still play. The Studio never sends to one output through two accesses, so this is not fixed here. Write it as a comment in `send-queue.ts` or `ports.ts`.

Out of scope: the Studio contract test (R6), split into its own ticket; `InvalidStateError` for a bridge failure, `NotAllowedError` for an `open()` failure, implicit open on send and the pending state (35); reopen after a replug (49); send-failure reporting (50); the push port source (47); `apps/site/src/lib/web-midi.ts`, which the desktop app does not load; any change under `apps/desktop/src-tauri/` or `apps/studio/`.

**Blocked by:**

- [15: Desktop TS/Vitest scaffold and the createWebMidi factory with POC parity](15-webmidi-factory-scaffold.md)

**Unblocks:** 35, 60

**Parallel notes:** 35, 47, 49 and 50 edit the same `src/webmidi/` modules; serialize them. 47 can be in flight at the same time as this ticket (both wait only on 15 and, for 47, on 41), so whoever merges second rebases. Keep the native-connection record per type and id separate from the per-access port objects: 49 reopens through that record, and 50 marks every access's object for an id disconnected.

## Acceptance criteria

- [x] Tests are written first and seen failing, in `apps/desktop/src/webmidi/__tests__/` with 15's shared fakes. Each item below is at least one named vitest test.
- [x] Studio sequence: access A from `requestMIDIAccess({ sysex: false })`, then access B from `requestMIDIAccess({ sysex: true })`. B's input and output `open()`; `B.outputs.get(id).send([0xf0, 0x00, 0xf7])` reaches `midi_send` with those bytes; a channel payload `[0xf0, 0x01, 0xf7]` reaches a `midimessage` listener on B's input. A still lists both ports and `A.outputs.get(id).send([0xf0, 0x00, 0xf7])` throws.
- [x] Per-access objects: `A.inputs.get(id) !== B.inputs.get(id)`, and the same holds for outputs. Opening B's port leaves A's `connection` at `"closed"`.
- [x] Reference count, outputs and inputs: A and B both `open()` gives one open invoke. Closing A invokes nothing and B stays open. Closing B gives one close invoke. Two `open()` calls on different accesses before the first settles give one invoke and both resolve. A third `open()` after the last close invokes again, and for an input it calls `createChannel()` again.
- [x] Failed native open: with the open invoke rejected, every waiting `open()` rejects, each object stays `"closed"`, no close is invoked, and the next `open()` invokes again.
- [x] Fan-out: with A's and B's inputs open, one channel payload reaches listeners on both, as two `Uint8Array`s that are not the same object. An input object of a third access that is not open gets nothing. After A closes, B still receives. After B closes, `midi_close_input` is invoked once.
- [x] SysEx send: on a `sysex: false` access, `send([0xf0, 0x7e, 0xf7])` and `send([0x90, 60, 100, 0xf0, 0x00, 0xf7])` each throw a `DOMException` named `NotAllowedError` and invoke no `midi_send`; `send([0x90, 60, 100])` is queued. On a disconnected port of a `sysex: false` access, a SysEx send throws `NotAllowedError`.
- [x] SysEx receive: a payload `[0xf0, 0x01, 0xf7]` reaches an open input of a `sysex: true` access and does not reach an open input of a `sysex: false` access; `[0x90, 60, 100]` reaches both.
- [x] `statechange`: with A and B live, an unplug fires on A's port object, then on A, and on B's port object, then on B. Each access's `event.port` is that access's own object, and both objects already show `"disconnected"`.
- [x] 15's GC test still passes, plus a variant where the dropped access had opened and closed an input first.
- [x] 15's tests are adapted only where they assumed one object per id across accesses. No assertion is dropped or loosened.
- [x] From the repo root, `pnpm test:desktop` and `pnpm --filter @ep133/desktop typecheck` pass, and 15's side-effect `grep` still prints nothing.
- [x] `git diff --stat main` shows no change under `apps/desktop/src-tauri/` or `apps/studio/`.

## Comments

Verified locally: 34 Vitest tests (21 existing, 13 new) pass three runs in a row, the desktop typecheck passes, both side-effect greps are clean, and `git diff --stat main` touches only `apps/desktop/src/webmidi/`. One existing test was adapted: `delivers input messages as Uint8Array to onmidimessage and addEventListener` now requests `{ sysex: true }`, because its `[0xf0, 1, 0xf7]` payload is deliberately masked on the default `sysex: false` access from this ticket on; no assertion was changed.
