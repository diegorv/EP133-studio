# 31: Gated: the Phase 6 throughput fix inside the desktop app

**Status:** ready-for-agent

**Kind:** task · **Size:** S · **Wave:** 3 · **Plan refs:** Phase 6, H3, D7, R8

**What to build:**

Gate: start only if 20 named one dominant cause whose fix keeps the 6 ms pause and stays inside the desktop app. Make the fix on the current main line:
- #[tauri::command(async)] on midi_send, which frees the main thread during execution but not the dispatch hop. Batch order then relies on the polyfill's serial invoke pump;
- or a raw-byte channel, if 20 showed the IPC hop dominates.
If the cause needs a Studio or Worker change, write a proposal doc instead, with no code. If 20 accepted the gap, close this ticket and 37.

**Blocked by:**

- [20: Spike H3 run: attribute the per-page overhead and decide Phase 6](20-h3-hardware-run.md)

**Unblocks:** 37

**Parallel notes:** Touches the midi_send signature and possibly the channel type, shared with 46 and 50. Serialize with them if they are still open.

## Acceptance criteria

- [ ] The gate outcome is recorded
- [ ] If a fix is made: the polyfill send-order tests and the cargo tests pass, with no ordering regression against the scheduler
- [ ] If a proposal: the doc names the change, the expected gain and the H3 evidence
