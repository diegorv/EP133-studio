import type { Invoke } from "./create-web-midi";

type QueuedMessage =
  | { id: string; bytes: number[]; timestamp: number | undefined }
  | { id: string; clear: true };

export interface SendQueue {
  send(id: string, bytes: number[], timestamp?: number): void;
  clear(id: string): void;
}

export interface SendQueueDeps {
  invoke: Invoke;
  clock: { now(): number; timeOrigin: number };
  log(message: string): void;
}

// One queue for every output. Each batch is a single midi_send, and the next batch
// waits for it, so Rust sees messages in send()/clear() order and at most one
// midi_send is in flight.
export function createSendQueue({ invoke, clock, log }: SendQueueDeps): SendQueue {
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

  const enqueue = (entry: QueuedMessage): void => {
    queue.push(entry);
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
