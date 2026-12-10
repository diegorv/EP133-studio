import type { GroupId } from "@ep133/core/device";

export interface DeviceNode {
  id: number;
  name: string;
  bytes: number;
  flags: number;
}

export interface Sound {
  slot: number;
  name: string;
  bytes: number;
  crc: number | null;
  metadata: Record<string, unknown>;
}

export interface NoteEvent {
  seconds: number;
  kind: "note_on" | "note_off";
  note: number;
  velocity: number;
  channel: number;
}

export interface Timeline {
  events: NoteEvent[];
  seconds: number;
}

export interface BackupFile {
  path: string;
  file: File;
}

export interface DevicePad {
  label: string;
  slot: number | null;
  trimStart: number | null;
  trimEnd: number | null;
}

export interface PadGroup {
  project: number;
  group: GroupId;
  pads: DevicePad[];
}

export type Job =
  | { kind: "directory"; metadata: boolean }
  | { kind: "backup"; files: BackupFile[] }
  | { kind: "capture-backup"; seed: BackupFile[] }
  | { kind: "protect-backup"; token: string }
  | { kind: "upload"; slot: number; name: string; wav: Uint8Array }
  | {
      kind: "upload";
      slot: number;
      name: string;
      pcm: Uint8Array;
      channels: number;
      settings: Record<string, unknown>;
    }
  | { kind: "pad-group"; group: GroupId }
  | { kind: "assign-pad"; project: number; before: DevicePad; slot: number }
  | { kind: "play-pad"; project: number; before: DevicePad }
  | { kind: "open-project"; project: number }
  | { kind: "play-sample"; slot: number }
  | { kind: "read-sample"; slot: number }
  | { kind: "delete-sample"; slot: number }
  | { kind: "rename-sample"; slot: number; name: string; expectedName: string }
  | { kind: "sample-names"; slots: number[] }
  | { kind: "timeline"; text: string; channel: number }
  | { kind: "render"; preset: string };

export type JobResult =
  | { kind: "directory"; sounds: Sound[]; chunkBytes: number }
  | { kind: "backup"; sounds: number; projects: number }
  | {
      kind: "capture-backup";
      token: string;
      filename: string;
      archive: Uint8Array<ArrayBuffer>;
      sounds: number;
      projects: number;
      reused: number;
    }
  | { kind: "protect-backup"; sounds: number; projects: number }
  | { kind: "upload"; sound: Sound; occupied: number }
  | ({ kind: "pad-group" } & PadGroup)
  | { kind: "assign-pad"; pad: DevicePad }
  | { kind: "play-pad" }
  | { kind: "open-project"; project: number; previous: number }
  | { kind: "play-sample" }
  | { kind: "read-sample"; name: string; wav: Uint8Array<ArrayBuffer> }
  | { kind: "delete-sample" }
  | { kind: "rename-sample"; sound: Sound }
  | { kind: "sample-names"; names: Array<{ slot: number; name: string | null }> }
  | { kind: "timeline"; timeline: Timeline }
  | { kind: "render"; wav: Uint8Array<ArrayBuffer>; report: unknown };

export type PageMessage =
  | { type: "run"; id: number; job: Job }
  | { type: "frame"; bytes: Uint8Array }
  | { type: "cancel" }
  | { type: "debug"; enabled: boolean };

export type WorkerMessage =
  | { type: "send"; bytes: Uint8Array<ArrayBuffer> }
  | { type: "progress"; message: string; bytes?: { done: number; total: number } }
  | { type: "log"; line: string }
  | { type: "unexpected-frames"; count: number; windowMs: number }
  | { type: "done"; id: number; result: JobResult }
  | { type: "error"; id: number; message: string };

export function messageOf(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}
