# 01 · UI-SDK Foundation, Tailwind v4 and Motion Animation Spec

> **Upstream document.** Translated from a document written for [EP-133 Studio](https://github.com/Loosand/EP133-studio) by Loosand, and kept here as a record of its design. It describes upstream's plans, not this fork's, and some paths and links it names (such as `apps/site` and the Vercel deploy workflow) no longer exist in this repository.

> [中文](../../../architecture/design-polish/01-UI-SDK-TAILWIND-MOTION-SPEC.md) | **English** | [Português (Brasil)](../../../pt-BR/architecture/design-polish/01-UI-SDK-TAILWIND-MOTION-SPEC.md)

- Parent master plan: [DESIGN_POLISH_AND_UI_ARCHITECTURE.md](../DESIGN_POLISH_AND_UI_ARCHITECTURE.md)
- Corresponding phase: **Phase 0 (preliminary cleanup and drift removal)**

---

## 1. Single source for design tokens (`packages/ui/src/tokens.css`)

There are currently three conflicting `@theme` declarations: `packages/ui/src/tokens.css`, `apps/studio/src/styles/index.css` (which overrides it with the hard black block shadow `--shadow-te: 5px 5px 0 var(--color-te-ink)` and loses the Chinese font fallback), and `apps/site/src/app/globals.css` (which overrides `--color-ground` / `--color-paper` / `--color-te-muted`).

### 1.1 Convergence rules
1. **Single `@theme` source**: only `packages/ui/src/tokens.css` may define the site-wide semantic color, font, shadow and hardware palette tokens.
2. **Remove conflicting overrides**:
   - Delete the `@theme` block on lines 12–19 of `apps/studio/src/styles/index.css` and the `@keyframes np-stripe` / `.np-fill-active` on lines 45–59.
   - Delete the `@theme` block on lines 9–21 of `apps/site/src/app/globals.css` and the `.ep-grille` on lines 45–57.
3. **Unified core token definitions** (aligned with `.local/ko2-reference/ui-and-design/design-tokens.md` and color values measured on the real device in 4K):

```css
@theme {
  /* Workbench environment and paper layers */
  --color-ground: #e6e3dc;
  --color-ground-dot: rgba(35, 31, 32, 0.11);
  --color-paper: #f8f7f3;
  --color-paper-2: #ecebe5;
  --color-paper-3: #d9d7cf;

  /* EP-133 hardware chassis and surfaces */
  --color-te-chassis: #e4e3df;       /* upper warm-white matte panel */
  --color-te-deck: #a8aaa9;          /* lower sandblasted mid-gray control deck (1:1 with the hardware) */
  --color-te-plate: #f1f2f2;         /* light-gray base for guides/Sample Tool */
  --color-te-line-soft: #d1d3d4;     /* fine engineering divider line */
  --color-te-grey: #989fa5;
  --color-te-grey-dark: #818e95;
  --color-te-ink: #231f20;
  --color-te-ink-2: #4a4950;
  --color-te-muted: #75737b;
  --color-te-pad: #221f1f;           /* charcoal-black pads */
  --color-te-pad-text: #ebe8de;

  /* TE signal colors (use sparingly: only for core active states and hardware features) */
  --color-te-orange: #f05a24;
  --color-te-orange-hot: #f15a22;
  --color-te-orange-soft: #ffd8c7;
  --color-te-blue: #5394b5;
  --color-te-red: #e52817;

  /* segment display (LCD) */
  --color-te-screen: #050506;
  --color-te-screen-text: #ffffff;
  --color-te-screen-orange: #f05424;
  --color-te-screen-blue: #5394b5;
  --color-te-screen-magenta: #bc487d;
  --color-te-screen-sand: #dda574;

  /* semantic status colors */
  --color-good: #3fa96b;
  --color-warn: #efb02e;

  /* font stack (keeps full Chinese and tabular-number support) */
  --font-num: "DIN Alternate", "Bahnschrift", "D-DIN", "Barlow Semi Condensed", "Arial Narrow", sans-serif;
  --font-sans: "Helvetica Neue", Helvetica, "PingFang SC", "Noto Sans SC", Arial, sans-serif;
  --font-mono: ui-monospace, "SF Mono", Menlo, Consolas, monospace;

  /* precision-instrument shadows (replace the heavy 5px 5px 0 hard shadow) */
  --shadow-te: 0 1px 2px rgba(24, 22, 20, 0.05), 0 14px 32px -18px rgba(24, 22, 20, 0.16);
  --shadow-te-sm: 0 1px 2px rgba(24, 22, 20, 0.05), 0 6px 16px -12px rgba(24, 22, 20, 0.12);
  --shadow-te-key: 0 1.5px 0 rgba(35, 31, 32, 0.28);
}
```

---

## 2. `@ep133/ui` component library spec (with `@ui-sdk/react` as the sole interaction foundation)

`packages/ui` currently exports only 14 components, while `@ui-sdk/react@0.1.0-beta.19` already ships 50+ headless primitives. All **standard interaction capabilities and overlay/form/shortcut state machines** must be provided through `@ep133/ui` wrappers; the application layer must not import `@ui-sdk/react/*` directly.

### 2.1 Existing components: keep and refine visually (14)

| Exported module | Underlying `@ui-sdk/react` | Refinement points |
| :--- | :--- | :--- |
| `./button` (`Button`, `PlainButton`, `buttonVariants`) | `@ui-sdk/react/button` | Unify the thin border and subtle top inner highlight; add optional `motion` light-press feedback; retire the scattered `MINI_BTN_CLS` defined in the application layer |
| `./checkbox` | `@ui-sdk/react/checkbox` | Align with the 1px fine frame and check transition |
| `./collapsible` | `@ui-sdk/react/collapsible` | Pair with `motion` height/opacity expand transitions, used for `InstrumentSection` and synth groups |
| `./drawer` | `@ui-sdk/react/drawer` | Remove the `shadow-[-6px_0_0_rgba(35,31,32,0.18)]` hard shadow, replace it with a precise, soft slide-in shadow + `motion` enter/exit |
| `./input` (`Input`, `Textarea`) | `@ui-sdk/react/input` | Unify compact/standard sizes, search and URL prefix slots, covering every text input across the site |
| `./menu` | `@ui-sdk/react/menu` | Unify popup menu enter/exit and item focus state |
| `./popover` | `@ui-sdk/react/popover` | Absorb the hover/click-to-pin semantics of `TermTip`, retiring the hand-written `useState(false)` pin state in the application layer |
| `./resizable` | `@ui-sdk/react/resizable` | Fine splitter handle style (thin groove line + orange line highlight on hover) |
| `./segmented-control` | `@ui-sdk/react/segmented-control` | Introduce a `motion` `layoutId` sliding indicator, replacing the pure-CSS stepped switch |
| `./select` | `@ui-sdk/react/select` | Replace every native `<select>` and the hand-written `PARAM_SELECT_CLS` / `ADDER_SELECT_CLS` |
| `./slider` | `@ui-sdk/react/slider` | Keep for horizontal/vertical fine-adjustment sliders; the workbench's main parameters are handled by the `Knob` / `Fader` below |
| `./surface` (`Card`, `Panel`) | Pure styling container | Align with thin lines + engineering-panel inner highlight; add `InstrumentSection` to replace the hard black border of `ModuleCard` |
| `./tabs` | `@ui-sdk/react/tabs` | Support a `motion` `layoutId` indicator |
| `./toggle` | `@ui-sdk/react/toggle` | Unify sequencer step states and toggle buttons such as mute/solo/loop |

### 2.2 Required standard `@ui-sdk/react` wrappers to add (10 new exports)

| New export | Underlying `@ui-sdk/react` | Bare/drifted code it replaces | Core design spec |
| :--- | :--- | :--- | :--- |
| `./tooltip` (`Tooltip`, `TooltipTrigger`, `TooltipContent`) | `@ui-sdk/react/tooltip` | `apps/studio/src/components/ui/hover-tip.tsx` imports `@ui-sdk/react/tooltip` directly | Unify the `HoverTip` card look (1px thin border + soft shadow + shortcut `<kbd>`) and `motion` fade-in |
| `./toast` (`ToastRegion`, `Toast`, `createToaster`) | `@ui-sdk/react/toast` | `apps/studio/src/components/ui/toast.tsx` imports `@ui-sdk/react/toast` directly | Unify the Toast card border, status color strip and `AnimatePresence` springy slide-in/slide-out |
| `./dialog` (`Dialog`, `AlertDialog`, …) | `@ui-sdk/react/dialog`, `@ui-sdk/react/alert-dialog` | Replaces hand-written click-twice confirmation / native browser confirm dialogs | Used for factory reset/format, overwriting hardware slots, import/export confirmation |
| `./number-input` (`NumberInput`) | `@ui-sdk/react/number-input` | Hand-written `editingExact` in `DesignControls.tsx`, hand-written increment/decrement in `StepGrid.tsx`, BPM/Bars/Slot number fields | Built-in `−`/`+` stepping, arrow-key nudging, `Shift` 10x stepping and on-blur validation, supports monospaced `--font-num` |
| `./switch` (`Switch`) | `@ui-sdk/react/switch` | Switches emulated with `Button` (e.g. auto-quantize, monitoring, beginner/pro toggle, allow hardware writes) | Precision hardware toggle switch look (short-travel slider + TE orange enabled state) |
| `./file-input` (`FileInput`) | `@ui-sdk/react/file-input` | Hidden `<input type="file">` in `SampleLibrary.tsx` / `SampleTab.tsx` / `OfficialArchiveReviewCard.tsx` | Unified trigger button + drop zone states (`data-[dragging]` highlighted orange frame) and file validation hints |
| `./toolbar` (`Toolbar`, `ToolbarButton`, `ToolbarSeparator`) | `@ui-sdk/react/toolbar` | Topbar transport area, StepGrid brush toolbar, SoundDesigner action bar | The SDK automatically manages left/right arrow-key focus roving and accessible `role="toolbar"` |
| `./scroll-area` (`ScrollArea`) | `@ui-sdk/react/scroll-area` | `.thin-scroll` in `apps/studio/src/styles/index.css` | Unified thin scrollbar track and interaction states |
| `./meter` (`Meter`) | `@ui-sdk/react/meter` | Hand-written percentage divs (128 MB sample storage bar, input level bar, step velocity bar) | Built-in `aria-valuemin/max/now` and segmented tick styling |
| `./separator` (`Separator`) | `@ui-sdk/react/separator` | Scattered `border-l` / `h-4 w-px` | Unified horizontal/vertical engineering thin dividers |
| `./shortcuts` (`ShortcutsProvider`, `useShortcut`) | `@ui-sdk/react/shortcuts` | `apps/studio/src/components/shell/use-global-shortcuts.ts` | The SDK uniformly handles input-field suppression, overlay scope isolation and shortcut registration |

### 2.3 Hardware instrument extension controls (4 new exports, built on top of `@ui-sdk/react` capabilities)

| New export | Purpose | Interaction and visual spec |
| :--- | :--- | :--- |
| `./knob` (`Knob`) | Rotary synth parameters such as frequency/resonance/drive/pan/detune | Supports vertical pointer dragging (270° travel), mouse-wheel nudging, `Shift` 0.1x fine adjustment, double-click to reset to default; outer SVG tick arc + pointer line + untruncated parameter label and `--font-num` readout |
| `./fader` (`Fader`) | Sound ADSR envelope, channel level, effect send faders | Wraps `@ui-sdk/react/slider` (vertical/horizontal), adding a recessed track, tick scale, solid fader cap and `Shift` fine adjustment |
| `./instrument-section` (`InstrumentSection`) | Workbench panel container that replaces `ModuleCard` | 1px `border-te-ink/15` + soft top inner highlight; numbered badge on the left (`01` / `02`) + title + action slot on the right; integrates `Collapsible` |
| `./status-pill` (`StatusPill`) | Pill for connection status, channel alerts and MIDI conflict hints | Compact pill that shows the core status (in Chinese); clicking opens detailed diagnostics and one-click fixes via `@ep133/ui/popover` |

---

## 3. File-by-file retirement list for drift and legacy code

### 3.1 Code that bypasses `@ep133/ui` and bare form elements

| File path | Current violation | Phase 0 migration target |
| :--- | :--- | :--- |
| `apps/studio/src/components/ui/hover-tip.tsx` | `import { ... } from "@ui-sdk/react/tooltip"` | Import from `@ep133/ui/tooltip` instead |
| `apps/studio/src/components/ui/term-tip.tsx` | `import { ... } from "@ui-sdk/react/popover"` + hand-written `useState` pin | Import from `@ep133/ui/popover` instead and simplify the controlled logic |
| `apps/studio/src/components/ui/toast.tsx` | `import { ... } from "@ui-sdk/react/toast"` | Import from `@ep133/ui/toast` instead |
| `apps/studio/src/components/beat/StepGrid.tsx` | `import { ... } from "@ui-sdk/react/popover"` + native `<button>` step cells | Popover imported from `@ep133/ui/popover` instead; step actions and velocity picker use `@ep133/ui` components |
| `apps/studio/src/components/shell/RemoteMcpDrawer.tsx` | Bare `<input type="url">` on line 178 | Replace with `@ep133/ui/input` `<Input type="url" />` |
| `apps/studio/src/components/shell/SampleBankDrawer.tsx` | Bare `<input type="search">` on line 327 | Replace with `@ep133/ui/input` `<Input type="search" />` |
| `apps/studio/src/components/sounds/SampleLibrary.tsx` | Bare `<input type="file">` on line 642 | Replace with `@ep133/ui/file-input` `<FileInput />` |
| `apps/studio/src/components/sounds/SampleTab.tsx` | Bare `<input type="file">` on line 205 | Replace with `@ep133/ui/file-input` `<FileInput />` |
| `apps/studio/src/components/device/OfficialArchiveReviewCard.tsx` | Bare `<input type="file">` on line 114 | Replace with `@ep133/ui/file-input` `<FileInput />` |
| `apps/studio/src/components/shell/use-global-shortcuts.ts` | Hand-written `window.addEventListener("keydown")` + `isEditableTarget` | Migrate to `@ep133/ui/shortcuts` |
| `apps/studio/src/components/sounds/use-confirm-action.ts` | Hand-written timer-based second confirmation | Route dangerous hardware writes through `@ep133/ui/dialog` (`AlertDialog`); where the light-confirmation mode is kept, wrap it only as a visual state |
| `apps/studio/src/components/beat/Ep133Unit.tsx` & `apps/site/src/components/HeroEp133Unit.tsx` | Two parallel 1,100-line real-device components + many bare `<button>`s | Merge into `@ep133/hardware` `<Ep133Unit />`, with physical keycaps uniformly using `<Ep133Keycap />` / `<Ep133Pad />` |

### 3.2 Legacy CSS file retirement and Tailwind v4 migration list (2,640 lines → minimal entry point)

| Original CSS file | Lines | Disposition |
| :--- | :---: | :--- |
| `apps/studio/src/styles/ep133-panel.css` | 713 | **Delete**: all rules become Tailwind v4 utility classes as part of the `@ep133/hardware` refactor |
| `apps/site/src/styles/ep133.css` | 252 | **Delete**: the website home page reuses `@ep133/hardware` directly |
| `apps/studio/src/styles/beat.css` | 326 | **Delete**: migrate into Tailwind classes inside components such as `StepGrid`, `PatternList`, `ScoreView` |
| `apps/studio/src/styles/song.css` | 301 | **Delete**: migrate into Tailwind classes inside the `SongArranger` and `SongExportPanel` components |
| `packages/hardware/src/ep133.css` | 853 | **Break down and slim down (target < 60 lines or inline)**: layout, shell and buttons all move to Tailwind v4; keep only a very small number of rules that cannot be expressed as utilities, such as SVG segment-display shadows/masks; delete `@keyframes ko-svg-flash` and `@keyframes ko-led-pulse` |
| `apps/studio/src/styles/index.css` | 92 | **Slim down (< 45 lines)**: keep only `@import "tailwindcss"`, `@import "@ep133/ui/tokens.css"`, the dot-grid background and viewport container rules; remove the duplicate `@theme` and `@keyframes np-stripe` |
| `apps/site/src/app/globals.css` | 57 | **Slim down (< 30 lines)**: remove the duplicate `@theme` and `.ep-grille` |

---

## 4. `motion/react` animation system spec

Introduce `motion` uniformly across `packages/ui`, `packages/hardware`, `apps/studio` and `apps/site`, with `@ep133/ui/motion` exporting the site-wide physics curves. Hand-writing scattered `@keyframes` or inconsistent `duration` values inside individual components is strictly forbidden.

### 4.1 Unified animation presets (`@ep133/ui/motion`)

```ts
// packages/ui/src/motion.ts planned exports
export { AnimatePresence, MotionConfig, motion } from "motion/react";

export const SPRING_KEYCAP = {
  type: "spring" as const,
  stiffness: 680,
  damping: 32,
  mass: 0.6,
};

export const SPRING_INDICATOR = {
  type: "spring" as const,
  stiffness: 500,
  damping: 36,
};

export const SPRING_OVERLAY = {
  type: "spring" as const,
  stiffness: 420,
  damping: 34,
};

export const TACTILE_PRESS = {
  y: 1.5,
  scale: 0.985,
};
```

### 4.2 Use cases and performance red lines

| Use case | Motion implementation | Performance constraint |
| :--- | :--- | :--- |
| **Real-device keycap and pad presses** | `motion.button` + `whileTap={TACTILE_PRESS}` + `transition={SPRING_KEYCAP}`; keyboard triggers drive `animate` in sync | Change only `transform`, zero reflow |
| **Topbar / workbench Tab / SegmentedControl** | `motion.span layoutId="..."` + `transition={SPRING_INDICATOR}` | `layoutId` unique within a group, to prevent indicators flying across views by mistake |
| **Drawer / Popover / Tooltip / Dialog / Toast** | Light, brisk scale/translate transitions driven by `@ui-sdk/react` state together with `AnimatePresence` | Supports `<MotionConfig reducedMotion="user">` |
| **NowPlayingBar progress stripes** | Use `motion.div` to replace the former CSS `@keyframes np-stripe` (`animate={{ backgroundPositionX: ["0px", "16px"] }}`) | Runs only during playback; the animation is unmounted immediately when playback stops |
| **High-frequency audio paths (60fps red line)** | StepGrid playhead highlight, Ep133Screen 4-color VU bars, SoundDesigner waveform/FFT Canvas | **Do not** attach `motion` layout animations to high-frequency-refreshing step cells or VU segments; keep using direct Canvas drawing or SVG attribute updates |
