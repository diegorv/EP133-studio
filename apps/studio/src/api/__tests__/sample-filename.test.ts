import { describe, expect, it } from "vitest";
import { sampleWavFilename } from "../sample-filename";

describe("sampleWavFilename", () => {
  it("pads the slot and keeps the name's letters and digits", () => {
    expect(sampleWavFilename(146, "VOX_LFREAQ vocal")).toBe("146_VOX_LFREAQ_vocal.wav");
    expect(sampleWavFilename(5, "kick")).toBe("005_kick.wav");
  });

  it("replaces punctuation and spaces with underscores", () => {
    expect(sampleWavFilename(146, "146.pcm")).toBe("146_146_pcm.wav");
    expect(sampleWavFilename(42, "é 鼓!")).toBe("042_é_鼓_.wav");
  });

  it("cuts the stem to 60 code points", () => {
    const filename = sampleWavFilename(7, "a".repeat(80));
    expect(filename).toBe(`007_${"a".repeat(56)}.wav`);
    expect(Array.from(filename.slice(0, -4))).toHaveLength(60);
  });
});
