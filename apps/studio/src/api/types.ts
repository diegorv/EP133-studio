import type { ParsedPattern, PatternTarget, PatternTrack } from "@ep133/core/model";

export type { ParsedPattern, PatternTarget, PatternTrack };

export interface NotationIssue {
  line: number;
  column: number | null;
  message: string;
}

export interface ApiSuccess<T> {
  ok: true;
  result: T;
}

export interface ApiFailure {
  ok: false;
  error: string;
  issues?: NotationIssue[];
}

export type ApiResponse<T> = ApiSuccess<T> | ApiFailure;

export interface ConnectionState {
  connected: boolean;
  port: string | null;
  channel: number;
  simulated: boolean;
  listening: boolean;
}

export interface PatternSummary {
  name: string;
  text: string;
  bpm?: number;
  length?: number;
  beats?: number;
  tracks?: string[];
  error?: string;
}

export interface SongSummary {
  name: string;
  arrangement: string;
  bpm: number | null;
}

export interface LibraryState {
  patterns: PatternSummary[];
  songs: SongSummary[];
}

export interface KitPadRow {
  pad: string;
  note: number;
  project_1_sound: string | null;
  aliases: string[];
}

export interface KitState {
  aliases: Record<string, string>;
  custom: Record<string, string>;
  pads: KitPadRow[];
}

export interface ActivityEntry {
  type: "activity";
  time: number;
  source: "claude" | "browser" | string;
  action: string;
  arguments: Record<string, unknown>;
  result: string | null;
  error: string | null;
}

export interface ScoreHead {
  track: string;
  velocity: number;
  position: number;
  notehead: string;
  midi: number;
  accidental: string | null;
  open: boolean;
}

export interface ScoreItem {
  start: number;
  length: number;
  value: string;
  dots: number;
  rest: boolean;
  tuplet: boolean;
  tie_start: boolean;
  tie_stop: boolean;
  heads: ScoreHead[];
}

export interface ScoreStaff {
  kind: "drums" | "pitched";
  name: string;
  clef: "percussion" | "bass" | "treble";
  octave_shift: number;
  bars: ScoreItem[][];
}

export interface Score {
  bpm: number;
  grid: string;
  steps_per_beat: number;
  beats: number;
  staves: ScoreStaff[];
}

export interface CheckPatternResult extends ParsedPattern {
  score: Score;
}

export interface PlaybackSection {
  label: string;
  bpm: number;
  beats: number;
  seconds: number;
  patterns: Array<ParsedPattern & { name: string }>;
}

export interface PlaybackInfo {
  sections: PlaybackSection[];
  order: number[];
  seconds: number;
}

export interface PlaybackPass {
  type: "pass";
  time: number;
  label: string;
  started_at: number;
  duration: number;
  loop: boolean;
  number: number;
  info: PlaybackInfo;
}

export interface FullState {
  connection: ConnectionState;
  ports: string[];
  port_error: string | null;
  playing: string | null;
  library: LibraryState;
  kit: KitState;
  activity: ActivityEntry[];
  pass: PlaybackPass | null;
}

export interface DeviceSound {
  slot: number;
  name: string;
  bytes: number;
  seconds: number;
  channels: number;
  samplerate: number;
  root: string | null;
  playmode: string | null;
  crc: number | null;
  ours: boolean;
}

export interface SamplesListing {
  sounds: DeviceSound[];
  occupied: number;
  empty: number;
  bytes: number;
}

export type SampleDirectoryEntry = Pick<DeviceSound, "slot" | "name" | "bytes" | "ours"> &
  Partial<Pick<DeviceSound, "seconds" | "channels" | "samplerate" | "crc">>;

export type SampleDirectory = Omit<SamplesListing, "sounds"> & { sounds: SampleDirectoryEntry[] };

export interface BackupStatus {
  running: boolean;
  stage?: string;
  done?: number;
  total?: number;
  slot?: number;
  name?: string;
  error?: string | null;
  complete?: boolean;
  path?: string;
  copied?: number;
  downloaded?: number;
  timestamp?: string;
  [key: string]: unknown;
}

export type PlayMode = "oneshot" | "key" | "legato";

export interface PadSettings {
  pad: string;
  sound: number | null;
  name?: string | null;
  channel: number | null;
  mode: PlayMode | null;
  level: number | null;
  attack: number | null;
  release: number | null;
  pan: number | null;
  trim_start?: number | null;
  trim_end?: number | null;
}

export interface PadSetParams {
  sound?: number;
  channel?: number | "none";
  mode?: PlayMode;
  level?: number;
  attack?: number;
  release?: number;
  pan?: number;
}

export interface DevicePadSelection {
  project: number;
  group: "A" | "B" | "C" | "D";
  pad?: string;
}

export interface DeviceTransport {
  playing: boolean;
  bpm: number | null;
}

export interface PadsResponse {
  project: number;
  pads: PadSettings[];
  selection?: DevicePadSelection | null;
}

export interface PadChangeResponse {
  project?: number;
  pad: string | PadSettings;
  before?: PadSettings;
  after?: PadSettings;
  message: string;
}

export interface PackCredit {
  what: string;
  source: string;
  licence: string;
}

export interface PackInfo {
  name: string;
  title: string;
  description: string;
  credits: PackCredit[];
  samples: number;
  bytes: number;
  songs: string[];
  patterns: number;
  installed: { project: number; slots: number[] } | null;
}

export interface PackStatus {
  running: boolean;
  action?: string;
  stage?: string;
  detail?: string;
  pack?: string;
  project?: number;
  done?: number;
  total?: number;
  message?: string;
  error?: string | null;
}

export interface PacksResponse {
  packs: PackInfo[];
  status: PackStatus;
}

export interface ParamSpec {
  name: string;
  label: string;
  default: number | string;
  scale: "lin" | "log" | "choice";
  low?: number;
  high?: number;
  unit?: string;
  decimals?: number;
  choices?: string[];
  help?: string;
}

export interface DesignLayer {
  engine: string;
  level: number;
  pan: number;
  pitch: number;
  delay: number;
  params: Record<string, number | string>;
  amp: {
    attack: number;
    hold: number;
    decay: number;
    sustain: number;
    release: number;
    curve: number;
  };
  pitch_env: {
    amount: number;
    time: number;
  };
  filter: {
    type: string;
    cutoff: number;
    end: number;
    time: number;
    resonance: number;
  };
  lfos: Array<{
    target: string;
    shape: string;
    rate: number;
    depth: number;
    fade: number;
  }>;
}

export interface DesignEffect {
  type: string;
  [key: string]: number | string;
}

export interface DesignInstrument {
  playmode: PlayMode;
  root: "auto" | "none" | number;
  loop: "off" | "auto";
  attack: number;
  release: number;
  amplitude: number;
  tempo: "off" | "bpm";
  bpm: number;
  bars: number;
}

export interface SoundDesign {
  version?: number;
  name: string;
  length: number;
  stereo: boolean;
  normalise: number;
  layers: DesignLayer[];
  effects: DesignEffect[];
  instrument: DesignInstrument;
  notes?: string;
}

export interface DesignSchema {
  rate: number;
  max_seconds: number;
  max_layers: number;
  design: ParamSpec[];
  layer: ParamSpec[];
  amp: ParamSpec[];
  pitch_env: ParamSpec[];
  filter: ParamSpec[];
  lfo: ParamSpec[];
  instrument: ParamSpec[];
  engines: Record<string, { label: string; help: string; params: ParamSpec[] }>;
  effects: Record<string, { label: string; params: ParamSpec[] }>;
  presets: Record<string, string[]>;
  kit_styles: string[];
}

export interface AudioPitch {
  frequency: number | null;
  confidence: number;
  note?: number;
  name?: string;
  cents?: number;
}

export interface AudioAnalysis {
  seconds: number;
  channels: number;
  pitch: AudioPitch;
  peak_db: number;
  rms_db: number;
  lufs: number;
  brightness: number;
  attack: number;
  decay: number;
  spectrum: number[];
  spectrogram: number[][];
  spectrum_range: [number, number];
  spectrogram_range: [number, number];
}

export interface SimilarSound {
  slot: number;
  name: string;
  distance: number;
}

export interface DesignPreview {
  design: SoundDesign;
  wav: string;
  analysis: AudioAnalysis;
  device: {
    settings: Record<string, unknown>;
    notes: string[];
    seconds: number;
    bytes: number;
    upload_seconds: number;
  };
  similar: SimilarSound[];
  fingerprints: Record<string, unknown>;
}

export interface SourceInfo {
  id: string;
  name: string;
  origin: string;
  seconds: number;
  channels: number;
  created?: string;
  bpm?: number;
  bars?: number;
  from?: string;
  edits?: SourceEdit[];
}

export type SourceEdit =
  | { op: "trim"; start: number; end: number }
  | { op: "trim_silence" }
  | { op: "fade"; in: number; out: number }
  | { op: "reverse" }
  | { op: "normalise"; peak?: number }
  | { op: "mono" }
  | { op: "pitch"; semitones: number; keep_length?: boolean }
  | { op: "stretch"; factor: number };

export interface SourceAudio {
  info: SourceInfo;
  wav: string;
  analysis: AudioAnalysis;
  onsets: number[];
  fits_device: boolean;
}

export interface DesignLibraryEntry {
  name: string;
  slots: number[];
  saved: string | null;
  notes: string;
}

export interface DesignLibrary {
  designs: DesignLibraryEntry[];
  sources: SourceInfo[];
}

export interface KitItem {
  pad: string;
  role: string;
  design: SoundDesign;
}

export interface KitStatus {
  running: boolean;
  style?: string;
  first?: number;
  total?: number;
  done?: number;
  slots?: Array<{ slot: number; pad: string; name: string }>;
  error?: string | null;
  message?: string;
}

export interface BouncePlan {
  what: string;
  seconds: number;
  record_seconds: number;
  bars: number;
  bpm: number;
  fits_device: boolean;
}

export interface UploadResult {
  slot: number;
  name: string;
  message: string;
  settings?: Record<string, unknown>;
  notes?: string[];
}

export interface CommandMap {
  check: { req: { text: string }; res: CheckPatternResult };
  arrangement: { req: { arrangement: string; bpm?: number | null }; res: PlaybackInfo };
  play: {
    req: { what: string; repeat?: number; loop?: boolean; bpm?: number | null; now?: boolean };
    res: string;
  };
  stop: { req: Record<string, never>; res: string };
  audition: { req: { sound: string; velocity?: number; note?: string | null }; res: string };
  save_pattern: { req: { name: string; text: string }; res: string };
  save_song: { req: { name: string; arrangement: string; bpm?: number | null }; res: string };
  delete: { req: { name: string }; res: string };
  set_alias: { req: { name: string; target: string }; res: string };
  remove_alias: { req: { name: string }; res: string };
  connect: { req: { port?: string | null; channel?: number }; res: string };
  disconnect: { req: Record<string, never>; res: string };
  samples: { req: { refresh?: boolean }; res: SamplesListing };
  sample_directory: { req: { refresh?: boolean }; res: SampleDirectory };
  play_sample: { req: { slot: number }; res: string };
  backup: { req: Record<string, never>; res: string };
  cancel_backup: { req: Record<string, never>; res: string };
  backup_status: { req: Record<string, never>; res: BackupStatus };
  suggest_slot: { req: Record<string, never>; res: number };
  upload_sample: {
    req: {
      slot: number;
      pcm: string;
      name?: string;
      channels?: number;
      settings?: Record<string, unknown>;
      only_empty?: boolean;
    };
    res: UploadResult;
  };
  delete_upload: { req: { slot: number }; res: string };
  sample_rename: {
    req: { slot: number; name: string; expected_name: string };
    res: Omit<DeviceSound, "ours">;
  };
  pads: { req: { group?: string | null; pad?: string | null }; res: PadsResponse };
  pad_set: { req: { pad: string; settings: PadSetParams; project?: number }; res: PadChangeResponse };
  pad_trim: {
    req: { project: number; pad: string; slot: number; start: number; end: number };
    res: PadChangeResponse;
  };
  pad_undo: { req: Record<string, never>; res: PadChangeResponse };
  project: { req: Record<string, never>; res: { project: number } };
  project_open: { req: { project: number }; res: { project: number; message: string } };
  packs: { req: Record<string, never>; res: PacksResponse };
  pack_install: { req: { name: string; project: number }; res: PackStatus };
  pack_remove: { req: { name: string }; res: PackStatus };
  design_schema: { req: Record<string, never>; res: DesignSchema };
  design_new: { req: Record<string, never>; res: SoundDesign };
  design_preset: { req: { name: string }; res: SoundDesign };
  design_preview: { req: { design: SoundDesign; similar?: boolean }; res: DesignPreview };
  design_vary: {
    req: { design: SoundDesign; amount?: number; locks?: string[]; count?: number; seed?: number | null };
    res: SoundDesign[];
  };
  design_morph: { req: { a: SoundDesign; b: SoundDesign; t: number }; res: SoundDesign };
  design_save: { req: { design: SoundDesign; name?: string | null }; res: string };
  design_get: { req: { name: string }; res: SoundDesign };
  design_delete: { req: { name: string }; res: null };
  design_library: { req: Record<string, never>; res: DesignLibrary };
  design_for_slot: { req: { slot: number }; res: SoundDesign | null };
  design_upload: { req: { design: SoundDesign; slot?: number | null }; res: UploadResult };
  sound_settings: {
    req: { slot: number; instrument: Record<string, unknown> };
    res: Record<string, unknown>;
  };
  kit: { req: { style: string }; res: KitItem[] };
  kit_upload: {
    req: { style?: string; first_slot?: number | null; designs?: SoundDesign[] };
    res: KitStatus;
  };
  kit_status: { req: Record<string, never>; res: KitStatus };
  source_add: { req: { wav: string; name?: string; origin?: string }; res: SourceInfo };
  source_get: { req: { id: string; edits?: SourceEdit[] }; res: SourceAudio };
  source_save_edit: { req: { id: string; edits?: SourceEdit[]; name?: string | null }; res: SourceInfo };
  source_chop: {
    req: {
      id: string;
      edits?: SourceEdit[];
      starts?: number[] | null;
      slices?: number | null;
      sensitivity?: number;
    };
    res: SourceInfo[];
  };
  source_rename: { req: { id: string; name: string }; res: SourceInfo };
  source_delete: { req: { id: string }; res: null };
  source_design: { req: { id: string; name?: string }; res: SoundDesign };
  source_upload: {
    req: {
      id: string;
      slot?: number | null;
      playmode?: PlayMode;
      root?: "auto" | "none" | number;
      loop?: "off" | "auto";
    };
    res: UploadResult;
  };
  slices_upload: { req: { ids: string[]; first_slot?: number | null }; res: KitStatus };
  bounce_plan: { req: { what: string }; res: BouncePlan };
  bounce_save: {
    req: { wav: string; name?: string; bars: number; bpm: number; latency?: number };
    res: SourceInfo;
  };
  bounce_upload: { req: { id: string; slot?: number | null }; res: UploadResult };
}

export type CommandName = keyof CommandMap;

export type StudioEvent =
  | ({ type: "connection"; time: number } & ConnectionState)
  | { type: "library"; time: number }
  | ActivityEntry
  | PlaybackPass
  | { type: "stopped"; time: number }
  | { type: "queued"; time: number; label: string; starts_in: number }
  | { type: "note"; time: number; on: boolean; note: number; channel: number; velocity: number }
  | { type: "device_note"; time: number; on: boolean; note: number; channel: number; velocity: number }
  | { type: "samples"; time: number; stage: "listed" | "changed"; count?: number }
  | { type: "samples"; time: number; stage: "named"; names: Array<{ slot: number; name: string }> }
  | {
      type: "upload";
      time: number;
      stage: "writing" | "done";
      slot: number;
      name?: string;
      done?: number;
      total?: number;
    }
  | ({ type: "backup"; time: number } & Omit<BackupStatus, "running">)
  | { type: "design"; time: number; design: SoundDesign; source: string }
  | { type: "designs"; time: number; stage: "changed" }
  | {
      type: "kit";
      time: number;
      stage: "start" | "progress" | "done" | "error";
      style?: string;
      first?: number;
      total?: number;
      slot?: number;
      pad?: string;
      done?: number;
      message?: string;
    }
  | { type: "pad"; time: number; pad: string; project: number; settings: PadSettings }
  | { type: "project"; time: number; project: number; previous?: number | null }
  | {
      type: "device_pad_selection";
      time: number;
      project: number;
      group: "A" | "B" | "C" | "D";
      pad?: string;
    }
  | {
      type: "device_pad_metadata";
      time: number;
      project: number;
      pad: string;
      sound?: number | null;
      trim_start?: number;
      trim_end?: number;
    }
  | { type: "device_transport"; time: number; playing: boolean; bpm: number | null }
  | ({ type: "pack"; time: number } & PackStatus);
