# 50: Report Rust send failures per port and mark the port disconnected

**Status:** ready-for-agent

**Kind:** task · **Size:** M · **Wave:** 6 · **Plan refs:** Phase 2, D4

**What to build:**

Test-first. The first failing test is bridge-core collecting failures per port id through the sink's error path.

Phase 2: "Send failures on the Rust side are reported back. The port is marked disconnected, so the next `send()` throws synchronously." Today (POC, `apps/desktop/src-tauri/src/main.rs`) `midi_send` keeps only the first error of a batch (`failure.get_or_insert(error)`), with no port id, and `run_scheduler` drops scheduler-thread errors (`let _ = connection.send(&bytes)`) and skips ids with no open connection. On the page, 15's pump only logs a rejected `midi_send` (`midi_send failed: <error>`). By the time this ticket runs, 21 has moved the loop into bridge-core (`apps/desktop/src-tauri/bridge-core/`: the `Sink` trait, `drain_due`, `send_batch`, `clear`), and 21 says sink errors are "ignored here, as today (50 reports them)". 46 has changed the clock, renamed `midi_send`'s wire fields and made it return a `SendReceipt` (`{ nowUs }` on the wire), and 33 may have added a clock argument to `drain_due`. Use the names and signatures that landed. This ticket changes neither the command names nor `midi_send`'s arguments.

What the Rust side can report. midir 0.11.2's CoreMIDI `MidiOutputConnection::send` has only one error, `SendError::Other("error sending MIDI message to port")`, returned when `MIDISend` fails ([source](https://docs.rs/crate/midir/0.11.2/source/src/backend/coremidi/mod.rs)). No one has checked whether `MIDISend` fails for an unplugged destination. 54 (HC-16) records that. If it does not fail, the poll or the push still marks the port within its period.

Rust, in bridge-core:
- The sink error becomes an enum, for example `SinkError::NotOpen` (no connection for the id, today's `"MIDI output is not open"`) and `SinkError::Send(String)` (the connection's own error). The `main.rs` newtype maps a missing id to `NotOpen` and a midir error to `Send(error.to_string())`.
- A failure collector on the scheduler struct, under the same lock. It records `(id, kind, error)` from every sink error, in `drain_due` (scheduler thread and the drain at the start of a batch) and in `send_batch`'s immediate sends. One record per `(id, kind)`: the first error text, a saturating `count`, kept in first-seen order. It has at most two records per id, so it is bounded.
- `send_batch` returns the collected records and empties the collector. Its `Err` stays only for errors that are not about a port (21's bad-deadline error, in the form 46 left it). When it returns `Err`, the collector keeps its records for the next batch. Sink errors no longer make `send_batch` return `Err`. That is the one rule of 21's that changes, and only 21's tests for it change.
- `forget_failures(id)` drops an id's records.

Rust, in `main.rs`:
- `midi_send` keeps returning 46's receipt, which gains a field: `SendReceipt { now_us, failures: Vec<PortFailure> }`, filled from `send_batch`'s records. On the wire that is `{ nowUs, failures: [{ id, kind: "send" | "notOpen", error, count }] }` (camelCase serde, like the other structs). `failures` is always present, empty when nothing failed. `nowUs` is unchanged. Its `Err` stays a string. Keep `#[tauri::command(async)]` if 31's Option A landed.
- `midi_open_output` and `midi_close_output` call `forget_failures(id)`. Records from an old connection must not mark a reopened or closed port.
- Scheduler-thread failures reach the page with the next `midi_send` result, not through a channel or an event. That keeps an `AppHandle` or `Channel` out of the bridge state, and keeps IPC off the scheduler thread, which holds the outputs lock while it loops. While a pattern plays, the Studio sends again within one tick (`SCHEDULER_TICK_MS = 20`, `LOOKAHEAD_MS = 100` in `apps/studio/src/api/browser-studio-transport.ts`). `run_scheduler` still calls no `log` macro (25's rule).

Factory, in `apps/desktop/src/webmidi/` (`send-queue.ts`, `ports.ts`, types in `create-web-midi.ts`):
- The pump reads the `failures` field of `midi_send`'s receipt. `invoke` returns `unknown`, so check the shape. If the result is not an object whose `failures` is an array of records, log `midi_send returned an unexpected result` once for that batch, mark nothing, and go on. 46's use of the receipt's `nowUs` as a clock sample for its discrepancy re-estimate stays as 46 left it. 15's `midi_send failed: <error>` line for a rejection stays.
- Each record logs one line through the injected `log`: `output send failed id=<id> kind=<kind> count=<count>: <error>`.
- A `send` record for an output whose `state` is `"connected"` marks that id disconnected. Use the transition code `applyPortList` uses, so the outcome matches an unplug: the access maps are refreshed first, open objects go to `"pending"` (35), and `statechange` fires on each live access's own object and then on the access (15, 28). Then log `port output failed id=<id> name="<name>"`, in 15's transition-line format. Only that output id changes. The device's input and the other outputs do not.
- A `notOpen` record only logs. It comes from a close racing an in-flight batch (31's Option A note) or a scheduled entry for an id that was never opened (39's out-of-scope note), not from the device.
- A record for an unknown id, or for an id that is already disconnected for another reason, only logs.
- The next `send()` on that output throws `InvalidStateError` synchronously through 35's disconnected check. No new throw path.
- Throw evidence. The Studio swallows these throws: `sendMidi` in `browser-studio-transport.ts` ("Device might have been unplugged.") and `BrowserTransport.sendMidi` in `browser-transport.ts` ("Ignore send failure when physical port disconnects mid-stream."). So the first `send()` that throws `InvalidStateError` on an output after it goes disconnected, for any reason (list or send failure), logs `output send rejected id=<id>: port disconnected`. Later throws on the same disconnect log nothing, so a pattern that keeps playing into a dead port does not fill the log. The next disconnect logs again. 54 (HC-16) and 57 step 3 quote these lines. 36 sends `log` to 25's `log_lines`, so they reach `koko.133studio.log` tagged `[desktop]`.

Return to connected. Without a rule, the next poll lists the id again and 15's `applyPortList` flips it back to `"connected"` within one second. The rule:
- A send failure that marks an id disconnected starts a hold: `SEND_FAILURE_HOLD_MS = 2000` (two poll periods), measured with the injected `clock.now()`. A later `send` record for the id during the hold restarts it.
- During the hold, a list that still has the id changes nothing for it: no event, no log line.
- A list without the id ends the hold. The port is now an ordinary vanished port, and it returns on the next list that has it.
- The first list applied after the hold that still has the id brings it back as an ordinary return: `"connected"`, the `statechange` events, 15's `port output appeared` line, and 35's pending-to-closed step (or 49's reopen, if that has landed).
- `requestMIDIAccess`'s `ports.sync` is a list like any other, so a new access made during the hold does not list the port. With the push source (47, 53), no list may arrive after the hold. The port then stays disconnected until the next push or the next `requestMIDIAccess`.

Effect on the Studio, with no Studio change: the EP-133 file session (`BrowserTransport.connect()`) listens for `statechange` on its access and disconnects with "The EP-133 disconnected.". A file job that hits the throw disconnects through `handleMessage`'s catch.

Out of scope:
- Closing the Rust connection or dropping an id's scheduled entries on a failure. 35's pending and return steps and 39's vanished-port cleanup own that.
- Reporting input errors.
- Any change under `apps/studio/`.
- The device check (54, 57).

**Blocked by:**

- [35: Web MIDI conformance: DOMExceptions, implicit open on send, pending state](35-webmidi-errors-implicit-open-pending.md)
- [46: Replace epoch timestamps with a monotonic clock offset (bridge and polyfill)](46-monotonic-clock-offset.md)

**Unblocks:** 54, 55, 57

**Parallel notes:**
- 46 lands before this ticket, and this one builds on 46's wire fields and `send_batch`.
- bridge-core's scheduler struct is shared with 33, 39 and 55. 33 may change `drain_due`'s signature, so use what landed. 55 later rewrites the scheduler drain loop that this ticket makes report failures, and must keep the failure collection.
- `midi_send`'s receipt gains `failures` here. 46 added the receipt with `nowUs`; 31 (Option A) only changed the attribute.
- `ports.ts` and `send-queue.ts` are shared with 28, 35, 47 and 49, so merge them one at a time. If 49 lands first, the return after the hold reopens through 49's path.
- 57 step 3 and 54 step 2 read this ticket's log lines.

## Acceptance criteria

- [ ] Tests are written first and seen failing. The first is the bridge-core collection test below.
- [ ] `cargo test --locked -p bridge-core --manifest-path apps/desktop/src-tauri/Cargo.toml` passes with these tests, which use 21's recording fake sink, set to fail for chosen ids:
  - a batch with immediate sends to `a`, `b`, `a`, with the sink failing `b` with `Send("x")`: both of `a`'s messages reach the sink in order, and `send_batch` returns exactly `[{ id: "b", kind: Send, error: "x", count: 1 }]`;
  - two `Send` failures on `b` and one `NotOpen` on `c` in one batch: two records, `b` with `count: 2` and the first error, then `c`, in first-seen order;
  - entries for `b` queued and then drained by `drain_due` with `b` failing: `drain_due` returns nothing to the caller, the next `send_batch` returns `b`'s record, and the batch after that returns none;
  - `forget_failures("b")` after a failure: the next `send_batch` returns no record for `b`;
  - a batch with 21's bad deadline (or the error 46 replaced it with) plus a failing `b`: `send_batch` returns `Err`, and the next batch returns `b`'s record.
- [ ] A `main.rs` test: the sink newtype over an empty connection map returns `NotOpen` for any id. It creates no CoreMIDI client (02's rule).
- [ ] `cargo build --locked --manifest-path apps/desktop/src-tauri/Cargo.toml` passes. After `pnpm --filter @ep133/desktop build:polyfill`, `cargo test --locked --workspace --manifest-path apps/desktop/src-tauri/Cargo.toml` passes and lists the new tests. `cargo tree --manifest-path apps/desktop/src-tauri/Cargo.toml -p bridge-core | grep -iE 'tauri|midir'` prints nothing.
- [ ] Review of `main.rs`: `midi_send` returns the receipt with `now_us` and the records in `failures`; `midi_open_output` and `midi_close_output` call `forget_failures`; `run_scheduler` has no `let _ =` on a send and no `log` macro.
- [ ] Vitest, in `apps/desktop/src/webmidi/__tests__/` with 15's shared fakes and fake clock, each one a named test:
  - with two accesses, output B open on both, output A and an input connected: `midi_send` resolving with `{ nowUs, failures: [{ id: B, kind: "send", error: "e", count: 1 }] }` (`nowUs` matching the current offset, so 46 starts no re-estimate) makes both accesses' B objects `state` `"disconnected"` and `connection` `"pending"`. `statechange` fires on each B object and then its access. B is gone from both `outputs` maps when the events fire. A and the input stay `"connected"`. The next `B.send()` throws a `DOMException` named `InvalidStateError` and queues nothing;
  - the log gets exactly `output send failed id=B kind=send count=1: e` and then `port output failed id=B name="<name>"`;
  - a `notOpen` record, a record for an unknown id, and a record for a port the list already marked disconnected each log their failure line, change no state and fire no event. After the `notOpen` record, `B.send()` is still queued;
  - hold: a list that still has B, applied at +1999 ms, changes nothing and logs nothing. One applied at +2000 ms returns B to `"connected"`, fires `statechange` and logs `port output appeared id=B …`. A second `send` record at +1500 ms moves the return to +3500 ms;
  - a list without B during the hold, then a list with B before +2000 ms: B returns on that second list;
  - throw log: after B goes disconnected, the first throwing `B.send()` logs `output send rejected id=B: port disconnected` and a second throw logs nothing. After B returns and is disconnected again, by a list this time, the first throw logs again;
  - a `midi_send` result whose `failures` is missing or not an array of records logs `midi_send returned an unexpected result` once, marks nothing, and the next batch is still sent;
  - a receipt with failures whose `nowUs` is 5 s off still starts 46's one re-estimate and logs its discrepancy line, as well as the failure lines.
- [ ] 15's, 28's, 35's and 46's tests still pass. The only change to them is that fakes resolving `midi_send` with 46's `{ nowUs }` receipt add `failures: []`. No assertion is dropped or loosened.
- [ ] From the repo root, `pnpm test:desktop` and `pnpm --filter @ep133/desktop typecheck` pass, and 15's side-effect `grep` (which also covers `console`) still prints nothing.
- [ ] `git diff --stat main` shows no change under `apps/studio/`.

## Open questions

- Return-to-connected rule. The ticket builds a 2 s hold, after which a still-listed port comes back. Option A, the hold: a one-off `MIDISend` error recovers by itself in about 2 s. The cost is that, if CoreMIDI keeps listing an unplugged device for longer than 2 s, the port flaps once (back to connected, then disconnected when the list drops it). Option B, keeping the port disconnected until a list without the id has been seen (a real unplug and replug): no flapping, but a one-off error leaves the device unusable until the user replugs it, because a new `requestMIDIAccess` sees the same factory state. Keep A, or switch to B?
