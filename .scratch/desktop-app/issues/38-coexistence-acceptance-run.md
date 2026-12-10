# 38: Phase 5 Chrome coexistence check: the warning appears

**Status:** ready-for-human

**Kind:** hardware-verification · **Size:** XS · **Wave:** 4 · **Plan refs:** Phase 5, H2, R5, D8

**What to build:**

Human with the EP-133. Run checklist items HC-20 (another client on the device) and HC-21 (one client, no false warning) from `apps/desktop/HARDWARE_CHECKLIST.md`, and append one entry under its Runs section. This is PLAN.md's Phase 5 acceptance line "the warning appears when Chrome talks to the device while the desktop app is idle". No code changes.

Before the run:
1. Read the first lines of `apps/desktop/SPIKE_H2.md` (19) and the commit 30 landed. They decide what to check:
   - `R5 verdict: keep`: 30 took path A. The desktop app shows an info toast, "Another program may be using the EP-133." (the English text of the key 30 added to `apps/studio/src/i18n/locales/notifications.ts`). Note the threshold and window from the constants in `apps/studio/src/api/ep133/unexpected-frames.ts`, and 30's show rule (once per device connection, or a cooldown).
   - `R5 verdict: shrink`: 30 took path B. There is no toast. The connection menu (`ConnectionMenu.tsx`, opened from the sidebar) shows a note telling the user to keep other programs that use the EP-133 closed.
2. Desktop build. Use the release `.app` from `/Applications` if 40 recorded HC-06 as a pass. Otherwise run `pnpm tauri dev` from `apps/desktop`, as the desktop README says. The release app has no Studio debug log until 17 and 44 land, so there the toast is the only evidence. Under tauri dev, the Worker's lines also reach `apps/studio/logs/ep133-debug.log`.
3. Chrome build. Serve the Studio to Chrome from a production build: `pnpm --filter @ep133/studio build`, then `pnpm --filter @ep133/studio exec vite preview --port 4173 --strictPort`, and open http://127.0.0.1:4173. The port flag is required: the preview config also takes 127.0.0.1:5175 with `strictPort`, and tauri dev already holds that port. A production build keeps Chrome's Studio out of the debug log (`debugLogEnabled` in `apps/studio/src/api/debug-log.ts` is on only in development mode). Do not open Chrome on 5175, even if the desktop README suggests it. Use one Chrome tab, allow MIDI when asked, and keep the EP Sample Tool and other MIDI apps closed.

Order. Run HC-21 first, because a two-client run can wedge the device.

HC-21, one client only (path A only; record `n/a` under path B, where no warning exists):
- No Chrome tab with the Studio open. Start the desktop app, run "Auto-connect EP-133", let the sample library load, then press "Refresh sample library" once.
- Open the Backup & Aliases panel and run "Backup device" to the end. The backup must read from the device. The progress line shows "N unchanged" for samples reused from an earlier backup's cache. Record that N, the total and the duration. If most samples were reused, the run does not count; use a build or origin with no earlier backup (dev and release keep separate storage).
- Then audition a pad and a slot in the sample library.
- Pass: no "another program" toast at any point. Record the backup's outcome. If the backup failed for an unrelated reason (for example the file save in the release app before 45), record the error; HC-21 still judges only the warning. Under tauri dev, also record the highest `unexpected frames: <count>` line in the log, or that there was none.

HC-20, Chrome on the same device:
- Desktop app connected and idle: no job running, no pattern playing. Under path A, no toast shown yet in this connection.
- In Chrome, run "Auto-connect EP-133", then "Refresh sample library", and wait for it to finish.
- Path A pass: the toast appears in the desktop app (not in Chrome) while Chrome's refresh runs. Evidence: `UI`, with the toast text as shown. Under tauri dev, also quote the `unexpected frames: <count> in <windowMs> ms` line that crossed the threshold.
- Path B pass: the note shows in the desktop app's connection menu. Evidence: `UI`.
- Then close the Chrome tab and press "Refresh sample library" in the desktop app. If it does not finish without an error within 60 s, record the device as wedged, and which of these recovered it: Disconnect then Auto-connect, restarting the desktop app, or switching the EP-133 off and on.
- If the toast did not appear, record a fail. To rerun, add a new entry: in the desktop app, Disconnect, then Auto-connect EP-133 (restart the app instead if 30 chose a cooldown), then repeat the Chrome refresh once.

Fill in the entry's fixed fields: date, ticket 38, short commit SHA, build kind (release `.app` or tauri dev), macOS version, Chrome version, and that Chrome ran a production build from `vite preview` on port 4173. Add the `R5 verdict` line quoted from the spike note, and under path A, the threshold, window and show rule.

Out of scope: the EP Sample Tool or a second Chrome tab as the other client (30's open question on the 5d definition), any code or PLAN.md change, and the backup's Save as flow (HC-25, ticket 51).

**Blocked by:**

- [03: HARDWARE_CHECKLIST.md with the D8 items, the deep-dive additions and a results table](03-hardware-checklist-doc.md)
- [11: Final name and permanent identifier, one-command dev loop, README](11-desktop-identity-dev-loop.md)
- [30: Gated: the 5d warning with H2's threshold, or a connect-screen note](30-unexpected-frames-warning-ui.md)

**Unblocks:** nothing

**Parallel notes:** Edits only the Runs section of the checklist. Can share a session with 51 or 57. A second client corrupts timing and throughput numbers, so never run this in the same session as 20, 37, 52, 54 or 56. Before any other hardware run that follows in the same sitting, close Chrome and switch the EP-133 off and on.

## Acceptance criteria

- [ ] `apps/desktop/HARDWARE_CHECKLIST.md` has a Runs entry for ticket 38 with the fixed fields above, the quoted `R5 verdict` line, and under path A the threshold, window and show rule
- [ ] HC-20 is recorded with `UI` evidence: the toast seen in the desktop app during Chrome's refresh (path A), or the note in the connection menu (path B), plus the wedge result and any recovery step
- [ ] HC-21 is recorded: no toast through a connect, a library refresh, a backup that read from the device (with its "unchanged" count, total and duration) and an audition; or `n/a` under path B
- [ ] The entry says Chrome ran a production build from `vite preview` on port 4173
- [ ] `git show --stat HEAD` lists only `apps/desktop/HARDWARE_CHECKLIST.md`

## Comments

- Author's answer (2026-12-10): No product decision here. Scheduling: the agent tickets carry on without waiting for this run, and the hardware runs are grouped into sessions: 26 (no device); 19 + 20; 40 + 41 + 43; 52 + 51 + 38 + 54 + 57.
