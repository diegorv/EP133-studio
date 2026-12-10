import { afterEach, describe, expect, it, vi } from "vitest";
import { getStudioTransport, setStudioTransport } from "@/api/client";
import { studioToaster } from "@/components/ui/toast";
import { useDeviceStore } from "@/stores/device-store";
import { realtimeBus } from "@/stores/realtime-bus";
import {
  createBrowserStudioTransport,
  type HardwareDeviceTransport,
  type WasmStudioInstance,
  type WasmStudioModule,
} from "../browser-studio-transport";
import type { JobResult } from "../ep133/messages";
import type { StudioEvent } from "../types";

function memoryStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
  };
}

function fakeHardware(overrides: Partial<HardwareDeviceTransport> = {}): HardwareDeviceTransport {
  let connected = false;
  const emptyDirectory = async () => ({ kind: "directory" as const, chunkBytes: 433, sounds: [] });
  return {
    connect: vi.fn(async () => {
      connected = true;
    }),
    disconnect: vi.fn(() => {
      connected = false;
    }),
    isConnected: () => connected,
    portName: () => (connected ? "EP-133" : null),
    sendMidi: vi.fn(),
    clearMidi: vi.fn(),
    readSamples: vi.fn(emptyDirectory),
    readSampleDirectory: vi.fn(emptyDirectory),
    readPadGroup: vi.fn(async (group) => ({ kind: "pad-group" as const, project: 1, group, pads: [] })),
    assignPad: vi.fn(async (_p, before, slot) => ({ kind: "assign-pad" as const, pad: { ...before, slot } })),
    openProject: vi.fn(async (project) => ({ kind: "open-project" as const, project, previous: 1 })),
    playSample: vi.fn(async () => ({ kind: "play-sample" as const })),
    captureBackup: vi.fn(async () => ({
      kind: "capture-backup" as const,
      token: "t",
      filename: "b.zip",
      archive: new Uint8Array([1]),
      sounds: 0,
      projects: 0,
      reused: 0,
    })),
    protectSavedBackup: vi.fn(async () => ({ kind: "protect-backup" as const, sounds: 0, projects: 0 })),
    uploadSample: vi.fn(async (slot, name) => ({
      kind: "upload" as const,
      occupied: 1,
      sound: { slot, name, bytes: 100, crc: 1, metadata: {} },
    })),
    uploadPcm: vi.fn(async (slot, name, pcm, channels) => ({
      kind: "upload" as const,
      occupied: 1,
      sound: {
        slot,
        name,
        bytes: pcm.length,
        crc: 7,
        metadata: { channels, samplerate: 46875, "sound.playmode": "oneshot" },
      },
    })),
    readSample: vi.fn(async () => ({
      kind: "read-sample" as const,
      name: "VOX_LFREAQ vocal",
      wav: new Uint8Array([82, 73, 70, 70]),
    })),
    deleteSample: vi.fn(async () => ({ kind: "delete-sample" as const })),
    readSampleNames: vi.fn(async (slots: number[]) => ({
      kind: "sample-names" as const,
      names: slots.map((slot) => ({ slot, name: `sound ${slot}` })),
    })),
    renameSample: vi.fn(async (slot, name) => ({
      kind: "rename-sample" as const,
      sound: { slot, name: name.trim(), bytes: 100, crc: 3, metadata: { name: name.trim(), channels: 1 } },
    })),
    ...overrides,
  };
}

function fakeWasmModule(): WasmStudioModule {
  class FakeWasmStudio implements WasmStudioInstance {
    private patterns: Record<string, { text: string; saved: string }> = {};
    private songs: Record<string, { arrangement: string; bpm: number | null; saved: string }> = {};
    private aliases: Record<string, string> = {};
    private sources = new Map<
      string,
      { id: string; name: string; origin: string; seconds: number; channels: number }
    >();
    private sourceOrder: string[] = [];
    private nextSourceId = 1;

    constructor(snapshot?: string) {
      if (snapshot) {
        const parsed = JSON.parse(snapshot) as {
          patterns?: Record<string, { text: string; saved: string }>;
          songs?: Record<string, { arrangement: string; bpm: number | null; saved: string }>;
          aliases?: Record<string, string>;
        };
        this.patterns = parsed.patterns ?? {};
        this.songs = parsed.songs ?? {};
        this.aliases = parsed.aliases ?? {};
      }
    }

    snapshot_json() {
      return JSON.stringify({
        version: 1,
        patterns: this.patterns,
        songs: this.songs,
        aliases: this.aliases,
      });
    }

    library_json() {
      return JSON.stringify({
        patterns: Object.entries(this.patterns).map(([name, entry]) => ({
          name,
          text: entry.text,
          bpm: 120,
          length: 4,
          beats: 1,
          tracks: ["kick"],
        })),
        songs: Object.entries(this.songs).map(([name, entry]) => ({
          name,
          arrangement: entry.arrangement,
          bpm: entry.bpm,
        })),
      });
    }

    kit_json() {
      return JSON.stringify({
        aliases: { kick: "A.", ...this.aliases },
        custom: { ...this.aliases },
        pads: [{ pad: "A.", note: 36, project_1_sound: "MICRO KICK", aliases: ["kick"] }],
      });
    }

    check(text: string) {
      if (text.includes("v")) {
        throw new Error(
          JSON.stringify({
            error: "line 1, col 9: unexpected 'v'",
            issues: [{ line: 1, column: 9, message: "unexpected 'v'" }],
          }),
        );
      }
      return JSON.stringify({
        bpm: 96,
        swing: 50,
        grid: "1/16",
        length: 4,
        beats: 1,
        warnings: [],
        tracks: [],
        score: {
          bpm: 96,
          grid: "1/16",
          steps_per_beat: 4,
          beats: 1,
          staves: [{ kind: "drums", name: "drums", clef: "percussion", octave_shift: 0, bars: [[]] }],
        },
      });
    }

    arrangement(text: string) {
      return JSON.stringify({
        sections: [{ label: text, bpm: 120, beats: 4, seconds: 2, patterns: [] }],
        order: [0],
        seconds: 2,
      });
    }

    compile_play(what: string) {
      return JSON.stringify({
        label: what.includes(":") ? "pattern" : what,
        info: {
          sections: [{ label: what, bpm: 120, beats: 4, seconds: 2, patterns: [] }],
          order: [0],
          seconds: 2,
        },
        events: [
          { seconds: 0, kind: "note_on", note: 36, velocity: 100, channel: 0 },
          { seconds: 0.25, kind: "note_off", note: 36, velocity: 0, channel: 0 },
        ],
        duration: 2,
        message: "1 pattern",
      });
    }

    audition(sound: string, velocity: number) {
      return JSON.stringify({
        notes: [{ channel: 1, note: 36, velocity }],
        message: `played ${sound}`,
      });
    }

    save_pattern(name: string, text: string, saved_at: string) {
      this.patterns[name] = { text, saved: saved_at };
      return `saved pattern '${name}'`;
    }

    save_song(name: string, arrangement: string, bpm_json: string | undefined, saved_at: string) {
      this.songs[name] = {
        arrangement,
        bpm: bpm_json ? (JSON.parse(bpm_json) as number) : null,
        saved: saved_at,
      };
      return `saved song '${name}'`;
    }

    delete_entry(name: string) {
      delete this.patterns[name];
      delete this.songs[name];
      return `deleted '${name}'`;
    }

    set_alias(name: string, target: string) {
      this.aliases[name] = target;
      return `'${name}' now plays ${target}`;
    }

    remove_alias(name: string) {
      delete this.aliases[name];
      return `removed '${name}'`;
    }

    export_midi_for() {
      return new Uint8Array([0x4d, 0x54, 0x68, 0x64]);
    }

    export_musicxml_for() {
      return '<score-partwise version="4.0"/>';
    }

    source_list_json() {
      return JSON.stringify(
        [...this.sourceOrder]
          .reverse()
          .map((id) => this.sources.get(id))
          .filter(Boolean),
      );
    }

    source_add(_wav: Uint8Array, name: string, origin: string) {
      const id = `src-${this.nextSourceId++}`;
      const info = { id, name, origin, seconds: 0.5, channels: 1 };
      this.sources.set(id, info);
      this.sourceOrder.push(id);
      return JSON.stringify(info);
    }

    source_get(id: string) {
      const info = this.sources.get(id);
      if (!info) throw new Error(`no audio source '${id}'`);
      return JSON.stringify({
        info,
        wav: "UklGRg==",
        analysis: { seconds: info.seconds, channels: info.channels },
        onsets: [0, 0.25],
        fits_device: true,
      });
    }

    source_save_edit(id: string, _editsJson: string, name?: string) {
      const orig = this.sources.get(id);
      if (!orig) throw new Error(`no audio source '${id}'`);
      const nextId = `src-${this.nextSourceId++}`;
      const info = {
        id: nextId,
        name: name ?? `${orig.name} edit`,
        origin: "edit",
        seconds: 0.4,
        channels: 1,
      };
      this.sources.set(nextId, info);
      this.sourceOrder.push(nextId);
      return JSON.stringify(info);
    }

    source_chop(id: string, _editsJson?: string, _startsJson?: string, slices?: number) {
      const orig = this.sources.get(id);
      if (!orig) throw new Error(`no audio source '${id}'`);
      const count = slices ?? 2;
      const created = [];
      for (let i = 1; i <= count; i += 1) {
        const nextId = `src-${this.nextSourceId++}`;
        const info = { id: nextId, name: `${orig.name} ${i}`, origin: "slice", seconds: 0.2, channels: 1 };
        this.sources.set(nextId, info);
        this.sourceOrder.push(nextId);
        created.push(info);
      }
      return JSON.stringify(created);
    }

    source_rename(id: string, name: string) {
      const orig = this.sources.get(id);
      if (!orig) throw new Error(`no audio source '${id}'`);
      const updated = { ...orig, name };
      this.sources.set(id, updated);
      return JSON.stringify(updated);
    }

    source_delete(id: string) {
      this.sources.delete(id);
      this.sourceOrder = this.sourceOrder.filter((existing) => existing !== id);
    }

    source_design(id: string, name?: string) {
      const orig = this.sources.get(id);
      if (!orig) throw new Error(`no audio source '${id}'`);
      return JSON.stringify({
        name: name ?? orig.name,
        length: orig.seconds,
        stereo: false,
        normalise: -1,
        layers: [{ engine: "sample", params: { source: id } }],
        effects: [],
        instrument: { playmode: "oneshot", root: "auto", loop: "off" },
      });
    }

    source_prepare_upload(id: string) {
      const orig = this.sources.get(id);
      if (!orig) throw new Error(`no audio source '${id}'`);
      return JSON.stringify({
        wav: "UklGRg==",
        name: orig.name,
        settings: { "sound.playmode": "oneshot" },
        notes: ["detected A3"],
      });
    }

    bounce_plan(what: string) {
      return JSON.stringify({
        what,
        seconds: 2,
        record_seconds: 3,
        bars: 1,
        bpm: 120,
        fits_device: true,
      });
    }

    bounce_save(_wav: Uint8Array, name: string, bars: number, bpm: number) {
      const id = `src-${this.nextSourceId++}`;
      const info = { id, name, origin: "bounce", seconds: 2, channels: 2, bars, bpm };
      this.sources.set(id, info);
      this.sourceOrder.push(id);
      return JSON.stringify(info);
    }

    bounce_prepare_upload(id: string) {
      const orig = this.sources.get(id);
      if (!orig) throw new Error(`no audio source '${id}'`);
      return JSON.stringify({
        wav: "UklGRg==",
        name: orig.name,
        settings: { "time.mode": "bpm" },
        notes: ["tempo sync on"],
      });
    }

    preview_design(designJson: string) {
      return JSON.stringify({
        design: JSON.parse(designJson),
        wav: "UklGRg==",
        analysis: {},
        device: { settings: {}, notes: [], seconds: 0.4, bytes: 100, upload_seconds: 0.1 },
        similar: [],
        fingerprints: {},
      });
    }
  }

  return {
    WasmStudio: FakeWasmStudio,
    design_schema: () => JSON.stringify({ kit_styles: ["808", "909"] }),
    design_new: () => JSON.stringify({ name: "new sound", layers: [] }),
    design_preset: (name: string) => JSON.stringify({ name, layers: [] }),
    design_preview: (designJson: string) =>
      JSON.stringify({
        design: JSON.parse(designJson),
        wav: "UklGRg==",
        analysis: {},
        device: {},
        similar: [],
        fingerprints: {},
      }),
    design_vary: (designJson: string) => JSON.stringify([JSON.parse(designJson)]),
    design_morph: (aJson: string) => aJson,
    make_kit: (style: string) => JSON.stringify([{ pad: "A.", role: "kick", design: { name: style } }]),
  };
}

describe("BrowserStudioTransport", () => {
  const cleanups: Array<() => void> = [];

  afterEach(() => {
    while (cleanups.length > 0) {
      cleanups.pop()?.();
    }
  });

  it("starts connected to Browser simulator and exposes kit aliases", async () => {
    const transport = createBrowserStudioTransport({
      loadWasm: async () => fakeWasmModule(),
      storage: memoryStorage(),
    });
    const state = await transport.getState();
    expect(state.connection.connected).toBe(true);
    expect(state.connection.simulated).toBe(true);
    expect(state.connection.port).toBe("Browser simulator");
    expect(state.kit.aliases.kick).toBe("A.");
    expect(state.library.patterns).toEqual([]);
  });

  it("checks patterns, parses structured notation issues, and exports MIDI + MusicXML", async () => {
    const transport = createBrowserStudioTransport({
      loadWasm: async () => fakeWasmModule(),
      storage: memoryStorage(),
    });

    const parsed = await transport.command("check", { text: "@bpm 96\nkick: x..x" });
    expect(parsed.bpm).toBe(96);
    expect(parsed.score.staves).toHaveLength(1);

    await expect(transport.command("check", { text: "kick: x.v." })).rejects.toMatchObject({
      name: "CommandError",
      issues: [{ line: 1, column: 9 }],
    });

    const midi = await transport.exportScore("midi", "@bpm 120\nkick: x...");
    expect(new TextDecoder().decode(new Uint8Array(midi.bytes).slice(0, 4))).toBe("MThd");

    const xml = await transport.exportScore("musicxml", "@bpm 120\nkick: x...");
    expect(new TextDecoder().decode(xml.bytes)).toContain("<score-partwise");
  });

  it("sends command trace lines to a host sink", async () => {
    const sink = vi.fn();
    vi.stubGlobal("__ep133DebugSink", sink);
    cleanups.push(() => vi.unstubAllGlobals());
    const transport = createBrowserStudioTransport({
      loadWasm: async () => fakeWasmModule(),
      storage: memoryStorage(),
    });

    await transport.command("check", { text: "@bpm 96\nkick: x..x" });

    await vi.waitFor(() => expect(sink).toHaveBeenCalled());
    const lines = sink.mock.calls.flatMap(([batch]) => batch as string[]);
    expect(lines.some((line) => line.includes("[command] check "))).toBe(true);
    expect(lines.some((line) => /\[command\] check ok in \d+ ms/.test(line))).toBe(true);
  });

  it("persists patterns, songs, aliases, and sound designs and emits playback events", async () => {
    const storage = memoryStorage();
    const transport = createBrowserStudioTransport({
      loadWasm: async () => fakeWasmModule(),
      storage,
    });
    const events: StudioEvent[] = [];
    const unsub = transport.listenEvents(
      (event) => events.push(event),
      () => {},
    );
    cleanups.push(unsub);

    await transport.command("save_pattern", { name: "verse", text: "@bpm 120\nkick: x..x" });
    await transport.command("save_song", { name: "demo", arrangement: "verse x2" });
    await transport.command("set_alias", { name: "cowbell", target: "A7" });

    const reopened = createBrowserStudioTransport({
      loadWasm: async () => fakeWasmModule(),
      storage,
    });
    const reopenedState = await reopened.getState();
    expect(reopenedState.library.patterns.map((p) => p.name)).toEqual(["verse"]);
    expect(reopenedState.library.songs.map((s) => s.name)).toEqual(["demo"]);
    expect(reopenedState.kit.custom.cowbell).toBe("A7");

    const schema = await transport.command("design_schema", {});
    expect(schema.kit_styles).toContain("808");
    const preset = await transport.command("design_preset", { name: "kick_808" });
    const preview = await transport.command("design_preview", { design: preset });
    expect(preview.wav).toBe("UklGRg==");
    await transport.command("design_save", { design: preset, name: "my_808" });
    expect((await transport.command("design_library", {})).designs.map((d) => d.name)).toEqual(["my_808"]);

    await transport.command("play", { what: "verse", loop: false, now: true });
    expect(events.some((e) => e.type === "pass" && e.label === "verse")).toBe(true);
    expect(events.some((e) => e.type === "note" && e.on === true && e.note === 36)).toBe(true);

    await transport.command("stop", {});
    expect(events.some((e) => e.type === "stopped")).toBe(true);
  });

  it("wires samples, pads, backup, and upload through the unified hardware transport", async () => {
    let connected = false;
    const hw: HardwareDeviceTransport = {
      connect: vi.fn(async () => {
        connected = true;
      }),
      disconnect: vi.fn(() => {
        connected = false;
      }),
      isConnected: () => connected,
      portName: () => (connected ? "EP-133" : null),
      sendMidi: vi.fn(),
      clearMidi: vi.fn(),
      readSamples: vi.fn(async () => ({
        kind: "directory" as const,
        chunkBytes: 433,
        sounds: [
          {
            slot: 1,
            name: "MICRO KICK",
            bytes: 9375,
            crc: 0x12345678,
            metadata: { channels: 1, samplerate: 46875, "sound.rootnote": 60, "sound.playmode": "oneshot" },
          },
        ],
      })),
      readSampleDirectory: vi.fn(async () => ({
        kind: "directory" as const,
        chunkBytes: 433,
        sounds: [{ slot: 1, name: "MICRO KICK", bytes: 9375, crc: 0x12345678, metadata: {} }],
      })),
      readPadGroup: vi.fn(async (group) => ({
        kind: "pad-group" as const,
        project: 2,
        group,
        pads: [{ label: `${group}.`, slot: 1, trimStart: 0, trimEnd: 4687 }],
      })),
      assignPad: vi.fn(async (_project, before, slot) => ({
        kind: "assign-pad" as const,
        pad: { ...before, slot },
      })),
      openProject: vi.fn(async (project) => ({ kind: "open-project" as const, project, previous: 1 })),
      playSample: vi.fn(async () => ({ kind: "play-sample" as const })),
      uploadPcm: vi.fn(),
      readSample: vi.fn(),
      deleteSample: vi.fn(),
      renameSample: vi.fn(),
      readSampleNames: vi.fn(),
      captureBackup: vi.fn(async () => ({
        kind: "capture-backup" as const,
        token: "tok-1",
        filename: "ep133-backup.zip",
        archive: new Uint8Array([0x50, 0x4b]).slice(),
        sounds: 1,
        projects: 1,
        reused: 0,
      })),
      protectSavedBackup: vi.fn(async () => ({
        kind: "protect-backup" as const,
        sounds: 1,
        projects: 1,
      })),
      uploadSample: vi.fn(async (slot, name) => ({
        kind: "upload" as const,
        occupied: 2,
        sound: { slot, name, bytes: 100, crc: 0xabcdef01, metadata: {} },
      })),
    };

    const transport = createBrowserStudioTransport({
      loadWasm: async () => fakeWasmModule(),
      storage: memoryStorage(),
      createHardwareTransport: () => hw,
    });
    const events: StudioEvent[] = [];
    cleanups.push(
      transport.listenEvents(
        (event) => events.push(event),
        () => {},
      ),
    );

    const connMsg = await transport.command("connect", { port: "EP-133", channel: 1 });
    expect(connMsg).toContain("EP-133");

    const listing = await transport.command("samples", {});
    expect(listing.occupied).toBe(1);
    expect(listing.sounds[0]).toMatchObject({ slot: 1, name: "MICRO KICK", root: "C4" });

    const nextSlot = await transport.command("suggest_slot", {});
    expect(nextSlot).toBe(600);

    const pads = await transport.command("pads", { group: "A" });
    expect(pads.project).toBe(2);
    expect(pads.pads[0]).toMatchObject({ pad: "A.", sound: 1, name: "MICRO KICK" });

    const changed = await transport.command("pad_set", { pad: "A.", settings: { sound: 2 } });
    expect(changed.pad).toMatchObject({ pad: "A.", sound: 2 });

    await expect(transport.command("play_sample", { slot: 706 })).resolves.toBe(
      "playing slot 706 on the EP-133",
    );
    expect(hw.playSample).toHaveBeenCalledWith(706, expect.any(Function));
    await expect(transport.command("play_sample", { slot: 0 })).rejects.toThrow(
      "Choose a sample slot from 1 to 999",
    );
    expect(hw.playSample).toHaveBeenCalledTimes(1);
  });

  it("supports browser sampler edits, chop, bounce, slices upload, and design_library sources", async () => {
    let connected = false;
    const hw: HardwareDeviceTransport = {
      connect: vi.fn(async () => {
        connected = true;
      }),
      disconnect: vi.fn(() => {
        connected = false;
      }),
      isConnected: () => connected,
      portName: () => (connected ? "EP-133" : null),
      sendMidi: vi.fn(),
      clearMidi: vi.fn(),
      readSamples: vi.fn(async () => ({ kind: "directory" as const, chunkBytes: 433, sounds: [] })),
      readSampleDirectory: vi.fn(async () => ({ kind: "directory" as const, chunkBytes: 433, sounds: [] })),
      readPadGroup: vi.fn(async (group) => ({ kind: "pad-group" as const, project: 1, group, pads: [] })),
      assignPad: vi.fn(async (_p, before, slot) => ({
        kind: "assign-pad" as const,
        pad: { ...before, slot },
      })),
      openProject: vi.fn(async (project) => ({ kind: "open-project" as const, project, previous: 1 })),
      playSample: vi.fn(async () => ({ kind: "play-sample" as const })),
      uploadPcm: vi.fn(),
      readSample: vi.fn(),
      deleteSample: vi.fn(),
      renameSample: vi.fn(),
      readSampleNames: vi.fn(),
      captureBackup: vi.fn(async () => ({
        kind: "capture-backup" as const,
        token: "tok-2",
        filename: "b.zip",
        archive: new Uint8Array([1]),
        sounds: 0,
        projects: 0,
        reused: 0,
      })),
      protectSavedBackup: vi.fn(async () => ({ kind: "protect-backup" as const, sounds: 0, projects: 0 })),
      uploadSample: vi.fn(async (slot, name) => ({
        kind: "upload" as const,
        occupied: 1,
        sound: { slot, name, bytes: 100, crc: 1, metadata: {} },
      })),
    };

    const transport = createBrowserStudioTransport({
      loadWasm: async () => fakeWasmModule(),
      storage: memoryStorage(),
      createHardwareTransport: () => hw,
    });
    const events: StudioEvent[] = [];
    cleanups.push(
      transport.listenEvents(
        (event) => events.push(event),
        () => {},
      ),
    );

    const added = await transport.command("source_add", { wav: "UklGRg==", name: "snare", origin: "file" });
    expect(added.id).toBe("src-1");

    const fetched = await transport.command("source_get", { id: added.id, edits: [{ op: "reverse" }] });
    expect(fetched.wav).toBe("UklGRg==");
    expect(fetched.fits_device).toBe(true);

    const edited = await transport.command("source_save_edit", {
      id: added.id,
      edits: [{ op: "reverse" }],
      name: "snare rev",
    });
    expect(edited.origin).toBe("edit");

    const slices = await transport.command("source_chop", { id: added.id, slices: 2 });
    expect(slices).toHaveLength(2);

    const renamed = await transport.command("source_rename", { id: added.id, name: "crisp snare" });
    expect(renamed.name).toBe("crisp snare");

    const lib = await transport.command("design_library", {});
    expect(lib.sources.length).toBeGreaterThanOrEqual(4);

    const sampleDesign = await transport.command("source_design", { id: added.id });
    expect(sampleDesign.layers[0]?.engine).toBe("sample");

    const plan = await transport.command("bounce_plan", { what: "verse" });
    expect(plan.bpm).toBe(120);

    const bounced = await transport.command("bounce_save", {
      wav: "UklGRg==",
      name: "verse bounce",
      bars: 1,
      bpm: 120,
      latency: 0.05,
    });
    expect(bounced.origin).toBe("bounce");

    await transport.command("connect", { port: "EP-133", channel: 1 });
    const singleUpload = await transport.command("source_upload", { id: added.id });
    expect(singleUpload.slot).toBe(600);

    const bounceUpload = await transport.command("bounce_upload", { id: bounced.id });
    expect(bounceUpload.slot).toBe(600);

    const batchStatus = await transport.command("slices_upload", { ids: slices.map((s) => s.id) });
    expect(batchStatus.total).toBe(2);
    await vi.waitFor(() => {
      expect(events.some((e) => e.type === "kit" && e.stage === "done")).toBe(true);
    });

    await transport.command("source_delete", { id: added.id });
    const afterDelete = await transport.command("design_library", {});
    expect(afterDelete.sources.some((s) => s.id === added.id)).toBe(false);
  });

  it("awaits hardware close on reconnect and serializes concurrent SysEx commands", async () => {
    let connected = false;
    let closePending = false;
    let inFlight = 0;
    let maxInFlight = 0;

    const track = async <T>(fn: () => Promise<T> | T): Promise<T> => {
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      try {
        await new Promise((r) => setTimeout(r, 5));
        return await fn();
      } finally {
        inFlight -= 1;
      }
    };

    const hw: HardwareDeviceTransport = {
      connect: vi.fn(async () => {
        if (closePending) throw new Error("Wait for the previous MIDI session to finish closing.");
        connected = true;
      }),
      disconnect: vi.fn(() => {
        connected = false;
        closePending = true;
      }),
      close: vi.fn(async () => {
        connected = false;
        closePending = true;
        await new Promise((r) => setTimeout(r, 10));
        closePending = false;
      }),
      isConnected: () => connected,
      portName: () => (connected ? "EP-133 MIDI" : null),
      sendMidi: vi.fn(),
      clearMidi: vi.fn(),
      readSamples: vi.fn(() => track(() => ({ kind: "directory" as const, chunkBytes: 433, sounds: [] }))),
      readSampleDirectory: vi.fn(() =>
        track(() => ({ kind: "directory" as const, chunkBytes: 433, sounds: [] })),
      ),
      readPadGroup: vi.fn((group) =>
        track(() => ({ kind: "pad-group" as const, project: 1, group, pads: [] })),
      ),
      assignPad: vi.fn(async (_p, before, slot) => ({
        kind: "assign-pad" as const,
        pad: { ...before, slot },
      })),
      openProject: vi.fn(async (project) => ({ kind: "open-project" as const, project, previous: 1 })),
      playSample: vi.fn(async () => ({ kind: "play-sample" as const })),
      uploadPcm: vi.fn(),
      readSample: vi.fn(),
      deleteSample: vi.fn(),
      renameSample: vi.fn(),
      readSampleNames: vi.fn(),
      captureBackup: vi.fn(async () => ({
        kind: "capture-backup" as const,
        token: "t",
        filename: "b.zip",
        archive: new Uint8Array([1]),
        sounds: 0,
        projects: 0,
        reused: 0,
      })),
      protectSavedBackup: vi.fn(async () => ({ kind: "protect-backup" as const, sounds: 0, projects: 0 })),
      uploadSample: vi.fn(async (slot, name) => ({
        kind: "upload" as const,
        occupied: 1,
        sound: { slot, name, bytes: 100, crc: 1, metadata: {} },
      })),
    };

    const transport = createBrowserStudioTransport({
      loadWasm: async () => fakeWasmModule(),
      storage: memoryStorage(),
      createHardwareTransport: () => hw,
    });

    await expect(transport.command("connect", { port: "Browser simulator", channel: 2 })).resolves.toBe(
      "connected to Browser simulator on channel 2",
    );

    await transport.command("connect", { port: "EP-133 MIDI", channel: 1 });
    await expect(transport.command("connect", { port: "EP-133 MIDI", channel: 1 })).resolves.toContain(
      "connected to EP-133 MIDI",
    );
    expect(hw.close).toHaveBeenCalledTimes(1);

    const [samples, pads, project] = await Promise.all([
      transport.command("samples", { refresh: true }),
      transport.command("pads", { group: "A" }),
      transport.command("project", {}),
    ]);
    expect(samples.empty).toBe(999);
    expect(pads.project).toBe(1);
    expect(project.project).toBe(1);
    expect(maxInFlight).toBe(1);
  });

  it("opens a project over USB and reads pads from the newly opened project", async () => {
    let connected = false;
    let deviceProject = 1;
    const hw: HardwareDeviceTransport = {
      connect: vi.fn(async () => {
        connected = true;
      }),
      disconnect: vi.fn(() => {
        connected = false;
      }),
      isConnected: () => connected,
      portName: () => (connected ? "EP-133" : null),
      sendMidi: vi.fn(),
      clearMidi: vi.fn(),
      readSamples: vi.fn(async () => ({ kind: "directory" as const, chunkBytes: 433, sounds: [] })),
      readSampleDirectory: vi.fn(async () => ({ kind: "directory" as const, chunkBytes: 433, sounds: [] })),
      readPadGroup: vi.fn(async (group) => ({
        kind: "pad-group" as const,
        project: deviceProject,
        group,
        pads: [{ label: `${group}.`, slot: deviceProject, trimStart: 0, trimEnd: 100 }],
      })),
      assignPad: vi.fn(async (_p, before, slot) => ({
        kind: "assign-pad" as const,
        pad: { ...before, slot },
      })),
      openProject: vi.fn(async (project) => {
        const previous = deviceProject;
        deviceProject = project;
        return { kind: "open-project" as const, project, previous };
      }),
      playSample: vi.fn(async () => ({ kind: "play-sample" as const })),
      uploadPcm: vi.fn(),
      readSample: vi.fn(),
      deleteSample: vi.fn(),
      renameSample: vi.fn(),
      readSampleNames: vi.fn(),
      captureBackup: vi.fn(async () => ({
        kind: "capture-backup" as const,
        token: "t",
        filename: "b.zip",
        archive: new Uint8Array([1]),
        sounds: 0,
        projects: 0,
        reused: 0,
      })),
      protectSavedBackup: vi.fn(async () => ({ kind: "protect-backup" as const, sounds: 0, projects: 0 })),
      uploadSample: vi.fn(async (slot, name) => ({
        kind: "upload" as const,
        occupied: 1,
        sound: { slot, name, bytes: 100, crc: 1, metadata: {} },
      })),
    };

    const transport = createBrowserStudioTransport({
      loadWasm: async () => fakeWasmModule(),
      storage: memoryStorage(),
      createHardwareTransport: () => hw,
    });
    const events: StudioEvent[] = [];
    cleanups.push(
      transport.listenEvents(
        (event) => events.push(event),
        () => {},
      ),
    );

    await transport.command("connect", { port: "EP-133", channel: 1 });
    expect((await transport.command("pads", { group: "A" })).project).toBe(1);

    const opened = await transport.command("project_open", { project: 3 });
    expect(opened).toEqual({ project: 3, message: "project 3 is open (was 1)" });
    expect(hw.openProject).toHaveBeenCalledWith(3, expect.any(Function));
    expect(events).toContainEqual(expect.objectContaining({ type: "project", project: 3, previous: 1 }));
    expect((await transport.command("project", {})).project).toBe(3);

    await transport.command("pad_set", { pad: "A.", settings: { sound: 7 } });
    expect(hw.assignPad).toHaveBeenCalledWith(
      3,
      expect.objectContaining({ label: "A.", slot: 3 }),
      7,
      expect.any(Function),
    );

    await expect(transport.command("project_open", { project: 10 })).rejects.toThrow(
      "Choose a project from 1 to 9",
    );
    expect(hw.openProject).toHaveBeenCalledTimes(1);
  });

  it("uploads raw PCM from the sample library to a slot over USB", async () => {
    const hw = fakeHardware();
    const transport = createBrowserStudioTransport({
      loadWasm: async () => fakeWasmModule(),
      storage: memoryStorage(),
      createHardwareTransport: () => hw,
    });
    const events: StudioEvent[] = [];
    cleanups.push(
      transport.listenEvents(
        (event) => events.push(event),
        () => {},
      ),
    );
    await transport.command("connect", { port: "EP-133", channel: 1 });

    const pcm = btoa(String.fromCharCode(1, 2, 3, 4, 5, 6, 7, 8));
    const uploaded = await transport.command("upload_sample", {
      slot: 601,
      pcm,
      name: "kick",
      channels: 2,
      only_empty: true,
    });
    expect(hw.uploadPcm).toHaveBeenCalledWith(
      601,
      "kick",
      new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]),
      2,
      {},
      expect.any(Function),
    );
    expect(uploaded).toMatchObject({
      slot: 601,
      name: "kick",
      bytes: 8,
      channels: 2,
      samplerate: 46875,
      playmode: "oneshot",
      crc: 7,
      replaced: false,
    });
    expect(uploaded.message).toMatch(/^uploaded 'kick' to slot 601 \(0\.00s\), checked against/);
    expect(events).toContainEqual(expect.objectContaining({ type: "upload", stage: "done", slot: 601 }));
    expect(events).toContainEqual(expect.objectContaining({ type: "samples", stage: "changed" }));

    await transport.command("upload_sample", {
      slot: 602,
      pcm,
      channels: 1,
      settings: { "sound.playmode": "key", "envelope.release": 255 },
    });
    expect(hw.uploadPcm).toHaveBeenLastCalledWith(
      602,
      "",
      expect.any(Uint8Array),
      1,
      { "sound.playmode": "key", "envelope.release": 255 },
      expect.any(Function),
    );

    await expect(transport.command("upload_sample", { slot: 0, pcm })).rejects.toThrow(
      "Choose a sample slot from 1 to 999",
    );
    await expect(transport.command("upload_sample", { slot: 603, pcm, channels: 3 })).rejects.toThrow(
      "channels must be 1 or 2",
    );
    await expect(
      transport.command("upload_sample", {
        slot: 603,
        pcm,
        settings: [] as unknown as Record<string, unknown>,
      }),
    ).rejects.toThrow("settings must be an object");
    expect(hw.uploadPcm).toHaveBeenCalledTimes(2);
  });

  it("fills sample names from metadata in the background and remembers them per slot and size", async () => {
    const storage = memoryStorage();
    const listing = (sounds: Array<[number, number]>) =>
      vi.fn(async () => ({
        kind: "directory" as const,
        chunkBytes: 433,
        sounds: sounds.map(([slot, bytes]) => ({
          slot,
          name: `${String(slot).padStart(3, "0")}.pcm`,
          bytes,
          crc: null,
          metadata: {},
        })),
      }));
    const session = async (hw: HardwareDeviceTransport) => {
      const transport = createBrowserStudioTransport({
        loadWasm: async () => fakeWasmModule(),
        storage,
        createHardwareTransport: () => hw,
      });
      const events: StudioEvent[] = [];
      cleanups.push(
        transport.listenEvents(
          (event) => events.push(event),
          () => {},
        ),
      );
      await transport.command("connect", { port: "EP-133", channel: 1 });
      return { transport, events };
    };
    const names = (directory: { sounds: Array<{ slot: number; name: string }> }) =>
      directory.sounds.map(({ slot, name }) => [slot, name]);

    const first = fakeHardware({
      readSampleDirectory: listing([
        [5, 100],
        [6, 200],
      ]),
      readSampleNames: vi.fn(async (slots: number[]) => ({
        kind: "sample-names" as const,
        names: slots.map((slot) => ({ slot, name: slot === 5 ? "nt kick d" : null })),
      })),
    });
    const { transport, events } = await session(first);
    expect(names(await transport.command("sample_directory", {}))).toEqual([
      [5, "005.pcm"],
      [6, "006.pcm"],
    ]);
    await vi.waitFor(() =>
      expect(events).toContainEqual(
        expect.objectContaining({ type: "samples", stage: "named", names: [{ slot: 5, name: "nt kick d" }] }),
      ),
    );
    expect(first.readSampleNames).toHaveBeenCalledWith([5, 6], expect.any(Function));
    expect(names(await transport.command("sample_directory", {}))).toEqual([
      [5, "nt kick d"],
      [6, "006.pcm"],
    ]);
    expect(first.readSampleNames).toHaveBeenCalledTimes(1);

    await transport.command("sample_rename", { slot: 5, name: "Kick D", expected_name: "nt kick d" });
    expect(names(await transport.command("sample_directory", {}))).toContainEqual([5, "Kick D"]);

    const second = fakeHardware({
      readSampleDirectory: listing([
        [5, 100],
        [6, 300],
      ]),
    });
    const later = await session(second);
    expect(names(await later.transport.command("sample_directory", {}))).toEqual([
      [5, "Kick D"],
      [6, "006.pcm"],
    ]);
    await vi.waitFor(() => expect(second.readSampleNames).toHaveBeenCalledWith([6], expect.any(Function)));
  });

  it("renames a sample slot over USB", async () => {
    const hw = fakeHardware();
    const transport = createBrowserStudioTransport({
      loadWasm: async () => fakeWasmModule(),
      storage: memoryStorage(),
      createHardwareTransport: () => hw,
    });
    const events: StudioEvent[] = [];
    cleanups.push(
      transport.listenEvents(
        (event) => events.push(event),
        () => {},
      ),
    );
    const request = { slot: 146, name: "Vox chord", expected_name: "146.pcm" };
    await expect(transport.command("sample_rename", request)).rejects.toThrow(
      "Connect an EP-133 over USB before renaming sounds.",
    );
    await transport.command("connect", { port: "EP-133", channel: 1 });

    const renamed = await transport.command("sample_rename", request);
    expect(hw.renameSample).toHaveBeenCalledWith(146, "Vox chord", "146.pcm", expect.any(Function));
    expect(renamed).toMatchObject({ slot: 146, name: "Vox chord", bytes: 100, crc: 3 });
    expect(renamed).not.toHaveProperty("ours");
    expect(events).toContainEqual(expect.objectContaining({ type: "samples", stage: "changed" }));
    await expect(transport.command("sample_rename", { ...request, slot: 0 })).rejects.toThrow(
      "Choose a sample slot from 1 to 999",
    );
    await expect(transport.command("sample_rename", { ...request, name: "  " })).rejects.toThrow(
      "Type a name for the sample",
    );
    expect(hw.renameSample).toHaveBeenCalledTimes(1);
  });

  it("deletes any sample slot over USB", async () => {
    const hw = fakeHardware();
    const transport = createBrowserStudioTransport({
      loadWasm: async () => fakeWasmModule(),
      storage: memoryStorage(),
      createHardwareTransport: () => hw,
    });
    const events: StudioEvent[] = [];
    cleanups.push(
      transport.listenEvents(
        (event) => events.push(event),
        () => {},
      ),
    );
    await expect(transport.command("delete_upload", { slot: 146 })).rejects.toThrow(
      "Connect an EP-133 over USB before deleting sounds.",
    );
    await transport.command("connect", { port: "EP-133", channel: 1 });

    await expect(transport.command("delete_upload", { slot: 146 })).resolves.toBe(
      "deleted the sound in slot 146",
    );
    expect(hw.deleteSample).toHaveBeenCalledWith(146, expect.any(Function));
    expect(events).toContainEqual(expect.objectContaining({ type: "samples", stage: "changed" }));
    await expect(transport.command("delete_upload", { slot: 1000 })).rejects.toThrow(
      "Choose a sample slot from 1 to 999",
    );
    expect(hw.deleteSample).toHaveBeenCalledTimes(1);
  });

  it("downloads a sample slot as WAV over USB and skips reads aborted while queued", async () => {
    let release: (() => void) | undefined;
    const hw = fakeHardware({
      playSample: vi.fn(async () => {
        await new Promise<void>((resolve) => {
          release = resolve;
        });
        return { kind: "play-sample" as const };
      }),
    });
    const transport = createBrowserStudioTransport({
      loadWasm: async () => fakeWasmModule(),
      storage: memoryStorage(),
      createHardwareTransport: () => hw,
    });
    await expect(transport.fetchSampleWav(146)).rejects.toThrow(
      "Connect an EP-133 over USB to read samples from it.",
    );
    await transport.command("connect", { port: "EP-133", channel: 1 });

    const asset = await transport.fetchSampleWav(146);
    expect(hw.readSample).toHaveBeenCalledWith(146, expect.any(Function));
    expect(asset).toEqual({
      bytes: new Uint8Array([82, 73, 70, 70]).buffer,
      filename: "146_VOX_LFREAQ_vocal.wav",
      mime: "audio/wav",
    });
    await expect(transport.fetchSampleWav(0)).rejects.toThrow("Choose a sample slot from 1 to 999");

    const playing = transport.command("play_sample", { slot: 1 });
    const preview = new AbortController();
    const queued = transport.fetchSampleWav(147, { preview: true, signal: preview.signal });
    preview.abort();
    const skipped = expect(queued).rejects.toThrow(expect.objectContaining({ name: "AbortError" }));
    await vi.waitFor(() => expect(release).toBeDefined());
    release?.();
    await playing;
    await skipped;
    expect(hw.readSample).toHaveBeenCalledTimes(1);
  });

  it("reports how many PCM bytes an upload has written", async () => {
    const uploadPcm = fakeHardware().uploadPcm;
    const hw = fakeHardware({
      uploadPcm: vi.fn(async (slot, name, pcm, channels, settings, onProgress) => {
        onProgress("Opened slot 601");
        onProgress("Writing 433/866 PCM bytes", { done: 433, total: 866 });
        return uploadPcm(slot, name, pcm, channels, settings, onProgress);
      }),
    });
    const transport = createBrowserStudioTransport({
      loadWasm: async () => fakeWasmModule(),
      storage: memoryStorage(),
      createHardwareTransport: () => hw,
    });
    const events: StudioEvent[] = [];
    cleanups.push(
      transport.listenEvents(
        (event) => events.push(event),
        () => {},
      ),
    );
    await transport.command("connect", { port: "EP-133", channel: 1 });

    await transport.command("upload_sample", { slot: 601, pcm: btoa("\x01\x02"), name: "kick" });
    const writing = events.filter((event) => event.type === "upload" && event.stage === "writing");
    expect(writing).toEqual([
      expect.objectContaining({ slot: 601, name: "kick" }),
      expect.objectContaining({ slot: 601, name: "kick", done: 433, total: 866 }),
    ]);
    expect(writing[0]).not.toHaveProperty("done");
  });

  it("shows the permission message only when Web MIDI access rejects with NotAllowedError", async () => {
    const requestMIDIAccess = vi.fn();
    vi.stubGlobal("navigator", { requestMIDIAccess });
    cleanups.push(() => vi.unstubAllGlobals());
    const transport = createBrowserStudioTransport({
      loadWasm: async () => fakeWasmModule(),
      storage: memoryStorage(),
    });

    requestMIDIAccess.mockRejectedValueOnce(new DOMException("denied", "NotAllowedError"));
    await expect(
      transport.command("connect", { port: "IAC Driver Bus 1", channel: 1 }),
    ).rejects.toMatchObject({
      name: "CommandError",
      message: "MIDI SysEx permission is required. Allow it in Chrome’s site settings and retry.",
    });

    requestMIDIAccess.mockRejectedValueOnce(new DOMException("no MIDI support", "NotSupportedError"));
    await expect(
      transport.command("connect", { port: "IAC Driver Bus 1", channel: 1 }),
    ).rejects.toMatchObject({
      name: "CommandError",
      message: "NotSupportedError: no MIDI support",
    });
  });

  describe("backup saves through the picker before the capture", () => {
    type CaptureResult = Extract<JobResult, { kind: "capture-backup" }>;
    type BackupEvent = Extract<StudioEvent, { type: "backup" }>;

    function captureBackupResult(overrides: Partial<CaptureResult> = {}): CaptureResult {
      return {
        kind: "capture-backup",
        token: "t",
        filename: "b.zip",
        archive: new Uint8Array([9, 8, 7]).slice(),
        sounds: 2,
        projects: 1,
        reused: 1,
        ...overrides,
      };
    }

    function lastBackup(events: StudioEvent[]): BackupEvent | undefined {
      return events.filter((event): event is BackupEvent => event.type === "backup").at(-1);
    }

    const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

    interface BackupHarnessOptions {
      withPicker?: boolean;
      capture?: () => Promise<CaptureResult>;
      protect?: () => Promise<Extract<JobResult, { kind: "protect-backup" }>>;
    }

    async function setupBackup(options: BackupHarnessOptions = {}) {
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
      if (options.withPicker !== false) vi.stubGlobal("showSaveFilePicker", picker);

      const capture = options.capture ?? (async () => captureBackupResult());
      const protect =
        options.protect ?? (async () => ({ kind: "protect-backup" as const, sounds: 2, projects: 1 }));

      const hw = fakeHardware({
        captureBackup: vi.fn(() => capture()),
        protectSavedBackup: vi.fn(async (_token: string, _onProgress: (message: string) => void) => {
          calls.push("protect");
          return protect();
        }),
      });

      const transport = createBrowserStudioTransport({
        loadWasm: async () => fakeWasmModule(),
        storage: memoryStorage(),
        createHardwareTransport: () => hw,
      });
      const events: StudioEvent[] = [];
      cleanups.push(
        transport.listenEvents(
          (event) => events.push(event),
          () => {},
        ),
      );
      await transport.command("connect", { port: "EP-133", channel: 1 });
      const errorSpy = vi.spyOn(studioToaster, "error").mockImplementation(() => {});
      return { hw, transport, events, calls, writable, handle, picker, errorSpy };
    }

    afterEach(() => {
      vi.restoreAllMocks();
      vi.unstubAllGlobals();
    });

    it("opens the picker inside the backup command before the capture", async () => {
      const h = await setupBackup();

      const pending = h.transport.command("backup", {});

      expect(h.picker).toHaveBeenCalledTimes(1);
      const pickerOptions = h.picker.mock.calls[0]?.[0] as { suggestedName: string } | undefined;
      expect(pickerOptions).toMatchObject({
        types: [{ accept: { "application/zip": [".zip"] } }],
      });
      expect(pickerOptions?.suggestedName ?? "").toMatch(/^EP-133-backup-.+\.zip$/);
      expect(h.hw.captureBackup).not.toHaveBeenCalled();

      await expect(pending).resolves.toBe("backup started");
    });

    describe.each([
      ["AbortError", "cancelled"],
      ["SecurityError", "not-saved"],
    ] as const)("when the picker rejects at once with %s", (errorName, finalStage) => {
      const originalTransport = getStudioTransport();
      let unsubscribe: () => void = () => {};

      afterEach(() => {
        unsubscribe();
        setStudioTransport(originalTransport);
      });

      it(`leaves the store idle at ${finalStage}`, async () => {
        const h = await setupBackup();
        h.picker.mockImplementationOnce(() => Promise.reject(new DOMException("", errorName)));
        cleanups.push(
          h.transport.listenEvents(
            (event) => realtimeBus.emitServerEvent(event),
            () => {},
          ),
        );
        unsubscribe = useDeviceStore.getState().subscribeEvents();
        useDeviceStore.setState({ backup: null, backupBusy: false });
        setStudioTransport(h.transport);

        await useDeviceStore.getState().startBackup();
        await settle();

        expect(useDeviceStore.getState().backupBusy).toBe(false);
        expect(useDeviceStore.getState().backup?.stage).toBe(finalStage);
        expect(h.hw.captureBackup).not.toHaveBeenCalled();
      });
    });

    it("writes the archive, closes it, then protects the saved backup", async () => {
      const h = await setupBackup();

      await h.transport.command("backup", {});
      await vi.waitFor(() => expect(lastBackup(h.events)?.stage).toBe("done"));

      expect(h.calls).toEqual(["picker", "createWritable", "write", "close", "protect"]);
      expect(h.hw.protectSavedBackup).toHaveBeenCalledWith("t", expect.any(Function));
      const written = h.writable.write.mock.calls[0]?.[0];
      expect(new Uint8Array(written as ArrayBuffer)).toEqual(new Uint8Array([9, 8, 7]));
      expect(lastBackup(h.events)).toMatchObject({
        stage: "done",
        complete: true,
        downloaded: 2,
        copied: 1,
      });
    });

    it("cancels the picker without capturing or protecting anything", async () => {
      const h = await setupBackup();
      h.picker.mockImplementationOnce(async () => {
        throw new DOMException("", "AbortError");
      });

      await h.transport.command("backup", {});
      await vi.waitFor(() => expect(lastBackup(h.events)?.stage).toBe("cancelled"));

      expect(h.hw.captureBackup).not.toHaveBeenCalled();
      expect(h.hw.protectSavedBackup).not.toHaveBeenCalled();
      expect(h.errorSpy).not.toHaveBeenCalled();
    });

    it.each(["write", "close"] as const)("aborts and emits not-saved when %s rejects", async (stage) => {
      const h = await setupBackup();
      const error = new Error(`${stage} failed`);
      h.writable[stage].mockRejectedValueOnce(error);

      await h.transport.command("backup", {});
      await vi.waitFor(() => expect(lastBackup(h.events)?.stage).toBe("not-saved"));

      expect(h.writable.abort).toHaveBeenCalledTimes(1);
      expect(h.hw.protectSavedBackup).not.toHaveBeenCalled();
      expect(h.errorSpy).toHaveBeenCalledWith("saveFailed", error);
    });

    it("fails with the capture's message and no exportFailed toast", async () => {
      const h = await setupBackup({
        capture: async () => {
          throw new Error("boom");
        },
      });

      await h.transport.command("backup", {});
      await vi.waitFor(() => expect(lastBackup(h.events)?.stage).toBe("failed"));

      expect(h.handle.createWritable).not.toHaveBeenCalled();
      expect(h.hw.protectSavedBackup).not.toHaveBeenCalled();
      expect(lastBackup(h.events)).toMatchObject({ stage: "failed", error: "boom" });
      expect(h.errorSpy).not.toHaveBeenCalled();
    });

    it("creates no writable when the backup is cancelled during the capture", async () => {
      let resolveCapture: (value: CaptureResult) => void = () => {};
      const h = await setupBackup({
        capture: () =>
          new Promise<CaptureResult>((resolve) => {
            resolveCapture = resolve;
          }),
      });

      await h.transport.command("backup", {});
      await vi.waitFor(() => expect(h.hw.captureBackup).toHaveBeenCalledTimes(1));
      await h.transport.command("cancel_backup", {});
      resolveCapture(captureBackupResult());
      await settle();

      expect(h.handle.createWritable).not.toHaveBeenCalled();
      expect(h.hw.protectSavedBackup).not.toHaveBeenCalled();
      expect(lastBackup(h.events)?.stage).toBe("cancelled");
    });

    it("aborts without closing when the backup is cancelled during the write", async () => {
      let resolveWrite: () => void = () => {};
      const h = await setupBackup();
      h.writable.write.mockImplementationOnce(
        () =>
          new Promise<void>((resolve) => {
            resolveWrite = resolve;
          }),
      );

      await h.transport.command("backup", {});
      await vi.waitFor(() => expect(h.writable.write).toHaveBeenCalledTimes(1));
      await h.transport.command("cancel_backup", {});
      resolveWrite();
      await settle();

      expect(h.writable.abort).toHaveBeenCalledTimes(1);
      expect(h.writable.close).not.toHaveBeenCalled();
      expect(h.hw.protectSavedBackup).not.toHaveBeenCalled();
    });

    it("emits unverified when protect rejects after the file is closed", async () => {
      const h = await setupBackup({
        protect: async () => {
          throw new Error("device changed");
        },
      });

      await h.transport.command("backup", {});
      await vi.waitFor(() => expect(lastBackup(h.events)?.stage).toBe("unverified"));

      expect(h.calls).toContain("close");
      expect(lastBackup(h.events)).toMatchObject({
        stage: "unverified",
        error: "device changed",
        downloaded: 2,
        copied: 1,
      });
    });

    it("clicks the download before protecting when the picker is unavailable", async () => {
      const h = await setupBackup({ withPicker: false });
      vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:backup");
      vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
      const click = vi
        .spyOn(HTMLAnchorElement.prototype, "click")
        .mockImplementation(() => h.calls.push("click"));

      await h.transport.command("backup", {});
      await vi.waitFor(() => expect(lastBackup(h.events)?.stage).toBe("done"));

      expect(click).toHaveBeenCalledTimes(1);
      const protectMock = vi.mocked(h.hw.protectSavedBackup);
      expect(click.mock.invocationCallOrder[0]).toBeLessThan(
        protectMock.mock.invocationCallOrder[0] ?? Number.POSITIVE_INFINITY,
      );
      expect(h.calls).not.toContain("createWritable");
      expect(lastBackup(h.events)?.stage).toBe("done");
    });

    it("downloads nothing and protects nothing when the fallback capture fails", async () => {
      const h = await setupBackup({
        withPicker: false,
        capture: async () => {
          throw new Error("boom");
        },
      });
      const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
      const createObjectURL = vi.spyOn(URL, "createObjectURL");

      await h.transport.command("backup", {});
      await vi.waitFor(() => expect(lastBackup(h.events)?.stage).toBe("failed"));

      expect(click).not.toHaveBeenCalled();
      expect(createObjectURL).not.toHaveBeenCalled();
      expect(h.hw.protectSavedBackup).not.toHaveBeenCalled();
      expect(lastBackup(h.events)).toMatchObject({ stage: "failed", error: "boom" });
      expect(h.errorSpy).not.toHaveBeenCalled();
    });

    it("downloads nothing when the fallback backup is cancelled during the capture", async () => {
      let resolveCapture: (value: CaptureResult) => void = () => {};
      const h = await setupBackup({
        withPicker: false,
        capture: () =>
          new Promise<CaptureResult>((resolve) => {
            resolveCapture = resolve;
          }),
      });
      const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
      const createObjectURL = vi.spyOn(URL, "createObjectURL");

      await h.transport.command("backup", {});
      await vi.waitFor(() => expect(h.hw.captureBackup).toHaveBeenCalledTimes(1));
      await h.transport.command("cancel_backup", {});
      resolveCapture(captureBackupResult());
      await settle();

      expect(click).not.toHaveBeenCalled();
      expect(createObjectURL).not.toHaveBeenCalled();
      expect(h.hw.protectSavedBackup).not.toHaveBeenCalled();
      expect(lastBackup(h.events)?.stage).toBe("cancelled");
    });
  });
});
