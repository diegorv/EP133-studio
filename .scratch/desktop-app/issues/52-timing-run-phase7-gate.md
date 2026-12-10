# 52: Phase 2 timing run: lateness before and after QoS, Chrome A/B, and the Phase 7 gate

**Status:** ready-for-human

**Kind:** hardware-verification · **Size:** S · **Wave:** 6 · **Plan refs:** Phase 2, Phase 7, D7, D8

**What to build:**

A person with the EP-133 and a Mac runs the "52 Phase 2 timing" row of the Run coverage table in `apps/desktop/HARDWARE_CHECKLIST.md` (03): HC-33 with QoS on (must pass), HC-33 with QoS off (record only) and HC-34 (must pass). They append one Runs entry and state the Phase 7 go/no-go. That decision is what 55 reads. There is no code.

This ticket fixes what the checklist leaves to it: the build, how QoS is switched off, which logged series each rule reads, and the gate rule.

Paths used below:
- `APP` is `/Applications/EP-133 Studio.app`. The binary is `$APP/Contents/MacOS/ep133-desktop` (names from 11).
- `LOG` is `~/Library/Logs/io.github.diegorv.ep133-studio/EP-133 Studio.log` (25).
- `SKIP` is the environment variable 58 reads to skip the QoS call. It is written `EP133_SKIP_QOS` below. Use 58's name if it differs.

What the log gives (33). Every 5 s while notes are sent, a `timing` line `lateness window …` and a line `lateness session …`, each with four series: `wake`, `send`, `late_on_arrival` and `ipc`. Each series prints `n=`, `mean=`, `p50=`, `p99=` and `max=` in ms. The session figures cover the whole process, so every leg below is a fresh launch.
- `wake` is deadline to scheduler wake-up. It is what the POC's `late` measured: a mean and max per 5 s window (POC_REPORT.md, "Timing": 2–4 ms mean, about 5.0 ms max in every window). Only window figures compare with that. A session max over 5 minutes does not, because one outlier sets it.
- `send` is deadline to just before each message is sent. It is the lateness a spin can reduce, so the gate reads it.
- `late_on_arrival` counts timestamped notes that reached Rust already past their deadline (the sequencer's clamped notes). A spin cannot fix them. Record them for information only.
- 33's percentiles are bucket edges with upper-inclusive buckets, capped at the max. A printed `p99=3.00` means at most 3 ms.

Before the run:
1. Check out main with 33, 43, 46 and 58 merged. 43's latest entries have a `pass` for HC-01 to HC-05 in both builds (43 keeps this ticket open until they do). Write down `git rev-parse --short HEAD` and `sw_vers -productVersion`.
2. Read 58's notes for the start-up log line that reports the QoS state. Each leg checks it.
3. Release `.app`, because the gate is about the shipped build and a debug Rust build adds its own delay. Quit every `pnpm tauri dev` and Vite dev server. `pgrep -x ep133-desktop` prints nothing: dev and release builds share the binary name (11) and the single-instance socket (23), so a running dev build would make the release app exit at launch. `lsof -nP -iTCP:5175 -sTCP:LISTEN` prints nothing: a leftover Vite dev server on 5175 would block the A/B's dev server, which uses that port with `strictPort`. From `apps/desktop`, run `pnpm tauri build`, then `rm -rf "$APP"` and `cp -R "src-tauri/target/release/bundle/macos/EP-133 Studio.app" /Applications/`.
4. The standard pattern is in the checklist's Reference fixtures section (03; 43 built it and wrote its name). Saved patterns live in each origin's localStorage, so Chrome does not have it. If the section has only the name, open the pattern in the app's beat editor, copy the whole text of its notation text area (`PatternText`, labelled "Pattern notation source"; the text starts with `@bpm`), and add it to the section as a fenced block. Chrome and 56 load the pattern from that text.
5. One client only: no Chrome tab with the Studio, no EP Sample Tool, no other MIDI app. Do not run this after 19 (H2) in the same sitting unless the EP-133 has been switched off and on since (19).
6. Mac on its power adapter, display kept awake (for example `caffeinate -d` in a spare Terminal tab), no other heavy apps. During a leg, keep the Studio window visible and in front, and do nothing else on the Mac. The hidden-window case is 54's HC-30.

The four measured legs, in this order: QoS off at 150 BPM, QoS off at 179 BPM, QoS on at 150 BPM, QoS on at 179 BPM. Each leg:
1. `pgrep -x ep133-desktop` prints nothing.
2. In a second Terminal tab, capture the leg's log lines: `tail -n 0 -F "$LOG" > "/tmp/52-<leg>.log"`, with `<leg>` such as `off-150`.
3. Start the app from Terminal, because an environment variable set in Terminal does not reach an app opened from Finder. QoS off: `EP133_SKIP_QOS=1 "$APP/Contents/MacOS/ep133-desktop"`. QoS on: `"$APP/Contents/MacOS/ep133-desktop"`.
4. Check that the capture holds 58's start-up line with the expected QoS state. If it does not, quit and stop the run.
5. Run "Auto-connect EP-133". Open the standard pattern, set the transport's BPM field to the leg's tempo, turn Loop on and press play. Do not audition pads or start file jobs during the leg.
6. Let it play for at least 5 minutes by a clock. Press stop, wait 10 s so the last window is logged, then quit with ⌘Q and stop the `tail` with Ctrl-C.

Reading a leg's capture:
- The session figures are the last `lateness session` line in the capture. Quote it verbatim.
- The `wake` window figures, without the first and last windows (they are partial):
  ```sh
  grep -h 'lateness window' /tmp/52-<leg>.log | sed '1d;$d' \
    | sed -E 's/.* wake n=[0-9]+ mean=([0-9.]+) p50=[0-9.]+ p99=[0-9.]+ max=([0-9.]+).*/\1 \2/' > /tmp/52-<leg>.wake
  for k in 1 2; do sort -n -k$k /tmp/52-<leg>.wake | awk -v k=$k '{v[NR]=$k} END {print "median=" v[int((NR+1)/2)], "highest=" v[NR], "windows=" NR}'; done
  ```
  The first output line is the window means, the second the window maxima. If 33 landed a different line format, adapt the pattern and say so in the entry.

The Chrome A/B (HC-34), after the four legs, at 150 and then at 179 BPM:
1. Run `pnpm --filter @ep133/studio dev` from the same checkout and open `http://127.0.0.1:5175` in Chrome. The first time, paste the fixture's notation into the beat editor's notation text area, give it the fixture's name and save it.
2. Connect with "Auto-connect EP-133", play the pattern for at least 1 minute with Loop on, stop, and close the Studio tab so Chrome releases the device.
3. Start the desktop app with QoS on (as in step 3 of a leg) and play the same pattern and tempo for at least 1 minute, then quit with ⌘Q.
4. Switch again if unsure. Never connect both clients at once. Stop the dev server once both tempos are done.
5. The verdict per tempo is `same` or `different`, with what was heard (flams, uneven spacing, dropped, doubled or bunched hats). The person running the test is the listener. Switching takes some seconds, so it is a comparison from memory, not a blind test; say so in the notes.

Rules:
- HC-33 with QoS on passes when, at each tempo, the median `wake` window mean is at most 4.00 ms and the median `wake` window max is at most 5.00 ms. Also record the highest window values; a few windows above 5 ms do not fail it.
- HC-33 with QoS off is record only. It shows what 58's QoS call changed.
- HC-34 passes when the verdict is `same` at both tempos.
- Phase 7 gate (PLAN.md D7, Phase 7): **go** if, at either tempo, the QoS-on leg's last `lateness session` line shows `send` `p99=` above 3.00, or the A/B verdict is `different` at either tempo. Otherwise **no-go**. `wake` and `late_on_arrival` do not count toward it.

Record (03's Runs entry format):
- Heading: date, `52`, the short SHA. Build kind: release `.app` with ad-hoc signing, plus Chrome and its version for HC-34. The macOS version.
- Results rows: HC-33 (QoS on), HC-33 (QoS off), HC-34, each with its evidence kind (`log` for HC-33, `ear` for HC-34).
- Measurements, one block per leg: the pattern name, the tempo, the duration played, the QoS state with 58's start-up line quoted, the last `lateness session` line quoted, then `wake`, `send` and `late_on_arrival` each with n, mean, p50, p99 and max from that line, and the `wake` window medians and highest values from the command above.
- The A/B verdict and notes per tempo.
- One line: `Phase 7 gate: go` or `Phase 7 gate: no-go`, followed by the `send` session p99 of both QoS-on legs and both A/B verdicts.

When something fails:
- Record `fail` with what was seen. Rerunning is a new entry; earlier entries stay as they are (03).
- HC-33 with QoS on failing is a regression against the POC. Add a `## Comments` line here with the numbers and set the likely owner to `Status: needs-triage` with the same evidence: 58 if the QoS-off legs were better than the QoS-on legs, otherwise 46 (the clock mapping) or 21 (the scheduler move). State the gate anyway, from the numbers measured.
- HC-34 failing is not a regression to triage: it makes the gate go.

Out of scope: the hidden-window, sleep and wake, and 30-minute items (54), throughput (37, 54), the spin itself (55, 56), and any code change.

**Blocked by:**

- [33: Lateness histogram in bridge-core, logged from Rust](33-lateness-histogram-qos.md)
- [43: Hardware smoke: the POC's five criteria on the TS polyfill](43-polyfill-smoke-run.md)
- [46: Replace epoch timestamps with a monotonic clock offset (bridge and polyfill)](46-monotonic-clock-offset.md)
- [58: Scheduler thread at USER_INTERACTIVE QoS, with a skip toggle for the before/after run](58-scheduler-qos-toggle.md)

**Unblocks:** 55

**Parallel notes:** A second client or a throughput read corrupts the numbers, so run the four legs with nothing else on the device: not alongside 19, 20, 37 or 54, and with Chrome connected only during the A/B. Edits only the Runs section of `apps/desktop/HARDWARE_CHECKLIST.md`, the standard pattern's notation in its fixtures section if it is missing, and `## Comments` lines here, in 55 and in any ticket set to `needs-triage`. Other run tickets only append entries, so the edits do not collide.

## Acceptance criteria

- [ ] `apps/desktop/HARDWARE_CHECKLIST.md` has a new Runs entry headed with the date, `52` and the short SHA, with build kind release `.app` and Chrome's version, the macOS version, and result rows for HC-33 (QoS on), HC-33 (QoS off) and HC-34
- [ ] The checklist's Reference fixtures section holds the standard pattern's name and its notation text as a fenced block
- [ ] The entry has four leg blocks (QoS off and on, at 150 and 179 BPM). Each gives a duration of at least 5 minutes, quotes 58's start-up line showing the expected QoS state, quotes the last `lateness session` line, and lists `wake`, `send` and `late_on_arrival` with n, mean, p50, p99 and max, plus the `wake` window medians and highest values
- [ ] HC-33 (QoS on) is `pass`: at both tempos the median `wake` window mean is at most 4.00 ms and the median `wake` window max at most 5.00 ms. Or it is `fail`, with a `## Comments` line here naming the ticket set to `needs-triage`, or the author accepting the result
- [ ] HC-34 records a `same` or `different` verdict at both tempos, with notes
- [ ] The entry ends with a `Phase 7 gate: go` or `Phase 7 gate: no-go` line that follows the gate rule above and cites the QoS-on `send` session p99 at both tempos and both A/B verdicts. The same line is added under `## Comments` here and in `55-gated-scheduler-spin.md`
- [ ] `git diff --name-only` for the run's commit lists only `apps/desktop/HARDWARE_CHECKLIST.md` and ticket files under `.scratch/desktop-app/issues/`

## Comments

- Author's answer (2026-12-10): the Phase 7 gate is decided by this run, with the rule as written. 55 and 56 wait for it; nothing is closed or built ahead of the run.
