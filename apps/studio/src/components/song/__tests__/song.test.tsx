import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PatternList } from "@/components/beat/PatternList";
import { SongArranger } from "@/components/song/SongArranger";
import { SongExportPanel } from "@/components/song/SongExportPanel";
import { useEditorStore } from "@/stores/editor-store";
import { useSongStore } from "@/stores/song-store";
import { useStudioStore } from "@/stores/studio-store";

describe("M3 song view components", () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    window.localStorage.clear();
    fetchMock = vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith("/api/midi?") || url.startsWith("/api/musicxml?")) {
        return new Response(new Uint8Array([1]), {
          headers: {
            "Content-Disposition": url.startsWith("/api/midi?")
              ? 'attachment; filename="set-one.mid"'
              : 'attachment; filename="set-one.musicxml"',
          },
        });
      }
      if (url.includes("/api/state")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ ok: true, result: useStudioStore.getState().server }),
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ ok: true, result: { sections: [], order: [], seconds: 4 } }),
      };
    });
    vi.stubGlobal("fetch", fetchMock);

    useStudioStore.setState({
      server: {
        connection: { connected: false, port: null, channel: 1, simulated: false, listening: false },
        ports: [],
        port_error: null,
        playing: null,
        library: {
          patterns: [
            { name: "intro", text: "@bpm 120\n\nkick: x...\n", bpm: 120, beats: 4 },
            { name: "verse", text: "@bpm 120\n\nkick: x.x.\n", bpm: 120, beats: 4 },
          ],
          songs: [{ name: "set-one", arrangement: "intro x2, intro+verse", bpm: 120 }],
        },
        kit: { aliases: {}, custom: {}, pads: [] },
        activity: [],
        pass: null,
      },
      pass: null,
      playingMark: null,
      loop: true,
    });
    useEditorStore.setState({ name: "intro" });
    useSongStore.setState({
      name: "",
      arrangement: "",
      sections: [],
      lanes: [],
      issue: null,
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("adds patterns from PatternList +, edits SongArranger cells/repeats, and syncs text", async () => {
    render(
      <div>
        <PatternList />
        <SongArranger />
      </div>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Add intro to song" }));
    fireEvent.click(screen.getByRole("button", { name: "Add verse to song" }));
    expect(useSongStore.getState().arrangement).toBe("intro, verse");

    // Layer verse in section 1
    fireEvent.click(screen.getByRole("button", { name: "Enable verse in section 1" }));
    expect(useSongStore.getState().arrangement).toBe("intro+verse, verse");

    // Step section 2 repeat +1
    fireEvent.click(screen.getByRole("button", { name: "Play section 2 more times" }));
    expect(useSongStore.getState().arrangement).toBe("intro+verse, verse x2");

    // Click Play song
    fireEvent.click(screen.getByRole("button", { name: "Play song" }));
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/play",
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({ what: "intro+verse, verse x2", loop: true, now: true }),
        }),
      );
    });
  });

  it("opens a saved song and downloads MIDI and MusicXML through the transport", async () => {
    const downloads: string[] = [];
    const createObjectURL = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:score");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      downloads.push(this.download);
    });
    render(
      <div>
        <SongArranger />
        <SongExportPanel />
      </div>,
    );

    fireEvent.click(screen.getByRole("button", { name: "set-one" }));
    expect(useSongStore.getState().name).toBe("set-one");
    expect(useSongStore.getState().arrangement).toBe("intro x2, intro+verse");

    fireEvent.click(screen.getByRole("button", { name: /Download MIDI/i }));
    fireEvent.click(screen.getByRole("button", { name: /Download MusicXML/i }));
    const query = `what=${encodeURIComponent("intro x2, intro+verse")}`;
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(`/api/midi?${query}`);
      expect(fetchMock).toHaveBeenCalledWith(`/api/musicxml?${query}`);
      expect(downloads).toEqual(["set-one.mid", "set-one.musicxml"]);
      expect(createObjectURL).toHaveBeenCalledTimes(2);
    });
  });

  it("opens the save picker inside the click and writes the MIDI export", async () => {
    const writable = {
      write: vi.fn(async (_data: ArrayBuffer | Uint8Array | Blob) => {}),
      close: vi.fn(async () => {}),
      abort: vi.fn(async (_reason?: unknown) => {}),
    };
    const handle = { createWritable: vi.fn(async () => writable) };
    const picker = vi.fn(async (_options: unknown) => handle);
    vi.stubGlobal("showSaveFilePicker", picker);

    render(
      <div>
        <SongArranger />
        <SongExportPanel />
      </div>,
    );

    fireEvent.click(screen.getByRole("button", { name: "set-one" }));
    fireEvent.click(screen.getByRole("button", { name: /Download MIDI/i }));

    expect(picker).toHaveBeenCalledWith({
      suggestedName: "pattern.mid",
      types: [{ accept: { "audio/midi": [".mid"] } }],
    });
    expect(fetchMock).not.toHaveBeenCalledWith(expect.stringContaining("/api/midi"));

    await waitFor(() => {
      expect(writable.close).toHaveBeenCalled();
    });
    expect(writable.write).toHaveBeenCalledTimes(1);
    const written = writable.write.mock.calls[0]?.[0];
    expect(written).toBeInstanceOf(ArrayBuffer);
    if (!(written instanceof ArrayBuffer)) throw new Error("expected the fetched bytes");
    expect(new Uint8Array(written)).toEqual(new Uint8Array([1]));
    expect(writable.abort).not.toHaveBeenCalled();
  });
});
