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

const outputOnly: PortList = { inputs: [], outputs: [{ id: "out1", name: "EP-133" }] };

const inputOnly: PortList = { inputs: [{ id: "in1", name: "EP-133" }], outputs: [] };

const empty: PortList = { inputs: [], outputs: [] };

function callsForId(h: ReturnType<typeof harness>, command: string, id: string) {
  return h.fakeInvoke.callsFor(command).filter((call) => call.args?.id === id);
}

function messagesOf(call: { args?: Record<string, unknown> }) {
  return (call.args as { messages: unknown[] }).messages;
}

function logLines(h: ReturnType<typeof harness>): string[] {
  return h.log.mock.calls.map(([message]) => message as string);
}

it("reopens an output that returns and fires one statechange after the open settles", async () => {
  const h = harness({ initial: outputOnly });
  const { requestMIDIAccess } = createWebMidi(h.deps);
  const access = await requestMIDIAccess();
  const output = access.outputs.get("out1")!;
  await output.open();
  expect(output.connection).toBe("open");

  h.portSource.apply(empty);
  expect(output.state).toBe("disconnected");
  expect(output.connection).toBe("pending");

  const events: Array<{ target: string; state: string; connection: string }> = [];
  const record = (target: string) => (event: Event) => {
    const port = (event as Event & { port: { state: string; connection: string } }).port;
    events.push({ target, state: port.state, connection: port.connection });
  };
  output.addEventListener("statechange", record("port"));
  access.addEventListener("statechange", record("access"));

  h.fakeInvoke.hold("midi_open_output");
  const opensBefore = callsForId(h, "midi_open_output", "out1").length;
  h.portSource.apply(outputOnly);

  expect(access.outputs.get("out1")).toBe(output);
  expect(output.state).toBe("connected");
  expect(events).toEqual([]);
  expect(callsForId(h, "midi_open_output", "out1")).toHaveLength(opensBefore + 1);

  h.fakeInvoke.resolveNext();
  await flushMicrotasks(12);

  expect(events).toEqual([
    { target: "port", state: "connected", connection: "open" },
    { target: "access", state: "connected", connection: "open" },
  ]);
  expect(callsForId(h, "midi_open_output", "out1")).toHaveLength(opensBefore + 1);
  expect(h.fakeInvoke.callsFor("midi_close_output")).toHaveLength(0);
  expect(logLines(h)).toContain("port output reopened id=out1");

  output.send([0x90, 60, 100]);
  await flushMicrotasks(12);
  expect(h.fakeInvoke.callsFor("midi_send").flatMap(messagesOf)).toEqual([
    { id: "out1", bytes: [0x90, 60, 100], deadlineUs: null },
  ]);
});

it("reopens an input on a new channel and keeps the pre-unplug listeners", async () => {
  const h = harness({ initial: inputOnly });
  const { requestMIDIAccess } = createWebMidi(h.deps);
  const access = await requestMIDIAccess({ sysex: true });
  const input = access.inputs.get("in1")!;
  const listener = vi.fn();
  const handler = vi.fn();
  input.addEventListener("midimessage", listener);
  input.onmidimessage = handler;
  await flushMicrotasks();
  expect(input.connection).toBe("open");
  expect(h.channels.channels).toHaveLength(1);

  h.portSource.apply(empty);
  expect(input.state).toBe("disconnected");
  expect(input.connection).toBe("pending");

  h.fakeInvoke.hold("midi_open_input");
  h.portSource.apply(inputOnly);
  expect(h.channels.channels).toHaveLength(2);
  expect(input.connection).toBe("pending");

  h.fakeInvoke.resolveNext();
  await flushMicrotasks(12);

  expect(input.connection).toBe("open");
  expect(h.fakeInvoke.callsFor("midi_open_input")).toHaveLength(2);
  expect(h.fakeInvoke.callsFor("midi_open_input")[1]?.args?.onMessage).toBe(
    h.channels.channels[1],
  );
  expect(h.fakeInvoke.callsFor("midi_close_input")).toHaveLength(0);

  h.channels.channels[0]!.onmessage([0x90, 60, 99]);
  expect(listener).not.toHaveBeenCalled();
  h.channels.channels[1]!.onmessage([0x90, 61, 101]);
  expect(listener).toHaveBeenCalledOnce();
  expect(handler).toHaveBeenCalledOnce();
  expect([...(listener.mock.calls[0]![0] as { data: Uint8Array }).data]).toEqual([0x90, 61, 101]);
});

it("reopens once for two pending accesses and fires each object's event after the open", async () => {
  const h = harness({ initial: outputOnly });
  const { requestMIDIAccess } = createWebMidi(h.deps);
  const a = await requestMIDIAccess();
  const b = await requestMIDIAccess();
  const c = await requestMIDIAccess();
  const aOutput = a.outputs.get("out1")!;
  const bOutput = b.outputs.get("out1")!;
  const cOutput = c.outputs.get("out1")!;
  await aOutput.open();
  await bOutput.open();
  expect(callsForId(h, "midi_open_output", "out1")).toHaveLength(1);

  h.portSource.apply(empty);
  expect(aOutput.connection).toBe("pending");
  expect(bOutput.connection).toBe("pending");
  expect(cOutput.connection).toBe("closed");

  const events: Array<{ target: string; port: unknown; state: string; connection: string }> = [];
  const record = (target: string) => (event: Event) => {
    const port = (event as Event & { port: { state: string; connection: string } }).port;
    events.push({ target, port, state: port.state, connection: port.connection });
  };
  aOutput.addEventListener("statechange", record("a port"));
  a.addEventListener("statechange", record("a access"));
  bOutput.addEventListener("statechange", record("b port"));
  b.addEventListener("statechange", record("b access"));
  cOutput.addEventListener("statechange", record("c port"));
  c.addEventListener("statechange", record("c access"));

  h.fakeInvoke.hold("midi_open_output");
  h.portSource.apply(outputOnly);

  expect(callsForId(h, "midi_open_output", "out1")).toHaveLength(2);
  expect(events).toEqual([
    { target: "c port", port: cOutput, state: "connected", connection: "closed" },
    { target: "c access", port: cOutput, state: "connected", connection: "closed" },
  ]);

  h.fakeInvoke.resolveNext();
  await flushMicrotasks(12);

  expect(events).toEqual([
    { target: "c port", port: cOutput, state: "connected", connection: "closed" },
    { target: "c access", port: cOutput, state: "connected", connection: "closed" },
    { target: "a port", port: aOutput, state: "connected", connection: "open" },
    { target: "a access", port: aOutput, state: "connected", connection: "open" },
    { target: "b port", port: bOutput, state: "connected", connection: "open" },
    { target: "b access", port: bOutput, state: "connected", connection: "open" },
  ]);
  expect(callsForId(h, "midi_open_output", "out1")).toHaveLength(2);
  expect(h.fakeInvoke.callsFor("midi_close_output")).toHaveLength(0);

  await aOutput.close();
  expect(aOutput.connection).toBe("closed");
  expect(bOutput.connection).toBe("open");
  expect(h.fakeInvoke.callsFor("midi_close_output")).toHaveLength(0);

  await bOutput.close();
  expect(h.fakeInvoke.callsFor("midi_close_output")).toHaveLength(1);
});

it("closes every pending object and logs when the reopen rejects", async () => {
  const h = harness({ initial: outputOnly });
  const { requestMIDIAccess } = createWebMidi(h.deps);
  const access = await requestMIDIAccess();
  const output = access.outputs.get("out1")!;
  await output.open();

  h.portSource.apply(empty);
  expect(output.connection).toBe("pending");

  const events: Array<{ target: string; state: string; connection: string }> = [];
  const record = (target: string) => (event: Event) => {
    const port = (event as Event & { port: { state: string; connection: string } }).port;
    events.push({ target, state: port.state, connection: port.connection });
  };
  output.addEventListener("statechange", record("port"));
  access.addEventListener("statechange", record("access"));

  h.fakeInvoke.hold("midi_open_output");
  h.portSource.apply(outputOnly);
  h.fakeInvoke.rejectNext("MIDI output not found");
  await flushMicrotasks(12);

  expect(output.connection).toBe("closed");
  expect(events).toEqual([
    { target: "port", state: "connected", connection: "closed" },
    { target: "access", state: "connected", connection: "closed" },
  ]);
  expect(h.fakeInvoke.callsFor("midi_close_output")).toHaveLength(1);
  expect(logLines(h)).toContain(
    "port output reopen failed id=out1: MIDI output not found",
  );

  h.fakeInvoke.release();
  const opens = callsForId(h, "midi_open_output", "out1").length;
  output.send([0x01]);
  await flushMicrotasks(12);
  expect(callsForId(h, "midi_open_output", "out1")).toHaveLength(opens + 1);
  expect(h.fakeInvoke.callsFor("midi_send").flatMap(messagesOf)).toEqual([
    { id: "out1", bytes: [0x01], deadlineUs: null },
  ]);
});

it("opens a port that was opened while disconnected when it returns", async () => {
  const h = harness({ initial: outputOnly });
  const { requestMIDIAccess } = createWebMidi(h.deps);
  const access = await requestMIDIAccess();
  const output = access.outputs.get("out1")!;

  h.portSource.apply(empty);
  expect(output.state).toBe("disconnected");
  expect(output.connection).toBe("closed");
  await expect(output.open()).resolves.toBe(output);
  expect(output.connection).toBe("pending");
  expect(h.fakeInvoke.callsFor("midi_open_output")).toHaveLength(0);

  h.fakeInvoke.hold("midi_open_output");
  h.portSource.apply(outputOnly);
  expect(callsForId(h, "midi_open_output", "out1")).toHaveLength(1);
  expect(output.connection).toBe("pending");

  h.fakeInvoke.resolveNext();
  await flushMicrotasks(12);

  expect(output.state).toBe("connected");
  expect(output.connection).toBe("open");
  expect(callsForId(h, "midi_open_output", "out1")).toHaveLength(1);
  expect(h.fakeInvoke.callsFor("midi_close_output")).toHaveLength(0);
});

it("keeps open() waiting for the reopen and sends queued messages after it in order", async () => {
  const h = harness({
    initial: {
      inputs: [],
      outputs: [
        { id: "A", name: "A" },
        { id: "B", name: "B" },
      ],
    },
  });
  const { requestMIDIAccess } = createWebMidi(h.deps);
  const access = await requestMIDIAccess();
  const a = access.outputs.get("A")!;
  const b = access.outputs.get("B")!;
  await a.open();
  await b.open();
  h.portSource.apply({ inputs: [], outputs: [{ id: "B", name: "B" }] });
  expect(a.connection).toBe("pending");
  expect(b.connection).toBe("open");

  h.fakeInvoke.hold("midi_open_output");
  h.portSource.apply({
    inputs: [],
    outputs: [
      { id: "A", name: "A" },
      { id: "B", name: "B" },
    ],
  });
  expect(callsForId(h, "midi_open_output", "A")).toHaveLength(2);

  let resolved = false;
  const opening = a.open().then((port) => {
    resolved = true;
    return port;
  });
  await flushMicrotasks();
  expect(resolved).toBe(false);

  a.send([0xa1]);
  b.send([0xb1]);
  a.send([0xa2]);
  await flushMicrotasks(12);
  expect(h.fakeInvoke.callsFor("midi_send")).toHaveLength(0);

  h.fakeInvoke.resolveNext();
  await expect(opening).resolves.toBe(a);
  await flushMicrotasks(20);

  expect(resolved).toBe(true);
  expect(a.connection).toBe("open");
  expect(h.fakeInvoke.callsFor("midi_send").flatMap(messagesOf)).toEqual([
    { id: "A", bytes: [0xa1], deadlineUs: null },
    { id: "B", bytes: [0xb1], deadlineUs: null },
    { id: "A", bytes: [0xa2], deadlineUs: null },
  ]);
});

it("stays closed and closes the native connection once when a pending object closes during the reopen", async () => {
  const h = harness({ initial: outputOnly });
  const { requestMIDIAccess } = createWebMidi(h.deps);
  const access = await requestMIDIAccess();
  const output = access.outputs.get("out1")!;
  await output.open();
  h.portSource.apply(empty);
  expect(output.connection).toBe("pending");

  const events: Array<{ target: string; state: string; connection: string }> = [];
  const record = (target: string) => (event: Event) => {
    const port = (event as Event & { port: { state: string; connection: string } }).port;
    events.push({ target, state: port.state, connection: port.connection });
  };
  output.addEventListener("statechange", record("port"));
  access.addEventListener("statechange", record("access"));

  h.fakeInvoke.hold("midi_open_output");
  h.portSource.apply(outputOnly);
  await output.close();
  expect(output.connection).toBe("closed");
  expect(h.fakeInvoke.callsFor("midi_close_output")).toHaveLength(0);

  h.fakeInvoke.resolveNext();
  await flushMicrotasks(12);

  expect(output.connection).toBe("closed");
  expect(h.fakeInvoke.callsFor("midi_close_output")).toHaveLength(1);
  expect(events).toEqual([
    { target: "port", state: "connected", connection: "closed" },
    { target: "access", state: "connected", connection: "closed" },
  ]);
});

it("leaves a pending object pending and drops its event when the port goes again", async () => {
  const h = harness({ initial: outputOnly });
  const { requestMIDIAccess } = createWebMidi(h.deps);
  const access = await requestMIDIAccess();
  const output = access.outputs.get("out1")!;
  await output.open();
  h.portSource.apply(empty);
  expect(output.connection).toBe("pending");

  h.fakeInvoke.hold("midi_open_output");
  h.portSource.apply(outputOnly);
  expect(callsForId(h, "midi_open_output", "out1")).toHaveLength(2);

  const events: string[] = [];
  output.addEventListener("statechange", () => events.push("port"));
  access.addEventListener("statechange", () => events.push("access"));

  h.portSource.apply(empty);
  expect(output.state).toBe("disconnected");
  expect(output.connection).toBe("pending");
  expect(events).toEqual(["port", "access"]);
  const eventsAfterGone = events.length;

  const opening = output.open();
  h.fakeInvoke.resolveNext();
  await expect(opening).resolves.toBe(output);
  await flushMicrotasks(12);

  expect(output.state).toBe("disconnected");
  expect(output.connection).toBe("pending");
  expect(events).toHaveLength(eventsAfterGone);
  expect(h.fakeInvoke.callsFor("midi_close_output")).toHaveLength(0);

  h.portSource.apply(outputOnly);
  expect(callsForId(h, "midi_open_output", "out1")).toHaveLength(3);
});

it("does not reopen ports the Studio closed on the unplug, and a new access opens them", async () => {
  const h = harness({ initial: twoPorts });
  const { requestMIDIAccess } = createWebMidi(h.deps);
  const access = await requestMIDIAccess({ sysex: true });
  const input = access.inputs.get("in1")!;
  const output = access.outputs.get("out1")!;
  await input.open();
  await output.open();
  expect(h.fakeInvoke.callsFor("midi_open_input")).toHaveLength(1);
  expect(h.fakeInvoke.callsFor("midi_open_output")).toHaveLength(1);

  access.addEventListener("statechange", () => {
    if (input.state !== "connected" || output.state !== "connected") {
      void input.close();
      void output.close();
    }
  });
  h.portSource.apply(empty);
  await flushMicrotasks(12);

  expect(input.connection).toBe("closed");
  expect(output.connection).toBe("closed");
  expect(h.fakeInvoke.callsFor("midi_close_input")).toHaveLength(1);
  expect(h.fakeInvoke.callsFor("midi_close_output")).toHaveLength(1);

  h.portSource.apply(twoPorts);
  await flushMicrotasks(12);
  expect(h.fakeInvoke.callsFor("midi_open_input")).toHaveLength(1);
  expect(h.fakeInvoke.callsFor("midi_open_output")).toHaveLength(1);

  const next = await requestMIDIAccess({ sysex: true });
  expect([...next.outputs.keys()]).toEqual(["out1"]);
  expect([...next.inputs.keys()]).toEqual(["in1"]);
  expect(next.outputs.get("out1")!.state).toBe("connected");
  expect(next.outputs.get("out1")!.connection).toBe("closed");
  expect(next.inputs.get("in1")!.state).toBe("connected");
  expect(next.inputs.get("in1")!.connection).toBe("closed");

  await next.inputs.get("in1")!.open();
  await next.outputs.get("out1")!.open();
  expect(h.fakeInvoke.callsFor("midi_open_input")).toHaveLength(2);
  expect(h.fakeInvoke.callsFor("midi_open_output")).toHaveLength(2);
});

it("joins one reopen when the id leaves and returns again before it settles", async () => {
  const h = harness({ initial: outputOnly });
  const { requestMIDIAccess } = createWebMidi(h.deps);
  const access = await requestMIDIAccess();
  const output = access.outputs.get("out1")!;
  await output.open();
  h.portSource.apply(empty);
  expect(output.connection).toBe("pending");

  const events: string[] = [];
  output.addEventListener("statechange", () => events.push("port"));
  access.addEventListener("statechange", () => events.push("access"));

  h.fakeInvoke.hold("midi_open_output");
  h.portSource.apply(outputOnly);
  expect(callsForId(h, "midi_open_output", "out1")).toHaveLength(2);

  h.portSource.apply(empty);
  expect(events).toEqual(["port", "access"]);
  expect(output.connection).toBe("pending");

  h.portSource.apply(outputOnly);
  expect(callsForId(h, "midi_open_output", "out1")).toHaveLength(2);

  const waiting = output.open();
  h.fakeInvoke.resolveNext();
  await expect(waiting).resolves.toBe(output);
  await flushMicrotasks(12);

  expect(output.state).toBe("connected");
  expect(output.connection).toBe("open");
  expect(events).toEqual(["port", "access", "port", "access"]);
  expect(callsForId(h, "midi_open_output", "out1")).toHaveLength(2);
});

it("reopens a held connection whose access was dropped before the port returned", async () => {
  const h = harness({ initial: outputOnly });
  const { requestMIDIAccess } = createWebMidi(h.deps);

  async function openAndDrop(): Promise<WeakRef<object>> {
    const access = await requestMIDIAccess();
    await access.outputs.get("out1")!.open();
    h.portSource.apply(empty);
    return new WeakRef(access);
  }

  const ref = await openAndDrop();
  await new Promise<void>((resolve) => setImmediate(resolve));
  v8.setFlagsFromString("--expose-gc");
  vm.runInNewContext("gc")();
  expect(ref.deref()).toBeUndefined();

  expect(callsForId(h, "midi_open_output", "out1")).toHaveLength(1);
  h.portSource.apply(outputOnly);
  // The dropped access's reference is still counted, so the return still reopens the id.
  expect(callsForId(h, "midi_open_output", "out1")).toHaveLength(2);
  await flushMicrotasks(12);

  // A later access reuses the connection reopened after the unplug, never the old one.
  const next = await requestMIDIAccess();
  const output = next.outputs.get("out1")!;
  await output.open();
  expect(callsForId(h, "midi_open_output", "out1")).toHaveLength(2);
  expect(output.connection).toBe("open");
});


describe("a reopen that settles after the port went away again", () => {
  it("G1: closes the orphaned reopen of an output whose holder closed in a statechange handler", async () => {
    const h = harness({ initial: outputOnly });
    const { requestMIDIAccess } = createWebMidi(h.deps);
    const access = await requestMIDIAccess();
    const output = access.outputs.get("out1")!;
    await output.open();
    h.portSource.apply(empty);

    h.fakeInvoke.hold("midi_open_output");
    h.portSource.apply(outputOnly);
    expect(callsForId(h, "midi_open_output", "out1")).toHaveLength(2);

    access.addEventListener("statechange", () => {
      if (output.state === "disconnected") void output.close();
    });
    h.portSource.apply(empty);
    expect(output.connection).toBe("closed");

    h.fakeInvoke.resolveNext();
    h.fakeInvoke.release();
    await flushMicrotasks(12);
    h.portSource.apply(outputOnly);
    await flushMicrotasks(12);
    expect(callsForId(h, "midi_close_output", "out1")).toHaveLength(1);

    const next = await requestMIDIAccess();
    const reopened = next.outputs.get("out1")!;
    await reopened.open();
    expect(callsForId(h, "midi_open_output", "out1")).toHaveLength(3);
    expect(reopened.connection).toBe("open");
  });

  it("G1 input: closes the orphaned reopen and its channel stops delivering", async () => {
    const h = harness({ initial: inputOnly });
    const { requestMIDIAccess } = createWebMidi(h.deps);
    const access = await requestMIDIAccess();
    const input = access.inputs.get("in1")!;
    await input.open();
    h.portSource.apply(empty);

    h.fakeInvoke.hold("midi_open_input");
    h.portSource.apply(inputOnly);
    expect(callsForId(h, "midi_open_input", "in1")).toHaveLength(2);
    expect(h.channels.channels).toHaveLength(2);

    access.addEventListener("statechange", () => {
      if (input.state === "disconnected") void input.close();
    });
    h.portSource.apply(empty);
    expect(input.connection).toBe("closed");

    h.fakeInvoke.resolveNext();
    h.fakeInvoke.release();
    await flushMicrotasks(12);
    h.portSource.apply(inputOnly);
    await flushMicrotasks(12);
    expect(callsForId(h, "midi_close_input", "in1")).toHaveLength(1);

    const next = await requestMIDIAccess();
    const reopened = next.inputs.get("in1")!;
    const received = vi.fn();
    reopened.addEventListener("midimessage", received);
    await reopened.open();
    expect(callsForId(h, "midi_open_input", "in1")).toHaveLength(3);
    expect(h.channels.channels).toHaveLength(3);

    h.channels.channels[1]!.onmessage([0x90, 60, 1]);
    expect(received).not.toHaveBeenCalled();
    h.channels.channels[2]!.onmessage([0x90, 61, 2]);
    expect(received).toHaveBeenCalledOnce();
  });

  it("G2: closes the orphaned reopen of an object opened while disconnected", async () => {
    const h = harness({ initial: outputOnly });
    const { requestMIDIAccess } = createWebMidi(h.deps);
    const access = await requestMIDIAccess();
    const output = access.outputs.get("out1")!;
    h.portSource.apply(empty);
    await output.open();
    expect(output.connection).toBe("pending");
    expect(h.fakeInvoke.callsFor("midi_open_output")).toHaveLength(0);

    h.fakeInvoke.hold("midi_open_output");
    h.portSource.apply(outputOnly);
    expect(callsForId(h, "midi_open_output", "out1")).toHaveLength(1);
    h.portSource.apply(empty);

    h.fakeInvoke.resolveNext();
    h.fakeInvoke.release();
    await flushMicrotasks(12);
    await output.close();
    h.portSource.apply(outputOnly);
    await flushMicrotasks(12);
    expect(callsForId(h, "midi_close_output", "out1")).toHaveLength(1);

    await output.open();
    expect(callsForId(h, "midi_open_output", "out1")).toHaveLength(2);
    expect(output.connection).toBe("open");
  });

  it("G3: closes the held reopen when the object closed and the port returned without a reopen", async () => {
    const h = harness({ initial: outputOnly });
    const { requestMIDIAccess } = createWebMidi(h.deps);
    const access = await requestMIDIAccess();
    const output = access.outputs.get("out1")!;
    await output.open();
    h.portSource.apply(empty);

    h.fakeInvoke.hold("midi_open_output");
    h.portSource.apply(outputOnly);
    expect(callsForId(h, "midi_open_output", "out1")).toHaveLength(2);
    h.portSource.apply(empty);
    await output.close();
    h.portSource.apply(outputOnly);
    expect(callsForId(h, "midi_open_output", "out1")).toHaveLength(2);

    h.fakeInvoke.resolveNext();
    h.fakeInvoke.release();
    await flushMicrotasks(12);
    expect(callsForId(h, "midi_close_output", "out1")).toHaveLength(1);

    await output.open();
    expect(callsForId(h, "midi_open_output", "out1")).toHaveLength(3);
    expect(output.connection).toBe("open");
  });
});

it("treats a failed fresh open for a newer return like a failed reopen", async () => {
  const h = harness({ initial: outputOnly });
  const { requestMIDIAccess } = createWebMidi(h.deps);
  const access = await requestMIDIAccess();
  const output = access.outputs.get("out1")!;
  h.portSource.apply(empty);
  await output.open();
  expect(output.connection).toBe("pending");

  // Two replugs during one held reopen: the second return joins the first one's open,
  // which the departure between them dropped, so the object opens afresh on settle.
  h.fakeInvoke.hold("midi_open_output");
  h.portSource.apply(outputOnly);
  h.portSource.apply(empty);
  h.portSource.apply(outputOnly);
  expect(callsForId(h, "midi_open_output", "out1")).toHaveLength(1);

  const events: Array<{ target: string; state: string; connection: string }> = [];
  const record = (target: string) => (event: Event) => {
    const port = (event as Event & { port: { state: string; connection: string } }).port;
    events.push({ target, state: port.state, connection: port.connection });
  };
  output.addEventListener("statechange", record("port"));
  access.addEventListener("statechange", record("access"));

  const settled = output.open().then(
    (value) => ({ value }),
    (error: unknown) => ({ error }),
  );

  const unhandled: unknown[] = [];
  const onUnhandled = (reason: unknown) => unhandled.push(reason);
  process.on("unhandledRejection", onUnhandled);
  try {
    h.fakeInvoke.resolveNext();
    h.fakeInvoke.release();
    h.fakeInvoke.answer((command) =>
      command === "midi_open_output" ? Promise.reject("device busy") : undefined,
    );
    await flushMicrotasks(20);
    await new Promise((resolve) => setTimeout(resolve, 0));
  } finally {
    process.off("unhandledRejection", onUnhandled);
  }

  expect(unhandled).toEqual([]);
  const outcome = await Promise.race([
    settled,
    new Promise<"never">((resolve) => setTimeout(() => resolve("never"), 50)),
  ]);
  expect(outcome).toMatchObject({
    error: { name: "NotAllowedError", message: "device busy" },
  });
  expect(output.connection).toBe("closed");
  expect(events).toEqual([
    { target: "port", state: "connected", connection: "closed" },
    { target: "access", state: "connected", connection: "closed" },
  ]);
});
