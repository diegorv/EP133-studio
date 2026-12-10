# 51: Phase 5 Save-as run in Chrome and in the desktop app

**Status:** ready-for-human

**Kind:** hardware-verification · **Size:** S · **Wave:** 6 · **Plan refs:** Phase 5, D6, R10

**What to build:**

Human with the EP-133. Run checklist items HC-22 to HC-29 (Save as) from `apps/desktop/HARDWARE_CHECKLIST.md`, once in Chrome and once in the release `.app`. Append one Runs entry per host, so two entries. Record the backup duration and the R10 verdict in Measurements. This is PLAN.md's Phase 5 acceptance for Save as ("opens the native picker for a sample and for a backup", "Cancelling the picker starts no device job", "the same flows open the macOS save panel") and R10's "Phase 5 hardware run". No code changes.

Before the run:
1. Read 16's ADR (`docs/adr/0001-backup-save-flow.md`, or the number 16 used) and the commit message of 29. They name the backup option, which decides where the backup's save panel opens:
   - (a) in the "Backup device" click, before the capture;
   - (b) in the "Save backup…" click, after the capture (stage `captured`);
   - (c) nowhere: the backup keeps `<a download>`. Record the backup parts of HC-26 and HC-28 as `n/a`.
2. Chrome. On a clean checkout, first run `pnpm install` and `pnpm --filter @ep133/studio build:wasm`. Then run `pnpm --filter @ep133/studio dev` and open http://127.0.0.1:5175 in Chrome. Dev mode writes the Studio's page and Worker lines to `apps/studio/logs/ep133-debug.log`, which is the evidence for the cancel checks.
3. Desktop. Use the release `.app` built as the desktop README says (HC-06), from the same commit. Its log is in `~/Library/Logs/io.github.diegorv.ep133-studio/`. The Studio's page and Worker lines reach that file only through 44's sink and 17's Worker flag. Without them, a release build logs no job lines.
4. One client at a time. Close the Chrome tab before you open the desktop app, and quit the desktop app before the Chrome half. Keep the EP Sample Tool and other MIDI apps closed.
5. Make an empty folder for the saved files, for example `~/ep133-save-as`, and save everything there.

Evidence for "no device job". Each Worker job logs `[worker] job #<n> <kind> start …`. A sample read is `read-sample`, a backup capture is `capture-backup`, and the post-write check is `protect-backup`. Only lines after the click count: selecting a sample in the Backup & Aliases panel already reads it once for the waveform. Pattern and song exports run in WASM and read nothing from the device, so for them a cancel only has to write no file and show no toast.

Per host, run:
- HC-22. One sample WAV from the sample library (one slot selected, Download), and one from the Backup & Aliases panel's "⬇ WAV". Evidence: `file`, with path and size.
- HC-23. Two or more slots selected in the sample library, "Download (N)". The suggestion is `EP-133 Samples.zip`. Check it with `unzip -l`.
- HC-24. The beat editor's Export menu, both items (`.mid` and `.musicxml`), with a pattern that has no errors. The song screen's Download MIDI and Download MusicXML. The Export menu item is the one most likely to lose the click's user activation: in Chrome that shows as "Couldn’t save the file" with no panel, which is a fail.
- HC-25. A full backup with "Backup device". From the log, record the capture time from the `capture-backup done in <ms> ms` line. From the progress line, record the total and the "N unchanged" count. Also record the zip's size, and that the `protect-backup start` line comes after the file is written. Chrome (origin 127.0.0.1:5175) and the desktop app keep separate backup caches, so the first backup on each host reads every sample. Use that first backup for the duration.
- HC-26. Cancel the panel for a library WAV, the zip, a pattern export, and the backup at the point its option opens the panel. Under (b), the stage stays `captured`, and a second "Save backup…" can still save.
- HC-27. Start a backup and press "Cancel" while the progress runs. Record what is left at the destination (`ls -l`). Record whether the log still shows `capture-backup done` after the cancel: 29 leaves the Worker capture running to the end.
- HC-28. Failed write. Under (a), pick a file in a subfolder, then run `chmod a-w` on that subfolder while the capture runs. Under (b), the write follows the click at once. So make an existing file locked (`chflags uchg <file>`), then pick it in "Save backup…" and confirm the replace. If the write still succeeds, record that, and repeat with the other method. If the panel refuses the destination up front, record that as the result, as HC-28 allows. Afterwards, undo it with `chmod u+w` or `chflags nouchg`.
- HC-29. Overwrite. Save a different slot's WAV over the file from HC-22. The panel asks before it replaces the file. Then `shasum` shows the content changed. In the desktop app, save to the same path a second time, so a path the dialog already granted is written again.

What "marked saved" means. Saved: the "Device backup complete." toast, and a `protect-backup start` line after the write. A cancel or a failed write shows neither. After a failed write, the Studio says so: 08's "Couldn’t save the file" toast. Under (a), also 29's `not-saved` stage and its "Backup not saved" toast, or the copy 29 landed. Under (b), the stage stays `captured`.

R10 verdict. After both hosts, add one Measurements line: `R10 verdict: ok`, or `R10 verdict: feels wrong — <why>`, with the backup duration and the option tested. If it feels wrong, reopen 16, as the ADR's reopen condition says. Set 16's Status to `needs-triage`, and append the evidence under a `## Comments` heading in `16-backup-save-flow-decision.md`: the duration, the host, and what felt wrong. Do this before Phase 5 is closed.

Out of scope:
- the coexistence items HC-20 and HC-21 (38);
- any code, PLAN.md or ADR change;
- fixing a failed item. Each fail is recorded, and a fix is a new ticket.

**Blocked by:**

- [03: HARDWARE_CHECKLIST.md with the D8 items, the deep-dive additions and a results table](03-hardware-checklist-doc.md)
- [18: 5c: Save as for one sample WAV and the multi-sample zip](18-studio-sample-save-as.md)
- [29: 5c: protect a backup only after its file is written](29-studio-backup-protect-after-write.md)
- [44: The desktop bootstrap supplies the Studio debug sink](44-desktop-debug-sink.md)
- [45: Desktop Save as: dialog and fs plugins plus a showSaveFilePicker shim](45-desktop-save-picker-shim.md)

**Unblocks:** nothing

**Parallel notes:** Edits only the Runs section of the checklist, plus 16's file if the R10 verdict reopens it. Can share a session with 38 or 57. After 38's two-client run, close Chrome and switch the EP-133 off and on first. A backup holds the device for minutes, so never run this during a timing or throughput run (20, 37, 52, 54, 56).

## Acceptance criteria

- [ ] `apps/desktop/HARDWARE_CHECKLIST.md` has two Runs entries for ticket 51, one for Chrome (with its version, on the Vite dev server) and one for the release `.app`. Each has the fixed fields and names the backup option from 16's ADR
- [ ] On each host, HC-22 to HC-24 are recorded with `file` evidence. The panel (Chrome's native picker; the macOS save panel in the desktop app) opened for the library WAV, the panel's "⬇ WAV", the zip, both pattern Export items and both song downloads
- [ ] On each host, HC-26 is recorded with `log` evidence. After each cancel, there is no new `read-sample start` line and no file. Under 16's option (a) or (b), the backup's cancel at the point the flow defines shows no new `capture-backup start` line (a) or no `protect-backup start` line (b), and no file. Under (c), the backup cancel is recorded as `n/a`
- [ ] On each host, HC-25, HC-27 and HC-28 are recorded. Under 16's option (a) or (b), the panel opened for the backup at the point the flow defines. Under (c), HC-28 is recorded as `n/a`. After the cancel and after the failed write, there is no `protect-backup start` line and no "Device backup complete." toast. The failed write shows the Studio's failure message (`UI`)
- [ ] On each host, HC-29 is recorded
- [ ] Measurements hold the capture time from the `capture-backup done in` line, the total and "unchanged" counts, the zip size, and the `R10 verdict:` line. If the verdict is "feels wrong", 16 is `needs-triage` with the evidence under `## Comments`
- [ ] `git show --stat HEAD` lists only `apps/desktop/HARDWARE_CHECKLIST.md`, plus `16-backup-save-flow-decision.md` if 16 was reopened

## Comments

- Author's answer (2026-12-10): No product decision here. Scheduling: the agent tickets carry on without waiting for this run, and the hardware runs are grouped into sessions: 26 (no device); 19 + 20; 40 + 41 + 43; 52 + 51 + 38 + 54 + 57.
