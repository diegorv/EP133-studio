import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PadSettings } from "@/api/types";
import { usePadsStore } from "@/stores/pads-store";

const pad = (label: string, sound: number | null): PadSettings => ({
  pad: label,
  sound,
  name: null,
  channel: null,
  mode: "oneshot",
  level: 100,
  attack: 0,
  release: 0,
  pan: 0,
});

describe("pads-store readPad", () => {
  beforeEach(() => {
    usePadsStore.setState({
      devicePort: "EP-133",
      project: 8,
      group: "B",
      pads: {},
      selectedPad: "B1",
      deviceSelection: null,
      loading: false,
      saving: false,
      loaded: true,
      status: "",
      statusError: false,
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("updates the requested pad, not the first pad of the group", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        ok: true,
        result: {
          project: 8,
          pads: [pad("B.", 10), pad("B0", 11), pad("B1", 42)],
        },
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    await usePadsStore.getState().readPad("B1");

    expect(usePadsStore.getState().pads.B1?.sound).toBe(42);
    expect(usePadsStore.getState().pads["B."]).toBeUndefined();
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/pads",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ pad: "B1" }),
      }),
    );
  });

  it("summarizes and stores the requested pad from a group response", async () => {
    usePadsStore.setState({
      project: 7,
      pads: { "C.": { ...pad("C.", 99), name: "Group sound" } },
    });
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        ok: true,
        result: {
          project: 7,
          pads: [pad("C.", null), pad("C1", 21), { ...pad("C2", 42), name: "Kick" }],
        },
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    await usePadsStore.getState().readPad("C2");

    expect(usePadsStore.getState().status).toBe("C2 in project 7: Kick (slot 42)");
    expect(usePadsStore.getState().pads.C2?.sound).toBe(42);
    expect(usePadsStore.getState().pads["C."]?.sound).toBe(99);
  });

  it("falls back to the first entry when none matches the requested pad", async () => {
    usePadsStore.setState({ project: 7, pads: {} });
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        ok: true,
        result: {
          project: 7,
          pads: [{ ...pad("D0", 7), name: "Snare" }],
        },
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    await usePadsStore.getState().readPad("C2");

    expect(usePadsStore.getState().status).toBe("D0 in project 7: Snare (slot 7)");
    expect(usePadsStore.getState().pads.D0?.sound).toBe(7);
    expect(usePadsStore.getState().pads.C2).toBeUndefined();
  });
});
