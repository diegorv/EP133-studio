import type { ClockOffset } from "./clock-offset";
import type { Invoke, PortFailure } from "./create-web-midi";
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
  clock: { now(): number };
  offset: ClockOffset;
  log(message: string): void;
  /** The native output open in flight for an id, if any. */
  pendingOpen?(id: string): Promise<void> | undefined;
  /** Called for each valid failure record, after its log line. */
  onSendFailure?(failure: PortFailure): void;
}

const isFailureKind = (kind: unknown): kind is PortFailure["kind"] =>
  kind === "send" || kind === "notOpen";

// The receipt comes through `invoke`, which returns `unknown`: a result without a `failures`
// array of records is not one this page understands. Checking the whole array keeps a
// half-valid receipt from marking a port on a field the page cannot read.
function readFailures(receipt: unknown): PortFailure[] | undefined {
  if (typeof receipt !== "object" || receipt === null) return undefined;
  const { failures } = receipt as { failures?: unknown };
  if (!Array.isArray(failures)) return undefined;
  const records: PortFailure[] = [];
  for (const value of failures) {
    if (typeof value !== "object" || value === null) return undefined;
    const { id, kind, error, count } = value as Record<string, unknown>;
    if (typeof id !== "string" || !isFailureKind(kind)) return undefined;
    if (typeof error !== "string" || typeof count !== "number") return undefined;
    records.push({ id, kind, error, count });
  }
  return records;
}

// One queue for every output. Each batch is a single midi_send, and the next batch
// waits for it, so Rust sees messages in send()/clear() order and at most one
// midi_send is in flight.
export function createSendQueue({
  invoke,
  clock,
  offset,
  log,
  pendingOpen,
  onSendFailure,
}: SendQueueDeps): SendQueue {
  let queue: QueuedMessage[] = [];
  let pumping = false;

  const toMessage = (entry: QueuedMessage, offsetUs: number) =>
    "clear" in entry
      ? { id: entry.id, clear: true }
      : {
          id: entry.id,
          bytes: entry.bytes,
          // A scheduled time is the page's monotonic clock, moved onto Rust's; an untimed
          // message has none, and 0 is an untimed message too (the Studio sends it that way).
          deadlineUs: entry.timestamp ? entry.timestamp * 1000 + offsetUs : null,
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

      // Taken before the estimate is awaited, so a clear() that arrives meanwhile queues
      // behind this batch instead of cancelling messages that are already on their way.
      const batch = queue;
      queue = [];
      // A deadline needs the offset between the two clocks, so a batch waits for the
      // estimate a first requestMIDIAccess (or a contradicting receipt) started.
      if (!(await offset.ensure())) continue;
      const offsetUs = offset.current();
      // The read that maps sentUs is also this round trip's t0 for the discrepancy check.
      const t0 = clock.now();
      try {
        const receipt = (await invoke("midi_send", {
          messages: batch.map((entry) => toMessage(entry, offsetUs)),
          sentUs: t0 * 1000 + offsetUs,
        })) as { nowUs?: unknown } | undefined;
        if (typeof receipt?.nowUs === "number") offset.sample(t0, clock.now(), receipt.nowUs);
        const failures = readFailures(receipt);
        if (!failures) {
          log("midi_send returned an unexpected result");
        } else {
          // One line per record, then the mark: a `send` failure is evidence the port died.
          for (const failure of failures) {
            log(
              `output send failed id=${failure.id} kind=${failure.kind} ` +
                `count=${failure.count}: ${failure.error}`,
            );
            onSendFailure?.(failure);
          }
        }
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
