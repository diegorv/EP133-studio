import { afterEach, describe, expect, it, vi } from "vitest";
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

function callsForId(h: ReturnType<typeof harness>, command: string, id: string) {
  return h.fakeInvoke.callsFor(command).filter((call) => call.args?.id === id);
}

async function expectRejection(
  promise: Promise<unknown>,
  name: string,
  message: string,
): Promise<void> {
  const reason = await promise.then(
    () => {
      throw new Error("expected the promise to reject");
    },
    (error: unknown) => error,
  );
  expect(reason).toBeInstanceOf(DOMException);
  expect((reason as DOMException).name).toBe(name);
  expect((reason as DOMException).message).toBe(message);
}

function expectThrow(run: () => void, name: string, message: string): void {
  let thrown: unknown;
  try {
    run();
  } catch (error) {
    thrown = error;
  }
  expect(thrown).toBeInstanceOf(DOMException);
  expect((thrown as DOMException).name).toBe(name);
  expect((thrown as DOMException).message).toBe(message);
}

function messagesOf(call: { args?: Record<string, unknown> }) {
  return (call.args as { messages: unknown[] }).messages;
}

describe("error mapping", () => {
  it("rejects requestMIDIAccess with InvalidStateError when the port source fails", async () => {
    const h = harness();
    h.deps.ports = {
      sync: async () => {
        throw "CoreMIDI: client creation failed";
      },
    };
    const { requestMIDIAccess } = createWebMidi(h.deps);

    await expectRejection(
      requestMIDIAccess(),
      "InvalidStateError",
      "CoreMIDI: client creation failed",
    );
    await expectRejection(
      requestMIDIAccess({ sysex: true }),
      "InvalidStateError",
      "CoreMIDI: client creation failed",
    );
  });

  it("rejects every waiting output open with NotAllowedError when the native open fails", async () => {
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

    h.fakeInvoke.rejectNext("MIDI output not found");
    await expectRejection(first, "NotAllowedError", "MIDI output not found");
    await expectRejection(second, "NotAllowedError", "MIDI output not found");
    expect(aOutput.connection).toBe("closed");
    expect(bOutput.connection).toBe("closed");
    expect(h.fakeInvoke.callsFor("midi_close_output")).toHaveLength(0);
  });

  it("rejects an input open with NotAllowedError when the native open fails", async () => {
    const h = harness({ initial: twoPorts });
    h.fakeInvoke.hold("midi_open_input");
    const { requestMIDIAccess } = createWebMidi(h.deps);
    const access = await requestMIDIAccess();
    const input = access.inputs.get("in1")!;

    const opening = input.open();
    expect(h.fakeInvoke.callsFor("midi_open_input")).toHaveLength(1);

    h.fakeInvoke.rejectNext("MIDI input not found");
    await expectRejection(opening, "NotAllowedError", "MIDI input not found");
    expect(input.connection).toBe("closed");
    expect(h.fakeInvoke.callsFor("midi_close_input")).toHaveLength(0);
  });

  it("ignores an open failure through onmidimessage without an unhandled rejection", async () => {
    const h = harness({ initial: twoPorts });
    h.fakeInvoke.hold("midi_open_input");
    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown) => unhandled.push(reason);
    process.on("unhandledRejection", onUnhandled);
    try {
      const { requestMIDIAccess } = createWebMidi(h.deps);
      const access = await requestMIDIAccess();
      const input = access.inputs.get("in1")!;

      expect(() => {
        input.onmidimessage = () => {};
      }).not.toThrow();
      h.fakeInvoke.rejectNext("MIDI input not found");
      await flushMicrotasks();
      await new Promise<void>((resolve) => setImmediate(resolve));

      expect(unhandled).toEqual([]);
      expect(input.connection).toBe("closed");
    } finally {
      process.off("unhandledRejection", onUnhandled);
    }
  });

  it("throws InvalidStateError and opens nothing when sending on a disconnected output", async () => {
    const h = harness({
      initial: { inputs: [], outputs: [{ id: "out1", name: "EP-133" }] },
    });
    const { requestMIDIAccess } = createWebMidi(h.deps);
    const access = await requestMIDIAccess();
    const output = access.outputs.get("out1")!;
    h.portSource.apply(empty);

    expect(output.state).toBe("disconnected");
    expectThrow(() => output.send([1, 2, 3]), "InvalidStateError", "MIDI port is disconnected");
    await flushMicrotasks();

    expect(h.fakeInvoke.callsFor("midi_open_output")).toHaveLength(0);
    expect(h.fakeInvoke.callsFor("midi_send")).toHaveLength(0);
  });
});

describe("implicit open on send", () => {
  it("opens a closed output implicitly and keeps the batch in send order", async () => {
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
    await b.open();
    h.fakeInvoke.hold("midi_open_output");

    a.send([0xa1]);
    b.send([0xb1]);
    a.send([0xa2]);
    await flushMicrotasks();

    expect(callsForId(h, "midi_open_output", "A")).toHaveLength(1);
    expect(h.fakeInvoke.callsFor("midi_send")).toHaveLength(0);
    expect(a.connection).toBe("closed");
    expect(b.connection).toBe("open");

    h.fakeInvoke.resolveNext();
    await flushMicrotasks(12);

    const sends = h.fakeInvoke.callsFor("midi_send");
    expect(sends).toHaveLength(1);
    expect(messagesOf(sends[0]!)).toEqual([
      { id: "A", bytes: [0xa1], deadlineUs: null },
      { id: "B", bytes: [0xb1], deadlineUs: null },
      { id: "A", bytes: [0xa2], deadlineUs: null },
    ]);
    expect(a.connection).toBe("open");

    await a.close();
    expect(h.fakeInvoke.callsFor("midi_close_output")).toHaveLength(1);
    expect(h.fakeInvoke.callsFor("midi_close_output")[0]?.args).toEqual({ id: "A" });
  });

  it("drops a failed implicit open's messages once and opens again on the next send", async () => {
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
    await b.open();
    h.fakeInvoke.hold("midi_open_output");

    a.send([0xa1]);
    b.send([0xb1]);
    a.send([0xa2]);
    await flushMicrotasks();
    expect(h.fakeInvoke.callsFor("midi_send")).toHaveLength(0);

    h.fakeInvoke.rejectNext("MIDI output not found");
    await flushMicrotasks(12);

    const carried = h.fakeInvoke.callsFor("midi_send").flatMap(messagesOf);
    expect(carried).toEqual([{ id: "B", bytes: [0xb1], deadlineUs: null }]);
    const failures = h.log.mock.calls
      .map(([message]) => message as string)
      .filter((message) => message.startsWith("output open failed"));
    expect(failures).toEqual(["output open failed id=A: MIDI output not found"]);
    expect(a.connection).toBe("closed");

    a.send([0xa3]);
    expect(callsForId(h, "midi_open_output", "A")).toHaveLength(2);
    h.fakeInvoke.resolveNext();
    await flushMicrotasks(12);
    expect(h.fakeInvoke.callsFor("midi_send").flatMap(messagesOf)).toEqual([
      { id: "B", bytes: [0xb1], deadlineUs: null },
      { id: "A", bytes: [0xa3], deadlineUs: null },
    ]);
  });

  it("waits for both ids when one of two in-flight opens fails", async () => {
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
    h.fakeInvoke.hold("midi_open_output");

    a.send([0xa1]);
    b.send([0xb1]);
    await flushMicrotasks();
    expect(callsForId(h, "midi_open_output", "A")).toHaveLength(1);
    expect(callsForId(h, "midi_open_output", "B")).toHaveLength(1);
    expect(h.fakeInvoke.callsFor("midi_send")).toHaveLength(0);

    h.fakeInvoke.rejectNext("MIDI output not found");
    await flushMicrotasks(12);
    expect(h.fakeInvoke.callsFor("midi_send")).toHaveLength(0);

    h.fakeInvoke.resolveNext();
    await flushMicrotasks(12);
    expect(h.fakeInvoke.callsFor("midi_send").flatMap(messagesOf)).toEqual([
      { id: "B", bytes: [0xb1], deadlineUs: null },
    ]);
    expect(a.connection).toBe("closed");
    expect(b.connection).toBe("open");
  });
});

describe("pending connection state", () => {
  it("marks open ports pending when they disappear and keeps their reference", async () => {
    const h = harness({ initial: twoPorts });
    const { requestMIDIAccess } = createWebMidi(h.deps);
    const access = await requestMIDIAccess();
    const other = await requestMIDIAccess();
    const output = access.outputs.get("out1")!;
    const input = access.inputs.get("in1")!;
    const otherOutput = other.outputs.get("out1")!;
    await output.open();
    await input.open();

    const events: Array<{ target: string; state: string; connection: string }> = [];
    const record = (target: string) => (event: Event) => {
      const port = (event as Event & { port: { state: string; connection: string } }).port;
      events.push({ target, state: port.state, connection: port.connection });
    };
    input.addEventListener("statechange", record("input port"));
    output.addEventListener("statechange", record("output port"));
    access.addEventListener("statechange", record("access"));

    h.portSource.apply(empty);

    expect(output.state).toBe("disconnected");
    expect(output.connection).toBe("pending");
    expect(input.state).toBe("disconnected");
    expect(input.connection).toBe("pending");
    expect(otherOutput.connection).toBe("closed");
    expect(events).toEqual([
      { target: "input port", state: "disconnected", connection: "pending" },
      { target: "access", state: "disconnected", connection: "pending" },
      { target: "output port", state: "disconnected", connection: "pending" },
      { target: "access", state: "disconnected", connection: "pending" },
    ]);

    const opens = h.fakeInvoke.callsFor("midi_open_output").length;
    await expect(output.open()).resolves.toBe(output);
    expect(h.fakeInvoke.callsFor("midi_open_output")).toHaveLength(opens);
    expectThrow(() => output.send([1]), "InvalidStateError", "MIDI port is disconnected");
    await flushMicrotasks();
    expect(h.fakeInvoke.callsFor("midi_send")).toHaveLength(0);
    expect(h.fakeInvoke.callsFor("midi_close_output")).toHaveLength(0);
    expect(h.fakeInvoke.callsFor("midi_close_input")).toHaveLength(0);
  });

  it("closes a pending output and invokes the native close only with the last reference", async () => {
    const h = harness({ initial: twoPorts });
    const { requestMIDIAccess } = createWebMidi(h.deps);
    const a = await requestMIDIAccess();
    const b = await requestMIDIAccess();
    const aOutput = a.outputs.get("out1")!;
    const bOutput = b.outputs.get("out1")!;
    await aOutput.open();
    await bOutput.open();
    h.portSource.apply(empty);

    expect(aOutput.connection).toBe("pending");
    expect(bOutput.connection).toBe("pending");
    await aOutput.close();
    expect(aOutput.connection).toBe("closed");
    expect(bOutput.connection).toBe("pending");
    expect(h.fakeInvoke.callsFor("midi_close_output")).toHaveLength(0);

    await bOutput.close();
    expect(bOutput.connection).toBe("closed");
    expect(h.fakeInvoke.callsFor("midi_close_output")).toHaveLength(1);
    await bOutput.close();
    expect(h.fakeInvoke.callsFor("midi_close_output")).toHaveLength(1);
  });

  it("reopens pending ports and fires their statechange after each open settles", async () => {
    const h = harness({ initial: twoPorts });
    const { requestMIDIAccess } = createWebMidi(h.deps);
    const access = await requestMIDIAccess();
    const output = access.outputs.get("out1")!;
    const input = access.inputs.get("in1")!;
    await output.open();
    await input.open();
    h.portSource.apply(empty);
    expect(output.connection).toBe("pending");
    expect(input.connection).toBe("pending");

    const seen: Array<{ target: string; state: string; connection: string }> = [];
    const record = (target: string) => (event: Event) => {
      const port = (event as Event & { port: { state: string; connection: string } }).port;
      seen.push({ target, state: port.state, connection: port.connection });
    };
    input.addEventListener("statechange", record("input port"));
    output.addEventListener("statechange", record("output port"));

    h.fakeInvoke.hold();
    h.portSource.apply(twoPorts);

    expect(seen).toEqual([]);
    expect(callsForId(h, "midi_open_input", "in1")).toHaveLength(2);
    expect(callsForId(h, "midi_open_output", "out1")).toHaveLength(2);

    h.fakeInvoke.resolveNext();
    await flushMicrotasks(12);
    expect(seen).toEqual([{ target: "input port", state: "connected", connection: "open" }]);

    h.fakeInvoke.resolveNext();
    await flushMicrotasks(12);
    expect(seen).toEqual([
      { target: "input port", state: "connected", connection: "open" },
      { target: "output port", state: "connected", connection: "open" },
    ]);
    expect(output.state).toBe("connected");
    expect(output.connection).toBe("open");
    expect(h.fakeInvoke.callsFor("midi_close_output")).toHaveLength(0);
    expect(h.fakeInvoke.callsFor("midi_close_input")).toHaveLength(0);
    expect(h.log).toHaveBeenCalledWith("port input reopened id=in1");
    expect(h.log).toHaveBeenCalledWith("port output reopened id=out1");

    h.fakeInvoke.release();
    const opens = callsForId(h, "midi_open_output", "out1").length;
    output.send([0x01]);
    await flushMicrotasks(12);
    expect(callsForId(h, "midi_open_output", "out1")).toHaveLength(opens);
    expect(h.fakeInvoke.callsFor("midi_send").flatMap(messagesOf)).toEqual([
      { id: "out1", bytes: [0x01], deadlineUs: null },
    ]);
  });

  it("opens a closed disconnected output as pending, then reopens it on return", async () => {
    const h = harness({ initial: twoPorts });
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
    h.portSource.apply(twoPorts);
    expect(output.state).toBe("connected");
    expect(output.connection).toBe("pending");
    expect(callsForId(h, "midi_open_output", "out1")).toHaveLength(1);

    h.fakeInvoke.resolveNext();
    await flushMicrotasks(12);
    expect(output.connection).toBe("open");
    expect(callsForId(h, "midi_open_output", "out1")).toHaveLength(1);
    expect(h.fakeInvoke.callsFor("midi_close_output")).toHaveLength(0);
  });

  it("fires no statechange for a connection change alone", async () => {
    const h = harness({ initial: twoPorts });
    const { requestMIDIAccess } = createWebMidi(h.deps);
    const access = await requestMIDIAccess();
    const output = access.outputs.get("out1")!;
    const events: string[] = [];
    output.addEventListener("statechange", () => events.push("port"));
    access.addEventListener("statechange", () => events.push("access"));

    await output.open();
    await output.close();
    await output.open();

    expect(events).toEqual([]);
  });
});

describe("native connection races", () => {
  it("starts a fresh open when a cancelled open is still releasing", async () => {
    const h = harness({ initial: twoPorts });
    h.fakeInvoke.hold("midi_open_output");
    const { requestMIDIAccess } = createWebMidi(h.deps);
    const access = await requestMIDIAccess();
    const output = access.outputs.get("out1")!;

    const opening = output.open();
    await output.close();
    h.fakeInvoke.hold("midi_close_output");
    h.fakeInvoke.resolveNext();
    await flushMicrotasks();
    expect(callsForId(h, "midi_close_output", "out1")).toHaveLength(1);

    const second = output.open();
    await flushMicrotasks();
    expect(callsForId(h, "midi_open_output", "out1")).toHaveLength(1);

    h.fakeInvoke.resolveNext();
    await expect(second).resolves.toBe(output);
    await expect(opening).resolves.toBe(output);
    expect(output.connection).toBe("open");
    expect(callsForId(h, "midi_open_output", "out1")).toHaveLength(2);
  });

  it("waits for the pending native close before reopening the same object", async () => {
    const h = harness({ initial: twoPorts });
    const { requestMIDIAccess } = createWebMidi(h.deps);
    const access = await requestMIDIAccess();
    const output = access.outputs.get("out1")!;
    await output.open();

    h.fakeInvoke.hold("midi_close_output");
    const closing = output.close();
    await flushMicrotasks();
    expect(callsForId(h, "midi_close_output", "out1")).toHaveLength(1);

    const opening = output.open();
    await flushMicrotasks();
    expect(callsForId(h, "midi_open_output", "out1")).toHaveLength(1);

    h.fakeInvoke.resolveNext();
    await expect(opening).resolves.toBe(output);
    await expect(closing).resolves.toBe(output);
    expect(output.connection).toBe("open");
    expect(callsForId(h, "midi_open_output", "out1")).toHaveLength(2);
  });

  it("waits for the pending native close before another access opens the id", async () => {
    const h = harness({ initial: twoPorts });
    const { requestMIDIAccess } = createWebMidi(h.deps);
    const a = await requestMIDIAccess();
    const b = await requestMIDIAccess();
    const aOutput = a.outputs.get("out1")!;
    const bOutput = b.outputs.get("out1")!;
    await aOutput.open();

    h.fakeInvoke.hold("midi_close_output");
    const closing = aOutput.close();
    await flushMicrotasks();
    expect(callsForId(h, "midi_close_output", "out1")).toHaveLength(1);

    const opening = bOutput.open();
    await flushMicrotasks();
    expect(callsForId(h, "midi_open_output", "out1")).toHaveLength(1);

    h.fakeInvoke.resolveNext();
    await expect(opening).resolves.toBe(bOutput);
    await expect(closing).resolves.toBe(aOutput);
    expect(bOutput.connection).toBe("open");
    expect(callsForId(h, "midi_open_output", "out1")).toHaveLength(2);
  });

  it("propagates a rejected native close and opens again afterwards", async () => {
    const h = harness({ initial: twoPorts });
    const { requestMIDIAccess } = createWebMidi(h.deps);
    const access = await requestMIDIAccess();
    const output = access.outputs.get("out1")!;
    await output.open();

    const failure = new Error("MIDI close failed");
    h.fakeInvoke.hold("midi_close_output");
    const closing = output.close();
    await flushMicrotasks();
    expect(callsForId(h, "midi_close_output", "out1")).toHaveLength(1);
    h.fakeInvoke.rejectNext(failure);

    await expect(closing).rejects.toBe(failure);
    expect(output.connection).toBe("closed");

    await expect(output.open()).resolves.toBe(output);
    expect(output.connection).toBe("open");
    expect(callsForId(h, "midi_open_output", "out1")).toHaveLength(2);
  });
});

describe("implicit open that waits for a native close", () => {
  const twoOutputs: PortList = {
    inputs: [],
    outputs: [
      { id: "A", name: "A" },
      { id: "B", name: "B" },
    ],
  };

  // The clock estimate's own calls are pinned in clock-offset.test.ts.
  const trace = (h: ReturnType<typeof harness>) =>
    h.fakeInvoke.calls
      .filter((call) => call.command !== "midi_clock")
      .map((call) =>
        call.command === "midi_send" ? "midi_send" : `${call.command}(${String(call.args?.id)})`,
      );

  it("holds every queued message until the same object has reopened after its own close", async () => {
    const h = harness({ initial: twoOutputs });
    const { requestMIDIAccess } = createWebMidi(h.deps);
    const access = await requestMIDIAccess();
    const a = access.outputs.get("A")!;
    const b = access.outputs.get("B")!;
    await a.open();
    await b.open();

    h.fakeInvoke.hold("midi_close_output");
    const closing = a.close();
    await flushMicrotasks();
    a.send([0xa1]);
    b.send([0xb1]);
    a.send([0xa2]);
    await flushMicrotasks(12);

    expect(h.fakeInvoke.callsFor("midi_send")).toHaveLength(0);

    h.fakeInvoke.resolveNext();
    await closing;
    await flushMicrotasks(20);

    expect(trace(h)).toEqual([
      "midi_open_output(A)",
      "midi_open_output(B)",
      "midi_close_output(A)",
      "midi_open_output(A)",
      "midi_send",
    ]);
    expect(h.fakeInvoke.callsFor("midi_send").flatMap(messagesOf)).toEqual([
      { id: "A", bytes: [0xa1], deadlineUs: null },
      { id: "B", bytes: [0xb1], deadlineUs: null },
      { id: "A", bytes: [0xa2], deadlineUs: null },
    ]);
    expect(a.connection).toBe("open");
  });

  it("holds every queued message until a closed output of another access has opened after the last close", async () => {
    const h = harness({ initial: twoOutputs });
    const { requestMIDIAccess } = createWebMidi(h.deps);
    const x = await requestMIDIAccess();
    const y = await requestMIDIAccess();
    const xA = x.outputs.get("A")!;
    const xB = x.outputs.get("B")!;
    const yA = y.outputs.get("A")!;
    await yA.open();
    await xB.open();

    h.fakeInvoke.hold("midi_close_output");
    const closing = yA.close();
    await flushMicrotasks();
    xA.send([0xa7]);
    xB.send([0xb8]);
    xA.send([0xa9]);
    await flushMicrotasks(12);

    expect(h.fakeInvoke.callsFor("midi_send")).toHaveLength(0);

    h.fakeInvoke.resolveNext();
    await closing;
    await flushMicrotasks(20);

    expect(trace(h)).toEqual([
      "midi_open_output(A)",
      "midi_open_output(B)",
      "midi_close_output(A)",
      "midi_open_output(A)",
      "midi_send",
    ]);
    expect(h.fakeInvoke.callsFor("midi_send").flatMap(messagesOf)).toEqual([
      { id: "A", bytes: [0xa7], deadlineUs: null },
      { id: "B", bytes: [0xb8], deadlineUs: null },
      { id: "A", bytes: [0xa9], deadlineUs: null },
    ]);
    expect(xA.connection).toBe("open");
    expect(yA.connection).toBe("closed");
  });
});

describe("a port that disappears while its native open is in flight", () => {
  it("settles an output as pending, then reopens it when the port returns", async () => {
    const h = harness({ initial: twoPorts });
    const { requestMIDIAccess } = createWebMidi(h.deps);
    const access = await requestMIDIAccess();
    const output = access.outputs.get("out1")!;
    h.fakeInvoke.hold("midi_open_output");

    const opening = output.open();
    h.portSource.apply(empty);
    expect(output.state).toBe("disconnected");
    expect(output.connection).toBe("closed");

    const events: string[] = [];
    output.addEventListener("statechange", () => events.push("port"));
    access.addEventListener("statechange", () => events.push("access"));
    h.fakeInvoke.resolveNext();
    await expect(opening).resolves.toBe(output);

    expect(output.state).toBe("disconnected");
    expect(output.connection).toBe("pending");
    expect(events).toEqual([]);
    expect(h.fakeInvoke.callsFor("midi_close_output")).toHaveLength(0);
    expectThrow(() => output.send([1]), "InvalidStateError", "MIDI port is disconnected");

    const seen: Array<{ state: string; connection: string }> = [];
    output.addEventListener("statechange", () => {
      seen.push({ state: output.state, connection: output.connection });
    });
    h.portSource.apply(twoPorts);
    expect(callsForId(h, "midi_open_output", "out1")).toHaveLength(2);
    expect(seen).toEqual([]);

    h.fakeInvoke.resolveNext();
    await flushMicrotasks(12);
    expect(seen).toEqual([{ state: "connected", connection: "open" }]);
    expect(h.fakeInvoke.callsFor("midi_close_output")).toHaveLength(0);

    h.fakeInvoke.release();
    const opens = callsForId(h, "midi_open_output", "out1").length;
    output.send([0x01]);
    await flushMicrotasks(12);
    expect(callsForId(h, "midi_open_output", "out1")).toHaveLength(opens);
    expect(h.fakeInvoke.callsFor("midi_send").flatMap(messagesOf)).toEqual([
      { id: "out1", bytes: [0x01], deadlineUs: null },
    ]);
    expect(output.connection).toBe("open");

    // The pending object tracked its reference: closing it releases the connection.
    await output.close();
    expect(callsForId(h, "midi_close_output", "out1")).toHaveLength(1);
  });

  it("settles an input as pending, silent, then reopens it on a new channel when the port returns", async () => {
    const h = harness({ initial: twoPorts });
    const { requestMIDIAccess } = createWebMidi(h.deps);
    const access = await requestMIDIAccess();
    const input = access.inputs.get("in1")!;
    const received: unknown[] = [];
    input.addEventListener("midimessage", (event) => received.push(event));
    h.fakeInvoke.hold("midi_open_input");

    const opening = input.open();
    h.portSource.apply(empty);
    h.fakeInvoke.resolveNext();
    await expect(opening).resolves.toBe(input);

    expect(input.state).toBe("disconnected");
    expect(input.connection).toBe("pending");
    h.channels.channels[0]!.onmessage([0x90, 1, 2]);
    expect(received).toEqual([]);

    const seen: Array<{ state: string; connection: string }> = [];
    input.addEventListener("statechange", () => {
      seen.push({ state: input.state, connection: input.connection });
    });
    h.portSource.apply(twoPorts);
    expect(h.channels.channels).toHaveLength(2);
    expect(seen).toEqual([]);

    h.fakeInvoke.resolveNext();
    await flushMicrotasks(12);
    expect(seen).toEqual([{ state: "connected", connection: "open" }]);
    expect(h.fakeInvoke.callsFor("midi_close_input")).toHaveLength(0);
    expect(callsForId(h, "midi_open_input", "in1")).toHaveLength(2);

    h.channels.channels[0]!.onmessage([0x90, 2, 3]);
    expect(received).toEqual([]);
    h.channels.channels[1]!.onmessage([0x90, 3, 4]);
    expect(received).toHaveLength(1);
    expect(input.connection).toBe("open");

    // The pending object tracked its reference: closing it releases the connection.
    await input.close();
    expect(callsForId(h, "midi_close_input", "in1")).toHaveLength(1);
  });
});

describe("opens in flight for several ids", () => {
  const threeOutputs: PortList = {
    inputs: [],
    outputs: [
      { id: "A", name: "A" },
      { id: "B", name: "B" },
      { id: "C", name: "C" },
    ],
  };

  const resolveHeldFor = (h: ReturnType<typeof harness>, command: string, id?: string) => {
    const index = h.fakeInvoke.pending.findIndex(
      (entry) => entry.call.command === command && (id === undefined || entry.call.args?.id === id),
    );
    expect(index).toBeGreaterThanOrEqual(0);
    h.fakeInvoke.pending.splice(index, 1)[0]!.resolve(undefined);
  };

  // A midi_send in flight keeps the pump busy, so it collects the gates of A and B
  // together when it takes the next batch.
  it.each([
    { first: "A", second: "B" },
    { first: "B", second: "A" },
  ])(
    "sends nothing until both opens are done when $first resolves before $second",
    async ({ first, second }) => {
      const h = harness({ initial: threeOutputs });
      const { requestMIDIAccess } = createWebMidi(h.deps);
      const access = await requestMIDIAccess();
      const a = access.outputs.get("A")!;
      const b = access.outputs.get("B")!;
      const c = access.outputs.get("C")!;
      await c.open();
      h.fakeInvoke.hold();

      c.send([0xc1]);
      a.send([0xa1]);
      b.send([0xb1]);
      await flushMicrotasks();
      expect(h.fakeInvoke.callsFor("midi_send")).toHaveLength(1);
      resolveHeldFor(h, "midi_send");
      await flushMicrotasks(12);
      expect(h.fakeInvoke.callsFor("midi_send")).toHaveLength(1);
      expect(h.fakeInvoke.pending.map((entry) => entry.call.command)).toEqual([
        "midi_open_output",
        "midi_open_output",
      ]);

      resolveHeldFor(h, "midi_open_output", first);
      await flushMicrotasks(12);
      expect(h.fakeInvoke.callsFor("midi_send")).toHaveLength(1);

      resolveHeldFor(h, "midi_open_output", second);
      await flushMicrotasks(12);
      const sends = h.fakeInvoke.callsFor("midi_send");
      expect(sends).toHaveLength(2);
      expect(messagesOf(sends[1]!)).toEqual([
        { id: "A", bytes: [0xa1], deadlineUs: null },
        { id: "B", bytes: [0xb1], deadlineUs: null },
      ]);
    },
  );
});

describe("a pending output shared by two accesses when its port returns", () => {
  const closesAndOpens = (h: ReturnType<typeof harness>) => ({
    opens: callsForId(h, "midi_open_output", "out1").length,
    closes: callsForId(h, "midi_close_output", "out1").length,
  });

  it("reopens once for both accesses and closes with the last reference", async () => {
    const h = harness({ initial: twoPorts });
    const { requestMIDIAccess } = createWebMidi(h.deps);
    const x = await requestMIDIAccess();
    const y = await requestMIDIAccess();
    const xOutput = x.outputs.get("out1")!;
    const yOutput = y.outputs.get("out1")!;
    await xOutput.open();
    await yOutput.open();
    h.portSource.apply(empty);
    expect(xOutput.connection).toBe("pending");
    expect(yOutput.connection).toBe("pending");

    h.fakeInvoke.hold("midi_open_output");
    h.portSource.apply(twoPorts);
    expect(closesAndOpens(h)).toEqual({ opens: 2, closes: 0 });
    h.fakeInvoke.resolveNext();
    await flushMicrotasks(12);

    expect(xOutput.connection).toBe("open");
    expect(yOutput.connection).toBe("open");
    expect(closesAndOpens(h)).toEqual({ opens: 2, closes: 0 });

    xOutput.send([0x01]);
    await flushMicrotasks(12);
    expect(closesAndOpens(h)).toEqual({ opens: 2, closes: 0 });

    await xOutput.close();
    expect(closesAndOpens(h).closes).toBe(0);
    await yOutput.close();
    expect(closesAndOpens(h).closes).toBe(1);
  });

  it("keeps the reference of an access that opened the port while the reopen was in flight", async () => {
    const h = harness({ initial: twoPorts });
    const { requestMIDIAccess } = createWebMidi(h.deps);
    const x = await requestMIDIAccess();
    const y = await requestMIDIAccess();
    const xOutput = x.outputs.get("out1")!;
    const yOutput = y.outputs.get("out1")!;
    await xOutput.open();
    h.portSource.apply(empty);
    expect(xOutput.connection).toBe("pending");

    h.fakeInvoke.hold("midi_open_output");
    h.portSource.apply(twoPorts);
    const reopening = yOutput.open();
    await flushMicrotasks();
    expect(closesAndOpens(h)).toEqual({ opens: 2, closes: 0 });
    expect(yOutput.connection).toBe("closed");

    h.fakeInvoke.resolveNext();
    await expect(reopening).resolves.toBe(yOutput);
    await flushMicrotasks(12);
    expect(closesAndOpens(h)).toEqual({ opens: 2, closes: 0 });
    expect(xOutput.connection).toBe("open");
    expect(yOutput.connection).toBe("open");

    await xOutput.close();
    expect(closesAndOpens(h).closes).toBe(0);
    await yOutput.close();
    expect(closesAndOpens(h).closes).toBe(1);
  });
});
