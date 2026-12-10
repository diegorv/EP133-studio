import type { Invoke, PortList, PortSource } from "./create-web-midi";

export interface PollPortSourceDeps {
  invoke: Invoke;
  timers: { setInterval(handler: () => void, ms: number): unknown };
}

const POLL_MS = 1000;

export function createPollPortSource({ invoke, timers }: PollPortSourceDeps): PortSource {
  let started = false;
  let apply: ((list: PortList) => void) | undefined;

  async function read(): Promise<void> {
    const list = (await invoke("midi_ports")) as PortList;
    apply?.(list);
  }

  return {
    async sync(nextApply) {
      apply = nextApply;
      await read();
      if (!started) {
        started = true;
        timers.setInterval(() => {
          void read().catch(() => {});
        }, POLL_MS);
      }
    },
  };
}
