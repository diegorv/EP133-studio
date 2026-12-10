# 40: Phase 1 hardware acceptance run

**Status:** ready-for-human

**Kind:** hardware-verification · **Size:** S · **Wave:** 5 · **Plan refs:** Phase 1, D5, D6, D8, D9, R4, R7

**What to build:**

A person with the EP-133 and a Mac runs the "40 Phase 1" row of the Run coverage table in `apps/desktop/HARDWARE_CHECKLIST.md` (03) on the release `.app`. They append one entry under Runs. The items, how to run them and their pass rules are in the checklist, under the ids HC-01 to HC-15. This ticket gives the order, the setup, what counts as evidence in this build, and what a failure does. There is no code.

Paths used below:
- `APP` is `/Applications/EP-133 Studio.app`. The binary is `$APP/Contents/MacOS/ep133-desktop` (names from 11).
- `LOGS` is `~/Library/Logs/io.github.diegorv.ep133-studio/`. The active file is `EP-133 Studio.log`, and rotated files sit next to it (25), so grep `"$LOGS"*.log`.

Before the run:
1. Check that the blockers are on main. 27 and 32 also count as done when closed: 27 as not needed, 32 as superseded by 36. If 36 has landed, the build runs the TS polyfill instead of `polyfill.js`, which is fine.
2. Read 26's verdict lines in `apps/desktop/SPIKE_PROD_BUILD.md`.
   - If 26 says the Finder drop needs a follow-up, do not start: HC-11 and HC-12 would fail. Tell the author.
   - If 26 says blob downloads save no file, the HC-04 row carries 26's expected-failure note. Then the download half of HC-04 is recorded as `fail`, expected until 45, and does not block this ticket. The upload half must still pass.
3. Quit every `pnpm tauri dev` and Studio dev server. `lsof -nP -iTCP:5175 -sTCP:LISTEN` prints nothing. A running dev build holds the single-instance socket, and the release app would then exit silently (23). Close any Chrome tab with the Studio and the EP Sample Tool (one client only).
4. From `apps/desktop`, run `pnpm tauri build`, then install with the README's lines: `rm -rf "$APP"`, then `cp -R "src-tauri/target/release/bundle/macos/EP-133 Studio.app" /Applications/`.
5. `plutil -extract CFBundleIdentifier raw "$APP/Contents/Info.plist"` prints `io.github.diegorv.ep133-studio`. This is the permanent identifier that keys the webview storage (R7). If it prints anything else, stop.
6. Write down `git rev-parse --short HEAD` and `sw_vers -productVersion` for the entry heading.

The run, in this order:
1. HC-06, then HC-01. Start the app from Finder with the EP-133 plugged in. Run "Auto-connect EP-133" from the top-bar connection menu.
2. HC-07. Bring another window to the front, then run `open -n "$APP"` and, 5 s later, `pgrep -x ep133-desktop`. Minimise the Studio window (⌘M), then run `"$APP/Contents/MacOS/ep133-desktop"; echo $?` and `pgrep -x ep133-desktop` again. Both times, the Studio window must come to the front by itself, `pgrep` must print the first PID only, and the direct run must print `0`. 23's agent checks cover only the exit and the process count. This step is the only check that the window is focused.
3. HC-02 to HC-05. HC-02 and HC-04 are the first runs of the Studio's file-session Worker under the release origin (13 probed only a stand-in Worker). If either fails, copy the devtools console errors (right-click, Inspect Element; 24 keeps devtools on).
4. HC-11 to HC-14: drops from Finder and the in-page drags. They test 01's `.disable_drag_drop_handler()` on the window builder. The in-page drags (`application/x-ep133-slots`, `text/koii-studio-name`, `text/koii-studio-section`) have never been run in the app.
5. HC-08 to HC-10: audio input. The first recording shows the macOS microphone prompt; allow it. If you clicked "Don't Allow" by mistake, run `tccutil reset Microphone io.github.diegorv.ep133-studio` and retry. For HC-10, quit with ⌘Q and start the app again from Finder.
6. HC-15: one replug. Before unplugging, run `grep -hE 'port (input|output) (appeared|disappeared|renamed)' "$LOGS"*.log | tail -n 20` to get the ids at connect. Unplug, wait 5 s, replug, run Auto-connect, and run the same grep. Quote the disappeared and appeared lines for the EP-133's input and output with their ids. Use whichever polyfill the build has: `polyfill.js` tags its lines `[tauri-poc]` (32), the TS polyfill uses 15's format. Write the ids before and after, and whether they changed, in the Measurements block (R4).

Evidence in this build. Until 44 and 17 land, the release `.app` logs only Rust, bridge and polyfill lines. With `polyfill.js`, those are the startup line (25), the `webview probe:` line, the `bridge 5s:` stats line (written every 5 s while the bridge is used) and the port transitions (32). With the TS polyfill, the probe line is 36's `bootstrap webmidi=<installed|native> isSecureContext=<bool> locks=<bool> ua=…` line, which replaces `webview probe:`, and the `bridge 5s:` line is gone (15). The bridge activity line is then 33's `lateness window` line, if 33 is in the build. The Studio's own debug log is off outside development (`apps/studio/src/api/debug-log.ts`). So HC-01 to HC-05 and HC-08 to HC-14 are evidenced by `UI`, `ear` or `file`, as the checklist's evidence column says. PLAN.md Phase 1's "the log file shows the evidence" is met by quoting the bridge and polyfill lines from this session. If you also want Studio log lines (connect ms, name count, read-back), run HC-01 to HC-05 once more under `pnpm tauri dev` and record them as a separate entry with build kind `tauri dev`. That is optional and does not replace the release run.

Must pass in this run: HC-01 to HC-07, HC-11 to HC-14, and HC-08 and HC-09. HC-08 and HC-09 must pass because this is the only check on the device of 24's usage description, entitlement and ad-hoc signature; 03's coverage row agrees. HC-10 and HC-15 are record only.

When a must-pass item fails:
- Record `fail` with what was seen. Rerunning it later is a new entry, and earlier entries stay as they are (03).
- Add a `## Comments` line to this ticket naming the item and the likely owner: 23 for HC-07, 24 for HC-08 and HC-09, 01 for HC-11 to HC-14, 11 or 27 for HC-06. Reopen that ticket (`Status: needs-triage`) with the evidence. For HC-08 and HC-09, the evidence is the output of `codesign -dv --verbose=2 "$APP"` and `codesign -d --entitlements - "$APP"`.
- This ticket stays open until every must-pass item has a `pass`, apart from the HC-04 download exception above.

Same session as 41. 41 needs 34's notification logger in the build, so to do both with one setup, build from a commit that has 32 (or 36) and 34. 41 can run on that same release `.app`. 43 can join if 36 has landed.

Out of scope: HC-16 to HC-35, the save panel (45, 51), a check that OPFS backup checkpoints survive a rebuild (R7 is covered here only by the identifier check), and the icon's look.

**Blocked by:**

- [03: HARDWARE_CHECKLIST.md with the D8 items, the deep-dive additions and a results table](03-hardware-checklist-doc.md)
- [23: Single-instance plugin that focuses the existing window](23-single-instance.md)
- [24: Microphone usage description, audio-input entitlement, ad-hoc signing and the devtools decision](24-mic-permission-signing.md)
- [26: Phase 0 human checks: Finder drop, blob download and Auto-connect without a device](26-prod-build-human-checks.md)
- [27: Gated: the D3 secure-context fallback, re-probed until every item passes](27-d3-fallback.md)
- [32: POC polyfill logs to the file; port transitions logged with ids](32-poc-polyfill-log-and-port-ids.md)

**Unblocks:** nothing

**Parallel notes:** Edits only the Runs section of `apps/desktop/HARDWARE_CHECKLIST.md`, plus `## Comments` lines here and in any ticket it reopens. Other run tickets also only append entries, so the edits do not collide. Combine with 41.

## Acceptance criteria

- [ ] `apps/desktop/HARDWARE_CHECKLIST.md` has a new Runs entry headed with the date, `40` and the short commit SHA. It gives the build kind (release `.app`, ad-hoc signed) and the macOS version, and has one result row for each id from HC-01 to HC-15, each with an evidence kind from the checklist
- [ ] HC-07's notes give the `pgrep -x ep133-desktop` output after `open -n` and after the direct run, the direct run's exit status `0`, and that the window came to the front both times
- [ ] HC-01 to HC-07 and HC-11 to HC-14 are `pass`. The only allowed exception is the download half of HC-04, recorded as `fail` and expected until 45, when the HC-04 row carries 26's expected-failure note
- [ ] HC-08 and HC-09 are `pass`: the prompt appeared and the take was recorded after allowing it. HC-10's result is recorded
- [ ] The entry quotes these lines from `"$LOGS"*.log` for this session: the startup line, the probe line (`webview probe:` with `polyfill.js`, `bootstrap webmidi=` with the TS polyfill), and one bridge activity line from the pattern playback (`bridge 5s:`, or 33's `lateness window` with the TS polyfill). If the build logs no bridge activity line, the notes say so and name the polyfill in the build
- [ ] The Measurements block has the EP-133 port ids before and after the replug, whether they changed, and the quoted disappeared and appeared lines
- [ ] Every must-pass item that failed on the way has a `## Comments` line here naming the ticket that was reopened
- [ ] `git diff --name-only` for the run's commit lists only `apps/desktop/HARDWARE_CHECKLIST.md` and ticket files under `.scratch/desktop-app/issues/`

## Comments

- Author's answer (2026-12-10): No product decision here. Scheduling: the agent tickets carry on without waiting for this run, and the hardware runs are grouped into sessions: 26 (no device); 19 + 20; 40 + 41 + 43; 52 + 51 + 38 + 54 + 57.
