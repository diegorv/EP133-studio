import { beforeEach, describe, expect, it, vi } from "vitest";
import { studioToaster } from "@/components/ui/toast";
import { useDeviceStore } from "@/stores/device-store";
import { realtimeBus } from "@/stores/realtime-bus";
import { useStudioStore } from "@/stores/studio-store";

describe("device-store", () => {
  beforeEach(() => {
    window.localStorage.clear();
    useDeviceStore.setState({
      midiLog: [],
      midiPaused: false,
      midiShowNoteOff: false,
      midiTotalHits: 0,
      deviceTransport: null,
      listing: null,
      loadingSamples: false,
      samplesError: null,
      query: "",
      onlyOurs: false,
      selectedSlot: null,
      waveBuffer: null,
      waveMessage: "Choose a sample to inspect",
      slotDesign: null,
      backup: null,
      backupBusy: false,
      backupChecked: false,
    });
    useStudioStore.setState({
      server: {
        connection: { connected: true, port: "EP-133", channel: 1, simulated: false, listening: true },
        ports: ["EP-133"],
        port_error: null,
        playing: null,
        library: { patterns: [], songs: [] },
        kit: { aliases: { kick: "A." }, custom: {}, pads: [] },
        activity: [],
        pass: null,
      },
    });
  });

  it("records incoming and outgoing MIDI notes, respects note-off filter, pause, and clear", () => {
    const unsub = useDeviceStore.getState().subscribeMidi();

    realtimeBus.emitNote({ type: "note", time: 1700000000, on: true, note: 36, channel: 1, velocity: 110 });
    realtimeBus.emitNote({ type: "note", time: 1700000001, on: false, note: 36, channel: 1, velocity: 0 });
    realtimeBus.emitDeviceNote({
      type: "device_note",
      time: 1700000002,
      on: true,
      note: 37,
      channel: 1,
      velocity: 95,
    });

    let state = useDeviceStore.getState();
    expect(state.midiTotalHits).toBe(2);
    expect(state.midiLog).toHaveLength(2);
    expect(state.midiLog[0]?.direction).toBe("in");
    expect(state.midiLog[0]?.pad).toBe("A0");
    expect(state.midiLog[1]?.direction).toBe("out");
    expect(state.midiLog[1]?.pad).toBe("A.");

    useDeviceStore.getState().setMidiShowNoteOff(true);
    realtimeBus.emitNote({ type: "note", time: 1700000003, on: false, note: 36, channel: 1, velocity: 0 });
    expect(useDeviceStore.getState().midiLog).toHaveLength(3);

    useDeviceStore.getState().setMidiPaused(true);
    realtimeBus.emitNote({ type: "note", time: 1700000004, on: true, note: 38, channel: 1, velocity: 80 });
    expect(useDeviceStore.getState().midiLog).toHaveLength(3);

    useDeviceStore.getState().clearMidiLog();
    state = useDeviceStore.getState();
    expect(state.midiLog).toHaveLength(0);
    unsub();
  });

  it("loads samples, triggers backup/cancel + SSE progress, and sets/removes aliases", async () => {
    const fetchMock = vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/api/state")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ ok: true, result: useStudioStore.getState().server }),
        };
      }
      if (url.includes("/api/samples")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            ok: true,
            result: {
              sounds: [
                {
                  slot: 700,
                  name: "sub bass",
                  bytes: 40960,
                  seconds: 0.45,
                  channels: 1,
                  samplerate: 46875,
                  root: "C2",
                  playmode: "key",
                  crc: 0x1234abcd,
                  ours: true,
                },
              ],
              occupied: 1,
              empty: 998,
              bytes: 40960,
            },
          }),
        };
      }
      if (url.includes("/api/backup_status")) {
        return { ok: true, status: 200, json: async () => ({ ok: true, result: { running: false } }) };
      }
      return { ok: true, status: 200, json: async () => ({ ok: true, result: "ok" }) };
    });
    vi.stubGlobal("fetch", fetchMock);

    const unsub = useDeviceStore.getState().subscribeEvents();
    await useDeviceStore.getState().loadSamples();
    expect(useDeviceStore.getState().listing?.occupied).toBe(1);

    await useDeviceStore.getState().startBackup();
    expect(useDeviceStore.getState().backupBusy).toBe(true);

    realtimeBus.emitServerEvent({
      type: "backup",
      time: 10,
      stage: "done",
      done: 1,
      total: 1,
      message: "Saved backup",
    });
    expect(useDeviceStore.getState().backupBusy).toBe(false);

    const saved = await useDeviceStore.getState().setAlias("sub", "A.");
    expect(saved).toBe(true);
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/set_alias",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ name: "sub", target: "A." }),
      }),
    );

    await useDeviceStore.getState().removeAlias("sub");
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/remove_alias",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ name: "sub" }),
      }),
    );

    await useDeviceStore.getState().deleteUploadedSample(700);
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/delete_upload",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ slot: 700 }),
      }),
    );

    unsub();
    vi.unstubAllGlobals();
  });

  it("stops a backup that could not be saved or verified and shows the verdict", () => {
    const errorSpy = vi.spyOn(studioToaster, "error").mockImplementation(() => {});
    const unsub = useDeviceStore.getState().subscribeEvents();

    realtimeBus.emitServerEvent({ type: "backup", time: 10, stage: "not-saved" });
    expect(useDeviceStore.getState().backupBusy).toBe(false);
    expect(errorSpy).toHaveBeenCalledWith("backupNotSaved");

    errorSpy.mockClear();
    realtimeBus.emitServerEvent({ type: "backup", time: 11, stage: "unverified", error: "boom" });
    expect(useDeviceStore.getState().backupBusy).toBe(false);
    expect(errorSpy).toHaveBeenCalledWith("backupUnverified", "boom");

    unsub();
    errorSpy.mockRestore();
  });

  it("clears the busy state when the backup command is rejected", async () => {
    const errorSpy = vi.spyOn(studioToaster, "error").mockImplementation(() => {});
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        status: 200,
        json: async () => ({
          ok: false,
          error: "Connect an EP-133 over USB before running a device backup.",
        }),
      })),
    );

    await useDeviceStore.getState().startBackup();

    expect(useDeviceStore.getState().backupBusy).toBe(false);
    expect(useDeviceStore.getState().backup).toBeNull();
    expect(errorSpy).toHaveBeenCalledWith("backupFailed", expect.anything());
    vi.unstubAllGlobals();
    errorSpy.mockRestore();
  });

  it("leaves a running backup's progress alone when startBackup finds one already running", async () => {
    const running = { running: true, stage: "reading", done: 3, total: 9 };
    useDeviceStore.setState({ backup: running, backupBusy: true });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        status: 200,
        json: async () => ({ ok: true, result: "backup already running" }),
      })),
    );

    await useDeviceStore.getState().startBackup();

    expect(useDeviceStore.getState().backupBusy).toBe(true);
    expect(useDeviceStore.getState().backup).toEqual(running);
    vi.unstubAllGlobals();
  });

  it("puts sample names into the library listing as they are read", () => {
    const entry = (slot: number) => ({ slot, name: `${slot}.pcm`, bytes: 100, ours: false });
    useDeviceStore.setState({
      directory: { sounds: [entry(5), entry(6)], occupied: 2, empty: 997, bytes: 200 },
    });
    const unsub = useDeviceStore.getState().subscribeEvents();
    realtimeBus.emitServerEvent({
      type: "samples",
      time: 1,
      stage: "named",
      names: [{ slot: 5, name: "nt kick d" }],
    });
    expect(useDeviceStore.getState().directory?.sounds.map(({ name }) => name)).toEqual([
      "nt kick d",
      "6.pcm",
    ]);
    unsub();
  });

  it("tracks device_transport clock events and clears them on disconnect or simulator", () => {
    const unsub = useDeviceStore.getState().subscribeEvents();
    realtimeBus.emitServerEvent({
      type: "device_transport",
      time: 1,
      playing: true,
      bpm: 93,
    });
    expect(useDeviceStore.getState().deviceTransport).toEqual({ playing: true, bpm: 93 });

    realtimeBus.emitServerEvent({
      type: "connection",
      time: 2,
      connected: true,
      port: "Browser simulator",
      channel: 1,
      simulated: true,
      listening: false,
    });
    expect(useDeviceStore.getState().deviceTransport).toBeNull();
    unsub();
  });
});
