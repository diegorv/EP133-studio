# 33: Lateness histogram logged from Rust, and the scheduler thread at USER_INTERACTIVE QoS

**Status:** ready-for-agent

**Kind:** task · **Size:** M · **Wave:** 4 · **Plan refs:** D7, Phase 2, Phase 7

**What to build:**

D7 ("record a lateness histogram", QoS) and Phase 2.
- A fixed-bucket histogram in bridge-core:
  - bucket edges at least at 0.25, 0.5, 1, 2, 3, 5, 10 and 20 ms, plus overflow, so the 1 ms and 3 ms thresholds fall on edges;
  - p50, p99 and max derived from the buckets;
  - lateness measured at the send call, and also deadline-to-wake;
  - a separate late-on-arrival series for immediate-path sends whose deadline had already passed, such as each pass's clamped first notes;
  - a cumulative per-session histogram next to the per-window one, so p99 is stable.
- midi_stats returns both. Rust logs a summary periodically from a thread other than the scheduler, so the readout does not depend on the polyfill rewrite. Update or remove the POC polyfill's stats consumer to match.
- QoS:
  - a macOS-only libc dependency, and a pthread_set_qos_class_self_np call with USER_INTERACTIVE in the closure that spawns the scheduler thread in the entry module. It does not go in bridge-core and not in main. This copies the retired server's player, which is in git history;
  - a SAFETY comment, and a logged non-zero return;
  - an environment toggle that skips QoS, so 52 can record before and after from one build.

**Blocked by:**

- [21: Move the scheduler and clock mapping into a bridge-core with no Tauri or midir dependency](21-bridge-core-split.md)
- [25: Production log file through tauri-plugin-log, with a log path for page lines](25-production-log-plugin.md)

**Unblocks:** 52

**Parallel notes:** The scheduler module is shared with 46, 50 and 55. The POC polyfill's stats consumer is shared with 32 and 36.

## Acceptance criteria

- [ ] cargo tests cover bucket placement, percentiles, and merging a window into the session
- [ ] The log shows periodic p50/p99/max for the window, the session and late-on-arrival
- [ ] The scheduler thread sets QoS at start, logs a failure, and skips it when the toggle is set; libc is limited to macOS
- [ ] The scheduler thread only updates counters

## Open questions

- QoS baseline (33/52): keep the environment toggle that skips QoS so one build can record before and after, or drop the baseline and record only after QoS, as the plan does?
