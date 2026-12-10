import { noteName, noteToPad } from "@ep133/core/device";
import { create } from "zustand";
import { command, fetchSampleWav } from "@/api/client";
import type {
  BackupStatus,
  DeviceSound,
  DeviceTransport,
  SampleDirectory,
  SamplesListing,
  SoundDesign,
} from "@/api/types";
import { studioToaster } from "@/components/ui/toast";
import { realtimeBus } from "@/stores/realtime-bus";
import { useStudioStore } from "@/stores/studio-store";

export const DEVICE_MEMORY_BYTES = 128 * 1024 * 1024;
const MAX_MIDI_LOG = 120;

export interface MidiMonitorEntry {
  id: number;
  time: number;
  direction: "out" | "in";
  pad: string | null;
  note: number;
  noteLabel: string;
  channel: number;
  velocity: number;
  on: boolean;
}

let nextMidiEntryId = 1;
let sampleListingRequest: Promise<void> | null = null;
let sampleDirectoryRequest: Promise<void> | null = null;

interface DeviceStore {
  midiLog: MidiMonitorEntry[];
  midiPaused: boolean;
  midiShowNoteOff: boolean;
  midiTotalHits: number;
  deviceTransport: DeviceTransport | null;

  listing: SamplesListing | null;
  directory: SampleDirectory | null;
  directoryError: string | null;
  loadingDirectory: boolean;
  loadingSamples: boolean;
  samplesError: string | null;
  libraryBusy: boolean;
  query: string;
  onlyOurs: boolean;
  selectedSlot: number | null;
  waveBuffer: AudioBuffer | null;
  waveMessage: string;
  slotDesign: SoundDesign | null;

  backup: BackupStatus | null;
  backupBusy: boolean;
  backupChecked: boolean;

  subscribeMidi: () => () => void;
  setMidiPaused: (paused: boolean) => void;
  setMidiShowNoteOff: (show: boolean) => void;
  clearMidiLog: () => void;

  subscribeEvents: () => () => void;
  checkBackupStatus: () => Promise<void>;
  loadSamples: (refresh?: boolean) => Promise<void>;
  loadSampleDirectory: (refresh?: boolean) => Promise<void>;
  setLibraryBusy: (busy: boolean) => void;
  setQuery: (query: string) => void;
  setOnlyOurs: (onlyOurs: boolean) => void;
  selectSample: (sound: DeviceSound) => Promise<void>;
  playSample: (slot: number, announce?: boolean) => Promise<void>;
  deleteUploadedSample: (slot: number) => Promise<void>;
  startBackup: () => Promise<void>;
  cancelBackup: () => Promise<void>;
  setAlias: (name: string, target: string) => Promise<boolean>;
  removeAlias: (name: string) => Promise<void>;
}

function appendMidi(list: MidiMonitorEntry[], entry: Omit<MidiMonitorEntry, "id">): MidiMonitorEntry[] {
  const next = [{ ...entry, id: nextMidiEntryId++ }, ...list];
  return next.length > MAX_MIDI_LOG ? next.slice(0, MAX_MIDI_LOG) : next;
}

async function decodeSampleWav(buffer: ArrayBuffer): Promise<AudioBuffer> {
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AudioCtx();
  try {
    return await ctx.decodeAudioData(buffer);
  } finally {
    if (typeof ctx.close === "function") {
      await ctx.close().catch(() => {});
    }
  }
}

export const useDeviceStore = create<DeviceStore>((set, get) => ({
  midiLog: [],
  midiPaused: false,
  midiShowNoteOff: false,
  midiTotalHits: 0,
  deviceTransport: null,

  listing: null,
  directory: null,
  directoryError: null,
  loadingDirectory: false,
  loadingSamples: false,
  samplesError: null,
  libraryBusy: false,
  query: "",
  onlyOurs: false,
  selectedSlot: null,
  waveBuffer: null,
  waveMessage: "Choose a sample to inspect",
  slotDesign: null,

  backup: null,
  backupBusy: false,
  backupChecked: false,

  subscribeMidi: () => {
    const push = (
      direction: "out" | "in",
      event: { time: number; on: boolean; note: number; channel: number; velocity: number },
    ) => {
      if (event.on) {
        set((s) => ({ midiTotalHits: s.midiTotalHits + 1 }));
      }
      if (get().midiPaused) return;
      if (!event.on && !get().midiShowNoteOff) return;
      const pad = noteToPad(event.note)?.label ?? null;
      const noteLabel = noteName(event.note);
      set((s) => ({
        midiLog: appendMidi(s.midiLog, {
          time: event.time,
          direction,
          pad,
          note: event.note,
          noteLabel,
          channel: event.channel,
          velocity: event.velocity,
          on: event.on,
        }),
      }));
    };

    const unsubOut = realtimeBus.onNote((e) => push("out", e));
    const unsubIn = realtimeBus.onDeviceNote((e) => push("in", e));
    return () => {
      unsubOut();
      unsubIn();
    };
  },

  setMidiPaused: (midiPaused) => set({ midiPaused }),
  setMidiShowNoteOff: (midiShowNoteOff) => set({ midiShowNoteOff }),
  clearMidiLog: () => set({ midiLog: [] }),

  subscribeEvents: () => {
    return realtimeBus.onServerEvent((event) => {
      if (event.type === "device_transport") {
        set({ deviceTransport: { playing: event.playing, bpm: event.bpm } });
        return;
      }
      if (event.type === "connection") {
        if (!event.connected || event.simulated) {
          set({ deviceTransport: null });
        }
        return;
      }
      if (event.type === "backup") {
        const stage = typeof event.stage === "string" ? event.stage : "";
        const running = !["done", "failed", "cancelled", "unverified", "not-saved"].includes(stage);
        set({
          backup: {
            ...event,
            running,
          },
          backupBusy: running,
        });
        if (stage === "failed") {
          studioToaster.error("backupFailed", event.error);
        } else if (stage === "unverified") {
          studioToaster.error("backupUnverified", event.error);
        } else if (stage === "not-saved") {
          studioToaster.error("backupNotSaved");
        } else if (stage === "done") {
          studioToaster.success("backupComplete");
        }
        return;
      }
      if (event.type === "samples" && event.stage === "named") {
        const directory = get().directory;
        if (!directory) return;
        const names = new Map(event.names.map(({ slot, name }) => [slot, name]));
        set({
          directory: {
            ...directory,
            sounds: directory.sounds.map((sound) => {
              const name = names.get(sound.slot);
              return name ? { ...sound, name } : sound;
            }),
          },
        });
        return;
      }
      if (event.type === "samples" && event.stage === "changed" && !get().libraryBusy) {
        if (get().directory) void get().loadSampleDirectory();
        if (useStudioStore.getState().view === "device" && get().listing) void get().loadSamples();
      }
    });
  },

  checkBackupStatus: async () => {
    try {
      const status = await command("backup_status", {});
      set({
        backup: status,
        backupBusy: Boolean(status.running),
        backupChecked: true,
      });
    } catch {
      set({ backupChecked: true });
    }
  },

  loadSamples: async (refresh = false) => {
    if (sampleListingRequest) return sampleListingRequest;
    set({ loadingSamples: true, samplesError: null });
    sampleListingRequest = (async () => {
      try {
        const listing = await command("samples", { refresh });
        if (!listing || !Array.isArray(listing.sounds)) throw new Error("Invalid sample library response");
        set({ listing, loadingSamples: false, samplesError: null });
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        set({ loadingSamples: false, samplesError: message });
        studioToaster.error("sampleListFailed", err);
      } finally {
        sampleListingRequest = null;
      }
    })();
    return sampleListingRequest;
  },

  loadSampleDirectory: async (refresh = false) => {
    if (sampleDirectoryRequest) return sampleDirectoryRequest;
    set({ loadingDirectory: true, directoryError: null });
    sampleDirectoryRequest = (async () => {
      try {
        const directory = await command("sample_directory", { refresh });
        if (!directory || !Array.isArray(directory.sounds))
          throw new Error("Invalid sample directory response");
        set({ directory, directoryError: null });
      } catch (error) {
        set({ directoryError: error instanceof Error ? error.message : String(error) });
      } finally {
        set({ loadingDirectory: false });
        sampleDirectoryRequest = null;
      }
    })();
    return sampleDirectoryRequest;
  },

  setLibraryBusy: (libraryBusy) => set({ libraryBusy }),
  setQuery: (query) => set({ query }),
  setOnlyOurs: (onlyOurs) => set({ onlyOurs }),

  selectSample: async (sound) => {
    set({
      selectedSlot: sound.slot,
      waveBuffer: null,
      waveMessage: "Reading from EP-133…",
      slotDesign: null,
    });

    const designPromise = command("design_for_slot", { slot: sound.slot }).catch(() => null);

    try {
      const { bytes } = await fetchSampleWav(sound.slot);
      const buffer = await decodeSampleWav(bytes);
      const slotDesign = await designPromise;
      if (get().selectedSlot !== sound.slot) return;
      set({ waveBuffer: buffer, waveMessage: "", slotDesign });
    } catch (err) {
      const slotDesign = await designPromise;
      if (get().selectedSlot !== sound.slot) return;
      const message = err instanceof Error ? err.message : String(err);
      set({ waveBuffer: null, waveMessage: `Couldn't read sample: ${message}`, slotDesign });
    }
  },

  playSample: async (slot, announce = true) => {
    try {
      await command("play_sample", { slot });
      if (announce) studioToaster.info("samplePlaying", { slot });
    } catch (err) {
      studioToaster.error("samplePlayFailed", err);
    }
  },

  deleteUploadedSample: async (slot) => {
    try {
      await command("delete_upload", { slot });
      studioToaster.success("sampleDeleted", { slot });
      if (get().selectedSlot === slot) {
        set({
          selectedSlot: null,
          waveBuffer: null,
          waveMessage: "Choose a sample to inspect",
          slotDesign: null,
        });
      }
      await get().loadSamples(true);
    } catch (err) {
      studioToaster.error("sampleDeleteFailed", err);
    }
  },

  startBackup: async () => {
    // Mark the backup busy before the command: the browser transport opens the save picker inside
    // it, and an instant picker rejection emits its final event before the command resolves.
    // Nothing may be awaited before the command, or the picker loses its user activation.
    const { backup: previous, backupBusy: wasBusy } = get();
    if (!wasBusy) {
      set({ backupBusy: true, backup: { running: true, stage: "starting", done: 0, total: 0 } });
    }
    try {
      const message = await command("backup", {});
      studioToaster.info("backupStarting");
      set((state) => (state.backup?.stage === "starting" ? { backup: { ...state.backup, message } } : {}));
    } catch (err) {
      if (!wasBusy) set({ backupBusy: false, backup: previous });
      studioToaster.error("backupFailed", err);
    }
  },

  cancelBackup: async () => {
    try {
      const message = await command("cancel_backup", {});
      studioToaster.info(message === "no backup is running" ? "backupNotRunning" : "backupCancel");
    } catch (err) {
      studioToaster.error("backupCancelFailed", err);
    }
  },

  setAlias: async (name, target) => {
    const cleanName = name.trim();
    const cleanTarget = target.trim();
    if (!cleanName || !cleanTarget) {
      studioToaster.error("aliasInput");
      return false;
    }
    try {
      await command("set_alias", { name: cleanName, target: cleanTarget });
      await useStudioStore.getState().refreshState();
      studioToaster.success("aliasSaved", { name: cleanName, target: cleanTarget });
      return true;
    } catch (err) {
      studioToaster.error("aliasFailed", err);
      return false;
    }
  },

  removeAlias: async (name) => {
    try {
      await command("remove_alias", { name });
      await useStudioStore.getState().refreshState();
      studioToaster.success("aliasRemoved", { name });
    } catch (err) {
      studioToaster.error("aliasFailed", err);
    }
  },
}));
