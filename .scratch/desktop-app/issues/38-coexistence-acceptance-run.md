# 38: Phase 5 Chrome coexistence check: the warning appears

**Status:** ready-for-human

**Kind:** hardware-verification · **Size:** XS · **Wave:** 4 · **Plan refs:** Phase 5, H2, R5, D8

**What to build:**

Human with the EP-133.
- With the desktop app connected and idle (the release .app, or tauri dev if the release app is not ready), run a sample-library refresh from the Studio in Chrome.
- Confirm the warning appears with the tuned threshold. If H2 shrank 5d, confirm the connect-screen note instead.
- Confirm that a normal single-client session, including a large backup, shows no false warning.
Record the result in the checklist.

**Blocked by:**

- [03: HARDWARE_CHECKLIST.md with the D8 items, the deep-dive additions and a results table](03-hardware-checklist-doc.md)
- [11: Final name and permanent identifier, one-command dev loop, README](11-desktop-identity-dev-loop.md)
- [30: Gated: the 5d warning with H2's threshold, or a connect-screen note](30-unexpected-frames-warning-ui.md)

**Unblocks:** nothing

**Parallel notes:** Can share a session with 51 or 57.

## Acceptance criteria

- [ ] The warning appears when Chrome talks to the device while the desktop app is idle (or the R5 note path is confirmed)
- [ ] No warning appears in a normal single-client session
- [ ] Recorded in the checklist
