# 33: Lateness histogram in bridge-core, logged from Rust

**Status:** done

**Kind:** task · **Size:** S · **Wave:** 4 · **Plan refs:** D7, Phase 2, Phase 7

**What to build:**

D7's "record a lateness histogram in the log" and Phase 2's "a lateness histogram in `midi_stats`". This produces the p50, p99 and max that 52 records and that the Phase 7 gate (p99 above 3 ms) reads. QoS on the scheduler thread is 58.

The POC cannot give a percentile. `Lateness` in `apps/desktop/src-tauri/src/main.rs` keeps only `count`, `total_us` and `max_us`. `midi_stats` empties it with `mem::take` on every call, and the polyfill calls it every 5 s. Immediate-path sends whose deadline has already passed are never recorded. After 21, `Lateness`, `Stats` and the scheduler struct (`drain_due`, `send_batch`) live in the `bridge-core` crate at `apps/desktop/src-tauri/bridge-core/`. `main.rs` keeps `midi_send` (with the IPC measurement), `midi_stats`, `run_scheduler` and the thread spawns. Use the names 21 actually landed.

1. **Histogram type, in bridge-core.** It replaces `Lateness`. Input is microseconds as `u64`.
   - Bucket upper edges in µs: `250, 500, 1_000, 2_000, 3_000, 5_000, 10_000, 20_000`, plus an overflow bucket. A bucket holds `previous edge < v <= edge`: the first holds `v <= 250`, the overflow holds `v > 20_000`. Upper-inclusive edges make "p99 = 3 ms" mean that 99% of samples were at most 3 ms.
   - Next to the buckets: `count`, a saturating `total_us` (so a mean exists and compares with the POC's average) and an exact `max_us`. Keep 21's no-panic test for `u64::MAX` samples, moved onto this type.
   - Percentile `q` (p50 = 0.5, p99 = 0.99): rank `r = max(1, ceil(q × count))`. Take the first bucket whose cumulative count reaches `r`. The value is that bucket's upper edge, or `max_us` for the overflow bucket, and never more than `max_us`. With `count = 0` there is no percentile (`None`).
2. **Series.** Each one has a stable name. 52, 55, 56 and the checklist's HC-33 use these names.
   - `wake`: deadline to the `now` that `drain_due` receives. In `run_scheduler` that is the `now` taken at the top of the loop, after the condvar wait returns. The POC's `late` measured the same thing, so this series compares with POC_REPORT.md's "2–4 ms average, about 5.0 ms max per 5 s window". It replaces `stats.scheduled`.
   - `send`: deadline to just before each `Sink::send` call in `drain_due`, on a fresh clock read per entry. It differs from `wake` for entries after the first in a burst, such as a chord. Give `drain_due` an injected clock for this, for example `clock: &mut impl FnMut() -> Instant`. `run_scheduler` and `midi_send` pass `Instant::now`. Both series also cover entries that `send_batch` drains at the start of a batch (21's fix).
   - `late_on_arrival`: in `send_batch`, a message with `at_ms = Some(at)` that takes the immediate path because `at <= now_ms` records `now_ms - at`, converted to µs. Messages with no `at_ms` record nothing. These are pad previews (`browser-transport.ts`, the untimed note-on) and the Worker's SysEx file jobs. If they were recorded, every file-protocol send would land in the series at 0 ms. `clear` messages and queued messages record nothing here either. The series catches the sequencer's clamped notes: `tickScheduler` in `apps/studio/src/api/browser-studio-transport.ts` sends `Math.max(nowPerf, passStartPerfMs + evOffsetMs)`, so a note already due when the tick runs, typically a pass's first notes, arrives in Rust in the past.
   - `ipc`: the existing page-to-Rust one-way stat that `midi_send` in `main.rs` computes from `sent_ms`. It keeps its measurement (46 changes it later), on the new type.
3. **Window and session.** Each series has a per-window histogram and a cumulative per-session one. Every sample goes into both. Make "roll" a bridge-core method: it returns the window's histograms and resets them, and leaves the session untouched. Nothing else resets either one.
4. **`midi_stats`.** It becomes a non-destructive snapshot: `{ window, session }`, each with `wake`, `send`, `lateOnArrival` and `ipc`. Each series has `count`, `totalUs`, `maxUs`, `p50Us`, `p99Us` (null when empty) and `buckets` (nine counts, overflow last), in the camelCase serde style of the existing structs. No `mem::take`. After 36 nothing in the app calls it; it stays as a devtools readout (`window.__TAURI__.core.invoke("midi_stats")` while `withGlobalTauri` is on).
5. **Summary line, in bridge-core.** Add a pure function that formats one snapshot as one line per scope:
   `lateness window wake n=<count> mean=<ms> p50=<ms> p99=<ms> max=<ms> | send ... | late_on_arrival ... | ipc ...`, and the same with `session`. Milliseconds have two decimals, as in the POC's `bridge 5s:` line. An empty series prints `<name> n=0`.
6. **Stats thread, in `main.rs`.** Spawn a thread named `midi-stats` from the `.setup()` closure; 25's logger is installed by then, and `main()`'s spawn closure stays 58's. Every 5 s, the POC's `STATS_MS`, so window figures compare with the POC's 5 s windows:
   - lock the outputs mutex, roll the window and copy the session, then drop the lock. Formatting and `log` calls happen after the lock is released;
   - if the rolled window has no sample in any series, log nothing, so an idle app writes no lines;
   - otherwise log the window line and the session line with `log::info!(target: "timing", ...)`.
   `run_scheduler` still calls no `log` macro (25's rule). The scheduler thread only records samples.
7. **POC polyfill consumer.** If `apps/desktop/src-tauri/polyfill.js` still exists (36 not landed), remove the `midi_stats` invoke, `describe` and `lateText` from its `setInterval` block. Keep the page-side `bridge 5s:` counters (batches, messages, bytes, invoke round trip). Rust now logs the lateness, and the old fields no longer exist. If 36 has landed, there is nothing to do: 15's factory never invokes `midi_stats`.
8. **Docs.** In `apps/desktop/README.md`'s "Logs" section (written by 25), add one sentence: `timing` lines carry the lateness window and session summaries every 5 s while MIDI is sent. Name the four series and what each measures.

Test first, in bridge-core, with a fake sink, a fake clock and injected `now`/`now_ms`:
- bucket placement at the edges: `0` and `250` go to the first bucket, `251` to the second, `3_000` to the `2_000 < v <= 3_000` bucket, `3_001` to the next one, `20_000` to the last finite bucket, `20_001` and `u64::MAX` to overflow;
- percentiles: 99 × 800 µs plus 1 × 25 000 µs gives p50 = p99 = 1 000 µs and max = 25 000 µs; 98 × 800 µs plus 2 × 25 000 µs gives p99 = 25 000 µs (overflow reports the max); one 10 µs sample gives p50 = p99 = 10 µs (capped at the max); an empty histogram gives `None`;
- roll: after samples, roll returns them and the window is empty, while the session keeps the count, total and max. Samples after the roll land in both;
- `late_on_arrival`: a message with `at_ms = now_ms - 2.5` is sent and recorded as 2 500 µs in `late_on_arrival` only. A message with `at_ms = None` is sent and recorded in no series. A `clear` and a future message record nothing in `late_on_arrival`;
- `wake` and `send`: two entries due at `base`, drained with `now = base + 3 ms` and a clock that returns `base + 3 ms`, then `base + 3.5 ms`: `wake` holds 3 000 µs twice, `send` holds 3 000 µs and 3 500 µs, and the sink got both entries in order;
- the summary line for a fixed snapshot, compared as a string, including an `n=0` series.

Out of scope: QoS and its toggle (58), the monotonic clock and the wire rename (46), the wait-decision function and the spin (55), per-port send failures (50), the TS factory (15, 36), and recording numbers on the device (52).

**Blocked by:**

- [21: Move the scheduler and clock mapping into a bridge-core with no Tauri or midir dependency](21-bridge-core-split.md)
- [25: Production log file through tauri-plugin-log, with a log path for page lines](25-production-log-plugin.md)

**Unblocks:** 52, 54

**Parallel notes:** bridge-core's scheduler struct (`drain_due`, `send_batch`, the stats) is shared with 39, 46, 50 and 55. 46 is not ordered against this ticket and also edits `send_batch` and the IPC stat. Whichever lands second keeps the `late_on_arrival` and `ipc` series working in the other's units. 58 edits the scheduler spawn closure in `main()`; this ticket only adds a thread in `.setup()`. `polyfill.js` is also edited by 32, which keeps this ticket's version of the stats block, and is deleted by 36.

## Acceptance criteria

- [x] `cargo test --locked -p bridge-core --manifest-path apps/desktop/src-tauri/Cargo.toml` passes with the tests above. The `late_on_arrival` and `send` tests fail when run against 21's `send_batch` and `drain_due`
- [x] `cargo test --locked --workspace --manifest-path apps/desktop/src-tauri/Cargo.toml` passes, and `cargo tree --manifest-path apps/desktop/src-tauri/Cargo.toml -p bridge-core -e normal --prefix none | tail -n +2 | grep -iE '^(tauri|midir|log)( |-)'` prints nothing. `tail -n +2` drops the root line, whose path contains `src-tauri`
- [x] `grep -n 'mem::take' apps/desktop/src-tauri/src/main.rs` prints nothing, and `run_scheduler` has no `log` macro call
- [x] In the stats thread, the outputs lock is held only for the roll and the session copy. No formatting and no `log` call happens while it is held
- [ ] `pnpm tauri dev` from `apps/desktop`, connected through the Studio's connection menu to the EP-133, or to an IAC Driver bus enabled in Audio MIDI Setup when no device is at hand, with a pattern playing for at least 15 s: the log file from 25 gets a `lateness window` and a `lateness session` line every 5 s, naming `wake`, `send`, `late_on_arrival` and `ipc`. With playback stopped, no new `timing` lines appear for 30 s. In the devtools console, `await window.__TAURI__.core.invoke("midi_stats")` returns `window` and `session`, and two calls in a row return the same session count while nothing plays
- [ ] If `polyfill.js` exists: `grep -n 'midi_stats\|lateText' apps/desktop/src-tauri/polyfill.js` prints nothing, and the `bridge 5s:` line still appears in the log while playing
- [x] The README "Logs" section describes the `timing` lines and the four series

## Comments

Review notes from the earlier passes, recorded for ticket 52 (it reads the `send` p99):

- `drain_due` used to measure every entry of one call against a single `now`, so a burst under-reported its later entries. The new `send` series fixes that with a fresh clock read per entry (`clock: &mut impl FnMut() -> Instant` passed by `run_scheduler` and `midi_send` as `Instant::now`). `wake` keeps the single `now` of the drain by design, because it is the scheduler thread's wake time and so compares with the POC's `late`.
- Entries drained by the leading drain in `send_batch` (21's ordering fix) were counted in `stats.scheduled`. In the new series they are counted in both `wake` and `send`, per the ticket; `a_batch_leading_drain_records_wake_and_send` pins that.

What this pass verified:

- `cargo test --locked -p bridge-core`: 19 passed. Fail-first was seen as a compile failure before the types existed, and the two ticket-critical tests were then run against 21's semantics (`drain_due` recording one `now` for every entry, `send_batch` not recording `late_on_arrival`): `wake_uses_the_drain_now_and_send_a_fresh_clock_read_per_entry` failed with `send` total 6000 vs 6500, `late_on_arrival_records_only_past_timed_messages` failed with count 0 vs 1.
- The four behaviours 21 left untested were pinned first, then each was shown to fail under one targeted mutation: `drain_continues_past_a_failing_output` (stop on the first sink error), `an_entry_due_exactly_now_is_sent` (`>=` in the due check), `equal_deadlines_keep_send_order` (reversed sequence tie-break), `an_immediate_send_error_does_not_stop_the_batch` (return early on send error).
- `cargo test --locked --workspace`: 19 bridge-core + 3 app tests pass; `cargo tree` for bridge-core prints no tauri/midir/log line; `grep mem::take` in `main.rs` prints nothing; `run_scheduler` has no `log` call (the `timing` calls are in `run_stats`).
- `pnpm tauri dev` from `apps/desktop` left on the connect screen with nothing connected and no MIDI sent: the app started cleanly and wrote no `timing` line for 30 s. The device was never connected and nothing was sent, per this ticket's safety rules.

Reasoned but not tested (the stats thread in `main.rs` has no test):

| Path | Exercised or reasoned |
| --- | --- |
| Idle window logs nothing | reasoned: `roll()` returns four empty snapshots, `SeriesSet::is_empty()` is true, `run_stats` continues without logging. Also observed for 30 s in the dev run. |
| A window with samples in one series only | reasoned: `is_empty` is an OR of the four counts, and `summary_line` prints `n=0` for the other three (the string test covers an `n=0` series). |
| Lock held only for roll + session copy | reasoned by inspection: `run_stats` drops the guard at the end of its `let (window, session) = { ... };` block; both `log::info!` calls run after it. |
| First tick before any MIDI | reasoned: the loop sleeps `STATS_MS` before its first roll, so the first tick sees an empty window. |
| App quitting while the thread sleeps | reasoned: the thread is detached; process exit ends it, and a sleeping thread cannot hold `run` open. |

Interleavings:

- `midi_stats`/`run_stats`, `run_scheduler` and `midi_send` all serialize on the same `Mutex<Outputs>`. Samples are added under it, so a roll cannot tear a sample and cannot run between a drain's `wake` and `send` entries: the whole `drain_due` loop holds the lock, so both samples of one drain land in the same window.
- The stats thread's roll and session copy are one critical section, so no sample can land in the session without also landing in the rolled window or vice versa.
- `midi_send` records `ipc` and runs the batch under the same lock, so `ipc` and the batch's `late_on_arrival`/`wake`/`send` samples share one window.

Remaining checks for the author (a connected EP-133 or an IAC bus was not used here):

- Connect to the EP-133 or an IAC Driver bus, play a pattern for at least 15 s, and confirm the log gets `lateness window` and `lateness session` lines every 5 s naming all four series; also confirm `bridge 5s:` still appears and that `midi_stats` from devtools returns `window`/`session` with a stable session count between two calls while stopped.
- The acceptance box for that hardware run, and the `bridge 5s:` half of the polyfill box, stay unticked for that reason. The polyfill grep half passed.

