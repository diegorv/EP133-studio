# 55: Gated: spin for the last 2 ms before each deadline

**Status:** ready-for-agent

**Kind:** task · **Size:** S · **Wave:** 7 · **Plan refs:** Phase 7, D7

**What to build:**

Phase 7: the scheduler thread wakes from its condvar 2 ms before a deadline, releases the outputs lock, and busy-waits until the deadline.

**Step 0, the gate.** 52 adds a `Phase 7 gate: go` or `Phase 7 gate: no-go` line under `## Comments` here and at the end of its Runs entry in `apps/desktop/HARDWARE_CHECKLIST.md`. Its rule: go if, at either tempo, the QoS-on leg's `send` session p99 is above 3.00 ms, or the A/B against Chrome is `different` at either tempo. `wake` and `late_on_arrival` do not count. `late_on_arrival` holds notes that reach Rust already late, and a spin cannot fix them.
- **no-go:** build nothing. Set this ticket to `**Status:** wontfix` and append under `## Comments`: `Closed at gate:` with the QoS-on `send` session p99 at both tempos, both A/B verdicts, and the date and short SHA of 52's entry. Close 56 as it says: `**Status:** wontfix`, plus a `## Comments` line `Closed at gate: 55 not built` with the same figures.
- **go:** do the work below.
- **No gate line, or the entry lacks the QoS-on `send` p99:** set `**Status:** needs-info` and ask under `## Comments` for the missing figure.

Test-first. The first failing test is "a `clear` during the spin cancels the message", with an injected clock.

Where the code stands once 21, 33, 46 and 50 have landed: `run_scheduler` in `apps/desktop/src-tauri/src/main.rs` holds the outputs `MutexGuard` for its whole loop. It peeks the head with bridge-core's `next_deadline()`, calls `drain_due` when the head is due, and otherwise calls `wait_timeout` on the condvar until the deadline. `wait_timeout` on macOS returns late (the POC measured 2–4 ms mean, about 5 ms max). The POC version is the same loop with the heap inline. Use the names and signatures that landed.

In bridge-core (`apps/desktop/src-tauri/bridge-core/`). The names are suggestions:
1. `pub const SPIN: Duration = Duration::from_millis(2);`
2. The wait decision, pure: `next_step(head: Option<Instant>, now: Instant) -> Step`:
   - no head: `Step::Park` (condvar `wait`, no timeout);
   - `head <= now`: `Step::Drain`;
   - `head - now <= SPIN`: `Step::Spin(head)`;
   - otherwise: `Step::Wait(head - now - SPIN)` (condvar `wait_timeout`).
3. The wait loop: `wait_for_due<'a, T>(lock: &'a Mutex<T>, wake: &Condvar, guard: MutexGuard<'a, T>, head: impl Fn(&T) -> Option<Instant>, clock: &mut impl FnMut() -> Instant) -> (MutexGuard<'a, T>, Instant)`. It loops on `next_step(head(&guard), clock())` and returns the guard on `Drain`. On `Spin(target)` it drops the guard, loops `while clock() < target { std::hint::spin_loop() }`, re-locks, and goes round again. The next iteration re-peeks the head, so:
   - a `clear` or `midi_close_output` during the spin that removed the head: the new head (or `Park`) decides;
   - an entry queued during the spin with an earlier deadline: it is the head after the re-lock, already due, and `drain_due` sends it first, in deadline order. It goes out at the spin's end, at most 2 ms late. Nothing checks the queue during the spin: that needs the lock. `midi_send`'s `notify_one` is lost while no thread waits on the condvar, and the re-peek covers it.
   - The second value is `woke`: the `clock()` reading taken right after the last condvar wait returned, or the loop's first reading if it never waited. A spin does not update it.
   - This adapts `Control::wait_until` in the retired player (`git show 4ea923f^:apps/server/src/player.rs`: `SPIN`, wait until target minus 2 ms, then `spin_loop`). Do not copy its stop flag; the scheduler thread never stops.
   - No allocation and no `log` call in the loop (25's rule for the scheduler thread). bridge-core uses `std::sync` only, so the no-tauri, no-midir rule holds.
4. The `wake` series (33) changes meaning: in the spin build it measures the wake-up against its wait target, `deadline - SPIN`, not against the deadline. 56 reads it this way: p99 at most 2 ms means the spin almost always starts before the deadline. `drain_due` takes `woke` next to `now` and records `wake` as `woke` minus `deadline - SPIN`, saturating at zero. `send` is unchanged (deadline to just before each `Sink::send`). `send_batch`'s drain at the start of a batch passes its own `now` as `woke`. Update the series' doc comment in bridge-core and the `wake` sentence in `apps/desktop/README.md`'s "Logs" section (33 wrote it).

In `main.rs`, `run_scheduler` becomes: lock once, then loop on `wait_for_due(lock, wake, guard, |outputs| outputs.<scheduler>.next_deadline(), &mut Instant::now)`, take a fresh `now`, and call `drain_due` with `now` and `woke`. Keep 50's failure collection on the drain. The send uses only the re-locked state: no connection reference or entry is held across the spin. `midi_send`, `midi_stats` and the spawn closure in `main()` (58's QoS call) do not change.

The CPU cost. Each distinct deadline busy-waits up to 2 ms of one core. Measure it on this machine with `pnpm tauri dev` from `apps/desktop`, connected to the EP-133, or to an IAC Driver bus enabled in Audio MIDI Setup when no device is at hand. Play the standard pattern from the checklist's Reference fixtures section (52 put its notation there) at 179 BPM with Loop on. After one minute run `top -l 7 -s 5 -pid "$(pgrep -x ep133-desktop)" -stats pid,cpu` and take the median of the last six samples (the first sample of `top -l` is not a rate). Do it on the commit before this change and on this change, same build kind. The figure is the app process's %CPU, where 100 means one core, the scale 56 reads in Activity Monitor. Append under `## Comments` here: `Spin CPU at 179 BPM: <before>% -> <after>%`, with the build kind and the output used.
- Budget: the spin adds at most 10 points. This is a default; see Open questions.
- Over budget: do not merge. Append the numbers under `## Comments` and set `**Status:** needs-triage`.

The test list, in bridge-core with 21's fake sink. Tests drive `wait_for_due` on a `Mutex<T>` where `T` holds the scheduler and the fake sink. The fake clock starts at `base`, adds 100 µs per call, and can act on the mutex from inside the call. Keep every test's queue non-empty when `wait_for_due` would `Park`, or it blocks forever, and keep heads within `SPIN` of the clock so no test reaches the real `wait_timeout`.
- **Clear during the spin (write first).** Entries `a` at `base + 1 ms` and `b` at `base + 1.5 ms`. The clock calls `try_lock()` on each call. The first call where it succeeds runs `clear("a")` through the guard it got. After `wait_for_due` returns, `drain_due` sends only `b`. If the guard were held while spinning, `try_lock` would always fail, `clear` would never run, and the sink would get `a`.
- **Earlier insert during the spin.** Entry `a` at `base + 2 ms`. The first clock call that gets the lock queues `c` at `base + 1 ms`, the way `send_batch` queues a future message. After `wait_for_due` returns, `drain_due` sends `c` then `a`.
- **Decision table** for `next_step`: no head gives `Park`; `head == now` and `head < now` give `Drain`; `head = now + 2 ms` and `now + 1 ms` give `Spin(head)`; `head = now + 5 ms` gives `Wait(3 ms)`.
- **`woke`:** a call whose head is due at the first reading returns that reading.
- **`wake` series:** an entry due at `base`, drained with `woke = base - 1 ms`, records 1 000 µs. A batch whose start drain runs at `now = base + 3 ms` records 5 000 µs for an entry due at `base`. 33's `wake` test changes only its expected values, by +2 000 µs. `send` expectations do not change.

Lateness still in `send` after this: re-locking after the spin waits for any `midi_send` batch holding the lock, including SysEx file jobs. 56 reads that.

Out of scope: a toggle that turns the spin off, QoS (58), `THREAD_TIME_CONSTRAINT_POLICY` or CoreMIDI timestamped sends (56 proposes the next lever if this is not enough), App Nap and the hidden window (54), and the hardware acceptance (56).

**Blocked by:**

- [50: Report Rust send failures per port and mark the port disconnected](50-send-failure-reporting.md)
- [52: Phase 2 timing run: lateness before and after QoS, Chrome A/B, and the Phase 7 gate](52-timing-run-phase7-gate.md)

**Unblocks:** 56

**Parallel notes:** bridge-core's scheduler struct and `run_scheduler` are shared with 33, 39, 46 and 50. 33 and 46 land before this ticket through 52, and 50 directly: 50 makes the drain loop report failures, and this ticket rewrites that loop and keeps them. 39 only adds a function next to `clear`. 58 owns the spawn closure in `main()`; this ticket edits `run_scheduler` only. 56 depends on the `wake` meaning set here.

## Acceptance criteria

- [ ] A `Phase 7 gate:` line is under `## Comments` here. On no-go, this ticket and 56 are `wontfix` with their `Closed at gate:` lines and the figures, and nothing else changed
- [ ] If built: `cargo test --locked -p bridge-core --manifest-path apps/desktop/src-tauri/Cargo.toml` passes with the tests above. The clear-during-the-spin test fails against the code before this change
- [ ] If built: `cargo test --locked --workspace --manifest-path apps/desktop/src-tauri/Cargo.toml` passes, and `cargo tree --manifest-path apps/desktop/src-tauri/Cargo.toml -p bridge-core -e normal --prefix none | tail -n +2 | grep -iE '^(tauri|midir|log)( |-)'` prints nothing. `tail -n +2` drops the root line, whose path contains `src-tauri`
- [ ] If built: `grep -n 'spin_loop\|wait_timeout' apps/desktop/src-tauri/src/main.rs` prints nothing (the wait and the spin live in bridge-core), and `run_scheduler` has no `log` macro call and no `let _ =` on a send
- [ ] If built: the README "Logs" section says `wake` is measured from `deadline - 2 ms`
- [ ] If built: the `Spin CPU at 179 BPM:` line is under `## Comments`, and the increase is within the budget, or the ticket is `needs-triage` with the numbers

## Open questions

- CPU budget for the spin. The default above is 10 points of the app's %CPU at 179 BPM. A 16th at 179 BPM is about 84 ms, so one 2 ms spin per step is about 2.4% of a core, and separate note-off deadlines can double that. Options: keep 10 points (headroom for denser patterns, a measurable battery cost while playing); set it lower, such as 5 points (closer to the bound, may reject a spin that fixes the A/B); or no budget while the A/B improves (56's open question names the cost: a busy-wait that may drain the battery for no audible gain).
