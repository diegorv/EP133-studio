# 54: Phase 2 robustness run: send failures, hidden window, sleep/wake, 30 minutes, release throughput

**Status:** ready-for-human

**Kind:** hardware-verification · **Size:** S · **Wave:** 7 · **Plan refs:** Phase 2, D7, D8, H3

**What to build:**

Human with the EP-133, with the full Phase 2 polyfill.
1. Run the POC's five criteria once more.
2. Unplug mid-pattern: the send failure marks the port disconnected, and the next send() throws.
3. Play with the window minimised or hidden.
4. Let the Mac sleep and wake, then check note timing (clock offset).
5. Run the 30-minute session item.
6. Read the ~800 KB sample once in the release .app and record KB/s, so the production path is measured at least once after H3.
If the hidden-window item fails audibly, record it and raise an App Nap follow-up for the author's decision.

**Blocked by:**

- [03: HARDWARE_CHECKLIST.md with the D8 items, the deep-dive additions and a results table](03-hardware-checklist-doc.md)
- [50: Report Rust send failures per port and mark the port disconnected](50-send-failure-reporting.md)

**Unblocks:** nothing

**Parallel notes:** Can share a session with 57. One client only during the throughput read.

## Acceptance criteria

- [ ] The five criteria pass, and the unplug mid-pattern makes the next send() throw
- [ ] The hidden-window, sleep/wake and 30-minute results are recorded
- [ ] The release-build KB/s is recorded next to the H3 figures
- [ ] Any failure is recorded with a proposed follow-up

## Open questions

- Follow-ups the plan does not cover: if the hidden-window run (54) fails, add an App Nap fix (NSProcessInfo beginActivity latency-critical)? If the spin (55/56) is not enough, try THREAD_TIME_CONSTRAINT_POLICY or CoreMIDI timestamped sends?
