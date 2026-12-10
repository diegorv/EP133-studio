# 21: Move the scheduler and clock mapping into a bridge-core with no Tauri or midir dependency

**Status:** ready-for-agent

**Kind:** task · **Size:** M · **Wave:** 3 · **Plan refs:** Phase 2, D7, D8

**What to build:**

Phase 2 Rust prefactor, test-first.
- Move the scheduled-send queue and the clock mapping out of the Rust entry module into pure code with no Tauri or midir dependency. Prefer a small crate with no Tauri dependency inside the standalone src-tauri workspace: its `cargo test` then skips tauri-build and the later polyfill guard. Record the choice.
- The queue:
  - orders by deadline, then by sequence number;
  - filters clear and close per output id;
  - takes `now` as a parameter when draining due entries;
  - sends through a sink trait that the entry module implements with midir.
- Fix an ordering bug: entries already due drain before a new immediate send, so a due note-off is never overtaken by a newer note-on.
- Use checked time arithmetic. A huge finite timestamp from JSON then returns an error instead of panicking and poisoning the outputs lock.
- The wire contract and all other behaviour stay the same. The port diff is out of scope; it lives in the TS factory.

**Blocked by:**

- [11: Final name and permanent identifier, one-command dev loop, README](11-desktop-identity-dev-loop.md)

**Unblocks:** 33, 39, 46

**Parallel notes:** The biggest hotspot in the Rust entry module and Cargo files, shared with 22, 23, 24, 25 and 34. 21 owns the layout of the bridge state; 22 adds one field to it, so whichever lands second rebases. 33, 39, 46, 50 and 55 build on it.

## Acceptance criteria

- [ ] cargo tests cover deadline-then-sequence ordering, clear removing only that output's entries, due entries draining before an immediate send, and overflow input returning an error without a panic
- [ ] bridge-core has no tauri or midir dependency (cargo tree)
- [ ] cargo build passes, and the CI src-tauri step runs the bridge-core tests (if 02 has landed). Playback on the device is checked in 43

## Open questions

- bridge-core layout (21): a separate crate inside the standalone src-tauri workspace (faster cargo test, no tauri-build) or plain modules in the app crate?
