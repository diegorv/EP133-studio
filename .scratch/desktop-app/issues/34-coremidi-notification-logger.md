# 34: R3 step: a CoreMIDI notification client that only logs

**Status:** done

**Kind:** task · **Size:** S · **Wave:** 4 · **Plan refs:** Phase 4, R3, D6

**What to build:**

The first Phase 4 step (R3: "notifications only, logged, before the poll is removed"). It produces the log that 41 reads on the hardware. The one-second poll and 22's enumerator stay as they are. Nothing is pushed to the page.

Facts this builds on (checked in the locked crates):
- `apps/desktop/src-tauri/Cargo.lock` has one `coremidi`, 0.9.2, pulled in by midir 0.11.2 (`coremidi = "0.9.0"` under midir's macOS target table).
- coremidi 0.9.2: `Client::new_with_notifications(name, callback)` takes a `NotifyCallback`. Use `NotifyCallback::by_ownership(move |n: Notification| ..)`, because `Notification` is not `Clone`. The callback must be `Send + 'static`. `Drop for Client` is commented out in 0.9.2, so a client is never disposed.
- `coremidi::Notification` has seven variants and is not `#[non_exhaustive]`: `SetupChanged`, `ObjectAdded(AddedRemovedInfo)`, `ObjectRemoved(AddedRemovedInfo)`, `PropertyChanged(PropertyChangedInfo)`, `ThruConnectionsChanged`, `SerialPortOwnerChanged`, `IoError(IoErrorInfo)`. Its object types (`AnyObject`, `Device`, `Source`) have `pub(crate)` constructors, so tests cannot build one.
- Threads: Apple's `MIDIServices.h` says the `MIDIClientCreateWithBlock` block "is called on a thread chosen by the implementation". The coremidi crate docs say the run loop that was current at creation. Either way, the callback only timestamps the notification and sends it on a channel.
- [midir#78](https://github.com/Boddlnagg/midir/issues/78): notifications can be lost when a client without notifications, such as midir's, is created first in the process. So this client comes before any midir client.
- Tauri 2.13 runs the `.setup()` closure on the main thread when the event loop reports `Ready`, so the main run loop is running. midir clients are only created by the `midi_*` commands, which only the page can call, and the page exists only after `.setup()` builds the window.
- midir's CoreMIDI backend reads the global lists without a client: an input `id()` is `Source::unique_id().unwrap_or(0).to_string()`, and `port_name` is `display_name()`. Outputs do the same with `Destinations`. So the logger can list ports through `coremidi::Sources` and `coremidi::Destinations` with the same ids and names as `midi_ports`, and create no client.
- tauri-plugin-log's default line stamp (25) has one-second resolution. Burst timing needs its own millisecond field.

Changes:
1. **Dependency.** Run `cargo add coremidi@0.9 --manifest-path apps/desktop/src-tauri/Cargo.toml`. Use plain `[dependencies]`: PLAN.md says macOS only, and a target table would need `cfg` gates in the code for no gain. The lock keeps one coremidi 0.9.2; it only gains `coremidi` in the root package's dependency list.
2. **Module.** A new module `apps/desktop/src-tauri/src/midi_notifications.rs` (`mod midi_notifications;` in `main.rs`). The names below are suggestions.
   - Plain types with no coremidi in them: `ObjectDesc { kind: &'static str, id: Option<u32>, name: Option<String> }`, and an `Event` enum with one variant per `Notification` variant. Added and removed carry `parent` and `child`, property-changed carries `object` and `property`, and IO error carries `device` and `code: i32`.
   - `fn describe(n: &Notification) -> Event` reads CoreMIDI: `unique_id()` and `display_name()` through `AsRef<Object>` on `AnyObject`, and the kind from the `AnyObject` variant (`device`, `entity`, `source`, `destination`, `external-device`, `external-entity`, `external-source`, `external-destination`, `other`). Match every variant with no `_` arm, so a new coremidi variant fails the build. A removed object may have no readable properties; that gives `None`.
   - `fn current_ports() -> (Vec<(u32, String)>, Vec<(u32, String)>)` reads `Sources` (inputs) and `Destinations` (outputs) with `unique_id().unwrap_or(0)` and `display_name().unwrap_or_default()`, as midir does.
   - Pure line builders, unit-tested: `fn event_line(seq: u64, t: Duration, dt: Option<Duration>, event: &Event) -> String` and `fn ports_line(seq: u64, inputs: &[(u32, String)], outputs: &[(u32, String)]) -> String`. The format, which 41 greps:
     - `coremidi #3 t=1520.4ms dt=12.0ms object-removed child=source id=12345 name="EP-133" parent=entity id=? name=?`
     - `t` is the time since the client was created and `dt` the gap since the previous notification, both in milliseconds with one decimal. The first notification has `dt=-`.
     - Kind words: `setup-changed`, `object-added`, `object-removed`, `property-changed` (then `object=… property=<name>`), `thru-connections-changed`, `serial-port-owner-changed` and `io-error` (then `device=… code=<OSStatus>`). An unknown id or name prints `?`.
     - `coremidi #3 ports inputs=[12345 "EP-133", 678 "IAC Bus 1"] outputs=[]`.
   - `pub fn start(app: &tauri::App)`:
     - Create an `mpsc` channel and take `start = Instant::now()`.
     - Call `Client::new_with_notifications(CLIENT, ..)`, reusing `main.rs`'s `CLIENT` constant. The callback sends `(Instant::now(), notification)` and ignores a send error.
     - On success, `app.manage(NotificationClient(client))`, so the client lives as long as the app and 48 can find it, and `log::info!("coremidi notification client created")`. On error, `log::error!` with the `OSStatus`; the app keeps running on the poll.
     - Either way, set a `static STARTED: AtomicBool` afterwards, read by `pub fn started() -> bool`.
     - Spawn a thread named `coremidi-notify`. For each received item it logs `event_line` and then `ports_line` with `log::info!`, numbering items from 1. This thread holds no lock, so logging there is fine (25 keeps logging out of the scheduler thread only).
3. **Setup.** In the `.setup()` closure in `main.rs`, call `midi_notifications::start(app)` before the window is built: after 25's startup line, before `WebviewWindowBuilder`. Add a short comment there on why: midir#78, and the main run loop.
4. **Ordering check.** In 22's two counting helpers (the only places that call `MidiInput::new` and `MidiOutput::new`), if `midi_notifications::started()` is false, `log::error!("midir client created before the CoreMIDI notification client (midir#78)")` and then `debug_assert!` it. Put it in the helpers, not in 22's generic create-if-`None` function, so 22's fake-factory test is unaffected.

Test first: a `#[cfg(test)]` module in `midi_notifications.rs`. It checks the exact `event_line` text for:
- a first `setup-changed` (`dt=-`);
- an `object-removed` whose child has no name and no id;
- a `property-changed`;
- an `io-error`.

It also checks `ports_line` with one input and no outputs. The test uses plain values only: it calls neither `describe`, `current_ports`, `Sources` nor any `Client` (02's no-CoreMIDI-on-CI rule). It fails first because the functions do not exist.

Out of scope:
- Debounce, re-enumeration and pushing ports to the page (48).
- Removing the poll (53).
- Any `polyfill.js` change.
- A dedicated run-loop thread. Try it only if 41 finds no notifications on the main thread.
- Checking that notifications arrive on IAC toggles and replugs (41; needs the device and Audio MIDI Setup).

**Blocked by:**

- [22: Stop leaking CoreMIDI clients when listing ports; count client creations](22-coremidi-enumerator-leak.md)
- [25: Production log file through tauri-plugin-log, with a log path for page lines](25-production-log-plugin.md)

**Unblocks:** 41

**Parallel notes:** The `.setup()` closure in `main.rs`, `Cargo.toml` and the src-tauri `Cargo.lock` are shared with 21, 23, 24 and 33 (33 adds a thread in `.setup()`). 39 edits 22's `list_ports` next to the helpers this ticket touches. Whichever lands second rebases. 48 builds on the managed `NotificationClient`.

## Acceptance criteria

- [x] `cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml midi_notifications` runs the line-format test and passes. The test creates no CoreMIDI client and calls no CoreMIDI function
- [x] `cargo build --manifest-path apps/desktop/src-tauri/Cargo.toml` passes. `grep -c 'name = "coremidi"' apps/desktop/src-tauri/Cargo.lock` prints `1`, and `cargo tree --manifest-path apps/desktop/src-tauri/Cargo.toml -i coremidi` shows 0.9.2 used by both midir and the app crate. The `Cargo.lock` diff only adds `coremidi` to the root package's dependencies
- [x] `describe` matches all seven `Notification` variants with no `_` arm
- [x] Both counting helpers from 22 log an error and `debug_assert!` when `midi_notifications::started()` is false
- [x] `pnpm tauri dev` from `apps/desktop`, left on the connect screen: in `$HOME/Library/Logs/com.diegorv.koko.133studio/koko.133studio.log`, this run's `coremidi notification client created` line comes before its first "enumerator" client-creation line from 22, and there is no assertion panic. Lines from the `coremidi-notify` thread need a MIDI change, which 41 makes

## Comments

Implementation: `apps/desktop/src-tauri/src/midi_notifications.rs`, plus `check_notification_client_first()` in both `new_input`/`new_output` and the `start(app)` call in `.setup()` before `WebviewWindowBuilder`.

### API check against coremidi 0.9.2 source

Checked `~/.cargo/registry/src/*/coremidi-0.9.2/src/{client,notifications,any_object,object}.rs` and the `Sources`/`Destinations` iterators. Everything the ticket states matches: `new_with_notifications`, `NotifyCallback::by_ownership`, the seven `Notification` variants, the nine `AnyObject` variants (each `as_ref()` yields an `Object` for `unique_id`/`display_name`), and `Drop for Client` commented out at `client.rs:340`. One nuance, no behaviour change: the signature is `new_with_notifications<F: Into<NotifyCallback>>`, so passing a `NotifyCallback` uses the identity `From` impl rather than the parameter being typed as `NotifyCallback`.

### Verification

Test-first: the first run of `cargo test ... midi_notifications` failed to compile with `E0432` (no `event_line`, `ports_line`, `Event`, `ObjectDesc`), then the implementation made the five tests pass. The tests build `Event`/`ObjectDesc` values directly and call neither `describe`, `current_ports`, `Sources` nor `Client`.

Mutation check: changing `event_line`'s first-notification branch from `dt=-` to `dt=none` made `a_first_setup_change_prints_no_gap` fail (`left: "... dt=none setup-changed"`), then it was restored.

Ordering check can fire: a temporary `#[should_panic(expected = "midir client created before")]` test calling `check_notification_client_first()` with `STARTED` still false passed; it created no CoreMIDI client and was removed afterwards.

Commands, all pass:

- `cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml midi_notifications` — 5 passed, 3 filtered.
- `cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml` — 8 passed.
- `cargo build --manifest-path apps/desktop/src-tauri/Cargo.toml` — clean, no warnings.
- `grep -c 'name = "coremidi"' apps/desktop/src-tauri/Cargo.lock` — `1`.
- `cargo tree ... -i coremidi` — `coremidi v0.9.2` under both `ep133-desktop` and `midir v0.11.2`; the lock diff adds only `"coremidi"` to the root package's dependency list.
- `pnpm install --frozen-lockfile`, then `pnpm --filter @ep133/studio build:wasm`, then `pnpm tauri dev` from `apps/desktop`; no EP-133 interaction, no Connect, no permission prompt. Everything started for the run was stopped by PID afterwards; port 5175 is free and `pgrep -fl ep133-desktop` is empty.

This run's log lines (the run began at 21:22:10):

```text
[2026-12-10][21:22:10][ep133_desktop][INFO] koko.133studio 0.0.0 starting, log folder /Users/diegorv/Library/Logs/com.diegorv.koko.133studio
[2026-12-10][21:22:10][ep133_desktop::midi_notifications][INFO] coremidi notification client created
[2026-12-10][21:22:11][page][INFO] webview probe: isSecureContext=true locks=true Worker=function WebAssembly=object nativeWebMidi=false ua=Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)
[2026-12-10][21:22:11][ep133_desktop][INFO] CoreMIDI client created: enumerator (total 1)
[2026-12-10][21:22:11][ep133_desktop][INFO] CoreMIDI client created: enumerator (total 2)
[2026-12-10][21:22:11][ep133_desktop][INFO] CoreMIDI port enumerator created
```

No `panic`, `error`, or `midir client created before` line appears in this run's log. No `coremidi-notify` event lines appear, as expected without a MIDI change (41).

### Paths with no automated test

| path | what happens | exercised? |
| --- | --- | --- |
| client creation fails | `log::error!` with the `OSStatus`, `STARTED` still set, the failed client drops its callback so the receiver closes and the logger thread ends; the app keeps polling | reasoned from `client.rs:84-104`, not exercised |
| channel receiver dropped / callback send fails | the send error is ignored; the callback never blocks on the logger | reasoned |
| a notification arrives while the logger thread is busy | the unbounded `mpsc` queues it; nothing is dropped, only delayed | reasoned |
| `Sources`/`Destinations` empty | prints `inputs=[] outputs=[]`; `ports_line` handles an empty output list in the unit test, an empty input list is the same code path | formatting tested; a live empty system not exercised |
| object has no readable id/name | `unique_id()`/`display_name()` return `None`, so `id=? name=?`; covered at line level by the `object-removed` test, not by calling `describe` | formatting tested; the CoreMIDI read is reasoned |

### Interleavings

- Callback thread vs `coremidi-notify` thread: the callback (run-loop thread chosen by CoreMIDI) only calls `Instant::now()` and sends on the channel. `describe` and `current_ports` run on `coremidi-notify`, which holds no lock shared with the scheduler or commands.
- `start()` vs the first `midi_ports`: `start()` runs in `.setup()` before the window exists, so the page cannot call `midi_ports` first; the log confirms creation at 21:22:10 and the enumerator at 21:22:11.
- `STARTED` set after a failed creation: the midir helpers then do not fire, so a missing notification client falls back to the poll instead of asserting. The flag proves `start()` ran, not that creation succeeded, as specified.
