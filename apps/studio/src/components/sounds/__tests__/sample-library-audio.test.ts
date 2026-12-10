import { unzipSync } from "fflate";
import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchSampleWav } from "@/api/client";
import type { BinaryAsset } from "@/api/transport";
import { downloadSamples } from "@/components/sounds/sample-library-audio";
import { type SaveAssetOptions, saveAsset } from "@/components/ui/download";

vi.mock("@/api/client", () => ({ fetchSampleWav: vi.fn() }));
vi.mock("@/components/ui/download", () => ({ saveAsset: vi.fn() }));

const entry = (slot: number, name: string) => ({
  slot,
  name,
  seconds: 0.1,
  bytes: 4,
  channels: 1,
  samplerate: 46875,
  ours: false,
});

function fakeFetch(filenames: Record<number, string>) {
  vi.mocked(fetchSampleWav).mockImplementation(async (slot) => ({
    bytes: new Uint8Array([slot % 256]).buffer,
    filename: filenames[slot] ?? "",
    mime: "audio/wav",
  }));
}

function fakeSave() {
  let options: SaveAssetOptions | undefined;
  let produced: BinaryAsset | undefined;
  vi.mocked(saveAsset).mockImplementation(async (nextOptions, produce) => {
    options = nextOptions;
    expect(fetchSampleWav).not.toHaveBeenCalled();
    produced = await produce();
    return "saved";
  });
  return {
    options: () => options,
    produced: () => produced,
  };
}

describe("downloadSamples", () => {
  afterEach(() => vi.clearAllMocks());

  it("names WAV files after the sound the device returned, not the listing's file name", async () => {
    fakeFetch({ 144: "144_renamed.wav" });
    const save = fakeSave();

    await expect(downloadSamples([entry(144, "know rimshot 1")])).resolves.toBe("saved");

    expect(save.options()).toEqual({
      suggestedName: "144_know_rimshot_1.wav",
      types: [{ accept: { "audio/wav": [".wav"] } }],
    });
    expect(save.produced()).toEqual({
      bytes: new Uint8Array([144]).buffer,
      filename: "144_renamed.wav",
      mime: "audio/wav",
    });
    expect(fetchSampleWav).toHaveBeenCalledWith(144);
  });

  it("zips several sounds under the device filenames in slot order", async () => {
    fakeFetch({ 144: "144_know_rimshot_1.wav", 145: "145_akkountant_rim_2.wav" });
    const save = fakeSave();

    await expect(
      downloadSamples([entry(144, "know rimshot 1"), entry(145, "akkountant rim 2")]),
    ).resolves.toBe("saved");

    expect(save.options()).toEqual({
      suggestedName: "EP-133 Samples.zip",
      types: [{ accept: { "application/zip": [".zip"] } }],
    });
    const asset = save.produced();
    if (!asset) throw new Error("expected a produced asset");
    expect(asset.filename).toBe("EP-133 Samples.zip");
    expect(asset.mime).toBe("application/zip");
    expect(fetchSampleWav).toHaveBeenCalledTimes(2);
    const files = unzipSync(new Uint8Array(asset.bytes));
    expect(Object.keys(files)).toEqual(["144_know_rimshot_1.wav", "145_akkountant_rim_2.wav"]);
    expect(new Uint8Array(files["144_know_rimshot_1.wav"] ?? [])).toEqual(new Uint8Array([144]));
    expect(new Uint8Array(files["145_akkountant_rim_2.wav"] ?? [])).toEqual(new Uint8Array([145]));
  });

  it("resolves cancelled without opening the picker for an empty list", async () => {
    await expect(downloadSamples([])).resolves.toBe("cancelled");
    expect(saveAsset).not.toHaveBeenCalled();
    expect(fetchSampleWav).not.toHaveBeenCalled();
  });
});
