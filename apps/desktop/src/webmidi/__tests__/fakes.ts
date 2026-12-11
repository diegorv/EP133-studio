import { vi } from "vitest";
import type { Invoke, PortList, PortSource } from "../create-web-midi";

export type Responder = (command: string, args?: Record<string, unknown>) => unknown;

export interface InvokeCall {
  command: string;
  args?: Record<string, unknown>;
}

export interface PendingInvoke {
  call: InvokeCall;
  resolve: (value: unknown) => void;
  reject: (error: unknown) => void;
}

export interface FakeInvoke {
  invoke: Invoke;
  calls: InvokeCall[];
  pending: PendingInvoke[];
  callsFor(command: string): InvokeCall[];
  answer(responder: Responder): void;
  hold(command?: string): void;
  release(): void;
  resolveNext(value?: unknown): void;
  rejectNext(error: unknown): void;
}

export function createFakeInvoke(respond: Responder = () => undefined): FakeInvoke {
  const calls: InvokeCall[] = [];
  const pending: PendingInvoke[] = [];
  let responder = respond;
  let holding = false;
  let heldCommand: string | undefined;

  // Holding everything leaves the clock estimate running: tests that freeze the port and queue
  // machinery are not about the estimate, and a stalled sample would freeze every send. A test
  // that wants the estimate stalled asks for it by name.
  const shouldHold = (command: string) =>
    holding && (heldCommand === undefined ? command !== "midi_clock" : heldCommand === command);

  const invoke: Invoke = (command, args) => {
    const call: InvokeCall = { command, args };
    calls.push(call);
    if (shouldHold(command)) {
      return new Promise<unknown>((resolve, reject) => pending.push({ call, resolve, reject }));
    }
    return Promise.resolve(responder(command, args));
  };

  return {
    invoke,
    calls,
    pending,
    callsFor: (command) => calls.filter((call) => call.command === command),
    answer: (next) => {
      responder = next;
    },
    hold: (command) => {
      holding = true;
      heldCommand = command;
    },
    release: () => {
      holding = false;
      heldCommand = undefined;
    },
    resolveNext: (value) => {
      pending.shift()?.resolve(value);
    },
    rejectNext: (error) => {
      pending.shift()?.reject(error);
    },
  };
}

export interface FakeClock {
  clock: { now(): number };
  setNow(value: number): void;
}

export function createFakeClock(now = 0): FakeClock {
  let current = now;
  return {
    clock: { now: () => current },
    setNow: (value) => {
      current = value;
    },
  };
}

/**
 * Both monotonic clocks from one true time in microseconds: the page reads it floored to whole
 * milliseconds, Rust reads it plus the offset between them. The default phase (500 µs) puts a
 * static round trip's estimate exactly on the true offset.
 */
export interface FakeRustClock {
  clock: { now(): number };
  /** The value a `midi_clock` call returns at this instant. */
  midiClock(): number;
  advance(us: number): void;
  setOffset(us: number): void;
  readonly trueUs: number;
  readonly offsetUs: number;
}

export function createFakeRustClock(
  options: { trueUs?: number; offsetUs?: number } = {},
): FakeRustClock {
  let trueUs = options.trueUs ?? 1_000_500;
  let offsetUs = options.offsetUs ?? 0;
  return {
    clock: { now: () => Math.floor(trueUs / 1000) },
    midiClock: () => Math.floor(trueUs + offsetUs),
    advance: (us) => {
      trueUs += us;
    },
    setOffset: (us) => {
      offsetUs = us;
    },
    get trueUs() {
      return trueUs;
    },
    get offsetUs() {
      return offsetUs;
    },
  };
}

/** Answers `midi_clock` from the fake Rust clock unless `respond` already did. */
export function answerMidiClock(rust: FakeRustClock, respond?: Responder): Responder {
  return (command, args) => {
    const answer = respond?.(command, args);
    if (answer !== undefined) return answer;
    return command === "midi_clock" ? rust.midiClock() : undefined;
  };
}

export interface FakeChannels {
  createChannel(): { onmessage: (bytes: number[]) => void };
  channels: Array<{ onmessage: (bytes: number[]) => void }>;
}

export function createFakeChannels(): FakeChannels {
  const channels: Array<{ onmessage: (bytes: number[]) => void }> = [];
  return {
    createChannel: () => {
      const channel = { onmessage: (_bytes: number[]) => {} };
      channels.push(channel);
      return channel;
    },
    channels,
  };
}

export interface FakeTimers {
  timers: { setInterval(handler: () => void, ms: number): unknown };
  intervals: Array<{ handler: () => void; ms: number }>;
  readonly count: number;
  tick(): Promise<void>;
}

export function createFakeTimers(): FakeTimers {
  const intervals: Array<{ handler: () => void; ms: number }> = [];
  let nextId = 1;
  const setInterval = vi.fn((handler: () => void, ms: number) => {
    intervals.push({ handler, ms });
    return nextId++;
  });
  return {
    timers: { setInterval },
    intervals,
    get count() {
      return intervals.length;
    },
    async tick() {
      for (const { handler } of [...intervals]) handler();
      await flushMicrotasks();
    },
  };
}

export interface FakePortSource {
  source: PortSource;
  apply(list: PortList): void;
  readonly syncs: number;
}

export function createFakePortSource(
  initial: PortList = { inputs: [], outputs: [] },
): FakePortSource {
  let applyFn: ((list: PortList) => void) | undefined;
  let syncs = 0;
  const source: PortSource = {
    async sync(apply) {
      syncs += 1;
      applyFn = apply;
      apply(initial);
    },
  };
  return {
    source,
    apply: (list) => {
      if (!applyFn) throw new Error("apply before sync");
      applyFn(list);
    },
    get syncs() {
      return syncs;
    },
  };
}

// The first batch now waits for the 8-sample clock estimate and its IPC round trips, so a
// handful of turns no longer reaches midi_send.
export async function flushMicrotasks(turns = 40): Promise<void> {
  for (let i = 0; i < turns; i += 1) await Promise.resolve();
}
