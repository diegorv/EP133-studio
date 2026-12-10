# 48: Gated: a Rust port watcher that debounces notifications and pushes the port list

**Status:** ready-for-agent

**Kind:** task · **Size:** M · **Wave:** 6 · **Plan refs:** Phase 4, D6, R3

**What to build:**

Test-first. The Phase 4 Rust side. CoreMIDI notifications, debounced, trigger a fresh port listing that Rust pushes to the page through a Tauri channel. This replaces the page's one-second `midi_ports` poll once 47 and 53 land. PLAN.md D6 and Phase 4 ask for about 100 ms of debounce, then re-enumeration and a push.

Gate. Before starting, read 41's R3 verdict line under Runs in `apps/desktop/HARDWARE_CHECKLIST.md`, and 41's `## Comments`.
- `R3: go`: build this ticket. 41 also leaves a `## Comments` line here with the longest burst span and the notification kinds seen. Use it for the constants below.
- `R3: no-go`: build nothing. 41 sets this file to `**Status:** wontfix` with the comment `Closed at gate: R3 no-go — evidence: HARDWARE_CHECKLIST.md Runs entry <date> 41 <sha>`. If that is missing, add it. A wontfix ticket with a `Closed at gate:` comment counts as a satisfied blocker for 53.
- `R3: undecided`, or no verdict yet: do not start.

What exists before this ticket (from 22 and 34; the names are the ones those tickets suggest, so use whatever landed):
- 22: `fn list_ports(bridge: &Bridge) -> Result<Ports, String>` in `apps/desktop/src-tauri/src/main.rs`. It is the only code that lists ports. It goes through a long-lived, lazily created midir enumerator, so listing creates no CoreMIDI client after the first call. Its ids are midir's `port.id()` and its names midir's `port_name`. The `midi_ports` command calls it. 39 hooks its vanished-port cleanup into it.
- `Ports { inputs: Vec<PortInfo>, outputs: Vec<PortInfo> }` and `PortInfo { id, name }` in `main.rs`, serialized with serde as `{ inputs: [{ id, name }], outputs: [{ id, name }] }`.
- 34: `apps/desktop/src-tauri/src/midi_notifications.rs`. `start(app)` runs in `.setup()` and creates the notification client. Its callback sends `(Instant, Notification)` on an `mpsc` channel. A thread named `coremidi-notify` receives each item and logs `event_line` and `ports_line`. The client is kept with `app.manage(NotificationClient(..))`. This ticket does not need the client itself: coremidi 0.9.2 never disposes a `Client`. It hooks into the `coremidi-notify` thread instead.
- 34's plain `Event` enum has one variant per `coremidi::Notification` variant, and `describe(&Notification) -> Event` builds it. IO errors are already logged there as `io-error` lines.

Changes:
1. **Module.** A new module `apps/desktop/src-tauri/src/port_watcher.rs` (`mod port_watcher;` in `main.rs`). The names below are suggestions. It uses `list_ports`, `Bridge` and `Ports` from the crate root.
2. **Triggers.** `fn triggers(event: &Event) -> bool`. It returns true for setup-changed, object-added, object-removed and property-changed. A property change can carry a late name, which 41 records. It returns false for thru-connections-changed, serial-port-owner-changed and io-error. Match every variant with no `_` arm, as 34's `describe` does.
3. **Coalescing loop.** A function generic over the item type, with no CoreMIDI and no Tauri in it, for example `fn coalesce<T>(rx: &Receiver<T>, quiet: Duration, max_wait: Duration, mut on_item: impl FnMut(&T) -> bool, mut refresh: impl FnMut())`:
   - Block on `recv()`. When the channel is disconnected, return.
   - Call `on_item` on each received item. Its result says whether the item triggers a refresh.
   - After the first item of a burst, keep receiving with `recv_timeout`. Each wait lasts until whichever comes first: `quiet` after the last item, or `max_wait` after the first item of the burst. When the wait times out, the burst ends. Call `refresh()` once if any item in the burst triggered, then go back to the blocking `recv()`.
   - On disconnect in the middle of a burst, return without refreshing. That only happens at app exit.
   - Constants: `QUIET = 100 ms` (PLAN Phase 4) and `MAX_WAIT = 500 ms`. `MAX_WAIT` bounds the delay when notifications never pause, such as a stream of property changes. A refresh then still comes within 500 ms of the first notification, which keeps Phase 4's "disconnect within 1 s" reachable. If 41's comment shows gaps inside one replug burst longer than 100 ms, keep the constants anyway, and note under `## Comments` that such a burst gives two pushes. That is harmless, because each push is a full list.
4. **Subscription slot.** Managed state `PortWatch(Mutex<Option<Channel<Ports>>>)`, registered with `.manage(PortWatch::default())` in `main()`. It is separate from `Bridge`, so `Bridge`'s layout (21, 22) does not change. Two functions, which take the listing as a closure so tests need no `Bridge`:
   - `fn subscribe(watch: &PortWatch, channel: Channel<Ports>, list: impl FnOnce() -> Result<Ports, String>) -> Result<Ports, String>`. It locks the slot and calls `list()`. On `Ok`, it stores `channel`, replacing any earlier one, and returns the list as the snapshot. On `Err`, it returns the error and leaves the slot as it was.
   - `fn push(watch: &PortWatch, list: impl FnOnce() -> Result<Ports, String>)`. It locks the slot. If the slot is empty, it returns without calling `list`: with no subscriber, nothing is listed, so a notification at startup never creates 22's enumerator before the page asks for ports. Otherwise it calls `list()` and sends the result with `channel.send(ports)`. If listing fails, it logs `log::warn!` and keeps the channel. If the send fails, it logs `log::warn!` and empties the slot.
   - Both functions hold the slot lock while they list and send. So a push on a channel always comes after that channel's snapshot, and its list is the same age or newer (47 relies on this). Lock order: slot, then the enumerator lock inside `list_ports`, then 39's cleanup locks. No code takes the slot lock while it holds any of those.
5. **Command.** `#[tauri::command] fn midi_watch_ports(bridge: State<Bridge>, watch: State<PortWatch>, on_ports: Channel<Ports>) -> Result<Ports, String>` calls `subscribe(&watch, on_ports, || list_ports(&bridge))`. Add it to `tauri::generate_handler!`. The page calls it as `invoke("midi_watch_ports", { onPorts: channel })`, which is the contract in 47. Every channel message is a full list in the `midi_ports` shape, never a delta. A page reload makes a new call with a new channel, which replaces the old one. Write this contract as the doc comment on `midi_watch_ports`. `capabilities/default.json` does not change, because the `midi_*` commands are app commands.
6. **Wiring.** In 34's `start`, move a clone of `app.handle()` into the `coremidi-notify` thread. Replace that thread's per-item loop with `coalesce(&rx, QUIET, MAX_WAIT, on_item, refresh)`:
   - `on_item` does what the loop body does today: it builds the `Event` with `describe`, logs 34's `event_line` and `ports_line` unchanged (41 and 57 grep them), and returns `triggers(&event)`.
   - `refresh` gets `State<Bridge>` and `State<PortWatch>` from the handle (`tauri::Manager`) and calls `push(&watch, || list_ports(&bridge))`. It logs one `log::info!` line, for example `port watcher pushed inputs=<n> outputs=<n>` or `port watcher refresh skipped: no subscriber`.
   - This adds no CoreMIDI or midir client. The watcher lists ports only through `list_ports`.

Test first: a `#[cfg(test)]` module in `port_watcher.rs`. Write the tests, then see them fail against stubs (a `coalesce` that returns at once, and a `push` that does nothing). No test creates a CoreMIDI client or calls a CoreMIDI function (02's rule for the CI runner).
- Coalescing, with a real `std::sync::mpsc` channel. `on_item` and `refresh` record into one shared log, for example a `RefCell<Vec<&str>>`. Use `quiet = 50 ms` and `max_wait = 150 ms`, and feed items as `bool` (triggers or not), so `on_item` just returns the item.
  - Burst: send three triggering items back to back. A sender thread then waits 300 ms, sends one more, waits 300 ms, and drops the sender. The log is exactly `item, item, item, refresh, item, refresh`, and `coalesce` returns.
  - No trigger: two non-triggering items, a 300 ms wait, then drop. The log has no `refresh`.
  - Cap: a sender thread sends a triggering item every 10 ms for 400 ms, then drops the sender. At least two `refresh` entries appear before the last `item`. Without the cap there would be none.
- `triggers`: a table test over one value of each `Event` variant, built from plain values as 34's tests do. Exactly the four kinds above return true.
- Subscription slot. Build channels in Rust with `tauri::ipc::Channel::new(|body| ..)`, which needs no webview. The closure records each `InvokeResponseBody` and parses it with `body.deserialize::<serde_json::Value>()`:
  - `push` on an empty slot does not call `list` (the closure sets a flag).
  - `subscribe` returns the snapshot. A later `push` sends exactly one message, `{"inputs":[{"id":"1","name":"EP-133"}],"outputs":[]}`.
  - A second `subscribe` with channel B replaces A. A later `push` reaches B only.
  - `subscribe` with a failing `list` returns its `Err` and stores nothing. A later `push` does not call `list`.
  - A channel whose closure returns `Err(tauri::Error::FailedToReceiveMessage)` empties the slot on `push`. The next `push` does not call `list`.
  - A failing `list` in `push` keeps the channel. The next `push` with a working `list` delivers.

Commands, from the repo root: `cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml port_watcher`, `cargo test --locked --workspace --manifest-path apps/desktop/src-tauri/Cargo.toml` (02's CI command) and `cargo build --locked --manifest-path apps/desktop/src-tauri/Cargo.toml`. Once 36 has landed, `build.rs` needs `apps/desktop/dist/polyfill.js`. If it is missing, run `pnpm --filter @ep133/desktop build:polyfill` first.

Check by hand (no EP-133 needed). Run `pnpm tauri dev` from `apps/desktop` and leave the window on the connect screen. In Audio MIDI Setup, choose Window → Show MIDI Studio, double-click "IAC Driver", and flip "Device is online" twice, 5 s apart. Until 53 wires the push source, nothing subscribes. So each flip gives 34's `coremidi #` lines followed by one `port watcher refresh skipped: no subscriber` line, and no new 22 client-creation line. Paste these lines under `## Comments`. The pushed path on the device is checked by 53 and 57.

Out of scope:
- The page side: the push port source and its tests (47), wiring the bootstrap to it, and removing the poll or `midi_ports` (53).
- Any change to `list_ports`, `midi_ports`, `Bridge` or 39's cleanup.
- Skipping a push when the list is unchanged. 15's `applyPortList` ignores an unchanged list.
- A dedicated run-loop thread for the notification client (41's open question).
- Any change to `polyfill.js`, `apps/desktop/src/` or `apps/studio/`.

**Blocked by:**

- [22: Stop leaking CoreMIDI clients when listing ports; count client creations](22-coremidi-enumerator-leak.md)
- [41: R3 run: do CoreMIDI notifications arrive next to midir?](41-r3-hardware-run.md)

**Unblocks:** 53

**Parallel notes:**
- Built beside 47 against the `midi_watch_ports` contract above. 47 states the same contract. If either side has to change the command name, the argument key or the payload shape, update both tickets.
- Edits 34's `midi_notifications.rs` (the `coremidi-notify` thread) and `main.rs` (`mod`, `.manage`, `generate_handler!`). `main.rs` is shared with 21, 39, 50 and 53. Whichever lands second rebases.
- 39 is not a blocker. Its cleanup sits inside `list_ports`, so the watcher gets it whichever lands first.

## Acceptance criteria

- [ ] The gate was read. Either this file is `wontfix` with a `Closed at gate: R3 no-go — evidence: …` comment and nothing was built, or the items below hold.
- [ ] `cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml port_watcher` runs the coalescing, `triggers` and subscription-slot tests above, and they pass. They were written first and seen failing against the stubs. No test creates a CoreMIDI client or calls `describe`, `current_ports` or any `coremidi` function.
- [ ] `cargo test --locked --workspace --manifest-path apps/desktop/src-tauri/Cargo.toml` and `cargo build --locked --manifest-path apps/desktop/src-tauri/Cargo.toml` pass. `git diff main -- apps/desktop/src-tauri/Cargo.toml apps/desktop/src-tauri/Cargo.lock` is empty.
- [ ] `triggers` matches every `Event` variant with no `_` arm.
- [ ] `midi_watch_ports` is in `generate_handler!`, takes `on_ports: Channel<Ports>` and returns `Result<Ports, String>`. Its doc comment states the contract: the argument key `onPorts`, the snapshot, full lists on every push, a push never older than the snapshot, and replacement on a new call.
- [ ] `grep -nE 'MidiInput::new|MidiOutput::new|Client::new' apps/desktop/src-tauri/src/port_watcher.rs` prints nothing, and the module lists ports only through `list_ports`.
- [ ] The manual IAC run is pasted under `## Comments`: one `port watcher refresh skipped: no subscriber` line per flip, after that flip's `coremidi #` lines, and no new 22 client-creation line after the startup `enumerator` lines.
- [ ] `git diff --stat main` shows no change to `apps/desktop/src-tauri/polyfill.js`, `apps/desktop/src/` or `apps/studio/`.
