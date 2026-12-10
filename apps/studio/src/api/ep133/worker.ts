/// <reference lib="webworker" />

import { PAD_KEYS } from "@ep133/core/device";
import { summarize } from "../debug-log";
import { type BackupChecksums, toCrc, verifyBackupFiles } from "./backup";
import { captureBackup, type SampleReadCheckpoint } from "./capture-backup";
import {
  checksum,
  DirectoryReader,
  design_preset,
  FileProtocol,
  FileReader,
  file_active_project,
  file_assign_pad,
  file_chunk_size,
  file_clean_sample_name,
  file_delete_sample,
  file_describe_reply,
  file_describe_request,
  file_init_payload,
  file_open_project,
  file_pad_node,
  file_play_sample,
  file_preflight_frame,
  file_projects_node,
  file_rename_sample,
  file_sample_wav,
  file_timeout_ms,
  file_write_preflight_ms,
  default as init,
  MetadataReader,
  pattern_timeline,
  render_sound,
  SampleUpload,
} from "./generated/koii_wasm.js";
import {
  type DeviceNode,
  type DevicePad,
  type Job,
  type JobResult,
  messageOf,
  type PageMessage,
  type Sound,
  type WorkerMessage,
} from "./messages";
import {
  createFrameCounter,
  handleFrame,
  UNEXPECTED_FRAME_GRACE_MS,
  UNEXPECTED_FRAME_THRESHOLD,
  UNEXPECTED_FRAME_WINDOW_MS,
} from "./unexpected-frames";
import { createWorkerTrace } from "./worker-trace";

const scope = globalThis as unknown as DedicatedWorkerGlobalScope;
const wasm = init().then(() => new FileProtocol());

function notify(message: WorkerMessage) {
  if (message.type === "send") {
    scope.postMessage(message, [message.bytes.buffer]);
  } else if (
    message.type === "done" &&
    (message.result.kind === "render" || message.result.kind === "read-sample")
  ) {
    scope.postMessage(message, [message.result.wav.buffer]);
  } else if (message.type === "done" && message.result.kind === "capture-backup") {
    scope.postMessage(message, [message.result.archive.buffer]);
  } else {
    scope.postMessage(message);
  }
}

const workerTrace = createWorkerTrace(notify);

function trace(message: string) {
  workerTrace.trace(message);
}

function progress(message: string, bytes?: { done: number; total: number }) {
  trace(`progress: ${message}`);
  notify({ type: "progress", message, bytes });
}

let operation: AbortController | undefined;
let receive: ((bytes: Uint8Array) => void) | undefined;
let captured: { token: string; checksums: BackupChecksums } | undefined;
const unexpectedFrames = createFrameCounter({
  threshold: UNEXPECTED_FRAME_THRESHOLD,
  windowMs: UNEXPECTED_FRAME_WINDOW_MS,
  graceMs: UNEXPECTED_FRAME_GRACE_MS,
  now: () => performance.now(),
});

function silence<T>(
  duration: number,
  signal: AbortSignal,
  onFrame?: (frame: Uint8Array) => T,
): Promise<void> {
  signal.throwIfAborted();
  // Shorter waits are page pacing during reads; logging them would bury the protocol.
  if (duration >= 50) trace(`wait ${duration} ms`);
  return new Promise((resolve, reject) => {
    const finish = (error?: unknown) => {
      clearTimeout(timer);
      receive = undefined;
      signal.removeEventListener("abort", abort);
      if (error !== undefined) unexpectedFrames.startGrace();
      if (error === undefined) resolve();
      else reject(error);
    };
    const abort = () => finish(signal.reason);
    const timer = setTimeout(finish, duration);
    signal.addEventListener("abort", abort, { once: true });
    if (onFrame)
      receive = (bytes) => {
        try {
          onFrame(bytes);
        } catch (error) {
          finish(error);
        }
      };
  });
}

function exchange(
  protocol: FileProtocol,
  payload: Uint8Array,
  signal: AbortSignal,
  timeout = file_timeout_ms(),
) {
  signal.throwIfAborted();
  const frame = protocol.start(payload);
  const request = workerTrace.enabled() ? file_describe_request(payload) : "";
  const sentAt = performance.now();
  trace(`-> ${request}`);
  return new Promise<Uint8Array>((resolve, reject) => {
    let timer: ReturnType<typeof setTimeout>;
    function finish(reply?: Uint8Array, error?: unknown) {
      if (workerTrace.enabled()) {
        const ms = Math.round(performance.now() - sentAt);
        trace(
          reply !== undefined
            ? `<- ${file_describe_reply(reply)} (${ms} ms)`
            : `!! ${request} failed after ${ms} ms: ${messageOf(error)}`,
        );
      }
      clearTimeout(timer);
      receive = undefined;
      signal.removeEventListener("abort", abort);
      protocol.cancel();
      // A reply can still arrive after a failed exchange; it is a late reply, not interference.
      if (reply === undefined) unexpectedFrames.startGrace();
      if (reply !== undefined) resolve(reply);
      else reject(error);
    }
    const abort = () => finish(undefined, signal.reason);
    function onTimeout() {
      try {
        timer = setTimeout(onTimeout, protocol.timeout());
      } catch (error) {
        finish(undefined, error);
      }
    }
    receive = (bytes) => {
      try {
        const reply = protocol.receive(bytes);
        if (reply !== undefined) finish(reply);
      } catch (error) {
        finish(undefined, error);
      }
    };
    signal.addEventListener("abort", abort, { once: true });
    timer = setTimeout(onTimeout, timeout);
    notify({ type: "send", bytes: new Uint8Array(frame) });
  });
}

async function list(protocol: FileProtocol, signal: AbortSignal, projects = false) {
  const reader = new DirectoryReader(projects);
  try {
    for (;;) {
      const reply = await exchange(protocol, reader.request(), signal);
      const result = reader.receive_page(reply);
      if (result !== undefined) return JSON.parse(result) as DeviceNode[];
    }
  } finally {
    reader.free();
  }
}

async function metadataFor(protocol: FileProtocol, slot: number, signal: AbortSignal) {
  const reader = new MetadataReader(slot);
  try {
    for (;;) {
      const reply = await exchange(protocol, reader.request(), signal);
      const result = reader.receive_page(reply);
      if (result !== undefined) return JSON.parse(result) as Record<string, unknown>;
    }
  } finally {
    reader.free();
  }
}

async function readFile(
  protocol: FileProtocol,
  node: number,
  limit: number,
  signal: AbortSignal,
  checkpoint?: SampleReadCheckpoint,
) {
  await exchange(protocol, file_init_payload(), signal);
  const resume = checkpoint?.resume;
  const reader = resume ? FileReader.resume(node, limit, resume) : new FileReader(node, limit);
  const checkpointInterval = 64;
  let pagesSinceCheckpoint = 0;
  let step = "opening";
  async function saveCheckpoint() {
    if (!checkpoint) return;
    const pcm = reader.checkpoint_pcm();
    if (pcm) await checkpoint.save(pcm);
  }
  try {
    for (;;) {
      const request = reader.request();
      const [, operation, high = 0, low = 0] = request;
      if (operation === 0x01) step = `page ${high * 256 + low}`;
      const reply = await exchange(protocol, request, signal);
      let bytes: Uint8Array | undefined;
      try {
        bytes = reader.receive(reply);
      } catch (error) {
        await checkpoint?.discard();
        throw error;
      }
      if (bytes !== undefined) {
        const { buffer, byteOffset, byteLength } = bytes;
        return buffer instanceof ArrayBuffer ? new Uint8Array(buffer, byteOffset, byteLength) : bytes.slice();
      }
      if (operation === 0x01) {
        if (checkpoint && ++pagesSinceCheckpoint === checkpointInterval) {
          await saveCheckpoint();
          pagesSinceCheckpoint = 0;
        }
        await silence(6, signal);
      }
    }
  } catch (error) {
    if (pagesSinceCheckpoint && !signal.aborted) await saveCheckpoint();
    throw new Error(`Could not read node ${node} (${step}): ${messageOf(error)}`);
  } finally {
    reader.free();
  }
}

async function listSounds(protocol: FileProtocol, signal: AbortSignal) {
  return (await list(protocol, signal)).filter(({ id }) => id >= 1 && id <= 999);
}

async function describeSounds(
  protocol: FileProtocol,
  nodes: DeviceNode[],
  withMetadata: boolean,
  signal: AbortSignal,
) {
  const sounds: Sound[] = [];
  for (const node of nodes) {
    if (withMetadata && sounds.length % 16 === 0)
      progress(`Reading sample metadata ${sounds.length}/${nodes.length}`);
    sounds.push(withMetadata ? await describeSound(protocol, node, signal) : soundOf(node, {}));
  }
  return sounds;
}

async function describeSound(protocol: FileProtocol, node: DeviceNode, signal: AbortSignal) {
  return soundOf(node, await metadataFor(protocol, node.id, signal));
}

function soundOf(node: DeviceNode, metadata: Record<string, unknown>): Sound {
  return {
    slot: node.id,
    name: typeof metadata.name === "string" && metadata.name ? metadata.name : node.name,
    bytes: node.bytes,
    crc: toCrc(metadata.crc),
    metadata,
  };
}

async function verifyLiveBackup(
  protocol: FileProtocol,
  nodes: DeviceNode[],
  backup: BackupChecksums,
  signal: AbortSignal,
) {
  if (nodes.length !== backup.samples.size)
    throw new Error("The selected backup does not cover this device’s sample directory");
  const projects = await list(protocol, signal, true);
  if (projects.length !== backup.projects.size)
    throw new Error("The selected backup does not cover this device’s project directory");

  for (const { id } of projects) {
    const saved = backup.projects.get(id);
    if (!saved) throw new Error(`The selected backup is missing project ${id}`);
    progress(`Checking live project ${id}`);
    const data = await readFile(protocol, id, saved.bytes, signal);
    if (data.length !== saved.bytes || checksum(data) !== saved.crc)
      throw new Error(`The backup does not match live project ${id}`);
  }

  const sounds = await describeSounds(protocol, nodes, true, signal);
  for (const sound of sounds) {
    const saved = backup.samples.get(sound.slot);
    if (!saved || saved.bytes !== sound.bytes || saved.crc !== sound.crc)
      throw new Error(`The backup does not match live audio at slot ${sound.slot}`);
  }
  signal.throwIfAborted();
  return { sounds: sounds.length, projects: projects.length };
}

async function readProject(protocol: FileProtocol, signal: AbortSignal) {
  const metadata = await metadataFor(protocol, file_projects_node(), signal);
  return file_active_project(JSON.stringify(metadata));
}

async function checkProject(protocol: FileProtocol, project: number, signal: AbortSignal) {
  if ((await readProject(protocol, signal)) !== project) {
    throw new Error("The active EP-133 project changed. Read the pads again.");
  }
}

async function readPad(protocol: FileProtocol, project: number, label: string, signal: AbortSignal) {
  const metadata = await metadataFor(protocol, file_pad_node(project, label), signal);
  if ("_raw" in metadata) throw new Error(`The EP-133 returned invalid metadata for pad ${label}`);
  const slot = toCrc(metadata.sym);
  const frame = (value: unknown) => (typeof value === "number" && Number.isInteger(value) ? value : null);
  return {
    label,
    slot: slot && slot <= 999 ? slot : null,
    trimStart: frame(metadata["sample.start"]),
    trimEnd: frame(metadata["sample.end"]),
  } satisfies DevicePad;
}

async function checkPad(protocol: FileProtocol, project: number, before: DevicePad, signal: AbortSignal) {
  await checkProject(protocol, project, signal);
  const live = await readPad(protocol, project, before.label, signal);
  if (live.slot !== before.slot || live.trimStart !== before.trimStart || live.trimEnd !== before.trimEnd) {
    throw new Error(`Pad ${before.label} changed on the EP-133. Read the pads again.`);
  }
}

function matchesDirectory(nodes: DeviceNode[], before: DeviceNode[]) {
  const baseline = new Map(before.map((node) => [node.id, node]));
  return (
    nodes.length === baseline.size &&
    nodes.every((node) => {
      const known = baseline.get(node.id);
      return known && known.name === node.name && known.bytes === node.bytes;
    })
  );
}

async function run(job: Job, signal: AbortSignal): Promise<JobResult> {
  const protocol = await wasm;
  signal.throwIfAborted();
  if (job.kind === "timeline")
    return { kind: "timeline", timeline: JSON.parse(pattern_timeline(job.text, job.channel)) };
  if (job.kind === "render") {
    const sound = render_sound(design_preset(job.preset));
    return { kind: "render", report: JSON.parse(sound.report()), wav: new Uint8Array(sound.take_wav()) };
  }

  if (job.kind === "capture-backup") captured = undefined;
  const reply = await exchange(protocol, file_init_payload(), signal);
  const chunkBytes = file_chunk_size(reply);
  if (job.kind === "pad-group") {
    const project = await readProject(protocol, signal);
    const pads: DevicePad[] = [];
    for (const key of PAD_KEYS) {
      pads.push(await readPad(protocol, project, `${job.group}${key}`, signal));
    }
    await checkProject(protocol, project, signal);
    return { kind: "pad-group", group: job.group, project, pads };
  }
  if (job.kind === "play-pad") {
    if (!job.before.slot) throw new Error("This pad has no sample");
    await checkPad(protocol, job.project, job.before, signal);
    return { kind: "play-pad" };
  }
  if (job.kind === "play-sample") {
    await exchange(protocol, file_play_sample(job.slot), signal);
    return { kind: "play-sample" };
  }
  if (job.kind === "open-project") {
    const { project } = job;
    const activate = file_open_project(project, 0);
    const selectGroup = file_open_project(project, 1);
    const selectPad = file_open_project(project, 2);
    const previous = await readProject(protocol, signal);
    if (previous === project) return { kind: "open-project", project, previous };
    await silence(file_write_preflight_ms(), signal, file_preflight_frame);
    await exchange(protocol, activate, signal);
    await silence(300, signal, file_preflight_frame);
    if ((await readProject(protocol, signal)) !== project) {
      throw new Error(`The EP-133 stayed on project ${previous}`);
    }
    await exchange(protocol, selectGroup, signal);
    await exchange(protocol, selectPad, signal);
    // Starting playback right after a switch can flood MIDI notes while the sequencer loads.
    progress(`Waiting for project ${project} to load`);
    await silence(6000, signal, file_preflight_frame);
    return { kind: "open-project", project, previous };
  }
  if (job.kind === "sample-names") {
    const names: Array<{ slot: number; name: string | null }> = [];
    for (const slot of job.slots) {
      try {
        const { name } = await metadataFor(protocol, slot, signal);
        names.push({ slot, name: typeof name === "string" && name ? name : null });
      } catch (error) {
        // A slot deleted since the listing must not stop the other names.
        if (signal.aborted) throw error;
        names.push({ slot, name: null });
      }
    }
    return { kind: "sample-names", names };
  }
  const nodes = await listSounds(protocol, signal);

  if (job.kind === "read-sample") {
    const { slot } = job;
    const node = nodes.find(({ id }) => id === slot);
    if (!node) throw new Error(`Slot ${slot} does not contain a sample`);
    const metadata = await metadataFor(protocol, slot, signal);
    progress(`Reading ${node.bytes} PCM bytes from slot ${slot}`);
    const pcm = await readFile(protocol, slot, node.bytes, signal);
    const wav = file_sample_wav(slot, node.bytes, JSON.stringify(metadata), pcm);
    const name = typeof metadata.name === "string" && metadata.name ? metadata.name : node.name;
    return { kind: "read-sample", name, wav: new Uint8Array(wav) };
  }

  if (job.kind === "directory") {
    const sounds = await describeSounds(protocol, nodes, job.metadata, signal);
    return { kind: "directory", sounds, chunkBytes };
  }
  if (job.kind === "backup") {
    if (nodes.length === 0) progress("No occupied sample slots found");
    const backup = await verifyBackupFiles(job.files, signal);
    return { kind: "backup", ...(await verifyLiveBackup(protocol, nodes, backup, signal)) };
  }
  if (job.kind === "capture-backup") {
    const sounds = await describeSounds(protocol, nodes, true, signal);
    const projects = await list(protocol, signal, true);
    const { checksums, ...backup } = await captureBackup(
      sounds,
      projects,
      (id, limit, checkpoint) => readFile(protocol, id, limit, signal, checkpoint),
      job.seed,
      signal,
      progress,
    );
    const token = crypto.randomUUID();
    captured = { token, checksums };
    return { kind: "capture-backup", token, ...backup, sounds: sounds.length, projects: projects.length };
  }
  if (job.kind === "protect-backup") {
    if (captured?.token !== job.token)
      throw new Error("This session no longer has that backup. Verify the extracted ZIP after reconnecting.");
    return {
      kind: "protect-backup",
      ...(await verifyLiveBackup(protocol, nodes, captured.checksums, signal)),
    };
  }

  // Like TE's EP Sample Tool, writes need no backup.
  if (job.kind === "rename-sample") {
    const { slot, expectedName } = job;
    const node = nodes.find(({ id }) => id === slot);
    if (!node) throw new Error(`Slot ${slot} is empty`);
    const name = file_clean_sample_name(job.name);
    const before = await describeSound(protocol, node, signal);
    if (before.name === name) return { kind: "rename-sample", sound: before };
    // The browser library may list a slot by its file name ("146.pcm") rather than its sound name.
    if (expectedName !== before.name && expectedName !== node.name)
      throw new Error(`Slot ${slot} changed; refresh the library and try again`);
    progress(`Listening for device diagnostics before renaming slot ${slot}`);
    await silence(file_write_preflight_ms(), signal, file_preflight_frame);
    await exchange(protocol, file_rename_sample(slot, name), signal);
    await silence(300, signal, file_preflight_frame);
    const after = await describeSound(protocol, node, signal);
    if (after.name !== name) throw new Error(`The EP-133 didn't keep the name of slot ${slot}`);
    return { kind: "rename-sample", sound: after };
  }
  if (job.kind === "delete-sample") {
    const { slot } = job;
    if (!nodes.some(({ id }) => id === slot)) throw new Error(`Slot ${slot} does not contain a sample`);
    progress(`Listening for device diagnostics before deleting slot ${slot}`);
    await silence(file_write_preflight_ms(), signal, file_preflight_frame);
    // The same 10 s allowance as koii-device's delete_sound.
    await exchange(protocol, file_delete_sample(slot), signal, 10_000);
    const after = await listSounds(protocol, signal);
    if (after.some(({ id }) => id === slot))
      throw new Error(`Slot ${slot} is still listed after deleting it`);
    if (
      !matchesDirectory(
        after,
        nodes.filter(({ id }) => id !== slot),
      )
    )
      throw new Error(`The EP-133 sample directory changed while deleting slot ${slot}`);
    return { kind: "delete-sample" };
  }
  if (job.kind === "assign-pad") {
    const { project, before, slot } = job;
    const sound = nodes.find(({ id }) => id === slot);
    if (!sound) throw new Error(`Slot ${slot} does not contain a sample`);
    const metadata = await metadataFor(protocol, slot, signal);
    const channels = toCrc(metadata.channels) || 1;
    const frames = sound.bytes / channels / 2;
    if (!Number.isInteger(frames) || frames < 1) throw new Error(`Slot ${slot} has an invalid PCM length`);
    const request = file_assign_pad(file_pad_node(project, before.label), slot, frames);
    await silence(file_write_preflight_ms(), signal, file_preflight_frame);
    await checkPad(protocol, project, before, signal);
    await exchange(protocol, request, signal);
    await silence(300, signal, file_preflight_frame);
    const pad = await readPad(protocol, project, before.label, signal);
    if (pad.slot !== slot || pad.trimStart !== 0 || pad.trimEnd !== frames) {
      throw new Error(`Pad ${before.label} did not retain the assignment and trim. Read the pads again.`);
    }
    await checkProject(protocol, project, signal);
    return { kind: "assign-pad", pad };
  }
  const { slot, name } = job;
  if (!Number.isInteger(slot) || slot < 1 || slot > 999) throw new Error("Choose a slot from 1 to 999");
  if (nodes.some(({ id }) => id === slot)) throw new Error(`Slot ${slot} is occupied. Select an empty slot.`);
  const upload =
    "pcm" in job
      ? SampleUpload.from_pcm(slot, job.pcm, name, job.channels, JSON.stringify(job.settings))
      : new SampleUpload(slot, job.wav, name, true);
  let lastReportedBytes = 0;
  try {
    progress(`Listening for device diagnostics before writing slot ${slot}`);
    await silence(file_write_preflight_ms(), signal, file_preflight_frame);
    for (;;) {
      const step = upload.request();
      const { delay_ms: delay, timeout_ms: timeout } = step;
      const payload = step.take_payload();
      if (delay > 0) await silence(delay, signal, file_preflight_frame);
      const result = upload.receive(await exchange(protocol, payload, signal, timeout));
      if (result === undefined) continue;
      const update = JSON.parse(result) as
        | { stage: "opened" }
        | { stage: "writing"; done: number; total: number }
        | { stage: "complete"; sound: Sound };
      switch (update.stage) {
        case "opened":
          progress(`Opened slot ${slot}`);
          break;
        case "writing":
          if (update.done === update.total || update.done - lastReportedBytes >= 4096) {
            lastReportedBytes = update.done;
            progress(`Writing ${update.done}/${update.total} PCM bytes`, {
              done: update.done,
              total: update.total,
            });
          }
          break;
        case "complete": {
          progress(`Reading PCM back from slot ${slot}`);
          const pcm = await readFile(protocol, slot, update.sound.bytes, signal);
          if (pcm.length !== update.sound.bytes || checksum(pcm) !== update.sound.crc) {
            throw new Error(`Slot ${slot} PCM readback did not match its verified CRC-32`);
          }
          await exchange(protocol, file_init_payload(), signal);
          const after = await listSounds(protocol, signal);
          const added = after.find(({ id }) => id === slot);
          const prior = after.filter(({ id }) => id !== slot);
          if (!added || added.bytes !== update.sound.bytes || !matchesDirectory(prior, nodes))
            throw new Error(`The EP-133 sample directory changed while writing slot ${slot}`);
          return { kind: "upload", sound: update.sound, occupied: nodes.length + 1 };
        }
      }
    }
  } finally {
    upload.free();
  }
}

scope.onmessage = ({ data }: MessageEvent<PageMessage>) => {
  if (data.type === "debug") {
    workerTrace.setEnabled(data.enabled);
    return;
  }
  if (data.type === "frame") {
    handleFrame(data.bytes, { receive, counter: unexpectedFrames, trace, notify });
    return;
  }
  if (data.type === "cancel") {
    trace("cancel: device session ended");
    unexpectedFrames.startGrace();
    captured = undefined;
    operation?.abort(new Error("Device session ended"));
    return;
  }
  const { id, job } = data;
  if (operation) {
    notify({ type: "error", id, message: "A Studio operation is already running" });
    return;
  }
  const controller = new AbortController();
  operation = controller;
  const startedAt = performance.now();
  const elapsed = () => Math.round(performance.now() - startedAt);
  trace(`job #${id} ${job.kind} start ${summarize(job)}`);
  void run(job, controller.signal)
    .then(
      (result) => {
        trace(`job #${id} ${job.kind} done in ${elapsed()} ms ${summarize(result)}`);
        notify({ type: "done", id, result });
      },
      (error) => {
        trace(`job #${id} ${job.kind} failed in ${elapsed()} ms: ${messageOf(error)}`);
        notify({ type: "error", id, message: messageOf(error) });
      },
    )
    .finally(() => {
      operation = undefined;
    });
};
