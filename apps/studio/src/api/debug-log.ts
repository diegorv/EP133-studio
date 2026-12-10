// Trace of Studio commands, EP-133 Worker jobs and file-protocol traffic. It is on in dev mode or
// when a host sink exists. The Vite dev server writes each batch to apps/studio/logs/ep133-debug.log
// (see vite.config.ts); otherwise a host sink receives the batches. Tests and production builds with
// neither skip it.

/**
 * Host hook for debug batches. A host installs it as `globalThis.__ep133DebugSink` at any time,
 * before or after the Studio loads, and it is picked up on every call. Each invocation receives one
 * batch of lines built by `debugLine` (`<ISO time> [<source>] <message>`, no trailing newline); the
 * first batch starts with the `=== Studio loaded at <href>` line. The Studio calls it synchronously
 * and ignores its return value, so a sink doing async work must handle its own errors. It is a
 * page-scope hook: Worker scopes have no sink.
 */
export type DebugSink = (lines: string[]) => void;

const ENDPOINT = "/__ep133-debug-log";
const FLUSH_MS = 250;
const STRING_LIMIT = 160;

let pending: string[] = [];
let timer: ReturnType<typeof setTimeout> | undefined;
let sending: Promise<unknown> = Promise.resolve();
let started = false;

function hostSink(): DebugSink | undefined {
  const sink = (globalThis as { __ep133DebugSink?: unknown }).__ep133DebugSink;
  return typeof sink === "function" ? (sink as DebugSink) : undefined;
}

/** True in dev mode or when a host sink is installed; the sink can appear at any time. */
export function isDebugLogEnabled(): boolean {
  return import.meta.env.MODE === "development" || hostSink() !== undefined;
}

export function debugLine(source: string, message: string): string {
  return `${new Date().toISOString()} [${source}] ${message}`;
}

/** JSON for log lines, with binary data, files and long strings reduced to their size. */
export function summarize(value: unknown): string {
  return JSON.stringify(value, (_key, item: unknown) => {
    if (item instanceof Uint8Array) return `<${item.length} bytes>`;
    if (typeof Blob !== "undefined" && item instanceof Blob) return `<file ${item.size} bytes>`;
    if (typeof item === "string" && item.length > STRING_LIMIT) return `<${item.length} chars>`;
    return item;
  });
}

/** Queue lines built with debugLine, such as those the EP-133 Worker posts to the page. */
export function appendDebugLines(lines: string[]): void {
  if (!isDebugLogEnabled()) return;
  if (!started) {
    started = true;
    pending.push(debugLine("page", `=== Studio loaded at ${location.href}`));
  }
  pending.push(...lines);
  if (timer === undefined) timer = setTimeout(flush, FLUSH_MS);
}

export function debugLog(source: string, message: string): void {
  if (isDebugLogEnabled()) appendDebugLines([debugLine(source, message)]);
}

function flush(): void {
  timer = undefined;
  const batch = pending;
  pending = [];
  const sink = hostSink();
  if (sink) {
    try {
      sink(batch);
    } catch {
      // A host sink that throws drops this batch; the Studio must not break, and later batches
      // still reach the sink.
    }
    return;
  }
  const body = `${batch.join("\n")}\n`;
  // Chained so batches reach the file in order.
  sending = sending.then(() => fetch(ENDPOINT, { method: "POST", body })).catch(() => undefined);
}
