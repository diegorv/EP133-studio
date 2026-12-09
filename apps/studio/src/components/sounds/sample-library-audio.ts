import { fetchSampleWav } from "@/api/client";
import type { SampleDirectoryEntry } from "@/api/types";
import { bufferToWav, bytesToBase64 } from "@/audio/preview-output";
import { downloadBlob } from "@/components/ui/download";

export async function encodeSampleFile(file: File) {
  const audio = await new OfflineAudioContext(2, 1, 46875).decodeAudioData(await file.arrayBuffer());
  if (audio.numberOfChannels > 2 || audio.duration > 20) {
    throw new Error(`${file.name}: choose mono or stereo audio up to 20 seconds.`);
  }
  return {
    pcm: bytesToBase64(bufferToWav(audio).subarray(44)),
    channels: audio.numberOfChannels,
    name: file.name.replace(/\.[^.]+$/, "") || file.name,
  };
}

export async function readSampleWave(slot: number, signal: AbortSignal): Promise<AudioBuffer> {
  const { bytes: wav } = await fetchSampleWav(slot, { preview: true, signal });
  const rate = new DataView(wav).getUint32(24, true);
  return new OfflineAudioContext(1, 1, rate).decodeAudioData(wav);
}

export async function downloadSamples(sounds: SampleDirectoryEntry[]) {
  const files: Record<string, Uint8Array<ArrayBuffer>> = {};
  // The listing may only know a slot's file name; the download carries the sound's own name.
  for (const sound of sounds) {
    const { bytes, filename } = await fetchSampleWav(sound.slot);
    files[filename] = new Uint8Array(bytes);
  }

  const single = Object.keys(files)[0];
  if (!single) return;
  const isArchive = sounds.length > 1;
  const name = isArchive ? "EP-133 Samples.zip" : single;
  const bytes = isArchive ? (await import("fflate")).zipSync(files, { level: 0 }) : files[name];
  if (!bytes) return;

  downloadBlob(new Blob([bytes], { type: isArchive ? "application/zip" : "audio/wav" }), name);
}
