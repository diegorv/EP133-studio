import "@testing-library/jest-dom/vitest";
import { emptyModel, modelToText } from "@ep133/core/model";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Ep133Unit } from "@/components/beat/Ep133Unit";
import { PatternEditor } from "@/components/beat/PatternEditor";
import { PatternList } from "@/components/beat/PatternList";
import { studioToaster } from "@/components/ui/toast";
import { useDeviceStore } from "@/stores/device-store";
import { useEditorStore } from "@/stores/editor-store";
import { useI18nStore } from "@/stores/i18n-store";
import { usePadsStore } from "@/stores/pads-store";
import { useStudioStore } from "@/stores/studio-store";

class FakeResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

describe("M2 beat view components", () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    window.localStorage.clear();
    vi.stubGlobal("ResizeObserver", FakeResizeObserver);
    if (!Element.prototype.getAnimations) {
      Element.prototype.getAnimations = () => [];
    }
    if (!Element.prototype.scrollIntoView) {
      Element.prototype.scrollIntoView = () => {};
    }

    fetchMock = vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/api/check")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            ok: true,
            result: {
              bpm: 96,
              swing: 54,
              grid: "1/16",
              steps_per_beat: 4,
              step_beats: 0.25,
              length: 16,
              beats: 4,
              maps: {},
              warnings: [],
              source: "",
              tracks: [
                {
                  name: "kick",
                  target: { kind: "pad", label: "A.", note: 36, channel: null },
                  symbols: [..."x.....x...x....."],
                  notes: [],
                  midi_notes: [],
                  line: 4,
                },
              ],
              score: {
                bpm: 96,
                grid: "1/16",
                steps_per_beat: 4,
                beats: 4,
                staves: [
                  {
                    kind: "drums",
                    name: "drums",
                    clef: "percussion",
                    octave_shift: 0,
                    bars: [
                      [
                        {
                          start: 0,
                          length: 1,
                          value: "quarter",
                          dots: 0,
                          rest: false,
                          tuplet: false,
                          tie_start: false,
                          tie_stop: false,
                          heads: [
                            {
                              track: "kick",
                              velocity: 100,
                              position: 2,
                              notehead: "normal",
                              midi: 36,
                              accidental: null,
                              open: false,
                            },
                          ],
                        },
                      ],
                    ],
                  },
                ],
              },
            },
          }),
        };
      }
      if (url.includes("/api/state")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            ok: true,
            result: useStudioStore.getState().server,
          }),
        };
      }
      return { ok: true, status: 200, json: async () => ({ ok: true, result: "ok" }) };
    });
    vi.stubGlobal("fetch", fetchMock);

    useStudioStore.setState({
      server: {
        connection: { connected: true, port: "EP-133 MIDI", channel: 1, simulated: false, listening: true },
        ports: ["EP-133 MIDI"],
        port_error: null,
        playing: null,
        library: {
          patterns: [
            { name: "alpha", text: "@bpm 110\n\nkick: x...|x...|x...|x...\n", bpm: 110, beats: 4 },
            { name: "beta", text: "@bpm 130\n\nsnare: ....|x...|....|x...\n", bpm: 130, beats: 4 },
          ],
          songs: [],
        },
        kit: {
          aliases: { kick: "A.", snare: "A1" },
          custom: {},
          pads: [
            { pad: "A.", note: 36, project_1_sound: "bd", aliases: ["kick"] },
            { pad: "B.", note: 48, project_1_sound: "sub", aliases: ["bass"] },
          ],
        },
        activity: [],
        pass: null,
      },
      pass: null,
      playingMark: null,
      browserSound: false,
    });

    usePadsStore.setState({
      project: null,
      pads: {},
      deviceSelection: null,
      loaded: false,
      loading: false,
      statusError: false,
    });
    useDeviceStore.setState({ deviceTransport: null });

    const m = emptyModel();
    useEditorStore.setState({
      name: "alpha",
      text: modelToText(m),
      model: m,
      pattern: null,
      issues: [],
      warnings: [],
      stale: false,
      tab: "grid",
      brush: "cycle",
      highlightedPad: null,
      keyboardPads: false,
      history: [],
      future: [],
    });
    useI18nStore.getState().setLocale("en");
    useI18nStore.getState().setMode("beginner");
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("switches EP-133 groups, auditions pads, drags Knob X BPM, toggles loop, and adjusts tempo with -/+", async () => {
    render(<Ep133Unit />);

    expect(screen.getByRole("img", { name: "EP-133 Super Segment Display" })).toBeInTheDocument();

    expect(screen.getByRole("button", { name: /Pad A\./i })).toHaveAttribute(
      "title",
      expect.stringContaining("A. · note 36 · Unread"),
    );

    fireEvent.click(screen.getByRole("button", { name: "Select group B" }));
    expect(screen.getByRole("button", { name: /Pad B\./i })).toHaveAttribute(
      "title",
      expect.stringContaining("B. · note 48 · Unread"),
    );

    fireEvent.pointerDown(screen.getByRole("button", { name: /Pad B\./i }));
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/audition",
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({ sound: "B." }),
        }),
      );
    });

    fireEvent.click(screen.getByRole("button", { name: "Tempo plus 1" }));
    expect(useEditorStore.getState().model?.bpm).toBe(97);

    const knobX = screen.getByRole("button", { name: "Knob X: BPM" });
    fireEvent.pointerDown(knobX, { clientY: 200 });
    fireEvent.pointerMove(window, { clientY: 180 });
    fireEvent.pointerUp(window);
    expect(useEditorStore.getState().model?.bpm).toBe(107);

    const prevLoop = useStudioStore.getState().loop;
    fireEvent.click(screen.getByRole("button", { name: "Toggle pattern loop" }));
    expect(useStudioStore.getState().loop).toBe(!prevLoop);
  });

  it("shows a confirmed empty device pad and restores aliases in the browser simulator", () => {
    usePadsStore.setState({
      project: 6,
      pads: {
        "A.": {
          pad: "A.",
          sound: null,
          channel: null,
          mode: null,
          level: null,
          attack: null,
          release: null,
          pan: null,
        },
      },
    });
    render(<Ep133Unit />);

    expect(screen.getByRole("button", { name: /Pad A\./i })).toHaveAttribute("title", "A. · note 36 · Empty");
    expect(screen.getByText("Device pads · last read · P6")).toBeInTheDocument();

    const server = useStudioStore.getState().server;
    if (!server) throw new Error("Missing server fixture");
    act(() =>
      useStudioStore.setState({
        server: { ...server, connection: { ...server.connection, simulated: true } },
      }),
    );

    expect(screen.getByRole("button", { name: /Pad A\./i })).toHaveAttribute("title", "A. · note 36 · kick");
    expect(screen.getByText("Workbench pad aliases")).toBeInTheDocument();
  });

  it("renders PatternEditor, paints step cells, switches Grid/Score/Text tabs, and adds tracks", async () => {
    render(<PatternEditor />);
    await act(async () => {
      await useEditorStore.getState().checkText();
    });

    const stepCell = screen.getByRole("button", { name: /kick step 2:/i });
    fireEvent.pointerDown(stepCell, { button: 0 });
    fireEvent.pointerUp(document);
    expect(useEditorStore.getState().model?.tracks[0]?.symbols[1]).toBe("x");

    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(useEditorStore.getState().model?.tracks.length).toBe(2);

    fireEvent.click(screen.getByRole("tab", { name: "Score" }));
    await waitFor(() => {
      expect(screen.getByRole("img", { name: "Pattern as sheet music" })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("tab", { name: "Text" }));
    expect(screen.getByRole("textbox", { name: "Pattern notation source" })).toBeInTheDocument();
  });

  it("filters patterns, loads one into editor, and requires double-press to delete", async () => {
    render(<PatternList />);

    fireEvent.change(screen.getByRole("searchbox", { name: "Filter patterns" }), {
      target: { value: "bet" },
    });
    expect(screen.queryByRole("button", { name: "alpha" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "beta" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "beta" }));
    expect(useEditorStore.getState().name).toBe("beta");
    expect(useEditorStore.getState().text).toContain("@bpm 130");

    fireEvent.click(screen.getByRole("button", { name: "Delete beta" }));
    const confirmBtn = screen.getByRole("button", { name: "Confirm delete beta" });
    expect(confirmBtn).toHaveTextContent("delete?");
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/delete",
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({ name: "beta" }),
        }),
      );
    });
  });

  it("activates TIMING, ERASE, SHIFT+ERASE, KEYS, FADER, QWERTY pads, inspector, and StepGrid link", async () => {
    render(
      <div>
        <Ep133Unit />
        <PatternEditor />
      </div>,
    );
    await act(async () => {
      await useEditorStore.getState().checkText();
    });

    // TIMING cycles 1/16 -> 1/16T
    const timingBtn = screen.getByRole("button", { name: "Timing / Correct" });
    fireEvent.mouseEnter(timingBtn);
    expect(screen.getByText("TIMING / CORRECT")).toBeInTheDocument();
    fireEvent.click(timingBtn);
    expect(useEditorStore.getState().model?.grid).toBe("1/16T");

    // ERASE sets brush to ".", SHIFT + ERASE jumps to Device view
    const eraseBtn = screen.getByRole("button", { name: "Erase / System" });
    fireEvent.click(eraseBtn);
    expect(useEditorStore.getState().brush).toBe(".");

    fireEvent.click(screen.getByRole("button", { name: "Shift modifier" }));
    fireEvent.click(eraseBtn);
    expect(useStudioStore.getState().view).toBe("device");

    // KEYS shows musical notes across the 12 pads
    fireEvent.click(screen.getByRole("button", { name: "Keys chromatic mode" }));
    expect(screen.getByRole("button", { name: /Pad A\./i })).toHaveTextContent("C2");

    // FADER cycles target LEVEL -> PITCH
    fireEvent.click(screen.getByRole("button", { name: "Fader target" }));
    expect(screen.getByText(/FADER: PITCH/i)).toBeInTheDocument();

    // RECORD arm + pad click writes a hit into the step sequencer
    fireEvent.click(screen.getByRole("button", { name: "Record step arm" }));
    fireEvent.pointerDown(screen.getByRole("button", { name: /Pad A\./i }));
    expect(useEditorStore.getState().model?.tracks[0]?.symbols[0]).toBe("x");

    // QWERTY keyboard pads toggle triggers Pad A4 on 'q', ignored inside <input>
    fireEvent.click(screen.getByRole("button", { name: "Toggle QWERTY keyboard pad triggers" }));
    const nameInput = screen.getByRole("textbox", { name: "Pattern name" });
    fireEvent.keyDown(nameInput, { key: "q" });
    const countBeforeWindowKey = fetchMock.mock.calls.filter(([u]) =>
      String(u).includes("/api/audition"),
    ).length;

    fireEvent.keyDown(window, { key: "q" });
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/audition",
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({ sound: "A4" }),
        }),
      );
    });
    expect(fetchMock.mock.calls.filter(([u]) => String(u).includes("/api/audition")).length).toBeGreaterThan(
      countBeforeWindowKey,
    );

    // Bidirectional highlight from StepGrid row -> EP-133 pad
    const kickBtn = screen.getByRole("button", { name: "kick" });
    fireEvent.mouseEnter(kickBtn);
    expect(useEditorStore.getState().highlightedPad).toBe("A.");
    expect(screen.getByRole("button", { name: /Pad A\./i })).toHaveClass("linked");

    // Pro mode hides the key inspector
    act(() => {
      useI18nStore.getState().setMode("pro");
    });
    expect(screen.queryByText("EP-133 Key Guide")).not.toBeInTheDocument();
  });

  it("syncs active group and selected pad from hardware deviceSelection while allowing manual group clicks", () => {
    const { container } = render(<Ep133Unit />);

    expect(screen.getByRole("button", { name: "Select group A" })).toHaveAttribute("aria-pressed", "true");

    act(() => {
      usePadsStore.setState({
        project: 9,
        deviceSelection: { project: 9, group: "B", pad: "B5" },
      });
    });

    expect(screen.getByRole("button", { name: "Select group B" })).toHaveAttribute("aria-pressed", "true");
    expect(container.querySelector('[data-layer="groupB"]')).toHaveClass("active");
    expect(screen.getByRole("button", { name: /Pad B5/i })).toHaveClass("device-selected");

    fireEvent.click(screen.getByRole("button", { name: "Select group C" }));
    expect(screen.getByRole("button", { name: "Select group C" })).toHaveAttribute("aria-pressed", "true");
    expect(container.querySelector('[data-layer="groupC"]')).toHaveClass("active");
  });

  it("shows honest hardware screen state when idle and syncs live MIDI clock BPM and play indicator", () => {
    usePadsStore.setState({ project: 9 });
    const { container } = render(<Ep133Unit />);

    expect(container.querySelector('[data-layer="modeMain"]')).not.toHaveClass("active");
    expect(container.querySelector('[data-layer="modeTempo"]')).not.toHaveClass("active");
    expect(screen.getByText("Synced: project/group/pad · MIDI clk 102 for live BPM")).toBeInTheDocument();

    act(() => {
      useDeviceStore.setState({ deviceTransport: { playing: true, bpm: 93 } });
    });

    expect(container.querySelector('[data-layer="playIcon"]')).toHaveClass("active");
    expect(container.querySelector('[data-layer="modeTempo"]')).toHaveClass("active");
    expect(container.querySelector('[data-layer="bpmBadge"]')).toHaveClass("active");
    expect(screen.getByText("EP-133 clock · 93 BPM")).toBeInTheDocument();

    act(() => {
      useDeviceStore.setState({ deviceTransport: { playing: false, bpm: null } });
    });

    expect(container.querySelector('[data-layer="playIcon"]')).not.toHaveClass("active");
    expect(container.querySelector('[data-layer="modeTempo"]')).not.toHaveClass("active");
  });

  it("opens the picker with the MIDI name before fetching the pattern export", async () => {
    const picker = vi.fn(() => new Promise(() => {}));
    vi.stubGlobal("showSaveFilePicker", picker);
    render(<PatternEditor />);

    const trigger = screen.getByRole("button", { name: "Export" });
    fireEvent.pointerDown(trigger, { button: 0 });
    fireEvent.pointerUp(trigger);
    // jsdom lacks showPopover, so the menu content stays hidden.
    fireEvent.click(await screen.findByRole("menuitem", { name: /MIDI/i, hidden: true }));

    expect(picker).toHaveBeenCalledWith({
      suggestedName: "pattern.mid",
      types: [{ accept: { "audio/midi": [".mid"] } }],
    });
    expect(fetchMock).not.toHaveBeenCalledWith(expect.stringContaining("/api/midi"));
  });

  it("never fetches or toasts when the pattern export picker is cancelled", async () => {
    const picker = vi.fn(async () => {
      throw new DOMException("cancelled", "AbortError");
    });
    vi.stubGlobal("showSaveFilePicker", picker);
    const errorSpy = vi.spyOn(studioToaster, "error");
    render(<PatternEditor />);

    const trigger = screen.getByRole("button", { name: "Export" });
    fireEvent.pointerDown(trigger, { button: 0 });
    fireEvent.pointerUp(trigger);
    // jsdom lacks showPopover, so the menu content stays hidden.
    fireEvent.click(await screen.findByRole("menuitem", { name: /MIDI/i, hidden: true }));
    await act(async () => {});

    expect(fetchMock).not.toHaveBeenCalledWith(expect.stringContaining("/api/midi"));
    expect(errorSpy).not.toHaveBeenCalled();
  });
});
