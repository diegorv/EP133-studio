import { describe, expect, it, vi } from "vitest";
import type { WorkerMessage } from "../ep133/messages";
import {
  createFrameCounter,
  type FrameCounter,
  handleFrame,
  UNEXPECTED_FRAME_GRACE_MS,
  UNEXPECTED_FRAME_THRESHOLD,
  UNEXPECTED_FRAME_WINDOW_MS,
} from "../ep133/unexpected-frames";

function fakeClock(start = 0) {
  let time = start;
  return {
    now: () => time,
    advance: (ms: number) => {
      time += ms;
    },
  };
}

function counterWith(clock: { now: () => number }) {
  return createFrameCounter({
    threshold: UNEXPECTED_FRAME_THRESHOLD,
    windowMs: UNEXPECTED_FRAME_WINDOW_MS,
    graceMs: UNEXPECTED_FRAME_GRACE_MS,
    now: clock.now,
  });
}

describe("frame counter", () => {
  it("reports once when a frame brings the count up to the threshold", () => {
    const counter = counterWith(fakeClock());
    for (let count = 1; count < UNEXPECTED_FRAME_THRESHOLD; count++) {
      expect(counter.frame()).toEqual({ counted: true, count, report: false });
    }
    expect(counter.frame()).toEqual({
      counted: true,
      count: UNEXPECTED_FRAME_THRESHOLD,
      report: true,
    });
  });

  it("does not report again while the count stays at or above the threshold", () => {
    const clock = fakeClock();
    const counter = counterWith(clock);
    const reports: number[] = [];
    for (let i = 0; i < UNEXPECTED_FRAME_THRESHOLD * 4; i++) {
      clock.advance(100);
      const result = counter.frame();
      if (result.report) reports.push(result.count);
    }
    expect(reports).toEqual([UNEXPECTED_FRAME_THRESHOLD]);
  });

  it("drops frames older than the window and reports the next crossing", () => {
    const clock = fakeClock();
    const counter = counterWith(clock);
    for (let count = 1; count <= UNEXPECTED_FRAME_THRESHOLD; count++) {
      expect(counter.frame().report).toBe(count === UNEXPECTED_FRAME_THRESHOLD);
    }

    clock.advance(UNEXPECTED_FRAME_WINDOW_MS + 1);
    expect(counter.frame()).toEqual({ counted: true, count: 1, report: false });
    for (let count = 2; count < UNEXPECTED_FRAME_THRESHOLD; count++) {
      expect(counter.frame()).toEqual({ counted: true, count, report: false });
    }
    expect(counter.frame()).toEqual({
      counted: true,
      count: UNEXPECTED_FRAME_THRESHOLD,
      report: true,
    });
  });

  it("keeps a frame that is exactly windowMs old and drops it once older", () => {
    const clock = fakeClock();
    const counter = counterWith(clock);
    expect(counter.frame().count).toBe(1);

    clock.advance(UNEXPECTED_FRAME_WINDOW_MS);
    expect(counter.frame()).toEqual({ counted: true, count: 2, report: false });

    clock.advance(1);
    expect(counter.frame()).toEqual({ counted: true, count: 2, report: false });
  });

  it("does not count a frame inside the grace window and counts one at its end", () => {
    const clock = fakeClock();
    const counter = counterWith(clock);
    counter.startGrace();

    clock.advance(UNEXPECTED_FRAME_GRACE_MS - 1);
    expect(counter.frame()).toEqual({ counted: false, count: 0, report: false });

    clock.advance(1);
    expect(counter.frame()).toEqual({ counted: true, count: 1, report: false });
  });

  it("starts the grace window again from the latest startGrace() call", () => {
    const clock = fakeClock();
    const counter = counterWith(clock);
    counter.startGrace();
    clock.advance(UNEXPECTED_FRAME_GRACE_MS - 1);
    counter.startGrace();
    clock.advance(UNEXPECTED_FRAME_GRACE_MS - 1);
    expect(counter.frame()).toEqual({ counted: false, count: 0, report: false });

    clock.advance(1);
    expect(counter.frame()).toEqual({ counted: true, count: 1, report: false });
  });
});

describe("handleFrame", () => {
  const bytes = new Uint8Array([0xf0, 0x01, 0xf7]);

  it("delivers a frame to a receiver without counting, tracing or notifying", () => {
    const receive = vi.fn();
    const trace = vi.fn();
    const notify = vi.fn();
    const counter: FrameCounter = {
      windowMs: UNEXPECTED_FRAME_WINDOW_MS,
      startGrace: vi.fn(),
      frame: vi.fn(() => ({ counted: true, count: 1, report: true })),
    };

    handleFrame(bytes, { receive, counter, trace, notify });

    expect(receive).toHaveBeenCalledOnce();
    expect(receive).toHaveBeenCalledWith(bytes);
    expect(counter.frame).not.toHaveBeenCalled();
    expect(trace).not.toHaveBeenCalled();
    expect(notify).not.toHaveBeenCalled();
  });

  it("counts and reports with a no-op trace, so logging off cannot disable reporting", () => {
    const counter = counterWith(fakeClock());
    const trace = vi.fn();
    const notify = vi.fn<(message: WorkerMessage) => void>();

    for (let i = 0; i < UNEXPECTED_FRAME_THRESHOLD; i++) handleFrame(bytes, { counter, trace, notify });

    expect(notify).toHaveBeenCalledOnce();
    expect(notify).toHaveBeenCalledWith({
      type: "unexpected-frames",
      count: UNEXPECTED_FRAME_THRESHOLD,
      windowMs: UNEXPECTED_FRAME_WINDOW_MS,
    });
  });

  it("traces the ignored frame and the running count when trace records", () => {
    const counter = counterWith(fakeClock());
    const trace = vi.fn();
    const notify = vi.fn();

    for (let i = 0; i < UNEXPECTED_FRAME_THRESHOLD; i++) handleFrame(bytes, { counter, trace, notify });

    const lines = trace.mock.calls.map(([line]) => line);
    expect(lines.slice(0, 2)).toEqual([
      `ignored frame from the EP-133 (${bytes.length} bytes)`,
      `unexpected frames: 1 in ${UNEXPECTED_FRAME_WINDOW_MS} ms`,
    ]);
    expect(lines).toContain(
      `unexpected frames: ${UNEXPECTED_FRAME_THRESHOLD} in ${UNEXPECTED_FRAME_WINDOW_MS} ms`,
    );
    expect(lines).toHaveLength(UNEXPECTED_FRAME_THRESHOLD * 2);
  });

  it("traces a frame inside the grace window instead of a count", () => {
    const clock = fakeClock();
    const counter = counterWith(clock);
    counter.startGrace();
    const trace = vi.fn();
    const notify = vi.fn();

    handleFrame(bytes, { counter, trace, notify });

    expect(trace.mock.calls.map(([line]) => line)).toEqual([
      `ignored frame from the EP-133 (${bytes.length} bytes)`,
      "frame inside the grace window, not counted",
    ]);
    expect(notify).not.toHaveBeenCalled();
  });
});
