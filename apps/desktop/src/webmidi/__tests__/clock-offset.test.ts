import { afterEach, describe, expect, it, vi } from "vitest";
import { createWebMidi, type PortList } from "../create-web-midi";
import { estimateOffset, type ClockSample } from "../clock-offset";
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

const OFFSET_US = 123_456;

/**
 * One round trip: the page reads `pageUs` at both ends and Rust reads the true time between them,
 * coarsened the same way the page's clock is.
 */
function sample(
  pageUsStart: number,
  pageUsRustRead: number,
  pageUsEnd: number,
  offsetUs: number,
): ClockSample {
  return {
    t0: Math.floor(pageUsStart / 1000),
    t1: Math.floor(pageUsEnd / 1000),
    rustUs: Math.floor(pageUsRustRead + offsetUs),
  };
}

/** Eight 200 µs round trips, each read at a different sub-millisecond phase. */
function staggeredSamples(offsetUs: number): ClockSample[] {
  return [0, 100, 250, 300, 500, 650, 700, 900].map((phase, index) => {
    const start = 1_000_000 + index * 10_000 + phase;
    return sample(start, start + 100, start + 200, offsetUs);
  });
}

describe("estimateOffset", () => {
  it("converges on a known offset from samples coarsened to 1 ms", () => {
    const estimate = estimateOffset(staggeredSamples(OFFSET_US), 1);

    expect(estimate.consistent).toBe(true);
    expect(estimate.samples).toBe(8);
    expect(Math.abs(estimate.offsetUs - OFFSET_US)).toBeLessThanOrEqual(250);
    expect(estimate.offsetUs - estimate.widthUs / 2).toBeLessThanOrEqual(OFFSET_US);
    expect(estimate.offsetUs + estimate.widthUs / 2).toBeGreaterThanOrEqual(OFFSET_US);
  });

  it("bounds an estimate whose round trips all fall at one phase to the resolution", () => {
    // Every read lands 500 µs into a millisecond, so the floor hides that phase from every
    // sample and the offset can be no better than the 1 ms the page's clock can see.
    const samples = [0, 1, 2, 3, 4, 5, 6, 7].map((index) => {
      const start = 2_000_500 + index * 10_000;
      return sample(start, start + 100, start + 200, OFFSET_US);
    });

    const estimate = estimateOffset(samples, 1);

    expect(estimate.consistent).toBe(true);
    expect(estimate.offsetUs - estimate.widthUs / 2).toBeLessThanOrEqual(OFFSET_US);
    expect(estimate.offsetUs + estimate.widthUs / 2).toBeGreaterThanOrEqual(OFFSET_US);
    expect(Math.abs(estimate.offsetUs - OFFSET_US)).toBeLessThanOrEqual(1000);
  });

  it("does not move for one 30 ms round trip added to a tight set", () => {
    const tight = staggeredSamples(OFFSET_US);
    const wide = sample(1_500_500, 1_515_500, 1_530_500, OFFSET_US);

    const without = estimateOffset(tight, 1);
    const withWide = estimateOffset([...tight, wide], 1);

    expect(withWide.offsetUs).toBe(without.offsetUs);
    expect(withWide.widthUs).toBe(without.widthUs);
  });

  it("uses the tightest round trip and flags an empty intersection", () => {
    const wide: ClockSample[] = [1, 2, 3, 4, 5, 6].map((index) => ({
      t0: index * 10_000,
      t1: index * 10_000 + 2,
      rustUs: index * 10_000_000 + 1_000 + OFFSET_US,
    }));
    // The last two samples read a clock that stepped 5 s: no single offset fits them all.
    const stepped: ClockSample[] = [7, 8].map((index) => ({
      t0: index * 10_000,
      t1: index * 10_000 + 2,
      rustUs: index * 10_000_000 + 1_000 + OFFSET_US + 5_000_000,
    }));
    const tightest: ClockSample = {
      t0: 90_000,
      t1: 90_001,
      rustUs: 90_000_500 + OFFSET_US,
    };

    const estimate = estimateOffset([...wide, ...stepped, tightest], 1);

    expect(estimate.consistent).toBe(false);
    expect(estimate.offsetUs).toBe(OFFSET_US - 500);
    expect(estimate.widthUs).toBe(2000);
  });
});

const outputOnly: PortList = { inputs: [], outputs: [{ id: "out1", name: "Out" }] };

function harness(
  options: { rust?: FakeRustClock; respond?: Responder; initial?: PortList } = {},
) {
  const rust = options.rust ?? createFakeRustClock();
  const fakeInvoke = createFakeInvoke(answerMidiClock(rust, options.respond));
  const channels = createFakeChannels();
  const log = vi.fn();
  const portSource = createFakePortSource(options.initial);
  const midi = createWebMidi({
    invoke: fakeInvoke.invoke,
    createChannel: channels.createChannel,
    clock: rust.clock,
    log,
    ports: portSource.source,
  });
  return { midi, fakeInvoke, rust, log, portSource, channels };
}

function midiClockCalls(h: ReturnType<typeof harness>): number {
  return h.fakeInvoke.callsFor("midi_clock").length;
}

function logLines(h: ReturnType<typeof harness>): string[] {
  return h.log.mock.calls.map(([message]) => message as string);
}

describe("createWebMidi clock estimate", () => {
  it("invokes nothing at creation, then samples once, one at a time", async () => {
    const h = harness({ initial: outputOnly });

    expect(h.fakeInvoke.calls).toHaveLength(0);

    h.fakeInvoke.hold("midi_clock");
    await h.midi.requestMIDIAccess();
    expect(midiClockCalls(h)).toBe(1);

    for (let index = 0; index < 8; index += 1) {
      // The next sample is only asked for after the previous one resolved.
      expect(midiClockCalls(h)).toBe(index + 1);
      h.fakeInvoke.resolveNext(h.rust.midiClock());
      await flushMicrotasks();
    }

    expect(h.log).toHaveBeenCalledWith("clock offset=0 width=1000 samples=8");
  });

  it("makes a send wait for the estimate and maps with the measured offset", async () => {
    const rust = createFakeRustClock({ offsetUs: OFFSET_US });
    const h = harness({ rust, initial: outputOnly });
    h.fakeInvoke.hold("midi_clock");
    const access = await h.midi.requestMIDIAccess();
    const output = access.outputs.get("out1")!;
    await output.open();

    output.send([0x90, 60, 100], 250);
    await flushMicrotasks();
    expect(h.fakeInvoke.callsFor("midi_send")).toHaveLength(0);

    for (let index = 0; index < 8; index += 1) {
      h.fakeInvoke.resolveNext(rust.midiClock());
      await flushMicrotasks();
      if (index < 7) expect(h.fakeInvoke.callsFor("midi_send")).toHaveLength(0);
    }
    await flushMicrotasks();

    const send = h.fakeInvoke.callsFor("midi_send")[0]!;
    expect(send.args).toEqual({
      messages: [{ id: "out1", bytes: [0x90, 60, 100], deadlineUs: 250_000 + OFFSET_US }],
      sentUs: rust.clock.now() * 1000 + OFFSET_US,
    });
  });

  it("never re-estimates on a timer while receipts agree", async () => {
    vi.useFakeTimers();
    const rust = createFakeRustClock();
    const h = harness({
      rust,
      initial: outputOnly,
      respond: (command) =>
        command === "midi_send" ? { nowUs: rust.midiClock(), failures: [] } : undefined,
    });
    const access = await h.midi.requestMIDIAccess();
    const output = access.outputs.get("out1")!;
    await output.open();
    await flushMicrotasks();
    expect(midiClockCalls(h)).toBe(8);

    for (let index = 0; index < 3; index += 1) {
      output.send([0x90, 60, 100], 100 + index);
      await flushMicrotasks();
    }
    expect(h.fakeInvoke.callsFor("midi_send")).toHaveLength(3);

    vi.advanceTimersByTime(10 * 60 * 1000);
    await flushMicrotasks();

    expect(vi.getTimerCount()).toBe(0);
    expect(midiClockCalls(h)).toBe(8);
    expect(logLines(h).some((line) => line.startsWith("clock discrepancy"))).toBe(false);
  });

  it("re-estimates once on a receipt 5 s off and uses the new offset next", async () => {
    const rust = createFakeRustClock({ offsetUs: OFFSET_US });
    const NEW_OFFSET_US = OFFSET_US + 30_000;
    let clockCalls = 0;
    let contradict = true;
    const h = harness({
      rust,
      initial: outputOnly,
      respond: (command) => {
        if (command === "midi_clock") {
          clockCalls += 1;
          // The offset moved between the two estimates; only a re-estimate sees it.
          if (clockCalls > 8) rust.setOffset(NEW_OFFSET_US);
          return rust.midiClock();
        }
        if (command === "midi_send") {
          return {
            nowUs: rust.midiClock() + (contradict ? 5_000_000 : 0),
            failures: [],
          };
        }
        return undefined;
      },
    });
    const access = await h.midi.requestMIDIAccess();
    const output = access.outputs.get("out1")!;
    await output.open();
    await flushMicrotasks();
    expect(midiClockCalls(h)).toBe(8);

    output.send([0x90, 60, 100], 250);
    await flushMicrotasks();
    expect(h.fakeInvoke.callsFor("midi_send")).toHaveLength(1);
    expect(midiClockCalls(h)).toBe(16);
    const discrepancy = logLines(h).filter((line) => line.startsWith("clock discrepancy"));
    expect(discrepancy).toHaveLength(1);
    expect(discrepancy[0]).toMatch(/^clock discrepancy=\d+ us, re-estimating$/);

    contradict = false;
    output.send([0x90, 60, 101], 500);
    await flushMicrotasks();

    const sends = h.fakeInvoke.callsFor("midi_send");
    expect(sends).toHaveLength(2);
    expect(sends[1]!.args).toEqual({
      messages: [{ id: "out1", bytes: [0x90, 60, 101], deadlineUs: 500_000 + NEW_OFFSET_US }],
      sentUs: rust.clock.now() * 1000 + NEW_OFFSET_US,
    });
    expect(midiClockCalls(h)).toBe(16);
  });

  it("does not re-estimate for a receipt 1 ms off", async () => {
    const rust = createFakeRustClock();
    const h = harness({
      rust,
      initial: outputOnly,
      respond: (command) =>
        command === "midi_send"
          ? { nowUs: rust.midiClock() + 1000, failures: [] }
          : undefined,
    });
    const access = await h.midi.requestMIDIAccess();
    const output = access.outputs.get("out1")!;
    output.send([0x90, 60, 100]);
    await flushMicrotasks();

    expect(h.fakeInvoke.callsFor("midi_send")).toHaveLength(1);
    expect(midiClockCalls(h)).toBe(8);
    expect(logLines(h).some((line) => line.startsWith("clock discrepancy"))).toBe(false);
  });

  it("logs the disagree line when the clocks step during sampling", async () => {
    const h = harness({ initial: outputOnly });
    h.fakeInvoke.hold("midi_clock");
    await h.midi.requestMIDIAccess();
    for (let index = 0; index < 8; index += 1) {
      // Rust's reading jumps 5 s while the page's stays put: no single offset fits.
      if (index === 4) h.rust.setOffset(5_000_000);
      h.fakeInvoke.resolveNext(h.rust.midiClock());
      await flushMicrotasks();
    }
    await flushMicrotasks();

    const lines = logLines(h).filter((line) => line.startsWith("clock offset"));
    expect(lines).toEqual([
      "clock offset samples disagree, using the tightest round trip",
      expect.stringMatching(/^clock offset=\d+ width=\d+ samples=8$/),
    ]);
  });

  it("logs a rejected clock invoke, drops the waiting batch and retries on the next send", async () => {
    const h = harness({ initial: outputOnly });
    h.fakeInvoke.hold("midi_clock");
    const access = await h.midi.requestMIDIAccess();
    const output = access.outputs.get("out1")!;
    output.send([0x01]);
    await flushMicrotasks();
    expect(midiClockCalls(h)).toBe(1);

    h.fakeInvoke.rejectNext(new Error("ClockMIDI unavailable"));
    await flushMicrotasks();

    expect(h.log).toHaveBeenCalledWith("clock offset estimate failed: ClockMIDI unavailable");
    expect(h.fakeInvoke.callsFor("midi_send")).toHaveLength(0);

    h.fakeInvoke.release();
    output.send([0x02]);
    await flushMicrotasks();

    expect(midiClockCalls(h)).toBe(9);
    expect(h.fakeInvoke.callsFor("midi_send")).toHaveLength(1);
    expect(h.fakeInvoke.callsFor("midi_send")[0]!.args).toMatchObject({
      messages: [{ id: "out1", bytes: [0x02] }],
    });
  });
});
