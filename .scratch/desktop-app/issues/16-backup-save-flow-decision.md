# 16: Decide R10: picker-first or save-after-capture for backups (ADR)

**Status:** ready-for-agent

**Kind:** spike · **Size:** XS · **Wave:** 2 · **Plan refs:** D1, D6, R10, Phase 5 (5c and its acceptance)

**What to build:**

The author picks how "Backup device" saves its zip. An agent may draft the ADR and the plan edits, but the choice under Open questions is the author's. Doc only: no code changes. 29 implements the result.

**Today.** "Backup device" in `apps/studio/src/components/device/SamplesBackupAliasesPanel.tsx` calls the device store's `startBackup`, which awaits `command("backup", {})`. In `apps/studio/src/api/browser-studio-transport.ts`, `case "backup"` then runs, in one hardware-queue job:
1. `captureBackup`, which takes minutes. The filename `EP-133-backup-<ISO time>.zip` is made inside `apps/studio/src/api/ep133/capture-backup.ts` when the capture starts.
2. `downloadBlob`, an `<a download>` click that gives no success or failure signal.
3. `protectSavedBackup(cap.token)`, unconditionally. This is the Worker's `protect-backup` job (`apps/studio/src/api/ep133/worker.ts`). It re-reads the live device and checks it against the captured checksums. It fails if the device changed, or if the Worker dropped the capture: a cancel, a new capture or the end of the device session all clear it.

The stage ends at `done` and the toast says "Device backup complete." even if no file was written. In the desktop app, `<a download>` saves silently to `~/Downloads` (POC_REPORT.md).

**What the plan says now.** D6's "Save as" row, 5c and the Phase 5 acceptance all say picker first: the picker opens at the click, before the device job, and cancelling it cancels the job. R10 names the risk that picking a destination before a minutes-long backup feels wrong, and gives its mitigation: backups fall back to `<a download>`.

**Facts the decision rests on:**
- `showSaveFilePicker` needs transient user activation. Chrome throws a `SecurityError` without it ([spec, "is allowed to show a file picker"](https://wicg.github.io/file-system-access/#is-allowed-to-show-a-file-picker)). Activation expires a short time after the click ([MDN](https://developer.mozilla.org/en-US/docs/Glossary/Transient_activation)). So a picker cannot open on its own when a capture finishes: it needs the original click (a) or a new one (b).
- The spec empties the chosen file at pick time: "Set entry's binary data to an empty byte sequence" ([spec, `showSaveFilePicker`](https://wicg.github.io/file-system-access/#api-showsavefilepicker)). Under picker first, a capture that fails or is cancelled leaves a 0-byte file. If the user picked an older backup to overwrite, that backup is gone before the device is read. 04 adds this fact to D6. HC-27 in the hardware checklist (03) records what Chrome really leaves.
- The desktop shim (45) only calls `dialog.save()` at pick time and writes with `fs.writeFile` on `close()`. A cancelled or failed capture leaves the disk untouched there. The 0-byte and overwrite risk is Chrome's only.
- D1: `apps/studio` must not know which host it runs in. One flow serves both Chrome and the desktop app, unless the author accepts a host switch, which D1 rules out today.
- 08's `saveAsset(options, produce)` covers (a) and (b). For (a), `produce` is the capture and `signal` carries the cancel. For (b), a second click calls it with a thunk that returns the captured bytes.
- Re-running a capture is cheaper than the first run. `capture-backup.ts` caches sample PCM in OPFS and reuses unchanged sounds.

**The ADR.** Create `docs/adr/0001-backup-save-flow.md`. The folder does not exist yet; `docs/agents/domain.md` gives the layout. If another ADR lands first, take the next free number. The ADR holds:
- the context above, with both spec links;
- the three options from Open questions with their tradeoffs, and the chosen one;
- for the chosen option, the exact flow 29 builds:
  - when the picker opens (if it opens at all) and what a cancel there does;
  - what "cancel mid-backup" does to the destination file;
  - when `protectSavedBackup` runs, and what the user sees for "saved", "not saved" and "saved but unverified";
  - where the filename is made (the page or the capture);
- that it applies to the desktop app unchanged (D1), or why not;
- a reopen condition: if 51's R10 verdict says the flow feels wrong, reopen 16 with that evidence before Phase 5 closes.

**Plan edits** in `apps/desktop/PLAN.md`, on top of 04's text:
- D6, the "Save as" row: the backup part of "Picker first" and the "Backups" sentence. Pattern, song and sample exports stay picker first.
- 5c: the bullets on picker timing, "Cancelling the picker cancels the job" and protect after the write.
- Phase 5 acceptance: "opens the native picker … for a backup" and "Cancelling the picker starts no device job".
- R10: mitigation and status. Point it at the ADR and the reopen condition.

**Downstream tickets.** 29 has an "Every option" part and one section per option, (a), (b) and (c), and says the ADR wins where they differ. After the decision, check that the shared part and the chosen option's section match the ADR's exact flow: picker timing, cancel, when protect runs, the stages and toasts, and where the filename is made. If they do not, fix 29 in the same commit. 03 (HC-25 to HC-27) and 51 already defer to "16's flow"; check that they still read correctly.

**Out of scope:** any Studio or desktop code (29, 45); the save helper (08); the hardware run (51).

**Blocked by:**

- [04: Correct PLAN.md with the deep-dive findings](04-plan-corrections.md)

**Unblocks:** 29

**Parallel notes:** Edits D6 after 04, so it does not revert 04's D6 text. 20 also edits the plan (D2, R8), so there is no section overlap. 29, then 51, wait on the decision, so a late answer here delays the Phase 5 run.

## Acceptance criteria

- [x] `docs/adr/0001-backup-save-flow.md` (or the next free number) exists. It covers the options, the 0-byte and overwrite risk with the spec link, the chosen option and its flow, whether it applies to the desktop app, and the reopen condition tied to 51
- [x] In `apps/desktop/PLAN.md`, D6's "Save as" row, 5c, the Phase 5 acceptance and R10 all describe the chosen backup flow and link the ADR. `grep -n "Cancelling the picker" apps/desktop/PLAN.md` shows no line that claims something the chosen flow does not do for backups
- [x] 29's "Every option" part and the chosen option's section match the ADR's flow
- [x] Doc only: no file under `apps/studio`, `apps/desktop/src-tauri` or `crates` changes

## Open questions

- **Which backup save flow?** All three keep picker first for pattern, song and sample exports.
  - **(a) Picker first, as D6 says now.** The picker opens in the "Backup device" click, then the capture runs, then the write, then protect.
    - For: one click, and a cancel in the picker starts no device job. It maps directly onto 08's helper.
    - Against: in Chrome, a failed or cancelled capture leaves a 0-byte file, and picking an older backup destroys it before the capture starts. The timestamped suggested name makes that unlikely, but possible. The picker must open in the click before the store's first `await`, and the page must make the filename before the capture.
  - **(b) Capture, then a "Save backup…" click.** The capture runs first. A new stage shows "Save backup…". Its click opens the picker, then the write, then protect.
    - For: the disk is untouched until there is something to write, and the dialog appears when the user expects it.
    - Against: a second click, a new stage and new i18n strings, and the zip stays in page memory until saved. The author must also decide:
      - what happens if the user never clicks Save, or reloads (the capture is lost, but a re-run reuses the OPFS cache);
      - whether the button times out;
      - that protect fails, giving "saved but unverified", if the device changed or the session ended between the capture and the click.
  - **(c) R10's fallback: backups keep `<a download>`.**
    - For: no new UI and no new picker code for backups.
    - Against: no write signal, so "backup complete" and protect still run whether or not a file was written. That is today's bug, which D6 set out to fix. The desktop app saves the backup silently to `~/Downloads`.
- **Decide now or after evidence?** The choice is made before 51 has timed a real backup. The ADR's reopen condition covers that. The alternative is to block 16 on a hardware timing of a full backup.

## Comments

- Author's decision (2026-12-10): option (a), picker first, decided now rather than after a timed backup. The ADR keeps the reopen condition tied to 51's R10 verdict. The choice was the human part; the ADR, the PLAN.md edits and the check of 29 are agent work, so the status is now `ready-for-agent`.
- Agent (2026-12-10): wrote `docs/adr/0001-backup-save-flow.md` for option (a), updated D6, 5c, the Phase 5 acceptance and R10 in `apps/desktop/PLAN.md`, and checked 29 against the ADR (matches, no change); 03's HC-25 to HC-27 and 51 read correctly with option (a).
