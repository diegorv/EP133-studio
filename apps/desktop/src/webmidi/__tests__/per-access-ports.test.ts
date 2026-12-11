import { afterEach, describe, expect, it, vi } from "vitest";
import v8 from "node:v8";
import vm from "node:vm";
import { createWebMidi, type PortList, type WebMidiDeps } from "../create-web-midi";
import {
  answerMidiClock,
  createFakeChannels,
  createFakeInvoke,
  createFakePortSource,
  createFakeRustClock,
  flushMicrotasks,
  type Responder,
} from "./fakes";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function harness(options: { respond?: Responder; initial?: PortList } = {}) {
  const fakeClock = createFakeRustClock();
  const fakeInvoke = createFakeInvoke(answerMidiClock(fakeClock, options.respond));
  const channels = createFakeChannels();
  const log = vi.fn();
  const portSource = createFakePortSource(options.initial);
  const deps: WebMidiDeps = {
    invoke: fakeInvoke.invoke,
    createChannel: channels.createChannel,
    clock: fakeClock.clock,
    log,
    ports: portSource.source,
  };
  return { deps, fakeInvoke, channels, clock: fakeClock, log, portSource };
}

const twoPorts: PortList = {
  inputs: [{ id: "in1", name: "EP-133" }],
  outputs: [{ id: "out1", name: "EP-133" }],
};

const empty: PortList = { inputs: [], outputs: [] };

interface RecordedMessage {
  target: string;
  data: number[];
  array: Uint8Array;
}

function listen(input: EventTarget, target: string, messages: RecordedMessage[]): void {
  input.addEventListener("midimessage", (event) => {
    const data = (event as Event & { data: Uint8Array }).data;
    messages.push({ target, data: [...data], array: data });
  });
}

function captureThrow(run: () => void): unknown {
  try {
    run();
  } catch (error) {
    return error;
  }
  return undefined;
}

function expectNamedException(run: () => void, name: string): void {
  const thrown = captureThrow(run);
  expect(thrown).toBeInstanceOf(DOMException);
  expect((thrown as DOMException).name).toBe(name);
}

function sentBytes(h: ReturnType<typeof harness>): unknown[] {
  return h.fakeInvoke
    .callsFor("midi_send")
    .map((call) => (call.args as { messages: unknown[] }).messages)
    .flat();
}

describe("two accesses over one native connection", () => {
  it("serves a sysex:false and a sysex:true access on the same ports at once", async () => {
    const h = harness({ initial: twoPorts });
    const { requestMIDIAccess } = createWebMidi(h.deps);
    const a = await requestMIDIAccess({ sysex: false });
    const b = await requestMIDIAccess({ sysex: true });

    const aOutput = a.outputs.get("out1")!;
    const bOutput = b.outputs.get("out1")!;
    const bInput = b.inputs.get("in1")!;
    const received: RecordedMessage[] = [];
    listen(bInput, "b input", received);

    await bOutput.open();
    await bInput.open();
    bOutput.send([0xf0, 0x00, 0xf7]);
    await flushMicrotasks();

    expect(sentBytes(h)).toEqual([{ id: "out1", bytes: [0xf0, 0x00, 0xf7], deadlineUs: null }]);

    h.channels.channels[0]!.onmessage([0xf0, 0x01, 0xf7]);
    expect(received.map((message) => message.data)).toEqual([[0xf0, 0x01, 0xf7]]);

    expect([...a.inputs.keys()]).toEqual(["in1"]);
    expect([...a.outputs.keys()]).toEqual(["out1"]);
    expect(b.sysexEnabled).toBe(true);
    expect(a.sysexEnabled).toBe(false);

    expectNamedException(() => aOutput.send([0xf0, 0x00, 0xf7]), "NotAllowedError");
    await flushMicrotasks();
    expect(h.fakeInvoke.callsFor("midi_send")).toHaveLength(1);
  });

  it("gives each access its own port objects and leaves the other access closed", async () => {
    const h = harness({ initial: twoPorts });
    const { requestMIDIAccess } = createWebMidi(h.deps);
    const a = await requestMIDIAccess({ sysex: false });
    const b = await requestMIDIAccess({ sysex: true });

    expect(a.inputs.get("in1")).not.toBe(b.inputs.get("in1"));
    expect(a.outputs.get("out1")).not.toBe(b.outputs.get("out1"));

    await b.inputs.get("in1")!.open();
    await b.outputs.get("out1")!.open();

    expect(b.inputs.get("in1")!.connection).toBe("open");
    expect(a.inputs.get("in1")!.connection).toBe("closed");
    expect(b.outputs.get("out1")!.connection).toBe("open");
    expect(a.outputs.get("out1")!.connection).toBe("closed");
  });

  it("opens one native output for every access and closes it with the last", async () => {
    const h = harness({ initial: twoPorts });
    const { requestMIDIAccess } = createWebMidi(h.deps);
    const a = await requestMIDIAccess();
    const b = await requestMIDIAccess();
    const aOutput = a.outputs.get("out1")!;
    const bOutput = b.outputs.get("out1")!;

    await aOutput.open();
    await bOutput.open();
    expect(h.fakeInvoke.callsFor("midi_open_output")).toHaveLength(1);
    expect(aOutput.connection).toBe("open");
    expect(bOutput.connection).toBe("open");

    await aOutput.close();
    expect(aOutput.connection).toBe("closed");
    expect(bOutput.connection).toBe("open");
    expect(h.fakeInvoke.callsFor("midi_close_output")).toHaveLength(0);

    await bOutput.close();
    expect(bOutput.connection).toBe("closed");
    expect(h.fakeInvoke.callsFor("midi_close_output")).toHaveLength(1);

    await aOutput.open();
    expect(h.fakeInvoke.callsFor("midi_open_output")).toHaveLength(2);
    expect(aOutput.connection).toBe("open");
  });

  it("opens one native input for every access and creates a channel after the last close", async () => {
    const h = harness({ initial: twoPorts });
    const { requestMIDIAccess } = createWebMidi(h.deps);
    const a = await requestMIDIAccess();
    const b = await requestMIDIAccess();
    const aInput = a.inputs.get("in1")!;
    const bInput = b.inputs.get("in1")!;

    await aInput.open();
    await bInput.open();
    expect(h.fakeInvoke.callsFor("midi_open_input")).toHaveLength(1);
    expect(h.channels.channels).toHaveLength(1);
    expect(h.channels.channels[0]).toBe(
      h.fakeInvoke.callsFor("midi_open_input")[0]?.args?.onMessage,
    );

    await aInput.close();
    expect(h.fakeInvoke.callsFor("midi_close_input")).toHaveLength(0);
    expect(bInput.connection).toBe("open");

    await bInput.close();
    expect(h.fakeInvoke.callsFor("midi_close_input")).toHaveLength(1);

    await aInput.open();
    expect(h.fakeInvoke.callsFor("midi_open_input")).toHaveLength(2);
    expect(h.channels.channels).toHaveLength(2);
    expect(h.fakeInvoke.callsFor("midi_open_input")[1]?.args?.onMessage).toBe(
      h.channels.channels[1],
    );
  });

  it("makes one native open when two accesses open before it settles", async () => {
    const h = harness({ initial: twoPorts });
    h.fakeInvoke.hold("midi_open_output");
    const { requestMIDIAccess } = createWebMidi(h.deps);
    const a = await requestMIDIAccess();
    const b = await requestMIDIAccess();
    const aOutput = a.outputs.get("out1")!;
    const bOutput = b.outputs.get("out1")!;

    const first = aOutput.open();
    const second = bOutput.open();
    expect(h.fakeInvoke.callsFor("midi_open_output")).toHaveLength(1);
    expect(aOutput.connection).toBe("closed");
    expect(bOutput.connection).toBe("closed");

    h.fakeInvoke.resolveNext();
    await expect(Promise.all([first, second])).resolves.toEqual([aOutput, bOutput]);
    expect(aOutput.connection).toBe("open");
    expect(bOutput.connection).toBe("open");
    expect(h.fakeInvoke.callsFor("midi_open_output")).toHaveLength(1);
  });

  it("rejects every waiting open when the native open fails and invokes again next time", async () => {
    const h = harness({ initial: twoPorts });
    h.fakeInvoke.hold("midi_open_output");
    const failure = new Error("open failed");
    const { requestMIDIAccess } = createWebMidi(h.deps);
    const a = await requestMIDIAccess();
    const b = await requestMIDIAccess();
    const aOutput = a.outputs.get("out1")!;
    const bOutput = b.outputs.get("out1")!;

    const first = aOutput.open();
    const second = bOutput.open();
    expect(h.fakeInvoke.callsFor("midi_open_output")).toHaveLength(1);
    h.fakeInvoke.rejectNext(failure);

    const firstRejection = await first.catch((error: unknown) => error);
    const secondRejection = await second.catch((error: unknown) => error);
    for (const rejection of [firstRejection, secondRejection]) {
      expect(rejection).toBeInstanceOf(DOMException);
      expect((rejection as DOMException).name).toBe("NotAllowedError");
      expect((rejection as DOMException).message).toBe("open failed");
    }
    expect(aOutput.connection).toBe("closed");
    expect(bOutput.connection).toBe("closed");
    expect(h.fakeInvoke.callsFor("midi_close_output")).toHaveLength(0);

    h.fakeInvoke.release();
    await expect(aOutput.open()).resolves.toBe(aOutput);
    expect(h.fakeInvoke.callsFor("midi_open_output")).toHaveLength(2);
    expect(aOutput.connection).toBe("open");
  });

  it("fans one input payload out to every open input as its own array", async () => {
    const h = harness({ initial: twoPorts });
    const { requestMIDIAccess } = createWebMidi(h.deps);
    const a = await requestMIDIAccess();
    const b = await requestMIDIAccess();
    const c = await requestMIDIAccess();
    const messages: RecordedMessage[] = [];

    listen(a.inputs.get("in1")!, "a", messages);
    listen(b.inputs.get("in1")!, "b", messages);
    listen(c.inputs.get("in1")!, "c", messages);

    await a.inputs.get("in1")!.open();
    await b.inputs.get("in1")!.open();

    h.channels.channels[0]!.onmessage([0x90, 60, 100]);

    expect(messages.map((message) => message.target)).toEqual(["a", "b"]);
    const [fromA, fromB] = messages;
    expect(fromA!.data).toEqual([0x90, 60, 100]);
    expect(fromB!.data).toEqual([0x90, 60, 100]);
    expect(fromA!.array).not.toBe(fromB!.array);
    expect(fromA!.array).toBeInstanceOf(Uint8Array);
    expect(fromB!.array).toBeInstanceOf(Uint8Array);

    messages.length = 0;
    await a.inputs.get("in1")!.close();
    expect(h.fakeInvoke.callsFor("midi_close_input")).toHaveLength(0);
    h.channels.channels[0]!.onmessage([0x90, 61, 101]);
    expect(messages.map((message) => message.target)).toEqual(["b"]);

    messages.length = 0;
    await b.inputs.get("in1")!.close();
    expect(h.fakeInvoke.callsFor("midi_close_input")).toHaveLength(1);
    h.channels.channels[0]!.onmessage([0x90, 62, 102]);
    expect(messages).toEqual([]);
  });

  it("throws NotAllowedError for SysEx on a sysex:false output and queues nothing", async () => {
    const h = harness({ initial: twoPorts });
    const { requestMIDIAccess } = createWebMidi(h.deps);
    const access = await requestMIDIAccess({ sysex: false });
    const output = access.outputs.get("out1")!;
    await output.open();

    expectNamedException(() => output.send([0xf0, 0x7e, 0xf7]), "NotAllowedError");
    expectNamedException(
      () => output.send([0x90, 60, 100, 0xf0, 0x00, 0xf7]),
      "NotAllowedError",
    );
    await flushMicrotasks();
    expect(h.fakeInvoke.callsFor("midi_send")).toHaveLength(0);

    output.send([0x90, 60, 100]);
    await flushMicrotasks();
    expect(sentBytes(h)).toEqual([{ id: "out1", bytes: [0x90, 60, 100], deadlineUs: null }]);

    h.portSource.apply(empty);
    expect(output.state).toBe("disconnected");
    expectNamedException(() => output.send([0xf0, 0x00, 0xf7]), "NotAllowedError");
    await flushMicrotasks();
    expect(h.fakeInvoke.callsFor("midi_send")).toHaveLength(1);
  });

  it("delivers SysEx input only to a sysex:true access", async () => {
    const h = harness({ initial: twoPorts });
    const { requestMIDIAccess } = createWebMidi(h.deps);
    const plain = await requestMIDIAccess({ sysex: false });
    const sysex = await requestMIDIAccess({ sysex: true });
    const messages: RecordedMessage[] = [];
    listen(plain.inputs.get("in1")!, "plain", messages);
    listen(sysex.inputs.get("in1")!, "sysex", messages);

    await plain.inputs.get("in1")!.open();
    await sysex.inputs.get("in1")!.open();
    h.channels.channels[0]!.onmessage([0xf0, 0x01, 0xf7]);
    expect(messages.map((message) => message.target)).toEqual(["sysex"]);

    messages.length = 0;
    h.channels.channels[0]!.onmessage([0x90, 60, 100]);
    expect(messages.map((message) => message.target)).toEqual(["plain", "sysex"]);
  });

  it("fires statechange on each access's own port object before the access", async () => {
    const h = harness({ initial: empty });
    const { requestMIDIAccess } = createWebMidi(h.deps);
    const a = await requestMIDIAccess();
    const b = await requestMIDIAccess();
    h.portSource.apply(twoPorts);

    const aInput = a.inputs.get("in1")!;
    const bInput = b.inputs.get("in1")!;
    const events: Array<{ target: string; port: unknown; state: unknown }> = [];
    const record = (target: string) => (event: Event) => {
      const port = (event as Event & { port?: { state: unknown } }).port;
      events.push({ target, port, state: port?.state });
    };
    aInput.addEventListener("statechange", record("a port"));
    bInput.addEventListener("statechange", record("b port"));
    a.addEventListener("statechange", record("a access"));
    b.addEventListener("statechange", record("b access"));

    events.length = 0;
    h.portSource.apply(empty);
    // The input and the output both changed, so each access hears about both.
    expect(events.map((event) => event.target)).toEqual([
      "a port",
      "a access",
      "b port",
      "b access",
      "a access",
      "b access",
    ]);
    expect(events[0]?.port).toBe(aInput);
    expect(events[1]?.port).toBe(aInput);
    expect(events[2]?.port).toBe(bInput);
    expect(events[3]?.port).toBe(bInput);
    expect(events.map((event) => event.state)).toEqual([
      "disconnected",
      "disconnected",
      "disconnected",
      "disconnected",
      "disconnected",
      "disconnected",
    ]);
    expect([...a.inputs.keys()]).toEqual([]);
    expect(bInput.state).toBe("disconnected");

    const late = await requestMIDIAccess();
    expect(late.inputs.size).toBe(0);
    expect(late.outputs.size).toBe(0);

    events.length = 0;
    h.portSource.apply(twoPorts);
    expect(a.inputs.get("in1")).toBe(aInput);
    expect(b.inputs.get("in1")).toBe(bInput);
    expect(late.inputs.get("in1")).toBeDefined();
    expect(late.inputs.get("in1")).not.toBe(aInput);
    expect(events.map((event) => event.target)).toEqual([
      "a port",
      "a access",
      "b port",
      "b access",
      "a access",
      "b access",
    ]);
    expect(events[0]?.port).toBe(aInput);
    expect(events[1]?.port).toBe(aInput);
    expect(events[2]?.port).toBe(bInput);
    expect(events[3]?.port).toBe(bInput);
    expect(events[0]?.state).toBe("connected");
    expect(events[2]?.state).toBe("connected");
    expect(aInput.state).toBe("connected");
    expect(bInput.state).toBe("connected");
  });

  it("delivers only through the channel of the newest native input open", async () => {
    const h = harness({ initial: twoPorts });
    const { requestMIDIAccess } = createWebMidi(h.deps);
    const access = await requestMIDIAccess();
    const input = access.inputs.get("in1")!;
    const messages: RecordedMessage[] = [];
    listen(input, "input", messages);

    await input.open();
    h.channels.channels[0]!.onmessage([0x90, 60, 100]);
    expect(messages.map((message) => message.data)).toEqual([[0x90, 60, 100]]);

    await input.close();
    await input.open();
    expect(h.channels.channels).toHaveLength(2);
    messages.length = 0;
    h.channels.channels[0]!.onmessage([0x90, 61, 101]);
    expect(messages).toEqual([]);
    h.channels.channels[1]!.onmessage([0x90, 62, 102]);
    expect(messages.map((message) => message.data)).toEqual([[0x90, 62, 102]]);
  });

  it("keeps the native connection closed when a close races its own pending open", async () => {
    const h = harness({ initial: twoPorts });
    h.fakeInvoke.hold("midi_open_output");
    const { requestMIDIAccess } = createWebMidi(h.deps);
    const access = await requestMIDIAccess();
    const output = access.outputs.get("out1")!;

    const opening = output.open();
    await output.close();
    expect(h.fakeInvoke.callsFor("midi_open_output")).toHaveLength(1);
    expect(h.fakeInvoke.callsFor("midi_close_output")).toHaveLength(0);

    h.fakeInvoke.resolveNext();
    await expect(opening).resolves.toBe(output);
    await flushMicrotasks();

    expect(output.connection).toBe("closed");
    expect(h.fakeInvoke.callsFor("midi_close_output")).toHaveLength(1);

    await expect(output.close()).resolves.toBe(output);
    expect(h.fakeInvoke.callsFor("midi_close_output")).toHaveLength(1);
  });

  it("does not retain an access that opened and closed an input", async () => {
    const h = harness({ initial: twoPorts });
    const { requestMIDIAccess } = createWebMidi(h.deps);

    async function createAndDrop(): Promise<WeakRef<object>> {
      const access = await requestMIDIAccess();
      const input = access.inputs.get("in1")!;
      await input.open();
      await input.close();
      return new WeakRef(access);
    }

    const ref = await createAndDrop();
    await new Promise<void>((resolve) => setImmediate(resolve));
    v8.setFlagsFromString("--expose-gc");
    vm.runInNewContext("gc")();

    expect(ref.deref()).toBeUndefined();
    expect(() => h.portSource.apply(twoPorts)).not.toThrow();
  });
});
