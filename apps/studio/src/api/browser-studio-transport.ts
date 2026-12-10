import { GROUPS, type GroupId, noteName } from "@ep133/core/device";
import { saveAsset } from "@/components/ui/download";
import { BrowserTransport, type BrowserTransportOptions, midiAccessError } from "./browser-transport";
import { debugLog, isDebugLogEnabled, summarize } from "./debug-log";
import { backupRoot } from "./ep133/backup-filename";
import type { DevicePad, JobResult, Sound } from "./ep133/messages";
import { sampleWavFilename } from "./sample-filename";
import {
  CommandError,
  type CommandError as CommandErrorType,
  type SampleReadOptions,
  type ScoreFormat,
  type StudioTransport,
} from "./transport";
import type {
  ActivityEntry,
  BackupStatus,
  BouncePlan,
  CheckPatternResult,
  CommandMap,
  CommandName,
  ConnectionState,
  DesignLibrary,
  DesignLibraryEntry,
  DesignPreview,
  DesignSchema,
  DeviceSound,
  FullState,
  KitItem,
  KitState,
  KitStatus,
  LibraryState,
  NotationIssue,
  PadChangeResponse,
  PadSetParams,
  PadSettings,
  PadsResponse,
  PlaybackInfo,
  PlaybackPass,
  SampleDirectory,
  SampleDirectoryEntry,
  SamplesListing,
  SoundDesign,
  SourceAudio,
  SourceInfo,
  StudioEvent,
  UploadResult,
} from "./types";

const LIBRARY_STORAGE_KEY = "ep133.browser.library.v1";
const DESIGNS_STORAGE_KEY = "ep133.browser.designs.v1";
// Sample names live in each slot's metadata, which is too slow to read with every listing.
const SAMPLE_NAMES_STORAGE_KEY = "ep133.browser.sample-names.v1";
const SAMPLE_NAME_BATCH = 16;
const SIMULATOR_PORT = "Browser simulator";
const EP133_PORT_PATTERN = /ep[\s–-]*133|k\.o|ko[\s-]*ii|teenage/i;
const MAX_ACTIVITY = 80;
const LOOKAHEAD_MS = 100;
const SCHEDULER_TICK_MS = 20;

interface WasmTimedEvent {
  seconds: number;
  kind: "note_on" | "note_off";
  note: number;
  velocity: number;
  channel: number;
}

interface CompiledPlay {
  label: string;
  info: PlaybackInfo;
  events: WasmTimedEvent[];
  duration: number;
  message: string;
}

interface WasmAuditionResult {
  notes: Array<{ channel: number; note: number; velocity: number }>;
  message: string;
}

export interface WasmStudioInstance {
  snapshot_json(): string;
  library_json(): string;
  kit_json(): string;
  check(text: string): string;
  arrangement(text: string, bpm_json?: string): string;
  compile_play(what: string, repeat: number, bpm_json: string | undefined, channel: number): string;
  audition(
    sound: string,
    velocity: number,
    note_name_arg: string | undefined,
    default_channel: number,
  ): string;
  save_pattern(name: string, text: string, saved_at: string): string;
  save_song(name: string, arrangement: string, bpm_json: string | undefined, saved_at: string): string;
  delete_entry(name: string): string;
  set_alias(name: string, target: string): string;
  remove_alias(name: string): string;
  export_midi_for(what: string, bpm_json: string | undefined, channel: number): Uint8Array;
  export_musicxml_for(what: string): string;
  source_list_json?: () => string;
  source_add?: (wav_bytes: Uint8Array, name: string, origin: string, created: string) => string;
  source_get?: (id: string, edits_json?: string) => string;
  source_save_edit?: (id: string, edits_json: string, name: string | undefined, created: string) => string;
  source_chop?: (
    id: string,
    edits_json: string | undefined,
    starts_json: string | undefined,
    slices: number | undefined,
    sensitivity: number,
    created: string,
  ) => string;
  source_rename?: (id: string, name: string) => string;
  source_delete?: (id: string) => void;
  source_design?: (id: string, name?: string) => string;
  source_prepare_upload?: (id: string, playmode: string, root_json: string, loop_mode: string) => string;
  bounce_plan?: (what: string) => string;
  bounce_save?: (
    wav_bytes: Uint8Array,
    name: string,
    bars: number,
    bpm: number,
    latency: number,
    created: string,
  ) => string;
  bounce_prepare_upload?: (id: string) => string;
  preview_design?: (design_json: string) => string;
}

export interface WasmStudioModule {
  WasmStudio: new (snapshot_json?: string) => WasmStudioInstance;
  design_schema(): string;
  design_new(): string;
  design_preset(name: string): string;
  design_preview(design_json: string): string;
  design_vary(
    design_json: string,
    amount: number,
    locks_json: string,
    count: number,
    seed: bigint | undefined,
    entropy_bytes: Uint8Array,
  ): string;
  design_morph(a_json: string, b_json: string, t: number): string;
  make_kit(style: string): string;
}

export interface HardwareDeviceTransport {
  connect(): Promise<void>;
  disconnect(reason?: string): void;
  close?(reason?: string): Promise<void>;
  isConnected(): boolean;
  portName(): string | null;
  sendMidi(bytes: number[], timestampMs?: number): void;
  clearMidi(): void;
  readSamples(onProgress: (message: string) => void): Promise<Extract<JobResult, { kind: "directory" }>>;
  readSampleDirectory(
    onProgress: (message: string) => void,
  ): Promise<Extract<JobResult, { kind: "directory" }>>;
  readPadGroup(
    group: GroupId,
    onProgress: (message: string) => void,
  ): Promise<Extract<JobResult, { kind: "pad-group" }>>;
  assignPad(
    project: number,
    before: DevicePad,
    slot: number,
    onProgress: (message: string) => void,
  ): Promise<Extract<JobResult, { kind: "assign-pad" }>>;
  openProject(
    project: number,
    onProgress: (message: string) => void,
  ): Promise<Extract<JobResult, { kind: "open-project" }>>;
  playSample(
    slot: number,
    onProgress: (message: string) => void,
  ): Promise<Extract<JobResult, { kind: "play-sample" }>>;
  captureBackup(
    seed: [],
    onProgress: (message: string) => void,
  ): Promise<Extract<JobResult, { kind: "capture-backup" }>>;
  protectSavedBackup(
    token: string,
    onProgress: (message: string) => void,
  ): Promise<Extract<JobResult, { kind: "protect-backup" }>>;
  uploadSample(
    slot: number,
    name: string,
    wav: Uint8Array<ArrayBuffer>,
    onProgress: (message: string) => void,
  ): Promise<Extract<JobResult, { kind: "upload" }>>;
  uploadPcm(
    slot: number,
    name: string,
    pcm: Uint8Array<ArrayBuffer>,
    channels: number,
    settings: Record<string, unknown>,
    onProgress: (message: string, bytes?: { done: number; total: number }) => void,
  ): Promise<Extract<JobResult, { kind: "upload" }>>;
  readSample(
    slot: number,
    onProgress: (message: string) => void,
  ): Promise<Extract<JobResult, { kind: "read-sample" }>>;
  deleteSample(
    slot: number,
    onProgress: (message: string) => void,
  ): Promise<Extract<JobResult, { kind: "delete-sample" }>>;
  renameSample(
    slot: number,
    name: string,
    expectedName: string,
    onProgress: (message: string) => void,
  ): Promise<Extract<JobResult, { kind: "rename-sample" }>>;
  readSampleNames(
    slots: number[],
    onProgress: (message: string) => void,
  ): Promise<Extract<JobResult, { kind: "sample-names" }>>;
}

export interface BrowserStudioOptions {
  loadWasm?: () => Promise<WasmStudioModule>;
  storage?: Pick<Storage, "getItem" | "setItem"> | null;
  createHardwareTransport?: (
    onDisconnect: (reason: string) => void,
    options?: BrowserTransportOptions,
  ) => HardwareDeviceTransport;
}

interface StoredDesigns {
  designs: Record<string, { design: SoundDesign; saved: string | null }>;
}

function nowSeconds(): number {
  return Date.now() / 1000;
}

function defaultStorage(): Pick<Storage, "getItem" | "setItem"> | null {
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null;
  }
}

function readJson<T>(storage: Pick<Storage, "getItem"> | null, key: string): T | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function writeStorage(storage: Pick<Storage, "setItem"> | null, key: string, value: string): void {
  if (!storage) return;
  try {
    storage.setItem(key, value);
  } catch {
    // Ignore storage quota errors in private browsing.
  }
}

function parseError(err: unknown): CommandErrorType {
  if (err instanceof CommandError) return err;
  const raw = err instanceof Error ? err.message : String(err);
  try {
    const parsed = JSON.parse(raw) as { error?: unknown; issues?: unknown };
    if (typeof parsed.error === "string") {
      const issues = Array.isArray(parsed.issues) ? (parsed.issues as NotationIssue[]) : undefined;
      return new CommandError(parsed.error, issues);
    }
  } catch {
    // Not structured JSON; fall through to plain message.
  }
  return new CommandError(raw);
}

function requireString(body: Record<string, unknown>, key: string): string {
  const value = body[key];
  if (typeof value !== "string" || value.length === 0) {
    throw new CommandError(`'${key}' is required`);
  }
  return value;
}

function optionalBpmJson(value: unknown): string | undefined {
  return value === undefined || value === null ? undefined : JSON.stringify(value);
}

function base64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(base64);
  const buffer = new ArrayBuffer(binary.length);
  const out = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function randomEntropy32(): Uint8Array {
  const bytes = new Uint8Array(32);
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return bytes;
}

function toDeviceSound(sound: Sound): DeviceSound {
  const channels =
    typeof sound.metadata.channels === "number" && sound.metadata.channels > 0 ? sound.metadata.channels : 1;
  const samplerate =
    typeof sound.metadata.samplerate === "number" && sound.metadata.samplerate > 0
      ? sound.metadata.samplerate
      : 46875;
  const seconds = sound.bytes / (2 * channels * samplerate);
  const rawRoot = sound.metadata["sound.rootnote"];
  const root =
    typeof rawRoot === "number" && rawRoot >= 0 && rawRoot <= 127 ? noteName(Math.trunc(rawRoot)) : null;
  const rawMode = sound.metadata["sound.playmode"];
  const playmode = typeof rawMode === "string" ? rawMode : null;
  return {
    slot: sound.slot,
    name: sound.name,
    bytes: sound.bytes,
    seconds,
    channels,
    samplerate,
    root,
    playmode,
    crc: sound.crc,
    ours: false,
  };
}

function toDirectoryEntry(sound: Sound): SampleDirectoryEntry {
  return {
    slot: sound.slot,
    name: sound.name,
    bytes: sound.bytes,
    ours: false,
    ...(sound.crc !== null ? { crc: sound.crc } : {}),
  };
}

function toPadSettings(pad: DevicePad, soundsBySlot: Map<number, DeviceSound>): PadSettings {
  const matched = pad.slot ? soundsBySlot.get(pad.slot) : undefined;
  return {
    pad: pad.label,
    sound: pad.slot,
    name: matched?.name ?? null,
    channel: null,
    mode: null,
    level: null,
    attack: null,
    release: null,
    pan: null,
    trim_start: pad.trimStart,
    trim_end: pad.trimEnd,
  };
}

class ClockTracker {
  private ticks: number[] = [];
  private playing = false;
  private lastBpm: number | null = null;
  private lastEmitMs = 0;

  handle(nowMs: number, statusByte: number): { playing: boolean; bpm: number | null } | null {
    if (statusByte === 0xfa || statusByte === 0xfb) {
      this.playing = true;
      this.ticks = [];
      this.lastBpm = null;
      this.lastEmitMs = nowMs;
      return { playing: true, bpm: null };
    }
    if (statusByte === 0xfc) {
      this.playing = false;
      this.ticks = [];
      this.lastBpm = null;
      this.lastEmitMs = nowMs;
      return { playing: false, bpm: null };
    }
    if (statusByte === 0xf8) {
      const prev = this.ticks.at(-1);
      if (prev !== undefined && nowMs - prev > 1500) {
        this.ticks = [];
      }
      this.ticks.push(nowMs);
      while (this.ticks.length > 24) this.ticks.shift();
      if (this.ticks.length < 6) return null;
      const spanMs = nowMs - (this.ticks[0] ?? nowMs);
      if (spanMs <= 0) return null;
      const rawBpm = ((this.ticks.length - 1) * 60_000) / (24 * spanMs);
      if (rawBpm < 20 || rawBpm > 300) return null;
      const bpm = Math.round(rawBpm * 10) / 10;
      const changed = this.lastBpm === null || Math.abs(this.lastBpm - bpm) >= 0.4;
      const elapsed = this.lastBpm === null || nowMs - this.lastEmitMs >= 250;
      if (changed && elapsed) {
        this.lastBpm = bpm;
        this.lastEmitMs = nowMs;
        return { playing: this.playing, bpm };
      }
    }
    return null;
  }
}

async function defaultLoadWasm(): Promise<WasmStudioModule> {
  const mod = await import("./ep133/generated/koii_wasm.js");
  await mod.default();
  return mod as unknown as WasmStudioModule;
}

export function createBrowserStudioTransport(options: BrowserStudioOptions = {}): StudioTransport {
  const loadWasm = options.loadWasm ?? defaultLoadWasm;
  const storage = options.storage === undefined ? defaultStorage() : options.storage;
  const makeHardware =
    options.createHardwareTransport ?? ((onDisconnect, opts) => new BrowserTransport(onDisconnect, opts));

  let wasmModPromise: Promise<{ mod: WasmStudioModule; studio: WasmStudioInstance }> | null = null;
  const listeners = new Set<{ onEvent: (e: StudioEvent) => void; onStatus: (online: boolean) => void }>();
  const activityLog: ActivityEntry[] = [];

  let connection: ConnectionState = {
    connected: true,
    port: SIMULATOR_PORT,
    channel: 1,
    simulated: true,
    listening: false,
  };
  let discoveredPorts: string[] = [];
  let midiAccess: MIDIAccess | null = null;
  let midiInput: MIDIInput | null = null;
  let midiOutput: (MIDIOutput & { clear?: () => void }) | null = null;
  let hardwareTransport: HardwareDeviceTransport | null = null;
  let closingIntentionally = false;
  let connectQueue: Promise<void> = Promise.resolve();
  let hardwareQueue: Promise<void> = Promise.resolve();
  const clockTracker = new ClockTracker();

  let cachedListing: SamplesListing | null = null;
  let cachedDirectory: SampleDirectory | null = null;
  // A name stays valid while the slot holds a sound of the same size.
  const sampleNames: Record<string, { bytes: number; name: string }> =
    readJson(storage, SAMPLE_NAMES_STORAGE_KEY) ?? {};
  const unnamedSlots = new Set<number>();
  let namingHardware: HardwareDeviceTransport | null = null;
  const cachedSoundsBySlot = new Map<number, DeviceSound>();
  const cachedPads = new Map<string, DevicePad>();
  let activeProject: number | null = null;
  let backupStatus: BackupStatus = { running: false };
  let backupController: AbortController | null = null;
  let kitStatus: KitStatus = { running: false };

  const storedDesigns: StoredDesigns = readJson<StoredDesigns>(storage, DESIGNS_STORAGE_KEY) ?? {
    designs: {},
  };

  interface PlayRequest {
    compiled: CompiledPlay;
    loop: boolean;
    repeat: number;
  }

  let activePass: PlaybackPass | null = null;
  let activePlay: PlayRequest | null = null;
  let pendingPlay: PlayRequest | null = null;
  let passTimer: ReturnType<typeof setInterval> | null = null;
  let passStartPerfMs = 0;
  let eventCursor = 0;
  let passNumber = 0;
  const activeNotes = new Set<string>();
  const auditionTimers = new Set<ReturnType<typeof setTimeout>>();

  function emit(event: StudioEvent): void {
    for (const sub of listeners) {
      sub.onEvent(event);
    }
  }

  function clearDeviceCaches(): void {
    cachedListing = null;
    cachedDirectory = null;
    cachedSoundsBySlot.clear();
    cachedPads.clear();
    activeProject = null;
    backupStatus = { running: false };
    backupController = null;
    kitStatus = { running: false };
    hardwareQueue = Promise.resolve();
  }

  function recordActivity(
    action: string,
    args: Record<string, unknown>,
    result: string | null,
    error: string | null,
  ): void {
    const entry: ActivityEntry = {
      type: "activity",
      time: nowSeconds(),
      source: "browser",
      action,
      arguments: args,
      result: result ? (result.split("\n")[0] ?? result) : null,
      error,
    };
    activityLog.push(entry);
    if (activityLog.length > MAX_ACTIVITY) {
      activityLog.splice(0, activityLog.length - MAX_ACTIVITY);
    }
    emit(entry);
  }

  async function ensureWasm(): Promise<{ mod: WasmStudioModule; studio: WasmStudioInstance }> {
    if (!wasmModPromise) {
      wasmModPromise = loadWasm().then((mod) => {
        const savedSnapshot = storage?.getItem(LIBRARY_STORAGE_KEY) ?? undefined;
        let studio: WasmStudioInstance;
        try {
          studio = new mod.WasmStudio(savedSnapshot);
        } catch {
          studio = new mod.WasmStudio();
        }
        return { mod, studio };
      });
    }
    return wasmModPromise;
  }

  function persistLibrary(studio: WasmStudioInstance): void {
    try {
      writeStorage(storage, LIBRARY_STORAGE_KEY, studio.snapshot_json());
    } catch {
      // Ignore serialization failures.
    }
  }

  function persistDesigns(): void {
    writeStorage(storage, DESIGNS_STORAGE_KEY, JSON.stringify(storedDesigns));
  }

  function handleIncomingMidiBytes(bytes: Uint8Array): void {
    if (bytes.length === 0) return;
    const first = bytes[0] ?? 0;
    if (bytes.length === 1 && (first === 0xf8 || first === 0xfa || first === 0xfb || first === 0xfc)) {
      const clock = clockTracker.handle(performance.now(), first);
      if (clock) {
        emit({ type: "device_transport", time: nowSeconds(), ...clock });
      }
      return;
    }
    if (bytes.length >= 3) {
      const cmd = first & 0xf0;
      if (cmd === 0x80 || cmd === 0x90) {
        const ch = (first & 0x0f) + 1;
        const note = bytes[1] ?? 0;
        const velocity = bytes[2] ?? 0;
        const on = cmd === 0x90 && velocity > 0;
        emit({ type: "device_note", time: nowSeconds(), on, note, channel: ch, velocity });
      }
    }
  }

  function sendMidi(bytes: number[], timestampMs?: number): void {
    if (connection.simulated) return;
    if (hardwareTransport?.isConnected()) {
      hardwareTransport.sendMidi(bytes, timestampMs);
      return;
    }
    if (!midiOutput) return;
    try {
      midiOutput.send(bytes, timestampMs);
    } catch {
      // Device might have been unplugged.
    }
  }

  function releaseActiveNotes(): void {
    for (const key of activeNotes) {
      const [chStr, noteStr] = key.split(":");
      const ch = Number(chStr);
      const note = Number(noteStr);
      sendMidi([0x80 | ch, note, 0]);
      emit({ type: "note", time: nowSeconds(), on: false, note, channel: ch + 1, velocity: 0 });
    }
    activeNotes.clear();
  }

  function clearScheduler(): void {
    if (passTimer !== null) {
      clearInterval(passTimer);
      passTimer = null;
    }
    if (hardwareTransport?.isConnected()) {
      hardwareTransport.clearMidi();
    } else {
      try {
        midiOutput?.clear?.();
      } catch {
        // Ignore drivers without clear().
      }
    }
    releaseActiveNotes();
  }

  function stopPlayback(silent = false): string {
    const wasPlaying = activePass !== null || activePlay !== null;
    clearScheduler();
    activePass = null;
    activePlay = null;
    pendingPlay = null;
    if (wasPlaying && !silent) {
      emit({ type: "stopped", time: nowSeconds() });
    }
    return wasPlaying ? "stopped" : "nothing was playing";
  }

  function beginPass(request: PlayRequest, startPerfMs: number): void {
    passNumber += 1;
    passStartPerfMs = startPerfMs;
    eventCursor = 0;
    activePlay = request;
    activePass = {
      type: "pass",
      time: nowSeconds(),
      label: request.compiled.label,
      started_at: Date.now() / 1000,
      duration: request.compiled.duration,
      loop: request.loop,
      number: passNumber,
      info: request.compiled.info,
    };
    emit(activePass);
  }

  function tickScheduler(): void {
    if (!activePlay || !activePass) return;
    const nowPerf = performance.now();
    const events = activePlay.compiled.events;
    const durationMs = activePlay.compiled.duration * 1000;
    const horizonMs = nowPerf - passStartPerfMs + (connection.simulated ? 0 : LOOKAHEAD_MS);

    while (eventCursor < events.length) {
      const ev = events[eventCursor];
      if (!ev) break;
      const evOffsetMs = ev.seconds * 1000;
      if (evOffsetMs > horizonMs) break;
      eventCursor += 1;

      const on = ev.kind === "note_on";
      const key = `${ev.channel}:${ev.note}`;
      if (on) activeNotes.add(key);
      else activeNotes.delete(key);

      const targetPerfMs = Math.max(nowPerf, passStartPerfMs + evOffsetMs);
      sendMidi([on ? 0x90 | ev.channel : 0x80 | ev.channel, ev.note, on ? ev.velocity : 0], targetPerfMs);
      emit({
        type: "note",
        time: nowSeconds(),
        on,
        note: ev.note,
        channel: ev.channel + 1,
        velocity: on ? ev.velocity : 0,
      });
    }

    if (nowPerf - passStartPerfMs >= durationMs) {
      releaseActiveNotes();
      if (pendingPlay) {
        const next = pendingPlay;
        pendingPlay = null;
        beginPass(next, passStartPerfMs + durationMs);
      } else if (activePlay.loop && durationMs > 0) {
        beginPass(activePlay, passStartPerfMs + durationMs);
      } else {
        stopPlayback();
      }
    }
  }

  function startPlayback(request: PlayRequest, immediate: boolean): string {
    if (activePlay && activePass && !immediate) {
      pendingPlay = request;
      const elapsedSec = (performance.now() - passStartPerfMs) / 1000;
      const startsIn = Math.max(0, activePass.duration - elapsedSec);
      emit({
        type: "queued",
        time: nowSeconds(),
        label: request.compiled.label,
        starts_in: startsIn,
      });
      return `queued '${request.compiled.label}'`;
    }
    clearScheduler();
    pendingPlay = null;
    passNumber = 0;
    beginPass(request, performance.now());
    passTimer = setInterval(tickScheduler, SCHEDULER_TICK_MS);
    tickScheduler();
    const prefix = `playing ${request.compiled.label}`;
    return request.compiled.message ? `${prefix}\n${request.compiled.message}` : prefix;
  }

  async function closeHardwareMidi(): Promise<void> {
    closingIntentionally = true;
    try {
      if (hardwareTransport) {
        if (hardwareTransport.close) {
          await hardwareTransport.close();
        } else if (hardwareTransport.isConnected()) {
          hardwareTransport.disconnect();
        }
      }
      if (midiInput) {
        midiInput.onmidimessage = null;
        await midiInput.close().catch(() => {});
        midiInput = null;
      }
      if (midiOutput) {
        await midiOutput.close().catch(() => {});
        midiOutput = null;
      }
      clearDeviceCaches();
    } finally {
      closingIntentionally = false;
    }
  }

  function ensureHardwareSession(): HardwareDeviceTransport {
    if (!hardwareTransport) {
      hardwareTransport = makeHardware(
        () => {
          if (closingIntentionally) return;
          stopPlayback(true);
          clearDeviceCaches();
          connection = {
            connected: false,
            port: null,
            channel: connection.channel,
            simulated: false,
            listening: false,
          };
          emit({ type: "connection", time: nowSeconds(), ...connection });
        },
        { onMidiMessage: handleIncomingMidiBytes },
      );
    }
    return hardwareTransport;
  }

  function serializeConnect<T>(task: () => Promise<T>): Promise<T> {
    const run = connectQueue.then(task, task);
    connectQueue = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  function enqueueHardware<T>(hw: HardwareDeviceTransport, task: () => Promise<T>): Promise<T> {
    const run = hardwareQueue.then(
      () => {
        if (activeHardware() !== hw) {
          throw new CommandError("Disconnected from the EP-133.");
        }
        return task();
      },
      () => {
        if (activeHardware() !== hw) {
          throw new CommandError("Disconnected from the EP-133.");
        }
        return task();
      },
    );
    hardwareQueue = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  async function refreshMidiPorts(): Promise<string[]> {
    if (typeof navigator === "undefined" || !navigator.requestMIDIAccess) {
      discoveredPorts = [];
      return discoveredPorts;
    }
    try {
      if (!midiAccess) {
        midiAccess = await navigator.requestMIDIAccess({ sysex: false });
      }
      discoveredPorts = [...midiAccess.outputs.values()]
        .filter((port) => port.state === "connected" && Boolean(port.name))
        .map((port) => port.name as string);
    } catch {
      discoveredPorts = [];
    }
    return discoveredPorts;
  }

  async function connectMidi(portArg: string | null | undefined, channel: number): Promise<string> {
    if (channel < 1 || channel > 16 || !Number.isInteger(channel)) {
      throw new CommandError("channel must be 1-16");
    }
    stopPlayback();
    await closeHardwareMidi();

    if (portArg === "simulator" || portArg === SIMULATOR_PORT) {
      connection = {
        connected: true,
        port: SIMULATOR_PORT,
        channel,
        simulated: true,
        listening: false,
      };
      emit({ type: "connection", time: nowSeconds(), ...connection });
      return `connected to ${SIMULATOR_PORT} on channel ${channel}`;
    }

    const useEp133Hardware = !portArg || EP133_PORT_PATTERN.test(portArg);
    if (useEp133Hardware) {
      const hardware = ensureHardwareSession();
      await hardware.connect();
      clearDeviceCaches();
      const port = hardware.portName() ?? portArg ?? "EP-133";
      connection = {
        connected: true,
        port,
        channel,
        simulated: false,
        listening: true,
      };
      emit({ type: "connection", time: nowSeconds(), ...connection });
      return `connected to ${port} on channel ${channel}`;
    }

    if (typeof navigator === "undefined" || !navigator.requestMIDIAccess) {
      throw new CommandError("Web MIDI is unavailable in this browser; using Browser simulator.");
    }

    midiAccess = await navigator.requestMIDIAccess({ sysex: true }).catch((reason: unknown) => {
      throw midiAccessError(reason);
    });

    const outputs = [...midiAccess.outputs.values()].filter((p) => p.state === "connected");
    const inputs = [...midiAccess.inputs.values()].filter((p) => p.state === "connected");
    discoveredPorts = outputs.map((p) => p.name).filter((name): name is string => Boolean(name));

    const matchOut = outputs.find((p) => p.name === portArg);
    if (!matchOut) {
      throw new CommandError("No MIDI device found. Select Browser simulator or plug in EP-133.");
    }

    const matchIn = inputs.find((p) => p.name === matchOut.name) ?? null;
    await matchOut.open();
    if (matchIn) {
      await matchIn.open();
      matchIn.onmidimessage = (ev: MIDIMessageEvent) => {
        if (ev.data) handleIncomingMidiBytes(new Uint8Array(ev.data));
      };
    }

    midiOutput = matchOut as MIDIOutput & { clear?: () => void };
    midiInput = matchIn;
    connection = {
      connected: true,
      port: matchOut.name ?? "MIDI Device",
      channel,
      simulated: false,
      listening: Boolean(matchIn),
    };
    emit({ type: "connection", time: nowSeconds(), ...connection });
    return `connected to ${connection.port} on channel ${channel}`;
  }

  function activeHardware(): HardwareDeviceTransport | null {
    if (connection.simulated || !hardwareTransport?.isConnected()) return null;
    return hardwareTransport;
  }

  function knownName(slot: number, bytes: number) {
    const known = sampleNames[slot];
    return known?.bytes === bytes ? known.name : undefined;
  }

  function rememberSampleNames(sounds: Array<{ slot: number; bytes: number; name: string }>) {
    for (const { slot, bytes, name } of sounds) sampleNames[slot] = { bytes, name };
    writeStorage(storage, SAMPLE_NAMES_STORAGE_KEY, JSON.stringify(sampleNames));
  }

  function forgetSampleName(slot: number) {
    delete sampleNames[slot];
    writeStorage(storage, SAMPLE_NAMES_STORAGE_KEY, JSON.stringify(sampleNames));
  }

  function directoryOf(listed: Sound[]): SampleDirectory {
    const sounds = listed.map((sound) => {
      const entry = toDirectoryEntry(sound);
      return { ...entry, name: knownName(entry.slot, entry.bytes) ?? entry.name };
    });
    return {
      sounds,
      occupied: sounds.length,
      empty: Math.max(0, 999 - sounds.length),
      bytes: sounds.reduce((sum, s) => sum + s.bytes, 0),
    };
  }

  // Reads names a batch at a time so other device commands wait at most one batch.
  async function loadSampleNames(hw: HardwareDeviceTransport) {
    if (namingHardware === hw) return;
    namingHardware = hw;
    try {
      for (;;) {
        const directory = cachedDirectory;
        const missing = (directory?.sounds ?? [])
          .filter(({ slot, bytes }) => !knownName(slot, bytes) && !unnamedSlots.has(slot))
          .slice(0, SAMPLE_NAME_BATCH);
        if (!missing.length || activeHardware() !== hw) return;
        const { names } = await enqueueHardware(hw, () =>
          hw.readSampleNames(
            missing.map(({ slot }) => slot),
            () => {},
          ),
        );
        const named: Array<{ slot: number; bytes: number; name: string }> = [];
        for (const { slot, bytes } of missing) {
          const name = names.find((entry) => entry.slot === slot)?.name;
          if (name) named.push({ slot, bytes, name });
          else unnamedSlots.add(slot);
        }
        if (!named.length) continue;
        rememberSampleNames(named);
        if (cachedDirectory === directory && directory) {
          const fresh = new Map(named.map(({ slot, name }) => [slot, name]));
          cachedDirectory = {
            ...directory,
            sounds: directory.sounds.map((sound) => {
              const name = fresh.get(sound.slot);
              return name ? { ...sound, name } : sound;
            }),
          };
        }
        emit({
          type: "samples",
          time: nowSeconds(),
          stage: "named",
          names: named.map(({ slot, name }) => ({ slot, name })),
        });
      }
    } catch {
      // Stop quietly; the next listing resumes from the names that are still missing.
    } finally {
      if (namingHardware === hw) namingHardware = null;
    }
  }

  async function ensureDirectoryCached(hw: HardwareDeviceTransport): Promise<Set<number>> {
    if (!cachedDirectory && !cachedListing) {
      const res = await hw.readSampleDirectory(() => {});
      cachedDirectory = directoryOf(res.sounds);
    }
    return new Set((cachedListing?.sounds ?? cachedDirectory?.sounds ?? []).map((item) => item.slot));
  }

  async function findFreeSlots(
    hw: HardwareDeviceTransport,
    count: number,
    firstSlot?: number | null,
  ): Promise<number[]> {
    const occupied = await ensureDirectoryCached(hw);
    const start =
      typeof firstSlot === "number" && firstSlot >= 1 && firstSlot <= 999 ? Math.trunc(firstSlot) : 600;
    const allocated: number[] = [];
    for (let slot = start; slot <= 999 && allocated.length < count; slot += 1) {
      if (!occupied.has(slot)) allocated.push(slot);
    }
    for (let slot = 1; slot < start && allocated.length < count; slot += 1) {
      if (!occupied.has(slot)) allocated.push(slot);
    }
    if (allocated.length < count) {
      throw new CommandError("Not enough empty sample slots left on the EP-133.");
    }
    return allocated;
  }

  async function suggestFreeSlot(hw: HardwareDeviceTransport): Promise<number> {
    const [slot] = await findFreeSlots(hw, 1);
    if (slot === undefined) throw new CommandError("No empty sample slots left on the EP-133.");
    return slot;
  }

  async function uploadPreparedSample(
    hw: HardwareDeviceTransport,
    payload: { wav: string; name: string; settings?: Record<string, unknown>; notes?: string[] },
    requestedSlot?: unknown,
  ): Promise<UploadResult> {
    const wav = base64ToUint8Array(payload.wav);
    const slot = typeof requestedSlot === "number" ? requestedSlot : await suggestFreeSlot(hw);
    const sampleName = (payload.name || "ep133 sound").slice(0, 16);
    const uploaded = await hw.uploadSample(slot, sampleName, wav, () => {
      emit({ type: "upload", time: nowSeconds(), stage: "writing", slot, name: sampleName });
    });
    cachedListing = null;
    cachedDirectory = null;
    emit({ type: "upload", time: nowSeconds(), stage: "done", slot, name: uploaded.sound.name });
    emit({ type: "samples", time: nowSeconds(), stage: "changed" });
    return {
      slot,
      name: uploaded.sound.name,
      message: `uploaded '${uploaded.sound.name}' to slot ${slot}`,
      settings: payload.settings,
      notes: payload.notes,
    };
  }

  function startBatchUpload(
    hw: HardwareDeviceTransport,
    items: Array<{ pad: string; name: string; wav: Uint8Array<ArrayBuffer>; slot: number }>,
    style?: string,
  ): KitStatus {
    if (kitStatus.running) {
      throw new CommandError("A kit or slice upload is already running.");
    }
    const firstItem = items[0];
    if (!firstItem) {
      throw new CommandError("Nothing to upload.");
    }
    const first = firstItem.slot;
    const total = items.length;
    kitStatus = { running: true, ...(style ? { style } : {}), first, total, done: 0, slots: [] };
    emit({ type: "kit", time: nowSeconds(), stage: "start", ...(style ? { style } : {}), first, total });

    void (async () => {
      const uploadedSlots: Array<{ slot: number; pad: string; name: string }> = [];
      try {
        for (let i = 0; i < items.length; i += 1) {
          const item = items[i];
          if (!item) continue;
          const sampleName = (item.name || "sample").slice(0, 16);
          const uploaded = await enqueueHardware(hw, () =>
            hw.uploadSample(item.slot, sampleName, item.wav, () => {}),
          );
          cachedListing = null;
          cachedDirectory = null;
          uploadedSlots.push({ slot: item.slot, pad: item.pad, name: uploaded.sound.name });
          kitStatus = {
            running: true,
            ...(style ? { style } : {}),
            first,
            total,
            done: i + 1,
            slots: [...uploadedSlots],
          };
          emit({
            type: "kit",
            time: nowSeconds(),
            stage: "progress",
            ...(style ? { style } : {}),
            first,
            total,
            done: i + 1,
            slot: item.slot,
            pad: item.pad,
          });
        }
        emit({ type: "samples", time: nowSeconds(), stage: "changed" });
        const message = `uploaded ${uploadedSlots.length} sound(s) starting at slot ${first}`;
        kitStatus = {
          running: false,
          ...(style ? { style } : {}),
          first,
          total,
          done: uploadedSlots.length,
          slots: uploadedSlots,
          message,
        };
        emit({
          type: "kit",
          time: nowSeconds(),
          stage: "done",
          ...(style ? { style } : {}),
          first,
          total,
          done: uploadedSlots.length,
          message,
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        kitStatus = {
          running: false,
          ...(style ? { style } : {}),
          first,
          total,
          done: uploadedSlots.length,
          slots: uploadedSlots,
          error: message,
        };
        emit({ type: "kit", time: nowSeconds(), stage: "error", ...(style ? { style } : {}), message });
      }
    })();

    return kitStatus;
  }

  async function readGroupPads(hw: HardwareDeviceTransport, group: GroupId): Promise<PadSettings[]> {
    const res = await hw.readPadGroup(group, () => {});
    activeProject = res.project;
    for (const pad of res.pads) {
      cachedPads.set(pad.label, pad);
    }
    return res.pads.map((pad) => toPadSettings(pad, cachedSoundsBySlot));
  }

  function designLibraryList(studio: WasmStudioInstance): DesignLibrary {
    const designs: DesignLibraryEntry[] = Object.entries(storedDesigns.designs)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([name, item]) => ({
        name,
        slots: [],
        saved: item.saved,
        notes: item.design.notes ?? "",
      }));
    const sources = studio.source_list_json ? (JSON.parse(studio.source_list_json()) as SourceInfo[]) : [];
    return { designs, sources };
  }

  function previewDesignJson(
    mod: WasmStudioModule,
    studio: WasmStudioInstance,
    designJson: string,
  ): DesignPreview {
    const raw = studio.preview_design ? studio.preview_design(designJson) : mod.design_preview(designJson);
    return JSON.parse(raw) as DesignPreview;
  }

  function requireSourceSupport(
    studio: WasmStudioInstance,
  ): Required<
    Pick<
      WasmStudioInstance,
      | "source_add"
      | "source_get"
      | "source_save_edit"
      | "source_chop"
      | "source_rename"
      | "source_delete"
      | "source_design"
      | "source_prepare_upload"
      | "bounce_plan"
      | "bounce_save"
      | "bounce_prepare_upload"
    >
  > {
    if (
      !studio.source_add ||
      !studio.source_get ||
      !studio.source_save_edit ||
      !studio.source_chop ||
      !studio.source_rename ||
      !studio.source_delete ||
      !studio.source_design ||
      !studio.source_prepare_upload ||
      !studio.bounce_plan ||
      !studio.bounce_save ||
      !studio.bounce_prepare_upload
    ) {
      throw new CommandError("Rebuild WASM module with sampler support before using browser sources.");
    }
    return studio as Required<
      Pick<
        WasmStudioInstance,
        | "source_add"
        | "source_get"
        | "source_save_edit"
        | "source_chop"
        | "source_rename"
        | "source_delete"
        | "source_design"
        | "source_prepare_upload"
        | "bounce_plan"
        | "bounce_save"
        | "bounce_prepare_upload"
      >
    >;
  }

  function startBackupCommand(): string {
    const hw = activeHardware();
    if (!hw) {
      throw new CommandError("Connect an EP-133 over USB before running a device backup.");
    }
    if (backupStatus.running) {
      return "backup already running";
    }

    const controller = new AbortController();
    backupController = controller;
    const suggestedName = `${backupRoot(new Date().toISOString())}.zip`;
    backupStatus = { running: true, stage: "reading" };
    emit({ type: "backup", time: nowSeconds(), stage: "reading" });

    const captured: { result: Extract<JobResult, { kind: "capture-backup" }> | null } = { result: null };
    let captureError: string | null = null;

    void (async () => {
      const result = await saveAsset(
        {
          suggestedName,
          types: [{ accept: { "application/zip": [".zip"] } }],
          signal: controller.signal,
        },
        async () => {
          try {
            const cap = await enqueueHardware(hw, () =>
              hw.captureBackup([], (message) => {
                if (controller.signal.aborted) return;
                backupStatus = { running: true, stage: "reading", message };
                emit({ type: "backup", time: nowSeconds(), stage: "reading", message });
              }),
            );
            captured.result = cap;
            const buffer = cap.archive.buffer;
            return {
              bytes:
                cap.archive.byteOffset === 0 && cap.archive.byteLength === buffer.byteLength
                  ? buffer
                  : cap.archive.slice().buffer,
              filename: cap.filename,
              mime: "application/zip",
            };
          } catch (error) {
            captureError = error instanceof Error ? error.message : String(error);
            controller.abort();
            throw error;
          }
        },
      );

      if (captureError !== null) {
        backupStatus = { running: false, stage: "failed", error: captureError };
        emit({ type: "backup", time: nowSeconds(), stage: "failed", error: captureError });
        return;
      }
      if (result === "cancelled") {
        // cancel_backup already emitted cancelled; a picker cancel emits it here.
        if (controller.signal.aborted) return;
        backupStatus = { running: false, stage: "cancelled" };
        emit({ type: "backup", time: nowSeconds(), stage: "cancelled" });
        return;
      }
      if (result === "failed") {
        backupStatus = { running: false, stage: "not-saved" };
        emit({ type: "backup", time: nowSeconds(), stage: "not-saved" });
        return;
      }
      if (!captured.result) return;
      const cap = captured.result;

      let protectError: string | null = null;
      try {
        await enqueueHardware(hw, () => hw.protectSavedBackup(cap.token, () => {}));
      } catch (error) {
        protectError = error instanceof Error ? error.message : String(error);
      }
      if (controller.signal.aborted) return;

      if (protectError !== null) {
        backupStatus = {
          running: false,
          stage: "unverified",
          error: protectError,
          downloaded: cap.sounds,
          copied: cap.reused,
        };
        emit({
          type: "backup",
          time: nowSeconds(),
          stage: "unverified",
          error: protectError,
          downloaded: cap.sounds,
          copied: cap.reused,
        });
        return;
      }
      backupStatus = {
        running: false,
        stage: "done",
        complete: true,
        downloaded: cap.sounds,
        copied: cap.reused,
      };
      emit({
        type: "backup",
        time: nowSeconds(),
        stage: "done",
        complete: true,
        downloaded: cap.sounds,
        copied: cap.reused,
      });
    })();

    return "backup started";
  }

  async function runCommand<K extends CommandName>(
    name: K,
    body: CommandMap[K]["req"] = {} as CommandMap[K]["req"],
  ): Promise<CommandMap[K]["res"]> {
    const req = (body ?? {}) as Record<string, unknown>;
    const skipLog = new Set<string>([
      "check",
      "arrangement",
      "design_schema",
      "design_new",
      "design_preset",
      "design_preview",
      "design_vary",
      "design_morph",
      "design_library",
      "design_get",
      "design_for_slot",
      "source_get",
      "bounce_plan",
      "samples",
      "sample_directory",
      "backup_status",
      "kit_status",
      "pads",
      "project",
      "packs",
    ]);

    try {
      if (name === "backup") {
        const result = startBackupCommand();
        recordActivity("backup", {}, result, null);
        return result as CommandMap[K]["res"];
      }

      const { mod, studio } = await ensureWasm();
      let result: unknown;

      switch (name) {
        case "check":
          result = JSON.parse(studio.check(requireString(req, "text"))) as CheckPatternResult;
          break;
        case "arrangement":
          result = JSON.parse(
            studio.arrangement(requireString(req, "arrangement"), optionalBpmJson(req.bpm)),
          ) as PlaybackInfo;
          break;
        case "save_pattern": {
          const reply = studio.save_pattern(
            requireString(req, "name"),
            requireString(req, "text"),
            new Date().toISOString(),
          );
          persistLibrary(studio);
          emit({ type: "library", time: nowSeconds() });
          result = reply;
          break;
        }
        case "save_song": {
          const reply = studio.save_song(
            requireString(req, "name"),
            requireString(req, "arrangement"),
            optionalBpmJson(req.bpm),
            new Date().toISOString(),
          );
          persistLibrary(studio);
          emit({ type: "library", time: nowSeconds() });
          result = reply;
          break;
        }
        case "delete": {
          const reply = studio.delete_entry(requireString(req, "name"));
          persistLibrary(studio);
          emit({ type: "library", time: nowSeconds() });
          result = reply;
          break;
        }
        case "set_alias": {
          const reply = studio.set_alias(requireString(req, "name"), requireString(req, "target"));
          persistLibrary(studio);
          emit({ type: "library", time: nowSeconds() });
          result = reply;
          break;
        }
        case "remove_alias": {
          const reply = studio.remove_alias(requireString(req, "name"));
          persistLibrary(studio);
          emit({ type: "library", time: nowSeconds() });
          result = reply;
          break;
        }
        case "connect": {
          const ch = typeof req.channel === "number" ? req.channel : connection.channel;
          const port = typeof req.port === "string" ? req.port : null;
          result = await serializeConnect(() => connectMidi(port, ch));
          break;
        }
        case "disconnect": {
          result = await serializeConnect(async () => {
            stopPlayback();
            await closeHardwareMidi();
            connection = {
              connected: false,
              port: null,
              channel: connection.channel,
              simulated: false,
              listening: false,
            };
            emit({ type: "connection", time: nowSeconds(), ...connection });
            return "disconnected";
          });
          break;
        }
        case "play": {
          const repeat = typeof req.repeat === "number" ? req.repeat : 1;
          const compiled = JSON.parse(
            studio.compile_play(
              requireString(req, "what"),
              repeat,
              optionalBpmJson(req.bpm),
              connection.channel,
            ),
          ) as CompiledPlay;
          result = startPlayback({ compiled, loop: Boolean(req.loop), repeat }, Boolean(req.now));
          break;
        }
        case "stop":
          result = stopPlayback();
          break;
        case "audition": {
          const velocity = typeof req.velocity === "number" ? req.velocity : 100;
          const noteArg = typeof req.note === "string" ? req.note : undefined;
          const payload = JSON.parse(
            studio.audition(requireString(req, "sound"), velocity, noteArg, connection.channel),
          ) as WasmAuditionResult;
          for (const item of payload.notes) {
            const ch = item.channel - 1;
            sendMidi([0x90 | ch, item.note, item.velocity]);
            emit({
              type: "note",
              time: nowSeconds(),
              on: true,
              note: item.note,
              channel: item.channel,
              velocity: item.velocity,
            });
            const timer = setTimeout(() => {
              auditionTimers.delete(timer);
              sendMidi([0x80 | ch, item.note, 0]);
              emit({
                type: "note",
                time: nowSeconds(),
                on: false,
                note: item.note,
                channel: item.channel,
                velocity: 0,
              });
            }, 350);
            auditionTimers.add(timer);
          }
          result = payload.message;
          break;
        }
        case "design_schema":
          result = JSON.parse(mod.design_schema()) as DesignSchema;
          break;
        case "design_new":
          result = JSON.parse(mod.design_new()) as SoundDesign;
          break;
        case "design_preset":
          result = JSON.parse(mod.design_preset(requireString(req, "name"))) as SoundDesign;
          break;
        case "design_preview":
          result = previewDesignJson(mod, studio, JSON.stringify(req.design));
          break;
        case "design_vary": {
          const amount = typeof req.amount === "number" ? req.amount : 0.3;
          const locks = Array.isArray(req.locks) ? req.locks : [];
          const count = typeof req.count === "number" ? req.count : 1;
          const seed = typeof req.seed === "number" ? BigInt(Math.trunc(req.seed)) : undefined;
          result = JSON.parse(
            mod.design_vary(
              JSON.stringify(req.design),
              amount,
              JSON.stringify(locks),
              count,
              seed,
              randomEntropy32(),
            ),
          ) as SoundDesign[];
          break;
        }
        case "design_morph":
          result = JSON.parse(
            mod.design_morph(
              JSON.stringify(req.a),
              JSON.stringify(req.b),
              typeof req.t === "number" ? req.t : 0.5,
            ),
          ) as SoundDesign;
          break;
        case "design_save": {
          const design = req.design as SoundDesign;
          const saveName =
            typeof req.name === "string" && req.name.trim()
              ? req.name.trim()
              : (design.name || "new sound").trim();
          storedDesigns.designs[saveName] = {
            design: { ...design, name: saveName },
            saved: new Date().toISOString(),
          };
          persistDesigns();
          emit({ type: "designs", time: nowSeconds(), stage: "changed" });
          result = saveName;
          break;
        }
        case "design_get": {
          const entry = storedDesigns.designs[requireString(req, "name")];
          if (!entry) throw new CommandError(`no saved design '${req.name}'`);
          result = entry.design;
          break;
        }
        case "design_delete": {
          delete storedDesigns.designs[requireString(req, "name")];
          persistDesigns();
          emit({ type: "designs", time: nowSeconds(), stage: "changed" });
          result = null;
          break;
        }
        case "design_library":
          result = designLibraryList(studio);
          break;
        case "design_for_slot":
          result = null;
          break;
        case "kit":
          result = JSON.parse(mod.make_kit(requireString(req, "style"))) as KitItem[];
          break;
        case "samples": {
          const hw = activeHardware();
          if (!hw) {
            result = { sounds: [], occupied: 0, empty: 999, bytes: 0 };
            break;
          }
          result = await enqueueHardware(hw, async () => {
            if (!req.refresh && cachedListing) return cachedListing;
            const dir = await hw.readSamples(() => {});
            const sounds = dir.sounds.map(toDeviceSound);
            cachedSoundsBySlot.clear();
            for (const s of sounds) cachedSoundsBySlot.set(s.slot, s);
            const bytes = sounds.reduce((sum, s) => sum + s.bytes, 0);
            cachedListing = {
              sounds,
              occupied: sounds.length,
              empty: Math.max(0, 999 - sounds.length),
              bytes,
            };
            emit({ type: "samples", time: nowSeconds(), stage: "listed", count: sounds.length });
            return cachedListing;
          });
          break;
        }
        case "sample_directory": {
          const hw = activeHardware();
          if (!hw) {
            result = { sounds: [], occupied: 0, empty: 999, bytes: 0 };
            break;
          }
          result = await enqueueHardware(hw, async () => {
            if (!req.refresh && cachedDirectory) return cachedDirectory;
            const dir = await hw.readSampleDirectory(() => {});
            cachedDirectory = directoryOf(dir.sounds);
            return cachedDirectory;
          });
          void loadSampleNames(hw);
          break;
        }
        case "suggest_slot": {
          const hw = activeHardware();
          if (!hw) {
            throw new CommandError("Connect an EP-133 over USB to inspect available slots.");
          }
          result = await enqueueHardware(hw, () => suggestFreeSlot(hw));
          break;
        }
        case "pads": {
          const hw = activeHardware();
          if (!hw) {
            result = { project: 1, pads: [] } satisfies PadsResponse;
            break;
          }
          const groupArg = typeof req.group === "string" ? (req.group.toUpperCase() as GroupId) : null;
          const padArg = typeof req.pad === "string" ? req.pad : null;
          const targetGroup =
            groupArg && GROUPS.includes(groupArg)
              ? groupArg
              : padArg && GROUPS.includes(padArg[0] as GroupId)
                ? (padArg[0] as GroupId)
                : null;
          const groupsToRead: readonly GroupId[] = targetGroup ? [targetGroup] : GROUPS;
          result = await enqueueHardware(hw, async () => {
            const pads: PadSettings[] = [];
            for (const g of groupsToRead) {
              pads.push(...(await readGroupPads(hw, g)));
            }
            return { project: activeProject ?? 1, pads } satisfies PadsResponse;
          });
          break;
        }
        case "project": {
          const hw = activeHardware();
          if (!hw) {
            result = { project: 1 };
            break;
          }
          result = await enqueueHardware(hw, async () => {
            if (activeProject === null) {
              await readGroupPads(hw, "A");
            }
            return { project: activeProject ?? 1 };
          });
          break;
        }
        case "play_sample": {
          const hw = activeHardware();
          if (!hw) {
            throw new CommandError("Connect an EP-133 over USB to play a sample on it.");
          }
          const slot = req.slot;
          if (typeof slot !== "number" || !Number.isInteger(slot) || slot < 1 || slot > 999) {
            throw new CommandError("Choose a sample slot from 1 to 999");
          }
          result = await enqueueHardware(hw, async () => {
            await hw.playSample(slot, () => {});
            return `playing slot ${slot} on the EP-133`;
          });
          break;
        }
        case "sample_rename": {
          const hw = activeHardware();
          if (!hw) {
            throw new CommandError("Connect an EP-133 over USB before renaming sounds.");
          }
          const slot = req.slot;
          if (typeof slot !== "number" || !Number.isInteger(slot) || slot < 1 || slot > 999) {
            throw new CommandError("Choose a sample slot from 1 to 999");
          }
          const name = req.name;
          if (typeof name !== "string" || !name.trim()) {
            throw new CommandError("Type a name for the sample");
          }
          const expectedName = req.expected_name;
          if (typeof expectedName !== "string") {
            throw new CommandError("expected_name must be the sample's current name");
          }
          result = await enqueueHardware(hw, async () => {
            const { sound } = await hw.renameSample(slot, name, expectedName, () => {});
            rememberSampleNames([sound]);
            cachedListing = null;
            cachedDirectory = null;
            emit({ type: "samples", time: nowSeconds(), stage: "changed" });
            const { ours: _, ...renamed } = toDeviceSound(sound);
            return renamed;
          });
          break;
        }
        case "delete_upload": {
          const hw = activeHardware();
          if (!hw) {
            throw new CommandError("Connect an EP-133 over USB before deleting sounds.");
          }
          const slot = req.slot;
          if (typeof slot !== "number" || !Number.isInteger(slot) || slot < 1 || slot > 999) {
            throw new CommandError("Choose a sample slot from 1 to 999");
          }
          // Like TE's EP Sample Tool, any sound can go; the library asks for confirmation first.
          result = await enqueueHardware(hw, async () => {
            await hw.deleteSample(slot, () => {});
            forgetSampleName(slot);
            cachedListing = null;
            cachedDirectory = null;
            emit({ type: "samples", time: nowSeconds(), stage: "changed" });
            return `deleted the sound in slot ${slot}`;
          });
          break;
        }
        case "upload_sample": {
          const hw = activeHardware();
          if (!hw) {
            throw new CommandError("Connect an EP-133 over USB before uploading sounds.");
          }
          const slot = req.slot;
          if (typeof slot !== "number" || !Number.isInteger(slot) || slot < 1 || slot > 999) {
            throw new CommandError("Choose a sample slot from 1 to 999");
          }
          const channels = req.channels ?? 1;
          if (channels !== 1 && channels !== 2) {
            throw new CommandError("channels must be 1 or 2");
          }
          const settings = req.settings ?? {};
          if (typeof settings !== "object" || Array.isArray(settings)) {
            throw new CommandError("settings must be an object");
          }
          const pcm = base64ToUint8Array(requireString(req, "pcm"));
          const sampleName = typeof req.name === "string" ? req.name : "";
          // The worker refuses occupied slots even without only_empty: browser mode never
          // replaces a sound, unlike the removed server, which replaced its own uploads.
          result = await enqueueHardware(hw, async () => {
            const uploaded = await hw.uploadPcm(
              slot,
              sampleName,
              pcm,
              channels,
              settings as Record<string, unknown>,
              (_, bytes) =>
                emit({
                  type: "upload",
                  time: nowSeconds(),
                  stage: "writing",
                  slot,
                  name: sampleName,
                  ...bytes,
                }),
            );
            rememberSampleNames([uploaded.sound]);
            cachedListing = null;
            cachedDirectory = null;
            const { ours: _, ...sound } = toDeviceSound(uploaded.sound);
            emit({ type: "upload", time: nowSeconds(), stage: "done", slot, name: sound.name });
            emit({ type: "samples", time: nowSeconds(), stage: "changed" });
            return {
              ...sound,
              replaced: false,
              message: `uploaded '${sound.name}' to slot ${slot} (${sound.seconds.toFixed(2)}s), checked against the device's checksum. To put it on a pad: press SOUND, choose the pad, then use − / + until the screen shows ${slot}`,
            };
          });
          break;
        }
        case "project_open": {
          const hw = activeHardware();
          if (!hw) {
            throw new CommandError("Connect an EP-133 over USB to open a project.");
          }
          const project = req.project;
          if (typeof project !== "number" || !Number.isInteger(project) || project < 1 || project > 9) {
            throw new CommandError("Choose a project from 1 to 9");
          }
          result = await enqueueHardware(hw, async () => {
            const opened = await hw.openProject(project, () => {});
            if (opened.project !== opened.previous) cachedPads.clear();
            activeProject = opened.project;
            emit({ type: "project", time: nowSeconds(), project: opened.project, previous: opened.previous });
            const suffix = opened.project === opened.previous ? " already" : ` (was ${opened.previous})`;
            return { project: opened.project, message: `project ${opened.project} is open${suffix}` };
          });
          break;
        }
        case "pad_set": {
          const hw = activeHardware();
          if (!hw) {
            throw new CommandError("Connect an EP-133 over USB to edit pad settings.");
          }
          const padLabel = requireString(req, "pad");
          const settings = (req.settings ?? {}) as PadSetParams;
          if (typeof settings.sound !== "number") {
            throw new CommandError(
              "Browser mode currently supports assigning sample slots to pads. Use the desktop server for MIDI channel/level edits.",
            );
          }
          const soundSlot = settings.sound;
          const targetGroup = padLabel[0] as GroupId;
          if (!GROUPS.includes(targetGroup)) {
            throw new CommandError(`Invalid pad '${padLabel}'`);
          }
          result = await enqueueHardware(hw, async () => {
            if (!cachedPads.has(padLabel) || activeProject === null) {
              await readGroupPads(hw, targetGroup);
            }
            const before = cachedPads.get(padLabel);
            if (!before || activeProject === null) {
              throw new CommandError(`Pad '${padLabel}' state is unavailable.`);
            }
            const assigned = await hw.assignPad(activeProject, before, soundSlot, () => {});
            cachedPads.set(assigned.pad.label, assigned.pad);
            const afterSettings = toPadSettings(assigned.pad, cachedSoundsBySlot);
            emit({
              type: "pad",
              time: nowSeconds(),
              pad: assigned.pad.label,
              project: activeProject,
              settings: afterSettings,
            });
            return {
              project: activeProject,
              pad: afterSettings,
              before: toPadSettings(before, cachedSoundsBySlot),
              after: afterSettings,
              message: `${assigned.pad.label} assigned to slot ${soundSlot}`,
            } satisfies PadChangeResponse;
          });
          break;
        }
        case "backup_status":
          result = backupStatus;
          break;
        case "cancel_backup": {
          if (!backupStatus.running) {
            result = "no backup running";
            break;
          }
          backupController?.abort();
          backupStatus = { running: false, stage: "cancelled" };
          emit({ type: "backup", time: nowSeconds(), stage: "cancelled" });
          result = "backup cancelled";
          break;
        }
        case "design_upload": {
          const hw = activeHardware();
          if (!hw) {
            throw new CommandError("Connect an EP-133 over USB before uploading sounds.");
          }
          const design = req.design as SoundDesign;
          const preview = previewDesignJson(mod, studio, JSON.stringify(design));
          result = await enqueueHardware(hw, () =>
            uploadPreparedSample(
              hw,
              {
                wav: preview.wav,
                name: preview.design.name || "ep133 sound",
                settings: preview.device.settings,
                notes: preview.device.notes,
              },
              req.slot,
            ),
          );
          break;
        }
        case "source_add": {
          const wasm = requireSourceSupport(studio);
          const wav = base64ToUint8Array(requireString(req, "wav"));
          const sourceName = typeof req.name === "string" && req.name.trim() ? req.name.trim() : "source";
          const origin = typeof req.origin === "string" && req.origin.trim() ? req.origin.trim() : "file";
          result = JSON.parse(
            wasm.source_add(wav, sourceName, origin, new Date().toISOString()),
          ) as SourceInfo;
          emit({ type: "designs", time: nowSeconds(), stage: "changed" });
          break;
        }
        case "source_get": {
          const wasm = requireSourceSupport(studio);
          const editsJson = Array.isArray(req.edits) ? JSON.stringify(req.edits) : undefined;
          result = JSON.parse(wasm.source_get(requireString(req, "id"), editsJson)) as SourceAudio;
          break;
        }
        case "source_save_edit": {
          const wasm = requireSourceSupport(studio);
          const editsJson = JSON.stringify(Array.isArray(req.edits) ? req.edits : []);
          const editName = typeof req.name === "string" && req.name.trim() ? req.name.trim() : undefined;
          result = JSON.parse(
            wasm.source_save_edit(requireString(req, "id"), editsJson, editName, new Date().toISOString()),
          ) as SourceInfo;
          emit({ type: "designs", time: nowSeconds(), stage: "changed" });
          break;
        }
        case "source_chop": {
          const wasm = requireSourceSupport(studio);
          const editsJson = Array.isArray(req.edits) ? JSON.stringify(req.edits) : undefined;
          const startsJson = Array.isArray(req.starts) ? JSON.stringify(req.starts) : undefined;
          const slices = typeof req.slices === "number" ? Math.trunc(req.slices) : undefined;
          const sensitivity = typeof req.sensitivity === "number" ? req.sensitivity : 0.5;
          result = JSON.parse(
            wasm.source_chop(
              requireString(req, "id"),
              editsJson,
              startsJson,
              slices,
              sensitivity,
              new Date().toISOString(),
            ),
          ) as SourceInfo[];
          emit({ type: "designs", time: nowSeconds(), stage: "changed" });
          break;
        }
        case "source_rename": {
          const wasm = requireSourceSupport(studio);
          result = JSON.parse(
            wasm.source_rename(requireString(req, "id"), requireString(req, "name")),
          ) as SourceInfo;
          emit({ type: "designs", time: nowSeconds(), stage: "changed" });
          break;
        }
        case "source_delete": {
          const wasm = requireSourceSupport(studio);
          wasm.source_delete(requireString(req, "id"));
          emit({ type: "designs", time: nowSeconds(), stage: "changed" });
          result = null;
          break;
        }
        case "source_design": {
          const wasm = requireSourceSupport(studio);
          const designName = typeof req.name === "string" && req.name.trim() ? req.name.trim() : undefined;
          result = JSON.parse(wasm.source_design(requireString(req, "id"), designName)) as SoundDesign;
          break;
        }
        case "source_upload": {
          const hw = activeHardware();
          if (!hw) {
            throw new CommandError("Connect an EP-133 over USB before uploading sounds.");
          }
          const wasm = requireSourceSupport(studio);
          const playmode = typeof req.playmode === "string" ? req.playmode : "oneshot";
          const rootJson = JSON.stringify(req.root ?? "auto");
          const loopMode = typeof req.loop === "string" ? req.loop : "off";
          const prepared = JSON.parse(
            wasm.source_prepare_upload(requireString(req, "id"), playmode, rootJson, loopMode),
          ) as { wav: string; name: string; settings?: Record<string, unknown>; notes?: string[] };
          result = await enqueueHardware(hw, () => uploadPreparedSample(hw, prepared, req.slot));
          break;
        }
        case "slices_upload": {
          const hw = activeHardware();
          if (!hw) {
            throw new CommandError("Connect an EP-133 over USB before uploading slices.");
          }
          const wasm = requireSourceSupport(studio);
          const ids = Array.isArray(req.ids)
            ? req.ids.filter((id): id is string => typeof id === "string" && id.length > 0).slice(0, 12)
            : [];
          if (ids.length === 0) {
            throw new CommandError("Choose at least one slice to upload.");
          }
          const firstSlot = typeof req.first_slot === "number" ? req.first_slot : null;
          const slots = await enqueueHardware(hw, () => findFreeSlots(hw, ids.length, firstSlot));
          const padLabels = [".", "0", "enter", "1", "2", "3", "4", "5", "6", "7", "8", "9"];
          const items = ids.map((id, index) => {
            const slot = slots[index];
            if (slot === undefined)
              throw new CommandError("Not enough empty sample slots left on the EP-133.");
            const prepared = JSON.parse(
              wasm.source_prepare_upload(id, "oneshot", JSON.stringify("none"), "off"),
            ) as { wav: string; name: string };
            return {
              pad: `A${padLabels[index] ?? index + 1}`,
              name: prepared.name,
              wav: base64ToUint8Array(prepared.wav),
              slot,
            };
          });
          result = startBatchUpload(hw, items);
          break;
        }
        case "kit_upload": {
          const hw = activeHardware();
          if (!hw) {
            throw new CommandError("Connect an EP-133 over USB before uploading a kit.");
          }
          const style = typeof req.style === "string" && req.style.trim() ? req.style.trim() : undefined;
          const rawDesigns = Array.isArray(req.designs) ? (req.designs as SoundDesign[]) : null;
          const kitItems = rawDesigns
            ? rawDesigns.map((design, index) => ({
                pad: `A${index + 1}`,
                design,
              }))
            : style
              ? (JSON.parse(mod.make_kit(style)) as KitItem[]).map((item) => ({
                  pad: item.pad,
                  design: item.design,
                }))
              : [];
          if (kitItems.length === 0) {
            throw new CommandError("Provide a kit style or designs list to upload.");
          }
          const firstSlot = typeof req.first_slot === "number" ? req.first_slot : null;
          const slots = await enqueueHardware(hw, () => findFreeSlots(hw, kitItems.length, firstSlot));
          const items = kitItems.map((item, index) => {
            const slot = slots[index];
            if (slot === undefined)
              throw new CommandError("Not enough empty sample slots left on the EP-133.");
            const preview = previewDesignJson(mod, studio, JSON.stringify(item.design));
            return {
              pad: item.pad,
              name: preview.design.name || "kit sound",
              wav: base64ToUint8Array(preview.wav),
              slot,
            };
          });
          result = startBatchUpload(hw, items, style);
          break;
        }
        case "kit_status":
          result = kitStatus;
          break;
        case "bounce_plan": {
          const wasm = requireSourceSupport(studio);
          result = JSON.parse(wasm.bounce_plan(requireString(req, "what"))) as BouncePlan;
          break;
        }
        case "bounce_save": {
          const wasm = requireSourceSupport(studio);
          const wav = base64ToUint8Array(requireString(req, "wav"));
          const bounceName = typeof req.name === "string" && req.name.trim() ? req.name.trim() : "bounce";
          const bars = typeof req.bars === "number" ? req.bars : 1;
          const bpm = typeof req.bpm === "number" ? req.bpm : 120;
          const latency = typeof req.latency === "number" ? req.latency : 0;
          result = JSON.parse(
            wasm.bounce_save(wav, bounceName, bars, bpm, latency, new Date().toISOString()),
          ) as SourceInfo;
          emit({ type: "designs", time: nowSeconds(), stage: "changed" });
          break;
        }
        case "bounce_upload": {
          const hw = activeHardware();
          if (!hw) {
            throw new CommandError("Connect an EP-133 over USB before uploading a bounce.");
          }
          const wasm = requireSourceSupport(studio);
          const prepared = JSON.parse(wasm.bounce_prepare_upload(requireString(req, "id"))) as {
            wav: string;
            name: string;
            settings?: Record<string, unknown>;
            notes?: string[];
          };
          result = await enqueueHardware(hw, () => uploadPreparedSample(hw, prepared, req.slot));
          break;
        }
        case "packs":
          result = { packs: [], status: { running: false } };
          break;
        default:
          throw new CommandError(
            `'${String(name)}' requires the local desktop server or upcoming browser integration.`,
          );
      }

      if (!skipLog.has(String(name))) {
        const logArgs: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(req)) {
          if (k !== "pcm" && k !== "wav" && typeof v !== "object") {
            logArgs[k] = v;
          }
        }
        recordActivity(String(name), logArgs, typeof result === "string" ? result : null, null);
      }
      return result as CommandMap[K]["res"];
    } catch (err) {
      const commandError = parseError(err);
      if (!skipLog.has(String(name))) {
        recordActivity(String(name), {}, null, commandError.message);
      }
      throw commandError;
    }
  }

  async function tracedCommand<K extends CommandName>(
    name: K,
    body?: CommandMap[K]["req"],
  ): Promise<CommandMap[K]["res"]> {
    if (!isDebugLogEnabled()) return runCommand(name, body);
    const startedAt = performance.now();
    const elapsed = () => Math.round(performance.now() - startedAt);
    debugLog("command", `${name} ${summarize(body ?? {})}`);
    try {
      const result = await runCommand(name, body);
      debugLog("command", `${name} ok in ${elapsed()} ms ${summarize(result)}`);
      return result;
    } catch (error) {
      debugLog(
        "command",
        `${name} failed in ${elapsed()} ms: ${error instanceof Error ? error.message : String(error)}`,
      );
      throw error;
    }
  }

  return {
    mode: "browser",

    command: tracedCommand,

    async getState(): Promise<FullState> {
      try {
        const { studio } = await ensureWasm();
        await refreshMidiPorts();
        const library = JSON.parse(studio.library_json()) as LibraryState;
        const kit = JSON.parse(studio.kit_json()) as KitState;
        return {
          connection,
          ports: discoveredPorts,
          port_error: null,
          playing: activePass?.label ?? null,
          library,
          kit,
          activity: [...activityLog],
          pass: activePass,
        };
      } catch (err) {
        throw parseError(err);
      }
    },

    listenEvents(onEvent, onStatus) {
      const sub = { onEvent, onStatus };
      listeners.add(sub);
      onStatus(true);
      return () => {
        listeners.delete(sub);
      };
    },

    async exportScore(format: ScoreFormat, what: string) {
      try {
        const { studio } = await ensureWasm();
        if (format === "midi") {
          const bytes = studio.export_midi_for(what, undefined, connection.channel);
          const buffer = new ArrayBuffer(bytes.byteLength);
          new Uint8Array(buffer).set(bytes);
          return { bytes: buffer, filename: "pattern.mid", mime: "audio/midi" };
        }
        const xml = studio.export_musicxml_for(what);
        const bytes = new TextEncoder().encode(xml);
        const buffer = new ArrayBuffer(bytes.byteLength);
        new Uint8Array(buffer).set(bytes);
        return {
          bytes: buffer,
          filename: "pattern.musicxml",
          mime: "application/vnd.recordare.musicxml+xml",
        };
      } catch (err) {
        throw parseError(err);
      }
    },

    async fetchSampleWav(slot: number, { signal }: SampleReadOptions = {}) {
      const hw = activeHardware();
      if (!hw) throw new CommandError("Connect an EP-133 over USB to read samples from it.");
      if (!Number.isInteger(slot) || slot < 1 || slot > 999) {
        throw new CommandError("Choose a sample slot from 1 to 999");
      }
      signal?.throwIfAborted();
      const { name, wav } = await enqueueHardware(hw, () => {
        // A preview the library stopped waiting for is dropped before it reaches the device;
        // a read already running finishes, because the worker can only abort by ending the session.
        signal?.throwIfAborted();
        return hw.readSample(slot, () => {});
      });
      return { bytes: wav.buffer, filename: sampleWavFilename(slot, name), mime: "audio/wav" };
    },
  };
}
