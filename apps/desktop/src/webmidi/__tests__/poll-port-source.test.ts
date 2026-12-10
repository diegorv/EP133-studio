import { describe, expect, it } from "vitest";
import type { PortList } from "../create-web-midi";
import { createPollPortSource } from "../poll-port-source";
import { createFakeInvoke, createFakeTimers } from "./fakes";

const empty: PortList = { inputs: [], outputs: [] };

describe("createPollPortSource", () => {
  it("invokes midi_ports on every sync and starts one 1000 ms interval", async () => {
    const fakeInvoke = createFakeInvoke(() => empty);
    const fakeTimers = createFakeTimers();
    const source = createPollPortSource({ invoke: fakeInvoke.invoke, timers: fakeTimers.timers });
    const applied: PortList[] = [];

    await source.sync((list) => applied.push(list));
    expect(fakeInvoke.callsFor("midi_ports")).toHaveLength(1);
    expect(applied).toEqual([empty]);
    expect(fakeTimers.count).toBe(1);
    expect(fakeTimers.intervals[0]?.ms).toBe(1000);

    await source.sync((list) => applied.push(list));
    expect(fakeInvoke.callsFor("midi_ports")).toHaveLength(2);
    expect(fakeTimers.count).toBe(1);

    await fakeTimers.tick();
    expect(fakeInvoke.callsFor("midi_ports")).toHaveLength(3);
    expect(applied).toHaveLength(3);
  });

  it("ignores poll failures and keeps the interval alive", async () => {
    const fakeInvoke = createFakeInvoke(() => empty);
    const fakeTimers = createFakeTimers();
    const source = createPollPortSource({ invoke: fakeInvoke.invoke, timers: fakeTimers.timers });

    await source.sync(() => {});
    fakeInvoke.answer(() => {
      throw new Error("midi_ports failed");
    });

    await expect(fakeTimers.tick()).resolves.toBeUndefined();
    expect(fakeInvoke.callsFor("midi_ports")).toHaveLength(2);
  });
});
