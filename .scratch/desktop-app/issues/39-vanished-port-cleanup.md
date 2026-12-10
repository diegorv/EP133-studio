# 39: Close connections and drop queued sends for ports that disappear

**Status:** done

**Kind:** task · **Size:** S · **Wave:** 4 · **Plan refs:** Phase 4, D6, R4

**What to build:**

Rust robustness next to Phase 4's re-enumeration. PLAN.md does not spell this rule out: after every successful port listing, the bridge holds no midir connection and no queued scheduled send for an id that is not in that list.

Today, in `apps/desktop/src-tauri/src/main.rs`:
- `midi_ports` only lists ports. Open connections live in `Bridge.inputs` (`HashMap<String, MidiInputConnection<()>>`) and `Outputs.open` (`HashMap<String, MidiOutputConnection>`). They stay there until the page calls `midi_close_input` or `midi_close_output`.
- `refresh()` in `apps/desktop/src-tauri/polyfill.js` marks a missing port `disconnected` and fires `statechange`, but it does not close the port. Its `connection` stays `"open"`.
- `run_scheduler` keeps popping queued entries for that id and sends them to the dead connection. It ignores the error.
- The EP-133 file session (`apps/studio/src/api/browser-transport.ts`) closes both ports on `statechange`, so Rust is cleaned up a moment later anyway. The plain MIDI path for non-EP-133 ports (`connectMidi` in `apps/studio/src/api/browser-studio-transport.ts`) does not listen for `statechange`. It keeps its output open through an unplug, and its playback keeps queuing timed sends.

Where the code goes, after 21 and 22:
1. **bridge-core** (`apps/desktop/src-tauri/bridge-core/`, created by 21). Two pure functions. The names are suggestions:
   - `take_vanished<C>(open: &mut HashMap<String, C>, listed: &[&str]) -> Vec<(String, C)>` removes and returns every entry whose id is not in `listed`, sorted by id. It compares ids only. A port renamed under the same id is kept.
   - An output variant on 21's scheduler struct, for example `Scheduler::drop_vanished<C>(&mut self, open: &mut HashMap<String, C>, listed: &[&str]) -> Vec<(String, C)>`. It calls `take_vanished`, then 21's `clear(id)` for each returned id.
   - This is not the port diff. 04 (item 19) keeps the `statechange` diff in the TS factory. These functions only compare the bridge's open connections with the listed ids, and they fire nothing.
2. **`main.rs`**. In 22's `list_ports`, after `Ports` is built and the enumerator lock is released, call one function, for example `close_vanished(bridge, &ports)`:
   - Lock `bridge.outputs.0` and call the output variant with the open-connection map (the inner map of 21's sink newtype) and the ids of `ports.outputs`. Release the lock.
   - Lock `bridge.inputs` and call `take_vanished` with the ids of `ports.inputs`. Release the lock.
   - Inputs are compared with `ports.inputs` only, and outputs with `ports.outputs` only. CoreMIDI sources and destinations have different unique ids.
   - Call `.close()` on each returned connection, as `midi_close_input` and `midi_close_output` do. Log one `log::info!` line per id (22 adds the `log` dependency), for example `closed vanished output id=<id>, queued sends dropped` and `closed vanished input id=<id>`. The lines print nowhere until 25 installs the logger. 57 reads them.
   - Hold one lock at a time. When listing fails, clean up nothing.
   - The scheduler thread needs no wake-up. If its head was removed, it peeks again when it wakes.
   - 22's `midi_ports` command, 48's watcher and 48's `midi_watch_ports` snapshot all go through `list_ports`, so they get this cleanup with no change. 53 later deletes `midi_ports` and keeps the other two.

Contract with the page (36, 49 and any later port code):
- After a port vanishes, Rust has no connection for its id. Using the port again needs a new `midi_open_input` or `midi_open_output`.
- `midi_close_input` and `midi_close_output` on an id that was already cleaned up stay silent no-ops, so the Studio's close after `statechange` keeps working.

Effect to expect: a non-EP-133 output that the page left open through an unplug stays dead after the replug. The POC's `PortShim.open()` returns at once while `connection` is `"open"`, so the page never reopens it on its own. The user reconnects through the connection menu, and `connectMidi` calls `closeHardwareMidi` before it opens the port again. Without this ticket, whether the old connection comes back by itself depends on CoreMIDI keeping the endpoint across a replug, which H1 (57) has not checked yet. 49's automatic reopen restores the port later. See the open question.

Test first. In bridge-core, write these tests and see them fail against a stub that returns an empty `Vec`. Use 21's recording fake sink and injected `now`. No test creates a CoreMIDI client (02's CI runner).
- `take_vanished` with open `a`, `b`, `c` and listed `b`, `d` returns `a` then `c`, leaves only `b` in the map, and does not add `d`.
- An empty list takes every entry.
- A list that has every open id takes nothing.
- The output variant with open `a` and `b`, entries queued for both and not yet due, and listed `b`: it returns `a`. Then `drain_due` at a time past every deadline sends only `b`'s entries to the fake sink, in order.
- The output variant with listed `a` and `b`: it returns nothing, and `drain_due` sends every entry.

The `main.rs` wiring needs real midir connections, so it is checked by review. The device check is 57.

Out of scope:
- Queued entries for an id that was never opened. The drain already drops them: the sink returns an error, which is ignored until 50.
- Send-failure reporting (50) and reopening a returning port (49).
- A replug faster than one listing. Neither the one-second poll nor 48's debounced push sees the id vanish, so nothing is cleaned up. 57 records whether this happens.
- Any change to `polyfill.js`, the TS factory, or the `midi_ports` command and its JSON.

**Blocked by:**

- [21: Move the scheduler and clock mapping into a bridge-core with no Tauri or midir dependency](21-bridge-core-split.md)
- [22: Stop leaking CoreMIDI clients when listing ports; count client creations](22-coremidi-enumerator-leak.md)

**Unblocks:** 57

**Parallel notes:**
- `list_ports` and `Bridge` are shared with 22 (which adds them), 34 (an assertion when the enumerator is first created) and 48 (refreshes through `list_ports`). 48 is not blocked by this ticket. The hook sits in `list_ports`, so it covers 48 whichever lands first.
- bridge-core's scheduler struct is shared with 33, 46, 50 and 55. This ticket only adds a function next to `clear`.
- 49 must reopen through `midi_open_input` or `midi_open_output`, following the contract above.

## Acceptance criteria

- [x] `cargo test --locked -p bridge-core --manifest-path apps/desktop/src-tauri/Cargo.toml` passes and runs the five tests above. They were written first and seen failing against the stub.
- [x] `cargo test --locked --workspace --manifest-path apps/desktop/src-tauri/Cargo.toml` (02's CI command) passes and lists them.
- [x] `cargo tree --manifest-path apps/desktop/src-tauri/Cargo.toml -p bridge-core | grep -iE 'tauri|midir'` still prints nothing.
- [x] Review of `main.rs`: the cleanup is called only from `list_ports`, on its success path, after the enumerator lock is released. Inputs are compared with `ports.inputs` and outputs with `ports.outputs`. Each vanished id is closed with `.close()` and logs one `log::info!` line. No two of the enumerator, outputs and inputs locks are held at once.
- [x] `cargo build --locked --manifest-path apps/desktop/src-tauri/Cargo.toml` passes, and `git diff main -- apps/desktop/src-tauri/polyfill.js` is empty.

## Open questions

- Close vanished connections, or only drop their queued sends? Closing (what this ticket builds) keeps Rust state equal to the listed ports. The cost is that a non-EP-133 output the page left open stays dead after a replug until the user reconnects, or until 49 lands. Dropping only the queue keeps whatever CoreMIDI does on its own after a replug. The cost is a dead connection per unplug for a page that never closes it, and it is still unknown whether CoreMIDI revives the old connection (H1, 57). The EP-133 file session closes its ports on `statechange` either way, so it is not affected.

## Comments

The open question is settled the way the ticket built it: close vanished connections and drop their
queued sends. Dropping only the queue would leave a dead connection per unplug for a page that never
closes it, and whether CoreMIDI revives such a connection is still unknown (H1, 57). The cost is the
one the ticket names: a non-EP-133 output the page left open stays dead after a replug until the user
reconnects through the connection menu, or until 49's automatic reopen. The EP-133 file session is
unaffected because it closes its ports on `statechange`.

What this pass verified:

- `cargo test --locked -p bridge-core`: 24 passed (the 19 that were there plus the five new ones).
  The five were written against a stub returning an empty `Vec`. Three failed against it:
  `take_vanished_removes_only_the_ids_that_are_not_listed`,
  `an_empty_listing_takes_every_open_connection` and
  `drop_vanished_also_drops_the_queued_sends_of_a_removed_output`. The two whose expected result is
  "nothing changes" pass against a stub by construction, so each was shown to fail under one
  targeted mutation, then restored: `a_listing_of_every_open_id_takes_nothing` (remove every entry
  regardless of the list) and `drop_vanished_keeps_every_queued_send_when_nothing_vanished` (clear
  the listed ids instead of the vanished ones).
- `cargo test --locked --workspace`: 24 bridge-core + 12 app tests pass. 33's four drain tests and
  34's notification tests are untouched and green.
- `cargo build --locked`: passes, no warning.
- `git diff main -- apps/desktop/src-tauri/polyfill.js`: empty.
- `cargo tree ... -p bridge-core`: no dependency line names tauri or midir. As 21 and 55 record, the
  literal command also matches the root line, whose own path contains `src-tauri`; with
  `... -e normal --prefix none | tail -n +2 | grep -iE '^(tauri|midir)( |-)'` the grep prints
  nothing. bridge-core still depends on serde only.
- No app was launched and no MIDI port was opened or closed; the tests build no CoreMIDI client.

Reasoned but not tested, the `list_ports` wiring needs real midir connections (the device check is
57):

| Path | Exercised or reasoned |
| --- | --- |
| An input vanishes | reasoned at the wiring level: `take_vanished` on the inputs map with `ports.inputs` ids, then `.close()` and one `info` line per id with no lock held. The removal itself is covered by the `take_vanished` tests. |
| An output vanishes | reasoned at the wiring level: `drop_vanished` under the outputs lock, then `.close()` and one `info` line. The removal is covered by the `drop_vanished` tests. |
| A port vanishes while a send for it is queued | reasoned at the wiring level; the queue drop is `drop_vanished_also_drops_the_queued_sends_of_a_removed_output`. |
| A port vanishes and comes back within one poll | reasoned: no listing ever sees it missing, so nothing is cleaned; a listed id is left alone by `take_vanished` (`a_listing_of_every_open_id_takes_nothing`). Out of scope per the ticket; 57 records it. |
| `list_ports` fails | reasoned: the `?` returns before `close_vanished`, so nothing is closed and nothing is dropped. |
| Ids compared for inputs vs outputs | reasoned: `list_ports` builds the two lists separately and `close_vanished` compares `ports.outputs` only with the output map and `ports.inputs` only with the input map. |

Interleavings:

- Cleanup vs `run_scheduler`: both take `bridge.outputs.0`. Removing the connection and clearing its
  queue happen in one critical section, so the scheduler thread cannot drain an entry for a vanished
  id between the two. Once released, that id is absent from the map, so any later entry for it fails
  in `Connections::send` and is ignored (50 reports those). No condvar wake-up is needed: if the
  removed entry was the head, the thread wakes at the old deadline, peeks the new head and waits
  again, so it can wake early but never late.
- Cleanup vs `midi_send`: serialized by the outputs mutex. If `midi_send` gets it first, its queued
  entries are cleared by the cleanup that follows; if the cleanup gets it first, entries queued
  after it target a missing output and are dropped by the drain with an ignored error.
- Cleanup vs the enumerator lock: `close_vanished` runs after `list_ports`' block ends, so the
  enumerator guard is already dropped and the two never overlap. `midi_ports`, 48's watcher and
  `midi_watch_ports` still serialize their listings on that lock.
- Cleanup vs `midi_open_*`/`midi_close_*` for the same id: `midi_close_*` on an id the cleanup
  already removed is a silent no-op (`remove` returns `None`), which is what the contract with 36
  and 49 asks. If an open for a vanished id slips in between the removal and the next listing, its
  connection stays until that listing removes it, at most one poll (or one watcher push) later. A
  close racing the cleanup takes the same map lock, so exactly one of them gets the entry and
  `.close()` runs once.
- The page still holding the port open in `polyfill.js` after Rust closed it: the page's
  `connection` stays `"open"`, so its next `midi_send` reaches the sink and fails silently until 50.
  Reusing the port needs a new `midi_open_*`, which the connection menu does after
  `closeHardwareMidi`; the EP-133 file session's own close after `statechange` is the silent no-op
  above. This is the effect the ticket's "Contract with the page" and 49 describe.
