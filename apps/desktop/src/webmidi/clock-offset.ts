import type { Invoke } from "./create-web-midi";
import { describeError } from "./ports";

/** WebKit floors performance.now() to whole milliseconds. */
export const CLOCK_RESOLUTION_MS = 1;
/** Round trips in one estimate, one at a time: slow ones widen the bound instead of moving it. */
export const CLOCK_SAMPLES = 8;
/** How far outside a receipt's bound the offset may sit before it is re-estimated. */
export const CLOCK_DISCREPANCY_US = 2_000;

/** One `midi_clock` round trip: the page's clock before and after, and the Rust reading between. */
export interface ClockSample {
  t0: number;
  t1: number;
  rustUs: number;
}

export interface OffsetEstimate {
  offsetUs: number;
  widthUs: number;
  samples: number;
  /** False when no single offset fits every sample and the tightest one was used instead. */
  consistent: boolean;
}

/**
 * Bounds the offset between the page's and Rust's monotonic clocks from round trips. The page's
 * clock is floored to `resolutionMs`, so the true page time at the Rust read lies in
 * `[t0, t1 + resolution)`, and the offset `rustUs - 1000 × pageMs` lies between
 * `rustUs - 1000 × (t1 + resolution)` and `rustUs - 1000 × t0`. The intersection of every sample's
 * bounds is the estimate: a slow round trip widens its own bound and cannot move the result.
 */
export function estimateOffset(samples: ClockSample[], resolutionMs: number): OffsetEstimate {
  const bounds = samples.map(({ t0, t1, rustUs }) => ({
    lower: rustUs - 1000 * (t1 + resolutionMs),
    upper: rustUs - 1000 * t0,
    span: t1 - t0,
  }));
  const lower = Math.max(...bounds.map((bound) => bound.lower));
  const upper = Math.min(...bounds.map((bound) => bound.upper));
  const tightest = bounds.reduce((best, bound) => (bound.span < best.span ? bound : best));

  if (lower <= upper) {
    return {
      offsetUs: (lower + upper) / 2,
      widthUs: upper - lower,
      samples: samples.length,
      consistent: true,
    };
  }
  // Only a clock step during sampling or a wrong floor model empties the intersection.
  return {
    offsetUs: (tightest.lower + tightest.upper) / 2,
    widthUs: tightest.upper - tightest.lower,
    samples: samples.length,
    consistent: false,
  };
}

export interface ClockOffsetDeps {
  invoke: Invoke;
  clock: { now(): number };
  log(message: string): void;
}

export interface ClockOffset {
  /**
   * Starts an estimate when none is running and none has succeeded, and waits for the one in
   * flight. Never rejects: resolves false when the estimate failed, so the caller drops its batch
   * and a later call tries again.
   */
  ensure(): Promise<boolean>;
  /** The offset in microseconds; usable once `ensure()` resolved true. */
  current(): number;
  /** One resolved `midi_send` round trip, a free sample for the discrepancy check. */
  sample(t0: number, t1: number, nowUs: number): void;
}

// `needEstimate` stays true until an estimate succeeds, so a failed one is retried by the next
// caller instead of leaving a stale or unset offset in use.
export function createClockOffset({ invoke, clock, log }: ClockOffsetDeps): ClockOffset {
  let offsetUs = 0;
  let needEstimate = true;
  let estimating: Promise<boolean> | undefined;

  const measure = async (): Promise<ClockSample> => {
    const t0 = clock.now();
    const rustUs = (await invoke("midi_clock")) as number;
    return { t0, t1: clock.now(), rustUs };
  };

  const adopt = (samples: ClockSample[]): void => {
    const estimate = estimateOffset(samples, CLOCK_RESOLUTION_MS);
    offsetUs = estimate.offsetUs;
    if (!estimate.consistent) log("clock offset samples disagree, using the tightest round trip");
    log(
      `clock offset=${Math.round(estimate.offsetUs)} width=${Math.round(estimate.widthUs)} ` +
        `samples=${estimate.samples}`,
    );
  };

  const runEstimate = async (): Promise<void> => {
    try {
      const samples: ClockSample[] = [];
      for (let index = 0; index < CLOCK_SAMPLES; index += 1) samples.push(await measure());
      adopt(samples);
    } catch (error) {
      log(`clock offset estimate failed: ${describeError(error)}`);
      throw error;
    }
  };

  const ensure = (): Promise<boolean> => {
    if (!needEstimate) return Promise.resolve(true);
    if (!estimating) {
      const running = runEstimate().then(
        () => {
          needEstimate = false;
          return true;
        },
        () => false,
      );
      estimating = running;
      void running.then(() => {
        if (estimating === running) estimating = undefined;
      });
    }
    return estimating;
  };

  return {
    ensure,
    current: () => offsetUs,
    sample(t0, t1, nowUs) {
      const lower = nowUs - 1000 * (t1 + CLOCK_RESOLUTION_MS);
      const upper = nowUs - 1000 * t0;
      const discrepancy =
        offsetUs < lower ? lower - offsetUs : offsetUs > upper ? offsetUs - upper : 0;
      if (discrepancy <= CLOCK_DISCREPANCY_US) return;
      log(`clock discrepancy=${Math.round(discrepancy)} us, re-estimating`);
      needEstimate = true;
      void ensure();
    },
  };
}
