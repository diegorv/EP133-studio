<p align="center">
  <a href="https://133studio.koko.legal">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="./docs/assets/koko-133studio-logo-dark.svg" />
      <source media="(prefers-color-scheme: light)" srcset="./docs/assets/koko-133studio-logo.svg" />
      <img alt="koko.133studio" src="./docs/assets/koko-133studio-logo.svg" width="370" />
    </picture>
  </a>
</p>
<p align="center">
  <a href="LICENSE"><img alt="MIT License" src="https://img.shields.io/badge/license-MIT-231f20?style=flat-square" /></a>
  <a href="apps/desktop"><img alt="macOS" src="https://img.shields.io/badge/platform-macOS-231f20?style=flat-square" /></a>
  <a href="https://v2.tauri.app/"><img alt="Built with Tauri 2" src="https://img.shields.io/badge/built%20with-Tauri%202-f15a22?style=flat-square" /></a>
  <a href="https://github.com/Loosand/EP133-studio"><img alt="Fork of Loosand/EP133-studio" src="https://img.shields.io/badge/fork%20of-Loosand%2FEP133--studio-5394b5?style=flat-square" /></a>
</p>

# koko.133studio

A desktop studio for your EP-133 K.O. II.

koko.133studio is a macOS app, built with [Tauri 2](https://v2.tauri.app/), for the teenage engineering EP-133 K.O. II. It puts a 1:1 workbench of the device, a step sequencer, a 46.875 kHz sound designer and the device's sample library in one window, and talks to the EP-133 over USB-C.

It is a fork of [EP-133 Studio](https://github.com/Loosand/EP133-studio) by Loosand, which runs in the browser at [ep133.app](https://ep133.app). The workbench, the Rust core and the Remote MCP relay are upstream's work. This fork adds the desktop app and a number of device features. See [Credits](#credits).

> **Status:** in development. There is no release build yet: you build the app from source, and it has only been run on macOS. An independent project, not affiliated with or endorsed by teenage engineering.

<p align="center">
  <img src="./screenshots/en/overview.png" alt="Beat workbench: a 1:1 EP-133 unit beside a multi-track step grid" width="920">
</p>

<p align="center"><sub>Screenshots are from upstream's EP-133 Studio, whose workbench this app embeds.</sub></p>

## Why this fork

The project has changed shape twice. It began as [mcp-koii](https://github.com/benjaminr/mcp-koii) by Benjamin Rowell, an MCP server that ran on your machine. Loosand's EP-133 Studio rebuilt it around a Rust core and a local backend, and then retired that backend (`apps/server`) to make the hosted web page the only official target. The reasoning is in upstream's [Web-First architecture document](docs/en/architecture/WEB_FIRST_ARCHITECTURE.md) (§2.2): keep one web version and avoid the cost of maintaining a desktop app. The same paragraph leaves room for an outside "local runtime shell" that reuses the core without changing it.

koko.133studio is that shell. I wanted the Studio as an app on my Mac:

- **No browser tab.** The Studio gets its own window, bundled with the app, so it does not depend on a hosted page or on Chrome.
- **Native MIDI.** The macOS webview has no Web MIDI, so a Rust bridge on [midir](https://github.com/Boddlnagg/midir) and CoreMIDI supplies it. The Studio keeps calling the standard Web MIDI API.
- **Desktop behaviour.** One running copy that comes to the front when you open it again, logs in `~/Library/Logs`, and an ad-hoc signed bundle with the audio-input entitlement. Native "Save as" dialogs and port changes from CoreMIDI notifications are planned.

One rule holds the fork together: **the Studio never learns that Tauri exists.** The desktop app supplies standard web APIs and nothing else, so every change to `apps/studio` is also correct for the web app and can be offered back upstream. The decisions and their evidence are in [apps/desktop/PLAN.md](apps/desktop/PLAN.md); the prototype that proved the idea is in [apps/desktop/POC_REPORT.md](apps/desktop/POC_REPORT.md).

## What this fork changes

**Desktop app** ([apps/desktop](apps/desktop))

- A Tauri 2 shell for macOS that embeds the Studio build.
- A Web MIDI implementation for WKWebView on top of a Rust MIDI bridge, with scheduled sends for pattern playback.
- Single instance, a rotating log file, ad-hoc signing with the audio-input entitlement, and its own CI workflow.

**Studio** ([apps/studio](apps/studio), also valid in the browser)

- Open EP-133 projects over USB.
- Play, upload, download as WAV, rename and delete sample slots on the device, with real sample names in the library.
- Writes no longer wait for a full-device backup, the same as teenage engineering's EP Sample Tool. Uploads still go only to empty slots and are read back against the device's CRC-32.
- Pattern, song, sample and backup exports go through the system file picker where the browser has one, and a backup is marked saved only after its file is written ([ADR-0001](docs/adr/0001-backup-save-flow.md)).

Everything else comes from upstream: the notation, the sound engine, the built-in sample library and the Remote MCP relay. Upstream's project site (`apps/site`) is removed from this fork.

## Features

- **Workbench.** A 1:1 EP-133 beside a multi-track step grid. Hits sent from software flash orange and taps on the physical pads flash blue. Guide Mode adds playable lessons and a map of the device's screen; Pro Mode hides them. See the [workbench guide](docs/en/GUIDE.md).
- **Notation.** Patterns are compact step text that people and AI agents can both write. See [NOTATION.md](docs/en/NOTATION.md).
- **Sound design.** A layered-instrument designer that renders at the device's 46.875 kHz, with variations and morphing. See [SOUND_DESIGN.md](docs/en/SOUND_DESIGN.md).
- **Song view.** A multi-lane timeline with MIDI and MusicXML export.
- **Device.** The sample library, pad assignment and device backups over USB-C MIDI and SysEx. See [DEVICE.md](docs/en/DEVICE.md).
- **No device needed.** The Studio plays 222 built-in CC0 and MIT samples, in five kits, when no EP-133 is connected.

<p align="center">
  <img src="./screenshots/en/guide-atlas.png" alt="Guide Mode: beginner lessons and the screen atlas" width="920">
</p>

<p align="center">
  <img src="./screenshots/en/sounds.png" alt="Pad map and the 46.875 kHz sound designer" width="920">
</p>

<p align="center">
  <img src="./screenshots/en/song.png" alt="Multi-lane song timeline with MIDI and MusicXML export" width="920">
</p>

### Notation

One character per 16th note, bars separated by `|`. Errors come back with a line and a column.

```text
@bpm 93
@swing 68

kick:  X.......|..o.X...|X.......|....x...
snare: ....X...|....X..o|....X...|....X...
hat:   x.x.x.x.|x.x.x.x.|x.x.x.x.|x.x.x.xX
```

## Getting started

The app is built from source on macOS. You need Rust with the `wasm32-unknown-unknown` target, Node 22, pnpm and wasm-bindgen 0.2.130; [apps/desktop/README.md](apps/desktop/README.md) has the exact steps.

```sh
pnpm install --frozen-lockfile
cd apps/desktop
pnpm tauri dev      # development window against the Vite dev server
pnpm tauri build    # release bundle: koko.133studio.app
```

Connect the EP-133 over USB-C. Only one program can hold the device's file session, so close EP Sample Tool, Chrome tabs with the Studio and other MIDI tools first.

### In the browser

The Studio still runs in Chrome, which is how most of it is developed:

```sh
pnpm dev:studio     # then open http://127.0.0.1:5175 in Chrome
```

The hosted version at [ep133.app/studio](https://ep133.app/studio) is upstream's build. It is run by Loosand and does not include this fork's changes.

## AI agents (Remote MCP)

Upstream's Remote MCP support is still in the Studio: the **MCP** button in the top bar connects to a relay and gives you an endpoint URL to register in Codex, Claude Code, Cursor and other MCP clients, so an agent can write patterns, edit instruments and drive the device.

```sh
claude mcp add --transport http ep133-studio "<endpoint URL from the MCP panel>"
```

Two things to know before you use it from this fork:

- The default relay, `mcp.ep133.app`, is operated by the upstream project, not by this fork. To run your own, deploy [apps/mcp-relay](apps/mcp-relay) to Cloudflare Workers under your own route (`wrangler.jsonc` points at upstream's domain), then enter its URL in the MCP panel or build the Studio with `VITE_MCP_RELAY_URL` set to it.
- It has not been checked inside the desktop app yet.

## Repository layout

| Path | Purpose |
|------|---------|
| [apps/desktop](apps/desktop) | The Tauri 2 macOS app: Rust MIDI bridge, Web MIDI polyfill, bundle config. Added by this fork. |
| [apps/studio](apps/studio) | The workbench: React 19, TypeScript and Tailwind v4, running the Rust core as WASM in a Worker. |
| [apps/mcp-relay](apps/mcp-relay) | Upstream's Remote MCP relay for Cloudflare Workers and Durable Objects. |
| [packages](packages) | Shared frontend packages: `core`, `hardware`, `ui` and `storybook`. |
| [crates](crates) | The Rust core: notation and sequencer, DSP and sample editing, the USB SysEx protocol and WAV, and the WASM bindings. |

## Development

Run the app from the repo root:

```sh
pnpm install --frozen-lockfile
pnpm --filter @ep133/desktop tauri dev
```

Run the checks. The Studio's WASM bindings are generated, so build them once before the first typecheck:

```sh
pnpm --filter @ep133/studio build:wasm
pnpm typecheck
pnpm lint:studio
pnpm test:studio
pnpm test:desktop
pnpm test:mcp-relay
cargo test --workspace --locked
cargo test --workspace --locked --manifest-path apps/desktop/src-tauri/Cargo.toml
```

The desktop crate is its own Cargo workspace, which is why it has a separate `cargo test` line.

## See also

New to the K.O. II? The [EP-133 K.O. II guided tutorial](https://ep-133-tutorial.koko.legal) ([source](https://github.com/diegorv/teenage.engineering-ep-133-tutorial)) walks through the device step by step, with a clickable drawing of the panel, in Portuguese, English, Spanish and Japanese. It is unofficial too, built from the official guide.

## Credits

koko.133studio exists because of other people's work:

- **[EP-133 Studio](https://github.com/Loosand/EP133-studio) by Loosand** is the direct upstream. The workbench, the Rust core crates, the WASM build, the Remote MCP relay, the tutorials and the built-in sample selection are theirs. If you want the browser version, use theirs at [ep133.app](https://ep133.app).
- **[mcp-koii](https://github.com/benjaminr/mcp-koii) by Benjamin Rowell** is where it all started: the original MCP server, the step notation, the device integration and the sound engine.
- **[ep-series-sysex](https://github.com/kmorrill/ep-series-sysex) by Kevin Morrill** documents the EP-133 file protocol that the device code follows.
- The built-in samples come from the CC0 libraries Virtuosity Drums, VCSL and Karoryfer Meatbass, and the sound engine adapts parts of NumPy's random number generation.

Full licence texts and attributions are in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## License

MIT, the same as upstream. [LICENSE](LICENSE) keeps the copyright notices of Benjamin Rowell and of the EP-133 Studio contributors.

## Disclaimer

EP-133 and K.O. II are trademarks of teenage engineering. koko.133studio is not made, endorsed or supported by teenage engineering, and it is a separate project from Loosand's EP-133 Studio.

The app reads and writes your device's storage through a protocol the community reverse-engineered. It is provided as is, without warranty. Back up your EP-133 before writing to it.
