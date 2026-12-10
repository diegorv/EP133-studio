import { describe, expect, it, vi } from "vitest";
import { createWorkerTrace } from "../ep133/worker-trace";

describe("Worker trace", () => {
  it("posts a worker log line only while it is enabled", () => {
    const notify = vi.fn();
    const trace = createWorkerTrace(notify);

    expect(trace.enabled()).toBe(false);
    trace.trace("before enable");
    expect(notify).not.toHaveBeenCalled();

    trace.setEnabled(true);
    expect(trace.enabled()).toBe(true);
    trace.trace("hello");
    expect(notify).toHaveBeenCalledOnce();
    expect(notify).toHaveBeenCalledWith({
      type: "log",
      line: expect.stringMatching(/\[worker\] hello$/),
    });

    trace.setEnabled(false);
    expect(trace.enabled()).toBe(false);
    trace.trace("after disable");
    expect(notify).toHaveBeenCalledOnce();
  });
});
