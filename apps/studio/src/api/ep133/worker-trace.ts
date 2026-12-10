import { debugLine } from "../debug-log";
import type { WorkerMessage } from "./messages";

export interface WorkerTrace {
  trace(message: string): void;
  setEnabled(enabled: boolean): void;
  enabled(): boolean;
}

/**
 * Per-Worker debug switch. A Worker scope has no host sink, so the page tells each Worker at
 * connect whether logging is on. The flag starts off, so a Worker that never hears from the page
 * stays silent.
 */
export function createWorkerTrace(notify: (message: WorkerMessage) => void): WorkerTrace {
  let enabled = false;
  return {
    trace(message) {
      if (enabled) notify({ type: "log", line: debugLine("worker", message) });
    },
    setEnabled(value) {
      enabled = value;
    },
    enabled() {
      return enabled;
    },
  };
}
