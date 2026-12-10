# 34: R3 step: a CoreMIDI notification client that only logs

**Status:** ready-for-agent

**Kind:** task · **Size:** S · **Wave:** 4 · **Plan refs:** Phase 4, R3, D6

**What to build:**

The first Phase 4 step (R3). The poll stays.
- Add a macOS coremidi dependency that unifies with midir's 0.9 line. Check that the lock has a single coremidi.
- Create the notification client before any midir client. Either make it the first thing in setup, or put it on a dedicated run-loop thread started before the app builder. Record which. Apple documents block callbacks as arriving on an arbitrary thread, so the callback only signals a channel.
- Add a debug assertion, plus a log line, that the notification client exists when 22's lazy enumerator is first built (midir#78).
- A logger thread writes each notification type (setup changed, object added or removed, property changed, IO error) with a monotonic timestamp and the current source and destination ids and names.
- No CoreMIDI calls in unit-tested code.

**Blocked by:**

- [22: Stop leaking CoreMIDI clients when listing ports; count client creations](22-coremidi-enumerator-leak.md)
- [25: Production log file through tauri-plugin-log, with a log path for page lines](25-production-log-plugin.md)

**Unblocks:** 41

**Parallel notes:** The setup block, Cargo files and lock are shared with 21, 23 and 25.

## Acceptance criteria

- [ ] The lock has one coremidi version
- [ ] The startup log shows the notification client created before the enumerator, and the assertion is in place
- [ ] cargo build passes; the device and IAC checks are in 41
