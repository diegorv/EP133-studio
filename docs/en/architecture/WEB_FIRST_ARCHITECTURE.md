# koko.133studio Web-First (Browser-Only Primary Edition) Technical Architecture

> **Upstream document.** Translated from a document written for [EP-133 Studio](https://github.com/Loosand/EP133-studio) by Loosand, and kept here as a record of its design. It describes upstream's plans, not this fork's, and some paths and links it names (such as `apps/site` and the Vercel deploy workflow) no longer exist in this repository.

> [中文](../../architecture/WEB_FIRST_ARCHITECTURE.md) | **English** | [Português (Brasil)](../../pt-BR/architecture/WEB_FIRST_ARCHITECTURE.md)

- Document date: 2026-11-30
- Repository: [Loosand / EP133-studio](https://github.com/Loosand/EP133-studio)
- Evolution note: Building on the earlier dual-shell design, this document establishes the **browser-only web edition (`/studio`) as the sole official delivery target**. External Agent access (Codex / Claude Code / Cursor) is now handled by a lightweight **Cloudflare Workers + Durable Objects Remote MCP relay (`apps/mcp-relay`)** that connects directly to the browser workbench over WebSocket. With the production domain live and Remote MCP validated, the old local Rust backend `apps/server/` and the frontend dual-mode entry point have been formally retired.

---

## 1. Background and Three-Phase Product Positioning

koko.133studio targets the Teenage Engineering EP-133 K.O. II (and the EP-1320 / EP-40 family that shares the same protocol). It is released under the **MIT open-source license** (not affiliated with the manufacturer) and evolves in the following three phases, driven by beginner-friendly learning, hardware co-operation, and browser-only engineering:

1. **Phase 1 (Core features: a complete browser-only device companion and hardware-free workbench)**
   - Works out of the box without hardware: ships 222 CC0-1.0 / MIT licensed samples and 5 48-Pad kits, with in-browser beat programming, auditioning, M/S mixing, and MIDI / MusicXML export.
   - Real-hardware co-operation: via the Chrome Web MIDI API, browse the 999 sample slots, sample from local audio or a browser tab / microphone into 46,875 Hz 16-bit WAV, drag and drop to assign to Pads, and back up and **restore** the whole device or a single project (including `.pak` / `.ppak` compatibility).
2. **Phase 2 (Core experience: interactive teaching and AI assistant)**
   - Embed a systematic tutorial directly into a 1:1 interactive hardware workbench: two-way sync of physical key presses / group selection / Pad selection, automatic step validation, and a built-in web AI coach (BYOK) that calls the tool set directly to help program beats, configure channels, and explain music theory (positioned as an interactive coach and device assistant, not as "AI writes the song for you in one click").
3. **Phase 3 (Lightweight sharing, without heavy operations or copyright baggage)**
   - First make the first two phases solid and pass functional acceptance. If sharing is needed in the long term, prefer **zero-backend URL hash score sharing** (plain-text notation encoded into the `#hash`, with no audio and no factory samples). Do not build an audio-hosting community or account system early on, to avoid the copyright risk of redistributing TE factory samples.

---

## 2. Codebase Inventory and Core Architecture Choices

### 2.1 Current Code Modules and Evolution Status

| Module path | Current responsibilities and implemented work | Evolution direction |
| :--- | :--- | :--- |
| `crates/koii-notation` | Notation parsing, expansion, Score generation, MIDI / MusicXML export | Zero OS dependencies; fully compiled into WASM |
| `crates/koii-studio` | `synth/` (7-engine synthesis + FFT analysis + resampling), `kit`, `variation`, `design`, and `library`; `fs` feature gating completed | Pure computation and in-memory library fully compiled into WASM |
| `crates/koii-device` | EP-133 proprietary SysEx protocol, WAV encode/decode, incremental backup; `native` feature gating and the Sans-IO `protocol.rs` / `wav.rs` split completed | `protocol.rs` and `wav.rs` compiled into WASM and driven by the browser-only side |
| `crates/koii-wasm` | Exports notation, synthesis, the protocol state machine, and WAV encoding to the Web Worker; compiled automatically in CI (produces `koii_wasm_bg.wasm`, about 3.14 MB / gzip 1.00 MB) | Updated in step with the `apps/studio` browser build, with a focus on bundle size and Worker initialization overhead |
| `apps/studio` | React 19 + TS + Tailwind v4 + Zustand v5 four-view full-viewport workbench; `StudioTransport` abstracted; ships `BrowserSynth`, `public/samples/cc0/` (222 samples / 5 kits), and the `RemoteMcpDrawer` WebSocket bridge | **The sole frontend workbench and official deliverable**; handles manual web interaction, the built-in AI coach, and Remote MCP external Agent commands in one place |
| `apps/mcp-relay` | Ultra-thin Cloudflare Workers + Durable Objects (SQLite + WebSocket Hibernation) Remote MCP relay; exposes Streamable HTTP `/mcp/:token` and forwards 35 workbench and hardware tool calls over `/ws/:token` | **Official relay for external Agent access**; zero local installation, live linkage between the web UI and a USB EP-133 |
| `packages/*` | `@ep133/core`, `@ep133/hardware`, `@ep133/ui`, and the `storybook` component workspace | Shared UI / hardware panel foundation for the website, workbench, and tutorials |
| `apps/site` | Next.js 16 website; the old standalone `/studio` copy has been removed, and after the build sync `/studio` is rewritten via `next.config.ts` to `apps/site/public/studio/index.html` | Keeps its role as the entry point for the website, docs, and tutorials; published together with the workbench's static build output |
| `apps/server` | Former local single-binary backend (Axum HTTP/SSE, `midir` scheduling, stdio MCP tools) | **Retired and deleted** (along with `tests/backend-contract.test.mjs`, `browser-main.tsx`, and the Vite `/api` proxy) |

### 2.2 Why Rust Core → WASM Instead of a Full Pure-TS Rewrite?

Comparing three options: "rewrite the entire ~9,000-line Rust Core in pure TypeScript", "use WASM only for DSP and write the protocol separately in TS", and "compile the Rust Core to WASM + a single TS frontend":

1. **Single source of truth, avoiding forks of the binary protocol and DSP across two sides**: the 7 synthesis engines, FFT spectrum analysis, `46,875 Hz` resampling, 7-bit SysEx packing, CRC-32 checks, and `.pak` encode/decode are all logic heavily dependent on byte order and numeric precision. Keeping the core computation in Rust avoids the browser side and the local MCP tools each maintaining their own parser and drifting into inconsistent behavior.
2. **WASM runs in a background Worker and does not affect first-screen interaction**: the currently compiled `koii_wasm_bg.wasm` is `3.14 MB` (`1.00 MB` after gzip) and runs inside a Web Worker thread. Combined with `BrowserSynth`'s Web Audio sample playback, the UI main thread carries no heavy DSP or parsing blocking.
3. **The browser keeps only an ultra-thin web host adaptation layer**: Web MIDI send/receive, hardware timestamp pre-scheduling, the OPFS 128 MB incremental cache, and tab/microphone `AudioWorklet` sampling are pure I/O glue that is more straightforward to write in TypeScript; all core computation and the protocol state machine stay in the WASM Worker.
4. **Keep boundaries clear without the cost of maintaining a desktop app**: once `StudioTransport` separates transport from computation, the project only needs to maintain the online web-only version at this stage. If there is ever a real need for system-level audio capture or a standalone desktop release, a local runtime shell can still be attached without changing the core logic.

---

## 3. Web-Only Capability Boundaries and Browser Host Strategy

| Capability | Browser implementation | Hard constraints and fallback strategy |
| :--- | :--- | :--- |
| **Hardware-free beat programming and kit auditioning out of the box** | `public/samples/cc0/` holds 222 CC0-1.0 / MIT samples (`3.71 MB` total) and 5 48-Pad presets; `BrowserSynth` lazily loads `catalog.json` based on `BASE_URL` and pre-warms decoding per kit, with Pad pitch mapping, OpenHat mutual-exclusion muting (Choke), and procedural synthesis as a fallback | Samples are loaded on demand for the currently selected kit and Pad, avoiding fetching all audio at once on first load; when offline or a request fails, it automatically falls back to procedural waveform synthesis |
| **999-slot management / upload / delete and edit / assign to Pad** | `navigator.requestMIDIAccess({ sysex: true })` + the `koii-device::protocol` Sans-IO state machine | Not compatible with Safari (a banner at the top of the interface explicitly prompts switching to Chrome / Edge / Arc); same-origin tabs use Web Locks to hold an exclusive device session, and `BroadcastChannel` broadcasts the occupancy status. Users are prompted to close the official TE Sample Tool and other device clients |
| **Browser data persistence and loss prevention (device backup + creative state)** | Device side: browser **OPFS** stores a 128 MB incremental slot cache and project snapshots, and the **File System Access API** exports/reads local `.pak`/`.ppak` files.<br>Creative side: Pattern, Kit switching, and custom Pad sound mappings are stored temporarily in `localStorage` | Clearing site data in the browser wipes OPFS and `localStorage`. M4 will add **one-click workspace export/import** (including Pattern text and Pad mapping configuration) and will prompt users to download a local archive before backing up |
| **Sampling local audio & computer sound into WAV** | Local drag-and-drop audio decoding + microphone/USB audio interface recording + `getDisplayMedia({ audio: true })` internal capture of browser tab audio → `AudioWorklet` / `koii-device::wav` resampling to 46,875 Hz 16-bit PCM | On macOS the browser cannot silently capture the system mix from arbitrary non-browser desktop apps; the interface explains this and guides users to "use tab audio capture (YouTube / Bilibili / BeepBox) or loop back via an audio cable/USB Audio" |
| **Low-jitter MIDI sequence playback** | The Worker generates note batches; the page holds the MIDI port and calls `MIDIOutput.send(bytes, timestamp)` on the main clock, with an 80 ms pre-scheduling queue and panic cleanup | Must be measured separately for foreground, background switching, and whether notes linger after a panic stop; when the page is frozen, treat it as pause and resume |
| **Built-in web AI coach / arrangement** | Frontend BYOK connecting directly to the model + Tool Calling, with tool semantics isomorphic to the existing MCP tool set | No self-hosted cloud relay needed; zero cost of maintaining server state |
| **External Agent takeover (Codex / Claude Code / Cursor)** | Cloudflare Workers + Durable Objects (`apps/mcp-relay`) expose Streamable HTTP Remote MCP (`/mcp/:token`) and forward tool calls over WebSocket (`/ws/:token`) to the open browser `BrowserStudioTransport`, driving the UI and the USB hardware in real time | Zero local binary installation; the beat clock and synthesis stay local in the browser, with no cloud jitter. Requires keeping the Chrome tab open; supports one-click reset of the high-entropy Token and an "Allow writing to the hardware device" safety switch |

---

## 4. Target Architecture and Core Interface Design

```mermaid
flowchart TD
  subgraph AGENT["External Agent clients"]
    CODEX["Codex / Claude Code / Cursor"]
  end

  subgraph RELAY["Cloudflare ultra-thin relay apps/mcp-relay"]
    CFW["Worker routes (/mcp/:token · /ws/:token)"]
    DO["Durable Object (McpRelayRoom · WebSocket Hibernation)"]
    CFW --> DO
  end

  subgraph UI["Single frontend workbench apps/studio (React 19 + TS)"]
    VIEWS["Beat / Song / Sounds / Device / RemoteMcpDrawer"]
    STORE["Zustand Stores (studio / editor / sample-bank / remote-mcp)"]
    PORT["StudioTransport contract interface"]
    VIEWS --> STORE --> PORT
  end

  subgraph WEB["Pure web runtime BrowserTransport (sole official delivery target)"]
    WORKER["Web Worker + koii-wasm"]
    SYNTH["BrowserSynth + 222 CC0/MIT sample library"]
    WEBMIDI["Web MIDI API + 80ms lookahead scheduling"]
    STORAGE_WEB["OPFS cache + localStorage + workspace/.pak import/export"]
    CAPTURE["AudioCapture (microphone / tab audio capture / file drop)"]
    PORT -- "sole runtime entry point (main.tsx)" --> WORKER
    PORT --> SYNTH
    WORKER <--> WEBMIDI
    WORKER --> STORAGE_WEB
    WORKER --> CAPTURE
  end

  subgraph CORE["Shared Rust Core (~9,000 LOC)"]
    N["koii-notation"]
    S["koii-studio (--no-default-features: pure computation + in-memory song library)"]
    D["koii-device::protocol & wav (--no-default-features: Sans-IO + WAV)"]
  end

  CODEX -- "Streamable HTTP (POST /mcp/:token)" --> CFW
  DO <-- "WSS (mcp_call / mcp_result)" --> STORE
  WORKER --> N & S & D
```

### 4.1 Rust Core Cross-Target Isolation Rules

1. **`koii-notation`**: keep zero OS dependencies; must pass `cargo check --target wasm32-unknown-unknown` unconditionally.
2. **`koii-studio`**:
   - Keep `default = ["fs"]`, `fs = ["dep:chrono", "dep:getrandom", "dep:tempfile"]`.
   - The file-system open/lock persistence methods of `design_store`, `json_file`, `source_index`, and `Library` are gated with `#[cfg(feature = "fs")]`.
   - `design`, `kit`, `synth` (all 7-engine DSP + FFT + analysis), `variation`, and `LibraryData` remain unconditionally compiled; the host is responsible for providing save timestamps, library persistence, and random seeds.
3. **`koii-device`**:
   - Keep `default = ["native"]`, `native = ["dep:chrono", "dep:midir", "dep:tempfile"]`.
   - Move the EP-133 protocol constants, 7-bit `pack7`/`unpack7`, request frame construction, response decoding, checksum logic, and the `Sound` / `Node` types that do not depend on the OS / `midir` / `std::fs` / `Instant` down into `crates/koii-device/src/protocol.rs`.
   - `wav.rs` and `protocol.rs` compile under `wasm32-unknown-unknown`, with the browser host driving the clock and I/O.

### 4.2 Frontend Transport Contract: `StudioTransport`

[apps/studio/src/api/transport.ts](file:///Volumes/ssd/EP133-studio/apps/studio/src/api/transport.ts) abstracts all command, state, and binary read/write boundaries; UI components and Zustand Stores must not hard-code `fetch("/api/...")` directly:

```ts
export interface StudioTransport {
  readonly mode: "http" | "browser";
  command<K extends CommandName>(
    name: K,
    body?: CommandMap[K]["req"],
  ): Promise<CommandMap[K]["res"]>;
  getState(): Promise<FullState>;
  listenEvents(
    onEvent: (event: StudioEvent) => void,
    onStatus: (online: boolean) => void,
  ): () => void;
  exportScore(format: ScoreFormat, what: string): Promise<BinaryAsset>;
  fetchSampleWav(slot: number, options?: SampleReadOptions): Promise<BinaryAsset>;
}
```

- **Web-only runtime (`BrowserStudioTransport`)**: injected directly in `main.tsx` as the sole runtime; communicates with `koii-wasm` inside the Web Worker via `postMessage`, mapping the device directory, OPFS cache, Web MIDI playback progress, and hardware Pad notifications onto the same `CommandMap` and `StudioEvent` event stream. All audio auditioning and playback of the 222 CC0 samples is handled by the main-thread Web Audio `BrowserSynth`.
- **Test stub boundary (`http-transport.ts`)**: the old backend `apps/server/` has been deleted; only the 75-line `http-transport.ts` remains, used as a stub by the existing `fetch("/api/...")` unit tests. It can be removed later once those tests migrate to a `setStudioTransport` mock.

---

## 5. Build and Release Architecture and Web-Only Performance Budget

### 5.1 Build and Deployment Pipeline (GitHub Actions → Vercel Prebuilt)

The primary production domain (`ep133-studio.vercel.app`) must serve both the Next.js website (`/`) and the browser-only workbench (`/studio`) under the same domain. Because Vercel's default Node build image does not include the Rust toolchain (`cargo`, `wasm32-unknown-unknown`, `wasm-bindgen-cli 0.2.130`), relying directly on Vercel's native Git builds would fall back to the development placeholder page because `apps/site/public/studio/index.html` is missing.

The current setup uses a **CI pre-compilation + Prebuilt release** pipeline:

1. **Disable Vercel's native Git builds**: [apps/site/vercel.json](file:///Volumes/ssd/EP133-studio/apps/site/vercel.json) sets `"git": { "deploymentEnabled": false }`, preventing Vercel's default build machines from overwriting the complete output.
2. **Orchestrate everything in GitHub Actions**: [.github/workflows/deploy-web.yml](file:///Volumes/ssd/EP133-studio/.github/workflows/deploy-web.yml) runs on `push main` (publishes Production), `push feat/**`, and PRs (publishes Preview):
   - Installs Node 22 / pnpm 10, Rust `wasm32-unknown-unknown`, and `wasm-bindgen-cli 0.2.130` (all with build caching configured);
   - Runs [sync-studio.mjs](file:///Volumes/ssd/EP133-studio/apps/site/scripts/sync-studio.mjs), which compiles `koii-wasm` and the `apps/studio` browser bundle with `STUDIO_BASE=/studio/` and syncs them into `apps/site/public/studio/`;
   - Publishes the integrated output via `vercel pull` → `vercel build` → `vercel deploy --prebuilt`.

### 5.2 Web-Only Bundle Metrics and First-Screen Performance Budget

Based on the measured build output of the latest GitHub Actions run (`build:browser`):

| Artifact category | Current measured size | Loading strategy and constraints |
| :--- | :--- | :--- |
| `koii_wasm_bg.wasm` | `3.14 MB` (gzip `1.00 MB`) | Fetched and initialized asynchronously only inside the Web Worker; must never block first-screen page rendering |
| Main app JS (`index.js`) | `1.14 MB` (gzip `366 KB`) | Currently triggers Vite's `> 500 kB` warning; M4 needs to split per view (`Song` / `Sounds` / `Device`) and large panels into dynamic `import()` |
| CSS (`index.css`) | `101.5 kB` (gzip `19.6 kB`) | Single file loaded synchronously; keep the Tailwind output free of redundancy |
| CC0/MIT sample library (`public/samples/cc0/`) | 222 MP3s, `3.71 MB` total | The first screen fetches only `catalog.json` and preloads the Pad sounds used by the current Kit; other sounds are fetched on demand only when auditioning or switching kits |

### 5.3 Remote MCP Cloud Relay Deployment and End-to-End Measured Baseline

- **Production Worker URL**: `https://ep133-mcp-relay.loosandzzz.workers.dev` (`23.44 KiB` / gzip `6.50 KiB`, Durable Object `RELAY_ROOM / McpRelayRoom`, with WebSocket Hibernation and Workers Logs/Traces enabled).
- **Verified end-to-end flow**:
  1. **Protocol and offline protection**: `/health` returns `35` tools, and `initialize` negotiates protocol version `2025-03-26`; calling a tool while no browser is connected returns an explicit `isError: true` offline guidance message.
  2. **Live linkage with a real browser on Vercel Preview**: after opening the SSO-protected Preview `/studio` in Chrome and enabling the "MCP" relay in the top-right corner, external Streamable HTTP calls ran `status` → `save_pattern` → `list_sample_bank` → `select_kit("electronic-808")` → `play` in sequence, writing to the step sequencer in real time, switching kits in the 222-sample library, and triggering local Web Audio playback, with no cloud clock jitter throughout.

---

## 6. Phased Implementation Roadmap and Acceptance Gates (M1–M4)

| Milestone | Status | Core work | Go / No-Go acceptance criteria |
| :--- | :---: | :--- | :--- |
| **M1: Core decoupling and boundary hardening** | Done | 1. Validate Chrome Web MIDI SysEx permission, handshake, and directory pagination<br>2. Extract the Sans-IO protocol layer and an `fs`-free Rust Core<br>3. Unify frontend commands, events, and binary reads through `StudioTransport` | `cargo test --workspace --locked` and the `wasm32` checks for all three crates pass; `pnpm typecheck` and `pnpm test:studio` pass |
| **M2: WASM packaging and Web MIDI SysEx validation** | Done | 1. Create `crates/koii-wasm` and export capabilities via `wasm-bindgen`<br>2. Get directory reads, empty-slot uploads, CRC-32 read-back, and Lookahead playback working on a standalone Web MIDI page | Desktop Chrome + real EP-133 passes 10/10 consecutive empty-slot upload read-back checks |
| **M3: Web-only four-view workbench and CI/CD validation** | Done | 1. Wire all four views to `BrowserStudioTransport` and retire the old `/studio` copy in `apps/site`<br>2. Integrate the 222-sample CC0/MIT library, `BrowserSynth`, the three-section sidebar, and the full-viewport DAW layout<br>3. Set up the GitHub Actions → Vercel Prebuilt automated build and release pipeline, and verify `/studio` and `catalog.json` in the Preview environment | Preview `/studio` returns the complete WASM workbench and the 222-sample catalog; `pnpm lint:studio` and the core view unit tests all pass |
| **M4: Production launch, Remote MCP validation, and retirement wrap-up** | In progress | **Verified and done**:<br>1. `apps/mcp-relay` deployed to Cloudflare Workers, with end-to-end live linkage of `status` / `save_pattern` / `select_kit` / `play` verified in a Vercel Preview Chrome tab<br>2. The website (`apps/site`) onboarding guide and the bilingual README have been switched over to the web-only + Remote MCP narrative<br>3. Merged `feat/web-first-studio` (`cef257a`) into `main` and released to production; anonymous access to `https://ep133-studio.vercel.app`, `/studio`, and `catalog.json` all return `HTTP/2 200`<br>4. Formally retired `apps/server/`, `tests/backend-contract.test.mjs`, `browser-main.tsx`, and the Vite dual-mode build branch<br>**Remaining wrap-up items**:<br>5. Add **one-click export/import of workspace configuration (Pattern + Pad mappings)**, and split the `apps/studio` route code to eliminate the `> 500 kB` chunk warning | `/studio` on the primary domain works out of the box and supports anonymous public access (met); the old backend code retired smoothly with no functional regressions (met); workspace backup export/import fully restores scores and sound mappings; the production build has no oversized main bundle |

> [!NOTE]
> **Upper-layer new features evolve independently** (kept decoupled from the first-layer core workbench):
> - **Interactive teaching and simulator demo engine**: see [INTERACTIVE_TUTORIAL_DESIGN.md](./INTERACTIVE_TUTORIAL_DESIGN.md) (evolving independently through T1–T4).
> - **Web AI collaborative copilot (BYOK)**: separate from the teaching layer, to be pursued independently later.
> - **Frontend-only `#hash` score sharing**: scheduled separately as needed.
