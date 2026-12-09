import { unzipSync } from "fflate";
import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchSampleWav } from "@/api/client";
import { downloadSamples } from "@/components/sounds/sample-library-audio";
import { downloadBlob } from "@/components/ui/download";

vi.mock("@/api/client", () => ({ fetchSampleWav: vi.fn() }));
vi.mock("@/components/ui/download", () => ({ downloadBlob: vi.fn() }));

const entry = (slot: number) => ({
  slot,
  name: `${slot}.pcm`,
  seconds: 0.1,
  bytes: 4,
  channels: 1,
  samplerate: 46875,
  ours: false,
});

describe("downloadSamples", () => {
  afterEach(() => vi.clearAllMocks());

  it("names WAV files after the sound the device returned, not the listing's file name", async () => {
    const names: Record<number, string> = { 144: "144_know_rimshot_1.wav", 145: "145_akkountant_rim_2.wav" };
    vi.mocked(fetchSampleWav).mockImplementation(async (slot) => ({
      bytes: new Uint8Array([slot % 256]).buffer,
      filename: names[slot] ?? "",
      mime: "audio/wav",
    }));

    await downloadSamples([entry(144)]);
    expect(downloadBlob).toHaveBeenLastCalledWith(expect.any(Blob), "144_know_rimshot_1.wav");

    await downloadSamples([entry(144), entry(145)]);
    const [zip, filename] = vi.mocked(downloadBlob).mock.lastCall ?? [];
    expect(filename).toBe("EP-133 Samples.zip");
    const files = unzipSync(new Uint8Array(await (zip as Blob).arrayBuffer()));
    expect(Object.keys(files)).toEqual(["144_know_rimshot_1.wav", "145_akkountant_rim_2.wav"]);
  });
});
