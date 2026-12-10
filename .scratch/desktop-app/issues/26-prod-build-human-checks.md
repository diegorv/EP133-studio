# 26: Phase 0 human checks: Finder drop, blob download and Auto-connect without a device

**Status:** ready-for-human

**Kind:** hardware-verification · **Size:** XS · **Wave:** 3 · **Plan refs:** Phase 0, D3, D6

**What to build:**

A person on a Mac runs the hand checks that 13 lists in `apps/desktop/SPIKE_PROD_BUILD.md`. No EP-133 is needed. The checks run on 13's probe build and cover the Phase 0 items a script cannot do: "a Finder drop delivers `File` objects", "a blob `<a download>` saves a file", and the Studio's connect path with no device attached. There is no code and no commit on the probe branch.

Get the build:
- `SPIKE_PROD_BUILD.md` names the probe branch (`spike/prod-build-probe`), its commit SHA, the build and run commands, and the results-file path (`/tmp/ep133-prod-probe.ndjson`). The branch is local and was never pushed. Run on the Mac where 13 ran, or ask the author to push it.
- Check out that commit in its own worktree. Confirm that `apps/desktop/src-tauri/src/main.rs` calls `.disable_drag_drop_handler()` on the `WebviewWindowBuilder` chain (01). Without that call, wry swallows the drop (D6) and check 1 proves nothing. If the call is missing, stop and report it.
- Delete the results file, then build and open the .app with the note's commands. The toolchain is the one in 01 and 13: the `wasm32-unknown-unknown` target and wasm-bindgen-cli 0.2.130. Two windows open: `probe` with the probe page, and `main` with the real Studio.
- When a check fails, open Web Inspector (right-click, Inspect Element; 01 builds with the `devtools` feature) and copy the console errors.

Checks:
1. Finder drop, in the `probe` window. Drag one real `.wav` file from Finder onto the drop zone, then drag two files together. Expected: the results file gets one line per drop, and the count, names, sizes and types match Finder. If no line appears, the drop event never reached the page.
2. Blob download, in the `probe` window. Run `ls -lt ~/Downloads | head` before and after you click the download button. Expected: a file is saved to `~/Downloads` with no dialog. The POC saw this only on the http dev origin. Record whether a file appeared, its full path and size, and whether any dialog opened. Click a second time, then record whether the file was overwritten, a renamed copy was saved, or you were asked.
3. Studio export, in the `main` window. The Studio's saves do not click inside the user's click. `downloadAsset` and `downloadBlob` in `apps/studio/src/components/ui/download.ts` click the blob anchor after an `await`. So does the `<a download>` fallback of 08's save helper. The Studio starts on the browser simulator, so this works with no device. In the beat view's pattern editor, open the Export menu and pick "MIDI (.mid)". Expected: `pattern.mid` saves as in check 2. Record the same facts as in check 2.
4. Auto-connect with no device, in the `main` window. With no EP-133 plugged in, open the top-bar connection menu (its `aria-label` starts with "Hardware connection:") and choose "Auto-connect EP-133". Expected: the "Couldn’t connect to MIDI" toast with the `midiPortMissing` text, "No EP-133 MIDI port was found. Check the USB cable and make sure the device is switched on." That text maps from the "No EP-133 MIDI port pair found" error in `BrowserTransport.connect` (`apps/studio/src/api/browser-transport.ts`, mapped in `apps/studio/src/components/ui/toast.tsx`). The R1 symptom is the `midiBrowser` text, "Open Studio in Chrome on localhost or HTTPS to use Web MIDI.", which comes from the guard on `isSecureContext`, `navigator.requestMIDIAccess` and `navigator.locks`. Copy the toast text exactly, including its Details. If 13's results file has no Studio shell lines, also record whether the Studio rendered, with a screenshot.

Record: on the main line, fill in a result for each item in 13's hand-check list in `apps/desktop/SPIKE_PROD_BUILD.md`, and add check 3. Above the list, give the date, the macOS version (`sw_vers -productVersion`) and the probe commit SHA. Give each check expected, observed and pass. Paste the results-file lines for the drops.

What a result means:
- Downloads (checks 2 and 3). Until 45 adds the save-panel shim, every download in the release .app goes through a blob `<a download>`. If either check saves no file, the note says that the download half of HC-04 (POC criterion 4) is an expected failure in the release .app until 45. Add the same note to the HC-04 row of `apps/desktop/HARDWARE_CHECKLIST.md`. 40 and 43 then record that half as expected to fail until 45. Open questions has the alternative.
- Finder drop (check 1). If no `File` arrives, record that. Tell the author that HC-11 and HC-12 in 40 would fail and that a follow-up ticket is needed before 40.
- Auto-connect (check 4). Compare the toast with 13's D3 outcome. The two disagree if you see the `midiBrowser` text when the outcome is "none", or the `midiPortMissing` text when 13 chose a fallback. Record the disagreement and tell the author, because 27's gate rests on 13's outcome. Any other text (the SysEx permission text, or a bridge error under Details once 05 lands) points at the polyfill or the bridge, not D3. Record it and tell the author.

Out of scope: the D3 decision (13, 27); drops onto the real Studio library and in-page drags (HC-11 to HC-14, run in 40); the save panel (45, 51); repeating the checks on 27's fallback build (40 runs the final build).

**Blocked by:**

- [03: HARDWARE_CHECKLIST.md with the D8 items, the deep-dive additions and a results table](03-hardware-checklist-doc.md)
- [13: Phase 0 spike: probe the release .app and choose the D3 outcome](13-prod-build-probe.md)

**Unblocks:** 40

**Parallel notes:** No code. Edits only `apps/desktop/SPIKE_PROD_BUILD.md`, plus the HC-04 row of `apps/desktop/HARDWARE_CHECKLIST.md` if a download fails. 27 also writes to the spike note, so whichever merges second rebases. This ticket gates D3 only when check 4 contradicts 13. 40 needs the download and drop results.

## Acceptance criteria

- [ ] `apps/desktop/SPIKE_PROD_BUILD.md` has the hand-check results with the date, macOS version and probe commit SHA, and expected, observed and pass for checks 1 to 4
- [ ] Drop: the results-file lines for the single-WAV drop and the two-file drop are pasted, or the note says that no line appeared
- [ ] Downloads: for the probe button and for the Studio export, the note says whether a file was saved, its path and size, any dialog, and what the second click did
- [ ] Auto-connect: the exact toast text, which key it maps to (`midiPortMissing`, `midiBrowser` or other), and whether it agrees with 13's D3 outcome
- [ ] The note has one verdict line for each result: downloads save in the release .app or are an expected failure until 45; the Finder drop works or needs a follow-up before 40; Auto-connect agrees with 13 or the author was told. If a download failed, the HC-04 row in `apps/desktop/HARDWARE_CHECKLIST.md` carries the expected-failure note
- [ ] With 13's rows, every Phase 0 probe item in PLAN.md has a recorded result
- [ ] `git diff --name-only` for this ticket's merge lists only `apps/desktop/SPIKE_PROD_BUILD.md`, plus `apps/desktop/HARDWARE_CHECKLIST.md` if a download failed

## Open questions

- Only if check 2 or 3 saves no file: how does Phase 1 treat downloads?
  - (a) Expected failure until 45. 40 and 43 record the download half of HC-04 as failing until 45. Phase 1 acceptance goes ahead with a known gap: until 45, a release build cannot save patterns, samples or backups.
  - (b) Move 45 ahead of Phase 1 acceptance by adding 45 to 40's Blocked by. 45 waits for 08 and 36, and 36 waits for 14, 15, 25 and 27. 40 would move from wave 5 to after 45, so Phase 1 acceptance waits on Phase 2's polyfill pipeline.

## Comments

- Author's answer (2026-12-10): option (a). If check 2 or 3 saves no file, that is an expected failure until 45. 40 and 43 record the download half of HC-04 as failing until 45 lands, and 40's Blocked by is unchanged.
