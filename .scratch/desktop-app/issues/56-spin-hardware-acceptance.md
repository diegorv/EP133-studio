# 56: Phase 7 hardware acceptance for the spin

**Status:** ready-for-human

**Kind:** hardware-verification · **Size:** XS · **Wave:** 8 · **Plan refs:** Phase 7, D7

**What to build:**

Human with the EP-133. Repeat 52's standard-pattern run and the Chrome A/B with the spin build. Record the session p99, including late-on-arrival. Send-time lateness drops by construction, so the A/B by ear decides. If it still sounds different, record the next levers as a proposal for the author: a time-constraint thread policy, or CoreMIDI timestamped sends.

**Blocked by:**

- [55: Gated: spin for the last 2 ms before each deadline](55-gated-scheduler-spin.md)

**Unblocks:** nothing

**Parallel notes:** Closed without running if 55's gate did not trigger.

## Acceptance criteria

- [ ] p99 lateness under 1 ms is recorded
- [ ] No audible difference against Chrome in the A/B, or the next-lever proposal is written
- [ ] Recorded in the checklist

## Open questions

- Follow-ups the plan does not cover: if the hidden-window run (54) fails, add an App Nap fix (NSProcessInfo beginActivity latency-critical)? If the spin (55/56) is not enough, try THREAD_TIME_CONSTRAINT_POLICY or CoreMIDI timestamped sends?
