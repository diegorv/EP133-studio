import { strToU8, zipSync } from "fflate";
import { toCrc, verifyBackupFiles } from "./backup";
import { backupRoot } from "./backup-filename";
import { backup_pcm_to_wav, checksum } from "./generated/koii_wasm.js";
import type { BackupFile, DeviceNode, Sound } from "./messages";

const SAMPLE_LIMIT = 128 * 1024 * 1024;
const PROJECT_LIMIT = 16 * 1024 * 1024;
const CHECKPOINT_HEADER = 4;

export interface SampleReadCheckpoint {
  resume?: Uint8Array<ArrayBuffer>;
  save: (pcm: Uint8Array) => Promise<void>;
  discard: () => Promise<void>;
}

function pcmKey(bytes: number, crc: number) {
  return `${bytes}-${crc.toString(16).padStart(8, "0")}.pcm`;
}

async function readCachedPcm(
  cache: FileSystemDirectoryHandle | undefined,
  key: string,
  bytes: number,
  crc: number,
) {
  try {
    const handle = await cache?.getFileHandle(key);
    const file = await handle?.getFile();
    if (file?.size !== bytes) return undefined;
    const pcm = new Uint8Array(await file.arrayBuffer());
    if (checksum(pcm) === crc) return pcm;
  } catch {
    // A missing, evicted or inaccessible cache must never substitute for a device read.
  }
}

async function storeCacheFile(
  cache: FileSystemDirectoryHandle | undefined,
  key: string,
  pcm: Uint8Array<ArrayBuffer>,
) {
  try {
    const handle = await cache?.getFileHandle(key, { create: true });
    if (!handle) return false;
    const stream = await handle.createWritable();
    try {
      await stream.write(pcm);
      await stream.close();
      return true;
    } catch (error) {
      await stream.abort().catch(() => {});
      throw error;
    }
  } catch {
    // Backups can still be exported when site storage is unavailable or full.
    return false;
  }
}

async function readCheckpoint(cache: FileSystemDirectoryHandle, key: string, size: number) {
  try {
    const file = await (await cache.getFileHandle(key)).getFile();
    if (file.size <= CHECKPOINT_HEADER || file.size >= size + CHECKPOINT_HEADER) return;
    const buffer = await file.arrayBuffer();
    const header = new DataView(buffer);
    const pcm = new Uint8Array(buffer, CHECKPOINT_HEADER);
    if (checksum(pcm) === header.getUint32(0, true)) return pcm;
  } catch {
    // Missing or damaged partial data starts again from the beginning of the sample.
  }
}

export async function captureBackup(
  sounds: Sound[],
  projects: DeviceNode[],
  read: (id: number, limit: number, checkpoint?: SampleReadCheckpoint) => Promise<Uint8Array<ArrayBuffer>>,
  seed: BackupFile[],
  signal: AbortSignal,
  progress: (status: string) => void,
) {
  const samples = new Map<number, { bytes: number; crc: number; key: string }>();
  const liveKeys = new Set<string>();
  let totalBytes = 0;
  for (const sound of sounds) {
    if (
      sound.crc === null ||
      !Number.isSafeInteger(sound.bytes) ||
      sound.bytes < 0 ||
      samples.has(sound.slot)
    ) {
      throw new Error(`Slot ${sound.slot} has invalid backup metadata or no CRC-32.`);
    }
    totalBytes += sound.bytes;
    const key = pcmKey(sound.bytes, sound.crc);
    samples.set(sound.slot, { bytes: sound.bytes, crc: sound.crc, key });
    liveKeys.add(key);
    liveKeys.add(`${key}.part`);
  }
  if (totalBytes > SAMPLE_LIMIT) throw new Error("The device sample directory exceeds 128 MB.");

  const cache = await navigator.storage
    ?.getDirectory?.()
    .then((root) => root.getDirectoryHandle("koii-ep133-pcm-v1", { create: true }))
    .catch(() => undefined);
  if (cache) {
    // Keep only audio referenced by the current directory inside this dedicated cache.
    try {
      for await (const key of cache.keys()) {
        signal.throwIfAborted();
        if (!liveKeys.has(key)) await cache.removeEntry(key, { recursive: true });
      }
    } catch {
      signal.throwIfAborted();
    }
  }

  const seedFiles = new Map<string, File>();
  if (seed.length) {
    const existing = await verifyBackupFiles(seed, signal);
    for (const sample of existing.samples.values())
      seedFiles.set(pcmKey(sample.bytes, sample.crc), sample.data);
  }

  const created = new Date().toISOString();
  const root = backupRoot(created);
  const archive: Record<string, Uint8Array> = {};
  const soundEntries = [];
  const projectEntries = [];
  const projectChecksums = new Map<number, { bytes: number; crc: number }>();
  let reused = 0;

  for (const sound of sounds) {
    signal.throwIfAborted();
    const info = samples.get(sound.slot);
    if (!info) throw new Error(`Missing backup entry for slot ${sound.slot}.`);
    const { bytes, crc, key } = info;
    const cached = await readCachedPcm(cache, key, bytes, crc);
    const seedFile = seedFiles.get(key);
    let pcm = cached;
    if (!pcm && seedFile) {
      const candidate = new Uint8Array(await seedFile.arrayBuffer()).subarray(44);
      if (candidate.length === bytes && checksum(candidate) === crc) pcm = candidate;
    }
    if (!pcm || soundEntries.length % 8 === 0 || soundEntries.length + 1 === sounds.length) {
      progress(`Backing up sample ${soundEntries.length + 1}/${sounds.length} (slot ${sound.slot})`);
    }
    if (pcm) reused++;
    else {
      const partial = `${key}.part`;
      let checkpoint: SampleReadCheckpoint | undefined;
      if (cache) {
        checkpoint = {
          resume: await readCheckpoint(cache, partial, bytes),
          save: async (prefix) => {
            const data = new Uint8Array(CHECKPOINT_HEADER + prefix.length);
            const header = new DataView(data.buffer);
            header.setUint32(0, checksum(prefix), true);
            data.set(prefix, CHECKPOINT_HEADER);
            await storeCacheFile(cache, partial, data);
          },
          discard: () => cache.removeEntry(partial).catch(() => {}),
        };
      }
      const resumed = checkpoint?.resume;
      if (resumed)
        progress(
          `Resuming sample ${soundEntries.length + 1}/${sounds.length} (slot ${sound.slot}, byte ${resumed.length})`,
        );
      pcm = await read(sound.slot, bytes, checkpoint);
      if (resumed && (pcm.length !== bytes || checksum(pcm) !== crc)) {
        await checkpoint?.discard();
        if (checkpoint) checkpoint.resume = undefined;
        progress(`Reading sample slot ${sound.slot} from the beginning after a checkpoint mismatch`);
        pcm = await read(sound.slot, bytes, checkpoint);
      }
    }
    signal.throwIfAborted();
    if (pcm.length !== bytes || checksum(pcm) !== crc)
      throw new Error(`Backup PCM did not match CRC-32 at slot ${sound.slot}.`);
    const rate = toCrc(sound.metadata.samplerate) || 46875;
    const channels = toCrc(sound.metadata.channels) || 1;
    if (channels > 0xffff || (sound.metadata.format && sound.metadata.format !== "s16")) {
      throw new Error(`Unsupported backup PCM format at slot ${sound.slot}.`);
    }
    const file = `${String(sound.slot).padStart(3, "0")}.wav`;
    archive[`${root}/sounds/${file}`] = backup_pcm_to_wav(pcm, rate, channels);
    if (!cached && (await storeCacheFile(cache, key, pcm))) {
      await cache?.removeEntry(`${key}.part`).catch(() => {});
    }
    soundEntries.push({ slot: sound.slot, file, name: sound.name, bytes, crc, metadata: sound.metadata });
  }

  for (const project of projects) {
    signal.throwIfAborted();
    if (project.id < 1 || projectChecksums.has(project.id))
      throw new Error(`Invalid project node ${project.id}.`);
    progress(`Backing up project ${projectEntries.length + 1}/${projects.length} (node ${project.id})`);
    const data = await read(project.id, PROJECT_LIMIT);
    const file = `project-${project.id}.tar`;
    const entry = { bytes: data.length, crc: checksum(data) };
    projectChecksums.set(project.id, entry);
    archive[`${root}/projects/${file}`] = data;
    projectEntries.push({ id: project.id, file, name: project.name, ...entry });
  }

  signal.throwIfAborted();
  progress("Packing the verified backup ZIP");
  archive[`${root}/manifest.json`] = strToU8(
    JSON.stringify(
      {
        format: 1,
        device: "EP-133",
        created,
        complete: true,
        sounds: soundEntries,
        projects: projectEntries,
      },
      null,
      2,
    ),
  );
  return {
    filename: `${root}.zip`,
    archive: zipSync(archive, { level: 0 }),
    reused,
    checksums: { samples, projects: projectChecksums },
  };
}
