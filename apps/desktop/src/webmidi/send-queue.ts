import type { Invoke } from "./create-web-midi";
import { describeError } from "./ports";

type QueuedBase =
  | { id: string; bytes: number[]; timestamp: number | undefined }
  | { id: string; clear: true };

type QueuedMessage = QueuedBase & { gate?: Promise<void> };

export interface SendQueue {
  send(id: string, bytes: number[], timestamp?: number): void;
  clear(id: string): void;
}

export interface SendQueueDeps {
  invoke: Invoke;
  clock: { now(): number; timeOrigin: number };
  log(message: string): void;
  /** The native output open in flight for an id, if any. */
  pendingOpen?(id: string): Promise<void> | undefined;
}

// One queue for every output. Each batch is a single midi_send, and the next batch
// waits for it, so Rust sees messages in send()/clear() order and at most one
// midi_send is in flight.
export function createSendQueue({
  invoke,
  clock,
  log,
  pendingOpen,
}: SendQueueDeps): SendQueue {
  let queue: QueuedMessage[] = [];
  let pumping = false;

  const toMessage = (entry: QueuedMessage) =>
    "clear" in entry
      ? { id: entry.id, clear: true }
      : {
          id: entry.id,
          bytes: entry.bytes,
          atMs: entry.timestamp ? clock.timeOrigin + entry.timestamp : null,
        };

  const pump = async (): Promise<void> => {
    pumping = true;
    while (queue.length > 0) {
      // Rust fails midi_send for an id with no open connection, so every queued
      // message waits for its own id's open. Since the whole queue is one batch,
      // every output waits for the opens of the others too.
      const settled = new Set<Promise<void>>();
      for (;;) {
        for (const entry of queue) {
          if (!entry.gate) entry.gate = pendingOpen?.(entry.id);
        }
        const gate = queue.find((entry) => entry.gate && !settled.has(entry.gate))?.gate;
        if (!gate) break;
        settled.add(gate);
        const outcome = await gate.then(
          () => {
            for (const entry of queue) if (entry.gate === gate) entry.gate = undefined;
            return undefined;
          },
          (error: unknown) => ({ error }),
        );
        if (outcome) {
          // Drop only the messages that were waiting on this open. Messages queued
          // after the failure belong to a fresh open and must keep their place.
          const failedId = queue.find((entry) => entry.gate === gate)?.id;
          queue = queue.filter((entry) => entry.gate !== gate);
          if (failedId !== undefined) {
            log(`output open failed id=${failedId}: ${describeError(outcome.error)}`);
          }
        }
      }

      const batch = queue;
      queue = [];
      try {
        await invoke("midi_send", {
          messages: batch.map(toMessage),
          sentMs: clock.timeOrigin + clock.now(),
        });
      } catch (error) {
        log(`midi_send failed: ${String(error)}`);
      }
    }
    pumping = false;
  };

  const enqueue = (entry: QueuedBase): void => {
    queue.push({ ...entry, gate: pendingOpen?.(entry.id) });
    if (!pumping) void pump();
  };

  return {
    send(id, bytes, timestamp) {
      enqueue({ id, bytes, timestamp });
    },
    clear(id) {
      // Clearing is keyed by port id, not by output object, because Rust schedules
      // and clears per id: this drops queued timed messages for that id from every
      // access, page-side and in Rust. A close that is not the last for its id
      // invokes nothing, so a second access's scheduled messages keep playing.
      // Drop this output's not-yet-sent messages with a truthy timestamp; untimed
      // messages and other outputs' messages stay. A clear entry has no timestamp,
      // so it survives its own filter.
      queue = queue.filter((entry) => "clear" in entry || entry.id !== id || !entry.timestamp);
      enqueue({ id, clear: true });
    },
  };
}
