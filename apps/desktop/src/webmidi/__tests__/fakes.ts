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

  const shouldHold = (command: string) =>
    holding && (heldCommand === undefined || heldCommand === command);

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
  clock: { now(): number; timeOrigin: number };
  setNow(value: number): void;
}

export function createFakeClock(timeOrigin = 1000, now = 0): FakeClock {
  let current = now;
  return {
    clock: { now: () => current, timeOrigin },
    setNow: (value) => {
      current = value;
    },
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

export async function flushMicrotasks(turns = 8): Promise<void> {
  for (let i = 0; i < turns; i += 1) await Promise.resolve();
}
