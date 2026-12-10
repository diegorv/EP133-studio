# 56: Phase 7 hardware acceptance for the spin

**Status:** ready-for-human

**Kind:** hardware-verification · **Size:** XS · **Wave:** 8 · **Plan refs:** Phase 7, D7

**What to build:**

Human with the EP-133. Checks that 55's spin starts in time and that the pattern now sounds the same as in Chrome. Run from `apps/desktop/HARDWARE_CHECKLIST.md` (ticket 03): items HC-33 and HC-34, with the standard pattern from its fixtures section, and append one entry under Runs.

If 55 closed at its gate, this ticket does not run. Whoever closes 55 also sets this ticket to `**Status:** wontfix` and appends `## Comments` with the line `Closed at gate: 55 not built`, plus 52's QoS-on p99 figures.

Run conditions, the same as 52's run so the numbers compare:
- Build: a build of the commit that has 55 merged, of the same kind 52's checklist entry recorded (release `.app` or `tauri dev`). QoS on: 58's skip toggle is not set.
- One client only: no Chrome tab with the Studio, no other MIDI app. Chrome connects only for its half of the A/B, with the desktop app disconnected.
- Window visible. The hidden-window case is 54's.
- The standard pattern at 150 BPM and at 179 BPM, Loop on, at least 5 minutes each.
- A fresh launch for each tempo, run like one of 52's QoS-on legs: capture the log with `tail`, start the app from Terminal without `EP133_SKIP_QOS`, check that the capture holds 58's `scheduler QoS: user-interactive` start-up line (if not, quit and stop the run), play, press stop, wait 10 s, quit with ⌘Q. 33's session figures cover the whole process, so a second tempo in the same launch would mix in the first tempo's samples.

What to record, from the last `lateness session` line of each tempo's capture (33's stats thread writes a window line and a session line to the `timing` log target every 5 s while notes are sent). Quote it verbatim:
- `wake`, session p99 and max. In the spin build, 55 measures `wake` from the spin start (deadline − 2 ms) to the condvar return, so p99 at most 2 ms means the spin almost always starts before the deadline. This is not the series 52 recorded (52's `wake` starts at the deadline), so do not compare it with 52's values: judge it against the 2 ms threshold only, and say so in the entry. If the spin build still measures `wake` from the deadline, this check cannot be made: stop and reopen 55.
- `send`, session p99 and max, next to 52's QoS-on values. This is a sanity line only: after the spin it is near zero by construction.
- `late_on_arrival`, session p99 and max, next to 52's QoS-on values. The spin cannot change this series. It counts notes the Studio's `tickScheduler` (`apps/studio/src/api/browser-studio-transport.ts`) sends already late, clamped to `performance.now()`.
- The app's CPU use while the pattern plays, measured as 55 did: about one minute into each tempo's run, `top -l 7 -s 5 -pid "$(pgrep -x ep133-desktop)" -stats pid,cpu`, and the median of the last six samples (the first sample of `top -l` is not a rate). 100 means one core. 55 records only `Spin CPU at 179 BPM: <before>% -> <after>%` under its `## Comments`, so put the 179 BPM reading next to 55's `<after>` figure and note 55's build kind if it differs from this run's. The 150 BPM reading is recorded on its own.
- The A/B verdict by ear, run the same way as 52's (same listener, same pattern and tempos, one client connected at a time). Note the method.

Then decide:
- **Pass:** `wake` p99 at most 2 ms at both tempos, and no audible difference against Chrome. Nothing else to do.
- **Fail:** `wake` p99 above 2 ms at either tempo, or the A/B still sounds different.
  - Keep the spin only if the `send` session p99 improved on 52's QoS-on value at both tempos and the CPU increase in 55's `Spin CPU at 179 BPM:` line is within 55's budget (default 10 points at 179 BPM). Otherwise write `revert` as the verdict and open a ticket in `.scratch/desktop-app/issues/` to remove 55's spin.
  - Either way, open a `**Status:** needs-triage` ticket in `.scratch/desktop-app/issues/` that proposes the next lever to the author, with the numbers from this run and 52's. The levers named so far, neither covered by PLAN.md: a time-constraint thread policy (`THREAD_TIME_CONSTRAINT_POLICY`) for the scheduler thread, or CoreMIDI timestamped sends. Both act on the Rust side only, so if `late_on_arrival` is the series that grew or dominates, say so: the cause is then in the Studio's `tickScheduler`, not the scheduler thread.

Out of scope: any code change, including the revert itself, and the hidden-window and App Nap follow-up (54).

**Blocked by:**

- [55: Gated: spin for the last 2 ms before each deadline](55-gated-scheduler-spin.md)

**Unblocks:** nothing

**Parallel notes:** Closed without running if 55's gate did not trigger. The checklist (03), the histogram (33) and QoS (58) reach this ticket through 52 and 55. 03's run-coverage row for 56 matches this: HC-33 must pass at the `wake` threshold defined above (p99 at most 2 ms), and HC-33's `send` p99 is recorded as the sanity line.

## Acceptance criteria

- [ ] A Runs entry in `apps/desktop/HARDWARE_CHECKLIST.md` with the date, the short commit SHA, the build kind, the macOS version and the QoS state, and HC-33 and HC-34 results
- [ ] Its Measurements block has, for each tempo (each a fresh launch with 58's `scheduler QoS: user-interactive` line quoted), the session p99 and max of `wake`, `send` and `late_on_arrival`, quoted from the last `lateness session` line of that launch. `send` and `late_on_arrival` have 52's QoS-on values next to them; `wake` has a note that in the spin build it is measured from `deadline - 2 ms`, so it is judged against the 2 ms threshold only
- [ ] `wake` session p99 is at most 2 ms at both tempos, or the run is recorded as a fail
- [ ] `send` session p99 is at most 1 ms at both tempos, or the entry notes why not
- [ ] The app's CPU use at each tempo is recorded from `top` as 55 measured it, with the 179 BPM reading next to the `<after>` figure of 55's `Spin CPU at 179 BPM:` line
- [ ] The A/B verdict and its method are recorded
- [ ] On a fail: the keep or revert verdict is recorded with the reason, and the next-lever ticket (and the revert ticket, if the verdict is revert) exists with `**Status:** needs-triage`

## Open questions

- The keep or revert rule uses 55's CPU budget, which 55's open question settles (default 10 points at 179 BPM). If that question ends with no budget, the CPU clause drops out and a spin that improves `send` p99 is kept even when the A/B still sounds different: a busy-wait that may cost battery for no audible gain. Options: keep a ceiling for this rule even if 55 merges without one, which keeps the rule mechanical; or accept the cost while `send` p99 improves.

## Comments

- Author's answer (2026-12-10): keep a CPU ceiling in the keep or revert rule even if 55 merges without a budget: 10 points at 179 BPM.
