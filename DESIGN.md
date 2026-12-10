# Design koko.133studio like a hardware instrument

Act as an industrial-minded music-hardware designer and design engineer. Every surface across `apps/site`, `apps/studio`, `packages/ui`, and `packages/hardware` belongs to one coherent desktop instrument built for serious hardware sampler and synthesizer musicians (Teenage Engineering, Elektron, Monome, and Eurorack lineage).

Build for industrial drafting precision, tactile mechanical honesty, transparent signal telemetry (`46.875 kHz`, `128 MB`, `001–999`, real MIDI/SysEx), and immediate playability. Earn trust through acoustic accuracy, direct manipulation, and restraint—never through SaaS decoration, cyber-neon novelty, or toy-demo clutter.

Both product surfaces share one visual lineage:
- **`apps/site` (Gallery):** pure white `#ffffff` canvas with `#f5f5f4` cool-neutral plinths and low-density editorial framing.
- **`apps/studio` (Workbench):** `#eceeed` / `#f1f2f2` cool-neutral drafting cutting mat with high-density single-screen focus.
- Both share the exact same charcoal ink (`#231f20`), restrained signal orange (`#f15a22` ≤ 8%), and 1:1 EP-133 digital twin (`packages/hardware`) so any Studio capture sits naturally inside the homepage gallery.

---

## Use this priority order

When requirements compete, protect them in this order:

1. **Acoustic and hardware truth:** preserve real waveforms, sample slot addresses (`001–999`), timing, tuning, and honest USB/MIDI state. Never fabricate telemetry or decorative audio motion.
2. **Immediate playability and ergonomic integrity:** keep every view immediately playable offline with built-in audio, zero horizontal overflow, zero occluded controls, and zero label truncation across `1024px–1440px`.
3. **Unmistakable focal hierarchy:** establish one dominant musical stage per view and let supporting controls recede.
4. **Instrument authorship:** maintain Teenage Engineering drafting-plate clarity, three-tier physical depth, and musical graphic idioms rather than generic web UI defaults.
5. **Direct manipulation over forms:** favor dragging velocity bars, knobs, faders, waveforms, and pads over stacked sliders, modal forms, or raw text DSLs.
6. **Tactile polish without frame drops:** refine mechanical motion and micro-feedback without compromising 60fps audio/playhead rendering or `prefers-reduced-motion`.

---

## Composition and design judgment

**Choose geometry before components.** Map musical structure directly to visual variables instead of defaulting to text lists or generic cards:
- Rhythm and velocity → vertical fill height and ink weight inside step cells.
- Sequence and duration → proportional horizontal timeline under a graduated ruler.
- Audio amplitude and transients → symmetric charcoal ink envelope waveform.
- Modulation and ADSR → smooth Bezier curve with hollow control nodes.
- Storage and signal headroom → radial memory dial and segmented meters.

**Establish one focal stage per view.** Beat is anchored by the step matrix; Song by the `PROJECT.01` timeline; Sound Synth by the dark LCD scope and tactile knob/fader deck; Sample Library by the EP Sample Tool binder; Device by telemetry and the MIDI console. Every surrounding panel serves that anchor and stays visually quieter.

**Pass the squint test and text-mask test.** With all labels blurred, the primary stage, active selection, playhead, and hardware-to-software linkage must remain obvious at a glance. If every panel carries equal visual weight, simplify and rebalance before shipping.

**Diagnose quantity separately from intensity.** When a workbench feels cluttered, remove, merge, or demote controls (eliminate duplicate pad grids, move raw DSL behind a secondary toggle, collapse conflicts into one status pill). When it feels visually loud, dial back competing orange, borders, shadows, and chrome—while preserving one deliberate focal anchor.

**Give every gap one owner.** Parent layout containers (`grid`, `flex`, section shells) own spacing through explicit `gap` tokens. Child controls must not stack ad-hoc margin overrides to fix awkward alignment.

**Restraint is not sterility.** Do not overcorrect into a dry black-and-white wireframe. Visual presence comes from disciplined proportions, crisp `1px` drafting ink, cool-neutral plates, authentic 2.5D hardware depth, and a tight ≤ 8% signal-orange budget.

---

## Authoritative visual system

### Color system and signal budget

Measured from Teenage Engineering's official EP-133 OS 2.5 SVG assets (`docs/.local/ep133-reference/`) and declared single-source in `packages/ui/src/tokens.css`:

| Semantic role | Hex | Usage rule |
| :--- | :--- | :--- |
| **Cutting mat (`ground`)** | `#eceeed` | Studio workspace backdrop with faint `24px` orthogonal grid |
| **Drafting white (`te-white`)** | `#ffffff` | Binder sheet, clip interior, Bezier node core, inverted silkscreen |
| **Engineering plate (`te-plate`)** | `#f1f2f2` | Panel surface, table rows, light keycap top, column headers |
| **Hardware chassis (`te-chassis`)** | `#e4e3df` | EP-133 upper matte body, secondary grey keycaps |
| **Clip fill (`paper-2`)** | `#e5e5e5` | Song clip capsule background, inactive step guide fill |
| **Hairline rule (`te-line-soft`)** | `#d1d3d4` | Table dividers, sub-beat gridlines, inactive tab rules, stack edges |
| **Function grey (`te-grey`)** | `#989fa5` | `TEMPO` / `PLAY` keycaps, fader caps, minor ruler ticks |
| **2.5D bevel (`te-grey-dark`)** | `#818e95` | Extruded keycap sidewalls, binder and project-header stack thickness |
| **Secondary ink (`te-ink-2`)** | `#4d5158` | Subordinate labels, inactive ruler numerals, muted icons |
| **Primary ink (`te-ink`)** | `#231f20` | Primary drafting strokes, symmetric waveforms, curves, pads, body text |
| **Instrument screen (`te-screen`)** | `#050506` | **Strictly** for segment LCD, topbar mini readout, scopes, MIDI console |
| **TE signal orange (`te-orange`)** | `#f15a22` / `#f05424` | **≤ 8% viewport area:** binder spine, `PROJECT.01` header, playhead, accent, primary CTA |
| **Alert red (`te-red`)** | `#e52817` | `REC` arm, `ERASE` / destructive write arm, peak `CLIP` |
| **Hardware cyan (`te-blue`)** | `#5394b5` | Physical hardware incoming trigger, loop region, external MIDI/USB sync |

- **Super Segment LCD 6-color filter mask** (valid **only** inside `#050506` screens): white `#ffffff`, orange `#f05424`, red `#e52817`, cyan-blue `#5394b5`, magenta `#bc487d`, warm sand `#dda574`; unlit segments retain `8%–12%` ghost visibility.
- **Signal budget iron law:** ≥ 90% of any viewport stays neutral grey/white plus `#231f20` ink. Signal orange stays strictly ≤ 8%. Never use off-system rainbow blocks to distinguish tracks.

### Three-tier depth, stroke, and radius grammar

1. **Level 0 · Cutting mat:** `#eceeed` + `24px` orthogonal grid (`rgba(35,31,32,0.05)`). No border, no shadow.
2. **Level 1 · Drafting plate:** `#f8f9f8` / `#f1f2f2`, `1px solid rgba(35,31,32,0.16)`, `4px` radius, **zero drop shadow**. Subdivide internally with `1px #d1d3d4` rules; never nest cards inside cards.
3. **Level 2 · 2.5D physical object:** granted **only** to hardware and tangible metaphors (EP-133 chassis, keycaps, knobs, faders, sample binder, stacked project header, clip capsules). Use `1px #231f20` outline + `2–3px` solid extruded bevel or paper-stack edge (`#818e95` / `#231f20`). Pressing sinks the cap `1.5px` along Z and collapses its bevel to zero.
4. **Strokes and radii:** primary drafting lines are `1px–1.25px`. Radii follow four strict stops: `2px` (micro/LCD badges), `3–4px` (controls, steps, plates), `6–8px` (clip capsules, hardware shell), `9999px` (knobs, Bezier handles).

### Typography and bilingual purity

- **Three tracks:**
  - **Brand & prose (`--font-sans`):** calm, neutral Chinese (`PingFang SC / Noto Sans SC`); restrained lowercase-leaning English for headings and hints (`koko.133studio`, `sample library`, `project.01`).
  - **Silkscreen & headers (`--font-mono`, uppercase):** `10px–11px`, `tracking-[0.06em–0.10em]` for keycaps, track legends, and column headers (`KICK`, `SOUND EDIT`, `INTRO (S.01)`, `MIDI OUT`).
  - **Numerals & timecode (`--font-num`):** mandatory `tabular-nums` on every BPM, bar `1.2.4`, slot `001–999`, duration, file size, and dB/Hz/LUFS readout so live numbers never jitter.
- **Zero truncation:** continuous controls use a vertical stack—**full label → knob/fader → tabular readout**—so neither Chinese nor English labels ever clip with `...`.
- **Single-language purity:** every active locale stays strictly monolingual. Never ship bilingual doublet buttons (e.g., `保存 Save`) and never leak raw developer identifiers, internal file references, or unlocalized error fragments into UI copy.

### Musical graphic idioms

When a musical structure can be shown directly with high-contrast drafting graphics, never substitute plain text or sparse tables:

1. **TE ink envelope waveform:** `#e5e5e5` capsule, `1px #231f20` outline, `1px` center axis, and symmetric sharp-attack diamond `#231f20` envelope (never sparse equal-width equalizer bars); played sweep shifts to `#f15a22`.
2. **Graduated scene and bar ruler:** upper scene band (`INTRO (S.01)`, `VERSE (S.02)` + `×N`) over lower bar/beat/step tick marks, traversed by a full-height `1.5px #f15a22` playhead with an inverted triangle pointer.
3. **Mini step matrix:** 2–4 compact rhythmic lanes (charcoal hit, orange accent, connected hold bar) inside Song clips and pattern cards so groove density reads without parsing titles.
4. **Bezier automation curve:** `1.25px #231f20` smooth path with `5px` hollow white-core, ink-stroked nodes (highlighting `#f15a22` with inline value on hover/drag) for fader automation and ADSR envelopes.
5. **Dark LCD scope:** `#050506` canvas reserved exclusively for waveform, spectrum, and spectrogram editing with top graduated scale, trim handles, cyan-blue loop regions, and magenta transient slices; shows a crisp faint crosshair grid when unloaded.

### Direct manipulation, tactile motion, and 60fps audio

- **Direct manipulation first:** step cells support click to toggle, vertical drag for velocity height, and right-edge drag for hold length. Knobs and dark LCD readouts support vertical drag, wheel, `Shift` 0.1× fine control, and double-click reset. Samples drag directly onto pads or binder tabs.
- **Instrument primitives over web forms:** tri-color hardware knobs (`white` / `orange` / `ink`) for continuous synth controls; slotted vertical faders for ADSR and channel level; protruding binder tabs for sample banks; radial dial for memory; official 2.5D keycap combos (`+` / `→` / `HOLD` / `TAP`) for hardware instruction.
- **Mechanical motion:** short-travel, high-damping press response (`SPRING_KEYCAP`, `TACTILE_PRESS`) and crisp indicator glide (`SPRING_INDICATOR`). Playheads, VU meters, and scopes update at 60fps via `requestAnimationFrame` outside React render cycles with zero layout shift. Respect `prefers-reduced-motion` globally.

---

## Module architecture and settled rules

### Shell
Collapsible icon rail + single-row `44px` instrument topbar. Center houses one integrated dark LCD transport capsule (transport controls, draggable BPM/bar readout, embedded mini USB level meter); right holds only device-connection and AI Agent status pills. No persistent top tutorial banner. Zero wrapping or right-edge clipping across `1024px–1440px`.

### Hardware rig (`packages/hardware`)
1:1 orthographic EP-133 K.O. II digital twin shared across Studio, interactive tutorials, and homepage. Faithfully models the dual-tone chassis, 6 top I/O signal LEDs, 66-icon hybrid segment LCD, split-color function keys, X/Y/Volume knobs, fader, and 4×3 pressure pads. Software triggers light `#f15a22`; physical hardware input lights `#5394b5`, bidirectionally synced with sequencer and sample library.

### Beat sequencer
Left hardware twin + right drafting-plate step grid. Each step expresses velocity directly through bottom-up ink fill height and tone (ghost grey / charcoal hit / orange accent) and merges holds into continuous horizontal capsules—replacing cryptic ASCII brush selectors. Melody lanes use compact pitch capsules with a mini keyboard popover; MIDI key conflicts collapse into a single actionable status pill.

### Song arranger (`PROJECT.01`)
Modeled on the official `PROJECT.01` workflow schematic. Top bar features a double-stacked signal-orange project banner and dark BPM/duration corner LCD. Below sits a proportional graduated Scene/bar ruler, 2.5D `A / B / C / D` keycap track headers, and polymorphic `ClipCapsule` blocks (mini step matrix, ink envelope waveform, Bezier fader curve) supporting drag layering and double-click drill-in. Raw text arrangement lives behind a secondary top-right view toggle.

### Sound synth and acoustic scope
Upper deck pairs a switchable dark LCD scope (waveform / spectrum / spectrogram + record, trim, transient auto-slice) with a compact tabular telemetry strip (duration / pitch cents / LUFS / peak / transfer time). Lower deck replaces stacked range sliders with a multi-layer strip, tri-color knob banks (OSC / Filter / FX), 5 vertical ADSR faders wired to a live envelope curve, an auditionable `Vary ×6` matrix, and a `Morph` console.

### Sample library (`EP Sample Tool`)
Modeled on the official **EP Sample Tool**. Left column holds the page's sole authoritative `4×3` pad matrix and selected-pad parameters (`PLAY MODE`, `LEVEL`, `PAN`, `ATK`, `REL`, `MIDI CH`)—never duplicated elsewhere on the view. Right column is a 2.5D orange-spine binder integrating a radial `128 MB` memory dial, `28px` dense slot rows (status dot, `001–999`, uppercase mono name, orange active frame, inline ink waveform), and protruding physical right-edge index tabs (`ALL`, `KICK 1–99` … `SFX 900–999`). Seamlessly serves built-in CC0 samples and kits when no physical unit is connected.

### Device and telemetry
Balanced two-column engineering console: multi-state USB/MIDI/clock badges, `128/64 MB` storage dial, grouped hardware settings mapped to EP-133 system codes (`100–511`), four-bank pad snapshot, high-contrast color-coded dark MIDI protocol monitor (`Note` / `CC` / `Clock` / `SysEx`), and full-unit backup/restore verification behind destructive confirmation locks.

### AI Agent × visual hardware coach
Unites MCP co-pilot control with official 2.5D tutorial assets (`docs/.local/ep133-reference/`) as a first-class musical workbench feature:
- **Agent patch bay:** live topbar pulse indicating active MCP tool execution; minimal multi-client connection commands; default-locked hardware write-protect switch (glows `#e52817` when armed); musician-oriented prompt recipes; and an interactive dark command tape where every AI edit can be auditioned, located in context, or rolled back in one step.
- **Visual hardware coach:** official `05-guide-conventions` 2.5D key-combo cards (`+` / `→` / `HOLD` / `TAP` / knob arrows), numbered pulse rings overlaid directly on the 1:1 hardware twin (auto-advancing on physical or virtual press), and a clickable 66-icon LCD atlas. Bridged to the Agent so any AI-created beat or patch can immediately light up the exact hardware gestures needed to perform it on the unit.

---

## Single-source tokens and component boundaries

- **Tailwind v4 semantic utilities first:** style layouts and surfaces with Tailwind v4 utilities backed by `packages/ui/src/tokens.css` `@theme` tokens (`bg-te-plate`, `text-te-ink`, `border-line`, `rounded-sm`, `shadow-te-key`, `font-num`, `font-mono`). Do not add view-scoped native `.css` files, arbitrary escape hatches (`bg-[#...]`, `text-[11.5px]`, `rounded-[5px]`, `shadow-[...]`), or static inline `style={{}}` objects; reserve inline styles strictly for dynamic 60fps geometry (playhead `transform`, knob angles, velocity/meter fills, proportional timeline widths).
- **`packages/ui/src/tokens.css`** is the sole authority for colors, typography stacks, border hierarchy, radii, and instrument shadows (`--color-ground`, `--color-te-*`, `--font-sans`, `--font-mono`, `--font-num`, `--radius-*`, `--shadow-te*`). Never invent parallel hex scales, shadow tiers, or ad-hoc `dark:` theme branches—koko.133studio is a single light cutting-mat theme, and `#050506` dark screens live strictly inside scoped instrument primitives.
- **`@ep133/ui` (`packages/ui/src/index.ts`) as the standard `@ui-sdk/react` wrapper layer:** every shared control, overlay, drawer, dialog, tooltip, tab, switch, meter, scrubber, knob, fader, and motion spring (`SPRING_KEYCAP`, `SPRING_INDICATOR`, `SPRING_OVERLAY`, `TACTILE_PRESS`) lives in `@ep133/ui` and wraps the matching `@ui-sdk/react` headless primitive with standard `data-slot` hooks, `data-[state]` styling, `cva`, and `cn`. Product apps (`apps/studio`, `apps/site`) consume `@ep133/ui` exclusively—never import `@ui-sdk/react` directly in views and never hand-roll raw `<select>`, `<dialog>`, popovers, tabs, or custom keyboard/focus state machines. Keep each primitive's `variant` and `size` sets small and closed, and pass `className` only for outer layout placement (`w-full`, `min-w-0`, `shrink-0`, `col-span-*`), never to mutate surface, border, typography, or shadow.
- **Custom `<canvas>` / `<svg>`** inside `apps/studio` is reserved for real-time audio visualization, ink waveforms, Bezier curves, graduated rulers, and hardware coach overlays—reading published CSS variables instead of hardcoded off-system colors.

---

## Reject generated-design reflexes

Do not ship any of these generic web or AI-audio defaults:
- Nested cards, heavy black offset shadows (`5px 5px 0`) on standard panels, or borders used to patch weak hierarchy.
- Signal orange exceeding 8% of the viewport, or rainbow color blocks distinguishing tracks.
- Cyber-neon glows, gradient waves, glassmorphism, or decorative equalizer bars decoupled from real audio.
- Long stacks of horizontal web range sliders for synthesizer controls, or any truncated label (`...`).
- Primary views exposing raw DSL `<textarea>` editors, ASCII step symbols, developer English warnings, or bilingual doublet copy.
- Toolbar `(?)` help-icon clutter, SaaS KPI stat cards, or marketing hero banners inside the Studio workbench.
- Duplicate pad matrices on the same view, empty black dead zones when hardware is offline, or horizontal clipping across `1024px–1440px`.
- Hand-written per-view `.css` overrides, arbitrary Tailwind hex/pixel brackets (`bg-[#...]`, `text-[11.5px]`), static inline `style={{}}`, scattered `dark:` theme drift, or one-off variant sprawl outside `@ep133/ui`.
- Direct `@ui-sdk/react` imports inside app views, or hand-rolled raw HTML controls/overlays bypassing standard `@ep133/ui` wrappers.

---

## Inspect and revise privately

Before handoff, render the live views at both `1024px` and `1440px` in `zh-CN` and `en` and verify:
1. **Focal clarity:** squint test passes; one dominant instrument stage leads each view.
2. **Palette discipline:** neutral surface dominance, signal orange ≤ 8%, seamless visual harmony with `apps/site`.
3. **Layout integrity:** zero horizontal overflow, zero occluded buttons, zero truncated labels, single gap ownership.
4. **Musical honesty:** real ink waveforms, step matrices, Bezier curves, and immediate offline playback with no dead black boxes.
5. **Locale purity:** strictly single-language UI with zero developer jargon or raw protocol leaks.
6. **Interaction feel:** crisp direct manipulation and smooth 60fps playhead/scope updates.

Fix systemic defects before delivering; keep internal checks private unless asked.

The target is Teenage Engineering instrument judgment, not Teenage Engineering nostalgia.
