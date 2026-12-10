# EP-133 1:1 Official Interactive Tutorial Module Architecture Plan

> **Upstream document.** Translated from a document written for [EP-133 Studio](https://github.com/Loosand/EP133-studio) by Loosand, and kept here as a record of its design. It describes upstream's plans, not this fork's, and some paths and links it names (such as `apps/site` and the Vercel deploy workflow) no longer exist in this repository.

> [中文](../../architecture/OFFICIAL_TUTORIAL_MODULE_ARCHITECTURE.md) | **English** | [Português (Brasil)](../../pt-BR/architecture/OFFICIAL_TUTORIAL_MODULE_ARCHITECTURE.md)

- Document date: 2026-11-30
- Document status: P0–P3 core implementation complete (integrated after the low-level primitives from `STUDIO_UI_REDESIGN_PLAN.md` were merged; P4 pending future extension)
- Applicable modules: `packages/ui/`, `packages/hardware/`, `apps/studio/`, `docs/.local/ep133-reference/`
- Related documents: [DESIGN.md](../../../DESIGN.md) · [STUDIO_UI_REDESIGN_PLAN.md](./STUDIO_UI_REDESIGN_PLAN.md) · [WEB_FIRST_ARCHITECTURE.md](./WEB_FIRST_ARCHITECTURE.md) · [INTERACTIVE_TUTORIAL_DESIGN.md](./INTERACTIVE_TUTORIAL_DESIGN.md)

---

In the early stages of learning to arrange on the EP-133 K.O. II, if LLM chat or Remote MCP is coupled into the teaching flow, learners find it hard to tell whether a problem lies in "the arrangement concept itself" or in "key presses and device sync". For this reason, exploration of AI-coach and external-Agent interactions is paused for now, and priority goes to building a pure tutorial module with zero external dependencies.

The repository already has four reusable foundational inputs: the 1:1 interactive panel and Super Segment screen component in `packages/hardware`; `BrowserSynth` with 222 CC0-1.0 / MIT-licensed samples; the bidirectional Web MIDI state-feedback path of `StudioTransport`; and a locally crawled and organized mirror of the official EP-133 OS 2.5 guide (`catalog.json` contains 89 bilingual Chinese/English documents and 448 images).

This plan organizes the inputs above into a standalone `learn` view in the left sidebar of `apps/studio` (left half of the screen: 1:1 real-device panel; right half: official tutorial workbench), and presents all 89 tutorials through a **"four-stage rule compilation pipeline + Sparse Overlay"**: the generic rules ensure the entire library renders with a uniform layout and linkage behavior with zero manual configuration, while the sparse overlay is responsible only for incremental capabilities that cannot be derived from the static source text, such as audio demos, expected-screen previews and real-device verification. This document fixes the architectural principles, rule system, core contracts, protocol boundaries and evolution milestones; volatile details such as visual animation and copy tweaks are left to be decided when each phase is implemented.

---

## 1. Stable Architectural Principles

1. **Pure tutorial runs standalone**: the `learn` view does not depend on an LLM, BYOK keys, the Cloudflare Relay or any cloud inference endpoint. Document compilation, control parsing, audio demos and real-device verification all happen locally in the browser.
2. **Fixed 50/50 two-column contract isolation**: on desktop, the left half of the screen always hosts `Ep133Unit` (the hardware visual carrier and audio trigger entry point), and the right half hosts `TutorialWorkbench` (official tutorial, step challenges and status bar). The two sides interact only through the state contract of `useLearnStore`, and never query or rewrite each other's internal DOM.
3. **Rule engine covers the whole library; sparse overlay is layered on demand**: all 89 official tutorials go through the same set of front-end compilation rules, which automatically handle pagination, step breakdown, keycap highlighting and reverse chapter lookup; only "expected screen readouts", "listening comparison demos", "beginner arrangement catch-up lessons" and "real-device pass rules" are mounted as sparse `ChapterOverlay` entries on high-traffic chapters. No standalone components hardcoded by page number.
4. **Read-only source text and copyright isolation**: `docs/.local/ep133-reference/` stays read-only and listed in `.gitignore`; it does not enter the Git repository and is not shipped with the `apps/studio/dist` static build output. Local development and preview read it on demand through the `/__local-guide/` middleware in `apps/studio/vite.config.ts`; when that directory is unavailable, the workbench automatically falls back to the built-in `GuideDrawer` or to the later original foundational course.
5. **Three-track fallback: real device / virtual panel / manual check-off**: for state that the EP-133 hardware itself reports over USB MIDI / SysEx (switching project, selecting group, changing sample, hitting pads, playback and BPM), the system verifies automatically; for function keys or internal private device state the hardware does not report, it supports practicing on the virtual panel on the left as well as confirming by a manual click, so the learning flow never blocks in any environment.
6. **Site-wide design system and zero-fork constraint**: all tutorial UI, the `@ep133/hardware` guide ring (`CoachRing`) and the LCD preview (`ScreenPreviewOverlay`) must uniformly follow [DESIGN.md](../../../DESIGN.md) and [STUDIO_UI_REDESIGN_PLAN.md](./STUDIO_UI_REDESIGN_PLAN.md) §5.2–5.3:
   - Styling always uses the `@theme` semantic classes from `packages/ui/src/tokens.css` (`bg-te-plate`, `text-te-ink`, `border-line`, `font-num`, `font-mono`); creating component-level `.css` / `@keyframes` is forbidden, as are Tailwind arbitrary values (`bg-[#...]` / `shadow-[...]`), static inline `style={{}}`, and `dark:` branches;
   - Interactive controls directly reuse the closed `@ep133/ui` primitives (`SegmentedControl`, `Collapsible`, `StatusPill`, `Button`, `Toggle`, `Input`, `KeycapBadge`, `ComboDiagram`, `CoachRing`); importing `@ui-sdk/react` directly in `apps/studio` or extending private variants is strictly forbidden;
   - The tutorial content area uses `InstrumentSection variant="flush"` and `1px` engineering lines as dividers, eliminating nested shadow cards and glow halos, keeps TE signal orange at ≤ 8% of the surface, and all animation uses the `@ep133/ui/motion` preset curves and respects `prefers-reduced-motion`.

---

## 2. Core System: One Set of Rules to Present All 89 Official Tutorials

A structural scan of all 89 Chinese and English documents in the local mirror `docs/.local/ep133-reference/` reveals two stable patterns:

1. **Structural reducibility**: based on the parent/child relationships in `catalog.json`, the numbering pattern of second-level headings (`##`) and the presence of tables, all 89 documents in the library can be sorted, with nothing left out, into **5 page archetypes** (`7 + 16 + 35 + 5 + 26 = 89`).
2. **Control terms converge tightly and are isomorphic across Chinese and English**: the backticked terms in the Chinese and English body text across the library correspond exactly, 24 in total, of which 22 map directly to physical hardware controls — `SHIFT` (82 occurrences), `+` (77), `−` (60), `X` (35), `Y` (33), `PLAY` (33), `MAIN` (30), `RECORD` (30), `ERASE` (28), `ENTER` (23), `SOUND` (18), `D` (17), `KEYS` (16), `A` (14), `SAMPLE` (14), `FX` (13), `C` (11), `TIMING` (11), `TEMPO` (11), `FADER` (10), `B` (9), `CHOP` (3); the remaining two, `FMT` (1) and `TE032AS001` (1), are non-control identifiers.

Building on these two patterns, the tutorial rendering engine uses a four-stage deterministic compilation pipeline that compiles any read-only Markdown document into a uniform intermediate representation, `TutorialDocument`, which is then handed to a single renderer:

```mermaid
flowchart LR
  RAW["Read-only source data (catalog.json + 89 MD pages)"] --> S1["Stage 1: document normalization (Markdown -> TutorialDocument IR)"]
  S1 --> S2["Stage 2: 5 archetype classification rules (automatic template choice)"]
  S2 --> S3["Stage 3: key and verb-intent rules (auto-generated highlights)"]
  S3 --> S4["Stage 4: sparse overlay merge (screen previews / demos / primers / verification)"]
  S4 --> RENDER["Unified TutorialRenderer + useLearnStore"]
  RENDER <-- "forward highlight / reverse chapter lookup" --> HW["Left-side Ep133HardwareUnit + Ep133Screen"]
  RENDER -- "trigger demo" --> AUDIO["BrowserSynth / StudioTransport"]
  VERIFY["VerifyEngine (realtimeBus / pads / device)"] -- "pass state" --> RENDER
```

### 2.1 Stage 1: Document Normalization (Markdown → `TutorialDocument` IR)

After reading the raw Markdown, the parser performs three normalization steps so that the downstream rules are decoupled from the language version:
- Strip the static mirror navigation lines at the top/bottom of each page (such as `[English](...)`, `[教程目录](...)`, `[官方页面](...)`); the workbench's top bar/bottom bar provides language switching and source links uniformly instead;
- Split the body by second-level `##` headings into `introBlocks` (intro area) and an ordered `sections[]` (array of sections), while extracting each section's original number (if present, e.g. `## 1.`, `## 12.`) and anchor;
- Rewrite image relative paths (`../../../assets/...`) uniformly to `/__local-guide/assets/...`.

### 2.2 Stage 2: 5 Automatic Page-Archetype Rules (Covering All 89 Documents)

The compiler runs `R1` through `R5` in priority order and assigns each document a single `PageArchetype`, with no need for per-document hand-written routes or page components:

| Priority | Archetype (`PageArchetype`) | Matching condition (fully deterministic) | Documents matched and typical chapters | Uniform presentation and default interaction |
| :--- | :--- | :--- | :--- | :--- |
| **R1** | `hub` (chapter navigation page) | The `catalog` entry has children (`children.length > 0`) and the body has `sections.length <= 2` | **7 docs**: `3`, `4`, `7`, `8`, `9`, `10`, `12` | Grid of sub-section cards + intro text + progress overview of all sections in the chapter |
| **R2** | `step-flow` (step-by-step hands-on page) | Has `>= 2` sections starting with a numbered `## <number>.` heading | **16 docs**: `7.1` (16 steps), `7.2` (19 steps), `12.1`–`12.11`, `1.1`, `2`, `product-page` | Automatically provides a "Steps / Full Page" toggle (单步闯关 / 整页长文), a step-number pill progress bar, previous/next step buttons and a per-step verification bar |
| **R3** | `table-ref` (parameter quick-reference table page) | The body contains a Markdown pipe table (`\| --- \|`) | **5 docs**: `14`, `14.1`, `14.2`, `14.4`, `14.5` | Searchable table with instant keyword filtering; in the `14.2` MIDI note mapping, clicking a row directly auditions the corresponding Pad |
| **R4** | `topic-cards` (feature topic card page) | Has `>= 2` non-numbered `##` sections | **35 docs**: `8.1`–`8.4`, `9.1`–`9.7`, `10.1`–`10.5`, `11`–`11.9`, `1`, `5`, `6`, `16`, etc. | Each `##` renders as a standalone hoverable/clickable topic action card; hovering over a card lights up the corresponding controls on the left in sync |
| **R5** | `simple-note` (single-topic deep-dive page) | Remaining short documents that do not match R1–R4 | **26 docs**: `3.1`, `4.1`–`4.8`, `6.1`–`6.2`, `8.2.1`–`8.2.6`, `11.9.1`, `15`, etc. | Single-page deep-dive card; entering the page automatically lights up the core controls and key combos mentioned on that page |

When the official site later adds sections or revises text, as long as the Markdown still follows the structural conventions above, new documents automatically fall into the matching template via `R1`–`R5`, with no corresponding front-end code changes required.

### 2.3 Stage 3: Control and Action-Intent Extraction Rules

For the text of each `TutorialSection`, the compiler runs three pure front-end rules to generate default highlights and inline clickable keycaps:
1. **Control dictionary allowlist**: recognize standard backticked control names (the 22 high-frequency physical keys above, `1–9` / `.` / `0` / `ENTER`, and, in the Chinese locale, `推子`, `打击垫`, `橙色旋钮`, `灰色旋钮`), while explicitly skipping code blocks and non-control text such as `FMT` and `TE032AS001`, to avoid false highlights.
2. **Preceding-verb intent classification**: scan the Chinese or English verb immediately before a control to determine its `ControlActionIntent`:
   - Matches `按住` / `同时按住` / `长按` / `hold` → `"hold"`;
   - Matches `转动` / `旋转` / `拧` / `turn` → `"turn"`;
   - Matches `推高` / `推拉` / `滑动` / `slide` / `fader` → `"slide"`;
   - Any other tap, hit or default case → `"press"`.
3. **Clause-level combo grouping**: multiple controls within the same clause joined by `+`, `／`, `和`, `再按`, `并按`, `后转动` or `and` are automatically aggregated into a single combo action (for example `按住 MAIN + 点按 PAD 6`) and shown together in the guide pill bar at the bottom of the left panel.

### 2.4 Stage 4: Sparse Overlay and Reverse Chapter Lookup

Stages 1–3 are responsible for the structure, keycaps and basic key highlighting of 100% of pages; Stage 4 layers enhancement metadata on demand only where it "cannot be derived directly from the source text":
- **When to write an Overlay**: when you need to inject an expected readout into the small Super Segment screen on the left (`screenPreview`), provide a rhythm/Swing sound comparison (`demos`), add beginner-level music theory or terminology (`theoryNote`), hook up a USB real-device pass condition (`verify`), or, for a few sentences, correct how a range is expanded (`controlsOverride`, e.g. narrowing "press one of the pads 1–9" (「按 1–9 中的一枚打击垫」) to a default highlight of `PAD_6`).
- **Default degradation**: for chapters without a configured `ChapterOverlay`, Stage 4 simply passes through the Stage 1–3 output; it raises no missing-data error and does not affect reading or key highlighting.
- **Reverse linkage rule (left panel → right tutorial)**: maintain a static `CONTROL_TO_CHAPTER_MAP` (mapping `HardwareControlId` to the corresponding official `chapterId`). With "Inspect Key → Chapter" (「点左侧按键查章节」) turned on, tapping any control on the left switches the document on the right directly.

---

## 3. Core Stable Data Contracts

The following contracts are shared between `packages/hardware` and `apps/studio/src/domain/learn/` and form the single interface boundary between the compiler, the state store and the hardware panel:

```ts
export type HardwareControlId =
  | "OUTPUT" | "INPUT" | "SYNC" | "MIDI" | "USB"
  | "VOLUME" | "SOUND" | "MAIN" | "TEMPO" | "KNOB_X" | "KNOB_Y"
  | "KEYS" | "FADER" | "FADER_SLIDER" | "SHIFT"
  | "GROUP_A" | "GROUP_B" | "GROUP_C" | "GROUP_D"
  | "SAMPLE" | "TIMING" | "FX" | "ERASE" | "MINUS" | "PLUS" | "RECORD" | "PLAY"
  | "PAD_DOT" | "PAD_0" | "PAD_ENTER"
  | "PAD_1" | "PAD_2" | "PAD_3" | "PAD_4" | "PAD_5" | "PAD_6" | "PAD_7" | "PAD_8" | "PAD_9";

export type ControlActionIntent = "press" | "hold" | "turn" | "slide" | "verified";

export interface ControlHighlight {
  id: HardwareControlId;
  intent: ControlActionIntent;
  label?: string;
}

export type PageArchetype = "hub" | "step-flow" | "table-ref" | "topic-cards" | "simple-note";

export interface ScreenPreviewOverlay {
  digits: string; // e.g. "P.06" | "014" | "1.1.1" | "LN.1" | "C-b" | "Cmt"
  activeMode?: "main" | "tempo" | "sound" | "fx" | "keys" | null;
  caption: string;
}

export interface AudioDemoSpec {
  id: string;
  label: string;
  bpm: number;
  swing?: number; // 50..75
  /** Reuses existing notation text, played via BrowserSynth / StudioTransport, lighting the left-side pads in sync */
  notationText: string;
}

export type VerificationRule =
  | { kind: "manual" }
  | { kind: "device_project"; min: number; max: number }
  | { kind: "device_group"; group: "A" | "B" | "C" | "D" }
  | { kind: "device_pad_selection"; pad: string }
  | { kind: "device_pad_sound_changed"; pad: string }
  | { kind: "device_pad_hit"; pad?: string; count: number; minVelocitySpread?: number }
  | { kind: "device_transport_bpm"; min: number; max: number; requirePlaying?: boolean }
  | { kind: "virtual_control_action"; controls: HardwareControlId[] };

export interface StepOverlay {
  /** Maps to the `## <stepNumber>.` heading anchor or section number in the official Markdown */
  stepAnchor: string;
  controlsOverride?: ControlHighlight[];
  screenPreview?: ScreenPreviewOverlay;
  theoryNote?: { title: string; body: string };
  demos?: AudioDemoSpec[];
  verify?: VerificationRule;
}

export interface ChapterOverlay {
  chapterId: string;
  steps?: StepOverlay[];
}

export interface TutorialSection {
  id: string;
  anchor: string;
  stepNumber: number | null;
  heading: string;
  rawMarkdown: string;
  controls: ControlHighlight[];
  screenPreview?: ScreenPreviewOverlay;
  theoryNote?: { title: string; body: string };
  demos?: AudioDemoSpec[];
  verify?: VerificationRule;
}

export interface TutorialDocument {
  id: string;
  archetype: PageArchetype;
  title: string;
  docPath: string;
  sourceUrl: string;
  introMarkdown: string;
  sections: TutorialSection[];
  children: GuideCatalogEntry[];
}

/** Single document-compilation entry point: combines Stages 1–4 into a standard TutorialDocument */
export function compileTutorialDocument(
  rawMarkdown: string,
  entry: GuideCatalogEntry,
  children: GuideCatalogEntry[],
  overlay?: ChapterOverlay,
): TutorialDocument;
```

---

## 4. EP-133 Real-Device Protocol Boundary and Verification Strategy

Based on the repository's existing [`types.ts`](../../../apps/studio/src/api/types.ts), [`pads-store.ts`](../../../apps/studio/src/stores/pads-store.ts) and [`device-store.ts`](../../../apps/studio/src/stores/device-store.ts), there is a clear boundary between the state the web app can sense directly over Web MIDI / SysEx and the actions the hardware does not report:

| Category | Specific hardware behavior | Protocol-level state / event source | Tutorial verification and interaction strategy |
| :--- | :--- | :--- | :--- |
| **Directly sensed** | Switching the current project (P1–P9) | `project` in `usePadsStore`, the `project` event and `openProject()` | In step 1 of 7.1 / 7.2, show the current project in real time; support switching to the empty project `P.06` in one click, or pass automatically when a switch into `6–9` is detected |
| **Directly sensed** | Selecting a group (A–D) or tapping a pad | The `device_pad_selection` event on `realtimeBus` | Listen to the `group` and `pad` fields and tick off the matching group/pad selection steps in real time |
| **Directly sensed** | Assigning or changing a pad's sample | The `device_pad_metadata` event and the `pads` command snapshot | **Indirect verification via result state**: pass when the target Pad's `sound` slot changes, and show its current name/number |
| **Directly sensed** | Hitting pads and playing velocity | `device_note` on `realtimeBus` (including `note` and `velocity`) | Used to auto-pass "hit the kick 4 times" and "12.1 velocity sensitivity test (compare the `velocity` difference between soft and hard hits)" |
| **Directly sensed** | Transport playback and BPM adjustment | `deviceTransport` in `useDeviceStore` (`playing`, `bpm`) | Used to verify steps that adjust the tempo range or start playback |
| **Directly sensed** | Live audio and how the filter sounds | USB Audio input monitoring in `LiveStripBar` | In chapters such as `11 效果器`, prompt the user to enable USB monitoring in the sidebar and watch filter changes on the spectrum |
| **Not reported** | Pressing function keys such as `SHIFT`, `SOUND`, `MAIN`, `TIMING`, `FX`, `RECORD`, `COMMIT` | The EP-133 hardware does not send modifier-key or mode-key press events over USB MIDI / SysEx | Do not detect the key press itself; instead **detect the subsequent result state**, or pass via a click on the virtual panel on the left + a manual "Mark Done" (「我已完成」) |
| **Not reported** | Step-writing notes on the device, switching length `LN.1`, committing a Scene | The device does not stream internal Pattern note changes to the computer at the moment of recording/committing | Keep practice-to-pass on the virtual panel on the left, and also allow a one-click manual check-off of the next step after operating the real device |

---

## 5. Code Module Boundaries and Impact Surface

| Module path | Current status | Target implementation | Isolation and compatibility boundary |
| :--- | :--- | :--- | :--- |
| [`apps/studio/vite.config.ts`](../../../apps/studio/vite.config.ts) | Done (pure data layer, zero UI coupling) | Mounts the `/__local-guide/` dev/preview read-only local guide proxy middleware (`catalog.json` / `doc` / `assets`) | Has path-traversal protection; not part of the production build output |
| [`apps/studio/src/domain/learn/types.ts`](../../../apps/studio/src/domain/learn/types.ts) & [`guide-client.ts`](../../../apps/studio/src/domain/learn/guide-client.ts) | Done (pure data layer, zero UI coupling) | Defines the core contract types; provides local catalog validation, rewriting of relative image URLs, and async fetching of the manifest/body | Pure TypeScript contracts and fetch wrappers |
| [`apps/studio/src/domain/learn/control-registry.ts`](../../../apps/studio/src/domain/learn/control-registry.ts) | Done (pure data layer, zero UI coupling) | Maintains the Chinese/English alias table for the 40 physical controls, the preceding-verb intent dictionary and the `CONTROL_TO_CHAPTER_MAP` reverse chapter lookup map | Pure data and lookup functions, no React / DOM dependencies |
| [`apps/studio/src/domain/learn/compiler.ts`](../../../apps/studio/src/domain/learn/compiler.ts) | Done (pure data layer, zero UI coupling) | Implements `compileTutorialDocument` (Stage 1 IR splitting + Stage 2 five-archetype classification + Stage 3 control-highlight extraction + Stage 4 Overlay merge) | Passes unit tests against the real 89-document full library and validation of 1,040 image asset references |
| [`apps/studio/src/domain/learn/chapter-overlays.ts`](../../../apps/studio/src/domain/learn/chapter-overlays.ts) | Done for `7.1` / `7.2` and chapters `8–12` | Holds the sparse `ChapterOverlay` entries for high-traffic chapters (screen readouts, beginner music theory, A/B listening demos, `Verify` rules) | Declarative data mounting only; all demos are validated with `parsePatternNotation` |
| [`apps/studio/src/domain/learn/builtin-curriculum.ts`](../../../apps/studio/src/domain/learn/builtin-curriculum.ts) | Done (P4 original bilingual course) | Provides the 15-lesson original Chinese/English interactive course for public/Vercel deployments (covering all 5 archetypes, the 40 physical controls and the 48-key MIDI table) | Originally authored; zero references to the local official text and image assets in `docs/.local/` |
| [`apps/studio/src/domain/learn/verify-engine.ts`](../../../apps/studio/src/domain/learn/verify-engine.ts) | Done (pure data layer, zero UI coupling) | Provides a headless verification evaluator and subscription entry points for `realtimeBus` / `usePadsStore` / `useDeviceStore` | Subscribes to events only while the `learn` view is active and there are steps pending verification |
| [`apps/studio/src/stores/learn-store.ts`](../../../apps/studio/src/stores/learn-store.ts) | Done (pure data layer, zero UI coupling) | Consolidates chapter selection, view mode (single step/full page), `activeHighlights`, `screenPreview`, the reverse-lookup toggle and step completion records (persisted in `localStorage`) | Decoupled from `editor-store` and `song-store`, no React dependency |
| `packages/ui/src/` (`KeycapBadge` / `ComboDiagram` / `CoachRing`) | Reused (provided by `@ep133/ui`) | The `@ep133/ui` tutorial primitives and closed variants are built centrally by the site-wide UI redesign | Exposed through `@ep133/ui`; hand-written parallel styles in `apps/studio` are forbidden |
| [`packages/hardware/src/ep133-unit.tsx`](../../../packages/hardware/src/ep133-unit.tsx) | Done (P1) | Adds optional `tutorialHighlights` (`motion` zero-glow highlight frame), `reverseLookupActive` and `onTutorialControlClick` | When no tutorial props are passed, the `beat` view's visuals and interaction stay unchanged |
| [`packages/hardware/src/ep133-screen.tsx`](../../../packages/hardware/src/ep133-screen.tsx) | Done (P1) | Adds an optional `previewOverlay` display (using the approved warm-sand color `--color-te-screen-sand` `#dda574`) and a `PREVIEW` marker | After leaving the preview, immediately falls back to the original `setDisplay` and live mode state |
| [`apps/studio/src/components/beat/Ep133Unit.tsx`](../../../apps/studio/src/components/beat/Ep133Unit.tsx) | Done (P1) | In the `learn` view, passes through the highlights, preview and reverse-lookup callbacks from `useLearnStore`, and intercepts page-switching keys that would leave the view | Isolated via optional props or by view; does not affect `beat` performance |
| [`apps/studio/src/components/learn/`](../../../apps/studio/src/components/learn/TutorialWorkbench.tsx) | Done (P0–P4) | Implements `LearnHardwareUnit`, `LearnHardwareStatusBar`, `TutorialWorkbench`, `TutorialArchetypeRenderer` and `GuideMarkdownView` (all built on `@ep133/ui` and `flush` hairlines) | Locally auto-mounts the `/__local-guide/` official mirror (the catalog can switch to Built-in); on the public web it automatically enters the original built-in course |

---

## 6. Evolution Milestones (P0–P4) and Details Not Yet Locked Down

### 6.1 Phased Milestones

> **Implementation prerequisite**: after Phase 0–3 of [STUDIO_UI_REDESIGN_PLAN.md](./STUDIO_UI_REDESIGN_PLAN.md) are complete (upgrading `tokens.css` and the `@ep133/ui` primitives, the new shell, and the main workbench redesign), implement this module following the P0–P4 phases below, so that all UI is built directly on the unified component primitives and styling discipline.

| Phase | Core delivery scope | Acceptance criteria |
| :--- | :--- | :--- |
| **P0: Split-screen skeleton and local read-only mirror proxy (done)** | Wire up the `learn` view in the left sidebar, the `ViewLayout` 50/50 split, the Vite `/__local-guide/` local proxy, `GuideMarkdownView` and the fallback card | `typecheck`, `biome check`, `vitest run` and `vite build` all pass; `docs/.local/` is not modified; anti-drift static checks pass |
| **P1: Rule compiler + 5-archetype presentation + bidirectional highlighting (done)** | Implement `control-registry.ts`, `compiler.ts` and `learn-store.ts`; reuse `@ep133/ui` to present the 5 page archetypes, and wire the glow-free guide frame into `Ep133HardwareUnit` and the `PREVIEW` overlay into `Ep133Screen` | Unit tests verify that all 89 documents in the library are sorted into the 5 archetypes with nothing left out and that control extraction is accurate; all 89 documents have left-panel linkage and reverse chapter lookup; no regressions in the `beat` view |
| **P2: `7.1` / `7.2` sparse enhancements + listening demos (done)** | Add `ChapterOverlay` for `7.1` (16 steps) and `7.2` (19 steps) (expected screen readouts, collapsible arrangement catch-up lessons, `BrowserSynth` four-on-the-floor/offbeat/note-length/Swing comparison demos) | Without a real device, the full `7.1` / `7.2` flow can be completed on the virtual panel on the left, and the matching pads flash in sync while a demo plays |
| **P3: USB real-device status bar + `VerifyEngine` (done)** | Wire `verify-engine.ts` to subscribe to `realtimeBus` / `usePadsStore` / `useDeviceStore`; show a status bar at the top of the tutorial with the real device's current project, group and loaded sounds | With an EP-133 plugged in, switch to the empty project `P.06` in one click; selecting a group, changing a sample or hitting pads on the real device ticks off steps in real time |
| **P4: High-traffic chapter expansion + original beginner course for the public web (done)** | Add `ChapterOverlay` for chapters 8–12 (`KEYS`, sample slicing, FX/fader, velocity dynamics) and click-to-highlight for the `14.1` key-combo table; add `builtin-curriculum.ts`, a complete original 15-lesson Chinese/English course | Chapters 7–12 all have previews, demos and verification; on the public web without `/__local-guide/`, the full interactive tutorial runs seamlessly |

### 6.2 Details Not Locked Down at the Architecture Level

The following interaction polish and copy details may be adjusted flexibly when each phase is implemented, and are not fixed in advance in the architecture document:

- The specific animation curves, badge position and palette fine-tuning for keycap highlights;
- The length of each catch-up lesson's collapsible copy, how images are included, and whether a mini 16-step diagram is attached;
- The exact number of audio demo presets, default BPM values and sound assignment details;
- The save granularity and version-number structure of learning progress in `localStorage`.
