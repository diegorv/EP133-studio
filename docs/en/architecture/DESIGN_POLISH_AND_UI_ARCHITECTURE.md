# koko.133studio Overall Design Polish and UI Architecture Refactor Specification

> **Upstream document.** Translated from a document written for [EP-133 Studio](https://github.com/Loosand/EP133-studio) by Loosand, and kept here as a record of its design. It describes upstream's plans, not this fork's, and some paths and links it names (such as `apps/site` and the Vercel deploy workflow) no longer exist in this repository.

> [中文](../../architecture/DESIGN_POLISH_AND_UI_ARCHITECTURE.md) | **English** | [Português (Brasil)](../../pt-BR/architecture/DESIGN_POLISH_AND_UI_ARCHITECTURE.md)

- Document date: 2026-11-30
- Applies to repository: [Loosand / EP133-studio](https://github.com/Loosand/EP133-studio)
- Reference material directory: `.local/ko2-reference/` (local reference material, excluded via `.gitignore`; contains Teenage Engineering's official 4K hardware photography of the EP-133 K.O. II, 402 official SVGs, the EP Sample Tool interface and computed styles, the OS 2.5 operation matrix and the segment display specification)

### Full specification document index

| Sub-document | Phases covered | Core content |
| :--- | :--- | :--- |
| [01 · UI-SDK Foundation, Tailwind v4 and Motion Animation Spec](./design-polish/01-UI-SDK-TAILWIND-MOTION-SPEC.md) | **Phase 0** | Single source for `@theme` tokens, `@ep133/ui` component gap list (including `@ui-sdk/react` and hardware instrument primitives), file-by-file retirement of drift and legacy CSS, `motion` conventions and performance red lines |
| [02 · EP-133 K.O. II 1:1 Real-Device Components and Hardware State Machine Spec](./design-polish/02-EP133-HARDWARE-1TO1-SPEC.md) | **Phase 0 + Phase 1** | `@ep133/hardware` single-source architecture merging both apps, 1:1 reproduction of the 4K real device's proportions/materials/3D knobs/recessed keycaps, OS 2.5 mode state machine linked to the segment display |
| [03 · Shell and Four Workbenches Fine Polish Spec](./design-polish/03-WORKBENCHES-AND-SHELL-SPEC.md) | **Phase 1–4** | Topbar decluttering and `InstrumentSection`, two-way linkage with the beat sequencer, instrument-style Sound workbench merged with Sample Tool, Arrangement and Device settings refinement, site-wide wrap-up |

---

## 1. Goals and Engineering Design Principles

The goal of this project is to polish koko.133studio from a "usable hardware companion tool" into **a refined instrument workstation whose feel, visuals and interaction logic come close to a real Teenage Engineering EP-133 K.O. II**. Not only must the main unit panel itself be a 1:1 faithful reproduction; beat sequencing, sound synthesis, sample management, Song arrangement and device settings must also carry through the same precise industrial design language.

To keep the implementation from accumulating further legacy debt and visual fragmentation, every change strictly follows these four engineering principles:

1. **Hardware-Grade Craft**
   - Body proportions, material texture, keycap chamfers, knob flanges, fader slots, the segment display's 66-icon state machine and key-combination logic are all aligned with the official source images in `.local/ko2-reference/` and the OS 2.5 manual. No "flat sticker style".
   - The surrounding workbenches drop the back-office toolbox feel of "stacked thick black frames + default web forms" and move toward a precision hardware control surface (thin-line layering, engineering grid background, restrained TE orange focus, untruncated bilingual typography).
2. **`@ui-sdk/react` + `@ep133/ui` as the only component foundation**
   - All standard UI interaction primitives (buttons, toggles, sliders, number inputs, selects, popovers, tooltips, drawers, dialogs, file pickers, scroll areas, Toast, global shortcuts) must be built on the headless state machines and accessibility capabilities of `@ui-sdk/react`, and **exposed uniformly through the `@ep133/ui` abstraction**.
   - Business components must never bypass `@ep133/ui` to import `@ui-sdk/react/*` directly, must never write raw native `<input>` / `<select>`, and must never reinvent hand-written interaction Hooks with keyboard/focus/timer logic.
3. **Tailwind CSS v4 as the only primary styling approach (Tailwind-First)**
   - Fully retire legacy standalone `.css` stylesheets and semantic prefixed class names (`ko-*`, `beat-*`, `song-*`, `ep-*`). All component layout, variants and responsive states are expressed with Tailwind v4 utility classes + `@theme` design tokens + `cva` / `cn()`.
   - CSS files keep only the entry-level `@theme` tokens and the very few hardware material textures or SVG-specific rules that cannot be expressed with utility classes.
4. **`motion` (`motion/react`) drives all animation**
   - Adopt `motion` as the global animation engine to handle keycap press rebound, the shared indicator of Tab / SegmentedControl (`layoutId`), enter/exit of Drawer / Popover / Tooltip / Toast, and interactive feedback; retire hand-written `@keyframes` and scattered CSS `transition`.
   - For high-frequency numeric paths such as the 60fps audio spectrum, the step playhead and the real-time VU meter, never trigger React re-layout or expensive layout animations; keep rendering jitter-free.

---

## 2. Current UI Code Inventory and Drift List

A full inventory of `packages/ui`, `packages/hardware`, `apps/studio` and `apps/site` found **5 clear categories of code and design drift**, which must be aligned and cleaned up before any large-scale refinement begins:

### 2.1 Drift 1: EP-133 hardware body duplicated in two JSX copies + badly split across three CSS files

| Layer | Current file | Size | Problem |
| :--- | :--- | :--- | :--- |
| **Studio hardware panel** | `apps/studio/src/components/beat/Ep133Unit.tsx` | 1,145 lines | Implements the whole-unit shell, knobs, faders, Pads and interaction state separately inside Studio |
| **Site Hero hardware panel** | `apps/site/src/components/HeroEp133Unit.tsx` | 1,079 lines | Copies an almost parallel EP-133 hardware render that has fallen out of step with Studio's evolution |
| **Shared hardware package** | `packages/hardware/src/ep133-screen.tsx` | 353 lines | `@ep133/hardware` currently only extracts `Ep133Screen` and `SCREEN_LAYERS`; it does not take on the whole-unit shell or physical controls |
| **Hardware styles split three ways** | `packages/hardware/src/ep133.css` (853 lines)<br>`apps/studio/src/styles/ep133-panel.css` (713 lines)<br>`apps/site/src/styles/ep133.css` (252 lines) | **1,818 lines total** | The same device is overridden layer upon layer by three CSS files (`.ko-unit` / `.ep-unit`, etc.); any local tweak easily causes visual drift between the two apps |

> **Remediation goal**: fully converge `Ep133Unit` and its physical control primitives into `@ep133/hardware` as the single source of truth, with Studio and Site only passing in state and callbacks; dissolve all three hand-written CSS files and convert them to Tailwind v4 along with the components.

### 2.2 Drift 2: Bloated legacy hand-written CSS (2,640 lines total, 171 custom-prefix classes)

The repository currently has 8 CSS files (**2,640 lines** in total), and business components contain **171** legacy `ko-*`, `beat-*`, `song-*`, `ep-*` class names:

| CSS file | Lines | Current responsibility | Convergence and retirement strategy |
| :--- | :---: | :--- | :--- |
| `packages/hardware/src/ep133.css` | 853 | `Ep133Screen` and old `.ko-*` styles | Rewrite as Tailwind v4 classes; inline or keep in trimmed form the very few SVG stroke/segment mask rules |
| `apps/studio/src/styles/ep133-panel.css` | 713 | Studio-side panel overrides, Pad, Fader, knob styles | **Delete**; migrate everything to Tailwind v4 along with `@ep133/hardware` |
| `apps/studio/src/styles/beat.css` | 326 | Styles for `StepGrid`, `PatternList`, `ScoreView`, etc. | **Delete**; migrate everything to Tailwind v4 classes in the corresponding components |
| `apps/studio/src/styles/song.css` | 301 | `SongArranger`, `SongExportPanel` styles | **Delete**; migrate everything to Tailwind v4 classes in the corresponding components |
| `apps/site/src/styles/ep133.css` | 252 | Hardware styles dedicated to the site's `HeroEp133Unit` | **Delete**; use `@ep133/hardware` uniformly |
| `apps/studio/src/styles/index.css` | 92 | Studio entry styles, shell height rules, `.np-stripe` animation | Keep a trimmed entry (`@import "tailwindcss"` + `@ep133/ui/tokens.css` + dot-grid background); remove duplicate `@theme` overrides, remove `@keyframes np-stripe`, express shell constraints with Tailwind classes where possible |
| `apps/site/src/app/globals.css` | 57 | Site entry styles, `.ep-grille` and a standalone `@theme` override | Remove the conflicting `@theme` and `.ep-grille`; reuse `@ep133/ui/tokens.css` and `@ep133/hardware` |
| `packages/ui/src/tokens.css` | 46 | Design system single token source | Expand and consolidate into the site-wide sole `@theme` token source |

### 2.3 Drift 3: Design tokens overridden in both apps (Token Drift)

Comparing `packages/ui/src/tokens.css`, `apps/studio/src/styles/index.css` and `apps/site/src/app/globals.css`, each of the three defines different `@theme` values, so the same component renders with different shadows, backgrounds and fonts in Studio and Site:

- **Shadow drift**: `packages/ui/src/tokens.css` defines a soft, precise shadow `--shadow-te: 0 1px 2px rgba(24,22,20,0.05), 0 14px 32px -18px rgba(24,22,20,0.18)`, but `apps/studio/src/styles/index.css` hard-overrides it with a coarse hard block shadow `--shadow-te: 5px 5px 0 var(--color-te-ink)`. This is one of the direct reasons Studio currently looks like "thick black frames with hard cuts".
- **Background and text color drift**: `apps/site/src/app/globals.css` separately overrides `--color-ground: #eceae3`, `--color-paper: #faf9f6`, `--color-te-muted: #75737b`, which do not match the `#e6e3dc` / `#f8f7f3` / `#86848b` in `tokens.css`.
- **Font stack drift**: the `--font-sans` overridden in `apps/studio/src/styles/index.css` leaves out `"PingFang SC"` and `"Noto Sans SC"`, while both `tokens.css` and `globals.css` already include the Chinese font fallbacks.

> **Remediation goal**: only `packages/ui/src/tokens.css` may define base semantic tokens; delete the duplicate `@theme` overrides in `apps/studio/src/styles/index.css` and `apps/site/src/app/globals.css`.

### 2.4 Drift 4: Bypassing `@ep133/ui`, raw form controls and hand-written state Hooks

The inventory of `apps/studio/src` found the following instances of "bypassing or underusing `@ui-sdk/react`" (`packages/ui` already has `@ui-sdk/react@0.1.0-beta.19` installed; the package actually provides 50+ primitives, but only 14 are currently wrapped and exported):

1. **Business layer importing `@ui-sdk/react` directly (bypassing `@ep133/ui`)**:
   - `apps/studio/src/components/ui/hover-tip.tsx` → uses `@ui-sdk/react/tooltip` directly
   - `apps/studio/src/components/ui/term-tip.tsx` → uses `@ui-sdk/react/popover` directly (and additionally hand-writes `useState(false)` for the `pinned` state)
   - `apps/studio/src/components/ui/toast.tsx` → uses `@ui-sdk/react/toast` directly
   - `apps/studio/src/components/beat/StepGrid.tsx` → uses `@ui-sdk/react/popover` directly
2. **Business layer writing raw native `<input>`**:
   - `apps/studio/src/components/shell/RemoteMcpDrawer.tsx` (L178, raw `<input type="url">`) → should use the `@ep133/ui` `<Input>`
   - `apps/studio/src/components/shell/SampleBankDrawer.tsx` (L327, raw `<input type="search">`) → should use the `@ep133/ui` `<Input>`
   - `apps/studio/src/components/sounds/SampleLibrary.tsx` (L642), `SampleTab.tsx` (L205), `OfficialArchiveReviewCard.tsx` (L114) raw `<input type="file">` → should uniformly wrap `@ui-sdk/react/file-input` into an `@ep133/ui` `<FileInput>`
3. **Business layer writing raw `<button>` and hand-written Hooks**:
   - `Ep133Unit.tsx` and `StepGrid.tsx` contain many native `<button>` elements: the standard UI triggers among them (such as panel action buttons, mode switches, Step menu triggers) should converge on the `@ep133/ui` `<Button>` / `<Toggle>`; the real device keys and pads should be abstracted in `@ep133/hardware` as dedicated physical control primitives (`HardwareKeycap`, `HardwarePad`).
   - `apps/studio/src/components/shell/use-global-shortcuts.ts` hand-writes `window.addEventListener("keydown")` and an `isEditableTarget` check → should be evaluated for migration to `@ui-sdk/react/shortcuts` (which is naturally compatible with the `Popover` / `Dialog` / `Menu` layering context).
   - `apps/studio/src/components/sounds/use-confirm-action.ts` hand-writes a double-click timer → dangerous hardware write/delete actions should be handled uniformly with `@ui-sdk/react/alert-dialog` or an `@ep133/ui` confirmation primitive.
   - **`@ui-sdk/react` primitives not fully adopted**: `number-input` (to replace hand-written nudging of pitch/duration/ATK/REL/BPM/slot numbers), `switch`, `toolbar`, `scroll-area`, `meter` (VU/CPU/sample memory usage), `separator`, `dialog` / `alert-dialog`, `tooltip`, `toast`, `file-input`, `gesture`.

### 2.5 Drift 5: Hand-written CSS animations and scattered transitions

Animation is currently spread across hand-written CSS, disconnected from state and interaction semantics:

- `apps/studio/src/styles/index.css`: `@keyframes np-stripe` (the `NowPlayingBar` progress stripe animation)
- `packages/hardware/src/ep133.css`: `@keyframes ko-svg-flash`, `@keyframes ko-led-pulse`, plus scattered CSS `transition` on knobs/keycaps
- `apps/studio/src/styles/song.css`: scattered `transition: opacity 0.1s`

> **Remediation goal**: converge everything onto `motion/react` (via the `MotionConfig` provided by `@ep133/ui` and unified animation variant/physics parameter presets), and remove hand-written `@keyframes`.

---

## 3. Target Layered Architecture and Component System

```mermaid
flowchart TD
    SDK["@ui-sdk/core + @ui-sdk/react (headless state machines / A11y / overlays / shortcuts)"]
    Motion["motion/react (spring-physics motion / layoutId / AnimatePresence)"]
    TW["Tailwind CSS v4 + @ep133/ui/tokens.css"]

    SDK --> UI
    Motion --> UI
    TW --> UI

    UI["@ep133/ui (the single standard UI and instrument control library)"]
    HW["@ep133/hardware (the single EP-133 K.O. II hardware and physical-interaction components)"]

    UI --> HW
    Motion --> HW
    TW --> HW

    UI --> Studio["apps/studio (Beat / Sounds / Song / Device workbenches)"]
    HW --> Studio
    UI --> Site["apps/site (website / interactive demos)"]
    HW --> Site
```

### 3.1 `@ep133/ui` gap-filling and upgrade list

#### A. Standard UI primitives wrapped on top of `@ui-sdk/react` (must never be bypassed anywhere)

| Component | Underlying `@ui-sdk/react` module | Core responsibility and visual convergence |
| :--- | :--- | :--- |
| `Tooltip` | `@ui-sdk/react/tooltip` | Replaces the Tooltip referenced directly in the business layer, supports `motion` enter/exit, absorbs `HoverTip` |
| `Toast` / `Toaster` | `@ui-sdk/react/toast` | Replaces the Toast primitive used raw in `toast.tsx`; provides unified status icons and springy enter/exit animation |
| `Dialog` / `AlertDialog` | `@ui-sdk/react/dialog`, `alert-dialog` | For confirming dangerous hardware operations (format, delete project, overwrite slot) and for project import/export dialogs |
| `NumberInput` | `@ui-sdk/react/number-input` | For precise numeric input and stepping of BPM, Swing, Bars, ATK/REL, Midi Channel, Sample Slot, etc. |
| `Switch` | `@ui-sdk/react/switch` | For monitor toggle, loop toggle, auto-quantize, Pro/Beginner mode switch |
| `FileInput` | `@ui-sdk/react/file-input` | Replaces every hidden `<input type="file">`; unifies local WAV/AIFF/FLAC and `.pak`/`.ppak` uploads and drop zones |
| `Toolbar` | `@ui-sdk/react/toolbar` | For the Topbar transport area, the StepGrid brush toolbar, the SoundDesigner action bar; manages arrow-key focus roving automatically |
| `ScrollArea` | `@ui-sdk/react/scroll-area` | Replaces the hand-written `.thin-scroll`; provides a consistent precise thin scrollbar and viewport mask |
| `Meter` | `@ui-sdk/react/meter` | For the 128 MB sample memory bar, input level, step velocity bar |
| `Separator` | `@ui-sdk/react/separator` | Unified thin-line dividers, replacing the inconsistent patchwork of `border-*` everywhere |
| `Tabs` / `SegmentedControl` | `@ui-sdk/react/tabs`, `segmented-control` | Adds a `motion` `layoutId` sliding indicator while keeping the keyboard and accessibility state machine |

#### B. Hardware-instrument-style extension primitives (to replace raw sliders in workbench parameter areas)

| Control | Purpose | Interaction and animation requirements |
| :--- | :--- | :--- |
| `Knob` (precision knob) | Synth CutOff / Resonance / Drive / Pan / Detune, etc. | Vertical drag to adjust, hold `Shift` for 0.1x fine adjustment, double-click to reset, scroll-wheel nudging; outer SVG tick arc + live numeric readout; based on `@ui-sdk/react` pointer/value helpers |
| `Fader` (precision fader) | Mix level, Send FX, vertical ADSR fader banks | Recessed track + tick marks + solid fader cap; supports `Shift` fine adjustment and double-click to zero |
| `InstrumentSection` | Replaces the current thick-black-frame stacked `ModuleCard` | Thin-line border (`1px` soft engineering line), numbered badge (`01`, `02`), collapsible header, clean breathing whitespace |
| `StatusPill` | Pill for connection status, playback mode, sync status and concise Chinese hints | Replaces large blocks of English hint text; provides a diagnostic Popover that expands on click |

### 3.2 `@ep133/hardware` single real-device component architecture

Merge and refactor `apps/studio/src/components/beat/Ep133Unit.tsx` and `apps/site/src/components/HeroEp133Unit.tsx` into a modular component tree under `@ep133/hardware`:

- `<Ep133Unit />`: the whole-unit assembly container, laid out strictly to the real device's `240 × 176 mm` aspect ratio and its upper/lower two-zone proportions
- `<Ep133TopBar />`: the top 6-port nameplate (`OUTPUT` / orange `INPUT` block / `SYNC` / `MIDI` / `USB` / `POWER`), the protruding orange power slide switch at the top right + a 12×12 speaker hole matrix with depth
- `<Ep133Screen />`: glass-like segment LCD (with 66 icon states, 3-digit 7-segment display, X/Y ring levels, 4-color VU bars, built-in faint ghost pattern of unlit segments and a diagonal glass reflection)
- `<Ep133Knob />`: the real device's 3D knobs X (orange) / Y (black) / VOLUME (white) (base flange + grey post + glossy top cap + rotating pointer line, supporting pointer-drag rotation and `Shift` fine adjustment)
- `<Ep133Fader />`: the real device's left-side fader (deep recessed slot + center-line ticks + solid fader cap + 12-parameter tick hints)
- `<Ep133Keycap />` / `<Ep133Pad />`: support multiple real-device keycap types (orange `RECORD`/`SAMPLE`, light grey `A-D`/`-/+`/`SHIFT`/`ERASE`, dark charcoal number pads `0-9/./ENTER`), with a realistic press-down `motion` animation and a top LED indicator dot

### 3.3 `motion` animation conventions

- Wrap the root shell in `<MotionConfig reducedMotion="user">` to respect the system's reduced-motion preference.
- Define unified `@ep133/ui` animation constants (to avoid hard-coded durations and Bézier curves everywhere):
  - **Mechanical keycap feedback (Tactile Press)**: `whileTap={{ y: 1.5, scale: 0.985 }}`, a high-stiffness, low-latency spring (`stiffness: 650, damping: 32`) that gives a key-strike feel without being sluggish.
  - **State-switch slider (Segmented / Tabs)**: use a `layoutId` shared layout animation (`stiffness: 480, damping: 34`).
  - **Overlays and drawers (Drawer / Popover / Tooltip / Toast)**: use light, damped enter/exit tied to the `@ui-sdk/react` open state, avoiding stiff instant appearance.
  - **High-frequency real-time audio/step paths**: Step playhead highlight, VU level bars and waveform/spectrum Canvas stay as direct state/Canvas drawing, with no React re-layout animation attached.

---

## 4. 1:1 Visual and Interaction Polish Spec Based on Official Material

Measured against the official assets in `.local/ko2-reference/`, the refinement standards for each part are as follows:

### 4.1 Color and surface material system (benchmarked against `front-top-view-lit.jpg` & `design-tokens.md`)

- **Workbench overall environment**: keep the engineering grid/dot-grid paper base (`#E6E3DC` / `#F1F2F2`); module cards are separated by restrained light-grey hairlines and subtle layered shadows, **no longer using the heavy `5px 5px 0` thick black frame shadow**.
- **TE brand highlight orange (`#F05A24` / `#F15A22`)**: reserved for core active states, record arming, `INPUT`/`SAMPLE`/`RECORD`, the X knob and key CTAs, so it draws the eye at a glance without flooding the screen.
- **EP-133 two-tone body finish**:
  - Upper panel: warm white matte panel (`#E4E3DF`), with `K.O. II`, the orange Japanese `サンプラー` and `128 MB SAMPLER COMPOSER` printed at the top left (supporting the same fine embossing/silkscreen layering as the real device).
  - Lower control panel: the real device's **sandblasted mid-grey panel (`#A8AAA9`, fine metallic grain texture)**, restoring the strong contrast between it and the light white keycaps, charcoal pads and orange knob.
  - Silkscreen and guide lines: the `BPM — METRONOME`, `GAIN`, `SWING` leader lines and the `LEVEL / PITCH / TIME / LPF / HPF / →FX / ATK / REL / PAN / TUNE / VEL / MOD` labels above the Pads aligned precisely (matching `pads-top-closeup.png` and `xy-knobs-and-lit-lcd.jpg`).

### 4.2 Closing the loop on real-device controls and the OS 2.5 state machine (benchmarked against `controls-and-workflow.md` & `lcd-states.md`)

1. **Core mode switching**: the `MAIN` / `SOUND` / `TEMPO` / `KEYS` / `FADER` / `SAMPLE` / `TIMING` / `FX` / `ERASE` / `SHIFT` states can be pressed/combined on the real device, and the 3-digit number in the center of the segment display and the surrounding icons switch in sync:
   - `MAIN`: shows the current bar.beat.step (e.g. `1.1.1`), lighting `MAIN` + the active `GROUP A-D` + `BAR`/`TIC`.
   - `TEMPO`: shows the BPM integer/decimal; repeated presses support Tap Tempo; dragging the X knob adjusts BPM in real time (60–180), Y adjusts metronome volume; `SHIFT + TEMPO` switches to `LOOP` mode.
   - `TIMING`: X selects the step grid (1/1 ~ 1/32), Y adjusts Swing; the segment display lights `SWING` and `QUANTIZE/FREE`.
   - `FADER`: `FADER + Pad` switches among the 12 modulation parameters and lights the corresponding Pad LED; moving the fader gives real-time feedback on the segment display's four-level Fader indicator bar and the X/Y rings.
   - `SOUND` / `KEYS` / `FX`: clicking a Pad sounds the corresponding sound/scale note, with keyboard triggering and two-way highlighting with hardware MIDI.

### 4.3 Refinement requirements for the four workbenches

1. **Beat Workbench**
   - Two-way linkage between the real device on the left and the sequencer on the right: switching Group, clicking Pads, changing BPM/Swing/Grid and the playing step head all make the real device's LCD and Pad LEDs react in sync.
   - Pitched tracks (such as `jbass` / `wurli` / `flute`) are upgraded from plain-text editing to an intuitive, compact pitch-step interaction/fine-tuning popover (based on the `@ep133/ui` Popover + NumberInput).
   - Collapse the large English MIDI channel conflict warning at the bottom into an interactive Chinese status pill (e.g. "3 tracks overlap with pad notes · click to resolve" (「3 个音轨与打击垫音符重叠 · 点击处理」)), so it does not take up the sequencer's main viewport.
2. **Sound Workbench (Sound Designer & Sample Library)**
   - **Instrument-style synth parameter panel**: fully refactor the current long column of thin sliders and truncated Chinese labels into arrays of precision knobs and vertical faders grouped by engine / level & pitch / envelope / filter, ensuring every Chinese and English label is complete and legible.
   - **Waveform/spectrum/ADSR view refinement**: keep the dark-background instrument oscilloscope style, and add clearer grid ticks and envelope-linked visual feedback.
   - **Sample Library adopts the EP Sample Tool design language**: absorb the tabular ruled feel and the right-side bookmark-style category index (`KICK / SNARE / CYMB / PERC / BASS / MELOD / LOOP / USER / SFX`) from `.local/ko2-reference/ui-and-design/sample-tool-disconnected.png`, driven uniformly by the `@ep133/ui` `Input`, `FileInput` and `Meter`.
3. **Arrangement Workbench (Song Arranger)**
   - Strengthen the instrument feel of the Timeline: add a clear bar ruler, a real-time playhead, more restrained TE-colored blocks, loop-count stepping (`NumberInput` style) and conceptual continuity with the real device's `COMMIT` / `Song List`.
   - Rebalance the visual weight of the lower "Available sections" (“可用段落”) and the right-side "Export & archive" (“导出与存档”), removing the stiff table feel.
4. **Device & System**
   - Rework the layout against `midi-system-and-specs.md` and the `SYSTEM` settings spec: the 128 MB sample memory bar (`Meter`), Web MIDI port and channel settings (`Select` / `Switch`), the MIDI monitor stream and the `.pak`/`.ppak` backup/restore panel all adopt the same precision instrument card spec.
5. **Topbar & Shell**
   - Reduce topbar button density: replace the current crowded row of 15+ buttons with clear groups (brand + the four workbench Tabs | core transport area | device connection + auxiliary drawers/language/Beginner mode (新手模式)); Tabs use a `motion` indicator.

---

## 5. Phased Implementation Roadmap (Phase 0 → Phase 4)

### Phase 0: Preparatory cleanup and drift removal (foundation work, no mixing in business feature changes)
1. **Introduce `motion` and establish a single source for `@ep133/ui` animation and tokens**
   - Install `motion` in `packages/ui` and `apps/studio` / `apps/site`, and clean up the conflicting `@theme` overrides in `apps/studio/src/styles/index.css` and `apps/site/src/app/globals.css`.
2. **Complete the `@ep133/ui` wrapping of `@ui-sdk/react` and the instrument controls**
   - Fill in `Tooltip`, `Toast`, `Dialog`/`AlertDialog`, `NumberInput`, `Switch`, `FileInput`, `Toolbar`, `ScrollArea`, `Meter`, `Separator`.
   - Add hardware instrument controls: `Knob`, `Fader`, `InstrumentSection`, `StatusPill`.
3. **Clean up business-layer bypasses and duplicate hardware implementations**
   - Clean up the 4 direct imports of `@ui-sdk/react/*` and the 5 raw `<input>` elements in `apps/studio`; evaluate migrating `use-global-shortcuts.ts` to `@ui-sdk/react/shortcuts`.
   - Merge `Ep133Unit` and `HeroEp133Unit` into a single `@ep133/hardware` implementation.
   - Rewrite `beat.css`, `song.css`, `ep133-panel.css`, `apps/site/src/styles/ep133.css`, `packages/hardware/src/ep133.css` as Tailwind v4, delete the redundant CSS files, and remove all hand-written `@keyframes`.

### Phase 1: Site-wide visual baseline upgrade + 1:1 sculpting of the EP-133 real device body
- Redo the `Topbar`, `ViewLayout` and the `InstrumentSection` card baseline, establishing a high-precision TE precision-instrument visual tone.
- Complete the 1:1 visual remake of `<Ep133Unit />` against the 4K hardware source images (two-tone sandblasted body, speaker hole depth, top 6-port color blocks and power slide switch, 3D X/Y/VOLUME knobs, recessed keycaps, segment display with glass reflection).
- Ship real-device mouse dragging of knobs/faders, `Shift` fine adjustment, `motion` physical press feel and the OS 2.5 mode state machine.

### Phase 2: Beat and sequencer workbench refinement
- Refactor `StepGrid`, `PatternList`, `ScoreView`, `PianoStrip`: unify on Tailwind v4 + `@ep133/ui` controls, redo the pitch-step interaction and the Chinese MIDI conflict pill, and wire up two-way linkage with the real device's LCD/LEDs/keys on the left.

### Phase 3: Sound and sampling workbench refinement
- Refactor the `SoundDesigner` parameter area with `Knob` / `Fader` / `SegmentedControl` / `NumberInput`, eliminating truncation and long-list crowding.
- Redo `PadMapPanel` and `SampleLibrary`, adopting the category index and slot visual style of the official EP Sample Tool.

### Phase 4: Arrangement, device settings and site-wide wrap-up
- Refine `SongArranger`, `SongExportPanel` and the `Device` panel group (device identity, MIDI monitor, snapshot backup, `SYSTEM` settings).
- Wrap up unified Chinese/English typography, the beginner guide drawer, responsive breakpoints, accessible keyboard traversal and performance testing.

---

## 6. Acceptance Criteria (Definition of Done)

Each phase and the final wrap-up must meet the following verifiable metrics:

1. **Zero architecture drift check**
   - **Zero direct imports of `@ui-sdk/*`** in `apps/studio/src` and `apps/site/src` (everything goes through `@ep133/ui`).
   - **Zero raw native `<input>` / `<select>` / `<textarea>`** in the business layer; `Ep133Unit` uses the single `@ep133/hardware` implementation shared by Studio and Site.
   - `beat.css`, `song.css`, `ep133-panel.css`, `apps/site/src/styles/ep133.css` have been retired and deleted; the whole codebase has **zero hand-written `@keyframes`** and no leftover legacy `ko-*`/`beat-*`/`song-*`/`ep-*` stylesheets.
2. **Engineering build and tests all green**
   - `pnpm typecheck`, `pnpm lint:studio`, `pnpm test:studio`, `pnpm build:studio`, `pnpm build:site` all pass.
3. **Visual and real-device interaction walkthrough**
   - Check body proportions, color values, segment display icons and the precision feel of the workbenches item by item against the screenshots in `.local/ko2-reference/hardware-photos/` and `ui-and-design/`.
   - Verify keys, knobs, faders and mode state linkage item by item against `.local/ko2-reference/manual-and-specs/controls-and-workflow.md`.
