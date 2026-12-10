# 40: Phase 1 hardware acceptance run

**Status:** ready-for-human

**Kind:** hardware-verification · **Size:** S · **Wave:** 5 · **Plan refs:** Phase 1, D5, D8, D9, R4, R7

**What to build:**

Human with the EP-133. 27 counts as done if it was closed as not needed.
1. Copy the release .app to /Applications and start it without the dev server.
2. Launch a second copy with `open -n`, and run the binary directly. Both must focus the first window.
3. Run the POC's five criteria and the production-build item.
4. Drag a WAV from Finder onto the library.
5. Record from the microphone in the live strip. The permission prompt appears.
6. Unplug and replug once. Quote the log file's disappear and reappear lines, with the ids and whether they changed (R4).
Record everything in the checklist. Run it in the same session as 41 to save a hardware run.

**Blocked by:**

- [03: HARDWARE_CHECKLIST.md with the D8 items, the deep-dive additions and a results table](03-hardware-checklist-doc.md)
- [23: Single-instance plugin that focuses the existing window](23-single-instance.md)
- [24: Microphone usage description, audio-input entitlement, ad-hoc signing and the devtools decision](24-mic-permission-signing.md)
- [27: Gated: the D3 secure-context fallback, re-probed until every item passes](27-d3-fallback.md)
- [32: POC polyfill logs to the file; port transitions logged with ids](32-poc-polyfill-log-and-port-ids.md)

**Unblocks:** nothing

**Parallel notes:** Only edits the checklist results. Combine with 41.

## Acceptance criteria

- [ ] The .app starts from /Applications without the dev server, and a second launch focuses the first window
- [ ] The five criteria, the production build and drag-and-drop pass, with log-file evidence
- [ ] The mic capture result is recorded
- [ ] The port ids before and after one replug are recorded
