import { describe, expect, it, vi } from "vitest";
import { bootstrap } from "../bootstrap";

function access(inputs: number, outputs: number) {
  const fill = (prefix: string, count: number) =>
    new Map(Array.from({ length: count }, (_, index) => [`${prefix}${index}`, { id: `${prefix}${index}` }]));
  return { inputs: fill("in", inputs), outputs: fill("out", outputs) };
}

interface FakeWinOptions {
  top?: unknown;
  isSecureContext?: boolean;
  locks?: unknown;
  userAgent?: string;
  requestMIDIAccess?: unknown;
}

function makeWin(options: FakeWinOptions = {}) {
  const win = {
    top: undefined as unknown,
    isSecureContext: options.isSecureContext ?? true,
    navigator: {
      userAgent: options.userAgent ?? "test-ua",
      locks: "locks" in options ? options.locks : {},
      requestMIDIAccess: options.requestMIDIAccess,
    },
  };
  win.top = "top" in options ? options.top : win;
  return win;
}

const startLine = (webmidi: "native" | "installed", locks: boolean, ua = "test-ua") =>
  `bootstrap webmidi=${webmidi} isSecureContext=true locks=${locks} ua=${ua}`;

describe("bootstrap", () => {
  it("does nothing in a non-top frame", () => {
    const win = makeWin({ top: {} });
    const log = vi.fn();
    const install = vi.fn();
    const createWebMidi = vi.fn();

    bootstrap(win, { log, createWebMidi, shims: [{ name: "locks", install }] });

    expect(win.navigator.requestMIDIAccess).toBeUndefined();
    expect(install).not.toHaveBeenCalled();
    expect(createWebMidi).not.toHaveBeenCalled();
    expect(log).not.toHaveBeenCalled();
  });

  it("keeps a native requestMIDIAccess, runs the shims and logs webmidi=native", () => {
    const native = vi.fn();
    const win = makeWin({ requestMIDIAccess: native, userAgent: "native-ua" });
    const log = vi.fn();
    const install = vi.fn();
    const createWebMidi = vi.fn();

    bootstrap(win, { log, createWebMidi, shims: [{ name: "debug-sink", install }] });

    expect(win.navigator.requestMIDIAccess).toBe(native);
    expect(createWebMidi).not.toHaveBeenCalled();
    expect(install).toHaveBeenCalledTimes(1);
    expect(log.mock.calls).toEqual([[startLine("native", true, "native-ua")]]);
  });

  it("installs the factory, after the shims, when Web MIDI is missing", () => {
    const win = makeWin();
    const order: string[] = [];
    const factory = { requestMIDIAccess: vi.fn(async () => access(0, 0)) };
    const createWebMidi = vi.fn(() => {
      order.push("createWebMidi");
      return factory;
    });
    const log = vi.fn();

    bootstrap(win, {
      log,
      createWebMidi,
      shims: [{ name: "locks", install: () => order.push("shim") }],
    });

    order.push("after");
    expect(order).toEqual(["shim", "createWebMidi", "after"]);
    expect(createWebMidi).toHaveBeenCalledTimes(1);
    expect(typeof win.navigator.requestMIDIAccess).toBe("function");
    expect(win.navigator.requestMIDIAccess).not.toBe(factory.requestMIDIAccess);
    expect(log.mock.calls).toEqual([[startLine("installed", true)]]);
  });

  it("logs a shim that throws and still installs Web MIDI", () => {
    const win = makeWin({ locks: undefined });
    const log = vi.fn();
    const second = vi.fn();
    const factory = { requestMIDIAccess: vi.fn(async () => access(0, 0)) };

    bootstrap(win, {
      log,
      createWebMidi: () => factory,
      shims: [
        {
          name: "broken",
          install() {
            throw new Error("boom");
          },
        },
        { name: "second", install: second },
      ],
    });

    expect(second).toHaveBeenCalledTimes(1);
    expect(typeof win.navigator.requestMIDIAccess).toBe("function");
    expect(log.mock.calls).toEqual([["shim broken failed: boom"], [startLine("installed", false)]]);
  });

  it("logs the first settled access once, with its port counts", async () => {
    const win = makeWin();
    const granted = access(1, 2);
    const request = vi.fn(async () => granted);
    const log = vi.fn();

    bootstrap(win, { log, createWebMidi: () => ({ requestMIDIAccess: request }), shims: [] });
    const installed = win.navigator.requestMIDIAccess as () => Promise<unknown>;

    await expect(installed()).resolves.toBe(granted);
    expect(log.mock.calls).toEqual([[startLine("installed", true)], ["first requestMIDIAccess: inputs=1 outputs=2"]]);

    await expect(installed()).resolves.toBe(granted);
    expect(request).toHaveBeenCalledTimes(2);
    expect(log).toHaveBeenCalledTimes(2);
  });

  it("logs a rejected first access and rejects with the same error", async () => {
    const win = makeWin();
    const error = new Error("no permission");
    const request = vi.fn(async () => {
      throw error;
    });
    const log = vi.fn();

    bootstrap(win, { log, createWebMidi: () => ({ requestMIDIAccess: request }), shims: [] });
    const installed = win.navigator.requestMIDIAccess as () => Promise<unknown>;

    await expect(installed()).rejects.toBe(error);
    expect(log.mock.calls).toEqual([
      [startLine("installed", true)],
      ["first requestMIDIAccess failed: no permission"],
    ]);
  });
});
