# 04: Correct PLAN.md with the deep-dive findings

**Status:** ready-for-agent

**Kind:** task · **Size:** S · **Wave:** 1 · **Plan refs:** D2, D3, D5, D6, D7, D8, D9, Phase 0, Phase 1, Phase 2, Phase 3, Phase 4, Phase 7, H3, R1, R4, R8

**What to build:**

A doc-only edit, so that later tickets and readers are not misled. Factual corrections only; no decision changes. Moving CI earlier or running H3 before Phase 2 is an open question for the author and is not part of this ticket.
- D8, Phase 2 Rust scope and Phase 4 verification: the port diff lives in the TS factory and is tested with vitest. Rust only enumerates, and in Phase 4 it also debounces.
- Phase 2 acceptance: the offset estimator is tested with vitest on the page, which owns the round-trip samples. cargo test covers the monotonic mapping.
- D7:
  - both clocks are mach_absolute_time;
  - WKWebView coarsens performance.now to 1 ms;
  - re-estimate the offset only on wake, a visibility change or a large discrepancy;
  - a sleep collapses notes rather than skewing them.
- D2: the POC channel takes the JSON path (8192 threshold), not the raw 1024 one.
- R8: the gap is 8–14%, not 5–14%. H3 does not cover the upload path.
- Phase 3: the WASM build script sits in the Studio app, not in a root scripts folder.
- D3: the polyfill fallback works for page scope only. randomUUID and OPFS run in the Worker, where an initialization script cannot shim them. R1 and the Phase 0 acceptance must say so.
- D5: the ignored-frame trace fires when no receiver is set, which also covers gaps between exchanges, not only "no job waiting". The single-instance socket name comes from the identifier with its punctuation replaced. Test it with `open -n`.
- D6:
  - "Save as" call sites: patterns, songs, one sample WAV, the multi-sample zip and the backup. There is no aliases export, and pattern and song exports read nothing from the device;
  - Chrome creates or empties the chosen file at pick time;
  - block-based CoreMIDI notifications arrive on an arbitrary thread, and a dedicated run-loop thread is an option;
  - the POC leaks two CoreMIDI clients per poll.
- D9: the hardened runtime is on by default, so the mic needs the audio-input entitlement, or the hardened runtime must be turned off. Record which one was chosen.
- Phase 0: the probe checks Worker scope, needs an output channel, and sets bundle.targets.
- Phase 1/2: logging is decided once (the log plugin). Port ids are logged on each transition, not on every poll.
- Phase 2: Tauri 2.13 injects its internals before user init scripts, so the withGlobalTauri fallback branch can go. Honouring sysex:false needs per-access ports.
- Phase 4:
  - "reconnect" means the user re-runs Auto-connect;
  - "no new client" applies to the port-list path only;
  - R4's impact is narrower, because the Studio matches ports by name on connect.
- H3: steps 6 and 7 are the same main-thread moment for a sync command. The Worker taps need a throwaway Studio patch.
- Phase 7: send-time lateness is near zero by construction, so the A/B is the real check. The port needs a re-lock and a re-peek after the spin.

**Blocked by:** None (can start immediately)

**Unblocks:** 16, 20

**Parallel notes:** 16 (D6/R10) and 20 (D2/R8 figures) are blocked on this ticket so they edit after it and do not revert its text.

## Acceptance criteria

- [ ] Each listed correction appears in the matching plan section
- [ ] No decision or phase order changes
- [ ] Doc only
