import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type DebugLogModule = typeof import("../debug-log");

const FLUSH_MS = 250;
const AT = "2026-01-02T03:04:05.000Z";
const ENDPOINT = "/__ep133-debug-log";

// The module keeps pending lines and a timer, so each test loads a fresh copy.
async function load(): Promise<DebugLogModule> {
  vi.resetModules();
  return import("../debug-log");
}

function header(): string {
  return `${AT} [page] === Studio loaded at ${location.href}`;
}

describe("debug log", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(AT));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.useRealTimers();
  });

  it("logs nothing and never calls fetch outside dev mode without a sink", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    const log = await load();

    expect(log.isDebugLogEnabled()).toBe(false);
    log.debugLog("command", "check {}");
    log.appendDebugLines([`${AT} [worker] ignored`]);
    await vi.advanceTimersByTimeAsync(FLUSH_MS * 2);

    expect(fetch).not.toHaveBeenCalled();
  });

  it("posts one batch to the dev-server route in dev mode without a sink", async () => {
    vi.stubEnv("MODE", "development");
    const fetch = vi.fn(async () => new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetch);
    const log = await load();

    log.debugLog("command", "check {}");
    await vi.advanceTimersByTimeAsync(FLUSH_MS);

    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith(ENDPOINT, {
      method: "POST",
      body: `${header()}\n${AT} [command] check {}\n`,
    });
  });

  it("passes the lines as a string array to a sink outside dev mode and skips fetch", async () => {
    const sink = vi.fn();
    const fetch = vi.fn();
    vi.stubGlobal("__ep133DebugSink", sink);
    vi.stubGlobal("fetch", fetch);
    const log = await load();

    log.debugLog("command", "one");
    log.appendDebugLines([`${AT} [worker] two`]);
    await vi.advanceTimersByTimeAsync(FLUSH_MS);

    expect(sink).toHaveBeenCalledTimes(1);
    expect(sink).toHaveBeenCalledWith([header(), `${AT} [command] one`, `${AT} [worker] two`]);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("keeps the lines in call order across two batches", async () => {
    const sink = vi.fn();
    vi.stubGlobal("__ep133DebugSink", sink);
    vi.stubGlobal("fetch", vi.fn());
    const log = await load();

    log.debugLog("command", "first");
    await vi.advanceTimersByTimeAsync(FLUSH_MS);
    vi.setSystemTime(new Date(AT));
    log.debugLog("command", "second");
    await vi.advanceTimersByTimeAsync(FLUSH_MS);

    expect(sink).toHaveBeenNthCalledWith(1, [header(), `${AT} [command] first`]);
    expect(sink).toHaveBeenNthCalledWith(2, [`${AT} [command] second`]);
  });

  it("prefers a sink over the dev-server POST in dev mode", async () => {
    vi.stubEnv("MODE", "development");
    const sink = vi.fn();
    const fetch = vi.fn();
    vi.stubGlobal("__ep133DebugSink", sink);
    vi.stubGlobal("fetch", fetch);
    const log = await load();

    log.debugLog("command", "dev");
    await vi.advanceTimersByTimeAsync(FLUSH_MS);

    expect(sink).toHaveBeenCalledWith([header(), `${AT} [command] dev`]);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("picks up a sink installed after the module loaded", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    const log = await load();

    const sink = vi.fn();
    vi.stubGlobal("__ep133DebugSink", sink);
    log.debugLog("command", "late");
    await vi.advanceTimersByTimeAsync(FLUSH_MS);

    expect(sink).toHaveBeenCalledWith([header(), `${AT} [command] late`]);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("drops the batch of a throwing sink and keeps sending later batches", async () => {
    const sink = vi.fn(() => {
      throw new Error("sink failed");
    });
    const fetch = vi.fn();
    vi.stubGlobal("__ep133DebugSink", sink);
    vi.stubGlobal("fetch", fetch);
    const log = await load();

    expect(() => log.debugLog("command", "first")).not.toThrow();
    // A throw inside the flush timer would reject this await.
    await vi.advanceTimersByTimeAsync(FLUSH_MS);

    vi.setSystemTime(new Date(AT));
    log.debugLog("command", "second");
    await vi.advanceTimersByTimeAsync(FLUSH_MS);

    expect(sink).toHaveBeenCalledTimes(2);
    expect(sink).toHaveBeenNthCalledWith(1, [header(), `${AT} [command] first`]);
    expect(sink).toHaveBeenNthCalledWith(2, [`${AT} [command] second`]);
    expect(fetch).not.toHaveBeenCalled();
  });
});
