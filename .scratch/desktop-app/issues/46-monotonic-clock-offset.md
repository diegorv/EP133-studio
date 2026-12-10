# 46: Replace epoch timestamps with a monotonic clock offset (bridge and polyfill)

**Status:** ready-for-agent

**Kind:** task · **Size:** M · **Wave:** 5 · **Plan refs:** D7, Phase 2

**What to build:**

The D7 correctness fix. Both halves land in one commit.
- Rust:
  - a command that returns monotonic microseconds in the mach_absolute_time domain, which midir's input timestamps share;
  - deadlines map to Instants through bridge-core, with checked arithmetic;
  - the IPC one-way stat is recomputed with the offset.
- Factory:
  - estimate the offset from several round trips by intersecting the per-sample bounds, because WKWebView coarsens performance.now to 1 ms;
  - re-estimate only on a visibility change, a wake or a large discrepancy. Not periodically, because a refresh moves note timing in the middle of a pattern. Note this deviation from D7 in the PR.
- Rename the wire fields, for example to deadline and sent microseconds, so an old polyfill cannot send epoch values.

**Blocked by:**

- [21: Move the scheduler and clock mapping into a bridge-core with no Tauri or midir dependency](21-bridge-core-split.md)
- [36: Build the TS polyfill into an embedded IIFE, retire the POC polyfill, keep CI green](36-polyfill-build-pipeline.md)

**Unblocks:** 50, 52

**Parallel notes:** Shares midi_send and the factory queue with 50, which comes after it. Shares bridge-core with 33.

## Acceptance criteria

- [ ] cargo test: the mapping uses only monotonic inputs, and edge cases do not panic
- [ ] Vitest: the estimator converges on the true offset from coarsened samples and picks the tightest round trips, and the mapping uses only clock.now()
- [ ] No SystemTime or timeOrigin remains in the timing path (grep), and the wire fields are renamed on both sides in one commit
