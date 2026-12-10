import { GROUPS, type GroupId, PAD_KEYS } from "@ep133/core/device";
import { create } from "zustand";
import { command } from "@/api/client";
import type { DevicePadSelection, PadChangeResponse, PadSetParams, PadSettings } from "@/api/types";
import { studioToaster } from "@/components/ui/toast";
import { realtimeBus } from "@/stores/realtime-bus";

export const PROJECT_COUNT = 9;
export const FIRST_EMPTY_PROJECT = 6;
export { GROUPS, PAD_KEYS };

interface PadsStore {
  devicePort: string | null;
  project: number | null;
  group: GroupId;
  pads: Record<string, PadSettings>;
  selectedPad: string;
  deviceSelection: DevicePadSelection | null;
  loading: boolean;
  saving: boolean;
  loaded: boolean;
  status: string;
  statusError: boolean;

  subscribeEvents: () => () => void;
  setDevicePort: (port: string | null) => void;
  setGroup: (group: GroupId) => void;
  selectPad: (pad: string, options?: { read?: boolean }) => void;
  loadMap: () => Promise<void>;
  readProject: () => Promise<void>;
  openProject: (project: number) => Promise<void>;
  readPad: (pad?: string) => Promise<void>;
  applyPad: (pad: string, settings: PadSetParams) => Promise<boolean>;
  undoPad: () => Promise<void>;
}

let inFlightMapLoad: Promise<void> | null = null;
let readRevision = 0;
let selectionRevision = 0;
let selectReadTimer: number | null = null;

const unreadMap = { pads: {}, loaded: false, loading: false, status: "", statusError: false };

function invalidateReads() {
  readRevision += 1;
  selectionRevision += 1;
  inFlightMapLoad = null;
  if (selectReadTimer !== null) {
    window.clearTimeout(selectReadTimer);
    selectReadTimer = null;
  }
}

export function devicePadLabel(
  pad: PadSettings | undefined,
  { padUnread, padEmpty }: { padUnread: string; padEmpty: string },
): string {
  if (!pad) return padUnread;
  if (!pad.sound) return padEmpty;
  return pad.name || `#${pad.sound}`;
}

function extractChangedPad(res: PadChangeResponse): PadSettings | null {
  if (res.after) return res.after;
  if (typeof res.pad === "object" && res.pad !== null) return res.pad;
  return null;
}

function summarizePad(pad: PadSettings, project: number | null): string {
  const what = pad.sound ? (pad.name ? `${pad.name} (slot ${pad.sound})` : `sound ${pad.sound}`) : "empty";
  const ch = pad.channel ? ` · ch ${pad.channel}` : "";
  return `${pad.pad} in project ${project ?? "?"}: ${what}${ch}`;
}

export const usePadsStore = create<PadsStore>((set, get) => ({
  devicePort: null,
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

  subscribeEvents: () => {
    const unsub = realtimeBus.onServerEvent((event) => {
      if (event.type === "device_pad_selection") {
        const selection: DevicePadSelection = event.pad
          ? { project: event.project, group: event.group, pad: event.pad }
          : { project: event.project, group: event.group };
        const currentProject = get().project;
        if (currentProject !== null && event.project !== currentProject) {
          const { devicePort, loaded } = get();
          invalidateReads();
          set({
            ...unreadMap,
            project: event.project,
            group: event.group,
            selectedPad: event.pad ?? `${event.group}.`,
            deviceSelection: selection,
          });
          if (devicePort || loaded) {
            void get().loadMap();
          }
          return;
        }
        selectionRevision += 1;
        set((state) => ({
          project: state.project ?? event.project,
          group: event.group,
          selectedPad:
            event.pad ?? (state.selectedPad.startsWith(event.group) ? state.selectedPad : `${event.group}.`),
          deviceSelection: selection,
        }));
        return;
      }
      if (event.type === "device_pad_metadata" && event.project === get().project) {
        const existing = get().pads[event.pad];
        if (event.sound !== undefined && event.sound !== existing?.sound) {
          void get().readPad(event.pad);
          return;
        }
        if (!existing?.sound) return;
        const updated = {
          ...existing,
          trim_start: event.trim_start ?? existing.trim_start,
          trim_end: event.trim_end ?? existing.trim_end,
        };
        set((state) => ({ pads: { ...state.pads, [event.pad]: updated } }));
        return;
      }
      if (event.type === "connection") {
        const port = event.connected && !event.simulated ? event.port : null;
        get().setDevicePort(port);
        if (port) void get().loadMap();
        return;
      }
      if (event.type === "project") {
        if (event.project === get().project) return;
        const { devicePort, loaded } = get();
        invalidateReads();
        set({ ...unreadMap, project: event.project, deviceSelection: null });
        if (devicePort || loaded) {
          void get().loadMap();
        }
        return;
      }
      if (event.type === "pad") {
        if (get().project !== event.project) {
          invalidateReads();
          set({ ...unreadMap, project: event.project });
        }
        set((state) => ({
          pads: {
            ...state.pads,
            [event.pad]: {
              ...state.pads[event.pad],
              ...event.settings,
            },
          },
          status:
            event.pad === state.selectedPad ? summarizePad(event.settings, event.project) : state.status,
          statusError: false,
        }));
        if (get().devicePort && !get().loaded) void get().loadMap();
      }
    });
    return () => {
      unsub();
      if (selectReadTimer !== null) {
        window.clearTimeout(selectReadTimer);
        selectReadTimer = null;
      }
    };
  },

  setDevicePort: (port) => {
    if (port === get().devicePort) return;
    invalidateReads();
    set({ ...unreadMap, devicePort: port, project: null, deviceSelection: null, saving: false });
    if (port) void get().loadMap();
  },

  setGroup: (group) => {
    const current = get().selectedPad;
    const nextPad = current.startsWith(group) ? current : `${group}.`;
    set({ group, selectedPad: nextPad });
  },

  selectPad: (pad, options) => {
    const nextGroup = pad[0] as GroupId | undefined;
    const validGroup = nextGroup && GROUPS.includes(nextGroup) ? nextGroup : get().group;
    const existing = get().pads[pad];
    set({
      group: validGroup,
      selectedPad: pad,
      status: existing ? summarizePad(existing, get().project) : get().status,
      statusError: false,
    });
    if (options?.read) {
      if (selectReadTimer !== null) window.clearTimeout(selectReadTimer);
      selectReadTimer = window.setTimeout(() => {
        selectReadTimer = null;
        void get().readPad(pad);
      }, 280);
    }
  },

  loadMap: async () => {
    if (inFlightMapLoad) return inFlightMapLoad;
    const revision = readRevision;
    const selRev = selectionRevision;
    set({ loading: true, statusError: false });
    inFlightMapLoad = (async () => {
      try {
        const res = await command("pads", {});
        if (revision !== readRevision) return;
        const nextPads: Record<string, PadSettings> = {};
        for (const pad of res.pads) {
          nextPads[pad.pad] = pad;
        }
        const applySelection = res.selection && selRev === selectionRevision ? res.selection : null;
        const nextGroup = applySelection?.group ?? get().group;
        const nextSelectedPad = applySelection
          ? (applySelection.pad ??
            (get().selectedPad.startsWith(applySelection.group)
              ? get().selectedPad
              : `${applySelection.group}.`))
          : get().selectedPad;
        const nextDeviceSelection = applySelection
          ? applySelection
          : get().project === res.project
            ? get().deviceSelection
            : null;
        const selected = nextPads[nextSelectedPad];
        set({
          project: res.project,
          pads: nextPads,
          group: nextGroup,
          selectedPad: nextSelectedPad,
          deviceSelection: nextDeviceSelection,
          loading: false,
          loaded: true,
          status: selected
            ? summarizePad(selected, res.project)
            : `Project ${res.project} · ${res.pads.length} pads`,
          statusError: false,
        });
      } catch (err) {
        if (revision !== readRevision) return;
        const message = err instanceof Error ? err.message : String(err);
        set({
          loading: false,
          loaded: true,
          status: `Couldn't read pads: ${message}`,
          statusError: true,
        });
      } finally {
        if (revision === readRevision) inFlightMapLoad = null;
      }
    })();
    return inFlightMapLoad;
  },

  readProject: async () => {
    const revision = readRevision;
    try {
      const { project } = await command("project", {});
      if (revision === readRevision && project !== get().project) {
        invalidateReads();
        set({ ...unreadMap, project });
        if (get().devicePort) void get().loadMap();
      }
    } catch {
      // Device may not be connected over USB yet.
    }
  },

  openProject: async (project) => {
    const port = get().devicePort;
    set({ loading: true, status: `Opening project ${project} on EP-133…`, statusError: false });
    try {
      const res = await command("project_open", { project });
      if (port !== get().devicePort) return;
      studioToaster.success("projectOpened", { project: res.project });
      if (res.project !== get().project) {
        invalidateReads();
        set({ ...unreadMap, project: res.project });
      }
      await get().loadMap();
    } catch (err) {
      if (port !== get().devicePort) return;
      const message = err instanceof Error ? err.message : String(err);
      set({
        loading: false,
        status: `Project not changed: ${message}`,
        statusError: true,
      });
      void get().readProject();
    }
  },

  readPad: async (pad) => {
    const target = pad ?? get().selectedPad;
    const revision = readRevision;
    set({ status: `Reading ${target}…`, statusError: false });
    try {
      const res = await command("pads", { pad: target });
      const updated = res.pads.find((pad) => pad.pad === target) ?? res.pads[0];
      if (!updated || revision !== readRevision) return;
      if (res.project !== get().project) {
        invalidateReads();
        set({ ...unreadMap, project: res.project });
      }
      set((state) => ({
        pads: {
          ...state.pads,
          [updated.pad]: { ...state.pads[updated.pad], ...updated },
        },
        status: summarizePad(updated, res.project),
        statusError: false,
      }));
      if (get().devicePort && !get().loaded) void get().loadMap();
    } catch (err) {
      if (revision !== readRevision) return;
      const message = err instanceof Error ? err.message : String(err);
      set({ status: `Couldn't read ${target}: ${message}`, statusError: true });
    }
  },

  applyPad: async (pad, settings) => {
    if (Object.keys(settings).length === 0) {
      set({ status: `${pad} is already set like that`, statusError: false });
      return true;
    }
    const port = get().devicePort;
    set({ saving: true, status: `Writing ${pad}…`, statusError: false });
    try {
      const res = await command("pad_set", { pad, settings });
      if (port !== get().devicePort) return false;
      const updated = extractChangedPad(res);
      const nextProject = res.project ?? get().project;
      if (nextProject !== get().project) {
        invalidateReads();
        set({ ...unreadMap, project: nextProject });
      }
      set((state) => ({
        saving: false,
        project: nextProject,
        pads: updated
          ? {
              ...state.pads,
              [pad]: { ...state.pads[pad], ...updated },
            }
          : state.pads,
        status: updated ? summarizePad(updated, nextProject) : res.message,
        statusError: false,
      }));
      studioToaster.success("padUpdated", { pad });
      return true;
    } catch (err) {
      if (port !== get().devicePort) return false;
      const message = err instanceof Error ? err.message : String(err);
      set({ saving: false, status: `${pad} not changed: ${message}`, statusError: true });
      studioToaster.error("padUpdateFailed", err);
      return false;
    }
  },

  undoPad: async () => {
    const port = get().devicePort;
    set({ saving: true, status: "Undoing last pad change…", statusError: false });
    try {
      const res = await command("pad_undo", {});
      if (port !== get().devicePort) return;
      const updated = extractChangedPad(res);
      const padLabel = typeof res.pad === "string" ? res.pad : updated?.pad;
      if (res.project !== undefined && res.project !== get().project) {
        invalidateReads();
        set({ ...unreadMap, project: res.project });
      }
      set((state) => ({
        saving: false,
        pads:
          updated && padLabel
            ? {
                ...state.pads,
                [padLabel]: { ...state.pads[padLabel], ...updated },
              }
            : state.pads,
        status: res.message,
        statusError: false,
      }));
      studioToaster.success("padUndoDone");
    } catch (err) {
      if (port !== get().devicePort) return;
      const message = err instanceof Error ? err.message : String(err);
      set({ saving: false, status: message, statusError: true });
      studioToaster.error("padUndoFailed", err);
    }
  },
}));
