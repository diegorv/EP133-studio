# koko.133studio Workbench Guide

> **English** | [简体中文](../zh-CN/GUIDE.md)

The local React 19 workbench runs at **`http://127.0.0.1:8133`** by default (ask your AI Agent to call `open_visualiser`, or launch standalone with `./target/release/koii-studio-server --web`, using `--port` to customize the port; browser preview mode is also available via `pnpm --dir apps/studio dev:browser`).

It is organized into four views—**Beat**, **Song**, **Sounds**, and **Device**—so everything your AI Agent writes appears live in the browser, and any edits you make in the UI stay in sync with the server and hardware.

## Topbar & Global Shortcuts

The topbar stays anchored across every view:

- **Views (`Beat` / `Song` / `Sounds` / `Device`)**: switch workspaces.
- **Transport**: play/stop (`Space`), loop toggle, and the **Now Playing** progress bar.
- **Connection**: select your USB-connected **EP-133** or switch to the built-in **Browser Simulator** when working without hardware.
- **USB Audio Live Strip**: toggle live monitoring of the EP-133's 48 kHz USB audio output (spectrum, stereo meters, and peak level).
- **Browser Sound**: enable the built-in Web Audio synthesizer to audition patterns without hardware.
- **AI Activity Log (`L`)**: inspect commands executed by your AI Agent and jump straight to written patterns.
- **Layout**: enter per-view layout editing mode (see [Custom Layout](#custom-layout)).
- **Mode Toggle (`Beginner` / `Pro`)**: switch between **Guide Mode** (contextual view banners + interactive lessons) and **Pro Mode** (zero-clutter bench).
- **Language (`EN` / `简体中文`)**: switch UI language on the fly.
- **Guide Drawer (`?`)**: open the interactive learning drawer from anywhere.

| Shortcut | Action |
|----------|--------|
| `Space` | Play or stop the active pattern (or song in Song view) |
| `⌘Z` / `Ctrl+Z` | Undo pattern edit |
| `⇧⌘Z` / `Ctrl+Shift+Z` | Redo pattern edit |
| `L` | Toggle AI Activity Log drawer |
| `?` | Toggle Interactive Guide drawer |
| `Esc` | Close open drawers, exit layout editing, or leave focus mode |

## Beat: Patterns, Hardware Mirror & Step Grid

![koko.133studio Beat Workbench: 1:1 EP-133 unit and multi-track Step Grid](../../screenshots/en/overview.png)

- **01 · EP-133 K.O. II**: 1:1 interactive hardware panel plus a **Piano Strip** for pitched tracks. Software/AI triggers flash **orange** (`#f15a22`), while physical pad presses on the EP-133 flash **blue** (`#5394b5`). Active project, group (A–D), pad selection, and incoming MIDI clock BPM mirror the hardware live. Click any virtual pad to audition it or inspect its settings.
- **02 · Pattern Grid**: edit the active pattern simultaneously across **Grid**, **Text**, and **Score (MusicXML)** views—changes in one immediately update the others.
  - **Brushes**: paint `x` (hit), `X` (accent), `o` (ghost note), `-` (hold, effective in `KEY`/`LEGATO`), `.` (rest), `1`–`9` (velocity levels), or **cycle** mode. Shift-drag to extend holds; right-click to erase.
  - **Live Edit & Pitched Tracks**: adjust BPM, swing, step grid, and bar count; enable live edit to swap pattern edits cleanly at bar boundaries without stopping playback. Pitched tracks (`chN`) display an editable `notes` sequence aligned hit-by-hit. See [NOTATION.md](NOTATION.md) for the full text spec.
- **03 · Patterns**: filter saved patterns, load into the editor, audition, append to the Song timeline, or delete.

## Interactive Guide & Super Segment Atlas

![Interactive Beginner Lessons and Super Segment Screen Atlas](../../screenshots/en/guide-atlas.png)

In **Beginner (Guide) Mode**, each view shows a concise contextual banner, and clicking **Guide (`?`)** opens a four-tab drawer:

- **Lessons**: 5 playable interactive starter lessons you can audition and follow step by step.
- **Workflow**: end-to-end beatmaking, pitched-track setup, and sound-upload workflow tips.
- **Screen**: categorized **Super Segment** icon atlas explaining every symbol on the EP-133 LCD.
- **Combos**: quick reference for hardware button combinations (`SHIFT + SOUND`, `SHIFT + ERASE`, etc.).

## Song: Multi-Lane Timeline & Export

![Multi-Lane Song Timeline and MIDI / MusicXML Export](../../screenshots/en/song.png)

- **01 · Song Timeline**: arrange saved patterns into ordered left-to-right sections, set repeat counts (`xN`), and layer multiple patterns in the same section column. Changes stay synced with the compact text arrangement syntax (`intro x2, verse+bass x4, …`).
- **02 · Song Parts**: browse your pattern library to drag, add, or layer parts into the timeline.
- **03 · Export & Saved Songs**: save/open songs and export standard **MIDI** (`.mid`) or **MusicXML** scores.

## Sounds: Sample Library, Pad Map & 46.875 kHz Designer

![Pad Map, 46.875 kHz Sound Designer, Vary x6, and Morph](../../screenshots/en/sounds.png)

- **Sample Library**: responsive browser and inspector for samples stored on the EP-133 or in local backups—search, audition, inspect metadata/waveforms, and assign directly to pads.
- **01 · Pad Map**: inspect all pads across Groups A–D and adjust slot assignments, MIDI channels, play modes, and levels live.
- **02 · Sound Designer**: three specialized tabs—see [SOUND_DESIGN.md](SOUND_DESIGN.md) for full details:
  - **Design**: start from scratch or 33 built-in presets, stack up to 6 layers across 8 engines (`analog`, `fm`, `pluck`, `modal`, `metal`, `additive`, `noise`, `sample`), chain up to 10 effects, inspect acoustic analysis and closest on-device sounds, generate **Vary ×6** variations or **Morph** between designs, and upload directly to empty slots at 46,875 Hz / 16-bit.
  - **Sample**: record EP-133 USB audio, bounce patterns into tempo-synced loops, or load WAV files; apply non-destructive edits (trim, fades, reverse, normalize, mono, pitch, stretch) and auto-chop hits or equal slices.
  - **Kit**: generate 12 matching Group A drum sounds in one click across 6 styles (`808`, `909`, `lofi`, `acoustic`, `industrial`, `glitch`) and batch-upload them.
- **03 · Sound Packs**: browse, install, and manage curated sound packs.

## Device: Hardware Identity, Bank Snapshot & Backups

Connect your EP-133 over USB-C (see [DEVICE.md](DEVICE.md) for hardware and MIDI setup) to manage the unit directly:

- **01 · Device Identity**: inspect the active USB MIDI port, live hardware MIDI clock/BPM, and switch the active project.
- **02 · Pad Bank Snapshot**: view all 48 pads across Groups A–D (assigned sample slot, MIDI channel, play mode, and level) at a glance.
- **03 · MIDI Monitor**: live feed of incoming pad hits, notes, and MIDI clock/transport events.
- **04 · Backup & Aliases**: run CRC-32 verified incremental or full device backups before SysEx writes, and manage custom kit aliases (`kick`, `bass`, `chords`, etc.).

## Custom Layout

Click **Layout** in the topbar to customize any view independently:

- Reorder module cards, change column spans (`1`–`3`), collapse/expand, or hide modules you do not need right now.
- Restore any hidden module from the top **Layout Edit** bar, or click **Reset View** to restore defaults; click **Done** (or press `Esc`) to save.
- Each view's layout (`Beat`, `Song`, `Sounds`, `Device`) persists locally in your browser.
