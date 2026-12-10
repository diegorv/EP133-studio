import type { BinaryAsset, ScoreFormat } from "@/api/transport";
import { studioToaster } from "@/components/ui/toast";

export type SaveResult = "saved" | "cancelled" | "failed";

export interface SaveAssetOptions {
  suggestedName: string;
  types: SaveFilePickerAcceptType[];
  signal?: AbortSignal;
}

export const SCORE_SAVE_OPTIONS: Record<ScoreFormat, SaveAssetOptions> = {
  midi: {
    suggestedName: "pattern.mid",
    types: [{ accept: { "audio/midi": [".mid"] } }],
  },
  musicxml: {
    suggestedName: "pattern.musicxml",
    types: [{ accept: { "application/vnd.recordare.musicxml+xml": [".musicxml"] } }],
  },
};

function isAbortError(error: unknown): boolean {
  return typeof error === "object" && error !== null && "name" in error && error.name === "AbortError";
}

async function abortQuietly(writable: SaveFileWritable) {
  try {
    await writable.abort();
  } catch {
    // The original failure is the one worth reporting.
  }
}

export async function saveAsset(
  options: SaveAssetOptions,
  produce: () => Promise<BinaryAsset>,
): Promise<SaveResult> {
  if (!window.showSaveFilePicker) {
    let asset: BinaryAsset;
    try {
      asset = await produce();
      if (options.signal?.aborted) return "cancelled";
      downloadBlob(new Blob([asset.bytes], { type: asset.mime }), asset.filename);
      return "saved";
    } catch (error) {
      if (options.signal?.aborted) return "cancelled";
      studioToaster.error("exportFailed", error);
      return "failed";
    }
  }

  let handle: SaveFileHandle;
  try {
    handle = await window.showSaveFilePicker({
      suggestedName: options.suggestedName,
      types: options.types,
    });
  } catch (error) {
    if (isAbortError(error)) return "cancelled";
    studioToaster.error("saveFailed", error);
    return "failed";
  }

  let asset: BinaryAsset;
  try {
    asset = await produce();
  } catch (error) {
    if (options.signal?.aborted) return "cancelled";
    studioToaster.error("exportFailed", error);
    return "failed";
  }

  if (options.signal?.aborted) return "cancelled";

  let writable: SaveFileWritable | undefined;
  try {
    writable = await handle.createWritable();
    await writable.write(asset.bytes);
    if (options.signal?.aborted) {
      await abortQuietly(writable);
      return "cancelled";
    }
    await writable.close();
    return "saved";
  } catch (error) {
    if (writable) await abortQuietly(writable);
    studioToaster.error("saveFailed", error);
    return "failed";
  }
}

export async function downloadAsset(request: Promise<BinaryAsset>) {
  try {
    const { bytes, filename, mime } = await request;
    downloadBlob(new Blob([bytes], { type: mime }), filename);
  } catch (error) {
    studioToaster.error("exportFailed", error);
  }
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  try {
    link.click();
  } finally {
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
