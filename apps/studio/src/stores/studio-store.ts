import { noteToPad } from "@ep133/core/device";
import { create } from "zustand";
import { command, getState, listenEvents } from "@/api/client";
import type { ActivityEntry, CommandMap, CommandName, FullState, PlaybackPass } from "@/api/types";
import { getBrowserSynth } from "@/audio/synth-singleton";
import { studioToaster } from "@/components/ui/toast";
import { roleForName, roleForPad } from "@/domain/roles";
import { migrateLegacyStorage, STORAGE_PREFIX } from "@/domain/storage";
import type { NotificationKey } from "@/i18n/locales/notifications";
import { useEditorStore } from "@/stores/editor-store";
import type { ViewId } from "@/stores/layout-store";
import { realtimeBus } from "@/stores/realtime-bus";
import { useSongStore } from "@/stores/song-store";

const VALID_VIEWS: readonly ViewId[] = ["beat", "song", "sounds", "device", "learn"];
const MAX_ACTIVITY = 80;

function isViewId(value: string | null | undefined): value is ViewId {
  return typeof value === "string" && (VALID_VIEWS as readonly string[]).includes(value);
}

function readInitialView(): ViewId {
  if (typeof window === "undefined") return "beat";
  const hashView = window.location.hash.replace(/^#/, "");
  if (isViewId(hashView)) return hashView;
  try {
    const saved = window.localStorage.getItem(`${STORAGE_PREFIX}view`);
    if (isViewId(saved)) return saved;
  } catch {
    // Ignore storage errors.
  }
  return "beat";
}

function readInitialBrowserSound(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(`${STORAGE_PREFIX}browserSound`) === "1";
  } catch {
    return false;
  }
}

export type PlayingMark = "pattern" | "song" | `name:${string}` | null;

export interface RequestedPlay {
  label: string;
  mark: Exclude<PlayingMark, null>;
}

export interface ActivityRecord extends ActivityEntry {
  id: number;
}

let nextActivityId = 1;
function toActivityRecord(entry: ActivityEntry): ActivityRecord {
  return { ...entry, id: nextActivityId++ };
}

export interface QueuedPlay {
  label: string;
  starts_in: number;
}

interface StudioStore {
  server: FullState | null;
  online: boolean;
  loading: boolean;
  error: string | null;

  view: ViewId;
  pass: PlaybackPass | null;
  queued: QueuedPlay | null;
  focus: boolean;
  loop: boolean;
  playingMark: PlayingMark;
  playingLabel: string | null;
  requestedPlay: RequestedPlay | null;
  browserSound: boolean;

  activity: ActivityRecord[];
  unreadLog: number;
  logOpen: boolean;
  pendingPatternLoad: number;
  mutedPads: Record<string, boolean>;
  soloPads: Record<string, boolean>;

  bootstrap: () => () => void;
  refreshState: () => Promise<void>;
  setView: (view: ViewId, options?: { syncHash?: boolean }) => void;
  setFocus: (focus: boolean) => void;
  setLoop: (loop: boolean) => void;
  setLogOpen: (open: boolean) => void;
  toggleLog: () => void;
  toggleBrowserSound: (enabled?: boolean) => void;
  togglePadMute: (padOrTrack: string) => void;
  togglePadSolo: (padOrTrack: string) => void;
  runCommand: <K extends CommandName>(
    name: K,
    body?: CommandMap[K]["req"],
    errorTitle?: NotificationKey,
  ) => Promise<CommandMap[K]["res"] | null>;
  playWhat: (
    what: string,
    options?: { mark?: Exclude<PlayingMark, null>; now?: boolean; loop?: boolean },
  ) => Promise<void>;
  toggleNamedPattern: (name: string) => Promise<void>;
  auditionOnce: (name: string) => Promise<void>;
  stopPlayback: () => Promise<void>;
  connectPort: (port?: string | null) => Promise<void>;
  disconnectPort: () => Promise<void>;
}

function appendActivity(list: ActivityRecord[], entry: ActivityEntry): ActivityRecord[] {
  const next = [...list, toActivityRecord(entry)];
  return next.length > MAX_ACTIVITY ? next.slice(next.length - MAX_ACTIVITY) : next;
}

function isAudibleForTrack(
  key: string,
  muted: Record<string, boolean>,
  solo: Record<string, boolean>,
): boolean {
  const hasSolo = Object.values(solo).some(Boolean);
  if (hasSolo) return Boolean(solo[key]);
  return !muted[key];
}

function resolvePadRole(server: FullState | null, midiNote: number): string {
  const padInfo = noteToPad(midiNote);
  const padLabel = padInfo?.label;
  if (!padLabel) return "other";
  const row = server?.kit.pads.find((p) => p.pad === padLabel);
  const soundName = row?.project_1_sound ?? row?.aliases[0];
  return (soundName ? roleForName(soundName) : null) ?? roleForPad(padLabel);
}

export const useStudioStore = create<StudioStore>((set, get) => ({
  server: null,
  online: false,
  loading: true,
  error: null,

  view: readInitialView(),
  pass: null,
  queued: null,
  focus: false,
  loop: true,
  playingMark: null,
  playingLabel: null,
  requestedPlay: null,
  browserSound: readInitialBrowserSound(),

  activity: [],
  unreadLog: 0,
  logOpen: false,
  pendingPatternLoad: 0,
  mutedPads: {},
  soloPads: {},

  bootstrap: () => {
    migrateLegacyStorage();

    if (typeof window !== "undefined") {
      const initialView = readInitialView();
      if (initialView !== get().view) set({ view: initialView });
      if (window.location.hash !== `#${initialView}`) {
        window.history.replaceState(null, "", `#${initialView}`);
      }
    }

    if (get().browserSound) {
      try {
        getBrowserSynth().enable();
      } catch {
        // Browsers may block WebAudio creation until first gesture.
      }
    }

    let refreshTimer: number | null = null;
    const scheduleRefresh = () => {
      if (refreshTimer !== null) window.clearTimeout(refreshTimer);
      refreshTimer = window.setTimeout(() => {
        refreshTimer = null;
        void get().refreshState();
      }, 60);
    };

    const onHashChange = () => {
      const next = window.location.hash.replace(/^#/, "");
      if (isViewId(next) && next !== get().view) {
        get().setView(next, { syncHash: false });
      }
    };
    window.addEventListener("hashchange", onHashChange);

    void get().refreshState();

    const unsubscribe = listenEvents(
      (event) => {
        switch (event.type) {
          case "pass": {
            const req = get().requestedPlay;
            const mark: PlayingMark =
              req && req.label === event.label
                ? req.mark
                : event.label === "song"
                  ? "song"
                  : event.label === "pattern"
                    ? "pattern"
                    : `name:${event.label}`;
            set({
              pass: event,
              queued: null,
              playingMark: mark,
              playingLabel: event.label,
            });
            realtimeBus.emitPass(event);
            break;
          }
          case "queued":
            set({ queued: { label: event.label, starts_in: event.starts_in } });
            break;
          case "stopped":
            set({ pass: null, queued: null, playingMark: null, playingLabel: null, requestedPlay: null });
            realtimeBus.emitPass(null);
            break;
          case "note": {
            realtimeBus.emitNote(event);
            if (event.on && get().browserSound) {
              const role = resolvePadRole(get().server, event.note);
              const padLabel = event.channel === 1 ? noteToPad(event.note)?.label : undefined;
              const mixKey = padLabel ?? `ch${event.channel}`;
              if (isAudibleForTrack(mixKey, get().mutedPads, get().soloPads)) {
                getBrowserSynth().trigger(role, event.velocity, event.note, padLabel);
              }
            }
            break;
          }
          case "device_note": {
            realtimeBus.emitDeviceNote(event);
            if (event.on && get().browserSound) {
              const role = resolvePadRole(get().server, event.note);
              const padLabel = event.channel === 1 ? noteToPad(event.note)?.label : undefined;
              const mixKey = padLabel ?? `ch${event.channel}`;
              if (isAudibleForTrack(mixKey, get().mutedPads, get().soloPads)) {
                getBrowserSynth().trigger(role, event.velocity, event.note, padLabel);
              }
            }
            break;
          }
          case "activity": {
            set((s) => ({
              activity: appendActivity(s.activity, event),
              unreadLog: s.logOpen ? s.unreadLog : s.unreadLog + 1,
            }));
            break;
          }
          case "connection":
          case "library":
          case "pad":
          case "project":
          case "pack":
          case "backup":
          case "designs":
          case "kit":
            realtimeBus.emitServerEvent(event);
            scheduleRefresh();
            break;
          case "samples":
            realtimeBus.emitServerEvent(event);
            // Names arrive in many small batches and only touch the sample library.
            if (event.stage !== "named") scheduleRefresh();
            break;
          case "upload":
          case "design":
          case "device_pad_selection":
          case "device_pad_metadata":
          case "device_transport":
            realtimeBus.emitServerEvent(event);
            break;
        }
      },
      (online) => set({ online }),
    );

    return () => {
      if (refreshTimer !== null) window.clearTimeout(refreshTimer);
      window.removeEventListener("hashchange", onHashChange);
      unsubscribe();
    };
  },

  refreshState: async () => {
    try {
      const state = await getState();
      const pass = state.pass ?? null;
      const playingMark: PlayingMark = pass?.label === "song" ? "song" : pass ? "pattern" : null;
      set({
        server: state,
        loading: false,
        error: null,
        pass,
        queued: null,
        playingMark,
        activity: Array.isArray(state.activity)
          ? state.activity.slice(-MAX_ACTIVITY).map(toActivityRecord)
          : [],
      });
      realtimeBus.emitPass(pass);
    } catch (err) {
      set({
        loading: false,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  },

  setView: (view, options) => {
    set({ view });
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem(`${STORAGE_PREFIX}view`, view);
      } catch {
        // Ignore storage errors.
      }
      if (options?.syncHash !== false && window.location.hash !== `#${view}`) {
        window.history.replaceState(null, "", `#${view}`);
      }
    }
  },

  setFocus: (focus) => set({ focus }),
  setLoop: (loop) => set({ loop }),

  setLogOpen: (open) =>
    set((s) => ({
      logOpen: open,
      unreadLog: open ? 0 : s.unreadLog,
    })),

  togglePadMute: (padOrTrack) =>
    set((s) => ({
      mutedPads: { ...s.mutedPads, [padOrTrack]: !s.mutedPads[padOrTrack] },
    })),

  togglePadSolo: (padOrTrack) =>
    set((s) => ({
      soloPads: { ...s.soloPads, [padOrTrack]: !s.soloPads[padOrTrack] },
    })),

  toggleLog: () => {
    const next = !get().logOpen;
    get().setLogOpen(next);
  },

  toggleBrowserSound: (enabled) => {
    const target = enabled ?? !get().browserSound;
    const synth = getBrowserSynth();
    if (target) {
      try {
        synth.enable();
        synth.tap();
      } catch {
        studioToaster.error("webAudioUnavailable");
        return;
      }
    } else {
      synth.disable();
    }
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem(`${STORAGE_PREFIX}browserSound`, target ? "1" : "0");
      } catch {
        // Ignore storage errors.
      }
    }
    set({ browserSound: target });
  },

  runCommand: async (name, body, errorTitle) => {
    try {
      return await command(name, body);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      studioToaster.error(errorTitle ?? (name === "play" ? "playbackFailed" : "operationFailed"), err);
      set({ error: message });
      return null;
    }
  },

  playWhat: async (what, options) => {
    if (get().browserSound) {
      try {
        getBrowserSynth().enable();
      } catch {
        // Ignore if blocked.
      }
    }

    let payloadWhat = what;
    let mark: Exclude<PlayingMark, null> = options?.mark ?? (what === "song" ? "song" : "pattern");
    let expectedLabel = what.trim();

    if (what === "pattern") {
      const editorText = useEditorStore.getState().text;
      if (!editorText.trim()) {
        studioToaster.error("emptyPlaybackPattern");
        return;
      }
      payloadWhat = editorText;
      mark = "pattern";
      expectedLabel = "pattern";
    } else if (what === "song") {
      const arrangement = useSongStore.getState().arrangement.trim();
      if (!arrangement) {
        studioToaster.error("emptyPlaybackSong");
        return;
      }
      payloadWhat = arrangement;
      mark = "song";
      expectedLabel = arrangement;
    } else if (!options?.mark) {
      mark = `name:${what.trim()}`;
    }

    set({ requestedPlay: { label: expectedLabel, mark } });
    const res = await get().runCommand(
      "play",
      {
        what: payloadWhat,
        loop: options?.loop ?? get().loop,
        now: options?.now ?? true,
      },
      "playbackFailed",
    );
    if (res === null) {
      set({ requestedPlay: null });
    } else {
      set({ playingMark: mark, playingLabel: expectedLabel });
    }
  },

  toggleNamedPattern: async (name) => {
    if (get().playingMark === `name:${name}`) {
      await get().stopPlayback();
      return;
    }
    await get().playWhat(name, { mark: `name:${name}`, now: true });
  },

  auditionOnce: async (name) => {
    await get().playWhat(name, { mark: `name:${name}`, loop: false, now: true });
  },

  stopPlayback: async () => {
    set({ requestedPlay: null });
    await get().runCommand("stop", {}, "stopFailed");
    set({ pass: null, queued: null, playingMark: null, playingLabel: null });
    realtimeBus.emitPass(null);
  },

  connectPort: async (port) => {
    const res = await get().runCommand("connect", { port: port ?? undefined }, "connectFailed");
    if (res !== null) await get().refreshState();
  },

  disconnectPort: async () => {
    const res = await get().runCommand("disconnect", {}, "disconnectFailed");
    if (res !== null) await get().refreshState();
  },
}));
