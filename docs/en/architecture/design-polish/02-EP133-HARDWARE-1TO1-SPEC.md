# 02 · EP-133 K.O. II 1:1 Hardware Component and Hardware State Machine Spec

> **Upstream document.** Translated from a document written for [EP-133 Studio](https://github.com/Loosand/EP133-studio) by Loosand, and kept here as a record of its design. It describes upstream's plans, not this fork's, and some paths and links it names (such as `apps/site` and the Vercel deploy workflow) no longer exist in this repository.

> [中文](../../../architecture/design-polish/02-EP133-HARDWARE-1TO1-SPEC.md) | **English** | [Português (Brasil)](../../../pt-BR/architecture/design-polish/02-EP133-HARDWARE-1TO1-SPEC.md)

- Parent master plan: [DESIGN_POLISH_AND_UI_ARCHITECTURE.md](../DESIGN_POLISH_AND_UI_ARCHITECTURE.md)
- Corresponding phase: **Phase 0 (merge into a single source) + Phase 1 (1:1 detailing and OS 2.5 state machine)**
- Visual and interaction baseline: `.local/ko2-reference/hardware-photos/front-top-view-lit.jpg`, `xy-knobs-and-lit-lcd.jpg`, `pads-top-closeup.png`, `manual-and-specs/controls-and-workflow.md`, `manual-and-specs/lcd-states.md`

---

## 1. `@ep133/hardware` single-source-of-truth architecture

Eliminate the split between `apps/studio/src/components/beat/Ep133Unit.tsx` (1,145 lines) and `apps/site/src/components/HeroEp133Unit.tsx` (1,079 lines). All of the real device's appearance, physical interaction and segment display logic is consolidated into `packages/hardware/src/`:

```text
packages/hardware/src/
├── index.ts                  # barrel export: Ep133Unit, Ep133Screen, types and constants
├── ep133-unit.tsx            # full unit assembly (aspect-ratio container + keyboard mapping + key-combo dispatch)
├── ep133-top-bar.tsx         # top 6-port nameplate + orange power switch at top right + 12×12 speaker grille
├── ep133-screen.tsx          # glassy segment LCD (66 icon layers + 3-digit 7-segment + VU/XY meters)
├── ep133-screen-data.ts      # 890×251 official SVG layer paths (SCREEN_LAYERS)
├── ep133-knob.tsx            # 3D stepped knobs (VOLUME / X / Y), pointer drag and Shift fine-tune
├── ep133-fader.tsx           # left recessed fader (12-parameter modulation + Shift fine-tune + double-click reset)
├── ep133-keycap.tsx          # physical keycaps and 4×3 pads (recessed seats + LED indicators + motion press feel)
└── ep133.css                 # minimal leftover rules (only SVG segment special cases; everything else is 100% Tailwind v4)
```

### 1.1 Controlled component contract (shared by Studio and Site)

`Ep133Unit` uses a controlled/semi-controlled interface based on **state injection + action callbacks**, and is not coupled directly to Zustand or to the `apps/studio` business stores:

- **`apps/studio`**: a thin container adapter (`apps/studio/src/components/beat/StudioEp133Unit.tsx`) binds `studio-store`, `editor-store`, `device-store`, `pads-store` and `realtimeBus` to `<Ep133Unit />`.
- **`apps/site`**: the website home page `LandingPage.tsx` imports `<Ep133Unit />` directly and binds lightweight demo state, **and `HeroEp133Unit.tsx` and `apps/site/src/styles/ep133.css` are deleted entirely**.

```ts
export type Ep133Mode =
  | "main"
  | "sound"
  | "tempo"
  | "keys"
  | "fader"
  | "sample"
  | "timing"
  | "fx"
  | "erase"
  | "system";

export type FaderTargetId =
  | "LEVEL" | "PITCH" | "TIME"
  | "LPF"   | "HPF"   | "FX"
  | "ATK"   | "REL"   | "PAN"
  | "TUNE"  | "VEL"   | "MOD";

export interface Ep133UnitProps {
  /** live hardware state */
  activeGroup: GroupId;
  activePad: PadKey | null;
  mode: Ep133Mode;
  shiftHeld: boolean;
  playing: boolean;
  recording: boolean;
  loop: boolean;
  keysActive: boolean;
  faderActive: boolean;
  faderTarget: FaderTargetId;
  faderValue: number;        // 0..100
  volumeValue: number;       // 0..100
  knobX: number;             // 0..100 (mapped per mode to GAIN/BPM/GRID/CUTOFF, etc.)
  knobY: number;             // 0..100 (mapped per mode to METRONOME/SWING/FX, etc.)
  bpm: number;
  swing: number;
  grid: string;
  connected: boolean;
  browserSound: boolean;
  padLabels?: Partial<Record<`${GroupId}:${PadKey}`, string>>;
  padSlotIds?: Partial<Record<`${GroupId}:${PadKey}`, number>>;
  activePadKeys?: ReadonlySet<PadKey>;
  keyboardEnabled?: boolean;
  showKeyboardHints?: boolean;
  /** action callbacks */
  onPadDown?: (pad: PadKey, modifiers: { shift: boolean }) => void;
  onPadUp?: (pad: PadKey) => void;
  onGroupSelect?: (group: GroupId, modifiers: { shift: boolean }) => void;
  onModeButton?: (button: "main" | "sound" | "tempo" | "keys" | "fader" | "sample" | "timing" | "fx" | "erase") => void;
  onShiftChange?: (held: boolean) => void;
  onTransport?: (action: "play" | "record" | "minus" | "plus") => void;
  onKnobChange?: (which: "volume" | "x" | "y", value: number, fine: boolean) => void;
  onFaderChange?: (value: number, fine: boolean) => void;
  onTapTempo?: () => void;
  screenRef?: React.Ref<Ep133ScreenHandle>;
}
```

---

## 2. 1:1 physical dimensions, materials and detail reproduction (matched against the official 4K photos)

Lay out the vertical zones strictly according to the official physical spec **`240 × 176 × 16 mm`** (`aspect-[176/240]` ≈ `0.7333`), with no squashing or distortion.

### 2.1 Four-section body structure

| Zone | Height share | Material and color reproduction | Key silkscreen and details |
| :--- | :---: | :--- | :--- |
| **1. Top I/O Strip** | ~5% | Recessed base of six separate color blocks + a protruding orange physical power switch at the top right (`w-3 h-1.5 bg-te-orange rounded-t-xs`) | Left to right: `OUTPUT` (warm white), `INPUT` (TE orange `#F05A24`), `SYNC` (dark gray with `I` `O` jack markings), `MIDI` (dark gray with `I` `O` jack markings), `USB` (medium gray), `POWER` (warm gray) |
| **2. Upper Faceplate and speaker** | ~19% | Warm white matte plastic on the left (`#E4E3DF`), slightly recessed square acoustic chamber on the right | Top left: `K.O. II` geometric hollow double-line wordmark + orange Japanese `サンプラー`; bottom left: shallow debossed `128 MB SAMPLER COMPOSER`; right: **12 × 12 matrix of round holes** (each hole with a dark chamber gradient and an inner shadow along its top edge) |
| **3. Glass segment LCD (Glass Screen)** | ~18% | Deep pure-black mirrored glass (`#050506`), very thin chamfered bezel | Add a subtle diagonal glass reflection layer running from top right to bottom left; unlit segments keep a dim etched LCD texture at `opacity-[0.07]`; keep a fine status info bar at the bottom left (e.g. pad name / sound number / shortcut hints) |
| **4. Lower Control Deck** | ~58% | **Bead-blasted medium gray panel (`#A8AAA9` + an ultra-fine radial noise texture)**, giving a clear, hardware-accurate layered contrast with the light gray / charcoal keycaps | Precisely aligned silkscreen leader lines: `VOLUME`, the `BPM — METRONOME` spanning line, the orange `GAIN` leader around the X knob, the thin gray `SWING` leader around the Y knob, and the 12 parameter dots and labels above the pad matrix |

### 2.2 Detailing rules for the three kinds of physical controls

#### A. 3D stepped knobs (`Ep133Knob`: `VOLUME` white / `X` orange / `Y` black)
As seen in `xy-knobs-and-lit-lcd.jpg`, the real knobs are not flat discs but a **three-tier stepped structure**:
1. **Bottom flange disc**: `VOLUME` is warm white (`#ECEAE4`), `X` is bright orange (`#F05A24`), `Y` is glossy black (`#1E1E20`), each casting a physical shadow toward the bottom right.
2. **Middle light gray post**: a short, centered cylindrical shaft (`bg-gradient-to-b from-[#d8d8d6] to-[#9b9c9e]`) that conveys the shaft's depth.
3. **Top cap and pointer mark**: color-matched top cap + edge highlight ring + rotating indicator line (value `0..100` mapped to a rotation of `-135° .. +135°`).
4. **Interaction gestures**: vertical drag with Pointer Capture to adjust values; hold `Shift` for **0.1x precision fine-tuning**; supports the mouse wheel and double-click reset; below the bottom flanges sit small square silkscreen labels `X` (white on orange) and `Y` (white on black) respectively.

#### B. Recessed fader (`Ep133Fader`)
As seen in `fader-closeup.png`:
1. **Deep groove track**: a narrow vertical black slot (`w-1.5`) with beveled slope shadows on both sides; precise white/dark gray horizontal calibration ticks drawn to the left and right of the track's midpoint.
2. **Solid fader cap**: cylindrical metallic gray core + horizontal anti-slip cap + cast shadow; dragging updates the `0..100` value and the four-level `FADER VALUE` icon on the left of the LCD in real time; hold `Shift` for fine-tuning.

#### C. Recessed keycaps and dual-function keys (`Ep133Keycap` & `Ep133Pad`)
As seen in `keycap-exploded-view.webp` and `pads-top-closeup.png`:
1. **Key wells**: each keycap sits in a square well one step deeper than the panel, showing a `1.5px` well-wall shadow on all four sides; when pressed it genuinely "sinks into the well" via `motion.button` (`y: 1.5, scale: 0.985`).
2. **Seven dual-layer silkscreened function keys** (a raised physical keycap on top, a flush silkscreened nameplate below):
   - `SOUND` / `EDIT` (black cap + white nameplate)
   - `MAIN` / `COMMIT` (black cap + **orange nameplate**)
   - `TEMPO` / `LOOP` (black cap + gray nameplate)
   - `SAMPLE` / `CHOP` (**orange cap** + white nameplate)
   - `TIMING` / `CORRECT` (black cap + white nameplate)
   - `FX` / `OUTPUT` (black cap + white nameplate)
   - `ERASE` / `SYSTEM` (off-white cap + gray nameplate)
3. **4 × 3 pads and the LEDs above the group keys**:
   - The `A` / `B` / `C` / `D` light gray keycaps each have a realistic red SMD LED dot to the right/above (solid for the current group, pulsing on play/trigger, without relying on CSS `@keyframes`).
   - Above the charcoal pads `7 8 9`, `4 5 6`, `1 2 3`, `. 0 ENTER`, the 12 official `FADER` parameter dots are printed in order (`LPF`, `HPF` and `VEL` are orange dots, the rest dark gray) along with their parameter names:
     - Top row: `LEVEL` · `PITCH` · `TIME`
     - Second row: `LPF` · `HPF` · `→FX`
     - Third row: `ATK` · `REL` · `PAN`
     - Bottom row: `TUNE` · `VEL` · `MOD`
   - `RECORD` is a highlighted TE-orange keycap and `PLAY` a dark gray keycap; each has its own orange/red status LED dot above it.

---

## 3. OS 2.5 hardware operation state machine and segment display linkage

Based on `.local/ko2-reference/manual-and-specs/controls-and-workflow.md` and `lcd-states.md`, complete the following core hardware interaction loops:

### 3.1 Extend the currently truncated/simplified constants to the full official sets
- **All 12 fader parameters**: expand `FADER_TARGETS` in the current `Ep133Unit.tsx`, which has only 5 entries, to the official 12 (matching the silkscreen on pads `7, 8, 9, 4, 5, 6, 1, 2, 3, ., 0, ENTER`: `LEVEL / PITCH / TIME / LPF / HPF / →FX / ATK / REL / PAN / TUNE / VEL / MOD`).
- **All 8 timing grid steps**: support cycling through and displaying the `1/1`, `1/2`, `1/4`, `1/8`, `1/8T`, `1/16`, `1/16T`, `1/32` step grids.

### 3.2 Core modes and key combination state table

| Action / key combo | Mode and behavior | Center segment readout | Lit icons (`Ep133Screen`) |
| :--- | :--- | :--- | :--- |
| **`MAIN`** | Return to the main page; `-/+` switches steps/patterns | `bar.beat.step` (e.g. `1.1.1`) or the standby pattern number | `modeMain` + `groupA..D` + `barBadge` |
| **`SHIFT + MAIN` (`COMMIT`)** | Commit the current scene combination to the next scene and show a prompt | Briefly shows `CMT` → returns to the bar display | `modeMain` + `copy/commit` blinking feedback |
| **`TEMPO`** (repeated taps for Tap) | Opens the tempo page; repeated presses compute Tap Tempo; X sets BPM (60–180), Y sets metronome volume | 3-digit BPM (e.g. `124`, `93`) | `modeTempo` + `bpmBadge` + `dialX` + `dialY` + `metronomeIcon` |
| **`SHIFT + TEMPO` (`LOOP`)** | Toggle loop on/off | Briefly shows `LOP` / `OFF` | `loopIcon` + `modeTempo` |
| **`SOUND`** | Browse the current pad's sound and slot; `-/+` switches slots, X sets level, Y sets pitch | Slot number `001`–`999` | `modeSound` + `groupA..D` + `dialX` + `dialY` |
| **`KEYS`** | Toggle the 12-key scale keyboard mode; `KEYS + -/+` changes octave | Briefly shows the octave (e.g. `OC3`) or the note name | `keysIcon` + `barBadge` |
| **`FADER` + Pad** | Hold `FADER` and tap any pad (one of the 12) to switch the fader's target parameter; drag the fader to adjust the current parameter | Shows a 3-letter parameter code (`LVL` / `PTC` / `TIM` / `LPF` / `HPF` / `FXS` / `ATK` / `REL` / `PAN` / `TUN` / `VEL` / `MOD`), then `000`–`100` | `faderIcon` + highlighted LED on the corresponding pad + four-level fader graphic |
| **`TIMING`** | X switches grid resolution, Y sets swing (0–100%); `-/+` switches between quantized/free timing | Shows the grid or the swing percentage (e.g. `68`) | `swingIcon` + `barBadge` |
| **`FX`** | Enters the effects page; `-/+` switches effect type (Delay/Reverb/Distortion/Chorus/Filter/Comp); long-press `FX + Pad` triggers a punch-in preview | Shows the FX number/intensity | `fxIcon` + FX animation bars on both sides |
| **`SHIFT + ERASE` (`SYSTEM`)** | Opens/highlights the device system settings context (jumps to or focuses the Device system panel in sync) | `SYS` | `modeSystem` |
| **`RECORD` / `PLAY`** | Arm/record/start-stop playback, synced bidirectionally in real time with the workbench `TransportControls` | Live transport position `Bar.Beat.Step` | `recIcon` (armed/recording) + `playIcon` + 4-color live VU bars |
