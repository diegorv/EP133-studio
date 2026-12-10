# 55: Gated: spin for the last 2 ms before each deadline

**Status:** ready-for-agent

**Kind:** task · **Size:** S · **Wave:** 7 · **Plan refs:** Phase 7, D7

**What to build:**

Phase 7. Gate: start only if 52 recorded p99 lateness above 3 ms after QoS, or an audible A/B difference against Chrome. Otherwise close this ticket and 56, citing the numbers.
In bridge-core, a wait-decision function with an injected clock drives this loop:
1. wait on the condvar until the deadline minus 2 ms;
2. release the outputs lock, because midi_send needs it;
3. spin until the deadline;
4. re-lock, re-peek, and pop only if the head is still due. A clear() or an earlier insert may have happened during the spin.
This adapts the retired player's wait-until rather than copying it. Note the CPU cost.

**Blocked by:**

- [52: Phase 2 timing run: lateness before and after QoS, Chrome A/B, and the Phase 7 gate](52-timing-run-phase7-gate.md)

**Unblocks:** 56

**Parallel notes:** The scheduler module, shared with 33 and 46, which have both landed by then.

## Acceptance criteria

- [ ] The gate decision is recorded with the 52 numbers
- [ ] If built: cargo tests with an injected clock show that a clear() during the spin cancels the message, and that an earlier insert during the spin is sent first
- [ ] No lock is held while spinning

## Open questions

- Follow-ups the plan does not cover: if the hidden-window run (54) fails, add an App Nap fix (NSProcessInfo beginActivity latency-critical)? If the spin (55/56) is not enough, try THREAD_TIME_CONSTRAINT_POLICY or CoreMIDI timestamped sends?
