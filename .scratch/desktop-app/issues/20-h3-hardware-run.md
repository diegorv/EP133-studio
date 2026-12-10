# 20: Spike H3 run: attribute the per-page overhead and decide Phase 6

**Status:** ready-for-human

**Kind:** spike · **Size:** S · **Wave:** 2 · **Plan refs:** Phase 6, H3, D2, D7, R8, Out of scope

**What to build:**

Human with the EP-133. Run 10's instrument, find where the desktop app loses time on each 320-byte read page against Chrome (about 1.6 ms by D2's estimate), and record the Phase 6 decision so 31 can open or close. Chrome is measured again in this run. The figures in POC_REPORT.md are not reused.

Setup:
- Check out the local branch `spike/h3-taps` from 10 in its own worktree. Follow its `apps/desktop/h3/README.md` exactly: the WASM build, the commands for each configuration, the log handling (one log file per configuration, moved out of `apps/studio/logs/` before the next one, and 5 s of waiting after the last read) and the join command `node apps/desktop/h3/join.mjs <log file>`.
- Use the read fixture from 03's `apps/desktop/HARDWARE_CHECKLIST.md` ("Reference fixtures"): the WAV with 824,952 bytes of audio in slot 099. If its source name and `shasum -a 256` are not filled in yet, upload it and fill them in. Otherwise check that slot 099 still holds it.
- One client at a time. Nothing else may hold the EP-133: no Chrome tab with the Studio during the desktop runs, the desktop app quit during the Chrome run, and no EP Sample Tool or other MIDI app. Use the same device state for every configuration: no project change and no power cycle between configurations. Leave the Mac's clock alone during the session, because the cross-process hops use wall-clock time.
- All three configurations run against the Vite dev server. The figures therefore describe the dev build and the POC-era bridge. 54 (HC-35) measures the release `.app`.

Runs. Use at least 3 `read-sample` reads of the fixture per configuration, in this order:
1. Desktop, taps on. Check the `on` line from each side, as the runbook says.
2. Desktop, taps off. Check that the log has no `[h3]` line.
3. Chrome, Worker taps on. Record the Chrome version.

Keep every read. Do not drop outliers; the per-read KB/s shows the spread.

Attribution. Use the join output for each configuration. All figures are per page, in ms, as means.
- Per-page time = total seconds of a configuration's reads divided by their total pages. Seconds come from the join's per-read lines, which use the Worker trace and so exist with taps off too.
- Pages: with taps off there are no `w_send` lines, so the join prints no page count for those reads. Use the page count that the join prints per read in the taps-on desktop run. Every read is of the same fixture, so every taps-on read, desktop and Chrome, must show the same page count. If they differ, stop and find out why before computing anything. Use that one count as the denominator for all three configurations.
- Gap `G` = desktop taps-off per-page time minus Chrome's per-page time.
- Tap cost = desktop taps-on worker period minus desktop taps-off per-page time.
- The worker period is the sum of four Worker-side rows, which exist in both the desktop and Chrome runs: `outside worker`, `reply→silence`, `silence(6)` and `next request`. For each row, record the desktop mean, the Chrome mean and the difference.
- The `outside worker` row on the desktop splits into the desktop-only rows `worker→pump`, `ipc out`, `midir send`, `device`, `channel send`, `ipc in` and `page→worker`. `device` is the time from the `midir` send to the reply's input callback, on Rust's monotonic clock. It replaces D2's inferred "about 4 ms" on the device. Chrome's own MIDI overhead is Chrome's `outside worker` minus the desktop `device` mean. This assumes the device takes the same time for both clients. Record it, because it replaces D2's assumption that Chrome's overhead is zero.
- Cross-checks:
  - the join's sum of the ten chained hops against the desktop worker period;
  - the `ipc out` mean against the `ipcAvg` in the bridge's 5 s stats lines (`bridge 5s: …` from the polyfill's `log()`), for taps on and for taps off.

Reliability. The result is unattributable when either of these holds:
- the tap cost is more than half of `G`;
- the chained-hop sum differs from the worker period by more than a quarter of `G`.

In that case, first look for missing tap lines or a clock step and run again. If it still holds, the outcome is accept.

Decision. A row dominates if it accounts for at least 50% of `G`. For the four Worker-side rows, that is the desktop-minus-Chrome difference. For the desktop-only rows other than `device`, it is the desktop mean. If more than one row qualifies, the largest one decides, and the others are recorded.

| Dominant row | Outcome |
|---|---|
| `silence(6)` | R8 holds: WKWebView stretches the Worker's timer. Accept the gap, as R8 says. |
| `reply→silence` or `next request` | Worker or WASM work runs slower in WKWebView. Write a Studio/Worker proposal, or accept if no Worker change would shorten it. Give the reason. |
| `midir send` | The command body holds the main thread. Fix in 31: `#[tauri::command(async)]` on `midi_send` in `apps/desktop/src-tauri/src/main.rs`. The send itself takes the same time on another thread, so 37's re-measure decides whether the fix stays. |
| `ipc out` | Outbound page → Rust. `pump()` in `polyfill.js` sends `midi_send` as a JSON `invoke` with `Array.from(data)` number arrays. `async` does not shorten this hop: for a sync command, arrival and start are the same main-thread moment (H3). The candidate fix is a raw invoke body for `midi_send`, read through `tauri::ipc::Request`. It needs the author's OK (see Open questions). If the author says no, or has not answered, the outcome is accept. If the author says yes, the note names the raw invoke body as its own scope, outside 31, and 31 goes to `needs-triage` at its gate. |
| `ipc in` or `channel send` | Inbound Rust → page over `Channel<Vec<u8>>` (`midi_open_input` in `main.rs`). Fix in 31: a raw-byte channel, the exception that D7 and Out of scope allow. D2 notes that payloads under 1024 bytes still go through `eval`, so expect a small gain. 37 decides whether the fix stays. |
| `worker→pump` or `page→worker` | Page-side JS between the Worker and the polyfill. If the evidence puts the time inside `polyfill.js`, fix it in 31. If it is in the Studio's transport (`browser-transport.ts`), write a Studio/Worker proposal. |
| none | Unattributable. Accept the gap (Phase 6: "If no cause is clear, the gap is accepted"). |

If the outcome is a Studio/Worker proposal, this ticket writes it, in the spike note, with no code. It names the change, the files, the expected gain per page and in KB/s, and the H3 rows behind it. 31 only makes desktop fixes.

What lands on the main line, in one commit:
- `apps/desktop/SPIKE_H3.md`, the path 03 fixes, next to `SPIKE_PROD_BUILD.md`. It holds:
  - the date, the `spike/h3-taps` commit SHA and the base commit it was cut from (`b70a8d3`, see 10), the macOS and Chrome versions, and the fixture's SHA-256;
  - for each configuration, the read count and the KB/s per read;
  - the join reports for desktop taps on and for Chrome, pasted verbatim, and the taps-off per-read lines;
  - the attribution: `G`, the tap cost, the four Worker-side rows (desktop, Chrome and difference), the desktop-only rows with their share of `G`, `device`, Chrome's own overhead, and both cross-checks;
  - the decision with its reason, and the proposal if there is one;
  - if the dominant row is `ipc out`: an "Outbound fix" line in the decision section with the author's answer to the open question (yes or no) and its date. 31's gate reads this line.
- `apps/desktop/PLAN.md`, edited after 04's text:
  - D2's per-page bullet: replace the estimates with the measured device time, the per-page times for Chrome and the desktop, and `G`. Label them as dev-server figures on the POC-era bridge, and link SPIKE_H3.md.
  - The R8 row: the measured `silence(6)` in the desktop app and in Chrome, and whether R8 held.
  - Phase 6: point "recorded in this file or in the POC report" at SPIKE_H3.md.
- The fixture fields in `HARDWARE_CHECKLIST.md`, if this run filled them in.

Out of scope:
- The upload path (see Open questions).
- Any code change on the main line. Fixes are 31's.
- Editing POC_REPORT.md, which stays the POC's record.
- Merging or pushing `spike/h3-taps`. Keep the branch until 31 and 37 are closed. The raw logs stay outside the repo (`*.log` is ignored); SPIKE_H3.md says where they are.

**Blocked by:**

- [03: HARDWARE_CHECKLIST.md with the D8 items, the deep-dive additions and a results table](03-hardware-checklist-doc.md)
- [04: Correct PLAN.md with the deep-dive findings](04-plan-corrections.md)
- [10: Spike H3: per-page timestamp taps and a join script (throwaway branch)](10-h3-instrumentation.md)

**Unblocks:** 31

**Parallel notes:** Edits PLAN.md after 04, and does not revert its text. 16 also edits PLAN.md (D6/R10), so rebase onto whichever lands first. Never run in the same session as H2 (19), or in the same session as another timing run (37, 52, 54, 56), because a second client corrupts the figures.

## Acceptance criteria

- [ ] `apps/desktop/SPIKE_H3.md` exists on the main line with every item listed above, including at least 3 reads for each of the three configurations, Chrome measured in this run, and both cross-checks
- [ ] The decision is one row of the table above, and the note says which row dominated, or that none did, with its share of `G`
- [ ] If the outcome is a fix, the note names the 31 option. If it is a proposal, the note has the proposal section. If it is accept, the note says 31 and 37 close as not needed
- [ ] If `ipc out` dominated, the decision section has the "Outbound fix" line with the author's yes or no. On yes, the note names the raw invoke body as a separate scope and says 31 goes to `needs-triage`. On no, the outcome is accept
- [ ] The note states the page count used as the per-page denominator, and that the taps-on desktop and Chrome reads all showed it
- [ ] `grep -n "SPIKE_H3" apps/desktop/PLAN.md` finds the D2, R8 and Phase 6 edits, and D2 and R8 carry the measured figures labelled as dev-server figures
- [ ] Slot 099 is checked against the fixture's SHA-256 in `HARDWARE_CHECKLIST.md`, or this run filled that field in
- [ ] The commit's `git show --stat` lists only `SPIKE_H3.md`, `PLAN.md`, `HARDWARE_CHECKLIST.md` and this ticket file. `spike/h3-taps` is not merged or pushed

## Open questions

- H3 scope (10/20): include the upload path (−8%) as a second run, or keep it out of scope? Out of scope is the default, as in 10. Including it needs 10's write-direction taps first, then a fourth and fifth configuration here.
- Decision thresholds: is "one row is at least 50% of `G`" the right bar for one dominant cause? The same goes for the reliability limits (tap cost at most half of `G`, chained sum within a quarter of `G`). A lower bar opens 31 more often, for a smaller expected gain. Confirm the numbers before the run, or change them.
- Outbound fix: if `ipc out` dominates, may 31 replace `midi_send`'s JSON arguments with a raw invoke body? The plan's exception (D7, Out of scope) names only raw-byte channels, which carry the inbound direction. A page request is a short SysEx frame, so JSON encoding may not be where the time goes. The note must then give the expected gain. If no, an `ipc out` result means accept.

## Comments

- Author's answer (2026-12-10): the ticket's defaults stand. The upload path stays out of scope. The 50% bar for a dominant row and both reliability limits are confirmed. No raw invoke body for `midi_send`: if `ipc out` dominates, the outcome is accept.
