# Release build probe: `tauri://localhost` and the D3 outcome

Ticket 13. The release `.app` was built and run once on macOS with a throwaway probe, to retire R1
and R2 without the device and to choose the D3 fallback. This file states what the results file
shows; the probe itself is not on this branch.

## Reproducing

- Probe branch: `spike/prod-build-probe`, commit `70fd89ff79ed12af73fecc256863236cd51c3525`. It is
  local, never merged and never pushed. Tickets 26 and 27 rebuild the probe from it.
- The probe adds a `probe_log(line)` command to `apps/desktop/src-tauri/src/main.rs` that appends a
  line to `/tmp/ep133-prod-probe.ndjson`; a second window (`probe`) that loads
  `apps/studio/probe.html`, built as a second Vite input; and `apps/desktop/src-tauri/probe-init.js`
  as a second initialization script, which runs the real-Studio checks in the `main` window.

Prerequisite: wasm-bindgen 0.2.130, either installed where `apps/studio/scripts/build-wasm.mjs` looks
for it (`cargo install --locked --version 0.2.130 --root target/koii-wasm-tools wasm-bindgen-cli`,
from the repo root) or pointed at an existing 0.2.130 through `KOII_WASM_BINDGEN`. See
[the README](README.md#prerequisites).

Commands, from the repo root, on a checkout of `spike/prod-build-probe`:

```sh
pnpm install --frozen-lockfile
cd apps/desktop
pnpm tauri build
```

The bundle lands at `src-tauri/target/release/bundle/macos/EP-133 Studio.app`, relative to
`apps/desktop`.

Run, from `apps/desktop`:

```sh
rm -f /tmp/ep133-prod-probe.ndjson
open -n "src-tauri/target/release/bundle/macos/EP-133 Studio.app"
# wait 20 s, then quit this instance
```

This run set `KOII_WASM_BINDGEN` to a wasm-bindgen 0.2.130 under the main checkout's
`target/koii-wasm-tools/bin` and `CARGO_TARGET_DIR` to a shared directory, `target/shared-desktop`
under the main checkout, so its bundle was at
`$CARGO_TARGET_DIR/release/bundle/macos/EP-133 Studio.app`.

Results file: `/tmp/ep133-prod-probe.ndjson`, kept as `/tmp/ep133-prod-probe.final.ndjson`. One JSON
object per line with `page` (`probe` or `studio`), `scope` (`page` or `worker`), `item`, and `value`
or `error`. Opening and closing the window and the two human checks are the only things that need a
person; everything else ran on load.

## Results

`scope` is `page` or `worker`; `studio` in the page column is the real Studio window.

| Item | Scope | Expected | Result | Pass |
|---|---|---|---|---|
| `location.origin` | page (probe) | `tauri://localhost` | `tauri://localhost` | yes |
| `isSecureContext` | page (probe) | true | `true` | yes |
| `typeof navigator.locks` | page (probe) | object | `object` | yes |
| `navigator.locks.request("ep133-probe", { ifAvailable: true })` | page (probe) | resolves with a lock | `granted ep133-probe` | yes |
| `crypto.randomUUID` | page (probe) | a function that returns a UUID | `function: f7217f46-dfad-47d4-a965-ffb1010b1b87` | yes |
| OPFS `navigator.storage.getDirectory()` | page (probe) | resolves | `""` (the OPFS root directory has an empty name) | yes |
| OPFS `createWritable`, write, close, remove | page (probe) | resolves | `11 bytes written and closed` | yes |
| `self.isSecureContext` | worker | true | `true` | yes |
| `typeof self.__ep133ProbeInit` | worker | undefined (init scripts do not run in Worker scope) | `undefined` | yes |
| `crypto.randomUUID` | worker | a function that returns a UUID | `function: a501bd40-a257-4090-a2f6-76f6bdfe5cd5` | yes |
| OPFS `navigator.storage.getDirectory()` | worker | resolves | `""` | yes |
| OPFS `createWritable`, write, close, remove | worker | resolves | `11 bytes written and closed` | yes |
| Module Worker starts | worker | starts | `module Worker is running` | yes |
| Dynamic import of `koii_wasm.js` and `init()` | worker | resolves | `dynamic import and init() resolved` | yes |
| `content-type` of the built `koii_wasm_bg.wasm` (Vite `?url`) | page (probe) | `application/wasm` | `application/wasm` | yes |
| `WebAssembly.compileStreaming(fetch(url))` | page (probe) | resolves | `compiled 3 imports` | yes |
| Same-origin `fetch` of a built asset (`probe.html`) | page (probe) | 200 | `200 text/html` | yes |
| `fetch` of a missing path | page (probe) | – | `200 text/javascript body-is-index.html=true` | – |
| `audioWorklet.addModule` from a blob URL | page (probe) | resolves | `resolved` | yes |
| `navigator.mediaDevices` exists | page (probe) | exists | `undefined` | **no** |
| `navigator.clipboard` exists | page (probe) | exists | `object` | yes |
| `window.showSaveFilePicker` exists | page (probe) | absent | `undefined` | yes |
| Drop zone on drop | page (probe) | one line per drop with count, names, sizes, types | not exercised; hand check | – |
| Download button (`<a download>` click) | page (probe) | logs the click and saves a file | not exercised; hand check | – |
| `[data-studio-shell]` | page (studio) | present | `present` | yes |
| `aria-label` of `[aria-label^="Hardware connection:"]` | page (studio) | the trigger renders | `Hardware connection: Browser simulator` | yes |
| "Loading studio state…" after 10 s | page (studio) | gone | `absent` | yes |
| Every `p.text-te-red` inside `[data-studio-shell]` | page (studio) | none | `none` | yes |
| `.wasm` entry in `performance.getEntriesByType("resource")` and its `content-type` | page (studio) | the `.wasm` URL and its type | `none` / `no wasm resource` | n/a |
| `isSecureContext` (connect guard) | page (studio) | true | `true` | yes |
| `typeof navigator.requestMIDIAccess` (connect guard) | page (studio) | function | `function` | yes |
| `typeof navigator.locks` (connect guard) | page (studio) | object | `object` | yes |

The missing-path row confirms the R2 symptom in
[tauri#9975](https://github.com/tauri-apps/tauri/issues/9975): a path that does not exist returns
status 200 with the body of `index.html`, typed by the requested extension (`text/javascript` here).
A module or Worker URL that is built wrong therefore fails as a parse or MIME error, not as a 404.

The `.wasm` row could not be read from Resource Timing. Both windows reported zero resource entries
(`resource-timing`: `0 entries, wasm=none` on the probe page, `resource-count`: `0` in the Studio
window) even though the probe page fetched its own HTML, JS and WASM. So this webview exposes no
Resource Timing entries for `tauri://` loads, and the Studio window cannot report the URL of its own
`.wasm` fetch. The asset itself is served correctly: the probe page's `?url` import of the same
built `koii_wasm_bg.wasm` returns `application/wasm` and compiles with
`WebAssembly.compileStreaming`.

`navigator.mediaDevices` is `undefined` in this webview although the context is secure. That is a
finding outside the D3 trigger set. Only its existence was checked; `getUserMedia` was not called,
because the app had no `NSMicrophoneUsageDescription` yet (ticket 24).

On 2026-12-10, ticket 24 re-ran the same existence check on a release `.app` built with this
ticket's changes. That build is ad-hoc signed with the hardened runtime on
(`flags=0x10002(adhoc,runtime)`), carries the `com.apple.security.device.audio-input` entitlement,
and has `NSMicrophoneUsageDescription` in the bundle's `Info.plist`. It was built from ticket branch
commit `11385a3` (changes 1 to 6) plus commit `49151a3` on the local, never-merged branch
`spike/mediadevices-check`, which adds a temporary `probe_log(line)` command that appends to
`/tmp/ep133-mediadevices.ndjson` and an initialization script that waits for `DOMContentLoaded`
plus two seconds and checks existence only. The file holds one line:

```json
{"location_origin":"tauri://localhost","isSecureContext":true,"mediaDevices":"object","getUserMedia":"function","enumerateDevices":"function","getDisplayMedia":"function"}
```

`navigator.mediaDevices` exists in that build, and the three functions have the expected types. The
record says nothing about which of the two changes, the usage description or the entitlement, made
the difference.

Effect on the Studio, from the source: until `navigator.mediaDevices` exists, these do not work in
the desktop app.

- `audio/live-strip.ts`: `openDeviceInput` (the EP-133's USB audio), `openMicrophoneInput` and
  `openTabAudioInput` (through `getDisplayMedia`) each throw "audio input is unavailable" or "tab
  audio capture is unavailable". `designer-store.ts` `startRecording` uses one of the three for the
  Sample tab's "● Record EP-133", "Mic" and tab recording, and `audio/ep133-recorder.ts` takes
  `openDeviceInput` as its default input. `LiveStripEngine.start` (the live strip's listen button)
  also calls `openDeviceInput`.
- `audio/live-strip.ts`: `openPermittedDeviceInput`, which `LiveStripEngine.autoStartIfPermitted`
  calls, returns `null` without an error, so the live strip does not start by itself.
- `audio/preview-output.ts`: `outputs()` returns an empty list without an error, so the preview
  output picker lists no devices.

Follow-up owned by ticket 24: re-run the probe's `mediaDevices` line on the release `.app` with
`NSMicrophoneUsageDescription` and the audio-input entitlement (existence only, no `getUserMedia`
call). Ticket 24 did this on 2026-12-10; the result is above. HC-08 and HC-09 in ticket 40 are where
recording itself is checked.

## Hand checks for 26

These need a person at the keyboard, on a build of `spike/prod-build-probe`:

- Drop one file from Finder onto the probe window's drop zone. Expected: the page logs one `drop`
  line with the file count, name, size and type, for example
  `1 file(s): sample.wav (12345 bytes, audio/wav)`. Nothing is logged if the default Tauri drag-drop
  handler is not disabled, so a silent drop means the window builder lost
  `.disable_drag_drop_handler()`.
- Click the download button. Expected: a `download` line
  (`clicked <a download> for ep133-probe-download.txt`) and a file named
  `ep133-probe-download.txt` saved by the webview. Record where the file lands; macOS may save it
  without a prompt.
- In the Studio window, open "Hardware connection" and choose "Auto-connect EP-133" with no EP-133
  attached. Expected: the toast about the missing port pair ("No EP-133 MIDI port pair found. Check
  USB and power, then retry."), not the one about opening Chrome on localhost or HTTPS. The second
  would mean `BrowserTransport.connect` rejected on its secure-context guard.

## D3 outcome

**none — 27 closes as not needed.**

The trigger set is `isSecureContext`, the lock request, `crypto.randomUUID` and OPFS
`getDirectory`/`createWritable` in page and Worker scope. Every row passes:

- `isSecureContext` is `true` on the page and `true` in the Worker;
- `navigator.locks.request("ep133-probe", { ifAvailable: true })` resolved with
  `granted ep133-probe`, the same option shape `BrowserTransport.connect` uses for
  `ep133-file-session`;
- `crypto.randomUUID` is a function on the page and in the Worker and returned a UUID in both;
- OPFS `getDirectory` and `createWritable` resolved on the page and in the Worker.

Under the ticket's rule table, `isSecureContext` true plus a resolving lock request is the first
row, so no polyfill and no localhost server are needed. No trigger-set row failed while
`isSecureContext` was true, so there is no WebKit gap inside the trigger set. The one failed row,
`navigator.mediaDevices`, is outside the trigger set. It is a follow-up owned by ticket 24; see the
paragraphs after the results table.

The author's answer to the D3 open question is not recorded: the "Open questions" entry in ticket 13
is still unanswered. It does not matter while the outcome is `none`, but 27 must still check it
before starting anything that changes the origin or the guard.

## What this does not cover

The Studio's own file-session Worker (`api/ep133/worker.ts`) was not started: it begins only after
`connect` finds an EP-133 port pair and takes the lock, which needs the device (ticket 40). The
probe Worker imports the same WASM glue and exercises the same secure-context APIs, which is what
the D3 trigger set asks. Audio capture from a real EP-133, `getUserMedia` and the download path in
the running app are hand checks or later hardware runs.
