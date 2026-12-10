# 51: Phase 5 Save-as run in Chrome and in the desktop app

**Status:** ready-for-human

**Kind:** hardware-verification · **Size:** S · **Wave:** 6 · **Plan refs:** Phase 5, D6, R10

**What to build:**

Human with the EP-133. In Chrome and in the release .app, save a sample WAV, a multi-sample zip, pattern and song exports, and a full backup. For backups, follow the flow 16 chose.
Check that:
- cancelling the picker starts no device job (for backups, as defined by 16's flow);
- a cancel mid-backup works;
- a failed write (read-only folder) leaves the backup unprotected, and the Studio says so;
- overwriting an existing file works;
- the desktop app opens the macOS save panel.
Record the backup duration and whether the flow felt right (the R10 evidence). Record everything in the checklist.

**Blocked by:**

- [03: HARDWARE_CHECKLIST.md with the D8 items, the deep-dive additions and a results table](03-hardware-checklist-doc.md)
- [18: 5c: Save as for one sample WAV and the multi-sample zip](18-studio-sample-save-as.md)
- [29: 5c: protect a backup only after its file is written](29-studio-backup-protect-after-write.md)
- [45: Desktop Save as: dialog and fs plugins plus a showSaveFilePicker shim](45-desktop-save-picker-shim.md)

**Unblocks:** nothing

**Parallel notes:** Can share a session with 38 or 57.

## Acceptance criteria

- [ ] In Chrome, Save as opens the native picker for a sample and for a backup, at the point 16's flow defines
- [ ] Cancelling the picker starts no device job
- [ ] In the desktop app, the same flows open the macOS save panel
- [ ] A failed write is not marked complete; the backup duration and the R10 verdict are recorded
