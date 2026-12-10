# 41: R3 run: do CoreMIDI notifications arrive next to midir?

**Status:** ready-for-human

**Kind:** spike · **Size:** XS · **Wave:** 5 · **Plan refs:** R3, R4, Phase 4, H1

**What to build:**

Human with the EP-133, using 34's logger (tauri dev is fine).
- Toggle an IAC bus once, then unplug and replug the EP-133 three times, once with a pattern playing.
- Record:
  - the notification sequence and its latency;
  - the burst size, to confirm the ~100 ms debounce;
  - whether the unique ids and names stay the same, and whether a name arrives late through property-changed;
  - whether midir's own enumeration still updates;
  - whether 22's client counter stays flat.
- Decide R3:
  - go: notifications arrive, so continue with 47, 48 and 53;
  - no-go: they do not arrive. Keep 22's improved poll, and close 47, 48 and 53 as not needed; closed counts as satisfied for 57.

**Blocked by:**

- [03: HARDWARE_CHECKLIST.md with the D8 items, the deep-dive additions and a results table](03-hardware-checklist-doc.md)
- [34: R3 step: a CoreMIDI notification client that only logs](34-coremidi-notification-logger.md)

**Unblocks:** 47, 48, 49

**Parallel notes:** Same hardware session as 40.

## Acceptance criteria

- [ ] The notification log for three replugs is recorded in the checklist
- [ ] The id-stability result is recorded, confirming or contradicting 40
- [ ] The R3 go/no-go is recorded
