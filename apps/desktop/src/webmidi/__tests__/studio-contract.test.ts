import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi, type Mock } from "vitest";
import { BrowserTransport } from "../../../../studio/src/api/browser-transport";
import type { PageMessage, WorkerMessage } from "../../../../studio/src/api/ep133/messages";
import { createWebMidi, type PortList, type WebMidi } from "../create-web-midi";
import type { MidiAccess } from "../ports";
import {
  answerMidiClock,
  createFakeChannels,
  createFakeInvoke,
  createFakePortSource,
  createFakeRustClock,
  type FakeRustClock,
  type InvokeCall,
} from "./fakes";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const EP133_PORTS: PortList = {
  inputs: [{ id: "ep133-in", name: "EP-133" }],
  outputs: [{ id: "ep133-out", name: "EP-133" }],
};

const NO_PORTS: PortList = { inputs: [], outputs: [] };

class FakeWorker {
  onmessage?: (message: { data: WorkerMessage }) => void;
  onerror?: () => void;
  onmessageerror?: () => void;
  readonly postMessage = vi.fn<(message: PageMessage, transfer?: Transferable[]) => void>();
  readonly terminate = vi.fn();

  constructor(workers: FakeWorker[]) {
    workers.push(this);
  }
}

interface StudioGlobals {
  requestMIDIAccess: Mock<(options?: { sysex?: boolean }) => Promise<MidiAccess>>;
  /** Every access the factory returned, in request order. */
  accesses: MidiAccess[];
  workers: FakeWorker[];
}

function installStudioGlobals(midi: WebMidi): StudioGlobals {
  const accesses: MidiAccess[] = [];
  const requestMIDIAccess = vi.fn(async (options?: { sysex?: boolean }) => {
    const access = await midi.requestMIDIAccess(options);
    accesses.push(access);
    return access;
  });

  let held = false;
  const locks = {
    request: async (
      name: string,
      _options: object,
      job: (lock: { name: string } | null) => Promise<void>,
    ) => {
      if (held) return job(null);
      held = true;
      try {
        await job({ name });
      } finally {
        held = false;
      }
    },
  };

  const workers: FakeWorker[] = [];
  vi.stubGlobal("window", Object.assign(new EventTarget(), { isSecureContext: true }));
  vi.stubGlobal("document", new EventTarget());
  vi.stubGlobal("navigator", { requestMIDIAccess, locks });
  vi.stubGlobal(
    "Worker",
    class extends FakeWorker {
      constructor() {
        super(workers);
      }
    },
  );

  return { requestMIDIAccess, accesses, workers };
}

const OFFSET_US = 1_000_000;

function harness(initial: PortList, rust: FakeRustClock = createFakeRustClock({ offsetUs: OFFSET_US })) {
  const fakeInvoke = createFakeInvoke(answerMidiClock(rust));
  const channels = createFakeChannels();
  const clock = rust;
  const log = vi.fn();
  const portSource = createFakePortSource(initial);
  const midi = createWebMidi({
    invoke: fakeInvoke.invoke,
    createChannel: channels.createChannel,
    clock: clock.clock,
    log,
    ports: portSource.source,
  });
  const globals = installStudioGlobals(midi);
  return { fakeInvoke, channels, clock, log, portSource, midi, ...globals };
}

function messagesOf(call: InvokeCall): unknown {
  return (call.args as { messages: unknown[] }).messages;
}

describe("BrowserTransport against createWebMidi", () => {
  it("drives the Studio session through the unplug, the replug and an immediate reconnect", async () => {
    const h = harness(EP133_PORTS);

    // Step 1: refreshMidiPorts() takes an access before any connect.
    const earlyAccess = await h.requestMIDIAccess({ sysex: false });

    // Step 2: connect() opens the pair through a sysex:true access.
    const onDisconnect = vi.fn();
    const transport = new BrowserTransport(onDisconnect);
    await transport.connect();

    expect(h.requestMIDIAccess).toHaveBeenCalledWith({ sysex: true });
    const access = h.accesses[1]!;
    expect(access).not.toBe(earlyAccess);
    expect(access.sysexEnabled).toBe(true);
    expect([...earlyAccess.inputs.keys()]).toEqual(["ep133-in"]);
    expect([...earlyAccess.outputs.keys()]).toEqual(["ep133-out"]);
    expect(earlyAccess.outputs.get("ep133-out")!.connection).toBe("closed");

    const openInputs = h.fakeInvoke.callsFor("midi_open_input");
    expect(openInputs).toHaveLength(1);
    expect(openInputs[0]!.args?.id).toBe("ep133-in");
    expect(openInputs[0]!.args?.onMessage).toBe(h.channels.channels[0]);
    expect(h.fakeInvoke.callsFor("midi_open_output")).toEqual([
      { command: "midi_open_output", args: { id: "ep133-out" } },
    ]);

    // Step 3: a Worker "send" reply for a pending job reaches midi_send.
    const job = transport.readSampleDirectory(vi.fn());
    const worker = h.workers[0]!;
    expect(worker.postMessage).toHaveBeenCalledWith(
      { type: "run", id: 1, job: { kind: "directory", metadata: false } },
      [],
    );
    worker.onmessage?.({
      data: { type: "send", bytes: new Uint8Array([0xf0, 0x7e, 0x7f, 0xf7]) },
    });
    await vi.waitFor(() => expect(h.fakeInvoke.callsFor("midi_send")).toHaveLength(1));
    expect(messagesOf(h.fakeInvoke.callsFor("midi_send")[0]!)).toEqual([
      { id: "ep133-out", bytes: [0xf0, 0x7e, 0x7f, 0xf7], deadlineUs: null },
    ]);
    worker.onmessage?.({
      data: { type: "done", id: 1, result: { kind: "directory", sounds: [], chunkBytes: 0 } },
    });
    await expect(job).resolves.toEqual({ kind: "directory", sounds: [], chunkBytes: 0 });

    // Step 4: a SysEx frame from the input channel reaches the Worker with its buffer.
    h.channels.channels[0]!.onmessage([0xf0, 0x01, 0xf7]);
    const frame = worker.postMessage.mock.calls.find(([message]) => message.type === "frame");
    expect(frame?.[0]).toEqual({ type: "frame", bytes: new Uint8Array([0xf0, 0x01, 0xf7]) });
    expect(frame?.[1]).toHaveLength(1);
    expect(new Uint8Array(frame?.[1]?.[0] as ArrayBuffer)).toEqual(
      new Uint8Array([0xf0, 0x01, 0xf7]),
    );

    // Step 5: sendMidi carries the timestamp as 250 ms on Rust's clock; clearMidi queues a clear.
    transport.sendMidi([0x90, 60, 100], 250);
    transport.clearMidi();
    await vi.waitFor(() => expect(h.fakeInvoke.callsFor("midi_send")).toHaveLength(3));
    const sends = h.fakeInvoke.callsFor("midi_send");
    expect(messagesOf(sends[1]!)).toEqual([
      { id: "ep133-out", bytes: [0x90, 60, 100], deadlineUs: 250 * 1000 + h.clock.offsetUs },
    ]);
    expect(messagesOf(sends[2]!)).toEqual([{ id: "ep133-out", clear: true }]);

    // Step 6: the port list drops the pair. The open ports go pending, then the aborted
    // session closes and releases them exactly once.
    h.portSource.apply(NO_PORTS);
    expect(onDisconnect).toHaveBeenNthCalledWith(1, "The EP-133 disconnected.");
    expect(transport.isConnected()).toBe(false);
    await vi.waitFor(() => expect(h.fakeInvoke.callsFor("midi_close_input")).toHaveLength(1));
    await vi.waitFor(() => expect(h.fakeInvoke.callsFor("midi_close_output")).toHaveLength(1));
    expect(h.fakeInvoke.callsFor("midi_close_input")[0]!.args).toEqual({ id: "ep133-in" });
    expect(h.fakeInvoke.callsFor("midi_close_output")[0]!.args).toEqual({ id: "ep133-out" });

    // Step 7: the pair returns and connect() opens a fresh session.
    h.portSource.apply(EP133_PORTS);
    await transport.connect();
    expect(transport.isConnected()).toBe(true);
    const reopenedInputs = h.fakeInvoke.callsFor("midi_open_input");
    expect(reopenedInputs).toHaveLength(2);
    expect(reopenedInputs[1]!.args?.id).toBe("ep133-in");
    expect(reopenedInputs[1]!.args?.onMessage).toBe(h.channels.channels[1]);
    expect(reopenedInputs[1]!.args?.onMessage).not.toBe(openInputs[0]!.args?.onMessage);
    expect(h.fakeInvoke.callsFor("midi_open_output")).toEqual([
      { command: "midi_open_output", args: { id: "ep133-out" } },
      { command: "midi_open_output", args: { id: "ep133-out" } },
    ]);

    // The Studio's own reconnect path: disconnect() immediately followed by connect().
    transport.disconnect();
    await transport.connect();
    expect(transport.isConnected()).toBe(true);

    await transport.close();
    expect(transport.isConnected()).toBe(false);
  });

  it("mirrors the generic-port path of connectMidi against a fresh factory", async () => {
    const h = harness({
      inputs: [{ id: "iac-in", name: "IAC Driver Bus 1" }],
      outputs: [{ id: "iac-out", name: "IAC Driver Bus 1" }],
    });

    // connectMidi() for a port that is neither the simulator nor an EP-133 name.
    const access = await h.requestMIDIAccess({ sysex: true });
    const outputs = [...access.outputs.values()].filter((port) => port.state === "connected");
    const inputs = [...access.inputs.values()].filter((port) => port.state === "connected");
    const matchOut = outputs.find((port) => port.name === "IAC Driver Bus 1");
    const matchIn = inputs.find((port) => port.name === matchOut?.name) ?? null;
    expect(matchOut).toBeDefined();
    expect(matchIn).not.toBeNull();

    await matchOut!.open();
    await matchIn!.open();
    const received: Uint8Array[] = [];
    matchIn!.onmidimessage = (event: Event) => {
      const data = (event as Event & { data?: Uint8Array }).data;
      if (data) received.push(new Uint8Array(data));
    };
    // The onmidimessage setter must not open a port that is already open.
    expect(h.fakeInvoke.callsFor("midi_open_input")).toHaveLength(1);
    expect(h.fakeInvoke.callsFor("midi_open_output")).toHaveLength(1);

    h.channels.channels[0]!.onmessage([0xb0, 1, 2]);
    expect(received).toHaveLength(1);
    expect(received[0]).toBeInstanceOf(Uint8Array);
    expect(received[0]).toEqual(new Uint8Array([0xb0, 1, 2]));

    matchOut!.send([0x90, 60, 100], 250);
    matchOut!.clear?.();
    await vi.waitFor(() => expect(h.fakeInvoke.callsFor("midi_send")).toHaveLength(2));
    const sends = h.fakeInvoke.callsFor("midi_send");
    expect(messagesOf(sends[0]!)).toEqual([
      { id: "iac-out", bytes: [0x90, 60, 100], deadlineUs: 250 * 1000 + h.clock.offsetUs },
    ]);
    expect(messagesOf(sends[1]!)).toEqual([{ id: "iac-out", clear: true }]);

    // closeHardwareMidi(): the handler is detached before the ports close.
    matchIn!.onmidimessage = null;
    h.channels.channels[0]!.onmessage([0xb0, 2, 3]);
    expect(received).toHaveLength(1);

    await matchIn!.close();
    await matchOut!.close();
    expect(h.fakeInvoke.callsFor("midi_close_input")).toHaveLength(1);
    expect(h.fakeInvoke.callsFor("midi_close_output")).toHaveLength(1);
    expect(h.fakeInvoke.callsFor("midi_close_input")[0]!.args).toEqual({ id: "iac-in" });
    expect(h.fakeInvoke.callsFor("midi_close_output")[0]!.args).toEqual({ id: "iac-out" });
  });
});

const STUDIO_SRC = fileURLToPath(new URL("../../../../studio/src", import.meta.url));

const STUDIO_MIDI_PATTERN =
  /requestMIDIAccess|midimessage|statechange|MIDIAccess|MIDIInput|MIDIOutput|MIDIPort|MIDIMessageEvent|sysexEnabled|\.clear\?\.\(\)/;

// Every line the Studio reads through the factory. Paths are relative to apps/studio/src
// and lines are trimmed, so unrelated edits do not change the list.
const EXPECTED_STUDIO_MIDI_LINES = [
  "api/browser-studio-transport.ts: let midiAccess: MIDIAccess | null = null;",
  "api/browser-studio-transport.ts: let midiInput: MIDIInput | null = null;",
  "api/browser-studio-transport.ts: let midiOutput: (MIDIOutput & { clear?: () => void }) | null = null;",
  "api/browser-studio-transport.ts: midiOutput?.clear?.();",
  "api/browser-studio-transport.ts: midiInput.onmidimessage = null;",
  "api/browser-studio-transport.ts: if (typeof navigator === \"undefined\" || !navigator.requestMIDIAccess) {",
  "api/browser-studio-transport.ts: midiAccess = await navigator.requestMIDIAccess({ sysex: false });",
  "api/browser-studio-transport.ts: if (typeof navigator === \"undefined\" || !navigator.requestMIDIAccess) {",
  "api/browser-studio-transport.ts: midiAccess = await navigator.requestMIDIAccess({ sysex: true }).catch((reason: unknown) => {",
  "api/browser-studio-transport.ts: matchIn.onmidimessage = (ev: MIDIMessageEvent) => {",
  "api/browser-studio-transport.ts: midiOutput = matchOut as MIDIOutput & { clear?: () => void };",
  "api/browser-transport.ts: type TimedMidiOutput = MIDIOutput & { clear?: () => void };",
  "api/browser-transport.ts: if (!window.isSecureContext || !navigator.requestMIDIAccess || !navigator.locks) {",
  "api/browser-transport.ts: const access = await navigator.requestMIDIAccess({ sysex: true }).catch((reason: unknown) => {",
  "api/browser-transport.ts: const onFrame = ({ data }: MIDIMessageEvent) => {",
  'api/browser-transport.ts: input.addEventListener("midimessage", onFrame);',
  'api/browser-transport.ts: access.addEventListener("statechange", onPortChange);',
  'api/browser-transport.ts: input.removeEventListener("midimessage", onFrame);',
  'api/browser-transport.ts: access.removeEventListener("statechange", onPortChange);',
  "api/browser-transport.ts: session.output.clear?.();",
  "api/browser-transport.ts: this.session?.output.clear?.();",
  "api/browser-transport.ts: private handleMessage(session: Session, output: MIDIOutput, data: WorkerMessage): void {",
];

function studioMidiLines(): string[] {
  const files: string[] = [];
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name !== "__tests__") walk(full);
        continue;
      }
      if (!/\.tsx?$/.test(entry.name) || /\.test\.tsx?$/.test(entry.name)) continue;
      files.push(full);
    }
  };
  walk(STUDIO_SRC);

  return files
    .map((file) => path.relative(STUDIO_SRC, file).split(path.sep).join("/"))
    .filter((file) => !file.startsWith("api/ep133/generated/"))
    .sort()
    .flatMap((file) =>
      readFileSync(path.join(STUDIO_SRC, file), "utf8")
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => STUDIO_MIDI_PATTERN.test(line))
        .map((line) => `${file}: ${line}`),
    );
}

describe("Studio Web MIDI source pin", () => {
  it("pins every Studio line that touches the Web MIDI factory", () => {
    expect(
      studioMidiLines(),
      "The Studio's Web MIDI calls changed; re-check createWebMidi in apps/desktop/src/webmidi/ against the changed call, extend the BrowserTransport test in this file if the call is new, then update EXPECTED_STUDIO_MIDI_LINES.",
    ).toEqual(EXPECTED_STUDIO_MIDI_LINES);
  });
});
