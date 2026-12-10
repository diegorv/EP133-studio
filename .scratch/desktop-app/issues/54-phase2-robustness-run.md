# 54: Phase 2 robustness run: send failures, hidden window, sleep/wake, 30 minutes, release throughput

**Status:** ready-for-human

**Kind:** hardware-verification · **Size:** S · **Wave:** 7 · **Plan refs:** Phase 2, Phase 6, D7, D8, H3

**What to build:**

A person with the EP-133 and a Mac runs the "54 Phase 2 robustness" row of the Run coverage table in `apps/desktop/HARDWARE_CHECKLIST.md` (03), on the release `.app`. HC-01 to HC-05 and HC-16 must pass. HC-30, HC-31, HC-32 and HC-35 are record only. They append one Runs entry and add a short section to `apps/desktop/SPIKE_H3.md`. There is no code.

This is the device run of the finished Phase 2 bridge: the TS polyfill (36), the monotonic clock offset (46), per-port send failures (50), the lateness histogram (33) and QoS (58), with the Studio's page and Worker lines in the log file (44, which builds on 17). The checklist holds the items and their pass rules. This ticket sets the order, how each item is captured, which log lines are its evidence, and the follow-up triggers for the record-only items.

Paths used below (the same as 52):
- `APP` is `/Applications/EP-133 Studio.app`. The binary is `$APP/Contents/MacOS/ep133-desktop` (11).
- `LOG` is `~/Library/Logs/io.github.diegorv.ep133-studio/EP-133 Studio.log` (25). Its timestamps are UTC.
- A capture is `tail -n 0 -F "$LOG" > /tmp/54-<name>.log` in a spare Terminal tab, stopped with Ctrl-C.

What the log gives:
- 33: a `lateness window …` line every 5 s while notes are sent, and a `lateness session …` line, each with the series `wake`, `send`, `late_on_arrival` and `ipc` (`n=`, `mean=`, `p50=`, `p99=`, `max=` in ms). Percentiles are bucket edges, capped at the max.
- `late_on_arrival` counts timestamped notes that reached Rust already due. The Studio's sequencer (`tickScheduler` in `apps/studio/src/api/browser-studio-transport.ts`) runs on a 20 ms page `setInterval` with 100 ms of lookahead, and clamps a note that is already due to `now`. In normal playback only a few notes per window land there, mostly the first notes of a pass. If the page's timers are throttled, this count jumps. If the Rust scheduler thread is throttled, `send` rises instead.
- 46: `clock offset=<us> width=<us> samples=<n>` each time an estimate is adopted, and `clock discrepancy=<us> us, re-estimating` when a `midi_send` receipt contradicts the offset.
- 50: `output send failed id=<id> kind=<kind> count=<n>: <error>`, `port output failed id=<id> name="<name>"` and `output send rejected id=<id>: port disconnected`. 15's list path logs `port output disappeared id=<id> name="<name>"` and `port output appeared id=<id> name="<name>"`. All of these are tagged `[desktop]`.
- 44 and 17: the Studio's lines, among them `[device] disconnect: <reason>`, `connect ok in … ms`, and the Worker's `[worker] progress: Reading 824952 PCM bytes from slot 99` and `[worker] job #<n> read-sample done in <ms> ms`.

The window summary used by HC-30 and HC-32. It reads the `send` p99 and the `late_on_arrival` count of each full window in a capture. The first and last windows are dropped because they are partial.
```sh
summ() {
  grep -h 'lateness window' "$1" | sed '1d;$d' | grep -v 'send n=0 |' \
    | sed -E 's/.*\| send n=[0-9]+ mean=[0-9.]+ p50=[0-9.]+ p99=([0-9.]+) max=[0-9.]+ \| late_on_arrival n=([0-9]+).*/\1 \2/' > "$1.v"
  for k in 1 2; do sort -n -k$k "$1.v" | awk -v k=$k '{v[NR]=$k} END {print "median=" v[int((NR+1)/2)], "highest=" v[NR], "windows=" NR}'; done
}
```
The first output line is the `send` p99 in ms. The second is the `late_on_arrival` count. If 33 landed a different line format, adapt the pattern and say so in the entry.

Before the run:
1. Check out main with every blocker below merged. 43's latest entries have a `pass` for HC-01 to HC-05 in both builds. Write down `git rev-parse --short HEAD` and `sw_vers -productVersion`.
2. Read 37's and 31's `## Comments`: which Phase 6 fix is in this build (a `Result: keep` line), or none (`Closed at gate:`, or `Result: revert`). It goes in the entry's notes and in the SPIKE_H3.md section.
3. Read the checklist's HC-04 row. If it carries 26's expected-failure note for blob downloads and 45 is not in the build, the download half of HC-04 is recorded as `fail`, expected until 45, and does not block this ticket. The upload half must still pass (the same exception as 43).
4. Read the checklist's Reference fixtures section for the read fixture (slot 099, with its SHA-256) and the standard pattern's name.
5. Release `.app`. Quit every `pnpm tauri dev` and Vite dev server; `lsof -nP -iTCP:5175 -sTCP:LISTEN` prints nothing (a running dev build holds the single-instance socket, 23). From `apps/desktop`, run `pnpm tauri build`, then `rm -rf "$APP"` and `cp -R "src-tauri/target/release/bundle/macos/EP-133 Studio.app" /Applications/`. `codesign -dv "$APP"` prints `Signature=adhoc` (24); if it does not, stop: the build lacks 24.
6. One client only: no Chrome tab with the Studio, no EP Sample Tool, no other MIDI app. Mac on its power adapter, no other heavy apps. Do not run `caffeinate`, because HC-31 needs the Mac to sleep.
7. Start the app from Finder, so QoS is on, as shipped. `LOG` must have this launch's `[desktop] bootstrap webmidi=installed …` line (36), 58's start-up line showing QoS on, and an `=== Studio loaded at tauri://localhost` line (44). If one is missing, stop: the build lacks a blocker.

The run, in this order. "The pattern" means the standard pattern at 150 BPM with Loop on in the transport.

1. **HC-01 to HC-05** (must pass), as the checklist says. The release build now logs the Studio, so quote the `connect ok in … ms` line, the name-loading job lines and the upload read-back lines. Quote the first `clock offset=` line after the connect. HC-03 needs `ear` for both the pad and the library slot. For HC-04, give the downloaded file's path and size, and `afinfo <file>`'s channels, rate, bit depth and audio byte count.
2. **HC-35** (record only), right after, with nothing else running. Capture `hc35`. Do at least 3 reads: in the sample library, select slot 099 and press "Download". If a save panel opens, save anywhere; it falls outside the measured span. For each read, KB/s is the PCM bytes from the `progress: Reading 824952 PCM bytes from slot 99` line, divided by the time from that line's timestamp to the next `job #<n> read-sample done` line, with 1 KB = 1000 bytes (37's method, so the figures compare with SPIKE_H3.md). Keep every read. Take the mean and the spread (max minus min). The baseline is 37's kept arm (its mean and spread) if 37 ran, otherwise 20's desktop taps-off reads in SPIKE_H3.md. Both are dev-server figures; say so next to the result.
3. **HC-30** (record only). Play the pattern and make three 2-minute captures, listening throughout:
   - `hc30-visible`: start the capture, click the Studio window and leave it in front, untouched.
   - `hc30-minimised`: start the capture, click the Studio window, press ⌘M (or the yellow window button). Bring it back from the Dock afterwards.
   - `hc30-hidden`: start the capture, click the Studio window, press ⌘H (or Hide in the app menu). Bring it back afterwards.
   Stop the pattern. Run `summ /tmp/54-hc30-<state>.log` for each state.
4. **HC-32** (record only). Quit with ⌘Q and start the app again from Finder, so the session line covers only this item. Keep the window visible. Capture `hc32` for the whole session. Inside it:
   - first, the pattern for 2 minutes, with a second capture `hc32-start` running only for those 2 minutes;
   - then normal use for at least 30 minutes in total by a clock, with at least 10 minutes of pattern playback (any tempo) and some file jobs: a sample-library refresh (HC-02) and an upload and download (HC-04, on an empty slot other than 099, deleted afterwards);
   - last, the pattern for 2 minutes, with `hc32-end` running only for those 2 minutes. Stop, wait 10 s, stop the captures.
   Run `summ` on `hc32-start` and `hc32-end`. Quote the last `lateness session` line of `hc32`. Run `grep -E 'disconnect:|port output (failed|disappeared)' /tmp/54-hc32.log`; it should print nothing.
5. **HC-31** (record only). Play the pattern and capture `hc31`. Apple menu → Sleep. Wait 1 minute by a clock, then wake the Mac with a key. Listen at the moment of wake. If the Studio shows the device disconnected, record it, run "Auto-connect EP-133" and play the pattern again. Let it play at least 1 minute after the wake, stop, wait 10 s and stop the capture. Evidence:
   - `grep clock /tmp/54-hc31.log`: no line is expected, because both clocks pause during sleep (46). Quote any line it prints.
   - The first two `lateness window` lines after the gap in their timestamps, quoted, with the `max` of `wake`, `send` and `late_on_arrival`.
6. **HC-16** (must pass), last, because it disconnects the device.
   - Play the pattern and capture `hc16`.
   - Open the web inspector (right-click, Inspect Element; 24 keeps it in the release build by default). In its console, run `let ep; navigator.requestMIDIAccess({ sysex: true }).then((a) => { ep = [...a.outputs.values()].find((p) => /EP-133/i.test(p.name)); console.log(ep && ep.id); });` and check that it prints an id. Do not send anything yet.
   - In Terminal, run `date -u +%T` and pull the USB cable at once. Watch the Studio.
   - After 5 s, in the console: `try { ep.send([0xf8]); "no throw"; } catch (e) { e.name + ": " + e.message; }`. `InvalidStateError` is expected.
   - Wait 5 s more, plug the cable back in, wait 5 s, run "Auto-connect EP-133" and play the pattern for 30 s. Stop and stop the capture.
   - Evidence from `hc16`, for the EP-133 output's id: which line marked it disconnected first, `port output failed` (after an `output send failed … kind=send` line: CoreMIDI's `MIDISend` failed on the unplugged destination) or `port output disappeared` (the port list). This answers 50's open point about `MIDISend`. Record the delay from the `date` mark to that line, to 1 s. Quote the `output send rejected id=<id>: port disconnected` line, the Studio's `[device] disconnect:` line, and the `port output appeared` line after the replug, with its id. The id before the replug is the console print, and this launch's `port output appeared` line for the EP-133 in `$LOG` (logged at app start, so it is not in `hc16`). Compare the two ids (R4).
   - Pass, from 03's rule: the Studio shows the disconnect, the log marks the output disconnected, the console `send` throws `InvalidStateError` and the log has the `output send rejected` line, nothing hangs or crashes, and the pattern plays again after Auto-connect. The delay is record only here; the 1 s requirement starts in Phase 4 (57). If the author turned the inspector off in 24, the throw is evidenced by the `output send rejected` line alone. If the Studio sent nothing after the disconnect, so that line is missing too, record the throw as `skipped` with that reason. 50's vitest covers the throw itself.

Follow-up triggers for the record-only items. These are proposed defaults (see Open questions). Crossing one is recorded and does not fail this ticket.
- HC-30: in the minimised or the hidden state, the highest `send` p99 is more than 1 ms above the visible state's highest, which points at the Rust thread (App Nap). Or the median `late_on_arrival` count is more than twice the visible median and at least 10, which points at the page's timers (WebKit background throttling). Or the listener hears a difference.
- HC-31: a `wake`, `send` or `late_on_arrival` max above 20 ms in the first two windows after the wake (an epoch-style burst shows the sleep length, about 60,000 ms), an audible burst, or any `clock discrepancy` line.
- HC-32: the `hc32-end` median `send` p99 is more than 1 ms above `hc32-start`'s, or any line from the grep above, a crash, a hang or an error toast.
- HC-35: the release mean is below the baseline mean minus the baseline spread.

Record:
- `apps/desktop/HARDWARE_CHECKLIST.md`, one Runs entry in 03's format. Heading: date, `54`, the short SHA. Build kind: release `.app` with ad-hoc signing. The macOS version. Result rows for HC-01 to HC-05, HC-16, HC-30, HC-31, HC-32 and HC-35, each with an evidence kind. Notes: 58's QoS line, the `bootstrap` and `Studio loaded` lines, the first `clock offset=` line, the Phase 6 state from step 2 of Before the run. Measurements: HC-35's KB/s per read, read count, mean, spread and the baseline used; HC-30's `summ` output per state and the verdict by ear; HC-31's quoted lines and whether the device dropped; HC-32's duration, minutes of playback, file jobs run, `summ` output for start and end, and the last session line; HC-16's marking line, delay, quoted lines and port ids before and after.
- `apps/desktop/SPIKE_H3.md`, a section "Release build (54)": the date, the SHA, the macOS version, the Phase 6 state, the read count, the KB/s per read, the mean and spread, the baseline used with the difference in KB/s and %, and the gap to the latest Chrome mean in the file (37's Chrome arm, otherwise 20's).

When something fails:
- A must-pass item: record `fail` with what was seen and the devtools console errors. Add a `## Comments` line here with the item and the evidence, and set the likely owner to `Status: needs-triage` with the same evidence: 50 for HC-16; 46 for HC-05 or for timing-related errors; 44 if the Studio's lines are missing; otherwise 36, as in 43. This ticket stays open until a later entry has a `pass` for every failed item. Rerunning is a new entry; earlier entries stay as they are (03).
- A crossed trigger: add a `## Comments` line here with the item, the numbers and the proposed follow-up. HC-31 is a D7 regression, so also set 46 to `Status: needs-triage` with the same evidence. For HC-30 and HC-35 the follow-up is the author's decision (Open questions). For HC-32, name the likely owner if the log shows one, and leave it to the author otherwise.

Out of scope: the lateness pass rule and the Chrome A/B (52), the spin (55, 56), the triple unplug, the unplug during a file job and the H1 data (57), any code change, and building any follow-up.

**Blocked by:**

- [03: HARDWARE_CHECKLIST.md with the D8 items, the deep-dive additions and a results table](03-hardware-checklist-doc.md)
- [24: Microphone usage description, audio-input entitlement, ad-hoc signing and the devtools decision](24-mic-permission-signing.md)
- [33: Lateness histogram in bridge-core, logged from Rust](33-lateness-histogram-qos.md)
- [37: Re-measure throughput after the Phase 6 fix](37-throughput-remeasure.md)
- [43: Hardware smoke: the POC's five criteria on the TS polyfill](43-polyfill-smoke-run.md)
- [44: The desktop bootstrap supplies the Studio debug sink](44-desktop-debug-sink.md)
- [50: Report Rust send failures per port and mark the port disconnected](50-send-failure-reporting.md)
- [58: Scheduler thread at USER_INTERACTIVE QoS, with a skip toggle for the before/after run](58-scheduler-qos-toggle.md)

**Unblocks:** nothing

**Parallel notes:** A second client or another timing or throughput run corrupts the figures, so do not run this in the same sitting as 19, 20, 37 or 52. 57 also unplugs the device during playback, but it needs 39 and 53 and records its own HC-16 runs. If its blockers are on main, it can follow this run in the same sitting, after step 6. A 37 closed at its gate (`Status: wontfix` with `Closed at gate:`) counts as done. Edits only the Runs section of `apps/desktop/HARDWARE_CHECKLIST.md`, the new section of `apps/desktop/SPIKE_H3.md`, and `## Comments` lines here and in any ticket set to `needs-triage`. Other run tickets only append, so the edits do not collide.

## Acceptance criteria

- [ ] `apps/desktop/HARDWARE_CHECKLIST.md` has a new Runs entry headed with the date, `54` and the short SHA, with build kind release `.app`, the macOS version, and one result row each for HC-01 to HC-05, HC-16, HC-30, HC-31, HC-32 and HC-35, each with an evidence kind from the checklist
- [ ] The entry's notes quote this launch's `[desktop] bootstrap webmidi=installed` line, 58's line showing QoS on, the `=== Studio loaded at tauri://localhost` line and the first `clock offset=` line, and give the Phase 6 state from 31 and 37
- [ ] HC-01 to HC-05 and HC-16 are `pass`. The only allowed exception is the download half of HC-04 under the condition in step 3 of Before the run. Any must-pass failure on the way has a `## Comments` line here naming the ticket set to `needs-triage`
- [ ] HC-16's Measurements say which line marked the output disconnected (`port output failed` or `port output disappeared`), give the delay from the unplug, quote the `output send rejected` and `[device] disconnect:` lines, give the console `send` result, and list the port ids before and after the replug
- [ ] HC-30's Measurements give the `summ` output for the visible, minimised and hidden states, and the verdict by ear
- [ ] HC-31's Measurements quote any `clock` line (or say there was none) and the first two window lines after the wake, and say whether the device dropped
- [ ] HC-32's Measurements show at least 30 minutes, at least 10 minutes of playback and the file jobs run, with the `summ` output for start and end and the last `lateness session` line
- [ ] HC-35 has at least 3 reads, each with its `Reading 824952 PCM bytes from slot 99` line, and `apps/desktop/SPIKE_H3.md` has the "Release build (54)" section with the per-read KB/s, mean, spread, baseline comparison and Chrome gap
- [ ] Every crossed follow-up trigger has a `## Comments` line here with the numbers and the proposed follow-up
- [ ] `git diff --name-only` for the run's commit lists only `apps/desktop/HARDWARE_CHECKLIST.md`, `apps/desktop/SPIKE_H3.md` and ticket files under `.scratch/desktop-app/issues/`

## Open questions

- Follow-up triggers: the thresholds above (1 ms on `send` p99 for HC-30 and HC-32, twice the visible count and at least 10 for `late_on_arrival`, 20 ms after a wake, the baseline mean minus its spread for HC-35) are proposed defaults. 33's p99 values are bucket edges (…, 2, 3, 5, 10 ms), so "more than 1 ms above" in practice means a step to a higher bucket from 3 ms on. Lower thresholds raise follow-ups for noise; higher ones can hide an audible change. Confirm them before the run, or change them.
- If HC-30 crosses a trigger, which follow-up, if any? The plan covers neither.
  - Rust thread (`send` p99 rises): an App Nap opt-out, `NSProcessInfo` `beginActivityWithOptions` with the latency-critical option, held while a MIDI output is open. Cost: macOS cannot nap the app in the background while it holds a port, which costs battery.
  - Page timers (`late_on_arrival` jumps): Tauri's `backgroundThrottling` window option in `tauri.conf.json` ([`WindowConfig::background_throttling`](https://docs.rs/tauri-utils/latest/tauri_utils/config/struct.WindowConfig.html)). It works only on macOS 14 and later, and keeps the page's timers running while hidden. Moving the sequencer tick off page timers is the other route, but it is a Studio change (D1).
  - Accept: the Studio is used with its window visible, and the result is documented as a known limit.

## Comments

- Author's answer (2026-12-10): the proposed thresholds are confirmed. If HC-30 crosses a trigger, the follow-up depends on the series: a jump in `late_on_arrival` gets `backgroundThrottling` in `tauri.conf.json`; a rise in `send` p99 gets the App Nap opt-out, held while a MIDI output is open. Each becomes a new ticket only when its trigger is crossed.
