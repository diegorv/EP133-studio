# 37: Re-measure throughput after the Phase 6 fix

**Status:** ready-for-human

**Kind:** hardware-verification · **Size:** XS · **Wave:** 4 · **Plan refs:** Phase 6, H3

**What to build:**

Only if 31 made a code fix. Human with the EP-133, one client only. Repeat 20's read with the taps off, in the desktop app and in Chrome, with the same device state. Compare KB/s with the 20 baseline, and record the result next to the H3 breakdown.

**Blocked by:**

- [31: Gated: the Phase 6 throughput fix inside the desktop app](31-gated-throughput-fix.md)

**Unblocks:** nothing

**Parallel notes:** Closed without running if 31 produced no code fix. Never in the same session as H2.

## Acceptance criteria

- [ ] KB/s before and after are recorded for the same sample and device state
- [ ] The fix is kept or reverted based on the number, and the decision is recorded
