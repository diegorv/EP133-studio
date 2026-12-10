# 03 · Shell and Four Workbenches: Detailed Polish Spec

> **Upstream document.** Translated from a document written for [EP-133 Studio](https://github.com/Loosand/EP133-studio) by Loosand, and kept here as a record of its design. It describes upstream's plans, not this fork's, and some paths and links it names (such as `apps/site` and the Vercel deploy workflow) no longer exist in this repository.

> [中文](../../../architecture/design-polish/03-WORKBENCHES-AND-SHELL-SPEC.md) | **English** | [Português (Brasil)](../../../pt-BR/architecture/design-polish/03-WORKBENCHES-AND-SHELL-SPEC.md)

- Parent master plan: [DESIGN_POLISH_AND_UI_ARCHITECTURE.md](../DESIGN_POLISH_AND_UI_ARCHITECTURE.md)
- Corresponding phases: **Phase 1 (shell and baseline) → Phase 2 (Beat) → Phase 3 (Sounds) → Phase 4 (Song / Device / wrap-up)**

---

## 1. Global shell and navigation decluttering (`apps/studio/src/components/shell/`)

Comparing against [overview.png](../../../../screenshots/zh-CN/overview.png) and [Topbar.tsx](../../../../apps/studio/src/components/shell/Topbar.tsx): the current top bar and sidebar lay out a large number of buttons flat as dense bordered blocks, so the first impression lacks breathing room.

### 1.1 Key changes for `Topbar` / `Sidebar` / `TransportControls` / `NowPlayingBar`
1. **Three-zone instrument top bar order**:
   - **Left zone (brand + current workbench title/Tab)**: keep the restrained TE `EP` logo and the four-view switcher (`Tabs` + `motion` `layoutId` slider).
   - **Center zone (core transport `TransportControls` + `NowPlayingBar`)**: hosted by `@ep133/ui/toolbar`, integrating `Play Pattern`, `Play Song`, `Stop`, `Loop`, `Focus`; the status window in the middle keeps its dark instrument-display look. The `NowPlayingBar` progress stripe animation is driven by `motion.div` instead, and the CSS `@keyframes np-stripe` is deleted.
   - **Right zone (device connection `ConnectionMenu` + tool drawer)**: keep the Web MIDI status indicator, the live `USB`/`试听` (Preview) status, Remote MCP, and the sample library shortcut; secondary actions (layout editing, logs, language, beginner mode toggle) are tucked into layered `Menu` / `Switch` controls, so a single row is not crammed with 15 boxed buttons.
2. **Unified containers: `ModuleCard` → `InstrumentSection`**
   - Consolidate and upgrade `apps/studio/src/components/ui/module-card.tsx` into `@ep133/ui/instrument-section`:
     - Remove the hard black solid border (`border-[1.5px] border-te-ink`) and the `5px 5px 0` shadow; use `1px border-te-ink/15` + a very thin inner highlight and a soft shadow (`var(--shadow-te-sm)`) instead.
     - Unify the module number badges (`01`, `02`, `03`), monospaced titles, a subtitle description slot, and the collapse animation (`@ep133/ui/collapsible` + `motion`).
3. **Bringing global shortcuts and tip cards into compliance**
   - `HoverTip` / `TermTip` / `StudioToastRegion` all import from `@ep133/ui/tooltip`, `@ep133/ui/popover`, `@ep133/ui/toast` instead, eliminating direct references to `@ui-sdk/react/*`.
   - `useGlobalShortcuts` moves to `@ep133/ui/shortcuts`, naturally isolated from overlay/input field contexts.

---

## 2. Beat workbench refinement (Phase 2 · `apps/studio/src/components/beat/`)

Components involved: `PatternEditor`, `StepGrid`, `PatternList`, `ScoreView`, `PianoStrip`, `PatternText`.

### 2.1 Current problems and polish details

| Pain point | Change | Primitives used |
| :--- | :--- | :--- |
| **The link between `Ep133Unit` and the step sequencer on the right is not direct enough** | Set up two-way sync in the Beat view: clicking `Group A–D` / `Pad` on the device automatically highlights the track on the right; turning the device's `X/Y` knobs in `TEMPO`/`TIMING` mode directly updates `BPM` / `Swing` / `Grid`; during playback, the bar readout on the device screen, the VU bars, and the Pad LEDs stay strictly in sync with the step cursor on the right | `@ep133/hardware` `<Ep133Unit />` + `realtimeBus` |
| **`StepGrid` carries 326 lines of legacy styles in `beat.css` and bare `<button>` elements** | Migrate everything to a Tailwind v4 grid layout; keep the distinct background shading for strong/weak beats across the 4 beats; move the brush toolbar to `@ep133/ui/toolbar`, and build the velocity/length edit popups from `@ep133/ui/popover` + `NumberInput` | `@ep133/ui/toolbar`, `popover`, `number-input`, `toggle` |
| **Pitched tracks (`jbass` / `wurli` / `flute`) are currently shown as a whole row of plain text** | While keeping quick text editing, give each step's note a readable pitch pill and a click-to-expand Popover with a mini piano/octave fine-tuning (reusing the visual DNA of `PianoStrip`), supporting quick in-step transposition/length changes | `@ep133/ui/popover`, `segmented-control` |
| **Three large blocks of English MIDI conflict warnings at the bottom take up too much height** | Replace them with a single compact Chinese `@ep133/ui/status-pill` (for example: `3 条旋律轨音符与打击垫键位重叠 · 点击查看或设为 MIDI Ch 1`, "notes on 3 melody tracks overlap pad key mappings · click to view or set to MIDI Ch 1"); clicking it expands a Chinese diagnostic Popover and supports one-click locate-and-adjust | `@ep133/ui/status-pill`, `popover` |

---

## 3. Sounds and sample workbench refinement (Phase 3 · `apps/studio/src/components/sounds/`)

Components involved: `SoundDesigner`, `DesignControls`, `PadMapPanel`, `SampleLibrary`, `SampleLibraryInspector`, `SampleTab`, `KitTab`, `PackListPanel`.

### 3.1 Instrument-style refactor of `DesignControls.tsx` (929 lines)

Comparing against [sounds.png](../../../../screenshots/zh-CN/sounds.png), the biggest current problem is "a full column of long, thin orange sliders stacked on top of each other + an `88px` first column that hard-truncates Chinese labels (e.g. `unison voic...`, `基准音高 Pit...` (Base pitch)) + nested thick black frames + hand-written `editingExact` input logic".

1. **Split into an instrument-style layout**:
   - Split the giant `DesignControls.tsx` by responsibility into independent sub-panels (`EngineSection`, `LevelPitchSection`, `EnvelopeSection`, `FilterModSection`, `LayerHeader`).
   - **Control upgrades**:
     - Continuous knob-type parameters such as frequency, resonance, detune, stereo width, Drive, Cutoff → use `@ep133/ui/knob` (a 3- or 4-column precision knob grid that shows the full Chinese and English names and the `--font-num` value, with **zero label truncation**).
     - Volume and ADSR (Attack / Hold / Decay / Sustain / Release) → use horizontal/vertical `@ep133/ui/fader` + `NumberInput` combinations (keeping the visual intuition of an ADSR fader bank).
     - Waveform/mode/toggle parameters → use `@ep133/ui/select`, `SegmentedControl`, and `Switch`.
   - **Remove hand-written state hooks**: drop the hand-written `editingExact` state and `exactInputRef` in `ParamRow`, and let `@ep133/ui/number-input` and the `Knob` double-click/scroll-wheel interactions handle it uniformly.
2. **Waveform / spectrum / acoustic view refinement**:
   - Keep the dark-background, high-precision oscilloscope look of `design-draw.ts`; refine the canvas frame, the db/Hz/ms scale typography, and the button order in the preview/long-press/output routing bar. Group the `Vary` and `Morph` blocks with thin lines and pair them with `NumberInput` / `Knob`.

### 3.2 `SampleLibrary` and `PadMapPanel` (bringing in the official EP Sample Tool aesthetic)

Comparing against `.local/ko2-reference/ui-and-design/sample-tool-disconnected.png` ([sample-tool-interaction.md](../../../../.local/ko2-reference/ui-and-design/sample-tool-interaction.md)):

1. **Bookmark-style category index on the right**: add category quick-switch tabs to `SampleLibrary` that match the official Sample Tool (`ALL / KICK / SNARE / CYMB / PERC / BASS / MELOD / LOOP / USER / SFX`), wired to the current CC0 sample library and the device slots.
2. **Precise slot table and detail inspector (`SampleLibraryInspector`)**: clearly show slot number `001–999`, name, channels (`MONO`/`STEREO`), sample rate (`46.875 kHz`), size, duration, and one-click assignment to the currently selected `Group + Pad`.
3. **`PadMapPanel` consistent with the device mapping**: the 4×3 grid layout strictly matches the device's `7 8 9 / 4 5 6 / 1 2 3 / . 0 ENT`, highlights the currently selected Pad and slot number, and the write-to-device buttons uniformly use `@ep133/ui/button` + `AlertDialog` / confirmation feedback.
4. **Remove every native `<input type="file">`**: `SampleLibrary.tsx` and `SampleTab.tsx` switch to `@ep133/ui/file-input`.

---

## 4. Song and device settings refinement (Phase 4 · `song/` & `device/`)

### 4.1 Song workbench (`apps/studio/src/components/song/`)
Components involved: `SongArranger`, `SongExportPanel` (eliminating the 301 lines of `song.css`).

1. **Instrument-like Timeline refactor**:
   - Add a clear Bar Ruler at the top, the cumulative duration, and a vertical live playhead line (moving with `realtimeBus`).
   - Section color blocks use restrained Teenage Engineering signal colors (orange `#F05A24` / blue `#5394B5` / charcoal `#231F20` / sand gold `#DDA574` / magenta `#BC487D`), with a subtle top inner highlight and rounded corners.
   - The column-header repeat counts (`×1`, `×2`…) use a compact stepper control (in the style of `@ep133/ui/number-input`); adding/removing/reordering sections gets subtle `motion` list transitions.
2. **Order in the bottom "Available sections" (“可用段落”) and the right-side "Export and archive" (“导出与存档”) areas**:
   - Use `@ep133/ui/scroll-area` to hold the available sections and the saved Song list, and use `@ep133/ui/input` for the search box; align with the EP-133 device's `COMMIT` / `Scene` / `Song List` terminology explanations.

### 4.2 Device and system workbench (`apps/studio/src/components/device/`)
Components involved: `DeviceIdentityPanel`, `MidiMonitorPanel`, `PadBankSnapshotPanel`, `SamplesBackupAliasesPanel`, `OfficialArchiveReviewCard`.

1. **Hardware specs and memory visualization**: comparing against `.local/ko2-reference/manual-and-specs/midi-system-and-specs.md`, use `@ep133/ui/meter` to precisely show the **128 MB** device storage (with compatible detection of older 64 MB models), the number of samples used, and the connection method.
2. **`SYSTEM` and MIDI parameters as panels**: organize device configuration following the logic of the device's three-digit settings codes (such as MIDI channel, clock sync IN/OUT, metronome/level parameters), using `@ep133/ui/select` and `Switch` instead of scattered forms.
3. **Safe file import and protection for destructive actions**:
   - Replace the native `<input type="file">` in `OfficialArchiveReviewCard.tsx` with `@ep133/ui/file-input`.
   - Hardware-writing operations such as full-device/project restore and clearing slots all go through a second safety confirmation with `@ep133/ui/dialog` (`AlertDialog`) that clearly states the scope of impact.
4. **`MidiMonitorPanel`**: use `@ep133/ui/scroll-area` + a monospaced live byte stream with color-coded tags (SysEx / Note On / CC / Clock), supporting one-click pause/filter/clear.

---

## 5. Site-wide wrap-up and cross-surface consistency check (end of Phase 4)

1. **Synchronized upgrade of the website (`apps/site`)**: `LandingPage.tsx` replaces the old `HeroEp133Unit.tsx` with `@ep133/hardware` `<Ep133Unit />`, ensuring the website showcase and the Studio workbenches share 100% the same source for the hardware shape, segment display, and interaction experience.
2. **Accessibility and keyboard experience**: all interactive elements support keyboard navigation (arrow keys in `Toolbar`, left/right keys in `Tabs`, `Esc` to close overlays, `Shift` for fine parameter adjustment, `Space` for global transport), and respect `<MotionConfig reducedMotion="user">`.
3. **Mixed Chinese/English text walkthrough**: walk through all four views and the beginner guide drawer in both Chinese (`zh-CN`) and English (`en`), confirming zero text truncation and zero leftover English warning blocks.
