# 57: Spike H1 and Phase 4 hardware acceptance: unplug and replug

**Status:** ready-for-human

**Kind:** hardware-verification · **Size:** S · **Wave:** 8 · **Plan refs:** Phase 4, H1, R3, R4

**What to build:**

Human with the EP-133. If 53 was closed at the R3 gate, run this against 22's improved poll.
1. With the app open and a pattern playing, unplug and replug three times, and once more during a file job.
2. Record the unique ids, the notifications received and their timing.
3. Check that the disconnect shows within 1 s, and that send() throws.
4. Check that reconnecting through the Auto-connect menu works, even when the ids changed. The Studio has no automatic reconnect.
5. Record whether the file job resumes or fails cleanly.
6. Check that the client-creation counter does not grow while the device stays plugged in and no connect happens.
Record everything in the checklist.

**Blocked by:**

- [03: HARDWARE_CHECKLIST.md with the D8 items, the deep-dive additions and a results table](03-hardware-checklist-doc.md)
- [39: Close connections and drop queued sends for ports that disappear](39-vanished-port-cleanup.md)
- [53: Gated: switch to the pushed port source and remove the one-second poll](53-remove-port-poll.md)

**Unblocks:** nothing

**Parallel notes:** Can share a session with 38, 51 or 54.

## Acceptance criteria

- [ ] The disconnect is visible within 1 s of the unplug, and send() throws
- [ ] After a replug, Auto-connect reconnects the device without restarting the app, including when the ids changed
- [ ] No new CoreMIDI client is created while the device stays plugged in (counter evidence)
- [ ] The H1 data (ids, notification sequence, timing, file-job outcome) is recorded
