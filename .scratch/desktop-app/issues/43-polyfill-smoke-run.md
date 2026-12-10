# 43: Hardware smoke: the POC's five criteria on the TS polyfill

**Status:** ready-for-human

**Kind:** hardware-verification · **Size:** XS · **Wave:** 5 · **Plan refs:** Phase 2, D8

**What to build:**

Human with the EP-133, right after the build pipeline lands, so a regression is caught before 46 and 50 change the wire contract. In tauri dev and in the release .app, run the POC's five criteria, including pattern playback. That playback also confirms 21's scheduler move on the device. Record the results in the checklist.

**Blocked by:**

- [03: HARDWARE_CHECKLIST.md with the D8 items, the deep-dive additions and a results table](03-hardware-checklist-doc.md)
- [36: Build the TS polyfill into an embedded IIFE, retire the POC polyfill, keep CI green](36-polyfill-build-pipeline.md)

**Unblocks:** 52

**Parallel notes:** Can share a session with 40 or 41 if their builds are ready.

## Acceptance criteria

- [ ] The five criteria pass in tauri dev and in the release .app with the TS polyfill
- [ ] Pattern playback sounds as it did in the POC
- [ ] Recorded in the checklist
