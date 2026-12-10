# 22: Stop leaking CoreMIDI clients when listing ports; count client creations

**Status:** done

**Kind:** task · **Size:** XS · **Wave:** 3 · **Plan refs:** D6, Phase 4, R3

**What to build:**

Phase 4 prework and the R3 fallback ("an improved poll"). All Rust changes are in `apps/desktop/src-tauri/src/main.rs`.

The leak today:
- `midi_ports` calls `MidiInput::new(CLIENT)` and `MidiOutput::new(CLIENT)` on every call. In midir 0.11.2 each `new` creates one CoreMIDI client. coremidi 0.9.2 (the version in `apps/desktop/src-tauri/Cargo.lock`) has its `Drop for Client` commented out, so the client is never disposed.
- `polyfill.js` calls `midi_ports` every `POLL_MS` (1000 ms). Its `requestMIDIAccess` starts that timer. The Studio calls `requestMIDIAccess({ sysex: false })` from `refreshMidiPorts` in `apps/studio/src/api/browser-studio-transport.ts`, which `getState` calls. So the poll runs on the connect screen with no device: two leaked clients a second.

Changes:
1. **Enumerator.** Add a field to `Bridge`: `enumerator: Mutex<Option<(MidiInput, MidiOutput)>>`, starting as `None`. It is used only to list ports.
   - Add one function, for example `fn list_ports(bridge: &Bridge) -> Result<Ports, String>`. It locks the field. If the field is `None`, it creates both midir objects and stores them, and logs that the enumerator was created. Then it builds `Ports` with the current mapping code: `port.id()` and `port_name(..).unwrap_or_default()`.
   - If either creation fails, store nothing and return the error, so the next call tries again. Do not cache the error.
   - `midi_ports` takes `bridge: State<Bridge>` and only calls `list_ports`. It keeps its name and its JSON shape (`{ inputs: [{ id, name }], outputs: [...] }`), and `polyfill.js` is not changed.
   - Later tickets hook this one function: 34 asserts the notification client exists when the enumerator is first created, 39 cleans up vanished ids after a refresh, and 48 refreshes through it. So no other code lists ports.
   - midir's CoreMIDI `ports()` reads the global source and destination lists. A long-lived client therefore still sees devices plugged in later.
2. **Created lazily.** Create the enumerator only on the first `list_ports` call, never in `main()`, in `setup` or in `.manage(...)`. The notification client (34) must exist before any midir client ([midir#78](https://github.com/Boddlnagg/midir/issues/78)).
3. **Client counter.** Add two helpers, for example `new_input(purpose)` and `new_output(purpose)`. They are the only places that call `MidiInput::new(CLIENT)` or `MidiOutput::new(CLIENT)`.
   - On each successful creation they increment a `static AtomicU64` and log the running total and the purpose ("enumerator", "open input <id>", "open output <id>") with `log::info!`.
   - Add `log = "0.4"` to `[dependencies]` in `apps/desktop/src-tauri/Cargo.toml`. log 0.4.35 is already in the lock as a transitive dependency, so the lock only gains `log` in the root package's dependency list.
   - Nothing installs a logger yet, so these lines print nowhere until 25 adds tauri-plugin-log. Then they reach the log file with no change here.
4. **Open commands.** `midi_open_input` and `midi_open_output` keep creating their own midir object per open, because midir's `connect` consumes it. They create it through the helpers, so every open shows up in the count. Reusing a client for opens is out of scope.

Test first: put a `#[cfg(test)]` module in `main.rs`, or wherever the lazy-create logic lives, if 21 has already moved code out. Test the lazy-create logic with a fake factory closure and no CoreMIDI. Tests must not create CoreMIDI clients on the CI runner (02). The test proves that two calls create once, and that a failed creation is not cached and the next call creates. To keep it testable, write the create-if-`None` step as a small generic function over the slot and a factory closure, and call it from `list_ports`.

To check by hand (no device needed):
- While checking, add an `eprintln!` next to the `log::info!` in the helpers. It is temporary and is not committed.
- Run `pnpm tauri dev` from `apps/desktop` (11's one-command loop). Leave the window on the connect screen for 60 s and read the terminal.
- Do the same run once on the unchanged code, with an `eprintln!` beside the two `new` calls in `midi_ports`, to see the leak.
- Put both counts in the PR description.

Out of scope:
- Installing a logger (25).
- The notification client (34).
- Removing the poll (53).
- Reusing clients for opens.
- Any `polyfill.js` change.

**Blocked by:**

- [11: Final name and permanent identifier, one-command dev loop, README](11-desktop-identity-dev-loop.md)

**Unblocks:** 34, 39, 48

**Parallel notes:**
- The Rust entry module and `Cargo.toml` are shared with 21, 23, 24, 25 and 34.
- 21 owns the layout of `Bridge`, and this ticket adds one field to it. Whichever lands second rebases. The enumerator stays in the app crate, because 21's bridge-core has no midir dependency.
- 25 is not a blocker. Until it lands, the count is read through the temporary `eprintln!`.

## Acceptance criteria

- [x] `cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml` runs the new test: two calls create once, and a failed creation is not cached and the next call creates. The test creates no CoreMIDI client.
- [x] Manual 60 s idle run in `pnpm tauri dev` on the connect screen, with the temporary `eprintln!`. Before the change, the count climbs by about two a second. After it, the first port-list call creates the enumerator (count 2: one input, one output), and the count stays the same for the rest of the 60 s. Both runs are recorded in the PR, and the `eprintln!` is not committed.
- [x] `grep -rn "MidiInput::new\|MidiOutput::new" apps/desktop/src-tauri/src` matches only the two counting helpers.
- [x] No midir object is created in `main()`, `setup` or `.manage(...)`. In the manual run, the first "enumerator" creation line appears only after the page has loaded.
- [x] `midi_ports` keeps its name and JSON shape, ids are still midir's `port.id()` strings, and `git diff` shows no change to `apps/desktop/src-tauri/polyfill.js`.
- [x] `cargo build --manifest-path apps/desktop/src-tauri/Cargo.toml` passes. The `Cargo.lock` diff only adds `log` to the root package's dependencies.

## Comments

Implemented on branch `t3/fix-coremidi-enumerator-leak` in the ticket 22 worktree.

Test first: the two tests referenced `get_or_create` before it existed, so `cargo test` failed with `error[E0432]: unresolved import super::get_or_create`. After the implementation both pass, with the 8 `bridge-core` tests, under `cargo test --locked --workspace --manifest-path apps/desktop/src-tauri/Cargo.toml`. The tests use a `u32` slot and a counting factory closure; nothing in the test module names `MidiInput::new` or `MidiOutput::new`.

Manual runs, each `pnpm tauri dev` from `apps/desktop` with `KOII_WASM_BINDGEN` set and a temporary `eprintln!`, left on the connect screen for 60 s, then stopped by PID:

- Run 1, unchanged code, `eprintln!` beside the two `new` calls in `midi_ports`: 94 lines in 60 s (47 port-list calls, two lines each), climbing steadily. The rate is about 1.6 lines/s rather than 2 because the 1 s interval waits for the previous async refresh.
- Run 2, after the change, `eprintln!` beside the `log::info!` in the counting helpers: the first port-list call created the enumerator (2 lines, total 1 and 2) and 0 further lines appeared in 60 s; the running total stayed at 2. The two lines appear after the app starts and the page loads (after `Running .../ep133-desktop`), not at start-up.

`midi_ports` returned one input and one output, both named `EP-133`, in both runs. The Mac reported the same one source and one destination through a read-only CoreMIDI probe, so the long-lived enumerator still lists the global lists.

Not verified: a device plugged in after the enumerator was created (the only device present was already connected before the run), and the `log::info!` output itself (nothing installs a logger yet, as the ticket says).

The `enumerator` mutex is held by `list_ports` for the whole call: the lazy create on the first call, then `ports()` for inputs and outputs plus their `port_name` lookups on every call. It takes no other lock and waits on nothing else while holding it.
