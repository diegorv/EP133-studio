# koko.133studio UI Full Assessment and Redesign Plan (STUDIO_UI_REDESIGN_PLAN)

> **Upstream document.** Translated from a document written for [EP-133 Studio](https://github.com/Loosand/EP133-studio) by Loosand, and kept here as a record of its design. It describes upstream's plans, not this fork's, and some paths and links it names (such as `apps/site` and the Vercel deploy workflow) no longer exist in this repository.

> [中文](../../architecture/STUDIO_UI_REDESIGN_PLAN.md) | **English** | [Português (Brasil)](../../pt-BR/architecture/STUDIO_UI_REDESIGN_PLAN.md)

> **Document scope**: This is an engineering-oriented **assessment of the current state and phased implementation plan**. The site-wide visual tone, color budget, spatial depth and design red lines all follow the root [DESIGN.md](../../../DESIGN.md); for the migration record of the foundation layer, see [DESIGN_POLISH_AND_UI_ARCHITECTURE.md](./DESIGN_POLISH_AND_UI_ARCHITECTURE.md).

---

## 1. Document Scope and Reference Asset Index

### 1.1 Division of Responsibilities
| Document | Scope of responsibility | Target readers |
| :--- | :--- | :--- |
| [DESIGN.md](../../../DESIGN.md) | Final-state design spec (tone, color, depth, typography, graphic language, per-module direction and red lines) | Designers, frontend developers and AI collaborators |
| **This document (STUDIO_UI_REDESIGN_PLAN.md)** | Diagnosis of measured current-state issues, M0–M7 code mapping and component redesign blueprint, Phase 0–4 implementation plan | Engineers / Agents carrying out the redesign and regression acceptance |
| [DESIGN_POLISH_AND_UI_ARCHITECTURE.md](./DESIGN_POLISH_AND_UI_ARCHITECTURE.md) | Low-level engineering migration checklist for `@ui-sdk/react`, Tailwind v4 and `motion` | Engineers responsible for consolidating the component library foundation |
| [OFFICIAL_TUTORIAL_MODULE_ARCHITECTURE.md](./OFFICIAL_TUTORIAL_MODULE_ARCHITECTURE.md) | 50/50 split-screen architecture of the standalone `learn` view, four-stage rule compilation pipeline, 5 page archetypes and the boundaries of real-device verification | Engineers implementing and maintaining the linked official tutorial |

### 1.2 Measured Reference Assets
- **High-resolution official product page assets**: `docs/.local/ep133-reference/assets/product-page/` (28 high-resolution WebP images + engineering vector drawings).
- **Complete OS 2.5 tutorial vector library**: `docs/.local/ep133-reference/assets/` (420 optimized SVGs, a guide of 17 chapters and 68 sections; stats: main ink line `#231f20` used as stroke 3,912 times, dominant stroke width `1.75`, small corner radii `rx=2/2.5/5`).
- **Super Segment LCD atlas**: `docs/.local/ep133-reference/assets/03-screen/652aefdb07d0cb5536e0edd2_opt.svg` & `68b18e6515c8d9516a4fa88e_opt.svg` (66-icon system).
- **Official operation legend primitives**: `docs/.local/ep133-reference/assets/05-guide-conventions/` (17 legends for single press / combo / sequence / long press / knob / fader).
- **`PROJECT.01` track arrangement overview**: `docs/.local/ep133-reference/assets/06-workflow/67ecee1d61aab54920723f42_opt.svg` & `shared/67f6576fa83b625d845c6643_opt.svg`.
- **EP Sample Tool**: the official web-based reference for sample management and binder-tab interaction.

---

## 2. Measured Current-State Assessment and Issue Diagnosis

Comparing the live rendering at `http://localhost:3000/studio` with an audit of the `apps/studio/src` source, the current workbench has **6 major interaction and visual issues** that give the product a heavy "demo / admin-form" feel:

### 2.1 Six Core Issues (with code locations)
1. **Nested containers and thick-framed shadows**: panels such as `apps/studio/src/components/ui/module-card.tsx` stack layer upon layer of boxes on the page, each with rounded corners, its own title bar and a shadow; old build caches even still carry a `5px 5px 0 #231f20` hard black drop shadow, losing the airy feel of a TE engineering drawing.
2. **Admin CRUD form feel**:
   - `apps/studio/src/components/sounds/DesignControls.tsx` (994 lines): piles 15+ continuous acoustic parameters into a column of full-width orange sliders, and the narrow first column hard-truncates mixed Chinese/English labels (e.g. `unison voic...`, `基准音高 Pit...` ("Base pitch Pit...")).
   - `apps/studio/src/components/beat/StepGrid.tsx` (779 lines): directly exposes a programmer's ASCII DSL (`↻ x X o – ·` brushes, whole rows of pitch strings at the bottom, a `[kick v] [+ 添加]` ("[+ Add]") form, and long English `see DEVICE.md` warnings).
   - `apps/studio/src/components/song/SongArranger.tsx` (595 lines): the timeline degrades into an empty 2D table + flat rainbow five-color blocks + a permanently visible raw `<textarea>` at the bottom (`intro x2, verse x4`); no beat dot grid or audio waveform is visible at all.
3. **Flat, unfocused shell and desktop clipping**:
   - `Topbar.tsx` + `TransportControls.tsx` + `Sidebar.tsx` lay out more than ten framed buttons side by side, and every page has a permanent orange `ViewGuideBanner.tsx` banner at the top.
   - **Measured at the common split-screen width of `1041px`, the right side of the `Beat` view is visibly clipped horizontally** (the `?` button on the right, `新建` ("New") and bars `1.3` / `1.4` overflow the viewport).
4. **Duplicated controls and empty dead zones on the Sounds page**:
   - The upper `SampleLibrary.tsx` + `SampleLibraryInspector.tsx` already contain a `真机 Pad (4×3)` ("Device Pad (4×3)"), while the lower `PadMapPanel.tsx` (`01 打击垫映射`, "01 Pad mapping") lays out a second, duplicate `4×3` grid.
   - With no physical device connected, large empty tables and pure-black empty waveform boxes show; the 10 category buttons are laid out as flat gray blocks, and the hint text "Click 'Read on-device sample library' on the left" (「点击左侧『读取机内采样库』」) does not match where the button actually is (on the Device page).
5. **Fragmented tutorials, icons and translations**: the repo already has 420 official SVGs, yet `GuideDrawer.tsx` and `TutorialWorkbench.tsx` remain text-heavy; dense clusters of `(?)` question-mark icons appear across the toolbars; the 2-column grid on the `Device` page leaves an unbalanced empty space at the bottom right; the Chinese UI in `apps/studio/src/stores/device-store.ts` still contains the leftover `"Choose a sample to inspect"`; many buttons have doubled labels such as `保存 Save`.
6. **AI Agent entry point is tool-like with no sense of collaboration**: the current `RemoteMcpDrawer.tsx` is just a developer configuration drawer (enter the Relay URL, copy the CLI command, list logs), completely cut off from the creative workbench, auditioning and real-device teaching.

### 2.2 Four-Dimension Root-Cause Comparison: "Studio screenshots look out of place on the official site"

| Visual dimension | `apps/site` official site gallery | Current state of `apps/studio` | Planned remediation target |
| :--- | :--- | :--- | :--- |
| **Color temperature and base paper** | Pure white `#ffffff` + cool neutral `#f5f5f4` display stand + `#111111` | Yellowish warm beige `#e6e3dc` with a large-dot grid background | Switch to a cool neutral `#eceeed` cutting mat + fine `24px` orthogonal engineering grid |
| **Signal orange density** | Restrained accents across the page, used on very little area | Banner, 15 sliders and secondary buttons all bright orange | Strictly capped at **≤ 8%**; 90%+ returns to neutral gray-white and `#231f20` ink lines |
| **Content richness** | Every frame focuses on real hardware and workflows | Large empty tables and dead black boxes when no hardware is connected | Offline preset Lo-Fi project + 222 built-in CC0 samples + real waveforms / dot grids |
| **Structural order** | Minimal gallery order, zero noise | Multi-row boxes in the top bar + duplicate Pads + `(?)` everywhere | Single-row 44px transport top bar + `flush` thin-line sections + a single Pad matrix |

---

## 3. Panoramic Architecture Diagram of the 7 Product Modules

```mermaid
flowchart TD
  Shell["M0 · Global instrument shell (minimal icon rail + 44px LCD transport top bar)"] --> M1["M1 · 1:1 hardware unit and tactile simulation (@ep133/hardware)"]
  Shell --> M2["M2 · Beats and step sequencing (Beat Workbench)"]
  Shell --> M3["M3 · Track arrangement and Song structure (PROJECT.01 Arranger)"]
  Shell --> M4["M4 · Sound synthesis and acoustic scope (Sound Synth Lab)"]
  Shell --> M5["M5 · Sound and sample library management (EP Sample Tool binder)"]
  Shell --> M6["M6 · Hardware connection, MIDI monitor and system settings (Device Telemetry)"]
  Shell --> M7A["M7A · AI Agent patch bay (MCP evolves independently)"]
  Shell --> M7B["M7B · Linked official tutorial (learn 50/50 split view, zero AI dependencies)"]

  M1 <-->|"Group / Pad / X·Y / playhead two-way sync"| M2
  M1 <-->|"hardware tap ↔ slot preview"| M5
  M1 <-->|"forward step highlight / reverse chapter lookup / LCD PREVIEW"| M7B
  M4 -->|"synth renders 46.875 kHz WAV into the library"| M5
  M2 -->|"Pattern dot grid embedded in Scene"| M3
  M7A -->|"MCP tool calls drive it directly"| M2
  M7A -->|"MCP sound/sample writes"| M4
  M7A -.->|"lesson cards can be bridged later as needed"| M7B
```

---

## 4. Module × Fine-Grained Component Redesign Blueprint (M0–M7)

### M0 · Global Shell and Transport (`apps/studio/src/components/shell/`, `ViewLayout.tsx`)
- **Existing files involved**: `Sidebar.tsx`, `Topbar.tsx`, `TransportControls.tsx`, `NowPlayingBar.tsx`, `LiveStripBar.tsx`, `ViewLayout.tsx`, `view-guide-banner.tsx`.
- **Target spatial wireframe**:
```text
+----+-------------------------------------------------------------------------------+
|133 | [BEAT]        [ ▶ PAT  ▶ SONG  ■  ↻ 120.0 BPM | 1.2.4 | ▇▇ ]   [● USB] [🤖 MCP] |
+----+-------------------------------------------------------------------------------+
| ▤  |                 Main workbench desktop (Level 0 cutting mat)                  |
```

| Target component | Visual and construction spec | Interaction and redesign notes |
| :--- | :--- | :--- |
| **`MinimalIconRail`** | Narrow left rail (collapsed `52px` / expanded `184px`), `#f1f2f2` background + `1px` right border; a `2px` orange marker line highlights the current view | Language, layout lock, logs and settings menus are consolidated at the bottom; supports `1–5` to switch screens |
| **`SingleRowTopbar`** | Strictly a single row, `44px` tall: left (view name + project name), center (all-in-one transport pill), right (connection and Agent pills) | **Remove the permanent `ViewGuideBanner`**; zero wrapping and zero clipping at full width across `1024px–1440px` |
| **`LcdTransportCluster`** | A `#050506` black pill embedded in the center of the top bar, merging `TransportControls` + `NowPlayingBar` + a mini `LiveStrip` level meter | **Drag up/down on the BPM readout to change tempo directly**; the USB monitoring level is embedded directly on the right, no longer forcing a second row |
| **`GlobalUtilityCluster`** | Reduced to two compact pills, `DeviceLinkPill` and `AgentLinkPill` | Hover shows port / sample rate / current MCP tool; clicking opens the corresponding popover or drawer |

---

### M1 · 1:1 Hardware Device Simulation (`packages/hardware/src/`)
- **Existing files involved**: `ep133-unit.tsx`, `ep133-screen.tsx`, `ep133-screen-data.ts`, `PianoStrip.tsx`.

| Target component | Visual and construction spec | Interaction and redesign notes |
| :--- | :--- | :--- |
| **`ChassisShell`** | Keep `176×240mm` (`1:1.3636`) and the `cqw` fluid proportions; anodized `#e4e3df` nameplate + 14×12 speaker grille on top, `#a8aaa9` sandblasted chassis below | At split-screen widths `< 1200px` (e.g. the `1041px` Beat view), scale down proportionally to `300–320px` so it does not crowd the sequencer on the right |
| **`TopIoJackStrip`** | 6 I/O port blocks on top (`OUTPUT` / `INPUT` / `SYNC` / `MIDI` / `USB` / `POWER`) | Port lights and Tooltips light up in real time when external audio / clock / MIDI is active |
| **`SuperSegmentLcd`** | `#050506` polarized black background, 66 official icons, Group level bars and 7-segment main digits (unlit segments as a `9%` ghost) | Writes playback progress and levels directly at 60fps; stays in sync with OS 2.5 key-combo state |
| **`SplitModeKeycap`** | Two-color split keycaps such as `SOUND/EDIT`, `MAIN/COMMIT`, `TEMPO/LOOP` + a 2.5D bottom edge | Switch with a short press / combined with `SHIFT`; shows a `1.5px` sink when pressed |
| **`RotaryEncoder`** | 3D flanged knobs `VOLUME` (white), `KNOB X` (orange), `KNOB Y` (black) | Vertical drag + scroll wheel + `Shift` 0.1x fine adjustment + double-click to reset; under `TEMPO`, linked to `BPM/Swing` on the right |
| **`HardwareFader`** | Vertical recessed fader on the left + 12-way assignment silkscreen (`LEVEL`/`PITCH`/`LPF`, etc.) | `FADER` + Pad binds a target and supports real-time fader recording |
| **`VelocityPadMatrix`** | Group `A/B/C/D` + 4×3 `#221f1f` pressure-sensitive pads + parameter silkscreen between rows | Software triggers light up signal orange `#f15a22`; physical presses light up engineering cyan-blue `#5394b5` |
| **`QwertyLegendToggle` & `CollapsiblePianoStrip`** | Bottom keyboard silkscreen toggle (overlays `123/QWE/ASD/ZXC`) + collapsible `C0–C4` piano strip | In `KEYS` mode the piano strip expands automatically and highlights the linked octave |

---

### M2 · Beats and Step Sequencing (`apps/studio/src/components/beat/`)
- **Existing files involved**: `PatternEditor.tsx`, `StepGrid.tsx`, `PatternList.tsx`, `ScoreView.tsx`, `PatternText.tsx`.
- **Target spatial wireframe**:
```text
+------------------------------------------------------------------------------+
| [ luvsic_pt1 ] [● Save] [New] [↶][↷]  1/16 4 Bars [Grid|Score|Code] [Export▾]|
+------------------------------------------------------------------------------+
| Trk \ Step |1 . . . 2 . . . 3 . . . 4 . . .| (1.5px orange 60fps playhead)   |
| [A] kick   | ▉ · · · ▉ · ░ · · · ▉ · · · ▓ · | (drag=velocity, edge=tie)     |
| [B] jbass  | [F#1]── · [A1] · [C#2] [B1] · · | (pitch pills, click=keys)     |
+------------------------------------------------------------------------------+
|  + Add track / MIDI alias  [ ⚠ 3 melodic tracks overlap pads · Set Ch 1 ]    |
+------------------------------------------------------------------------------+
```

| Target component | Visual and construction spec | Interaction and redesign notes |
| :--- | :--- | :--- |
| **`PatternToolbar`** | Single row: project name + the only orange `保存` ("Save") + `新建` ("New") / undo-redo + a `格子/乐谱/代码` ("Grid/Score/Code") SegmentedControl + an `导出` ("Export") menu | Drop the superfluous `(?)`; lay out compactly at `1041px` automatically, fully fixing button truncation |
| **`GrooveRulerHeader`** | `Grid`, `Bars` (`NumberInput`), synced `BPM/Swing`, and a two-layer bar/beat ruler flush against the top of the grid | Each bar start on the ruler carries an orange tick mark, with the `60fps` playhead running through below |
| **`TrackControlRail`** | Sticky track header on the left (`168px`): Group color tag + monospaced name + slot number + `M`/`S`/audition on hover | Click to audition and select the linked device Pad; double-click the track name to rename it inline (retiring `window.prompt`) |
| **`DirectStepCell`** | A `30px` square cell with a **velocity bar** growing from the bottom (Ghost 35% gray / Hit 75% charcoal / Accent 100% orange); Hold opens through the right border | **Direct manipulation replaces the forced ASCII brushes**: click to toggle, **hold and drag up/down to set velocity `1–127`**, **hold the right edge and drag to tie notes**, right-click to erase |
| **`PitchNoteCapsule` & `ChordPopover`** | Melody/bass track cells render compact pitch badges directly (e.g. `F#3` / `Am9`), retiring the long full-row strings at the bottom | Click to open a mini `PianoStrip` keyboard and a chord/octave picker |
| **`MidiConflictStatusPill`** | Merges the multiple English `see DEVICE.md` conflict warnings into **1 Chinese `StatusPill`** at the bottom right | Click to expand a Chinese diagnostic Popover offering a **one-click switch of everything to MIDI Ch 1** button |
| **`PatternShelfStrip`** | List of saved rhythms, each with a `MiniStepMatrix` 4-row rhythm thumbnail dot grid and bar/BPM badges | Load into the editor with one click, or drag straight into the `M3` arrangement workbench |

---

### M3 · Track Arrangement and Song Structure (`apps/studio/src/components/song/`)
- **Existing files involved**: `SongArranger.tsx`, `SongExportPanel.tsx`.
- **Target spatial wireframe (closely modeled on `PROJECT.01`)**:
```text
+---------------------------------------------------------------------------------+
| [ ▓▓▓ PROJECT.01 ▓▓▓ ] [ Saved Song ▾ ] [ Save ] [ Export MIDI ] [Time|Text]    |
+---------------------------------------------------------------------------------+
| ⏱ 120 BPM  | INTRO (S.01) ×1 |     VERSE (S.02) ×2      | BREAK (S.03) ×1 | (+) |
| Total 01:32|1   2   3   4   |1   2   3   4   5   6  7  8|1   2   3   4   |     |
+------------+-----------------+--------------------------+-----------------+-----+
| [A] Drums  | [MIDI Clip]     | [MIDI Clip] [ink wave]   | [MIDI Clip]     |     |
| [B] Bass   |                 | [━━●━━●━━○━ FADER curve] | [ink wave Bass] |     |
| [C] Melody | [===== symmetric ink wave SAMPLE 1 =====]  | [ink wave S2]   |     |
+---------------------------------------------------------------------------------+
|  ▾ Sections: [ 🔍 Search ] [boombap_v1 ⠿] [luvsic_full ⠿] [reflection_piano ⠿]  |
+---------------------------------------------------------------------------------+
```

| Target component | Visual and construction spec | Interaction and redesign notes |
| :--- | :--- | :--- |
| **`ProjectStackHeader`** | A signal orange `#f15a22` stacked project banner (with a 2-layer paper-sheet outline); project picker / save / export and a `时间轴 / 文本` ("Timeline / Text") toggle on the right | **Remove the permanently exposed raw `<textarea>` at the bottom**; text arrangement is folded into a secondary toggle view |
| **`TimelineCornerLcd`** | The corner cell at the top left of the timeline: black-background, red-digit mini metronome + BPM + total length `01:32` | Modeled on the `PROJECT.01` corner badge; clicking links to the transport |
| **`SceneRulerBar`** | Upper Scene header (`INTRO (S.01)` etc. + `− ×2 +` loop stepper + micro-actions); lower high-precision bar/beat ruler | Column widths scale proportionally to physical duration; Scenes can be reordered by dragging |
| **`GroupKeycapRail`** | Left track header rail of 2.5D extruded square keycaps (`A`/`B`/`C`/`D` or the track name) + LED activity lights | Drag to reorder, tap to audition, Mute/Solo |
| **`ClipCapsule`** | `#e5e5e5` rounded pill + `1px #231f20` frame, with three content states: **`midi-grid` micro dot grid / `ink-wave` ink-line center-axis wave / `automation-curve` hollow-dot curve** | Retires the flat rainbow blocks; single-click to layer, **double-click to jump straight into M2 Beat editing**; during playback a signal orange vertical line sweeps across the whole column |
| **`PatternDockDrawer`** | Collapsible drawer of available sections, showing mini dot-grid thumbnails of every Pattern | Drag directly into any Scene column, or onto the `[+]` on the right to create a new Scene |

---

### M4 · Sound Synthesis and Acoustic Scope (`apps/studio/src/components/sounds/`)
- **Existing files involved**: `SoundDesigner.tsx`, `DesignControls.tsx`, `SampleTab.tsx`, `design-draw.ts`.

| Target component | Visual and construction spec | Interaction and redesign notes |
| :--- | :--- | :--- |
| **`DarkLcdScopeDeck`** | `#050506` black scope area + a single-row ruler on top, switching between **waveform / 72dB spectrum / spectrogram**; supports Trim / Loop / Chop markers | When nothing is loaded, shows a clear engineering crosshair reference grid instead of a dead black empty box |
| **`AcousticMetricsStrip`** | Compact monospaced readout strip: duration, pitch in cents, LUFS, peak, `46.875 kHz` size and estimated USB transfer time | Supports automatic A/B auditioning against the closest on-device sound |
| **`LayerRackStrip`** | Horizontal multi-layer tab slots (1–6 layers) + `Solo` / duplicate / engine switch (`analog` / `fm` / `wavetable`, etc.) | `+ 添加层` ("+ Add layer") is consolidated into a clear popup menu |
| **`OscKnobBank`** | **Fully retire the 15 full-width sliders**: use 3–4 columns of three-color flanged knobs (white/orange/black) instead, **full label on top + knob in the middle + `--font-num` value below** | Completely eliminates Chinese truncation; supports vertical drag, `Shift` 0.1x and double-click reset |
| **`AdsrFaderBank`** | `A / H / D / S / R` become **5 vertical physical recessed faders**, linked in real time to an envelope curve with white-centered control points on the right | Faders and curve drag bidirectionally in sync |
| **`VaryMorphConsole`** | `Vary ×6` six-cell grid of square audition pads + module lock switches + a `Morph` dual-source blend fader | Number keys `1–6` quickly audition variants; adopt one and write it to the slot with a single click |
| **`SamplerCaptureDeck`** | Capture switch group (`● 录制 EP-133` ("● Record EP-133") in warning red, `麦克风` ("Microphone"), `标签页音频` ("Tab audio"), `内录 Bounce` ("Internal Bounce")) + transient `Chop` slicing knob | After recording, trim / normalize / auto-slice directly in the scope and send to M5 |

---

### M5 · Sound and Sample Management (`apps/studio/src/components/sounds/`)
- **Existing files involved**: `SampleLibrary.tsx`, `SampleLibraryInspector.tsx`, `PadMapPanel.tsx`, `KitTab.tsx`, `PackListPanel.tsx`.
- **Target spatial wireframe (closely modeled on EP Sample Tool)**:
```text
+------------------------------+-----------------------------------------------+--+
| [ P1 2 3 4 5 6 7 8 9 ] [Load]| SAMPLE LIBRARY ◐ 42.1/128MB [Upload][Refresh] |K |
| [A]  [B]  [C]  [D]           +-----------------------------------------------+I |
| +-------+ +-------+ +-------+| 🔍 Search name or 001–999  [○ Used slots only]|C |
| | 7 perc| | 8 ride| | 9 rid2||-----------------------------------------------+K |
| +-------+ +-------+ +-------+| ● 001  MICRO KICK             0.21s  19KB [▶]  |S |
| ...                          | ● 014  KICK 9X9 DIRT D [▶]   0.32s  35KB [×][↓]|N | ←(orange frame)
| | . kick| | 0 kic2| | E clap|+-----------------------------------------------+A |
| +-------+ +-------+ +-------+| Wave: ──◆──◆─── (ink) [Assign to A.] [Write]  |R |
| [A. kick thud #018] Vol/Pan  |===============================================|E |
|   [Undo]     [Write to unit] |  [ HELP ]       [ PACKS install ]  [ BACKUP ] |  |
+------------------------------+-----------------------------------------------+--+
```

| Target component | Visual and construction spec | Interaction and redesign notes |
| :--- | :--- | :--- |
| **`UnifiedPadMatrix`** | **Merges the two duplicate Pad sets into a single authoritative `4×3` pad matrix on the left, the only one on the page** (including `P1–P9` and the `A/B/C/D` keys) | Drag and drop samples from the list on the right or from the desktop straight onto a Pad to assign them instantly; linked device highlighting with a blue frame |
| **`PadInspectorStrip`** | Compact per-pad tuning area below the matrix: `PLAY MODE`, `LEVEL`, `PAN`, `ATK`, `REL`, `MIDI CH` + `撤销 / 写入设备` ("Undo / Write to device") | Replaces scattered input boxes with `NumberInput` and mini faders |
| **`SampleBinder`** | 2.5D binder container: `#f15a22` orange spine on top (`SAMPLE LIBRARY` + a circular `MemoryDial` capacity gauge) + stacked-paper lines along the bottom edge | **With no device connected, seamlessly shows the 222 built-in CC0 samples and Kits by default**, fully eliminating empty dead tables and misplaced hints |
| **`SampleBinderRow`** | Compact `28px` single row: status dot + `001–999` + uppercase monospaced name + Pad badge + duration/size + action keys; the selected row gets a `1.5px` orange frame | Click to audition, multi-select for batch actions, expand to show the `InkWave` center-axis waveform |
| **`BinderIndexTabs`** | Physical protruding index tabs attached to the binder's right outer edge: `ALL`, `KICK 1–99` … `SFX 900–999` | The selected tab lights up white + a signal orange dot; drag a sample straight onto a category tab to find an empty slot automatically and upload |
| **`PackInstallerBar`** | Group of physical beveled keys at the bottom: `PACKS 一键装机` ("PACKS one-click install") / `BACKUP & RESTORE` | Uses an `AlertDialog` to state clearly which slots will be overwritten before writing |

---

### M6 · Device Telemetry, MIDI and System Backup (`apps/studio/src/components/device/`)
- **Existing files involved**: `DeviceIdentityPanel.tsx`, `PadBankSnapshotPanel.tsx`, `MidiMonitorPanel.tsx`, `SamplesBackupAliasesPanel.tsx`, `OfficialArchiveReviewCard.tsx`, `device-store.ts`.

| Target component | Visual and construction spec | Interaction and redesign notes |
| :--- | :--- | :--- |
| **`DeviceTelemetryCard`** | Top-left card in a balanced 2-column layout: 3-state connection pill + port dropdown + external clock `CLK` badge + **128/64 MB `MemoryDial`** + four resource counters | Eliminates the large empty area in the right column and clearly shows the real hardware capacity and state |
| **`SystemCodePanel`** | System settings switch group organized by the official `14-system` three-digit codes (`100–511`) (MIDI channel, Clock, Sync PPQN) | Presented with `Switch` and `SelectField`, zero learning cost for players |
| **`MidiProtocolConsole`** | `#050506` black monospaced monitor: filter chips (Note/CC/Clock/SysEx), `OUT` orange / `IN` blue labels, millisecond timecode | Fill in all Chinese and English labels (fixing omissions such as `"Choose a sample to inspect"`) |
| **`BackupArchiveVerifier`** | Full-device cold backup button + a `FileInput` drag-and-drop official backup verification card + an `AlertDialog` pre-write protection lock | Verifies the archive contents offline before running a restore |

---

### M7 · AI Agent × Linked Official Tutorial (`RemoteMcpDrawer.tsx`, `GuideDrawer.tsx`, `components/learn/`)
- **Positioning and decoupling strategy**: split remote MCP control (`7A · Agent Patch Bay`) and the official tutorial system (`7B · Linked official tutorial and visual coach`) into two tracks that can evolve independently. **`7B` can first be delivered in full as a standalone `learn` view in the left sidebar, purely local and with zero AI/LLM/MCP dependencies**, and later connected to `7A` through `AgentToCoachBridge`; for the full spec see [OFFICIAL_TUTORIAL_MODULE_ARCHITECTURE.md](./OFFICIAL_TUTORIAL_MODULE_ARCHITECTURE.md).
- **`learn` view spatial wireframe (50/50 two columns, no redundant banner in the top bar)**:
```text
+--------------------------------------+-----------------------------------------------+
|  [◀ TOC] 7.2 Step-seq beats [中|EN]  |  USB on P.06 · Group A · Step 3/19 [Step|Full]|
+--------------------------------------+-----------------------------------------------+
|  [ Inspect Key → Chapter ]           |  (1) (2) [3] (4) ... (19)                     |
|  +--------------------------------+  |  ## 3. Select Group A, press Pad 6            |
|  |  EP-133 1:1 hardware unit      |  |  [Hold MAIN] + [Tap PAD 6]                    |
|  |  [LCD: PREVIEW P.06 / 1.1.1]   |  |  -------------------------------------------  |
|  |  Super Segment + dim CoachRing |  |  ▸ Beginner arranging primer (Collapsible)    |
|  +--------------------------------+  |  ▸ Audio A/B (BrowserSynth 4-on-floor / Swing)|
|  Guide pill: Hold MAIN + tap PAD 6   |  [ ○ HW/Drill/Manual pass ]   [ Prev | Next ] |
+--------------------------------------+-----------------------------------------------+
```

| Subsystem | Target component | Visual and interaction rules |
| :--- | :--- | :--- |
| **7A · Agent Patch Bay** | **`AgentLinkPill`** | Top-bar status light: while the AI calls an MCP tool it pulses with a signal orange breathing glow and scrolls the current tool name |
| | **`PatchCordSetupCard`** | Minimal three-client onboarding cards for `Codex` / `Claude` / `MCP JSON` + endpoint copy + Token rotation |
| | **`HardwareWriteProtectSwitch`** | Write-protect lock styled as a physical toggle switch: `PROTECTED` by default; the lever lights up warning red when hardware writes are allowed |
| | **`AgentCommandTape`** | `#050506` black command tape: every AI action carries `[试听]` ("[Audition]"), `[跳转视图]` ("[Go to view]") and `[撤销此步]` ("[Undo this step]") micro-actions |
| | **`GeekPromptRecipes`** | Pills with players' real-world prompt recipes (e.g. "Write a 96 BPM Bossa Lo-Fi", "Synthesize an 808 kick"), copied together with context in one click |
| **7B · Linked official tutorial and visual coach** | **`LearnSplitStage`** | On desktop, `Ep133Unit` is pinned to the left half of the screen (linked only through the `useLearnStore` contract) + `TutorialWorkbench` on the right half; when the local mirror is missing it degrades automatically to `GuideDrawer` or the original foundation course |
| | **`RuleCompiledTutorialView`** | The four-stage rule compiler automatically sorts the 89 official OS 2.5 Markdown pages into 5 page archetypes (`hub` / `step-flow` / `table-ref` / `topic-cards` / `simple-note`), all using `flush` thin-line sections and `@ep133/ui` primitives (`SegmentedControl`, `Collapsible`, `StatusPill`, `Input`), with zero nested shadow cards |
| | **`CoachRing` & `ScreenPreviewOverlay`** | Device highlighting on the left switches to `@ep133/ui/motion` and a zero-glow `1.5px` engineering frame (using the `tokens.css` semantic colors to distinguish `press`/`hold`/`turn`/`slide`/`verified`); once "Tap a key on the left to look up its chapter" (「点左侧按键查章节」) is enabled, it can jump to chapters in reverse; `Ep133Screen` supports overlaying the expected readout and a `PREVIEW` corner badge in the licensed segment warm-sand color `--color-te-screen-sand` |
| | **`SparseOverlayDeck` & `VerifyEngine`** | Mounts a `ChapterOverlay` on demand only for high-frequency chapters (`BrowserSynth` rhythm/Swing comparison demos that light up the pads in sync, collapsible music-theory refreshers, a USB status bar and indirect verification of the result state), while keeping virtual-panel practice and manual confirmation as fallbacks |
| | **`ComboDiagramCard` & `InteractiveLcdAtlas`** | Reuses the `05-guide-conventions/` 2.5D keycap legend primitives and the 66-icon LCD atlas; every component and overlay in the tutorial strictly follows the §5.2 styling discipline and §5.3 motion constraints, with no custom `.css`, arbitrary values or glow shadows |
| | **`AgentToCoachBridge`** | Later connection to `7A`: when the Agent generates a piece or answers a question about device technique, it can pop up a teaching card through the same `ControlHighlight` contract and light up the `CoachRing` on the left |

---

## 5. `@ep133/ui` Primitive Evolution and Performance Engineering Constraints

### 5.1 Component Evolution and Module Mapping
| Category | Component | Modules served | Key spec |
| :--- | :--- | :--- | :--- |
| **Existing, upgraded** | `Button` / `Toggle` | M0–M7 | Tighten corner radius to `3–4px`; tiers `ghost` / `default` / `tactile` / `primary` (limited use) |
| **Existing, upgraded** | `InstrumentSection` | M0–M7 | New `variant="flush"`, sectioned only by a thin engineering line on top, eliminating nested rounded shadow cards |
| **Existing, upgraded** | `Knob` / `Fader` | M1, M4, M5 | `Knob` supports white/orange/black hardware caps with a label on top + readout below; `Fader` supports vertical ADSR arrays |
| **New primitive** | `LcdReadout` | M0, M2, M3 | `#050506` black digit window, supports changing values by dragging the pointer up/down |
| **New primitive** | `RulerBar` & `ClipCapsule` | M2, M3 | Two-layer Scene/bar ruler + 3-state content pill (`MiniStepMatrix` / `InkWave` / `CurveCanvas`) |
| **New primitive** | `InkWave` | M3, M4, M5 | Horizontal `1px` center axis + vertically symmetric charcoal `#231f20` sharp diamond envelope wave |
| **New primitive** | `BinderTabs` & `MemoryDial` | M5, M6 | Physical index tabs on the binder's right outer edge (with slot ranges) + circular sector capacity gauge |
| **New primitive** | `KeycapBadge` / `ComboDiagram` | M1, M7 | 2.5D key-combo legends from the same source as the official `05-guide-conventions` |
| **New primitive** | `CommandTape` & `CoachRing` | M7 | Agent command tape with audition and rollback + interactive numbered guide rings on the device |

### 5.2 Tailwind v4 Styling Discipline, Theme Lock and Anti-Drift Engineering Constraints
To drive visual drift and hallucinations during later iterations and AI collaboration down at the code level, the following hard constraints apply throughout Phase 0–4:

- **Tailwind v4 `@theme` single-source semantic classes first**: all palettes, fonts, radii, borders and shadows are declared in one place, in the `@theme` block of `packages/ui/src/tokens.css`, and business components use the generated Tailwind semantic classes (`bg-ground`, `bg-te-plate`, `text-te-ink`, `border-line`, `rounded-sm`, `shadow-te-key`, `font-num`, `font-mono`). Creating component-level native `.css` / `.module.css` files inside `apps/studio/src/` is forbidden (only the global entry `apps/studio/src/styles/index.css` is kept, responsible for `@import`, the cutting-mat background texture and the shell's viewport height lock).
- **Ban arbitrary-value escape hatches and static inline styles**:
  - Do not use Tailwind arbitrary values to bypass the theme system (e.g. `bg-[#...]`, `text-[#...]`, `border-[#...]`, `text-[11.5px]`, `rounded-[5px]`, `shadow-[...]`). If a new frequently used visual step is genuinely needed, it must first be captured in `packages/ui/src/tokens.css` and then consumed through a semantic class.
  - Do not use `style={{ ... }}` for static colors, spacing, radii or font sizes; `style` is **only allowed** for dynamic geometry and 60fps runtime bindings (playhead `transform`, knob rotation angle, step velocity bar height, proportional timeline width, passing CSS variables through).
- **Single-theme lock (no `dark:` branch drift)**: Studio is locked to a single cool neutral `light` cutting-mat theme, with no `dark:` class names, theme Context or theme switcher; every `#050506` black instrument window (`LcdReadout`, `DarkLcdScopeDeck`, `MidiProtocolConsole`, `AgentCommandTape`) is a self-contained primitive that encapsulates its own internal segment colors and contrast, and hand-assembling dark blocks in business pages is forbidden.
- **Standard `@ui-sdk/react` wrapping contract**:
  - All interactive base components and new instrument primitives are wrapped in a standard way inside `packages/ui/src/` on top of the `@ui-sdk/react/*` headless primitives, following a uniform skeleton: `"use client"` + `data-slot` + `data-[selected]`/`data-[pressed]`/`data-[disabled]` state classes + `cva` variants + `cn()`, and are registered in both `packages/ui/src/index.ts` and `packages/ui/package.json#exports`.
  - New instrument primitives are preferably built on the corresponding `@ui-sdk/react` behavior (e.g. `BinderTabs` → `@ui-sdk/react/tabs`, `LcdReadout` drag-to-adjust → `@ui-sdk/react/number-input`, `Fader` → `@ui-sdk/react/slider`, `MemoryDial` → `@ui-sdk/react/meter`, `HardwareWriteProtectSwitch` → `@ui-sdk/react/switch`, the `AlertDialog` pre-write protection lock → `@ui-sdk/react/dialog`); reinventing focus management, keyboard navigation or popover state machines is forbidden.
  - Business apps (`apps/studio`, `apps/site`) **must never import `@ui-sdk/react` / `@ui-sdk/core` directly**, and must never hand-write bare `<select>` / `<dialog>` elements, homemade popovers or Tab state; when a generic interaction gap comes up, first capture it as a standard `@ep133/ui` wrapper with Storybook cases, then call it from the business layer.
- **Closed `cva` variant matrix and `className` boundary**:
  - The `variant` / `size` enums of `@ep133/ui` base primitives stay small closed sets; do not casually expand variants for the needs of a single page:
    - `Button`: `variant` limited to `ghost | default | tactile | primary | danger`, `size` limited to `sm | md`;
    - `InstrumentSection`: `variant` limited to `plate | flush`;
    - `Knob`: `cap` limited to `white | orange | ink`;
    - `StatusPill`: `tone` limited to `neutral | active | hardware | warn | danger`.
  - When a page passes `className` to `@ep133/ui`, **only external layout and positioning classes are allowed** (`w-full`, `flex-1`, `min-w-0`, `shrink-0`, `col-span-*`); overriding a primitive's own background, border, radius, font size or shadow is not allowed.
- **PR-level automated anti-drift scan**: before each phase is merged, run a static check on `apps/studio/src` to confirm there are no new component `.css` files, no hardcoded `bg-[#`/`text-[#`/`border-[#`/`shadow-[`, and no `dark:` drift, using code constraints so that later AI changes naturally stay on track.

### 5.3 Motion and 60fps Performance Hard Constraints
- All interaction animations go through `@ep133/ui/motion` using the preset curves (`TACTILE_PRESS`, `SPRING_KEYCAP`, `SPRING_INDICATOR`, `SPRING_OVERLAY`); hand-written CSS `@keyframes` are removed, and the root is wrapped in `<MotionConfig reducedMotion="user">`.
- The step playhead, the Song sweep line, USB real-time spectrum/VU meters, the scope sweep head and segment digit updates **must not trigger component tree re-renders through React/Zustand**; they all use `requestAnimationFrame` to manipulate DOM `transform` / `classList` or `Canvas 2D` directly.

---

## 6. Acceptance Criteria for the 4 Showcase Screenshots in the Official Site Gallery

Once the redesign is complete, reshoot the 4 showcase images under `apps/site/public/screenshots/{zh-CN,en}/`, making sure they sit naturally on the pure-white official site:
1. **`overview.png` (Beat)**: `1440×900` on a cool neutral cutting-mat background; on the left, the device lights up a `96 BPM` LCD and orange/cyan-blue keycaps; on the right, the velocity bars and pitch pills of a full 4-bar Lo-Fi project, with zero English warnings.
2. **`song.png` (Song)**: a prominent `#f15a22` stacked `PROJECT.01` banner at the top, below it a proportional ruler, `A/B/C/D` 2.5D track headers and `ClipCapsule`s filled with micro dot grids, ink-line waveforms and hollow-dot curves.
3. **`sounds.png` (Sounds)**: the single `4×3` pad matrix on the left + on the right an EP Sample Tool-style `SAMPLE LIBRARY` binder (with `MemoryDial`, `KICK..SFX` tabs on the right and an ink-line waveform on the selected row) or the `Sound Designer` knob/fader instrument deck.
4. **`guide-atlas.png` (Agent & Guide)**: on the left, the device lights up `① → ②` guide rings; on the right, the official 2.5D `ComboDiagram` / 66-icon atlas or the `AgentCommandTape` command stream.

---

## 7. PR Review Checklist and Phased Construction Roadmap

### 7.1 PR Review Checklist (14 red lines)
- [ ] **01 Surface**: cool neutral `#eceeed` + `24px` orthogonal grid, same color temperature as the official site.
- [ ] **02 Hierarchy**: uses `flush` thin-line sections, no rounded shadow second-level cards nested inside cards.
- [ ] **03 Shadows**: only 2.5D physical objects use restrained side walls; regular containers have no `5px 5px 0` hard shadow.
- [ ] **04 Color**: TE signal orange ≤ 8%, no rainbow five-color blocks or 15 fully orange sliders.
- [ ] **05 Forms**: continuous synthesis parameters are handled by a `Knob` grid + vertical `Fader` groups.
- [ ] **06 Typography**: label-on-top + readout-below structure, **zero `...` truncation** in Chinese and English.
- [ ] **07 Copy**: clean single-language text, no doubled labels like `保存 Save`, no `"Choose a sample..."` or `see DEVICE.md`.
- [ ] **08 Graphics**: `ClipCapsule` and step cells present musical graphics and velocity directly; the permanent `<textarea>` is tucked away.
- [ ] **09 Deduplication**: the `Sounds` page keeps only one authoritative `4×3` Pad matrix across the whole page.
- [ ] **10 Offline**: with no device connected, the built-in Lo-Fi project and 222 CC0 samples show by default, with no large dead black voids.
- [ ] **11 Collaboration**: the row of `(?)` is gone; `ComboDiagram` + `CoachRing` + a rollback-capable `AgentCommandTape` are live.
- [ ] **12 Responsiveness**: zero horizontal overflow in every view across `1024–1440px`; the 4 official site screenshots reach magazine quality.
- [ ] **13 Styling discipline**: the whole site uses Tailwind v4 `@theme` semantic classes, with no new component `.css`, no `[#hex]`/`shadow-[...]` arbitrary values, no `dark:` drift and no proliferation of `@ep133/ui` variants.
- [ ] **14 SDK wrapping**: all interactive controls and new primitives are wrapped in `@ep133/ui` following the `@ui-sdk/react` standard; `apps/studio` has zero direct imports of `@ui-sdk/*` and zero hand-written bare forms / homemade popover state machines.

### 7.2 Phased Construction Roadmap (Phase 0–4)

1. **Phase 0 · `@ep133/ui` token and instrument primitive upgrade**
   - Update `packages/ui/src/tokens.css` and `apps/studio/src/styles/index.css` (cool neutral cutting mat + orthogonal grid), tighten the closed `cva` variant enums and establish the Tailwind v4 `@theme` semantic-class anti-drift baseline.
   - Upgrade `Button` / `InstrumentSection` / `Knob` / `Fader`, build `LcdReadout`, `RulerBar`, `ClipCapsule`, `InkWave`, `BinderTabs`, `MemoryDial`, `KeycapBadge`, `ComboDiagram`, `CoachRing`, `CommandTape` and set them up for validation in `@ep133/storybook`, providing the single shared foundation for the M0–M6 redesign and the later linked `learn` tutorial.
2. **Phase 1 · M0 shell slimming and M1/M2 Beat workbench rework**
   - Implement `MinimalIconRail` + `SingleRowTopbar` (44px transport pill) and remove `ViewGuideBanner`.
   - Fix the `1041px` Beat horizontal clipping; upgrade `StepGrid` with drag up/down for velocity, right-edge drag for ties, pitch pills and a single Chinese `MidiConflictStatusPill`.
3. **Phase 2 · M5 Sounds binder and M4 Sound Designer as an instrument**
   - Merge the two duplicate Pad sets into a single `UnifiedPadMatrix`; recreate EP Sample Tool with `SampleBinder` + `BinderIndexTabs` + `MemoryDial`, providing the 222 offline CC0 samples and preset kits.
   - Refactor `DesignControls.tsx` into `DarkLcdScopeDeck` + `OscKnobBank` + `AdsrFaderBank` + `VaryMorphConsole`.
4. **Phase 3 · M3 Song `PROJECT.01` arrangement and M6 Device balancing wrap-up**
   - Rework `SongArranger` (`ProjectStackHeader` + `SceneRulerBar` + `GroupKeycapRail` + multi-state `ClipCapsule`) and tuck away the `<textarea>`.
   - Balance the `Device` two-column layout, and complete `SystemCodePanel`, the color-coded `MidiProtocolConsole`, the `AlertDialog` safety lock and the site-wide cleanup of missed translations.
5. **Phase 4 · M7 linked official tutorial (`learn` P0–P4), Agent collaboration and official site showcase regression**
   - On top of the new shell, the cool neutral cutting mat and the `@ep133/ui` primitives from Phase 0–3, advance the `learn` view P0–P4 following [OFFICIAL_TUTORIAL_MODULE_ARCHITECTURE.md](./OFFICIAL_TUTORIAL_MODULE_ARCHITECTURE.md) (rule compiler + 5-archetype workbench + bidirectional `CoachRing` / `PREVIEW` linking + listening demos and USB pass verification for `7.1`/`7.2` and chapters 8–12).
   - Upgrade `RemoteMcpDrawer` and `GuideDrawer` at the same time, reusing `ComboDiagram` and `CoachRing` through `AgentToCoachBridge`.
   - Run `node apps/site/scripts/sync-studio.mjs` to sync the build output, do full acceptance at `1041px` / `1440px` in Chinese and English, and reshoot the 4 showcase screenshots in `apps/site`.
