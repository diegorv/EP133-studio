# 21: Move the scheduler and clock mapping into a bridge-core with no Tauri or midir dependency

**Status:** done

**Kind:** task · **Size:** M · **Wave:** 3 · **Plan refs:** Phase 2, D7, D8

**What to build:**

The Phase 2 Rust prefactor, plus two bug fixes. Today the scheduled-send queue, the timestamp mapping and the timing stats all live in `apps/desktop/src-tauri/src/main.rs`, tangled with midir and Tauri, and the crate has no tests.

Where the code goes:
- A new library crate at `apps/desktop/src-tauri/bridge-core/` (package `bridge-core`, `version = "0.0.0"`, `edition = "2021"`, `publish = false`). Its only dependency is `serde` with `derive`, which is already in the lock. No `build.rs`.
- The app crate depends on it with `bridge-core = { path = "bridge-core" }`. A path dependency inside the workspace directory is a member automatically, so keep the empty `[workspace]` table as it is. `cargo test --workspace` then runs bridge-core's tests too, which is the step 02 puts in CI.
- It is a crate and not a module of the app crate for two reasons. `cargo test -p bridge-core` builds neither tauri-build nor the app's `build.rs`, so it does not need the polyfill file 36's guard checks for. And the no-tauri, no-midir rule is enforced by the compiler instead of by review. Write this as a short comment above the dependency in `src-tauri/Cargo.toml`.
- Commit the updated `src-tauri/Cargo.lock`. The only changes are the new `bridge-core` entry and the app package's dependency on it. No dependency version moves.

What moves into bridge-core. The names below are suggestions; 33, 39, 46, 50 and 55 build on these pieces.
- `OutMessage`, `Lateness` and `Stats`, with their serde attributes unchanged, so the JSON the polyfill sends and the JSON `midi_stats` returns keep the same shape.
- A clock-mapping function, for example `deadline(at_ms: f64, now_ms: f64, now: Instant) -> Result<Instant, String>`. It replaces the `Duration::from_secs_f64` and `now + Duration` lines in `midi_send`. It uses `Duration::try_from_secs_f64` and `Instant::checked_add`. An out-of-range value, NaN or infinity returns an error and does not panic. `at_ms <= now_ms` still means "send now", as today. Do not change the time base: `now_ms` stays the epoch `SystemTime` value from `epoch_ms` in `main.rs`. 46 changes the time base later.
- A `Sink` trait, for example `fn send(&mut self, id: &str, bytes: &[u8]) -> Result<(), String>`. `main.rs` implements it with a newtype over the open-connection map (the orphan rule forbids implementing it on `HashMap` directly). An unknown id returns `Err("MIDI output is not open")`, the error `midi_send` returns today.
- A scheduler struct that owns the heap, the sequence counter and `Stats`:
  - entries are ordered by deadline, then by sequence number. Use a struct with an explicit `Ord` instead of the POC's `(Instant, u64, String, Vec<u8>)` tuple;
  - `clear(id)` drops only that output's queued entries. Both the `clear` message and `midi_close_output` call it, and 39 reuses it for vanished ports;
  - `drain_due(now, sink)` sends every entry whose deadline is at or before `now`, in order, and records each one's lateness in `stats.scheduled`, as `run_scheduler` does today. Sink errors are ignored here, as today (50 reports them);
  - `next_deadline()` returns the head's deadline, for the scheduler thread's wait;
  - `send_batch(messages, now, now_ms, sink) -> Result<(), String>`: the loop body of `midi_send`. It handles each message in order (clear, immediate send, or queue), keeps going after an error, and returns the first error, as today.

What stays in `main.rs`: the Tauri commands, the midir connections, `SharedOutputs` with its `Mutex` and `Condvar`, `epoch_ms`, the IPC lateness measurement from `sent_ms`, `run_scheduler` and the closure that spawns the scheduler thread. `Outputs` keeps the open-connection map and gains the scheduler struct in place of `queue`, `next` and `stats`. `Bridge` does not change. `run_scheduler` keeps its loop: take `now`, then wait on the condvar while the queue is empty, call `drain_due` when the head is due, or `wait_timeout` until the head's deadline.

Bug fixes. These are behaviour changes, so write each test first and see it fail against the moved code before fixing it:
1. Due entries are sent before a new batch. `midi_send` holds the outputs lock and sends an immediate message at once, while an already-due queued entry waits for the scheduler thread to get the lock. A due note-off can then go out after a newer note-on. Fix: `send_batch` calls `drain_due(now)` once, at the start, before it looks at any message of the batch (a clear included). A scheduler with no delay would already have sent those entries, and CoreMIDI could not have taken them back either. Entries not yet due stay queued, behind the new immediate sends.
2. No panic on a bad timestamp. Today a huge `atMs` (`1e308` is valid JSON) makes `Duration::from_secs_f64` or the `Instant` addition panic while the outputs lock is held. That poisons the lock, so every later command panics on `lock().unwrap()`. With `deadline` returning an error, `send_batch` skips that message, records the error and goes on with the batch. In the same way, `Lateness::add` uses saturating adds. Today a huge negative `sentMs` turns into a `u64::MAX` IPC sample, and the next `total_us +=` overflows, which panics in debug builds (`tauri dev`, `cargo test`).

Out of scope: the lateness histogram (33), QoS on the scheduler thread (58), the monotonic clock offset and the wire rename (46), per-port failure reporting (50), the wait-decision function and the spin (55), and closing vanished ports (39). The port diff is not Rust; it lives in the TS factory. `polyfill.js`, the command names and their arguments do not change. Pattern playback on the device is checked in 43.

**Blocked by:**

- [11: Final name and permanent identifier, one-command dev loop, README](11-desktop-identity-dev-loop.md)

**Unblocks:** 31, 33, 39, 43, 46

**Parallel notes:** 11 is a rebase-order dependency, not a functional one: it renames the package, rewrites `Cargo.lock` and edits strings in `main.rs`. After that, this ticket is the biggest change to `main.rs`, `Cargo.toml` and `Cargo.lock`. Those files are shared with 22 (a field on `Bridge`), 23, 24 and 25 (setup and plugins), 34 (setup and Cargo files), 31 (`midi_send`) and 58 (the scheduler spawn closure, which stays in `main.rs`). Whichever lands second rebases. 33, 39, 46, 50 and 55 build on bridge-core.

## Acceptance criteria

- [x] `cargo test --locked -p bridge-core --manifest-path apps/desktop/src-tauri/Cargo.toml` passes. Its tests use a fake sink that records `(id, bytes)` in order, and an injected `now` (an `Instant` base plus `Duration` offsets). They cover:
  - entries drained in deadline order, and in sequence order when deadlines are equal;
  - `clear("a")` dropping all of `a`'s entries and none of `b`'s;
  - a batch with an immediate send to `a`, arriving after a queued entry for `a` is due: the sink gets the queued entry first, and an entry that is not yet due stays queued;
  - `deadline` returning `Err` without panicking for `at_ms = 1e308`, `now_ms + 1e22` (the `Duration` fits but the `Instant` addition overflows), NaN and `f64::INFINITY`, and returning `now + 500 ms` for `now_ms + 500`;
  - a batch with one out-of-range message: `send_batch` returns `Err`, the other messages of the batch are still sent or queued, and a later batch works;
  - `Lateness::add(u64::MAX)` followed by another `add` without a panic.
- [x] `cargo tree --manifest-path apps/desktop/src-tauri/Cargo.toml -p bridge-core | grep -iE 'tauri|midir'` prints nothing
- [x] `cargo test --locked --workspace --manifest-path apps/desktop/src-tauri/Cargo.toml` (02's CI command) passes and lists the bridge-core tests
- [x] `cargo build --locked --manifest-path apps/desktop/src-tauri/Cargo.toml` passes, and `git diff main -- apps/desktop/src-tauri/polyfill.js` is empty
- [x] `main.rs` no longer has `BinaryHeap`, `Duration::from_secs_f64` or `outputs.next` (grep)

## Comments

Verified with `CARGO_TARGET_DIR` set: bridge-core's 8 tests pass alone and from `cargo test --locked --workspace`, the desktop crate builds with no warnings, the lockfile only gained the `bridge-core` package and dependency line, and the polyfill, command names and JSON shapes are untouched. The `cargo tree ... | grep` line matches only the root line's own `src-tauri` path on this checkout; the actual tree is bridge-core -> serde only. The workflow file is untouched by this branch (local main had moved ahead with 14 when the check ran). The running app and playback on the device were not exercised; that is 43.
