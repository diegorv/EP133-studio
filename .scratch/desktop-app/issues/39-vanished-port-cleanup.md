# 39: Close connections and drop queued sends for ports that disappear

**Status:** ready-for-agent

**Kind:** task · **Size:** S · **Wave:** 4 · **Plan refs:** Phase 4, D6, R4

**What to build:**

Phase 4 Rust robustness.
- When the enumerator's refreshed list no longer contains an id, close and drop that id's midir connections, and drop its queued scheduled messages through bridge-core's per-id close.
- Otherwise the scheduler keeps sending to a dead endpoint, and a reopen after a replug can hit stale state.
- Hook it on the enumerator's list refresh, so the poll and the later push watcher (48) both get it.

**Blocked by:**

- [21: Move the scheduler and clock mapping into a bridge-core with no Tauri or midir dependency](21-bridge-core-split.md)
- [22: Stop leaking CoreMIDI clients when listing ports; count client creations](22-coremidi-enumerator-leak.md)

**Unblocks:** 57

**Parallel notes:** The bridge state and the enumerator are shared with 21, 22 and 48. 48 must refresh through the same path.

## Acceptance criteria

- [ ] A cargo test against bridge-core shows a vanished id loses all its queued entries while other ids keep theirs
- [ ] The refresh path closes the connections of vanished ids (code review plus a log line)
- [ ] cargo build passes
