import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createWebMidi,
  type PortFailure,
  type PortList,
  type WebMidiDeps,
} from "../create-web-midi";
import {
  answerMidiClock,
  createFakeChannels,
  createFakeInvoke,
  createFakePortSource,
  createFakeRustClock,
  flushMicrotasks,
  type FakeRustClock,
  type Responder,
} from "./fakes";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function harness(
  options: { respond?: Responder; initial?: PortList; rust?: FakeRustClock } = {},
) {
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
  return { deps, fakeInvoke, channels, clock: rust, log, portSource };
}

/** Answers `midi_send` with the current records and a `nowUs` that starts no re-estimate. */
function failuresResponder(rust: FakeRustClock, records: () => PortFailure[]): Responder {
  return (command) =>
    command === "midi_send" ? { nowUs: rust.midiClock(), failures: records() } : undefined;
}

function failure(over: Partial<PortFailure> = {}): PortFailure {
  return { id: "B", kind: "send", error: "e", count: 1, ...over };
}

function logLines(h: ReturnType<typeof harness>): string[] {
  return h.log.mock.calls.map(([message]) => message as string);
}

function captureThrow(run: () => void): unknown {
  try {
    run();
  } catch (error) {
    return error;
  }
  return undefined;
}

interface Seen {
  target: string;
  port: unknown;
  state: string;
  connection: string;
  outputs: string[];
}

function recordEvents(
  seen: Seen[],
  target: string,
  access: { outputs: Map<string, unknown> },
): (event: Event) => void {
  return (event: Event) => {
    const port = (event as Event & { port: { state: string; connection: string } }).port;
    seen.push({
      target,
      port,
      state: port.state,
      connection: port.connection,
      outputs: [...access.outputs.keys()],
    });
  };
}

const threePorts: PortList = {
  inputs: [{ id: "in", name: "In" }],
  outputs: [
    { id: "A", name: "A" },
    { id: "B", name: "B" },
  ],
};

describe("a send failure in midi_send's receipt", () => {
  it("marks every access's object for that output disconnected and sends nothing more", async () => {
    const h = harness({ initial: threePorts });
    const { requestMIDIAccess } = createWebMidi(h.deps);
    const x = await requestMIDIAccess();
    const y = await requestMIDIAccess();
    const xB = x.outputs.get("B")!;
    const yB = y.outputs.get("B")!;
    const xA = x.outputs.get("A")!;
    const xIn = x.inputs.get("in")!;
    await xB.open();
    await yB.open();

    const seen: Seen[] = [];
    xB.addEventListener("statechange", recordEvents(seen, "x port", x));
    x.addEventListener("statechange", recordEvents(seen, "x access", x));
    yB.addEventListener("statechange", recordEvents(seen, "y port", y));
    y.addEventListener("statechange", recordEvents(seen, "y access", y));

    h.fakeInvoke.hold("midi_send");
    xB.send([0x90, 60, 100]);
    await flushMicrotasks();
    expect(h.fakeInvoke.callsFor("midi_send")).toHaveLength(1);

    h.fakeInvoke.resolveNext({ nowUs: h.clock.midiClock(), failures: [failure()] });
    await flushMicrotasks();

    expect(xB.state).toBe("disconnected");
    expect(xB.connection).toBe("pending");
    expect(yB.state).toBe("disconnected");
    expect(yB.connection).toBe("pending");
    expect(seen.map((event) => event.target)).toEqual([
      "x port",
      "x access",
      "y port",
      "y access",
    ]);
    expect(seen.map((event) => event.port)).toEqual([xB, xB, yB, yB]);
    expect(seen.map((event) => `${event.state}/${event.connection}`)).toEqual([
      "disconnected/pending",
      "disconnected/pending",
      "disconnected/pending",
      "disconnected/pending",
    ]);
    // The maps are already current when either handler runs.
    expect(seen.map((event) => event.outputs)).toEqual([["A"], ["A"], ["A"], ["A"]]);
    expect(xA.state).toBe("connected");
    expect(xIn.state).toBe("connected");

    const sendsBefore = h.fakeInvoke.callsFor("midi_send").length;
    const thrown = captureThrow(() => xB.send([0x90, 61, 100]));
    expect(thrown).toBeInstanceOf(DOMException);
    expect((thrown as DOMException).name).toBe("InvalidStateError");
    await flushMicrotasks();
    expect(h.fakeInvoke.callsFor("midi_send")).toHaveLength(sendsBefore);
  });

  it("logs the failure line and then the transition line in 15's format", async () => {
    const rust = createFakeRustClock();
    const h = harness({
      rust,
      initial: threePorts,
      respond: failuresResponder(rust, () => [failure()]),
    });
    const { requestMIDIAccess } = createWebMidi(h.deps);
    const access = await requestMIDIAccess();
    const output = access.outputs.get("B")!;
    await output.open();
    h.log.mockClear();

    output.send([0x90, 60, 100]);
    await flushMicrotasks();

    expect(
      logLines(h).filter(
        (line) => line.startsWith("output send failed") || line.startsWith("port output failed"),
      ),
    ).toEqual([
      "output send failed id=B kind=send count=1: e",
      'port output failed id=B name="B"',
    ]);
  });

  it("only logs a notOpen record, an unknown id and an already disconnected port", async () => {
    let records: PortFailure[] = [];
    const rust = createFakeRustClock();
    const h = harness({
      rust,
      initial: threePorts,
      respond: failuresResponder(rust, () => records),
    });
    const { requestMIDIAccess } = createWebMidi(h.deps);
    const access = await requestMIDIAccess();
    const a = access.outputs.get("A")!;
    const b = access.outputs.get("B")!;
    await b.open();

    // A notOpen record is a close race or a never-opened id, not the device.
    records = [failure({ id: "B", kind: "notOpen", error: "MIDI output is not open" })];
    b.send([0x01]);
    await flushMicrotasks();
    expect(b.state).toBe("connected");
    expect(b.connection).toBe("open");
    expect(logLines(h)).toContain(
      "output send failed id=B kind=notOpen count=1: MIDI output is not open",
    );
    expect(logLines(h).some((line) => line.startsWith("port output failed"))).toBe(false);

    // The output still sends: the record changed nothing.
    const sends = h.fakeInvoke.callsFor("midi_send").length;
    b.send([0x02]);
    await flushMicrotasks();
    expect(h.fakeInvoke.callsFor("midi_send")).toHaveLength(sends + 1);

    // An unknown id has no descriptor.
    records = [failure({ id: "Z", error: "gone" })];
    a.send([0x03]);
    await flushMicrotasks();
    expect(logLines(h)).toContain("output send failed id=Z kind=send count=1: gone");
    expect(logLines(h).some((line) => line.startsWith('port output failed id=Z'))).toBe(false);

    // A port the list already disconnected fires no second event and starts no hold.
    const seen: Seen[] = [];
    b.addEventListener("statechange", recordEvents(seen, "port", access));
    h.portSource.apply({ inputs: [], outputs: [{ id: "A", name: "A" }] });
    expect(b.state).toBe("disconnected");
    expect(seen.map((event) => event.target)).toEqual(["port"]);

    records = [failure({ id: "B", error: "late" })];
    a.send([0x04]);
    await flushMicrotasks();
    expect(logLines(h)).toContain("output send failed id=B kind=send count=1: late");
    expect(seen.map((event) => event.target)).toEqual(["port"]);
    // No hold was started for a port the list already dropped.
    h.portSource.apply(threePorts);
    expect(b.state).toBe("connected");
  });
});

describe("the hold after a send failure", () => {
  it("ignores a list that still has the port for 2 s, then returns it", async () => {
    let records: PortFailure[] = [];
    const rust = createFakeRustClock();
    const h = harness({
      rust,
      initial: { inputs: [], outputs: [{ id: "B", name: "B" }] },
      respond: failuresResponder(rust, () => records),
    });
    const { requestMIDIAccess } = createWebMidi(h.deps);
    const access = await requestMIDIAccess();
    const output = access.outputs.get("B")!;
    await output.open();

    records = [failure()];
    output.send([0x90, 60, 100]);
    await flushMicrotasks();
    expect(output.state).toBe("disconnected");
    records = [];

    const seen: Seen[] = [];
    output.addEventListener("statechange", recordEvents(seen, "port", access));
    access.addEventListener("statechange", recordEvents(seen, "access", access));
    const portList: PortList = { inputs: [], outputs: [{ id: "B", name: "B" }] };
    h.log.mockClear();

    rust.advance(1_999_000);
    h.portSource.apply(portList);
    await flushMicrotasks();
    expect(output.state).toBe("disconnected");
    expect(seen).toEqual([]);
    expect(logLines(h).some((line) => line.startsWith("port output appeared"))).toBe(false);

    rust.advance(1_000);
    h.portSource.apply(portList);
    await flushMicrotasks();
    expect(output.state).toBe("connected");
    expect(output.connection).toBe("open");
    expect(seen.map((event) => `${event.state}/${event.connection}`)).toEqual([
      "connected/open",
      "connected/open",
    ]);
    expect(logLines(h)).toContain('port output appeared id=B name="B"');
  });

  it("restarts the hold on a second send record, so the return moves with it", async () => {
    let records: PortFailure[] = [];
    const rust = createFakeRustClock();
    const h = harness({
      rust,
      initial: threePorts,
      respond: failuresResponder(rust, () => records),
    });
    const { requestMIDIAccess } = createWebMidi(h.deps);
    const access = await requestMIDIAccess();
    const a = access.outputs.get("A")!;
    const b = access.outputs.get("B")!;
    await a.open();
    await b.open();

    records = [failure()];
    b.send([0x90, 60, 100]);
    await flushMicrotasks();
    expect(b.state).toBe("disconnected");

    // Another output's batch carries the scheduler thread's second record for B.
    rust.advance(1_500_000);
    records = [failure({ count: 2 })];
    a.send([0x90, 62, 100]);
    await flushMicrotasks();
    expect(logLines(h)).toContain("output send failed id=B kind=send count=2: e");
    expect(
      logLines(h).filter((line) => line === 'port output failed id=B name="B"'),
    ).toHaveLength(1);

    const portList: PortList = {
      inputs: [],
      outputs: [
        { id: "A", name: "A" },
        { id: "B", name: "B" },
      ],
    };
    records = [];
    rust.advance(1_999_000);
    h.portSource.apply(portList);
    await flushMicrotasks();
    expect(b.state).toBe("disconnected");

    rust.advance(1_000);
    h.portSource.apply(portList);
    await flushMicrotasks();
    expect(b.state).toBe("connected");
    expect(b.connection).toBe("open");
  });

  it("ends the hold when a list drops the port, so a quick return is an ordinary one", async () => {
    let records: PortFailure[] = [];
    const rust = createFakeRustClock();
    const h = harness({
      rust,
      initial: { inputs: [], outputs: [{ id: "B", name: "B" }] },
      respond: failuresResponder(rust, () => records),
    });
    const { requestMIDIAccess } = createWebMidi(h.deps);
    const access = await requestMIDIAccess();
    const output = access.outputs.get("B")!;
    await output.open();

    records = [failure()];
    output.send([0x90, 60, 100]);
    await flushMicrotasks();
    expect(output.state).toBe("disconnected");
    records = [];

    const portList: PortList = { inputs: [], outputs: [{ id: "B", name: "B" }] };
    rust.advance(100_000);
    h.portSource.apply({ inputs: [], outputs: [] });
    expect(output.state).toBe("disconnected");

    rust.advance(400_000);
    h.portSource.apply(portList);
    await flushMicrotasks();
    expect(output.state).toBe("connected");
    expect(output.connection).toBe("open");
    expect(logLines(h)).toContain('port output appeared id=B name="B"');
  });
});

describe("the throw the Studio swallows", () => {
  it("logs only the first throw per disconnect, and logs again after the next one", async () => {
    let records: PortFailure[] = [];
    const rust = createFakeRustClock();
    const h = harness({
      rust,
      initial: { inputs: [], outputs: [{ id: "B", name: "B" }] },
      respond: failuresResponder(rust, () => records),
    });
    const { requestMIDIAccess } = createWebMidi(h.deps);
    const access = await requestMIDIAccess();
    const output = access.outputs.get("B")!;
    await output.open();

    records = [failure()];
    output.send([0x90, 60, 100]);
    await flushMicrotasks();
    expect(output.state).toBe("disconnected");
    records = [];
    h.log.mockClear();

    const first = captureThrow(() => output.send([0x01]));
    expect(first).toBeInstanceOf(DOMException);
    expect((first as DOMException).name).toBe("InvalidStateError");
    expect(logLines(h)).toEqual(["output send rejected id=B: port disconnected"]);

    h.log.mockClear();
    captureThrow(() => output.send([0x02]));
    expect(logLines(h)).toEqual([]);

    // Back after the hold, then gone again by a list: the next disconnect logs once more.
    rust.advance(2_000_000);
    h.portSource.apply({ inputs: [], outputs: [{ id: "B", name: "B" }] });
    await flushMicrotasks();
    expect(output.state).toBe("connected");
    h.portSource.apply({ inputs: [], outputs: [] });
    expect(output.state).toBe("disconnected");

    h.log.mockClear();
    captureThrow(() => output.send([0x03]));
    expect(logLines(h)).toEqual(["output send rejected id=B: port disconnected"]);
    h.log.mockClear();
    captureThrow(() => output.send([0x04]));
    expect(logLines(h)).toEqual([]);
  });
});

describe("a receipt this page does not understand", () => {
  it("logs once per batch, marks nothing, and keeps sending", async () => {
    const h = harness({ initial: threePorts });
    const { requestMIDIAccess } = createWebMidi(h.deps);
    const access = await requestMIDIAccess();
    const a = access.outputs.get("A")!;
    const b = access.outputs.get("B")!;
    await a.open();
    await b.open();

    h.fakeInvoke.hold("midi_send");
    b.send([0x01]);
    await flushMicrotasks();
    h.fakeInvoke.resolveNext({ nowUs: h.clock.midiClock() });
    await flushMicrotasks();

    const unexpected = () =>
      logLines(h).filter((line) => line === "midi_send returned an unexpected result");
    expect(unexpected()).toHaveLength(1);
    expect(b.state).toBe("connected");
    expect(logLines(h).some((line) => line.startsWith("output send failed"))).toBe(false);

    a.send([0x02]);
    await flushMicrotasks();
    expect(h.fakeInvoke.callsFor("midi_send")).toHaveLength(2);
    h.fakeInvoke.resolveNext({ nowUs: h.clock.midiClock(), failures: [{ id: "B" }] });
    await flushMicrotasks();

    expect(unexpected()).toHaveLength(2);
    expect(b.state).toBe("connected");

    a.send([0x03]);
    await flushMicrotasks();
    expect(h.fakeInvoke.callsFor("midi_send")).toHaveLength(3);
  });
});

describe("a receipt with failures and a clock discrepancy", () => {
  it("still starts 46's one re-estimate and logs its line with the failure lines", async () => {
    const rust = createFakeRustClock();
    const h = harness({
      rust,
      initial: { inputs: [], outputs: [{ id: "B", name: "B" }] },
      respond: (command) =>
        command === "midi_send"
          ? { nowUs: rust.midiClock() + 5_000_000, failures: [failure()] }
          : undefined,
    });
    const { requestMIDIAccess } = createWebMidi(h.deps);
    const access = await requestMIDIAccess();
    const output = access.outputs.get("B")!;
    await output.open();
    await flushMicrotasks();
    expect(h.fakeInvoke.callsFor("midi_clock")).toHaveLength(8);

    output.send([0x90, 60, 100]);
    await flushMicrotasks();

    expect(h.fakeInvoke.callsFor("midi_clock")).toHaveLength(16);
    const discrepancy = logLines(h).filter((line) => line.startsWith("clock discrepancy"));
    expect(discrepancy).toHaveLength(1);
    expect(logLines(h)).toContain("output send failed id=B kind=send count=1: e");
    expect(logLines(h)).toContain('port output failed id=B name="B"');
    expect(output.state).toBe("disconnected");
  });
});

describe("a send failure while the port is mid-reopen", () => {
  it("keeps the object pending and the stale reopen settles silently", async () => {
    let records: PortFailure[] = [];
    const rust = createFakeRustClock();
    const h = harness({
      rust,
      initial: threePorts,
      respond: failuresResponder(rust, () => records),
    });
    const { requestMIDIAccess } = createWebMidi(h.deps);
    const access = await requestMIDIAccess();
    const a = access.outputs.get("A")!;
    const b = access.outputs.get("B")!;
    await a.open();
    await b.open();
    const portList: PortList = {
      inputs: [],
      outputs: [
        { id: "A", name: "A" },
        { id: "B", name: "B" },
      ],
    };

    // The list drops B, then returns it while its reopen is held.
    h.portSource.apply({ inputs: [], outputs: [{ id: "A", name: "A" }] });
    h.fakeInvoke.hold("midi_open_output");
    h.portSource.apply(portList);
    expect(b.state).toBe("connected");
    expect(b.connection).toBe("pending");

    const seen: Seen[] = [];
    b.addEventListener("statechange", recordEvents(seen, "port", access));
    access.addEventListener("statechange", recordEvents(seen, "access", access));

    // A batch in flight from before the unplug reports B: the port goes again mid-reopen.
    records = [failure()];
    a.send([0x01]);
    await flushMicrotasks();
    expect(b.state).toBe("disconnected");
    expect(b.connection).toBe("pending");
    expect(seen.map((event) => `${event.state}/${event.connection}`)).toEqual([
      "disconnected/pending",
      "disconnected/pending",
    ]);

    h.fakeInvoke.resolveNext();
    await flushMicrotasks();
    // The stale reopen fires nothing and leaves B pending for the next return.
    expect(seen.map((event) => event.target)).toEqual(["port", "access"]);
    expect(b.state).toBe("disconnected");
    expect(b.connection).toBe("pending");

    h.fakeInvoke.release();
    rust.advance(2_000_000);
    h.portSource.apply(portList);
    await flushMicrotasks();
    expect(b.state).toBe("connected");
    expect(b.connection).toBe("open");
  });
});
