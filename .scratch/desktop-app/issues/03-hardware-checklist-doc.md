# 03: HARDWARE_CHECKLIST.md with the D8 items, the deep-dive additions and a results table

**Status:** ready-for-agent

**Kind:** task · **Size:** XS · **Wave:** 1 · **Plan refs:** D8, D9, Phase 1, H1

**What to build:**

Create the hardware checklist next to the plan.
- Every D8 item:
  - the POC's five criteria (connect; sample library with names; audition; upload and download a WAV; pattern timing);
  - the production build;
  - unplug and replug with the app open;
  - Chrome open at the same time, with the warning appearing;
  - drag a WAV from Finder;
  - "Save as" for a sample and a backup, including cancel;
  - a 30-minute session with pattern playback.
- Items the deep dive found missing:
  - microphone capture in the live strip, with the permission prompt shown. After a rebuild macOS may ask again (D9 accepts this);
  - playback with the window minimised or hidden (App Nap and WebKit throttling);
  - sleep and wake mid-session;
  - unplug during pattern playback and during a file job (H1);
  - a send failure: unplug mid-pattern, and the next send() throws;
  - Save as with a failed write (read-only folder), cancel mid-backup, and overwriting an existing file;
  - a second launch with `open -n` and a direct binary run (single-instance).
- A results table (date, build/commit, item, pass/fail, notes), and a note on which items each phase run covers.

**Blocked by:** None (can start immediately)

**Unblocks:** 38, 40, 41, 43, 51, 54, 57

**Parallel notes:** New doc, fully parallel. Hardware tickets later append rows to its results table; these appends do not conflict.

## Acceptance criteria

- [ ] Every D8 item and every added item is listed
- [ ] The results table and the per-phase note exist
- [ ] Doc only
