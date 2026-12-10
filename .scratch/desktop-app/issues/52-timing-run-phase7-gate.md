# 52: Phase 2 timing run: lateness before and after QoS, Chrome A/B, and the Phase 7 gate

**Status:** ready-for-human

**Kind:** hardware-verification · **Size:** S · **Wave:** 6 · **Plan refs:** Phase 2, Phase 7, D7, D8

**What to build:**

Human with the EP-133, one client only. Play a documented standard pattern: 16th notes at 150 and 179 BPM, at least 5 minutes each.
- Record the session p50/p99/max and the late-on-arrival series, first with QoS off (33's toggle) and then with QoS on.
- A/B the pattern against Chrome by ear.
Record everything in the checklist. The result is the Phase 7 gate input.

**Blocked by:**

- [33: Lateness histogram logged from Rust, and the scheduler thread at USER_INTERACTIVE QoS](33-lateness-histogram-qos.md)
- [43: Hardware smoke: the POC's five criteria on the TS polyfill](43-polyfill-smoke-run.md)
- [46: Replace epoch timestamps with a monotonic clock offset (bridge and polyfill)](46-monotonic-clock-offset.md)

**Unblocks:** 55

**Parallel notes:** Keep Chrome disconnected from the device except for the A/B (see H2).

## Acceptance criteria

- [ ] Lateness with QoS is no worse than the POC's 2–4 ms average and 5 ms max
- [ ] p50/p99/max with and without QoS, and the A/B verdict, are recorded along with the workload
- [ ] An explicit Phase 7 go/no-go: p99 above 3 ms after QoS, or an audible difference

## Open questions

- QoS baseline (33/52): keep the environment toggle that skips QoS so one build can record before and after, or drop the baseline and record only after QoS, as the plan does?
