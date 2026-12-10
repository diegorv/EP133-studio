# 20: Spike H3 run: attribute the per-page overhead and decide Phase 6

**Status:** ready-for-human

**Kind:** spike · **Size:** S · **Wave:** 2 · **Plan refs:** Phase 6, H3, D2, D7, R8

**What to build:**

Human with the EP-133, one client only, with the same device state for every run. Read the ~800 KB sample several times:
- in the desktop app with taps on;
- in the desktop app with taps off;
- in Chrome with the same Worker taps, re-measured rather than taken from the reference figures.
Run the join script and attribute the ~1.6 ms per page, or declare it unattributable. The real duration of silence(6) answers R8 directly. Compare the IPC hop (page invoke to Rust handler entry) separately.
Record the breakdown in the plan or the POC report, and update D2 and R8 with the measured figures. Decide one of:
- accept the gap;
- #[tauri::command(async)] on midi_send. It moves execution off the main thread but not the dispatch hop;
- raw-byte channels, only if the IPC hop dominates (the plan's out-of-scope exception);
- write up a Studio/Worker proposal.
The release-build throughput number is checked in 54.

**Blocked by:**

- [04: Correct PLAN.md with the deep-dive findings](04-plan-corrections.md)
- [10: Spike H3: per-page timestamp taps and a join script (throwaway branch)](10-h3-instrumentation.md)

**Unblocks:** 31

**Parallel notes:** Edits the plan or the POC report after 04. Never in the same session as H2 (19).

## Acceptance criteria

- [ ] The per-hop breakdown is recorded with run counts, and Chrome was re-measured
- [ ] D2 and R8 are updated with measured figures
- [ ] The decision is recorded: accept, async midi_send, a raw-byte channel, or a Studio proposal

## Open questions

- H3 scope (10/20): include the upload path (-8%) as a second run, or keep it out of scope?
