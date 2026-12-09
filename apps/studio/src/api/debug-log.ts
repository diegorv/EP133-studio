// Dev-only trace of Studio commands, EP-133 Worker jobs and file-protocol traffic. The Vite dev
// server appends each batch to apps/studio/logs/ep133-debug.log (see vite.config.ts); tests and
// production builds skip it.

export const debugLogEnabled = import.meta.env.MODE === "development";

const ENDPOINT = "/__ep133-debug-log";
const FLUSH_MS = 250;
const STRING_LIMIT = 160;

let pending: string[] = [];
let timer: ReturnType<typeof setTimeout> | undefined;
let sending: Promise<unknown> = Promise.resolve();
let started = false;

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
  if (!debugLogEnabled) return;
  if (!started) {
    started = true;
    pending.push(debugLine("page", `=== Studio loaded at ${location.href}`));
  }
  pending.push(...lines);
  if (timer === undefined) timer = setTimeout(flush, FLUSH_MS);
}

export function debugLog(source: string, message: string): void {
  if (debugLogEnabled) appendDebugLines([debugLine(source, message)]);
}

function flush(): void {
  timer = undefined;
  const body = `${pending.join("\n")}\n`;
  pending = [];
  // Chained so batches reach the file in order.
  sending = sending.then(() => fetch(ENDPOINT, { method: "POST", body })).catch(() => undefined);
}
