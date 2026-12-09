# EP-133 Studio as a Tauri 2 desktop app: proof of concept

## Question

Can the EP-133 Studio web app (`apps/studio`) run inside a Tauri 2 window on macOS and talk to a USB
EP-133 without Chrome?

**Answer: yes.** The Studio runs unchanged in a Tauri 2 window. A Rust MIDI bridge built on `midir`
and a JavaScript Web MIDI polyfill stand in for the browser's Web MIDI. Connect, the sample library
and its names, audition, upload, download and pattern playback all worked on a real EP-133. Transfer
rates are 8–14% below Chrome.

This is a prototype. It runs only against the Vite dev server, and the bridge has the minimum needed
to answer the question. See [What a real version needs](#what-a-real-version-needs).

## Why it is not trivial

Tauri 2 renders with the system webview. On macOS that is WKWebView, and WebKit has no Web MIDI:
`navigator.requestMIDIAccess` is undefined ([caniuse](https://caniuse.com/webmidi),
[WebKit bug 107250](https://bugs.webkit.org/show_bug.cgi?id=107250)). The Studio needs Web MIDI in
two places:

- `apps/studio/src/api/browser-transport.ts` runs the SysEx file session. `connect()` also requires
  `window.isSecureContext` and `navigator.locks`.
- `apps/studio/src/api/browser-studio-transport.ts` lists ports and plays notes.

The SysEx protocol itself runs in a Web Worker (`apps/studio/src/api/ep133/worker.ts`) on WASM from
`crates/koii-wasm`. The page only moves bytes between the Worker and the MIDI ports, and calls
`output.send(bytes, timestampMs)` for scheduled notes.

## Design

The web app is left as it is. Web MIDI is supplied from Rust.

```
Studio page (unchanged) ──► polyfill.js (navigator.requestMIDIAccess) ──► invoke("midi_send") ──► Rust bridge ──► midir / CoreMIDI ──► EP-133
        ▲                                                                                                                │
        └──────────── "midimessage" event ◄── polyfill.js ◄── tauri::ipc::Channel ◄── midir input callback ◄────────────┘
```

| File | Role |
|---|---|
| `src-tauri/src/main.rs` | Tauri app. Opens the window, injects the polyfill as an initialization script, and exposes the MIDI commands. Also runs the scheduler thread. |
| `src-tauri/polyfill.js` | Web MIDI subset for WKWebView. It installs only when `navigator.requestMIDIAccess` is missing. |
| `src-tauri/tauri.conf.json` | `devUrl` points at the Studio dev server on port 5185. `withGlobalTauri` exposes `window.__TAURI__` to the polyfill. |
| `src-tauri/capabilities/default.json` | `core:default` for the `main` window, which channels need. |
| `src-tauri/Cargo.toml` | Standalone Cargo workspace, so the POC stays out of the repo's workspace and lockfile. |

### Web MIDI subset

These members are the ones the Studio's call sites use. The rest of the spec is not implemented.

| Member | Used by |
|---|---|
| `navigator.requestMIDIAccess({ sysex })` | both transports |
| `access.inputs` / `access.outputs` (`Map`, read through `.values()`) | both transports |
| `port.id`, `port.name`, `port.state`, `port.open()`, `port.close()` | both transports |
| `access` `"statechange"` event | `browser-transport.ts`, to detect a disconnect |
| `input.addEventListener("midimessage")`, `input.onmidimessage`, `event.data` | both transports |
| `output.send(bytes, timestamp?)` | both transports |
| `output.clear()` | called as `clear?.()`, so it is optional |

### Rust commands

| Command | Purpose |
|---|---|
| `midi_ports` | Lists input and output ports with the `midir` port id and name. |
| `midi_open_input(id, onMessage)` | Connects an input and streams every message through a `tauri::ipc::Channel`. It calls `Ignore::None`, because `midir` drops SysEx by default. |
| `midi_close_input(id)`, `midi_open_output(id)`, `midi_close_output(id)` | Open and close ports. |
| `midi_send(messages, sentMs)` | Takes a batch of `{ id, bytes, atMs? }` or `{ id, clear: true }`. It sends immediate messages at once and queues timed ones. |
| `midi_stats` | Returns and resets the timing counters that the polyfill writes to the debug log. |

### Timing

- **One ordered queue in the page.** Every `send()` and `clear()` goes into one queue. Each batch is
  a single `invoke`, so messages reach Rust in `send()` order.
- **Absolute timestamps.** A Web MIDI timestamp is in `performance.now()` time. The polyfill converts
  it to Unix epoch milliseconds (`performance.timeOrigin + timestamp`). Rust converts that back to an
  `Instant`. IPC latency therefore does not move the note. An earlier version sent a relative delay,
  which added the whole invoke latency to every note.
- **Scheduler thread.** Timed messages go into a `BinaryHeap` ordered by deadline and sequence
  number. A thread waits on a `Condvar` until the next deadline. `clear()` removes that output's
  queued messages.

### Why not `tauri-plugin-midi`

[`tauri-plugin-midi`](https://github.com/specta-rs/tauri-plugin-midi) 0.3.1 also uses `midir` and
injects a polyfill. It enables SysEx and honours timestamps. It did not fit for three reasons:

- Each timed send becomes an independent tokio task that sleeps. There is no ordered queue, so a
  note-off and a note-on in the same millisecond can swap.
- It has no `clear()`.
- It polls the port list every second, and `requestMIDIAccess()` waits for the first poll.

## Webview checks

The polyfill logs a probe from inside the Tauri window on load:

```
isSecureContext=true locks=true Worker=function WebAssembly=object nativeWebMidi=false
```

Everything the Studio needs is present except Web MIDI, so no other workaround was needed. The Vite
debug-log route (`/__ep133-debug-log`) accepts the webview's requests: WKWebView sends
`Sec-Fetch-Site: same-origin`.

## Hardware results

Tested on 2026-12-09 on macOS with one EP-133 over USB, with no other client holding a file session.

| # | Criterion | Result | Evidence from `apps/studio/logs/ep133-debug.log` |
|---|---|---|---|
| 1 | Open the window and connect | Pass | `connect ok in 39 ms`. All four pad groups read in 448 ms. No `ignored frame` lines during the whole session. |
| 2 | Sample library lists slots and loads names in the background | Pass | Directory listed in 1,140 ms. 535 names in 10.55 s, in 34 jobs of about 300 ms each. |
| 3 | Audition plays a sample on the device | Pass (log) | The `play-sample` job and the pad auditions completed. Pad notes were heard on the device. Sample-library audition was confirmed only in the log. |
| 4 | Upload one WAV with progress, download it back as WAV | Pass | Uploaded to empty slot 099: 824,952 bytes, progress bar moved, read-back CRC matched. The downloaded WAV holds the same 824,952 bytes of audio (2 ch, 46,875 Hz, 16-bit). |
| 5 | Pattern playback timing | Pass | Straight 16th-note hats at 150 and 179 BPM sounded steady. An A/B against Chrome on the same pattern sounded the same. |

### Transfer rates against Chrome

| | Tauri | Chrome | Difference |
|---|---|---|---|
| Read (`read-sample`, 824,952 bytes) | 27.5 KB/s | ~32 KB/s | −14% |
| Read (upload read-back verification) | 28.8 KB/s | ~32 KB/s | −10% |
| Upload (PCM write) | 32.1 KB/s | ~35 KB/s | −8% |
| Sample names | 535 in 10.55 s | ~530 in ~10 s | same |

Each 320-byte page takes about 4 ms on the device. Another ~7 ms passes before the next request
leaves: Rust → channel → page → Worker/WASM → page → `invoke` → Rust. The `invoke` alone averages
about 1 ms, so the cost is spread along that path.

### Timing

| Measure | Value |
|---|---|
| Page to Rust, one way (`ipc`) | about 1 ms on average, 4 ms max |
| Scheduler lateness (`late`) | 2–4 ms on average, about 5.0 ms max in every 5 s window |

The 5 ms ceiling points to macOS timer coalescing on `Condvar::wait_timeout`. It was not audible in
the A/B test.

## Findings

- **Downloads save silently to `~/Downloads`.** The Studio's `<a download>` worked with no dialog:
  Tauri's default download handler saved the file. There is no "Save as" and no prompt before
  overwriting.
- **Drag and drop was not tested.** Tauri's window drag-drop handler is on by default
  (`dragDropEnabled`). Its docs say HTML5 drag and drop requires turning it off on Windows. On macOS
  it may already work.
- **Port changes are polled.** The polyfill calls `midi_ports` every second while a `MIDIAccess`
  exists, and fires `statechange` from the difference. Unplugging the device with the app open was
  not tested.
- **Studio bug, unrelated to Tauri.** In `apps/studio/src/stores/pads-store.ts`, `readPad` builds its
  status from `res.pads[0]`. The `pads` command returns the whole group, so selecting `C2` shows
  "C. in project 7: empty" even though the editor shows C2's slot correctly. The same happens in
  Chrome.

## Not verified

- The production build. The app was only run against the Vite dev server. The `tauri://` origin may
  behave differently for secure context, module Workers and WASM MIME types.
- Drag and drop, unplug and replug, long sessions, and more than one EP-133.
- Chrome rates were not measured again. The comparison uses earlier reference figures.

## What a real version needs

| Change | Size |
|---|---|
| **Production build.** Serve `apps/studio/dist` through Tauri's protocol (`frontendDist`). Check secure context, module Workers and WASM there. Replace the dev-only debug log. | M (1–2 days, highest risk) |
| **Port changes from CoreMIDI notifications** instead of the one-second poll. Test unplug and replug, and map bridge errors to `DOMException`s. | S–M |
| **Throughput.** Send raw bytes through the channel instead of JSON arrays, and batch inbound frames, to close the 8–14% gap. The larger option is running the file protocol in Rust (`koii-device` `DeviceFiles`) so the page leaves the loop. | S, or L for the Rust protocol |
| **Scheduler precision.** Run the scheduler thread at `QOS_CLASS_USER_INTERACTIVE` and spin for the last 1–2 ms before each deadline, as the old `apps/server/src/player.rs` did (`git show 4ea923f^:apps/server/src/player.rs`). Optional while A/B tests sound the same. | S |
| **Saving files.** Add a "Save as" for downloads and backups with `on_download` or the dialog and fs plugins. | S–M |
| **Drag and drop.** Test file drops on the sample library. Set `dragDropEnabled: false` if the native handler swallows them. | S |
| **Studio copy.** Messages such as "Open Studio in Chrome on localhost or HTTPS" should not appear in the desktop app. | XS |
| **Distribution.** Real icons, code signing, notarization, installers, an updater, Windows and Linux. WebView2 on Windows is Chromium-based and should expose Web MIDI itself, which would leave the polyfill off; its SysEx permission prompt is untested. | M–L |

## Running it

See [README.md](README.md).

## Sources

- Tauri 2: [project setup](https://v2.tauri.app/start/create-project/),
  [configuration files](https://v2.tauri.app/develop/configuration-files/),
  [config reference](https://v2.tauri.app/reference/config/),
  [calling the frontend from Rust (channels)](https://v2.tauri.app/develop/calling-frontend/).
- `tauri-plugin-midi`: [`src/polyfill.js`](https://github.com/specta-rs/tauri-plugin-midi/blob/main/src/polyfill.js)
  and [`src/lib.rs`](https://github.com/specta-rs/tauri-plugin-midi/blob/main/src/lib.rs).
- Locked versions: `tauri` 2.13.0, `midir` 0.11.2.
