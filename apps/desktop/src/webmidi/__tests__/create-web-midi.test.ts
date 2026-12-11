import { afterEach, describe, expect, it, vi } from "vitest";
import v8 from "node:v8";
import vm from "node:vm";
import {
  createWebMidi,
  type PortList,
  type WebMidiDeps,
} from "../create-web-midi";
import { createPollPortSource } from "../poll-port-source";
import {
  answerMidiClock,
  createFakeChannels,
  createFakeInvoke,
  createFakePortSource,
  createFakeRustClock,
  createFakeTimers,
  flushMicrotasks,
  type FakeRustClock,
  type Responder,
} from "./fakes";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function harness(options: { respond?: Responder; initial?: PortList; rust?: FakeRustClock } = {}) {
  const rust = options.rust ?? createFakeRustClock();
  const fakeInvoke = createFakeInvoke(answerMidiClock(rust, options.respond));
  const channels = createFakeChannels();
  const log = vi.fn();
  const portSource = createFakePortSource(options.initial);
  const deps: WebMidiDeps = {
    invoke: fakeInvoke.invoke,
    createChannel: channels.createChannel,
    clock: rust.clock,
    log,
    ports: portSource.source,
  };
  return { deps, fakeInvoke, channels, clock: rust.clock, rust, log, portSource };
}

const twoPorts: PortList = {
  inputs: [{ id: "in1", name: "In" }],
  outputs: [{ id: "out1", name: "Out" }],
};

describe("createWebMidi", () => {
  it("returns an access with maps keyed by id, only connected ports and sysexEnabled", async () => {
    const h = harness({ initial: twoPorts });
    const { requestMIDIAccess } = createWebMidi(h.deps);

    const access = await requestMIDIAccess({ sysex: true });
    expect(access.sysexEnabled).toBe(true);
    expect([...access.inputs.keys()]).toEqual(["in1"]);
    expect([...access.outputs.keys()]).toEqual(["out1"]);
    expect(access.inputs.get("in1")?.name).toBe("In");
    expect(access.outputs.get("out1")?.name).toBe("Out");

    const other = await requestMIDIAccess();
    expect(other.sysexEnabled).toBe(false);
  });

  it("rejects with InvalidStateError when the port source sync fails", async () => {
    const failure = new Error("sync failed");
    const h = harness();
    h.deps.ports = {
      sync: async () => {
        throw failure;
      },
    };
    const { requestMIDIAccess } = createWebMidi(h.deps);

    const rejection = await requestMIDIAccess().catch((error: unknown) => error);
    expect(rejection).toBeInstanceOf(DOMException);
    expect((rejection as DOMException).name).toBe("InvalidStateError");
    expect((rejection as DOMException).message).toBe("sync failed");
  });

  it("starts one poll interval from the first requestMIDIAccess", async () => {
    const fakeTimers = createFakeTimers();
    const h = harness({
      respond: (command) => (command === "midi_ports" ? { inputs: [], outputs: [] } : undefined),
    });
    const fakeInvoke = h.fakeInvoke;
    h.deps.ports = createPollPortSource({
      invoke: fakeInvoke.invoke,
      timers: fakeTimers.timers,
    });
    const { requestMIDIAccess } = createWebMidi(h.deps);

    await requestMIDIAccess();
    expect(fakeInvoke.callsFor("midi_ports")).toHaveLength(1);
    expect(fakeTimers.count).toBe(1);
    expect(fakeTimers.intervals[0]?.ms).toBe(1000);

    await requestMIDIAccess();
    expect(fakeInvoke.callsFor("midi_ports")).toHaveLength(2);
    expect(fakeTimers.count).toBe(1);

    await fakeTimers.tick();
    expect(fakeInvoke.callsFor("midi_ports")).toHaveLength(3);
  });

  it("uses the Tauri command names and argument shapes", async () => {
    const OFFSET_US = 1_000_000;
    const h = harness({
      initial: twoPorts,
      rust: createFakeRustClock({ trueUs: 5_500, offsetUs: OFFSET_US }),
    });
    const { requestMIDIAccess } = createWebMidi(h.deps);
    const access = await requestMIDIAccess();
    const input = access.inputs.get("in1")!;
    const output = access.outputs.get("out1")!;

    await output.open();
    expect(h.fakeInvoke.callsFor("midi_open_output")[0]?.args).toEqual({ id: "out1" });
    await output.close();
    expect(h.fakeInvoke.callsFor("midi_close_output")[0]?.args).toEqual({ id: "out1" });

    input.onmidimessage = () => {};
    await flushMicrotasks();
    const openInput = h.fakeInvoke.callsFor("midi_open_input")[0];
    expect(openInput?.args).toMatchObject({ id: "in1" });
    expect(openInput?.args?.onMessage).toBe(h.channels.channels[0]);

    output.send([1, 2, 3]);
    await flushMicrotasks();
    output.send([4], 20);
    await flushMicrotasks();
    output.send([5], 0);
    await flushMicrotasks();
    output.clear();
    await flushMicrotasks();

    const sends = h.fakeInvoke.callsFor("midi_send");
    expect(sends[0]?.args).toEqual({
      messages: [{ id: "out1", bytes: [1, 2, 3], deadlineUs: null }],
      sentUs: 5000 + OFFSET_US,
    });
    expect(sends[1]?.args).toEqual({
      messages: [{ id: "out1", bytes: [4], deadlineUs: 20_000 + OFFSET_US }],
      sentUs: 5000 + OFFSET_US,
    });
    expect(sends[2]?.args).toEqual({
      messages: [{ id: "out1", bytes: [5], deadlineUs: null }],
      sentUs: 5000 + OFFSET_US,
    });
    expect(sends[3]?.args).toEqual({
      messages: [{ id: "out1", clear: true }],
      sentUs: 5000 + OFFSET_US,
    });

    expect(h.fakeInvoke.callsFor("midi_clock").every((call) => call.args === undefined)).toBe(true);

    await input.close();
    expect(h.fakeInvoke.callsFor("midi_close_input")[0]?.args).toEqual({ id: "in1" });

    expect(h.fakeInvoke.calls.some((call) => call.command === "midi_stats")).toBe(false);
  });

  it("send() on a port marked disconnected throws InvalidStateError and queues nothing", async () => {
    const h = harness({ initial: { inputs: [], outputs: [{ id: "out1", name: "Out" }] } });
    const { requestMIDIAccess } = createWebMidi(h.deps);
    const access = await requestMIDIAccess();
    const output = access.outputs.get("out1")!;

    h.portSource.apply({ inputs: [], outputs: [] });
    expect(output.state).toBe("disconnected");

    let thrown: unknown;
    try {
      output.send([1]);
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(DOMException);
    expect((thrown as DOMException).name).toBe("InvalidStateError");
    await flushMicrotasks();
    expect(h.fakeInvoke.callsFor("midi_send")).toHaveLength(0);
  });

  it("fires statechange on the port then the access, with the maps already updated", async () => {
    const h = harness();
    const { requestMIDIAccess } = createWebMidi(h.deps);
    const access = await requestMIDIAccess();

    h.portSource.apply({ inputs: [{ id: "a", name: "A" }], outputs: [{ id: "b", name: "B" }] });
    const a = access.inputs.get("a")!;
    const b = access.outputs.get("b")!;
    const events: Array<{ target: string; port: unknown; inputs: string[]; outputs: string[] }> = [];
    const record = (target: string) => (event: Event) => {
      events.push({
        target,
        port: (event as Event & { port?: unknown }).port,
        inputs: [...access.inputs.keys()],
        outputs: [...access.outputs.keys()],
      });
    };
    a.addEventListener("statechange", record("port a"));
    b.addEventListener("statechange", record("port b"));
    access.addEventListener("statechange", record("access"));

    events.length = 0;
    h.portSource.apply({ inputs: [{ id: "a", name: "A" }], outputs: [] });
    expect(events.map((event) => event.target)).toEqual(["port b", "access"]);
    expect(events[0]?.port).toBe(b);
    expect(events[0]?.outputs).toEqual([]);
    expect(events[1]?.outputs).toEqual([]);
    expect(b.state).toBe("disconnected");

    events.length = 0;
    h.portSource.apply({ inputs: [{ id: "a", name: "A" }], outputs: [{ id: "b", name: "B" }] });
    expect(events.map((event) => event.target)).toEqual(["port b", "access"]);
    expect(events[0]?.port).toBe(b);
    expect(events[0]?.outputs).toEqual(["b"]);
    expect(b.state).toBe("connected");

    events.length = 0;
    h.portSource.apply({
      inputs: [
        { id: "a", name: "A" },
        { id: "c", name: "C" },
      ],
      outputs: [{ id: "b", name: "B" }],
    });
    expect(events.map((event) => event.target)).toEqual(["access"]);
    expect(events[0]?.port).toBe(access.inputs.get("c"));
    expect(events[0]?.inputs).toEqual(["a", "c"]);
  });

  it("renames a port without firing statechange", async () => {
    const h = harness({ initial: { inputs: [{ id: "a", name: "A" }], outputs: [] } });
    const { requestMIDIAccess } = createWebMidi(h.deps);
    const access = await requestMIDIAccess();
    const a = access.inputs.get("a")!;
    const events: string[] = [];
    a.addEventListener("statechange", () => events.push("port"));
    access.addEventListener("statechange", () => events.push("access"));
    h.log.mockClear();

    h.portSource.apply({ inputs: [{ id: "a", name: "A2" }], outputs: [] });

    expect(a.name).toBe("A2");
    expect(events).toEqual([]);
    expect(h.log).toHaveBeenCalledWith('port input renamed id=a name="A" -> "A2"');
  });

  it("logs transitions in the fixed format and logs nothing for an unchanged list", async () => {
    const h = harness();
    const { requestMIDIAccess } = createWebMidi(h.deps);
    await requestMIDIAccess();
    h.log.mockClear();

    const initial: PortList = {
      inputs: [{ id: "a", name: "A" }],
      outputs: [{ id: "b", name: "B" }],
    };
    h.portSource.apply(initial);
    expect(h.log.mock.calls.map(([message]) => message)).toEqual([
      'port input appeared id=a name="A"',
      'port output appeared id=b name="B"',
    ]);

    h.log.mockClear();
    h.portSource.apply(initial);
    expect(h.log).not.toHaveBeenCalled();

    h.log.mockClear();
    h.portSource.apply({ inputs: [{ id: "a", name: "A" }], outputs: [] });
    expect(h.log.mock.calls.map(([message]) => message)).toEqual([
      'port output disappeared id=b name="B"',
    ]);

    h.log.mockClear();
    h.portSource.apply(initial);
    expect(h.log.mock.calls.map(([message]) => message)).toEqual([
      'port output appeared id=b name="B"',
    ]);

    h.log.mockClear();
    h.portSource.apply({
      inputs: [{ id: "a", name: "A2" }],
      outputs: [{ id: "b", name: "B" }],
    });
    expect(h.log.mock.calls.map(([message]) => message)).toEqual([
      'port input renamed id=a name="A" -> "A2"',
    ]);
  });

  it("delivers input messages as Uint8Array to onmidimessage and addEventListener", async () => {
    const h = harness({ initial: { inputs: [{ id: "in1", name: "In" }], outputs: [] } });
    const { requestMIDIAccess } = createWebMidi(h.deps);
    const access = await requestMIDIAccess({ sysex: true });
    const input = access.inputs.get("in1")!;

    const onmidimessage = vi.fn();
    const listener = vi.fn();
    input.addEventListener("midimessage", listener);
    input.onmidimessage = onmidimessage;
    await flushMicrotasks();

    const channel = h.channels.channels[0]!;
    channel.onmessage([0xf0, 1, 0xf7]);

    expect(onmidimessage).toHaveBeenCalledOnce();
    const event = onmidimessage.mock.calls[0]![0] as Event & { data: Uint8Array };
    expect(event.data).toBeInstanceOf(Uint8Array);
    expect([...event.data]).toEqual([0xf0, 1, 0xf7]);
    expect(listener).toHaveBeenCalledOnce();
    expect([...(listener.mock.calls[0]![0] as { data: Uint8Array }).data]).toEqual([
      0xf0, 1, 0xf7,
    ]);

    input.onmidimessage = null;
    channel.onmessage([0xf0, 0xf7]);
    expect(onmidimessage).toHaveBeenCalledOnce();
    expect(listener).toHaveBeenCalledTimes(2);

    expect(h.fakeInvoke.callsFor("midi_open_input")).toHaveLength(1);
  });

  it("ignores a failed open when onmidimessage is set", async () => {
    const h = harness({ initial: { inputs: [{ id: "in1", name: "In" }], outputs: [] } });
    h.fakeInvoke.hold("midi_open_input");
    const { requestMIDIAccess } = createWebMidi(h.deps);
    const access = await requestMIDIAccess();
    const input = access.inputs.get("in1")!;

    expect(() => {
      input.onmidimessage = vi.fn();
    }).not.toThrow();
    await flushMicrotasks();
    h.fakeInvoke.rejectNext(new Error("open failed"));
    await flushMicrotasks();

    expect(input.connection).toBe("closed");
  });

  it("opens once when open() is called again before it settles", async () => {
    const h = harness({ initial: { inputs: [{ id: "in1", name: "In" }], outputs: [] } });
    h.fakeInvoke.hold("midi_open_input");
    const { requestMIDIAccess } = createWebMidi(h.deps);
    const access = await requestMIDIAccess();
    const input = access.inputs.get("in1")!;

    const first = input.open();
    const second = input.open();
    expect(h.fakeInvoke.callsFor("midi_open_input")).toHaveLength(1);

    h.fakeInvoke.resolveNext();
    await expect(Promise.all([first, second])).resolves.toEqual([input, input]);
    expect(input.connection).toBe("open");
  });

  it("closes an open port once and a closed port without invoking", async () => {
    const h = harness({ initial: { inputs: [], outputs: [{ id: "out1", name: "Out" }] } });
    const { requestMIDIAccess } = createWebMidi(h.deps);
    const access = await requestMIDIAccess();
    const output = access.outputs.get("out1")!;

    await expect(output.open()).resolves.toBe(output);
    expect(output.connection).toBe("open");
    await output.close();
    expect(output.connection).toBe("closed");
    expect(h.fakeInvoke.callsFor("midi_close_output")).toHaveLength(1);

    await output.close();
    expect(h.fakeInvoke.callsFor("midi_close_output")).toHaveLength(1);
  });

  it("does not retain accesses", async () => {
    const h = harness();
    const { requestMIDIAccess } = createWebMidi(h.deps);

    async function createAndDrop(): Promise<WeakRef<object>> {
      const access = await requestMIDIAccess();
      return new WeakRef(access);
    }

    const ref = await createAndDrop();
    await new Promise<void>((resolve) => setImmediate(resolve));
    v8.setFlagsFromString("--expose-gc");
    vm.runInNewContext("gc")();

    expect(ref.deref()).toBeUndefined();
    expect(() =>
      h.portSource.apply({ inputs: [{ id: "x", name: "X" }], outputs: [] }),
    ).not.toThrow();
  });
});
