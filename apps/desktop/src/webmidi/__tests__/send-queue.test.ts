import { describe, expect, it, vi } from "vitest";
import type { ClockOffset } from "../clock-offset";
import { createSendQueue } from "../send-queue";
import { createFakeClock, createFakeInvoke, flushMicrotasks } from "./fakes";

function makeQueue(holdSend = false, offset: Partial<ClockOffset> = {}) {
  const fakeInvoke = createFakeInvoke();
  const fakeClock = createFakeClock(5);
  const log = vi.fn();
  const clockOffset: ClockOffset = {
    ensure: async () => true,
    current: () => 0,
    sample: vi.fn(),
    ...offset,
  };
  if (holdSend) fakeInvoke.hold("midi_send");
  const queue = createSendQueue({
    invoke: fakeInvoke.invoke,
    clock: fakeClock.clock,
    offset: clockOffset,
    log,
  });
  return { queue, fakeInvoke, fakeClock, log, offset: clockOffset };
}

function messagesOf(call: { args?: Record<string, unknown> }) {
  return (call.args as { messages: unknown[] }).messages;
}

describe("createSendQueue", () => {
  it("sends messages on two outputs in send() order across more than one batch", async () => {
    const { queue, fakeInvoke } = makeQueue();

    queue.send("a", [1]);
    queue.send("b", [2]);
    await flushMicrotasks();
    queue.send("a", [3]);
    queue.send("b", [4]);
    await flushMicrotasks();

    const batches = fakeInvoke.callsFor("midi_send").map(messagesOf);
    expect(batches.length).toBeGreaterThan(1);
    expect(batches.flat()).toEqual([
      { id: "a", bytes: [1], deadlineUs: null },
      { id: "b", bytes: [2], deadlineUs: null },
      { id: "a", bytes: [3], deadlineUs: null },
      { id: "b", bytes: [4], deadlineUs: null },
    ]);
  });

  it("keeps one midi_send in flight", async () => {
    const { queue, fakeInvoke } = makeQueue(true);

    queue.send("a", [1]);
    await flushMicrotasks();
    expect(fakeInvoke.callsFor("midi_send")).toHaveLength(1);

    queue.send("a", [2]);
    queue.clear("a");
    await flushMicrotasks();
    expect(fakeInvoke.callsFor("midi_send")).toHaveLength(1);

    fakeInvoke.resolveNext();
    await flushMicrotasks();

    const sends = fakeInvoke.callsFor("midi_send");
    expect(sends).toHaveLength(2);
    expect(messagesOf(sends[1]!)).toEqual([
      { id: "a", bytes: [2], deadlineUs: null },
      { id: "a", clear: true },
    ]);
  });

  it("clear removes A's queued timed messages but keeps A's untimed and B's timed ones", async () => {
    const { queue, fakeInvoke } = makeQueue(true);

    queue.send("a", [1], 10);
    await flushMicrotasks();
    queue.send("a", [2]);
    queue.send("a", [3], 20);
    queue.send("b", [4], 30);
    queue.clear("a");
    fakeInvoke.resolveNext();
    await flushMicrotasks();

    const sends = fakeInvoke.callsFor("midi_send");
    expect(sends).toHaveLength(2);
    expect(messagesOf(sends[1]!)).toEqual([
      { id: "a", bytes: [2], deadlineUs: null },
      { id: "b", bytes: [4], deadlineUs: 30_000 },
      { id: "a", clear: true },
    ]);
  });

  it("logs a rejected midi_send and carries on with the next batch", async () => {
    const { queue, fakeInvoke, log } = makeQueue(true);

    queue.send("a", [1]);
    await flushMicrotasks();
    fakeInvoke.rejectNext("boom");
    await flushMicrotasks();
    expect(log).toHaveBeenCalledWith("midi_send failed: boom");

    queue.send("a", [2]);
    await flushMicrotasks();
    const sends = fakeInvoke.callsFor("midi_send");
    expect(sends).toHaveLength(2);
    expect(messagesOf(sends[1]!)).toEqual([{ id: "a", bytes: [2], deadlineUs: null }]);

    fakeInvoke.resolveNext();
    await flushMicrotasks();
  });

  it("maps a truthy timestamp to deadlineUs and leaves 0 and none null", async () => {
    const { queue, fakeInvoke } = makeQueue();

    queue.send("a", [1], 20);
    await flushMicrotasks();
    queue.send("a", [2], 0);
    await flushMicrotasks();
    queue.send("a", [3]);
    await flushMicrotasks();

    const sends = fakeInvoke.callsFor("midi_send");
    expect(messagesOf(sends[0]!)).toEqual([{ id: "a", bytes: [1], deadlineUs: 20_000 }]);
    expect(messagesOf(sends[1]!)).toEqual([{ id: "a", bytes: [2], deadlineUs: null }]);
    expect(messagesOf(sends[2]!)).toEqual([{ id: "a", bytes: [3], deadlineUs: null }]);
    expect((sends[0]!.args as { sentUs: number }).sentUs).toBe(5000);
  });

  it("waits for the clock estimate before it maps a batch", async () => {
    let resolveEstimate!: (usable: boolean) => void;
    const ensure = () =>
      new Promise<boolean>((resolve) => {
        resolveEstimate = resolve;
      });
    const { queue, fakeInvoke } = makeQueue(false, { ensure });

    queue.send("a", [1]);
    await flushMicrotasks();
    expect(fakeInvoke.callsFor("midi_send")).toHaveLength(0);

    resolveEstimate(true);
    await flushMicrotasks();
    expect(fakeInvoke.callsFor("midi_send")).toHaveLength(1);
  });

  it("drops the waiting batch when the estimate failed", async () => {
    let resolveEstimate!: (usable: boolean) => void;
    const ensure = () =>
      new Promise<boolean>((resolve) => {
        resolveEstimate = resolve;
      });
    const { queue, fakeInvoke } = makeQueue(false, { ensure });

    queue.send("a", [1]);
    await flushMicrotasks();
    resolveEstimate(false);
    await flushMicrotasks();

    expect(fakeInvoke.callsFor("midi_send")).toHaveLength(0);
  });
});
