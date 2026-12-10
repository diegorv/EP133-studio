import { afterEach, describe, expect, it, vi } from "vitest";
import { BrowserTransport } from "../browser-transport";
import { debugLine } from "../debug-log";
import type { WorkerMessage } from "../ep133/messages";

class MockPort extends EventTarget {
  readonly name = "EP-133";
  state: MIDIPortDeviceState = "connected";
  readonly open = vi.fn(async () => this);
  readonly close = vi.fn(async () => this);
  readonly send = vi.fn();
}

function browser() {
  const input = new MockPort();
  const output = new MockPort();
  const access = Object.assign(new EventTarget(), {
    inputs: new Map([["in", input]]),
    outputs: new Map([["out", output]]),
  });
  const workerMessage = vi.fn();
  const terminate = vi.fn();
  let worker: { onmessage?: (message: { data: WorkerMessage }) => void } | undefined;
  let held = false;
  const requestMIDIAccess = vi.fn(async () => access);

  vi.stubGlobal("isSecureContext", true);
  vi.stubGlobal("navigator", {
    requestMIDIAccess,
    locks: {
      request: async (name: string, _options: object, job: (lock: object | null) => Promise<void>) => {
        if (held) return job(null);
        held = true;
        try {
          await job({ name });
        } finally {
          held = false;
        }
      },
    },
  });
  vi.stubGlobal(
    "Worker",
    class {
      onmessage?: (message: { data: WorkerMessage }) => void;
      readonly postMessage = workerMessage;
      readonly terminate = terminate;

      constructor() {
        worker = this;
      }
    },
  );

  return {
    access,
    input,
    output,
    workerMessage,
    terminate,
    requestMIDIAccess,
    held: () => held,
    reply: (data: WorkerMessage) => worker?.onmessage?.({ data }),
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("BrowserTransport", () => {
  it("sends MIDI only after the worker verifies the selected pad", async () => {
    const { output, reply } = browser();
    const transport = new BrowserTransport(vi.fn());
    await transport.connect();
    const pad = { label: "D7", slot: 988, trimStart: 0, trimEnd: 45750 };

    const stale = transport.playPad(9, pad, 2);
    expect(output.send).not.toHaveBeenCalled();
    reply({ type: "error", id: 1, message: "The active EP-133 project changed." });
    await expect(stale).rejects.toThrow("project changed");
    expect(output.send).not.toHaveBeenCalled();

    const playing = transport.playPad(9, pad, 2);
    reply({ type: "done", id: 2, result: { kind: "play-pad" } });
    await playing;
    expect(output.send).toHaveBeenNthCalledWith(1, [0x91, 81, 100]);
    expect(output.send).toHaveBeenNthCalledWith(2, [0x81, 81, 0], expect.any(Number));
    transport.disconnect();
    expect(output.send).toHaveBeenNthCalledWith(3, [0x81, 81, 0]);
  });

  it("passes the worker's byte progress to the caller", async () => {
    const { reply } = browser();
    const transport = new BrowserTransport(vi.fn());
    await transport.connect();
    const onProgress = vi.fn();

    const upload = transport.uploadPcm(99, "kick", new Uint8Array([1, 2]), 1, {}, onProgress);
    reply({ type: "progress", message: "Writing 1/2 PCM bytes", bytes: { done: 1, total: 2 } });
    reply({
      type: "done",
      id: 1,
      result: {
        kind: "upload",
        occupied: 1,
        sound: { slot: 99, name: "kick", bytes: 2, crc: 1, metadata: {} },
      },
    });
    await upload;
    expect(onProgress).toHaveBeenCalledWith("Writing 1/2 PCM bytes", { done: 1, total: 2 });
    transport.disconnect();
  });

  it("forwards unexpected frame reports even when no job is pending", async () => {
    const { reply } = browser();
    const onUnexpectedFrames = vi.fn();
    const transport = new BrowserTransport(vi.fn(), { onUnexpectedFrames });
    await transport.connect();

    reply({ type: "unexpected-frames", count: 5, windowMs: 2000 });

    expect(onUnexpectedFrames).toHaveBeenCalledOnce();
    expect(onUnexpectedFrames).toHaveBeenCalledWith({ count: 5, windowMs: 2000 });
    transport.disconnect();
  });

  it("drops unexpected frame reports from a terminated Worker", async () => {
    const { reply } = browser();
    const onUnexpectedFrames = vi.fn();
    const transport = new BrowserTransport(vi.fn(), { onUnexpectedFrames });
    await transport.connect();

    transport.disconnect();
    reply({ type: "unexpected-frames", count: 5, windowMs: 2000 });

    expect(onUnexpectedFrames).not.toHaveBeenCalled();
  });

  it("tells the Worker that logging is off before the first job", async () => {
    const { workerMessage, reply } = browser();
    const transport = new BrowserTransport(vi.fn());
    await transport.connect();

    expect(workerMessage).toHaveBeenNthCalledWith(1, { type: "debug", enabled: false });

    const samples = transport.readSamples(vi.fn());
    expect(workerMessage).toHaveBeenNthCalledWith(
      2,
      { type: "run", id: 1, job: { kind: "directory", metadata: true } },
      [],
    );
    reply({ type: "done", id: 1, result: { kind: "directory", sounds: [], chunkBytes: 0 } });
    await samples;
    transport.disconnect();
  });

  it("tells the Worker that logging is on when a host sink is installed", async () => {
    vi.stubGlobal("__ep133DebugSink", vi.fn());
    const { workerMessage } = browser();
    const transport = new BrowserTransport(vi.fn());
    await transport.connect();

    expect(workerMessage).toHaveBeenNthCalledWith(1, { type: "debug", enabled: true });
    transport.disconnect();
  });

  it("tells the Worker that logging is on in development mode without a sink", async () => {
    vi.stubEnv("MODE", "development");
    const { workerMessage } = browser();
    const transport = new BrowserTransport(vi.fn());
    await transport.connect();

    expect(workerMessage).toHaveBeenNthCalledWith(1, { type: "debug", enabled: true });
    transport.disconnect();
  });

  it("hands a Worker log line to a host sink", async () => {
    const sink = vi.fn();
    vi.stubGlobal("__ep133DebugSink", sink);
    const { reply } = browser();
    const transport = new BrowserTransport(vi.fn());
    await transport.connect();

    const line = debugLine("worker", "hello from the Worker");
    reply({ type: "log", line });
    transport.disconnect();

    await vi.waitFor(() => expect(sink).toHaveBeenCalledWith(expect.arrayContaining([line])));
  });

  it("rejects an in-flight upload on USB loss and releases the session after closing the ports", async () => {
    const { access, input, output, workerMessage, terminate, held, reply } = browser();
    const onDisconnect = vi.fn();
    const transport = new BrowserTransport(onDisconnect);
    await transport.connect();

    const upload = transport.uploadSample(999, "test", new Uint8Array([1, 2]), vi.fn());
    expect(workerMessage).toHaveBeenCalledWith(
      expect.objectContaining({ type: "run", job: expect.objectContaining({ kind: "upload" }) }),
      [expect.any(ArrayBuffer)],
    );
    await expect(transport.readSamples(vi.fn())).rejects.toThrow("already running");
    await expect(new BrowserTransport(vi.fn()).connect()).rejects.toThrow("Another Studio tab");

    input.state = "disconnected";
    access.dispatchEvent(new Event("statechange"));
    reply({ type: "send", bytes: new Uint8Array([0xf0, 0xf7]) });
    await expect(upload).rejects.toThrow("disconnected");
    expect(output.send).not.toHaveBeenCalled();
    expect(terminate).toHaveBeenCalledOnce();
    expect(onDisconnect).toHaveBeenCalledWith("The EP-133 disconnected.");
    await vi.waitFor(() => expect(held()).toBe(false));
    expect(input.close).toHaveBeenCalledOnce();
    expect(output.close).toHaveBeenCalledOnce();
  });

  it("allows immediate reconnect after disconnect() or close() and accepts EP-133 MIDI port names", async () => {
    const { input, output } = browser();
    Object.defineProperty(input, "name", { value: "EP-133 MIDI" });
    Object.defineProperty(output, "name", { value: "EP-133 MIDI" });
    const transport = new BrowserTransport(vi.fn());

    await transport.connect();
    transport.disconnect();
    // Immediate reconnect before async port close / lock release finishes should wait cleanly.
    await transport.connect();
    expect(transport.isConnected()).toBe(true);

    await transport.close();
    expect(transport.isConnected()).toBe(false);
    await transport.connect();
    expect(transport.isConnected()).toBe(true);
    await transport.close();
  });

  it("shows the permission message only when MIDI access rejects with NotAllowedError", async () => {
    const { requestMIDIAccess } = browser();
    const transport = new BrowserTransport(vi.fn());
    requestMIDIAccess.mockRejectedValueOnce(new DOMException("denied", "NotAllowedError"));

    await expect(transport.connect()).rejects.toMatchObject({
      name: "CommandError",
      message: "MIDI SysEx permission is required. Allow it in Chrome’s site settings and retry.",
    });
  });

  it("shows the platform error when MIDI access fails for another reason", async () => {
    const { requestMIDIAccess } = browser();
    const transport = new BrowserTransport(vi.fn());

    requestMIDIAccess.mockRejectedValueOnce(new DOMException("no MIDI support", "NotSupportedError"));
    await expect(transport.connect()).rejects.toMatchObject({
      name: "CommandError",
      message: "NotSupportedError: no MIDI support",
    });

    requestMIDIAccess.mockRejectedValueOnce(new DOMException("blocked by policy", "SecurityError"));
    await expect(transport.connect()).rejects.toMatchObject({
      name: "CommandError",
      message: "SecurityError: blocked by policy",
    });

    requestMIDIAccess.mockRejectedValueOnce("CoreMIDI: client creation failed");
    await expect(transport.connect()).rejects.toMatchObject({
      name: "CommandError",
      message: "CoreMIDI: client creation failed",
    });
  });
});
