import { type GroupId, padToNote } from "@ep133/core/device";
import { appendDebugLines, debugLog, isDebugLogEnabled } from "./debug-log";
import type { BackupFile, DevicePad, Job, JobResult, PageMessage, WorkerMessage } from "./ep133/messages";
import { CommandError } from "./transport";

interface PendingJob {
  id: number;
  resolve: (result: JobResult) => void;
  reject: (error: unknown) => void;
  onProgress: (message: string, bytes?: { done: number; total: number }) => void;
}

type TimedMidiOutput = MIDIOutput & { clear?: () => void };

interface Session {
  worker: Worker;
  output: TimedMidiOutput;
  portName: string;
  pending?: PendingJob;
  note?: { off: number[]; until: number };
}

export interface BrowserTransportOptions {
  onMidiMessage?: (bytes: Uint8Array) => void;
  onUnexpectedFrames?: (report: { count: number; windowMs: number }) => void;
}

const EP133 = /ep[\s–-]*133|k\.o|ko[\s-]*ii/i;

export function midiAccessError(reason: unknown): CommandError {
  if ((reason as { name?: unknown } | null)?.name === "NotAllowedError") {
    return new CommandError(
      "MIDI SysEx permission is required. Allow it in Chrome’s site settings and retry.",
    );
  }
  return new CommandError(String(reason));
}

export class BrowserTransport {
  readonly mode = "browser";
  private attempt?: AbortController;
  private closing?: Promise<void>;
  private session?: Session;
  private nextId = 0;

  constructor(
    private readonly onDisconnect: (reason: string) => void,
    private readonly options?: BrowserTransportOptions,
  ) {}

  async connect(): Promise<void> {
    if (!window.isSecureContext || !navigator.requestMIDIAccess || !navigator.locks) {
      throw new CommandError("Open Studio in Chrome on localhost or HTTPS to connect over Web MIDI.");
    }
    if (this.attempt?.signal.aborted && this.closing) {
      await this.closing.catch(() => {});
    }
    if (this.attempt) throw new CommandError("Wait for the previous MIDI session to finish closing.");
    const attempt = new AbortController();
    this.attempt = attempt;
    try {
      const access = await navigator.requestMIDIAccess({ sysex: true }).catch((reason: unknown) => {
        throw midiAccessError(reason);
      });
      attempt.signal.throwIfAborted();
      const inputs = [...access.inputs.values()].filter(
        (port) => port.state === "connected" && EP133.test(port.name ?? ""),
      );
      const outputs = [...access.outputs.values()].filter(
        (port) => port.state === "connected" && EP133.test(port.name ?? ""),
      );
      if (inputs.length > 1 || outputs.length > 1) throw new CommandError("Connect one EP-133 at a time.");
      const [input] = inputs;
      const [output] = outputs;
      if (!input || !output)
        throw new CommandError("No EP-133 MIDI port pair found. Check USB and power, then retry.");

      await new Promise<void>((resolve, reject) => {
        const closing = navigator.locks
          .request("ep133-file-session", { ifAvailable: true }, async (lock) => {
            if (!lock) throw new CommandError("Another Studio tab is using the EP-133.");
            attempt.signal.throwIfAborted();
            try {
              const ports = await Promise.allSettled([input.open(), output.open()]);
              const failed = ports.find((port) => port.status === "rejected");
              if (failed) throw failed.reason;
              attempt.signal.throwIfAborted();
              if (input.state !== "connected" || output.state !== "connected") {
                throw new CommandError("The EP-133 disconnected while opening its MIDI ports.");
              }

              const worker = new Worker(new URL("./ep133/worker.ts", import.meta.url), {
                type: "module",
              });
              worker.postMessage({ type: "debug", enabled: isDebugLogEnabled() } satisfies PageMessage);
              const session: Session = {
                worker,
                output,
                portName: output.name ?? "EP-133",
              };
              const onFrame = ({ data }: MIDIMessageEvent) => {
                if (this.session !== session || !data || data.length === 0) return;
                const bytes = new Uint8Array(data);
                this.options?.onMidiMessage?.(bytes);
                if (bytes[0] === 0xf0) {
                  worker.postMessage({ type: "frame", bytes } satisfies PageMessage, [bytes.buffer]);
                }
              };
              const onPortChange = () => {
                if (input.state !== "connected" || output.state !== "connected")
                  this.disconnect("The EP-133 disconnected.");
              };
              const onFreeze = () =>
                this.disconnect("The page was frozen. Reconnect the EP-133 to continue.");
              const onPageHide = () => this.disconnect();
              worker.onmessage = ({ data }: MessageEvent<WorkerMessage>) =>
                this.handleMessage(session, output, data);
              const onWorkerError = () =>
                this.disconnect("The EP-133 Worker stopped. Reconnect and try again.");
              worker.onerror = onWorkerError;
              worker.onmessageerror = onWorkerError;
              input.addEventListener("midimessage", onFrame);
              access.addEventListener("statechange", onPortChange);
              document.addEventListener("freeze", onFreeze);
              window.addEventListener("pagehide", onPageHide);
              this.session = session;
              resolve();
              await new Promise<void>((done) =>
                attempt.signal.addEventListener("abort", () => done(), { once: true }),
              );
              input.removeEventListener("midimessage", onFrame);
              access.removeEventListener("statechange", onPortChange);
              document.removeEventListener("freeze", onFreeze);
              window.removeEventListener("pagehide", onPageHide);
            } finally {
              await Promise.allSettled([input.close(), output.close()]);
            }
          })
          .then(
            () => {
              if (this.attempt === attempt) this.attempt = undefined;
              if (this.closing === closing) this.closing = undefined;
            },
            (error: unknown) => {
              if (this.attempt === attempt) this.attempt = undefined;
              if (this.closing === closing) this.closing = undefined;
              reject(error);
            },
          );
        this.closing = closing;
      });
    } catch (error) {
      if (this.attempt === attempt) this.attempt = undefined;
      throw error;
    }
  }

  async close(reason = "Disconnected from the EP-133."): Promise<void> {
    const closing = this.closing;
    this.disconnect(reason);
    if (closing) {
      await closing.catch(() => {});
    }
  }

  disconnect(reason = "Disconnected from the EP-133."): void {
    const session = this.session;
    this.session = undefined;
    if (session) debugLog("device", `disconnect: ${reason}`);
    const error = new CommandError(reason);
    this.attempt?.abort(error);
    if (session) {
      if (session.note && session.note.until > performance.now()) {
        try {
          session.output.clear?.();
          session.output.send(session.note.off);
        } catch {
          // The MIDI port can already be unavailable after a physical disconnect.
        }
      }
      session.worker.terminate();
      session.pending?.reject(error);
      this.onDisconnect(reason);
    }
  }

  isConnected(): boolean {
    return Boolean(this.session);
  }

  portName(): string | null {
    return this.session?.portName ?? null;
  }

  sendMidi(bytes: number[], timestampMs?: number): void {
    const output = this.session?.output;
    if (!output) return;
    try {
      output.send(bytes, timestampMs);
    } catch {
      // Ignore send failure when physical port disconnects mid-stream.
    }
  }

  clearMidi(): void {
    try {
      this.session?.output.clear?.();
    } catch {
      // Ignore drivers without clear().
    }
  }

  readSamples(onProgress: PendingJob["onProgress"]) {
    return this.run({ kind: "directory", metadata: true }, onProgress);
  }

  readSampleDirectory(onProgress: PendingJob["onProgress"]) {
    return this.run({ kind: "directory", metadata: false }, onProgress);
  }

  readPadGroup(group: GroupId, onProgress: PendingJob["onProgress"]) {
    return this.run({ kind: "pad-group", group }, onProgress);
  }

  assignPad(project: number, before: DevicePad, slot: number, onProgress: PendingJob["onProgress"]) {
    return this.run({ kind: "assign-pad", project, before, slot }, onProgress);
  }

  playSample(slot: number, onProgress: PendingJob["onProgress"]) {
    return this.run({ kind: "play-sample", slot }, onProgress);
  }

  readSample(slot: number, onProgress: PendingJob["onProgress"]) {
    return this.run({ kind: "read-sample", slot }, onProgress);
  }

  deleteSample(slot: number, onProgress: PendingJob["onProgress"]) {
    return this.run({ kind: "delete-sample", slot }, onProgress);
  }

  readSampleNames(slots: number[], onProgress: PendingJob["onProgress"]) {
    return this.run({ kind: "sample-names", slots }, onProgress);
  }

  renameSample(slot: number, name: string, expectedName: string, onProgress: PendingJob["onProgress"]) {
    return this.run({ kind: "rename-sample", slot, name, expectedName }, onProgress);
  }

  openProject(project: number, onProgress: PendingJob["onProgress"]) {
    return this.run({ kind: "open-project", project }, onProgress);
  }

  async playPad(project: number, before: DevicePad, channel: number): Promise<void> {
    const note = padToNote(before.label);
    if (note < 0 || !Number.isInteger(channel) || channel < 1 || channel > 16) {
      throw new CommandError("Choose a pad and a MIDI channel from 1 to 16.");
    }
    const session = this.session;
    if (!session) throw new CommandError("Connect the EP-133 first.");
    if (session.note && session.note.until > performance.now()) {
      throw new CommandError("Wait for the previous pad hit to finish.");
    }
    await this.run({ kind: "play-pad", project, before }, () => {});
    const channelIndex = channel - 1;
    const off = [0x80 | channelIndex, note, 0];
    const until = performance.now() + 180;
    session.note = { off, until };
    try {
      session.output.send([0x90 | channelIndex, note, 100]);
      session.output.send(off, until);
    } catch {
      this.disconnect("Could not play the pad over MIDI. Reconnect and try again.");
      throw new CommandError("Could not play the pad over MIDI. Reconnect and try again.");
    }
  }

  verifyBackup(files: BackupFile[], onProgress: PendingJob["onProgress"]) {
    return this.run({ kind: "backup", files }, onProgress);
  }

  captureBackup(seed: BackupFile[], onProgress: PendingJob["onProgress"]) {
    return this.run({ kind: "capture-backup", seed }, onProgress);
  }

  protectSavedBackup(token: string, onProgress: PendingJob["onProgress"]) {
    return this.run({ kind: "protect-backup", token }, onProgress);
  }

  uploadSample(
    slot: number,
    name: string,
    wav: Uint8Array<ArrayBuffer>,
    onProgress: PendingJob["onProgress"],
  ) {
    return this.run({ kind: "upload", slot, name, wav }, onProgress, [wav.buffer]);
  }

  uploadPcm(
    slot: number,
    name: string,
    pcm: Uint8Array<ArrayBuffer>,
    channels: number,
    settings: Record<string, unknown>,
    onProgress: PendingJob["onProgress"],
  ) {
    return this.run({ kind: "upload", slot, name, pcm, channels, settings }, onProgress, [pcm.buffer]);
  }

  private async run<K extends Job>(
    job: K,
    onProgress: PendingJob["onProgress"],
    transfer: Transferable[] = [],
  ): Promise<Extract<JobResult, { kind: K["kind"] }>> {
    const session = this.session;
    if (!session) throw new CommandError("Connect the EP-133 first.");
    if (session.pending) throw new CommandError("A device operation is already running.");
    const id = ++this.nextId;
    const result = await new Promise<JobResult>((resolve, reject) => {
      session.pending = { id, resolve, reject, onProgress };
      try {
        session.worker.postMessage({ type: "run", id, job } satisfies PageMessage, transfer);
      } catch (error) {
        session.pending = undefined;
        reject(error);
      }
    });
    if (this.session !== session) throw new CommandError("The MIDI session ended.");
    if (result.kind !== job.kind) throw new CommandError("Unexpected response from the EP-133 Worker.");
    return result as Extract<JobResult, { kind: K["kind"] }>;
  }

  private handleMessage(session: Session, output: MIDIOutput, data: WorkerMessage): void {
    if (data.type === "log") {
      appendDebugLines([data.line]);
      return;
    }
    if (data.type === "unexpected-frames") {
      // A terminated Worker can still deliver a message queued before terminate().
      if (this.session === session)
        this.options?.onUnexpectedFrames?.({ count: data.count, windowMs: data.windowMs });
      return;
    }
    const pending = session.pending;
    if (this.session !== session || !pending) return;
    if (data.type === "send") {
      try {
        output.send(data.bytes);
      } catch {
        this.disconnect("Could not send MIDI to the EP-133. Reconnect and try again.");
      }
      return;
    }
    if (data.type === "progress") {
      pending.onProgress(data.message, data.bytes);
      return;
    }
    if (data.id !== pending.id) return;
    session.pending = undefined;
    if (data.type === "done") pending.resolve(data.result);
    else pending.reject(new CommandError(data.message));
  }
}
