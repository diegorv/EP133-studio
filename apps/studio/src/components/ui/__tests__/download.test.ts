import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BinaryAsset } from "@/api/transport";
import { saveAsset } from "@/components/ui/download";
import { studioToaster } from "@/components/ui/toast";

const MIDI_OPTIONS = {
  suggestedName: "pattern.mid",
  types: [{ accept: { "audio/midi": [".mid"] } }],
};

function asset(): BinaryAsset {
  return {
    bytes: new Uint8Array([1, 2, 3]).buffer,
    filename: "from-server.mid",
    mime: "audio/midi",
  };
}

function stubPicker() {
  const calls: string[] = [];
  const writable = {
    write: vi.fn(async (_data: ArrayBuffer | Uint8Array | Blob) => {
      calls.push("write");
    }),
    close: vi.fn(async () => {
      calls.push("close");
    }),
    abort: vi.fn(async (_reason?: unknown) => {
      calls.push("abort");
    }),
  };
  const handle = {
    createWritable: vi.fn(async () => {
      calls.push("createWritable");
      return writable;
    }),
  };
  const picker = vi.fn(async (_options: unknown) => {
    calls.push("picker");
    return handle;
  });
  vi.stubGlobal("showSaveFilePicker", picker);
  return { calls, writable, handle, picker };
}

describe("saveAsset", () => {
  let errorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    errorSpy = vi.spyOn(studioToaster, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("opens the picker before produce, then writes the asset and closes", async () => {
    const { calls, writable, picker } = stubPicker();
    const produce = vi.fn(async () => {
      calls.push("produce");
      return asset();
    });

    const result = saveAsset(MIDI_OPTIONS, produce);

    expect(picker).toHaveBeenCalledWith(MIDI_OPTIONS);
    expect(produce).not.toHaveBeenCalled();

    await expect(result).resolves.toBe("saved");
    expect(calls).toEqual(["picker", "produce", "createWritable", "write", "close"]);
    expect(writable.write).toHaveBeenCalledTimes(1);
    expect(writable.write).toHaveBeenCalledWith(asset().bytes);
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("returns cancelled without producing or toasting when the picker aborts", async () => {
    const picker = vi.fn(async () => {
      throw new DOMException("cancelled", "AbortError");
    });
    vi.stubGlobal("showSaveFilePicker", picker);
    const produce = vi.fn(async () => asset());

    await expect(saveAsset(MIDI_OPTIONS, produce)).resolves.toBe("cancelled");
    expect(produce).not.toHaveBeenCalled();
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("returns failed with a saveFailed toast and no fallback for other picker errors", async () => {
    const error = new DOMException("denied", "SecurityError");
    const picker = vi.fn(async () => {
      throw error;
    });
    vi.stubGlobal("showSaveFilePicker", picker);
    const produce = vi.fn(async () => asset());
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

    await expect(saveAsset(MIDI_OPTIONS, produce)).resolves.toBe("failed");
    expect(produce).not.toHaveBeenCalled();
    expect(errorSpy).toHaveBeenCalledWith("saveFailed", error);
    expect(click).not.toHaveBeenCalled();
  });

  it("returns failed with an exportFailed toast and no writable when produce fails", async () => {
    const { handle } = stubPicker();
    const error = new Error("bad notation");
    const produce = vi.fn(async () => {
      throw error;
    });

    await expect(saveAsset(MIDI_OPTIONS, produce)).resolves.toBe("failed");
    expect(handle.createWritable).not.toHaveBeenCalled();
    expect(errorSpy).toHaveBeenCalledWith("exportFailed", error);
  });

  it("returns failed with saveFailed when createWritable fails", async () => {
    const { handle } = stubPicker();
    const error = new Error("no writable");
    handle.createWritable.mockRejectedValueOnce(error);

    await expect(saveAsset(MIDI_OPTIONS, async () => asset())).resolves.toBe("failed");
    expect(errorSpy).toHaveBeenCalledWith("saveFailed", error);
  });

  it("aborts and returns failed with saveFailed when write fails", async () => {
    const { writable, picker } = stubPicker();
    const error = new Error("write failed");
    writable.write.mockRejectedValueOnce(error);

    await expect(saveAsset(MIDI_OPTIONS, async () => asset())).resolves.toBe("failed");
    expect(picker).toHaveBeenCalledTimes(1);
    expect(writable.abort).toHaveBeenCalledTimes(1);
    expect(writable.close).not.toHaveBeenCalled();
    expect(errorSpy).toHaveBeenCalledWith("saveFailed", error);
  });

  it("aborts and returns failed with saveFailed when close fails", async () => {
    const { writable } = stubPicker();
    const error = new Error("close failed");
    writable.close.mockRejectedValueOnce(error);

    await expect(saveAsset(MIDI_OPTIONS, async () => asset())).resolves.toBe("failed");
    expect(writable.abort).toHaveBeenCalledTimes(1);
    expect(errorSpy).toHaveBeenCalledWith("saveFailed", error);
  });

  it("returns cancelled without a writable when the signal aborts before produce resolves", async () => {
    const { handle } = stubPicker();
    const controller = new AbortController();
    const produce = vi.fn(async () => {
      controller.abort();
      return asset();
    });

    await expect(saveAsset({ ...MIDI_OPTIONS, signal: controller.signal }, produce)).resolves.toBe(
      "cancelled",
    );
    expect(handle.createWritable).not.toHaveBeenCalled();
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("returns cancelled without a writable or toast when the signal aborts before produce rejects", async () => {
    const { handle } = stubPicker();
    const controller = new AbortController();
    const produce = vi.fn(async () => {
      controller.abort();
      throw new Error("late failure");
    });

    await expect(saveAsset({ ...MIDI_OPTIONS, signal: controller.signal }, produce)).resolves.toBe(
      "cancelled",
    );
    expect(handle.createWritable).not.toHaveBeenCalled();
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("aborts without closing when the signal aborts after write", async () => {
    const { writable } = stubPicker();
    const controller = new AbortController();
    writable.write.mockImplementationOnce(async () => {
      controller.abort();
    });

    await expect(
      saveAsset({ ...MIDI_OPTIONS, signal: controller.signal }, async () => asset()),
    ).resolves.toBe("cancelled");
    expect(writable.abort).toHaveBeenCalledTimes(1);
    expect(writable.close).not.toHaveBeenCalled();
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("downloads the transport filename and mime when the picker is unavailable", async () => {
    const blobs: Blob[] = [];
    const downloads: string[] = [];
    vi.spyOn(URL, "createObjectURL").mockImplementation((source) => {
      if (!(source instanceof Blob)) throw new Error("expected a blob");
      blobs.push(source);
      return "blob:asset";
    });
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      downloads.push(this.download);
    });

    const source = asset();
    await expect(saveAsset(MIDI_OPTIONS, async () => source)).resolves.toBe("saved");

    expect(downloads).toEqual(["from-server.mid"]);
    expect(blobs).toHaveLength(1);
    const [blob] = blobs;
    if (!blob) throw new Error("expected a blob");
    expect(blob.type).toBe("audio/midi");
    expect(new Uint8Array(await blob.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3]));
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("returns failed with exportFailed and no download when produce fails in the fallback", async () => {
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    const createObjectURL = vi.spyOn(URL, "createObjectURL");
    const error = new Error("bad notation");

    await expect(
      saveAsset(MIDI_OPTIONS, async () => {
        throw error;
      }),
    ).resolves.toBe("failed");

    expect(click).not.toHaveBeenCalled();
    expect(createObjectURL).not.toHaveBeenCalled();
    expect(errorSpy).toHaveBeenCalledWith("exportFailed", error);
  });

  it("returns cancelled without a download or toast when the fallback produce aborts then rejects", async () => {
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    const createObjectURL = vi.spyOn(URL, "createObjectURL");
    const controller = new AbortController();
    const produce = vi.fn(async () => {
      controller.abort();
      throw new Error("late failure");
    });

    await expect(saveAsset({ ...MIDI_OPTIONS, signal: controller.signal }, produce)).resolves.toBe(
      "cancelled",
    );

    expect(click).not.toHaveBeenCalled();
    expect(createObjectURL).not.toHaveBeenCalled();
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("returns cancelled without a download when the fallback produce aborts then resolves", async () => {
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    const createObjectURL = vi.spyOn(URL, "createObjectURL");
    const controller = new AbortController();
    const produce = vi.fn(async () => {
      controller.abort();
      return asset();
    });

    await expect(saveAsset({ ...MIDI_OPTIONS, signal: controller.signal }, produce)).resolves.toBe(
      "cancelled",
    );

    expect(click).not.toHaveBeenCalled();
    expect(createObjectURL).not.toHaveBeenCalled();
    expect(errorSpy).not.toHaveBeenCalled();
  });
});
