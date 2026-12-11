// The page-side debug sink the Studio picks up from the `__ep133DebugSink` page global. It forwards
// each batch unchanged to 25's `log_lines` command and never lets a failure reach the Studio or
// become an unhandled rejection. No side effects at import or creation; the runtime invoke arrives
// as an argument.
import type { Invoke } from "./webmidi/create-web-midi";

export type DebugSink = (lines: string[]) => void;

export function createDebugSink(invoke: Invoke): DebugSink {
  return (lines) => {
    try {
      invoke("log_lines", { lines }).catch(() => undefined);
    } catch {
      // A synchronous throw means this batch is lost. Logging the failure through the same
      // command would take the same failing path again.
    }
  };
}

export function installDebugSink(target: object, invoke: Invoke): void {
  Object.defineProperty(target, "__ep133DebugSink", {
    value: createDebugSink(invoke),
    writable: true,
    configurable: true,
  });
}
