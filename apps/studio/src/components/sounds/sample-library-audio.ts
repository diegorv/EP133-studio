import { fetchSampleWav } from "@/api/client";
import { sampleWavFilename } from "@/api/sample-filename";
import type { BinaryAsset } from "@/api/transport";
import type { SampleDirectoryEntry } from "@/api/types";
import { bufferToWav, bytesToBase64 } from "@/audio/preview-output";
import { type SaveResult, saveAsset } from "@/components/ui/download";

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

export async function downloadSamples(
  sounds: Array<Pick<SampleDirectoryEntry, "slot" | "name">>,
): Promise<SaveResult> {
  const [first] = sounds;
  if (!first) return "cancelled";
  const isArchive = sounds.length > 1;
  return saveAsset(
    {
      suggestedName: isArchive ? "EP-133 Samples.zip" : sampleWavFilename(first.slot, first.name),
      types: isArchive
        ? [{ accept: { "application/zip": [".zip"] } }]
        : [{ accept: { "audio/wav": [".wav"] } }],
    },
    async () => {
      if (!isArchive) return fetchSampleWav(first.slot);

      const files: Record<string, Uint8Array<ArrayBuffer>> = {};
      for (const sound of sounds) {
        const { bytes, filename } = await fetchSampleWav(sound.slot);
        files[filename] = new Uint8Array(bytes);
      }
      const zip = (await import("fflate")).zipSync(files, { level: 0 });
      const bytes = new ArrayBuffer(zip.byteLength);
      new Uint8Array(bytes).set(zip);
      return { bytes, filename: "EP-133 Samples.zip", mime: "application/zip" } satisfies BinaryAsset;
    },
  );
}
