# 46: Replace epoch timestamps with a monotonic clock offset (bridge and polyfill)

**Status:** done

**Kind:** task · **Size:** M · **Wave:** 5 · **Plan refs:** D7, Phase 2

**What to build:**

Test-first. The first failing test is the estimator converging on a known offset from samples coarsened to 1 ms.

D7's correctness fix. Today the page maps a Web MIDI timestamp to Unix epoch milliseconds (`timeOrigin + timestamp`, from the factory's `clock` dependency since 15/36), and Rust compares it with `epoch_ms()` (`SystemTime`) in `apps/desktop/src-tauri/src/main.rs`. When the Mac sleeps, `performance.now()` stops but the wall clock keeps going, so after a wake every scheduled note is already past due and goes out at once. NTP steps skew timing too. This ticket replaces that mapping with an offset between two monotonic clocks. WebKit's `performance.now()` is `MonotonicTime::now()` (`mach_absolute_time`) minus the document's time origin, floored to 1 ms ([`Performance.cpp`](https://github.com/WebKit/WebKit/blob/main/Source/WebCore/page/Performance.cpp), [`ReducedResolutionSeconds.h`](https://github.com/WebKit/WebKit/blob/main/Source/WTF/wtf/ReducedResolutionSeconds.h) uses `std::floor` with no jitter). Rust's `Instant` on macOS is `CLOCK_UPTIME_RAW`, the same ticks (04, D7 item 16). Neither counts sleep, so the offset is constant for the life of the page.

The Rust half and the page half change the wire contract together, so they land in one commit. Use the names 21, 15 and 36 actually landed; the names below are suggestions.

Rust, in bridge-core (`apps/desktop/src-tauri/bridge-core/`, from 21):
- A clock type, for example `MonoClock { anchor: Instant }`:
  - `micros(now: Instant) -> u64`: microseconds since the anchor, saturating to 0 for an `Instant` before it.
  - `deadline(deadline_us: f64) -> Result<Instant, String>`: replaces 21's `deadline(at_ms, now_ms, now)`. NaN or ±infinity returns `Err`. A value at or below 0 returns the anchor, which is always due. Otherwise it is `anchor` plus `Duration::try_from_secs_f64(deadline_us / 1e6)`, added with `Instant::checked_add`. A value that does not fit returns `Err`. It never panics.
  - `one_way_us(now: Instant, sent_us: f64) -> u64`: the IPC one-way sample, `micros(now) - sent_us`. Negative, NaN or infinite gives 0. 1 ms coarsening on the page can make a real sample come out negative.
- `OutMessage`: `at_ms: Option<f64>` becomes `deadline_us: Option<f64>`, which is `deadlineUs` on the wire. Add `#[serde(deny_unknown_fields)]`, so a stale bundle that still sends `atMs` fails to deserialize instead of being sent at once. Add `serde_json` as a dev-dependency for that test. It is already in `Cargo.lock` at the version Tauri uses, so no version moves.
- `send_batch` drops its `now_ms` parameter. A message with `deadline_us` maps through `deadline`. If the result is at or before `now`, the message is sent at once. Otherwise it is queued at that `Instant`. A message with no `deadline_us` is sent at once. An `Err` is handled the way 21 handles it: skip the message, record the error, go on with the batch. If 33 has landed, `late_on_arrival` records `now - deadline` from the two `Instant`s.
- A receipt type for `midi_send`, for example `SendReceipt { now_us: u64 }`, serialized as `{ nowUs }`.

Rust, in `main.rs`:
- `main()` captures the anchor with `Instant::now()` before the Tauri builder runs, so it predates the page's time origin. It is stored where the commands can reach it (a field on `Bridge`).
- New command `midi_clock` (no arguments) returns `micros(Instant::now())` as a JSON number. Register it in `generate_handler!`.
- `midi_send(messages, sent_us: f64)`: the argument is `sentUs` on the wire. A stale bundle that sends `sentMs` gets an invoke error on every batch. The IPC stat becomes `one_way_us(now, sent_us)`. On success the command returns `SendReceipt { now_us: micros(now) }`, using the same `now` it maps deadlines with. On a failure it still returns the first error string, as today (50 changes this).
- Delete `epoch_ms` and every `SystemTime` and `UNIX_EPOCH` use.

Page, in the factory (`apps/desktop/src/webmidi/`, from 15 and 36):
- `WebMidiDeps.clock` becomes `{ now(): number }`, so `timeOrigin` is no longer read anywhere. 36's bootstrap still passes `performance`, which satisfies the narrower type, so the bootstrap does not change.
- A new `clock-offset.ts` holds a pure estimator, for example `estimateOffset(samples, resolutionMs)`. Each sample is one `midi_clock` round trip: `t0 = clock.now()` before the invoke, `rustUs` the result, and `t1 = clock.now()` after it resolves. Because WebKit floors to the resolution, the true page time at the Rust read lies in `[t0, t1 + resolution)`. So each sample bounds the offset (`rustUs - 1000 × pageMs`) to `[rustUs - 1000 × (t1 + resolution), rustUs - 1000 × t0]`.
  - Intersect the bounds of all samples. If the intersection is not empty, the estimate is its midpoint, and its width is reported. Slow round trips have wide bounds, so they do not move the result.
  - If the intersection is empty, which happens only when a clock stepped during sampling or the floor model is wrong, use the midpoint of the sample with the smallest `t1 - t0`, and flag the result as inconsistent.
  - Resolution is 1 ms. Take 8 samples, one after another with never two in flight, under a named constant.
- Start-up: the first `requestMIDIAccess` starts the first estimate. It does not wait for it. `createWebMidi` alone still invokes nothing (15's no-side-effects test). The pump in `send-queue.ts` awaits the current estimate before it maps a batch, so a `send()` made before the estimate finishes waits and then goes out with a correct deadline. If any `midi_clock` invoke rejects, log `clock offset estimate failed: <error>`. Drop the batch that was waiting, the same way as a rejected `midi_send`. The next batch starts a new estimate.
- Mapping, at the moment the batch goes out: `deadlineUs = timestamp × 1000 + offsetUs` when the timestamp is truthy, otherwise `null` (15's truthiness rule). `sentUs = clock.now() × 1000 + offsetUs`. No rounding, because Rust takes `f64`.
- Re-estimate only on a discrepancy, never on a timer. Each `midi_send` that resolves is a free sample: `t0` before the invoke, `t1` after it, and `nowUs` from the receipt. If the current offset is outside that sample's bound by more than 2 ms (a named constant), start one re-estimate. The next batch awaits it, and the result replaces the offset. Already-queued Rust entries keep their `Instant`. The new offset applies from the next batch on. A rejected `midi_send` gives no sample.
- Existing tests that pin the old contract change in the same commit:
  - 15's shared fake clock helper in `src/webmidi/__tests__/` drops `timeOrigin` and keeps only `now()`. 15's contract test asserts `deadlineUs` and `sentUs` (with the fake `midi_clock` offset) where it asserted `atMs` and `sentMs`, and no `atMs` or `sentMs` key.
  - If 60's `src/webmidi/__tests__/studio-contract.test.ts` exists, its two `midi_send` timestamp assertions change the same way: step 3's message has `deadlineUs: null`, and `sendMidi(…, 250)` gives `deadlineUs = 250 × 1000 + offset`. Its stubs answer `midi_clock`.
- Log lines, through the factory's `log`, for 54's sleep/wake check:
  - `clock offset=<us> width=<us> samples=<n>` each time an estimate is adopted;
  - `clock offset samples disagree, using the tightest round trip` when the intersection is empty;
  - `clock discrepancy=<us> us, re-estimating` when a receipt triggers a re-estimate.

Why not on visibility change, wake or a timer, as the earlier D7 text and the deep-dive note said:
- Both clocks are `mach_absolute_time` and both pause in sleep, so a re-estimate on wake or visibility finds the same offset.
- Each new estimate can move note timing by up to about 1 ms in the middle of a pattern (04, D7 item 17).
- The page has no wake event. A wall-clock-vs-`performance.now()` gap check would detect a sleep only when the clocks agree, which is exactly when nothing needs fixing.
- The receipt check catches the real failure: an offset that no longer matches Rust, for any reason. It costs no timer and no extra invoke.

PLAN.md, in the same commit:
- In D7's "A correctness fix that is not deferred", replace "estimated at start-up from the round trip with the smallest delay, and refreshed periodically" with the policy above. The offset is estimated at the first `requestMIDIAccess` by intersecting per-sample bounds. It is re-estimated only when a `midi_send` round trip contradicts it by more than 2 ms. Add the reasons from the list above.
- In Phase 2's acceptance list, 04 moved the estimator line to Vitest. Change "the offset estimate picking the round trip with the lowest delay" to "the offset estimate intersecting per-sample bounds".

In `apps/desktop/README.md`'s "Logs" section (25), add one sentence naming the three `clock` lines.

Out of scope:
- MIDI input timestamps. The midir callback's timestamp argument stays ignored. The Studio reads no `timeStamp` from `midimessage` events; it stamps input with its own `performance.now()`.
- The POC `polyfill.js`, which 36 deleted.
- Studio code.
- Re-mapping entries already queued in Rust.
- The histogram and QoS (33, 58).
- Per-port failure reporting in the receipt (50).
- Checking sleep/wake and note timing on the device. That is 54, step 5 (HC-31), which reads the `clock` log lines, and 52.

**Blocked by:**

- [04: Correct PLAN.md with the deep-dive findings](04-plan-corrections.md)
- [21: Move the scheduler and clock mapping into a bridge-core with no Tauri or midir dependency](21-bridge-core-split.md)
- [36: Build the TS polyfill into an embedded IIFE, retire the POC polyfill, keep CI green](36-polyfill-build-pipeline.md)

**Unblocks:** 50, 52

**Parallel notes:**
- 04 edits the same D7 paragraph and requires "refreshed periodically" to still be there when it lands, so this ticket edits PLAN.md after it.
- `midi_send` in `main.rs` is shared with 31. They are in the same wave; serialize, and whoever lands second rebases. If 31's Option A landed, keep `#[tauri::command(async)]`.
- `midi_send` is also shared with 50, which comes after this ticket and adds per-port failures next to `nowUs` in the receipt.
- The pump in `send-queue.ts` is shared with 35 (it awaits in-flight opens) and 50. The awaits stack: opens and the offset both settle before a batch is mapped.
- `send_batch` in bridge-core is shared with 33 and 55. If 33 landed first, keep its `late_on_arrival` and `ipc` series working in `Instant` and µs terms.
- `Bridge` in `main.rs` is shared with 22.
- 60's contract test asserts `atMs` and `timeOrigin + 250`. If 60 lands first, this ticket updates those assertions (What to build). If this ticket lands first, 60 asserts `deadlineUs` with the fake `midi_clock` offset and never reads `timeOrigin`.

## Acceptance criteria

- [x] The estimator test was written first and seen failing.
- [x] `pnpm test:desktop` passes, with vitest tests in `apps/desktop/src/webmidi/__tests__/` that use a fake clock (true time in µs, `now()` returning it floored to whole ms) and a fake `midi_clock` that returns true time plus a known offset. They cover:
  - round trips whose Rust reads fall at different sub-millisecond phases: the estimate is within 250 µs of the true offset, and the reported bound contains it;
  - round trips that all fall at the same phase: the bound contains the true offset, and the error is at most 1000 µs;
  - adding one 30 ms round trip to a set does not change the estimate;
  - a clock step between samples gives an empty intersection: the tightest round trip is used and the "disagree" line is logged;
  - start-up: `createWebMidi` invokes nothing. The first `requestMIDIAccess` makes 8 `midi_clock` invokes, never two in flight. A `send()` made during the estimate reaches `midi_send` only after the last `midi_clock` resolves;
  - contract: `midi_clock` is invoked with no arguments. `midi_send` gets `{ messages, sentUs }`, with `deadlineUs = timestamp × 1000 + offset` (`null` for timestamp `0` or none) and `sentUs = clock.now() × 1000 + offset`. No `atMs` or `sentMs` key appears;
  - no timer re-estimate: with `vi.useFakeTimers()`, advancing 10 minutes while receipts agree with the offset makes no `midi_clock` invoke after the first 8;
  - discrepancy: a receipt whose `nowUs` is 5 s off starts exactly one re-estimate and logs the discrepancy line. The next batch uses the new offset. A receipt 1 ms off starts nothing;
  - a rejected `midi_clock` logs the failure line, and the next `send()` starts a new estimate.
- [x] `cargo test --locked --workspace --manifest-path apps/desktop/src-tauri/Cargo.toml` passes (after `pnpm --filter @ep133/desktop build:polyfill`, which 36's build guard needs). Its bridge-core tests build every `Instant` from one base and cover:
  - `deadline` returning `Err` without panicking for NaN, `f64::INFINITY`, `f64::NEG_INFINITY`, `1e308` (the `Duration` does not fit) and `1e25` (1e19 s: the `Duration` fits, the `Instant` addition overflows);
  - `deadline` returning the anchor for `0.0` and `-5.0`, and `anchor + 1500 µs` for `1500.0`;
  - `micros` being 2500 for `anchor + 2.5 ms` and 0 for an `Instant` before the anchor;
  - `one_way_us` being 1500 for a `sent_us` 1500 µs before `now`, and 0 for a `sent_us` after `now` and for NaN;
  - `send_batch` sending a message whose deadline is at or before `now` at once, queueing a later one at `anchor + deadline_us`, and sending one with no deadline at once;
  - `OutMessage` rejecting `{"id":"a","bytes":[1],"atMs":5}` and accepting `{"id":"a","bytes":[1],"deadlineUs":5}` through `serde_json`.
- [x] 15's fake clock and contract test, and 60's `studio-contract.test.ts` if it exists, assert `deadlineUs` and `sentUs`. `grep -rnE 'atMs|sentMs' apps/desktop/src` prints nothing.
- [x] `grep -rnE 'SystemTime|UNIX_EPOCH|epoch_ms|timeOrigin' apps/desktop/src apps/desktop/src-tauri/src apps/desktop/src-tauri/bridge-core/src` prints nothing.
- [x] `pnpm --filter @ep133/desktop typecheck` passes. `cargo tree --manifest-path apps/desktop/src-tauri/Cargo.toml -p bridge-core -e normal | grep -iE 'tauri|midir'` prints nothing.
- [x] `git show --stat` for the change shows the Rust and TS halves in one commit, along with the PLAN.md D7 and Phase 2 edits and the README sentence.
- [x] Agent check, no device needed: run `pnpm tauri dev` in `apps/desktop` and connect through the Studio's connection menu to an IAC Driver bus (enabled in Audio MIDI Setup) or the EP-133. Play a pattern for 15 s. The log file from 25 has exactly one `clock offset=` line and no `clock discrepancy` line. The terminal shows no panic.

## Comments

Implemented on `t3/monotonic-clock-offset`. Rust and TS landed together with the PLAN.md and
README edits.

**Deviations**

- The pump swaps the queue for a batch *before* awaiting the estimate, then maps it once the
  offset is usable. Awaiting first let a `clear()` issued in the same tick filter an unsent
  message out of the queue, which turned 60's three batches (send, timed send, clear) into two
  and hid the `deadlineUs` the ticket pins. Capturing first keeps the old ordering: the clear
  reaches Rust after the send it was queued behind.
- `ClockOffset.ensure()` resolves a boolean instead of rejecting. The pump drops the captured
  batch when it is false, and `requestMIDIAccess` can fire it without an unhandled rejection.
  `runEstimate` still logs `clock offset estimate failed: <error>` and rethrows internally.
- Tests: the shared `flushMicrotasks` default rose from 8 to 40 turns because a first batch now
  waits for 8 `midi_clock` round trips. `hold()` with no command does not hold `midi_clock`
  (`fakes.ts`), so tests that freeze the port and queue machinery are not also freezing the
  estimate; the clock tests call `hold("midi_clock")` when they want it stalled. 60's harness
  now uses a non-zero fake offset (`OFFSET_US`), so its two assertions can actually distinguish
  `timestamp × 1000 + offset` from `timestamp × 1000`.
- `Cargo.lock` gained only the `bridge-core -> serde_json` dev-dependency edge; no version moved.
- The `cargo tree ... -p bridge-core -e normal | grep -iE 'tauri|midir'` check prints the root
  line only, because this checkout's path contains `src-tauri` (same caveat as 21). The real
  tree is `bridge-core -> serde` only.

**Interleavings considered**

1. `send()` during the first estimate: pinned (`makes a send wait for the estimate…` and the
   send-queue `waits for the clock estimate…` test). The batch is captured before the await,
   so its messages cannot be re-filtered while it waits.
2. A second `requestMIDIAccess` during the estimate: pinned in the same tests via
   `midiClockCalls(h)` staying at 8; `ensure()` returns the promise in flight.
3. A receipt that triggers a re-estimate while another batch is in flight: the receipt's sample
   runs when its own `midi_send` resolves, so it can only start after that batch; the next pump
   iteration awaits the new estimate (`re-estimates once…`). Reasoned: the *already-in-flight*
   batch uses the old offset by design (its message is mapped at send time).
4. A `midi_clock` rejection mid-estimate with a batch waiting: pinned
   (`logs a rejected clock invoke, drops the waiting batch and retries on the next send`).
5. A discrepancy receipt arriving while a re-estimate is already running: `ensure()` returns
   the running promise, so no second estimate starts; the discrepancy line is logged again for
   the second contradicting receipt. Reasoned, not tested.
6. A rejected `midi_send` during a re-estimate: a rejected send yields no sample (the sample
   runs after a successful `await`), so it cannot start or feed an estimate. Pinned separately
   (`logs a rejected midi_send and carries on…`); the combination is reasoned.

**Reasoned, not tested**

- `offset.current()` returns 0 before the first estimate succeeds. Unreachable through the
  public API (a send needs a port from an access, which started the estimate, and the pump
  awaits `ensure`), but no test asserts that the value is unusable at that point.
- After a failed estimate, only the captured batch is dropped. Messages enqueued while the
  failed estimate was running remain queued and form the next batch, which starts a new
  estimate. The send-queue test covers the single-message case; the "messages queued during
  the failure" variant is reasoned from the pump loop.
- `midi_clock` returns `u64`; Tauri serializes it as a JSON number. Values are µs since process
  start, far below 2^53, so no precision loss.
- `estimateOffset` assumes at least one sample.
- The three log lines round to whole µs (`Math.round`) for readability; the offset itself is
  used unrounded.

**Agent check**

`pnpm tauri dev` from `apps/desktop`, connected to the EP-133 through the Studio's connection
menu (read-only: port metadata was listed, nothing stored was changed), then `Play pattern` for
about 40 s before stopping. Log file `~/Library/Logs/com.diegorv.koko.133studio/koko.133studio.log`:

```
[2026-12-11][02:04:29][page][INFO] [desktop] clock offset=494031 width=516 samples=8
```

Exactly one `clock offset=` line in the file and on the terminal, zero `clock discrepancy`
lines, no panic. `timing` lines kept their shape and units (ms, two decimals) with lateness
near 1 ms rather than the whole-pattern collapse the epoch mapping produced after a sleep:

```
[2026-12-11][02:05:18][timing][INFO] lateness window wake n=20 mean=0.90 p50=1.01 p99=1.01 max=1.01 | send n=20 mean=0.91 p50=1.03 p99=1.03 max=1.03 | late_on_arrival n=2 mean=24.10 p50=24.10 p99=24.10 max=24.10 | ipc n=24 mean=0.83 p50=1.00 p99=1.44 max=1.44
[2026-12-11][02:05:33][timing][INFO] lateness window wake n=56 mean=0.78 p50=1.02 p99=1.02 max=1.02 | send n=56 mean=0.79 p50=1.04 p99=1.04 max=1.04 | late_on_arrival n=4 mean=3.00 p50=3.00 p99=3.58 max=3.58 | ipc n=58 mean=0.99 p50=1.58 p99=1.58 max=1.58
[2026-12-11][02:05:43][timing][INFO] lateness window wake n=20 mean=0.83 p50=1.02 p99=1.02 max=1.02 | send n=20 mean=0.84 p50=1.04 p99=1.04 max=1.04 | late_on_arrival n=2 mean=2.94 p50=3.00 p99=3.26 max=3.26 | ipc n=22 mean=0.97 p50=1.62 p99=1.62 max=1.62
```
