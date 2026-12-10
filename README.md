<p align="center">
  <a href="https://ep133.app">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="./docs/assets/logo-dark.svg" />
      <source media="(prefers-color-scheme: light)" srcset="./docs/assets/logo.svg" />
      <img alt="koko.133studio" src="./docs/assets/logo.svg" width="260" />
    </picture>
  </a>
</p>
<p align="center">
  <a href="LICENSE"><img alt="MIT License" src="https://img.shields.io/badge/license-MIT-231f20?style=flat-square" /></a>
  <a href="https://ep133.app"><img alt="Online Preview" src="https://img.shields.io/badge/preview-ep133.app-f15a22?style=flat-square" /></a>
  <a href="README.zh-CN.md"><img alt="简体中文" src="https://img.shields.io/badge/docs-%E7%AE%80%E4%BD%93%E4%B8%AD%E6%96%87-5394b5?style=flat-square" /></a>
</p>

# koko.133studio

A desktop studio for your EP-133 K.O. II.

koko.133studio is a fork of [EP-133 Studio](https://github.com/Loosand/EP133-studio) by Loosand.

An open-source, browser-first 1:1 workbench, 46.875 kHz sound designer, and Remote MCP companion for your Teenage Engineering EP-133 K.O. II.

Run directly in Chrome at **[ep133.app/studio](https://ep133.app/studio)** (zero install, 222 built-in CC0/MIT samples, Web MIDI + OPFS backup), or connect **Codex**, **Claude Code**, **Cursor**, **Antigravity**, or **Windsurf** via Cloudflare Remote MCP (`apps/mcp-relay`) so AI Agents compose beats in [step notation](docs/en/NOTATION.md), edit [layered instruments](docs/en/SOUND_DESIGN.md), and drive your live Studio & USB hardware in real time.

See [DEVICE.md](docs/en/DEVICE.md) for USB-C MIDI / SysEx setup details and [WEB_FIRST_ARCHITECTURE.md](docs/architecture/WEB_FIRST_ARCHITECTURE.md) for the pure-browser + Remote MCP architecture.

<p align="center">
  <img src="./screenshots/en/overview.png" alt="koko.133studio Beat Workbench: 1:1 EP-133 unit and multi-track Step Grid" width="920">
</p>

## Getting started (Zero Install)

1. **Open the Studio in Chrome**: visit [ep133.app/studio](https://ep133.app/studio). Play right away with the 222 built-in CC0/MIT samples, or plug in your EP-133 K.O. II via USB-C and grant Web MIDI SysEx access.
2. **Enable Remote MCP**: click **MCP** in the topbar, click **Connect Relay**, and copy your unique Remote MCP endpoint URL (`https://mcp.ep133.app/mcp/<TOKEN>`). Keep the Studio tab open while your Agent works.
3. **Register in your AI client**:

   - **Codex CLI**:
     ```bash
     codex mcp add ep133-studio --url "https://mcp.ep133.app/mcp/<YOUR_SESSION_TOKEN>"
     ```
   - **Claude Code**:
     ```bash
     claude mcp add --transport http ep133-studio "https://mcp.ep133.app/mcp/<YOUR_SESSION_TOKEN>"
     ```
   - **Cursor / Antigravity / Windsurf (`mcpServers` JSON)**:
     ```json
     {
       "mcpServers": {
         "ep133-studio": {
           "type": "http",
           "url": "https://mcp.ep133.app/mcp/<YOUR_SESSION_TOKEN>"
         }
       }
     }
     ```

## Workbench

koko.133studio mirrors your physical unit—software hits flash orange (`#f15a22`), physical pad taps flash blue (`#5394b5`), and you can toggle **Guide Mode** (`EN / 简体中文`) for 5 playable lessons and the Super Segment screen atlas, or **Pro Mode** for a zero-clutter bench (see the [workbench guide](docs/en/GUIDE.md)).

<p align="center">
  <img src="./screenshots/en/guide-atlas.png" alt="Interactive Beginner Lessons and Super Segment Screen Atlas" width="920">
</p>

<p align="center">
  <img src="./screenshots/en/sounds.png" alt="Pad Map, 46.875 kHz Sound Designer, Vary x6, and Morph" width="920">
</p>

<p align="center">
  <img src="./screenshots/en/song.png" alt="Multi-Lane Song Timeline and MIDI / MusicXML Export" width="920">
</p>

## Notation

Patterns use compact step text—one character per 16th note, bar boundaries marked with `|`, and line/column diagnostics returned straight to your Agent (see [NOTATION.md](docs/en/NOTATION.md)):

```text
@bpm 93
@swing 68

kick:  X.......|..o.X...|X.......|....x...
snare: ....X...|....X..o|....X...|....X...
hat:   x.x.x.x.|x.x.x.x.|x.x.x.x.|x.x.x.xX
```

## Architecture

| Component | Purpose |
|-----------|---------|
| **[apps/studio](apps/studio)** | Pure-browser React 19 + TypeScript + Tailwind v4 hardware workbench (`koii-wasm`, 222 CC0/MIT samples, Web MIDI, Remote MCP bridge) |
| **[apps/mcp-relay](apps/mcp-relay)** | Cloudflare Workers + Durable Objects Streamable HTTP Remote MCP relay forwarding Agent tool calls over WebSocket to Studio |
| **[apps/site](apps/site)** | Next.js project homepage hosting the unified `/studio` production build ([ep133.app](https://ep133.app)) |
| **[packages](packages)** | Shared frontend workspace packages (`core`, `hardware`, `ui`) |
| **[crates](crates)** | Rust core crates: notation and sequencer, 46.875 kHz DSP and sample editing, Sans-IO USB SysEx protocol/WAV, and WASM bindings |

## Development

```bash
pnpm install --frozen-lockfile
pnpm typecheck
pnpm lint:studio
pnpm test:mcp-relay
pnpm test:studio
pnpm --filter @ep133/site build
cargo test --workspace --locked
```

## License

Free, open-source, educational project under the [MIT License](LICENSE). Evolved from [benjaminr/mcp-koii](https://github.com/benjaminr/mcp-koii), with USB SysEx protocol credits to [kmorrill/ep-series-sysex](https://github.com/kmorrill/ep-series-sysex) (see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)).

Not affiliated with or endorsed by Teenage Engineering AB. Mandatory full-device backups are enforced before custom SysEx writes; close EP Sample Tool while running koko.133studio.
