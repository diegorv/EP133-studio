import type { WorkerMessage } from "./messages";

// Placeholders until ticket 30 replaces them with measured numbers.
export const UNEXPECTED_FRAME_THRESHOLD = 5;
export const UNEXPECTED_FRAME_WINDOW_MS = 2000;
export const UNEXPECTED_FRAME_GRACE_MS = 3000;

export interface FrameCount {
  counted: boolean;
  count: number;
  report: boolean;
}

export interface FrameCounter {
  readonly windowMs: number;
  /** Frames are not counted until `graceMs` after the latest call. */
  startGrace(): void;
  frame(): FrameCount;
}

export interface FrameCounterOptions {
  threshold: number;
  windowMs: number;
  graceMs: number;
  now: () => number;
}

export function createFrameCounter({ threshold, windowMs, graceMs, now }: FrameCounterOptions): FrameCounter {
  const frames: number[] = [];
  let graceStartedAt: number | undefined;
  let reported = false;

  function prune(at: number) {
    let drop = 0;
    while (drop < frames.length) {
      const oldest = frames[drop];
      if (oldest === undefined || at - oldest <= windowMs) break;
      drop++;
    }
    if (drop > 0) frames.splice(0, drop);
  }

  return {
    windowMs,
    startGrace() {
      graceStartedAt = now();
    },
    frame() {
      const at = now();
      prune(at);
      const insideGrace = graceStartedAt !== undefined && at - graceStartedAt < graceMs;
      if (insideGrace) {
        // Frames may age out while counting is paused, so the crossing state follows the window.
        reported = frames.length >= threshold;
        return { counted: false, count: frames.length, report: false };
      }
      frames.push(at);
      const count = frames.length;
      const report = count >= threshold && !reported;
      reported = count >= threshold;
      return { counted: true, count, report };
    },
  };
}

export interface FrameDispatch {
  receive?: (bytes: Uint8Array) => void;
  counter: FrameCounter;
  trace: (message: string) => void;
  notify: (message: WorkerMessage) => void;
}

/**
 * Counts and reports frames that arrive with no receiver. Logging is only a
 * side effect: counting and reporting never depend on whether `trace` emits.
 */
export function handleFrame(bytes: Uint8Array, { receive, counter, trace, notify }: FrameDispatch) {
  if (receive) {
    receive(bytes);
    return;
  }
  trace(`ignored frame from the EP-133 (${bytes.length} bytes)`);
  const { counted, count, report } = counter.frame();
  trace(
    counted
      ? `unexpected frames: ${count} in ${counter.windowMs} ms`
      : "frame inside the grace window, not counted",
  );
  if (report) notify({ type: "unexpected-frames", count, windowMs: counter.windowMs });
}
