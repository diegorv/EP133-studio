import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("webmidi modules", () => {
  it("has no side effects at import or factory creation", async () => {
    vi.useFakeTimers();
    vi.resetModules();

    const [{ createWebMidi }, { createPollPortSource }] = await Promise.all([
      import("../create-web-midi"),
      import("../poll-port-source"),
    ]);

    const invoke = vi.fn(async () => undefined);
    const log = vi.fn();
    const timers = { setInterval: vi.fn() };

    createWebMidi({
      invoke,
      createChannel: () => ({ onmessage: () => {} }),
      clock: { now: () => 0, timeOrigin: 0 },
      log,
      ports: { sync: async () => {} },
    });
    createPollPortSource({ invoke, timers });

    expect(vi.getTimerCount()).toBe(0);
    expect(invoke).not.toHaveBeenCalled();
    expect("requestMIDIAccess" in navigator).toBe(false);
    expect(timers.setInterval).not.toHaveBeenCalled();
    expect(log).not.toHaveBeenCalled();
  });
});
