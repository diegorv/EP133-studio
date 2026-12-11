import { describe, expect, it, vi } from "vitest";
import { bootstrap } from "../bootstrap";
import { createDebugSink, installDebugSink } from "../debug-sink";

const sinkOf = (target: object) =>
  (target as { __ep133DebugSink?: unknown }).__ep133DebugSink;

describe("createDebugSink", () => {
  it("invokes log_lines once with the batch unchanged", () => {
    const invoke = vi.fn(async () => undefined);
    const sink = createDebugSink(invoke);
    const first = "2026-01-01T00:00:00.000Z [page] first";
    const second = "2026-01-01T00:00:00.000Z [worker] second";

    sink([first, second]);

    expect(invoke.mock.calls).toEqual([["log_lines", { lines: [first, second] }]]);
  });

  it("invokes once per call, in call order", () => {
    const invoke = vi.fn(async () => undefined);
    const sink = createDebugSink(invoke);

    sink(["one"]);
    sink(["two"]);

    expect(invoke.mock.calls).toEqual([
      ["log_lines", { lines: ["one"] }],
      ["log_lines", { lines: ["two"] }],
    ]);
  });

  it("returns undefined and swallows a synchronous throw from invoke", () => {
    const invoke = vi.fn(() => {
      throw new Error("boom");
    });
    const sink = createDebugSink(invoke);

    expect(sink(["line"])).toBeUndefined();
  });

  it("returns undefined and handles a rejected invoke", async () => {
    let calls = 0;
    const invoke = () => {
      calls += 1;
      return Promise.reject(new Error("rejected"));
    };
    const sink = createDebugSink(invoke);

    expect(sink(["line"])).toBeUndefined();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(calls).toBe(1);
  });

  it("makes no invoke when the module loads or the sink is created", () => {
    const invoke = vi.fn(async () => undefined);

    createDebugSink(invoke);

    expect(invoke).not.toHaveBeenCalled();
  });
});

describe("installDebugSink", () => {
  it("installs a working sink on the target without invoking", () => {
    const invoke = vi.fn(async () => undefined);
    const target: Record<string, unknown> = {};

    installDebugSink(target, invoke);

    expect(invoke).not.toHaveBeenCalled();
    expect(sinkOf(target)).toBeTypeOf("function");
    (sinkOf(target) as (lines: string[]) => void)(["line"]);
    expect(invoke.mock.calls).toEqual([["log_lines", { lines: ["line"] }]]);
  });

  it("replaces a sink already on the target", () => {
    const invoke = vi.fn(async () => undefined);
    const previous = vi.fn();
    const target: Record<string, unknown> = { __ep133DebugSink: previous };

    installDebugSink(target, invoke);

    expect(sinkOf(target)).not.toBe(previous);
    expect(sinkOf(target)).toBeTypeOf("function");
  });
});

describe("bootstrap with the debugSink shim", () => {
  it("installs the sink before the Studio loads and keeps native Web MIDI", () => {
    const invoke = vi.fn(async () => undefined);
    const target: Record<string, unknown> = {};
    const native = vi.fn();
    const win = {
      top: undefined as unknown,
      isSecureContext: true,
      navigator: { userAgent: "test-ua", requestMIDIAccess: native },
    };
    win.top = win;
    const createWebMidi = vi.fn();
    const log = vi.fn();

    bootstrap(win, {
      log,
      createWebMidi,
      shims: [{ name: "debugSink", install: () => installDebugSink(target, invoke) }],
    });

    expect(sinkOf(target)).toBeTypeOf("function");
    expect(win.navigator.requestMIDIAccess).toBe(native);
    expect(createWebMidi).not.toHaveBeenCalled();
  });
});
