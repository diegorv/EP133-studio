# EP-133 Interactive Tutorial and AI–Hardware Integration Technical Design

> **Upstream document.** Translated from a document written for [EP-133 Studio](https://github.com/Loosand/EP133-studio) by Loosand, and kept here as a record of its design. It describes upstream's plans, not this fork's, and some paths and links it names (such as `apps/site` and the Vercel deploy workflow) no longer exist in this repository.

> [中文](../../architecture/INTERACTIVE_TUTORIAL_DESIGN.md) | **English** | [Português (Brasil)](../../pt-BR/architecture/INTERACTIVE_TUTORIAL_DESIGN.md)

- Document date: 2026-11-29
- Related architecture: [WEB_FIRST_ARCHITECTURE.md](./WEB_FIRST_ARCHITECTURE.md) · [OFFICIAL_TUTORIAL_MODULE_ARCHITECTURE.md](./OFFICIAL_TUTORIAL_MODULE_ARCHITECTURE.md)
- Target modules: `packages/hardware/`, `apps/studio/` (Tutorials / AI Coach)

> **Module split note (2026-11-30)**: The architecture of the pure tutorial module, "1:1 official tutorial + left-side real-device sync", which does not depend on the AI Coach or Remote MCP, has been documented separately in [OFFICIAL_TUTORIAL_MODULE_ARCHITECTURE.md](./OFFICIAL_TUTORIAL_MODULE_ARCHITECTURE.md). This document keeps the early integration concept that combined tutorials with the web AI Coach (BYOK) and tool action cards, as a reference for when the AI track is resumed later.

---

## 1. Design Goals and Core Technical Choices

The EP-133 K.O. II has minimal panel silkscreen labeling, and many core operations depend on key combinations (e.g. `SHIFT + SOUND`, `SHIFT + ERASE`) and knob switching. Plain-text or illustrated manuals force users to keep cross-referencing between the text and the device, which makes learning high-friction. This design aims to connect tutorial guidance, AI Coach conversations and the 1:1 virtual hardware panel in [packages/hardware/](../../../packages/hardware/), and to support connecting real hardware to close the operation loop.

For the core implementation path, the following two key technical choices are made:

1. **Interaction surface: bind directly to the `packages/hardware` 1:1 live DOM panel, rather than overlaying coordinate hotspots on a static image**
   - Transparent percentage-based hotspots overlaid on a static image can only light up passively; the screen image is frozen, it cannot make sound, and it is hard to distinguish the semantics of an action.
   - `packages/hardware` already implements the full set of 1:1 hardware controls and a programmable Super Segment screen with React + CSS, and already supports group selection, pad selection, note triggering and bidirectional MIDI Clock BPM sync with the real device. Binding tutorials and AI highlights directly to the real control components delivers, all at once, **distinct key-action types, expected-screen-state preview, dual-mode sound (real device / browser) and real-device verification of completed steps**.

2. **Text parsing: deterministic front-end Markdown control parsing, rather than forcing the model to output custom syntax**
   - Neither static Markdown tutorials nor the AI Coach's streaming SSE output require the model to emit proprietary XML tags or custom template syntax.
   - At render time, the front end uses purely deterministic regular expressions and a bilingual alias table to scan the body text for mentioned keys, knobs, pad ranges and key combinations, automatically turning them into interactive inline chips, with support for "click for persistent highlight / step-row hover sync / auto-preview on new reply". This decoupled approach is model-agnostic, streaming output never produces half-formed malformed tags, and tutorial articles and AI conversations can share the same rendering engine.

---

## 2. Overall Integration Architecture

```mermaid
flowchart LR
  SRC["Static interactive lessons / web AI coach streaming Markdown"] --> PARSE["Layer 2: deterministic text-parsing pipeline\n(Chinese/English aliases + key-combo/action-intent recognition)"]
  PARSE --> UI["Lesson cards / chat bubbles\n(inline key chips · hover step rows · AI action cards)"]
  UI -- "hover / click" --> HW["Layer 3: packages/hardware live panel\naction-semantic highlights (Hold/Press/Turn) + expected screen preview + floating pill"]
  HW -- "click virtual pad / action card" --> TR["StudioTransport (Web MIDI / local server)"]
  TR -- "two-way feedback from the hardware" --> VERIFY["Layer 4: hardware action verifier\n(notes / group / pad selection / BPM auto-checked off)"]
  VERIFY --> UI
```

---

## 3. Four-Layer Core Design

### 3.1 Layer 1: Hardware Control Semantic Registry (bound to real components)
Register a normalized `HardwareControlId` and a **Chinese–English bilingual alias table** for each physical control directly in `packages/hardware`, serving as the single source of truth for both tutorial rendering and AI conversation parsing:
- **Function and mode keys**: `SHIFT` (aliases: `偏移`, `shift`), `MAIN` (`主界面`), `SOUND` (`音色`), `RECORD` (`录音`), `PLAY` (`播放`), `TEMPO` (`速度`), `ERASE` (`擦除`), `SAMPLE` (`采样`), `FX` (`效果器`), `COMMIT` (`提交`), `MINUS` (`-`, `减号`), `PLUS` (`+`, `加号`), `GROUP_A..D` (`GROUP A..D`, `A组..D组`), `TIMING`, `OUTPUT`, etc.
- **Knobs and fader**: `KNOB_X` (`BPM`, `X`, `橙色旋钮`), `KNOB_Y` (`METRONOME`, `Y`, `灰色旋钮`), `VOLUME` (`音量`), `FADER` (`推子`, `FADER-SLIDER`).
- **12 pads**: `PAD_DOT` (`.`), `PAD_0` (`0`), `PAD_ENTER` (`ENTER`), `PAD_1`..`PAD_9` (range expansion supported, e.g. `PAD 1-9` / `1-9`), plus mapping to specific pads such as `A.` / `C1` based on the current group context.
- **Screen and physical connector areas**: `SCREEN` (Super Segment screen), `USB`, `MIDI_IN`, `MIDI_OUT`, `SYNC_IN`, `SYNC_OUT`, `AUDIO_IN`, `AUDIO_OUT`.

### 3.2 Layer 2: Deterministic Markdown Parsing and Trigger Pipeline
The front end performs recognition and binding entirely client-side in three steps: `annotateHardwareControls` → `MarkdownControlRenderer` → `resolveHardwareActions`:
1. **Safe-scan protection**: during body-text scanning, `annotateHardwareControls(text, locale)` skips non-prose regions such as fenced code blocks (```` ``` ````), inline code (`` `...` ``) and Markdown links (`[...](...)`), so code snippets are not misrecognized.
2. **Mixed Chinese–English and action intent recognition**:
   - Supports standard English key names, key-combination connectors (`+`, `&`, `/`, `,`, `和`) and Chinese aliases (e.g. `按住 SHIFT + SOUND`, `拧动 橙色旋钮`, `敲击 PAD 1-4`);
   - Infers `ControlActionIntent` automatically from the preceding verb: `按住` / `hold` → `'hold'`; `旋转` / `拧` / `turn` → `'turn'`; any other tap or the default → `'press'`.
3. **Three kinds of sync triggers**:
   - **Inline key chip click**: once ≥1 control is matched, it renders as an orange monospace clickable chip (hover shows a dashed underline and a tooltip); clicking it keeps the corresponding single key or key combination highlighted until it is toggled again or closed;
   - **Tutorial/AI step-row hover**: when rendering a structured step list, `onMouseEnter` / `onMouseLeave` are bound to each step; moving the mouse over a step automatically lights up all controls associated with that step plus the expected-screen hint, and restores the previous state when the mouse leaves;
   - **5-second auto-preview on new AI reply**: after a complete AI reply is received, the core controls mentioned in the reply are automatically lit as a preview for 5 seconds and cleared on timeout; if the user manually clicks a chip or the panel during that time, the clear timer is cancelled automatically.

### 3.3 Layer 3: Action-Semantic Highlighting + Virtual Screen Expected Preview
Add lightweight state styles to `packages/hardware/src/ep133.css` and the panel components to solve the problem of key combinations where users "can't tell how to press them, and don't know what the screen should turn into" (without dimming the unselected areas of the device body):
- **Visual distinction between four highlight states**:
  - `press`: prominent pulsing orange border + expanding ripple ring (prompts a click/tap);
  - `hold`: solid locked highlight frame + small `HOLD` corner badge (in key combinations, clearly distinguishes keys that must be held down from keys that are tapped);
  - `turn`: rotating arc animation around the knob's outer ring (prompts turning to adjust a parameter);
  - `verified`: completion flash feedback once the real-device action is matched (coexists harmoniously with the existing blue real-device selected state `.device-selected`).
- **Bottom guidance pill bar**: while any control is highlighted, a floating pill hint bar pops up at the bottom of the panel (e.g. `HOLD SHIFT + PRESS SOUND`), showing the currently highlighted combination and supporting one-click clearing.
- **Super Segment screen "expected preview" overlay**:
  - When the user hovers a tutorial step or clicks a tutorial chip, the left-side `Ep133Screen` can switch into a **tutorial preview state** (with `PREVIEW` marked in the corner, showing the expected display after that step is completed, e.g. system setting `111`, project `P.09`, mode `SND`); when the preview ends it immediately returns to the live real-device or workbench display, without polluting the actual state.

### 3.4 Layer 4: Real-Device Bidirectional Loop and Executable Action Cards
Building on the existing `StudioTransport` bidirectional events (`device_pad_hit`, `device_selection`, `device_transport`) and command interface, form a complete real-device loop:
1. **Interactive tutorial step verifier (Hardware Verification)**:
   - Tutorial steps can declare `verify` rules:
     - `{ kind: "select_group", group: "A" }` → listens for group A being selected on the real device and automatically ticks the step as complete;
     - `{ kind: "select_pad", pad: "C." }` → listens for `C.` being selected on the real device and passes the step automatically;
     - `{ kind: "hit_pad", pad: "A.", count: 4 }` → the step passes once the user hits the kick 4 times in a row on the real device on their desk;
     - `{ kind: "bpm_target", min: 90, max: 96 }` → listens for `device_transport.bpm` to fall within the target range and passes the step.
   - **No-device fallback**: when no physical device is connected, clicking the corresponding key/pad directly on the left-side 1:1 virtual panel also triggers tutorial verification, with sound produced by the browser synthesizer.
2. **Safe action cards inside AI replies (Action Chips)**:
   - Beyond highlighting keys to show the way, the web AI Coach can use Tool Calling (semantically isomorphic with the existing MCP tool set) to attach executable action buttons at the bottom of a reply:
     - Read-only/audition actions (executed directly): e.g. `▶ 在机器上试听这段 4 小节节奏` ("Audition this 4-bar beat on the machine"), `🔍 打开 Device 视图检查 Pad` ("Open the Device view to inspect pads");
     - Hardware-write actions (must be confirmed a second time): e.g. `⚙ 一键把 D. 设为 ch5 并开启 key 模式` ("One click to set D. to ch5 and enable key mode").

---

## 4. Draft Core TypeScript Data Contracts

The following core contract types can be shared between `packages/hardware` and `apps/studio`:

```ts
export type HardwareControlId =
  | "SHIFT" | "MAIN" | "SOUND" | "RECORD" | "PLAY" | "TEMPO"
  | "ERASE" | "SAMPLE" | "FX" | "COMMIT" | "KEYS" | "FADER"
  | "GROUP_A" | "GROUP_B" | "GROUP_C" | "GROUP_D"
  | "KNOB_X" | "KNOB_Y" | "VOLUME" | "MINUS" | "PLUS" | "FADER_SLIDER"
  | "PAD_DOT" | "PAD_0" | "PAD_ENTER"
  | "PAD_1" | "PAD_2" | "PAD_3" | "PAD_4" | "PAD_5" | "PAD_6" | "PAD_7" | "PAD_8" | "PAD_9"
  | "SCREEN" | "USB" | "MIDI_IN" | "MIDI_OUT";

export type ControlActionIntent = "press" | "hold" | "turn" | "verified";

export interface ControlHighlight {
  id: HardwareControlId;
  intent: ControlActionIntent;
  label?: string;
}

export interface ScreenPreviewHint {
  mainText?: string;       // e.g. "111" / "SND" / "P.09"
  activeMode?: "SOUND" | "MAIN" | "TEMPO" | "FX" | "KEYS" | null;
  caption?: string;        // one sentence describing what should appear on screen
}

export type TutorialVerification =
  | { kind: "manual" }
  | { kind: "select_group"; group: "A" | "B" | "C" | "D" }
  | { kind: "select_pad"; pad: string }
  | { kind: "hit_pad"; pad?: string; count: number }
  | { kind: "bpm_target"; min: number; max: number };

export interface TutorialStep {
  id: string;
  title: string;
  markdown: string;
  controls: ControlHighlight[];
  screenPreview?: ScreenPreviewHint;
  verify: TutorialVerification;
}
```

---

## 5. Phased Implementation Roadmap and Acceptance Criteria (T1–T4)

| Phase | Deliverables | Acceptance gate |
| :--- | :--- | :--- |
| **T1: Control registry and highlight state layer** | Build the `HARDWARE_CONTROLS` Chinese–English alias table in `packages/hardware`; wire `highlightIntent` (`press` / `hold` / `turn` / `verified`) and the bottom guidance pill into every key/knob/pad; support the `Ep133Screen` tutorial preview overlay | The panel on its own can be controlled independently with multiple keys highlighted at once; animations and the blue real-device selected state (`.device-selected`) neither obscure nor conflict with each other |
| **T2: Deterministic parsing pipeline and text–panel sync** | Implement `annotateHardwareControls` + `resolveHardwareActions` + `MarkdownControlRenderer`; add `onMouseEnter/Leave` sync and the 5-second auto-preview timer to the tutorial step list | Vitest unit tests cover English/Chinese aliases, key combinations (`SHIFT + SOUND`), ranges (`PAD 1-9`) and code-block masking (uppercase text inside code blocks is not misparsed) |
| **T3: Real/virtual dual-mode tutorial verification engine** | Refactor and extend the existing 5-lesson beginner curriculum: add real-device guided lessons (e.g. "connect USB → back up → set channel in system setting 111 → split pads to play chords → turn FX reverb"), and connect the real-device feedback from `usePadsStore` / `useDeviceStore` for automatic step completion | With a real device plugged in, pressing the specified group/pad completes the step in real time and advances to the next one automatically; without hardware connected, clicking the virtual panel also walks through the entire flow |
| **T4: Web AI Coach and action chips** | Add the in-browser AI Coach chat sidebar (BYOK); streaming replies automatically go through the T2 highlight pipeline, and audition / edit-pad / inspect-notation actions are wrapped as safe action cards with confirmation that call `StudioTransport` | When an operation question is asked in the chat, keys light up automatically to guide the user as soon as the streaming answer finishes; chip-click highlights do not drift; there is an explicit confirmation before any device-write action is executed |
