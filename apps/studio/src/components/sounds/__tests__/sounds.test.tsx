import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DesignPreview, DesignSchema, SoundDesign } from "@/api/types";
import { PackListPanel } from "@/components/sounds/PackListPanel";
import { PadMapPanel } from "@/components/sounds/PadMapPanel";
import { SampleLibrary } from "@/components/sounds/SampleLibrary";
import { SoundDesigner } from "@/components/sounds/SoundDesigner";
import { studioToaster } from "@/components/ui/toast";
import { useDesignerStore } from "@/stores/designer-store";
import { useDeviceStore } from "@/stores/device-store";
import { usePacksStore } from "@/stores/packs-store";
import { usePadsStore } from "@/stores/pads-store";
import { realtimeBus } from "@/stores/realtime-bus";
import { useStudioStore } from "@/stores/studio-store";

const MOCK_SCHEMA: DesignSchema = {
  rate: 46875,
  max_seconds: 20,
  max_layers: 4,
  design: [
    {
      name: "length",
      label: "length",
      default: 0.4,
      scale: "log",
      low: 0.02,
      high: 4,
      unit: "s",
      decimals: 2,
    },
  ],
  layer: [{ name: "level", label: "level", default: 1, scale: "lin", low: 0, high: 1, decimals: 2 }],
  amp: [
    {
      name: "attack",
      label: "attack",
      default: 0.001,
      scale: "log",
      low: 0,
      high: 1,
      unit: "s",
      decimals: 3,
    },
  ],
  pitch_env: [
    {
      name: "amount",
      label: "amount",
      default: 0,
      scale: "lin",
      low: -48,
      high: 48,
      unit: "st",
      decimals: 1,
    },
  ],
  filter: [{ name: "type", label: "type", default: "off", scale: "choice", choices: ["off", "lowpass"] }],
  lfo: [{ name: "target", label: "target", default: "pitch", scale: "choice", choices: ["pitch", "cutoff"] }],
  instrument: [
    { name: "playmode", label: "playmode", default: "oneshot", scale: "choice", choices: ["oneshot", "key"] },
  ],
  engines: {
    sine: {
      label: "sine",
      help: "Sine",
      params: [
        {
          name: "pitch",
          label: "pitch",
          default: 55,
          scale: "log",
          low: 20,
          high: 4000,
          unit: "Hz",
          decimals: 1,
        },
      ],
    },
  },
  effects: {
    drive: {
      label: "drive",
      params: [{ name: "amount", label: "amount", default: 0.3, scale: "lin", low: 0, high: 1, decimals: 2 }],
    },
  },
  presets: { drums: ["kick", "snare"] },
  kit_styles: ["808", "lofi"],
};

const MOCK_DESIGN: SoundDesign = {
  name: "kick",
  length: 0.4,
  stereo: false,
  normalise: -1,
  layers: [
    {
      engine: "sine",
      level: 1,
      pan: 0,
      pitch: 0,
      delay: 0,
      params: { pitch: 55 },
      amp: { attack: 0.001, hold: 0.02, decay: 0.2, sustain: 0, release: 0.05, curve: 1 },
      pitch_env: { amount: 0, time: 0.04 },
      filter: { type: "off", cutoff: 2000, end: 2000, time: 0.1, resonance: 0.2 },
      lfos: [],
    },
  ],
  effects: [],
  instrument: {
    playmode: "oneshot",
    root: "auto",
    loop: "off",
    attack: 0,
    release: 0,
    amplitude: 100,
    tempo: "off",
    bpm: 120,
    bars: 1,
  },
};

const MOCK_PREVIEW: DesignPreview = {
  design: MOCK_DESIGN,
  wav: "AAAA",
  analysis: {
    seconds: 0.4,
    channels: 1,
    pitch: { frequency: 55, confidence: 0.9, name: "A1", cents: 0 },
    peak_db: -1,
    rms_db: -8,
    lufs: -10,
    brightness: 220,
    attack: 0.002,
    decay: 0.3,
    spectrum: [-30, -10],
    spectrogram: [[-30, -10]],
    spectrum_range: [20, 20000],
    spectrogram_range: [20, 20000],
  },
  device: {
    settings: {
      "sound.playmode": "oneshot",
      "sound.rootnote": "auto",
      "sound.loopstart": -1,
      "sound.loopend": -1,
    },
    notes: [],
    seconds: 0.4,
    bytes: 12000,
    upload_seconds: 1,
  },
  similar: [],
  fingerprints: { ready: true, building: false },
};

describe("M4 sounds view components", () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    window.localStorage.clear();
    Element.prototype.getAnimations = () => [];
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    vi.stubGlobal(
      "AudioContext",
      class FakeAudioContext {
        currentTime = 0;
        destination = {};
        resume = vi.fn().mockResolvedValue(undefined);
        decodeAudioData = vi.fn().mockResolvedValue({
          length: 512,
          duration: 0.01,
          sampleRate: 44100,
          numberOfChannels: 1,
          getChannelData: () => new Float32Array(512),
        });
        createBufferSource = vi.fn().mockReturnValue({
          buffer: null,
          loop: false,
          loopStart: 0,
          loopEnd: 0,
          connect: vi.fn(),
          start: vi.fn(),
          stop: vi.fn(),
          onended: null,
        });
      },
    );

    fetchMock = vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/api/pads")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            ok: true,
            result: {
              project: 1,
              pads: [
                {
                  pad: "A.",
                  sound: 12,
                  name: "808 kick",
                  channel: null,
                  mode: "oneshot",
                  level: 100,
                  attack: 0,
                  release: 0,
                  pan: 0,
                },
              ],
            },
          }),
        };
      }
      if (url.includes("/api/packs")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            ok: true,
            result: {
              packs: [
                {
                  name: "tape-kit",
                  title: "Tape Kit",
                  description: "Dusty drums",
                  credits: [],
                  samples: 12,
                  bytes: 2_400_000,
                  songs: ["set"],
                  patterns: 3,
                  installed: null,
                },
              ],
              status: { running: false },
            },
          }),
        };
      }
      if (url.includes("/api/pack_install")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            ok: true,
            result: { running: true, pack: "tape-kit", stage: "uploading", done: 1, total: 12 },
          }),
        };
      }
      if (url.includes("/api/design_schema")) {
        return { ok: true, status: 200, json: async () => ({ ok: true, result: MOCK_SCHEMA }) };
      }
      if (url.includes("/api/design_library")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            ok: true,
            result: {
              designs: [],
              sources: [{ id: "src-1", name: "vinyl loop", origin: "file", seconds: 2.1, channels: 1 }],
            },
          }),
        };
      }
      if (url.includes("/api/design_preset")) {
        return { ok: true, status: 200, json: async () => ({ ok: true, result: MOCK_DESIGN }) };
      }
      if (url.includes("/api/design_preview")) {
        return { ok: true, status: 200, json: async () => ({ ok: true, result: MOCK_PREVIEW }) };
      }
      if (url.includes("/api/source_get")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            ok: true,
            result: {
              info: { id: "src-1", name: "vinyl loop", origin: "file", seconds: 2.1, channels: 1 },
              wav: "AAAA",
              analysis: MOCK_PREVIEW.analysis,
              onsets: [0, 0.5],
              fits_device: true,
            },
          }),
        };
      }
      if (url.includes("/api/kit_status")) {
        return { ok: true, status: 200, json: async () => ({ ok: true, result: { running: false } }) };
      }
      if (url.includes("/api/kit")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            ok: true,
            result: [{ pad: "A.", role: "kick", design: { ...MOCK_DESIGN, name: "Kit kick" } }],
          }),
        };
      }
      return { ok: true, status: 200, json: async () => ({ ok: true, result: "ok" }) };
    });
    vi.stubGlobal("fetch", fetchMock);

    usePadsStore.setState({
      project: null,
      group: "A",
      pads: {},
      selectedPad: "A.",
      deviceSelection: null,
      loading: false,
      saving: false,
      loaded: false,
      status: "",
      statusError: false,
    });
    usePacksStore.setState({
      packs: [],
      status: null,
      loading: false,
      busy: false,
      loaded: false,
      error: null,
      selectedProjects: {},
    });
    useDesignerStore.setState({
      loaded: false,
      loading: false,
      schema: null,
      library: { designs: [], sources: [] },
      tab: "design",
      design: null,
      layerKeys: [],
      effectKeys: [],
      lfoKeys: {},
      savedName: null,
      preview: null,
      previewBuffer: null,
      variations: [],
      kitItems: [],
      kitStyle: null,
      sourceEdits: [],
    });
    useStudioStore.setState({
      view: "sounds",
      server: {
        connection: { connected: true, port: "EP-133", channel: 1, simulated: false, listening: false },
        ports: ["EP-133"],
        port_error: null,
        playing: null,
        library: { patterns: [{ name: "intro", text: "kick: x...\n" }], songs: [] },
        kit: { aliases: {}, custom: {}, pads: [] },
        activity: [],
        pass: null,
      },
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("auditions the focused slot without reading a waveform or clearing the multi-selection", async () => {
    useDeviceStore.setState({
      directory: null,
      loadingDirectory: false,
      directoryError: null,
      libraryBusy: false,
    });
    const sounds = [
      {
        slot: 100,
        name: "First snare",
        seconds: 0.2,
        bytes: 18800,
        channels: 1,
        samplerate: 46875,
        ours: false,
      },
      {
        slot: 101,
        name: "Second snare",
        seconds: 0.4,
        bytes: 37600,
        channels: 1,
        samplerate: 46875,
        ours: false,
      },
    ];
    const fetchMock = vi.fn().mockImplementation(async (input: RequestInfo | URL) => ({
      ok: true,
      json: async () => ({
        ok: true,
        result:
          String(input) === "/api/sample_directory"
            ? { sounds, occupied: 2, empty: 997, bytes: 56400 }
            : null,
      }),
    }));
    vi.stubGlobal("fetch", fetchMock);
    render(<SampleLibrary />);
    fireEvent.click(await screen.findByRole("tab", { name: /Snare/i }));
    const first = await screen.findByRole("button", { name: /100 First snare/ });
    const second = screen.getByRole("button", { name: /101 Second snare/ });
    fireEvent.keyDown(first, { key: "ArrowDown", shiftKey: true });
    expect(first).toHaveAttribute("aria-pressed", "true");
    expect(second).toHaveAttribute("aria-pressed", "true");
    expect(second).toHaveFocus();
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/play_sample",
        expect.objectContaining({ body: JSON.stringify({ slot: 101 }) }),
      ),
    );
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes("sample.wav"))).toBe(false);
    expect(screen.getByRole("button", { name: "Download (2)" })).toBeEnabled();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Show waveform" })));
    expect(fetchMock).toHaveBeenCalledWith("/api/sample.wav?slot=101&preview=1", expect.anything());
  });

  function twoSoundFetch(sampleWav?: () => Promise<unknown>) {
    const sounds = [
      {
        slot: 100,
        name: "First snare",
        seconds: 0.2,
        bytes: 18800,
        channels: 1,
        samplerate: 46875,
        ours: false,
      },
      {
        slot: 101,
        name: "Second snare",
        seconds: 0.4,
        bytes: 37600,
        channels: 1,
        samplerate: 46875,
        ours: false,
      },
    ];
    return vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === "/api/sample_directory") {
        return {
          ok: true,
          json: async () => ({
            ok: true,
            result: { sounds, occupied: 2, empty: 997, bytes: 56400 },
          }),
        };
      }
      if (url.includes("/api/sample.wav") && sampleWav) return sampleWav();
      return { ok: true, json: async () => ({ ok: true, result: null }) };
    });
  }

  async function renderTwoSelectedSounds(fetchMock: ReturnType<typeof vi.fn>) {
    useDeviceStore.setState({
      directory: null,
      loadingDirectory: false,
      directoryError: null,
      libraryBusy: false,
    });
    vi.stubGlobal("fetch", fetchMock);
    render(<SampleLibrary />);
    fireEvent.click(await screen.findByRole("tab", { name: /Snare/i }));
    const first = await screen.findByRole("button", { name: /100 First snare/ });
    fireEvent.keyDown(first, { key: "ArrowDown", shiftKey: true });
    return screen.getByRole("button", { name: "Download (2)" });
  }

  it("opens the zip save picker inside the download click", async () => {
    const picker = vi.fn(() => new Promise<never>(() => {}));
    vi.stubGlobal("showSaveFilePicker", picker);
    const download = await renderTwoSelectedSounds(twoSoundFetch());

    fireEvent.click(download);

    expect(picker).toHaveBeenCalledWith({
      suggestedName: "EP-133 Samples.zip",
      types: [{ accept: { "application/zip": [".zip"] } }],
    });
  });

  it("reads nothing and leaves no status when the download picker is cancelled", async () => {
    const errorSpy = vi.spyOn(studioToaster, "error").mockImplementation(() => {});
    const fetchMock = twoSoundFetch();
    vi.stubGlobal(
      "showSaveFilePicker",
      vi.fn(async () => {
        throw new DOMException("", "AbortError");
      }),
    );
    const download = await renderTwoSelectedSounds(fetchMock);
    const reads = () =>
      fetchMock.mock.calls.filter(([url]) => /\/api\/sample\.wav\?slot=\d+$/.test(String(url))).length;
    const before = reads();

    fireEvent.click(download);
    await waitFor(() => expect(download).toBeEnabled());

    expect(reads()).toBe(before);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("shows Download failed when the device read fails", async () => {
    const fetchMock = twoSoundFetch(async () => ({
      ok: false,
      status: 500,
      json: async () => ({ ok: false, error: "device read failed" }),
    }));
    vi.stubGlobal(
      "showSaveFilePicker",
      vi.fn(async () => ({
        createWritable: vi.fn(async () => ({ write: vi.fn(), close: vi.fn(), abort: vi.fn() })),
      })),
    );
    const download = await renderTwoSelectedSounds(fetchMock);

    fireEvent.click(download);

    expect(await screen.findByText("Download failed")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Download failed");
  });

  it("switches category without auditioning its first sound on the device", async () => {
    useDeviceStore.setState({
      directory: null,
      loadingDirectory: false,
      directoryError: null,
      libraryBusy: false,
    });
    const sounds = [
      {
        slot: 200,
        name: "nt hh closed",
        seconds: 0.1,
        bytes: 9000,
        channels: 1,
        samplerate: 46875,
        ours: false,
      },
      {
        slot: 201,
        name: "nt hh closed b",
        seconds: 0.1,
        bytes: 9000,
        channels: 1,
        samplerate: 46875,
        ours: false,
      },
    ];
    const fetchMock = vi.fn().mockImplementation(async (input: RequestInfo | URL) => ({
      ok: true,
      json: async () => ({
        ok: true,
        result:
          String(input) === "/api/sample_directory"
            ? { sounds, occupied: 2, empty: 997, bytes: 18000 }
            : null,
      }),
    }));
    vi.stubGlobal("fetch", fetchMock);
    render(<SampleLibrary />);
    fireEvent.click(await screen.findByRole("tab", { name: /Cymbal/i }));
    expect(await screen.findByRole("button", { name: /200 nt hh closed$/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(fetchMock).not.toHaveBeenCalledWith("/api/play_sample", expect.anything());

    fireEvent.click(screen.getByRole("button", { name: /201 nt hh closed b/ }));
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/play_sample",
        expect.objectContaining({ body: JSON.stringify({ slot: 201 }) }),
      ),
    );
  });

  it("deletes any selected sound only after the delete is confirmed", async () => {
    useDeviceStore.setState({
      directory: null,
      loadingDirectory: false,
      directoryError: null,
      libraryBusy: false,
    });
    const sounds = [
      { slot: 5, name: "nt kick d", seconds: 0.2, bytes: 25000, channels: 1, samplerate: 46875, ours: false },
    ];
    const fetchMock = vi.fn().mockImplementation(async (input: RequestInfo | URL) => ({
      ok: true,
      json: async () => ({
        ok: true,
        result:
          String(input) === "/api/sample_directory"
            ? { sounds, occupied: 1, empty: 998, bytes: 25000 }
            : null,
      }),
    }));
    vi.stubGlobal("fetch", fetchMock);
    render(<SampleLibrary />);
    fireEvent.click(await screen.findByRole("button", { name: /005 nt kick d/ }));

    fireEvent.click(screen.getByRole("button", { name: "Delete selected samples" }));
    expect(fetchMock).not.toHaveBeenCalledWith("/api/delete_upload", expect.anything());
    fireEvent.click(screen.getByRole("button", { name: "Delete selected samples" }));
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/delete_upload",
        expect.objectContaining({ body: JSON.stringify({ slot: 5 }) }),
      ),
    );
  });

  it("says where a file dropped on an occupied slot goes and shows the upload's progress", async () => {
    useDeviceStore.setState({
      directory: null,
      loadingDirectory: false,
      directoryError: null,
      libraryBusy: false,
    });
    vi.stubGlobal(
      "OfflineAudioContext",
      class {
        decodeAudioData = vi.fn().mockResolvedValue({
          numberOfChannels: 1,
          duration: 0.01,
          length: 4,
          sampleRate: 46875,
          getChannelData: () => new Float32Array(4),
        });
      },
    );
    const sounds = [
      {
        slot: 97,
        name: "Taken kick",
        seconds: 0.2,
        bytes: 18800,
        channels: 1,
        samplerate: 46875,
        ours: false,
      },
    ];
    let finishUpload: (() => void) | undefined;
    const fetchMock = vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === "/api/upload_sample") {
        await new Promise<void>((resolve) => {
          finishUpload = resolve;
        });
        return { ok: true, json: async () => ({ ok: true, result: { slot: 98 } }) };
      }
      return {
        ok: true,
        json: async () => ({
          ok: true,
          result: url === "/api/sample_directory" ? { sounds, occupied: 1, empty: 998, bytes: 18800 } : null,
        }),
      };
    });
    vi.stubGlobal("fetch", fetchMock);
    render(<SampleLibrary />);
    const taken = await screen.findByRole("button", { name: /097 Taken kick/ });
    const file = new File([new Uint8Array(8)], "vox.wav", { type: "audio/wav" });
    fireEvent.drop(taken, { dataTransfer: { files: [file], types: ["Files"], getData: () => "" } });

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/upload_sample",
        expect.objectContaining({ body: expect.stringContaining('"slot":98') }),
      ),
    );
    expect(
      screen.getByText("Slot 097 is occupied; uploading to the next free slot, 098."),
    ).toBeInTheDocument();
    act(() =>
      realtimeBus.emitServerEvent({
        type: "upload",
        time: 0,
        stage: "writing",
        slot: 98,
        done: 50,
        total: 200,
      }),
    );
    expect(screen.getByRole("status")).toHaveTextContent("1/1 · 098 · vox.wav · writing 25%");
    expect(screen.getByRole("progressbar", { name: "Upload progress" })).toHaveAttribute(
      "aria-valuenow",
      "25",
    );
    act(() =>
      realtimeBus.emitServerEvent({
        type: "upload",
        time: 0,
        stage: "writing",
        slot: 98,
        done: 200,
        total: 200,
      }),
    );
    expect(screen.getByRole("status")).toHaveTextContent("1/1 · 098 · vox.wav · checking on the EP-133");

    await act(async () => finishUpload?.());
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Done"));
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
    expect(
      screen.getByText("Slot 097 is occupied; uploading to the next free slot, 098."),
    ).toBeInTheDocument();
  });

  it("renders PadMapPanel, loads pad map, and switches groups", async () => {
    render(<PadMapPanel />);

    await waitFor(() => {
      expect(screen.getAllByText("808 kick").length).toBeGreaterThanOrEqual(1);
    });

    fireEvent.click(screen.getByRole("button", { name: "Group B" }));
    expect(usePadsStore.getState().group).toBe("B");
    expect(usePadsStore.getState().selectedPad).toBe("B.");
  });

  it("renders SoundDesigner across Design, Sample, and Kit tabs", async () => {
    render(<SoundDesigner />);

    await waitFor(() => {
      expect(screen.getByRole("textbox", { name: "Design name" })).toHaveValue("kick");
    });

    expect(screen.getByRole("button", { name: "⤒ Upload to device" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: "Sample" }));
    await waitFor(() => {
      expect(screen.getByText("vinyl loop")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("tab", { name: "Kit" }));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "808" })).toBeInTheDocument();
      expect(screen.getByText("Kit kick")).toBeInTheDocument();
    });
  });

  it("renders PackListPanel and triggers install to default empty project 9", async () => {
    render(<PackListPanel />);

    await waitFor(() => {
      expect(screen.getByText("Tape Kit")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /Install/i }));
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/pack_install",
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({ name: "tape-kit", project: 9 }),
        }),
      );
    });
  });
});
