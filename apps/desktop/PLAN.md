# koko.133studio desktop app: implementation plan

This plan turns the Tauri 2 proof of concept ([POC_REPORT.md](POC_REPORT.md)) into a desktop app for
daily use. The decisions below were made on 2026-12-10. Each one lists its reasons and the evidence
behind it.

Versions the plan was checked against: `tauri` 2.13.0, `midir` 0.11.2 (which depends on `coremidi`
0.9).

## Decisions

### D1. Scope and audience

| Question | Decision |
|---|---|
| Where the app lives | In the fork (`diegorv/koko.133studio`), built so that it could be proposed upstream later. |
| Who installs it | Only the author. |
| Platforms | macOS only. |

Reasons:

- Upstream's [WEB_FIRST_ARCHITECTURE.md](../../docs/architecture/WEB_FIRST_ARCHITECTURE.md) makes the
  web app the only official target, to avoid the cost of maintaining a desktop app (§2.2). The same
  paragraph leaves room for an external "local runtime shell" that reuses the core without changing
  it, if a standalone desktop release is ever needed. Upstream has no issues, no PRs and a single
  maintainer, so nothing can be agreed with them in advance.
- "Upstream-ready" sets one rule for every phase. **`apps/studio` never learns that Tauri exists.**
  The desktop app supplies standard web APIs: Web MIDI, and `showSaveFilePicker` for "Save as". Any
  Studio change must also be correct for the web app on its own. Each one gets its own commit and
  its own tests, so it can be proposed upstream or carried as a patch.
- One user removes signing, notarization, the updater and installers from scope (D9).
- macOS is the only platform the POC proved. Windows (WebView2 has native Web MIDI behind a
  permission prompt) and Linux (WebKitGTK has none) would each need their own spike. See
  [Out of scope](#out-of-scope).

### D2. Architecture: keep the Web MIDI polyfill (option A)

The web app keeps running the EP-133 file protocol in its Worker on WASM. Rust only supplies Web MIDI
through `midir`. A protocol in Rust (option B, `koii-device` `DeviceFiles`) and the hybrid (option C)
were rejected.

Reasons:

- **Most of the time per page is a fixed pause.** Both implementations pause 6 ms after each
  320-byte page:
  - on reads, `silence(6)` in `apps/studio/src/api/ep133/worker.ts` and the read pause in
    `crates/koii-device/src/files.rs`;
  - on writes, `UploadDelay::Page` in `crates/koii-device/src/protocol/upload.rs`.

  Chrome reads at ~32 KB/s, which works out to about 10 ms per page: about 4 ms on the device plus
  the 6 ms pause. The POC's 27.5 KB/s is about 11.6 ms per page. Both figures are estimates: the
  4 ms is inferred in POC_REPORT.md rather than measured, and the 10 ms assumes Chrome has no
  overhead of its own. So the real overhead is roughly 1–1.6 ms per page, and Chrome's rate is the
  ceiling for every option.
- **B would mean maintaining two copies of the device logic.** `DeviceFiles` shares the byte-level
  state machines with the WASM build.
  - It covers the directory with names, reading, uploading, deleting and auditioning a sample.
  - It also writes backups, but in a folder format rather than the Studio's ZIP with OPFS
    checkpoints.
  - It does not cover pads, rename or open-project.
  - It lacks the Worker's safety checks: PCM read-back after upload, the directory check after
    delete, and the `expectedName` guard on rename.

  About 14 jobs would have to be rewritten in Rust or brought in line with the Worker's. B is in
  effect the local backend that upstream retired in `4ea923f`.
- **C costs as much as B.** `HardwareDeviceTransport` already carries both notes and jobs.
- **Sending raw bytes over the channel gains almost nothing.** The POC's input channel is
  `Channel<Vec<u8>>` (`midi_open_input` in `main.rs`). `Vec<u8>` is `Serialize`, so it goes over the
  channel as a JSON array, and the threshold that applies is `MAX_JSON_DIRECT_EXECUTE_THRESHOLD`
  (8192), measured on the serialized string, not the raw 1024 one
  (`MAX_RAW_DIRECT_EXECUTE_THRESHOLD` in
  [`ipc/channel.rs`](https://docs.rs/tauri/2.13.0/src/tauri/ipc/channel.rs.html)). EP-133 frames are
  a few hundred bytes, so they still take the `eval` path.
- The 1.6 ms is measured before anything is changed (phase 6).

If B is ever needed, the seam already exists:
`createBrowserStudioTransport({ createHardwareTransport })` in `browser-studio-transport.ts`.

### D3. Production build

- **Phase 0 is a spike without the device.** Build the real `dist` with `tauri build` and run a probe
  inside the release `.app`. The probe checklist is in [phase 0](#phase-0--production-build-spike-no-device).
- **The fallback if `tauri://localhost` is not a secure context is decided after the spike.** The
  evidence conflicts:
  - [monochrome-music/desktop-app#14](https://github.com/monochrome-music/desktop-app/issues/14)
    measured `true` on macOS 26.5.
  - [pdfcraft#201](https://github.com/PDFCraftTool/pdfcraft/issues/201) measured `false` with Tauri
    2.11 and 2.12.
  - wry has no code that registers the scheme as secure.
  - `navigator.locks` is `[SecureContext]`. `browser-transport.ts` refuses to connect without it.
  - The Studio uses other APIs that need a secure context:
    - `crypto.randomUUID` (backup token, `worker.ts`);
    - OPFS with `createWritable` (backup checkpoints, `capture-backup.ts`);
    - AudioWorklet (`audio/ep133-recorder.ts`);
    - `getUserMedia`;
    - the clipboard.

  The two candidate fallbacks:
  - **`tauri-plugin-localhost`.** The Studio is unchanged. The cost: a loopback port that other local
    processes can reach, and Tauri's configured headers do not apply to it.
    - The page is served from an `http://localhost:<port>` origin, so IPC from it probably needs a
      capability with `remote.urls` (unverified). The
      [config reference](https://v2.tauri.app/reference/config/) documents `CapabilityRemote`.
    - The port becomes part of the storage origin, so changing it later loses the OPFS checkpoints
      and localStorage. That is the R7 failure.
  - **Polyfill the missing APIs.** Turn the Studio's guard into a pure feature check
    (`requestMIDIAccess` and `navigator.locks` exist), which keeps it free of any knowledge of Tauri.
    Then supply `navigator.locks` from the desktop app.
    - No port is opened.
    - It only works if WebKit does not also withhold `randomUUID`, OPFS and AudioWorklet. Phase 0
      checks each of them.
    - If they are withheld too, this fallback is out. It can only patch page scope anyway:
      `crypto.randomUUID` (the `capture-backup` job in `worker.ts`) and OPFS
      `getDirectory`/`createWritable` (`capture-backup.ts`, imported by the Worker) run inside the
      Worker, which initialization scripts do not reach. If either is withheld there, only the
      localhost option or a Studio change is left.
- **No CSP for now.** `app.security.csp` stays `null` (the default). The app loads only its own
  bundle. If one is added later, it needs:
  - `'wasm-unsafe-eval'` for the WASM;
  - `worker-src 'self' blob:` for the Workers;
  - `blob:` for the AudioWorklet in `audio/ep133-recorder.ts`.

Facts already confirmed from source:

- On macOS the production origin is `tauri://localhost`. `useHttpsScheme` only affects Windows and
  Android ([`protocol/mod.rs`](https://github.com/tauri-apps/tauri/blob/dev/crates/tauri/src/protocol/mod.rs),
  [config reference](https://v2.tauri.app/reference/config/)).
- `.wasm` is served as `application/wasm`. The type is sniffed from the `\0asm` magic bytes
  ([`mime_type.rs`](https://github.com/tauri-apps/tauri/blob/dev/crates/tauri-utils/src/mime_type.rs)).
  The wasm-bindgen glue also falls back to `WebAssembly.instantiate` when the MIME type is wrong.

### D4. Where shared code lives

| Item | Decision |
|---|---|
| Web MIDI polyfill | Stays in `apps/desktop` and is still injected as an initialization script. It is rewritten as a factory with no side effects at load, `createWebMidi({ invoke, createChannel, clock, timers, log })`, plus a small bootstrap that installs it on `navigator`. |
| Debug log in production | The bridge and the polyfill write to a file in `~/Library/Logs/<identifier>/`. The Studio's own debug log (`api/debug-log.ts`) also turns on when the host supplies a sink. This is a generic hook (for example `globalThis.__ep133DebugSink`), so the Studio still doesn't know about Tauri. In the web app nothing supplies a sink, and the log keeps working only in dev mode. Today `debugLogEnabled` is a constant fixed when the module loads, and the Worker imports it. Initialization scripts do not run inside Worker scopes. So the page decides at runtime and tells the Worker, which sends its lines back to the page, as it already does. |
| Studio copy that says "open Chrome" | One generic fix that is also right for the web: show the "allow SysEx permission" message only for a `NotAllowedError`, and show the real error otherwise. The polyfill rejects with proper `DOMException`s. |

Reasons:

- The current polyfill is one IIFE that patches `navigator`, starts timers and reads
  `window.__TAURI__` as it loads. It cannot be unit-tested.
- `browser-transport.ts` turns any `requestMIDIAccess` failure into "Allow it in Chrome's site
  settings", and `browser-studio-transport.ts` turns a failed `requestMIDIAccess({ sysex: true })`
  on the connect path into "Allow MIDI permission in your browser to connect hardware." In the
  desktop app that failure is a bridge error, so both messages mislead.
- `components/ui/toast.tsx` maps error text to toast keys by substring, so any rewording needs a test.

### D5. Device safety

- **`tauri-plugin-single-instance`**, registered before every other plugin
  ([docs](https://v2.tauri.app/plugin/single-instance/)).
  - On macOS it binds `/tmp/<identifier>_si.sock`, with `.` and `-` in the identifier replaced by
    `_`. For the planned identifier that is `/tmp/com_diegorv_koko_133studio_si.sock`
    ([source](https://github.com/tauri-apps/plugins-workspace/blob/v2/plugins/single-instance/src/platform_impl/macos.rs)).
  - It stops a second copy started with `open -n`, a directly run binary, or a dev build next to a
    release build. That last case relies on both builds using the same identifier.
  - LaunchServices already deduplicates a relaunch from Finder or the Dock, so the check has to use
    `open -n` or run the binary directly.
- **A generic Studio warning when unexpected frames arrive.** The Worker already traces "ignored
  frame from the EP-133" whenever its `receive` is unset (`worker.ts`, `scope.onmessage`). That
  covers the gaps between exchanges inside a running job, not only when no job is waiting.
  - CoreMIDI sends the device's replies to every client. So when another program talks to the
    EP-133, those replies show up here.
  - The Studio turns repeated unexpected frames into a visible warning: "another program may be
    using the EP-133".
  - A late reply after a timeout produces the same trace, so the warning needs a threshold, and the
    wording must not claim certainty.
  - During an open exchange, two kinds of frame are dropped without any trace:
    - one that does not match the pending request (`match_response` in
      `crates/koii-device/src/protocol.rs` returns `Ok(None)`, and `FileProtocol::receive` in
      `crates/koii-wasm/src/device.rs` passes it on);
    - a matching reply that arrives in the 2.5 s grace window after the deadline
      (`PendingRequest::receive` returns `None` while `grace` is set).
- **A hardware spike (H2)** reproduces the desktop app and Chrome on the device together, before the
  warning is finalised.

What cannot be done: CoreMIDI has no exclusive mode and no API to list a port's other clients, and
`midir` exposes neither ([midir#201](https://github.com/Boddlnagg/midir/issues/201)). Neither the
operating system nor the app can stop Chrome or Teenage Engineering's Sample Tool from opening the
same ports.

### D6. Desktop UX

| Item | Decision |
|---|---|
| "Save as" | **Studio (generic):** `components/ui/download.ts` uses the standard `showSaveFilePicker` when it exists, and falls back to `<a download>` otherwise. Chrome gains a real "Save as". **Picker first:** it is opened at the click, before the device job runs, because Chrome only allows it during transient user activation ([MDN](https://developer.mozilla.org/en-US/docs/Web/API/Window/showSaveFilePicker)). For a backup it opens in the "Backup device" click itself ([ADR-0001](../../docs/adr/0001-backup-save-flow.md)). A backup capture takes minutes, and the sample downloads and a backup wait for a device read first. So the user picks the destination, then the job runs, then the file is written. Cancelling the picker cancels the job before it touches the device. **Desktop:** the polyfill supplies `showSaveFilePicker` with `dialog.save()` and `fs.writeFile()`. **Backups:** marked saved only after the write succeeds, and protected only then. A failed write says "Backup not saved"; a failed device check says the backup was saved but not verified (ADR-0001). |
| Port changes | CoreMIDI notifications through the `coremidi` crate replace the one-second poll. |
| Drag and drop | Turn off Tauri's native drag-and-drop handler. The window is built in Rust (`main.rs`, `WebviewWindowBuilder`), and `app.windows` in the config is empty. So this is `.disable_drag_drop_handler()` on the builder; a `dragDropEnabled` config key would be ignored. The page then receives real `File` objects, which `SampleLibrary.tsx` already reads. |

Reasons:

- **Saving.** Every save in the Studio goes through `download.ts`. Its two helpers, `downloadAsset`
  and `downloadBlob`, have seven calls in five modules.
  - The call sites: `PatternEditor.tsx` (MIDI and MusicXML), `SongExportPanel.tsx` (MIDI and
    MusicXML), `SamplesBackupAliasesPanel.tsx` (one sample WAV, through
    `downloadAsset(fetchSampleWav(...))`), `sample-library-audio.ts` (one WAV, or a zip of several
    samples, through `downloadBlob`), and `browser-studio-transport.ts` (the backup zip, through
    `downloadBlob`).
  - Nothing exports aliases, whatever the panel's name says.
  - Pattern and song exports call `exportScore`, which runs in WASM only, so they do not wait for a
    device read. Only the sample WAV, the multi-sample zip and the backup do.
  - `showSaveFilePicker` creates or empties the chosen file before it resolves
    ([WICG File System Access](https://wicg.github.io/file-system-access/)). So a backup that fails
    or is cancelled after the pick leaves a 0-byte file, or destroys the older backup the user chose
    to overwrite.
  - Today `browser-studio-transport.ts` calls `protectSavedBackup` right after the click. Once a dialog
    can be cancelled, that marks a backup as saved when it was not.
  - `on_download` was rejected. Its handler is synchronous, so a dialog inside it risks blocking the
    main thread. It also cannot fix the backup bug.
  - The dialog plugin's `save` command adds the chosen path to the fs scope
    ([`commands.rs`](https://github.com/tauri-apps/plugins-workspace/blob/v2/plugins/dialog/src/commands.rs)).
    So the only permissions needed are `dialog:allow-save` and `fs:allow-write-file`.
- **Port changes.** `midi_ports` leaks clients: it calls `MidiInput::new` and `MidiOutput::new` on
  every call, and `coremidi` 0.9.2 (the version in `src-tauri/Cargo.lock`) has no active `Drop` for
  `Client`; the dispose call is commented out
  ([`client.rs`](https://docs.rs/crate/coremidi/0.9.2/source/src/client.rs)). So the two clients each
  poll makes are never disposed.
  - [`coremidi`](https://github.com/chris-zen/coremidi) `Client::new_with_notifications` delivers
    `SetupChanged`, `ObjectAdded` and `ObjectRemoved`, through `MIDIClientCreateWithBlock`. Apple
    documents that this block is called on an arbitrary thread
    ([MIDIClientCreateWithBlock](https://developer.apple.com/documentation/coremidi/midiclientcreatewithblock(_:_:_:))),
    so the callback must only signal the debounce.
  - The client must be created on a thread with a running run loop. In Tauri that is the main thread,
    during `setup`. A dedicated thread that runs a run loop and is started before the Tauri builder
    also meets the requirement. It must also be created before `midir` creates its own client
    ([midir#78](https://github.com/Boddlnagg/midir/issues/78)).
  - One plug event fires several notifications, so they are debounced and the port list is
    re-enumerated.
- **Drag and drop.** With the native handler on, wry consumes the drop and `dataTransfer.files`
  arrives empty
  ([`wkwebview/drag_drop.rs`](https://github.com/tauri-apps/wry/blob/dev/src/wkwebview/drag_drop.rs)).

### D7. Timing and throughput

- **Now:**
  - Run the scheduler thread at `QOS_CLASS_USER_INTERACTIVE`. This is one
    `pthread_set_qos_class_self_np` call, as in the retired `apps/server/src/player.rs`
    (`git show 4ea923f^:apps/server/src/player.rs`).
  - Record a lateness histogram in the log.
- **Gated:** the 2 ms spin before each deadline goes in only if p99 lateness, measured after the QoS
  change (phase 2 histogram), stays above 3 ms, or an A/B against Chrome shows audible jitter.
  - The POC's figures (2–4 ms average, 5 ms max, without QoS) suggest that p99 may already be above
    3 ms. The phase 2 histogram decides.
  - The spin must run with the `Outputs` lock released, because `midi_send` needs that lock.
  - `player.rs` already releases its lock before spinning.
- **Out of the plan:** raw-byte channels (see D2), unless the phase 6 measurement points at the IPC.
- **A correctness fix that is not deferred:**
  - Today the polyfill maps timestamps with `performance.timeOrigin + ts`, and Rust uses
    `SystemTime`.
  - A wall-clock adjustment (for example NTP) only skews note timing in a long session. The Mac
    sleeping makes notes collapse: the polyfill's `pump` sends `atMs = performance.timeOrigin +
    timestamp`, and `midi_send` compares it with `epoch_ms()` (`SystemTime`). After a sleep,
    `performance.now()` has not advanced but the wall clock has, so every scheduled note is already
    past due in Rust and is sent at once on the immediate path.
  - Phase 2 replaces this with an offset between two monotonic clocks. The first
    `requestMIDIAccess` estimates it by intersecting every round trip's bound: the page's clock is
    floored to 1 ms, so each `midi_clock` round trip leaves the offset inside an interval, and a
    slow round trip widens only its own bound instead of moving the result. The offset is
    re-estimated only when a resolved `midi_send` round trip contradicts it by more than 2 ms, since
    every such round trip is a free sample of the same offset.
  - The two monotonic clocks count the same ticks. WebKit's `performance.now()` is
    `MonotonicTime::now()` minus the time origin, and on Darwin that is `mach_absolute_time`
    ([`Performance.cpp`](https://github.com/WebKit/WebKit/blob/main/Source/WebCore/page/Performance.cpp),
    [`CurrentTime.cpp`](https://github.com/WebKit/WebKit/blob/main/Source/WTF/wtf/CurrentTime.cpp)).
    Rust's `Instant` on Darwin uses `CLOCK_UPTIME_RAW`
    ([`Instant`](https://doc.rust-lang.org/std/time/struct.Instant.html)), which `man clock_gettime`
    defines as identical to `mach_absolute_time`. Neither clock advances during sleep, so the offset
    between them is constant.
  - WKWebView coarsens `performance.now()` to 1 ms (`Performance::timeResolution`, which returns 1 ms
    unless the page is cross-origin isolated). The Studio sets no COOP or COEP headers, so it is not
    isolated. A round-trip offset estimate is therefore accurate to about 1 ms at best, and each
    refresh can move the offset, and with it note timing, by up to about 1 ms.
  - Not on a timer, a visibility change or a wake. Both clocks are the same ticks and both pause in
    sleep, so a re-estimate on wake would find the same offset. A new estimate can move note timing
    by up to about 1 ms in the middle of a pattern. The page has no wake event, and a gap between
    the wall clock and `performance.now()` shows a sleep only when the two clocks agree, which is
    exactly when nothing needs fixing. The receipt check catches the real failure, an offset that no
    longer matches Rust for any reason, and costs no timer and no extra invoke.

### D8. Testing

| Layer | How |
|---|---|
| Polyfill | Vitest in `apps/desktop`, with `apps/desktop` added to `pnpm-workspace.yaml`. A fake `invoke`, a fake channel and fake timers. The template is `apps/studio/src/api/__tests__/browser-transport.test.ts`. It owns the port diff and the `statechange` events, in the polyfill's `refresh()`. |
| Rust bridge | Scheduler and clock mapping become pure modules with `cargo test`. `src-tauri` stays a standalone Cargo workspace, so upstream's `Cargo.lock` is untouched. |
| Studio changes | Test-first in the existing `apps/studio` vitest setup. |
| Hardware | `HARDWARE_CHECKLIST.md`, created in phase 1 and run by hand at the end of every phase that touches the bridge or the build. Each run is recorded in the file with its date and results. |
| CI | One workflow on `macos-latest`, free because the fork is public. It runs on PRs and on pushes to the desktop branches. Steps: desktop and Studio vitest, `cargo test` for `src-tauri`, and an unsigned `tauri build`. |

Hardware checklist items:

- The POC's five criteria: connect; sample library with names; audition; upload and download a WAV;
  pattern timing.
- The production build.
- Unplug and replug the EP-133 with the app open.
- Chrome open with the Studio at the same time: the warning appears.
- Drag a WAV from Finder onto the library.
- "Save as" for a sample and for a backup, including cancelling the dialog.
- A 30-minute session that includes pattern playback.

### D9. Distribution

These are in scope:

- `tauri build` with ad-hoc signing, which Apple Silicon requires
  ([Tauri macOS signing](https://v2.tauri.app/distribute/sign/macos/)).
- A real icon made with `tauri icon` from a 1024 px source.
- `NSMicrophoneUsageDescription` in `Info.plist`, because `audio/live-strip.ts` calls
  `getUserMedia`.
- The microphone under the hardened runtime. `MacConfig` defaults `hardened_runtime` to `true`
  ([tauri-utils `config.rs`](https://github.com/tauri-apps/tauri/blob/tauri-v2.13.0/crates/tauri-utils/src/config.rs)),
  and the bundler passes `--options runtime` for any identity, the ad-hoc `-` included
  ([tauri-macos-sign `keychain.rs`](https://github.com/tauri-apps/tauri/blob/tauri-v2.13.0/crates/tauri-macos-sign/src/keychain.rs)).
  So it needs the `com.apple.security.device.audio-input` entitlement; the hardened runtime stays on
  and the release `.app` carries that one entitlement
  ([README](README.md#signing-and-permissions)).
- README steps for copying the `.app` to `/Applications`.

What that leaves out:

- An app built locally carries no quarantine attribute, so Gatekeeper does not block it.
- CoreMIDI and class-compliant USB MIDI need no entitlement outside the sandbox.
- With ad-hoc signing, macOS may ask for microphone permission again after each rebuild. This is
  accepted.

What other audiences would need (not planned):

- **A few testers:**
  - a DMG and a draft GitHub Release built with
    [tauri-action](https://github.com/tauri-apps/tauri-action);
  - testers allow the app under System Settings → Privacy & Security → "Open Anyway". On macOS 15
    and later, Control-click → Open no longer bypasses Gatekeeper.
- **The public:**
  - everything the testers need;
  - Developer ID ($99 a year), notarization and the hardened runtime;
  - [tauri-plugin-updater](https://v2.tauri.app/plugin/updater/) with its own signing key pair.

## Phases

Phases run in order. Every phase that changes behaviour follows the same rules:

- Its tests are written first.
- It ends with its acceptance criteria verified.
- A phase marked "hardware" ends with a run of the hardware checklist.

Sizes: XS under 2 h, S up to a day, M 1–3 days, L more than 3 days.

### Phase 0 — Production-build spike (no device)

**Scope:**

1. Add `apps/desktop/package.json` with `@tauri-apps/cli`, and add `apps/desktop` to
   `pnpm-workspace.yaml`. Set `bundle.active: true`, `bundle.targets: ["app"]` (the default `"all"`
   also builds a DMG), point `frontendDist` at `apps/studio/dist`, and build the release `.app` with
   `pnpm tauri build`, with the `devtools` feature on. Call `.disable_drag_drop_handler()` on the
   window builder too, because probe item 2 tests a Finder drop with the handler off. Phase 1 keeps
   both settings.
2. Add a temporary probe, through an initialization script or a probe page that is not committed.
   The probe needs its own output channel: under `tauri://` there is no `/__ep133-debug-log`
   endpoint, because `ep133DebugLogPlugin` in `apps/studio/vite.config.ts` registers it in
   `configureServer` only, and the Studio's debug log is off there too. So the POC polyfill's `log()`
   lines are lost, and the probe writes its results through a temporary Rust command.
   It logs:
   - `location.origin`, `isSecureContext`, `typeof navigator.locks`, and the result of
     `navigator.locks.request`;
   - the other secure-context APIs in D3: `crypto.randomUUID` and OPFS
     (`navigator.storage.getDirectory()` then `createWritable`), each on the page and inside a
     module Worker (the Worker scope is the one the polyfill cannot patch), plus
     `audioWorklet.addModule` from a blob URL, and whether `navigator.mediaDevices` exists;
   - whether initialization scripts run inside Worker scopes (expected: no);
   - that a module Worker starts and can run a dynamic `import()`;
   - the `content-type` of `koii_wasm_bg.wasm`, and that `instantiateStreaming` succeeds;
   - that a same-origin asset `fetch` succeeds;
   - whether a `fetch` to a missing path returns `index.html` (the failure mode in
     [tauri#9975](https://github.com/tauri-apps/tauri/issues/9975));
   - whether a blob `<a download>` saves a file;
   - whether `window.showSaveFilePicker` exists (it should not in WKWebView);
   - whether a Finder drop delivers `File` objects once `.disable_drag_drop_handler()` is set.
3. Load the real Studio in the release build. Check that the Worker and the WASM start and that the
   connect screen appears. Connecting needs the device, so that waits for phase 1.

**Acceptance:**

- Every probe item has a recorded result.
- The D3 fallback is chosen if `isSecureContext` or `navigator.locks` fails, and the spike is
  repeated with the fallback until every item passes.
- The polyfill fallback is ruled out if any Worker-scope API is withheld.

**Verification:** probe output pasted into a short `apps/desktop/SPIKE_PROD_BUILD.md`.

**Size:** S.

### Phase 1 — Production shell (hardware)

**Scope:**

- Rename the crate and the product from "POC".
- Pick the final bundle identifier and never change it. The webview's storage (localStorage, OPFS
  backup checkpoints) and the single-instance socket are keyed by it. Decided:
  `com.diegorv.koko.133studio`. An unbundled dev binary (`tauri dev`, `cargo run`) probably does
  not share WebKit storage with the `.app`, so OPFS checkpoints made in dev will not show up in
  release (unverified).
- `beforeBuildCommand` builds the WASM and the Studio. `frontendDist` points at `apps/studio/dist`.
- Bundle only the `.app` (`bundle.targets: ["app"]`).
- The D3 fallback, if phase 0 needed one.
- The `tauri-plugin-single-instance` plugin, which focuses the existing window when a second copy
  starts.
- `.disable_drag_drop_handler()` on the window builder.
- `NSMicrophoneUsageDescription`.
- An icon from `tauri icon`.
- **Minimum logging, so this phase can be verified.**
  - `tauri-plugin-log` with a LogDir target writes the log file to
    `~/Library/Logs/com.diegorv.koko.133studio/koko.133studio.log`: 5 MB per file, and a full file is
    renamed to `koko.133studio.log_<date>.log`, keeping the newest five. The file name is set
    explicitly, because the plugin's `with_extension("log")` would turn the default name into
    `koko.log`.
  - The POC polyfill's probe line goes to it through the `log_lines` command instead of the Vite
    endpoint, which does not exist under `tauri://`.
  - Phase 2 rebuilds this on top of the factory.
- **Port ids.** Log each port transition (appear, disappear, rename) with its `midir` id and name. One
  unplug and replug in this phase's hardware
  run shows whether the ids change across a replug, which phase 2 needs to reopen a port that comes
  back (R4).
- **`HARDWARE_CHECKLIST.md`.** Create it with the items in D8 and a table to record each run's
  results.
- Update the README: build, install, run.

**Acceptance:**

- A release `.app` copied to `/Applications` starts without the dev server.
- A second launch with `open -n` focuses the first window.
- Hardware checklist: the POC's five criteria, the production build and drag-and-drop all pass, and
  the log file shows the evidence.
- The port ids from one unplug and replug are recorded.

**Verification:** `tauri build`, then a hardware checklist run.

**Size:** M.

### Phase 2 — Polyfill and bridge hardening

**Build order.**

- The polyfill is written in TypeScript and built to an IIFE with Vite in library mode (format
  `iife`), into a file that `src-tauri` embeds with `include_str!`.
- A pnpm script, `build:polyfill`, produces that file. It runs:
  - in `beforeDevCommand` and `beforeBuildCommand`;
  - in CI before `cargo test`.
- `build.rs` fails with a clear message when the file is missing, because plain `cargo run` and
  `cargo test` do not run the `before*` commands. The guard only improves the error message:
  `include_str!` already fails the compile when the file is missing.
- The IIFE bundles `@tauri-apps/api/core`, plus the dialog and fs plugin JS needed in phase 5. It
  then needs only `window.__TAURI_INTERNALS__`, so `withGlobalTauri` is set to `false`.
- Tauri 2.13's `prepare_pending_webview` builds a new script list, pushes `__TAURI_INTERNALS__` and
  the IPC scripts first, and then appends the user's initialization scripts
  ([`manager/webview.rs`](https://github.com/tauri-apps/tauri/blob/tauri-v2.13.0/crates/tauri/src/manager/webview.rs)).
  Confirmed at runtime in 36: the start line and the first `requestMIDIAccess` line reach the log
  through `invoke` in both `tauri dev` and the release `.app`, so IPC works from an initialization
  script with `withGlobalTauri: false`.

**Scope, polyfill:**

- Rewrite it as the `createWebMidi` factory. Per-instance state, no timers at load.
- Errors become `DOMException`s, using the names in the
  [Web MIDI spec](https://webaudio.github.io/web-midi-api/):
  - `NotAllowedError` for a refused SysEx request, and for SysEx sent through an access that did not
    ask for it;
  - `InvalidStateError` from `send()` on a disconnected port.
  - The rest of the mapping, from the same spec:
    - `open()` on a disconnected port does not reject; the port's `connection` goes to `"pending"`;
    - `open()` on a port that is unavailable, because another program holds it, rejects with
      `NotAllowedError`;
    - a failure of the underlying system in `requestMIDIAccess` rejects with `InvalidStateError`.
- `send()` on a port that is connected but closed opens it implicitly, as the spec says, instead of
  throwing.
- Send failures on the Rust side are reported back. The port is marked disconnected, so the next
  `send()` throws synchronously. Today those failures are only `console.error`'d. The synchronous
  throw exists only for ports that the poll has already marked disconnected.
- Honour `sysex: false`. That needs per-access port objects over a shared native connection: the POC
  shares one module-level `ports` map across every access, and the Studio first calls
  `requestMIDIAccess({ sysex: false })` (`refreshMidiPorts` in `browser-studio-transport.ts`) and
  then `{ sysex: true }` to connect, so a check on the shared port objects would break connect.
- Reopen a port that comes back, matched the way phase 1's port-id evidence says. This is spec
  conformance only: the Studio has no auto-reconnect. `browser-transport.ts` closes both ports on a
  disconnect `statechange`, and a reconnect goes through a new `requestMIDIAccess` that matches ports
  by name.
- Fire `statechange` on the port as well as on the access.
- Use the monotonic clock offset from D7.
- Send log lines through `invoke` to `log_lines`, the Rust log file, replacing the phase 1 stopgap.

**Scope, Rust:**

- Split the scheduler and the clock mapping out of `main.rs` into modules with no Tauri or `midir`
  dependency.
- QoS `USER_INTERACTIVE` on the scheduler thread.
- A lateness histogram in `midi_stats`. This is new work: `Lateness` keeps only `count`, `total_us`
  and `max_us`, `midi_stats` resets it with `mem::take` on every call (which the polyfill makes every
  5 s), `run_scheduler` takes `now` at the top of the loop before the send, and `midi_send` never
  records sends that take the immediate path with a deadline already past. So no p50 or p99 exists
  today. The histogram must also record those late immediate-path sends, and keep a per-session total
  next to the 5 s window, or the p50, p99 and max that phase 2 asks for cannot be produced.
- The log appender from phase 1 (tauri-plugin-log's LogDir target, fed through `log_lines`), now fed
  by the factory instead of the stopgap, so it is built once.

**Acceptance:**

- Vitest covers:
  - send order across batches;
  - `clear()` removing only that output's messages;
  - `statechange` diffs;
  - error mapping;
  - `onmidimessage` opening the port implicitly;
  - the offset estimate intersecting per-sample bounds, because those samples exist only on the
    page.
- `cargo test` covers:
  - ordering by deadline and then by sequence number;
  - `clear` filtering;
  - the mapping using only monotonic clocks.
- Hardware:
  - The POC's five criteria pass.
  - Scheduler lateness is no worse than the POC's 2–4 ms average and 5 ms maximum.
  - The p50, p99 and maximum of the histogram after QoS are recorded, because they are the input to
    the phase 7 gate.

**Verification:** both test suites, then a hardware checklist run.

**Size:** M.

### Phase 3 — CI

**Scope:** `.github/workflows/desktop.yml` on `macos-latest`.

- Copy `deploy-web.yml`'s toolchain steps: pnpm with cache, the `wasm32-unknown-unknown` target, and
  `wasm-bindgen-cli` 0.2.130 cached under `target/koii-wasm-tools`, as
  `apps/studio/scripts/build-wasm.mjs` expects.
- Build the WASM and the Studio once with the Studio's `build` script, which already runs
  `build:wasm`, `tsc -b` and `vite build`. The `tauri build` step reuses that output; skip
  `beforeBuildCommand` there with `--config` or an environment flag.
- `build:polyfill`.
- Studio and desktop vitest.
- `cargo test` for `apps/desktop/src-tauri`, using `swatinem/rust-cache`.
- An unsigned `pnpm tauri build`.
- It runs on PRs and on pushes to `feat/desktop-*` and `docs/desktop-*`.
- `deploy-web.yml` stays manual-only.

**Acceptance:** the workflow passes on the branch. A deliberately broken polyfill test fails it once
before the workflow is merged.

**Size:** S.

### Phase 4 — Port changes from CoreMIDI notifications (hardware)

**Scope:**

- A `coremidi` client with notifications, created on the main thread in `setup` before any `midir`
  client.
- Notifications are debounced, about 100 ms. Then the bridge re-enumerates and pushes the port list
  to the polyfill through a channel.
- Remove the poll.
- Includes spike **H1** (below).

**Acceptance:**

- Unplug with the app open: the Studio shows the disconnect within 1 s, and `send()` throws.
- Replug: the device reconnects without restarting the app. This means the user runs Auto-connect
  again from the connection menu (`ConnectionMenu.tsx`); the Studio does not reconnect by itself. If
  the port ids change across a replug, the reconnect still works.
- For listing ports only: no new CoreMIDI client is created while the device stays plugged in. Each
  open creates one, because `midi_open_input` and `midi_open_output` call `MidiInput::new` or
  `MidiOutput::new`, and midir's `connect` consumes it.

**Verification:** a port-diff vitest test in `apps/desktop`, then a hardware checklist run with
unplug and replug.

**Size:** S–M.

### Phase 5 — Generic Studio changes, with the desktop parts they need (hardware)

Each item below is its own commit, test-first in `apps/studio`, and correct for the web app without
the desktop app.

**5a. Error copy.** Use the permission message only for a `NotAllowedError`, and show the real error
otherwise. That covers both blanket messages, in `browser-transport.ts` and in the connect path of
`browser-studio-transport.ts`. Add tests for the toast substring mapping in `toast.tsx`.

**5b. Debug sink.**
- `api/debug-log.ts` decides at runtime: dev mode, or a host sink present. The desktop bootstrap
  supplies the sink.
- The page tells the Worker at start-up whether logging is on. The Worker keeps sending its lines to
  the page, which forwards them to the sink.
- There is no page-to-Worker start-up message today: `PageMessage` in
  `apps/studio/src/api/ep133/messages.ts` is `run`, `frame` or `cancel`, so this needs a new variant.
  The Vite debug route refuses requests without `Sec-Fetch-Site: same-origin`, and it exists only in
  the dev server.

**5c. "Save as".**
- `download.ts` uses `showSaveFilePicker` when it exists, and `<a download>` otherwise.
- The picker opens at the click, before the device job, and the bytes are written once the job
  finishes (D6). For a backup it opens inside the "Backup device" click, before the capture
  ([ADR-0001](../../docs/adr/0001-backup-save-flow.md)).
- `downloadAsset` takes a `Promise<BinaryAsset>`, so the device job has already started when the
  helper runs. Picker-first needs the helper to take a function that starts the job instead.
- Cancelling the picker cancels the job. For a backup, no capture starts and nothing is written;
  D6 records what Chrome leaves at the destination.
- The backup flow calls `protectSavedBackup` only after the write succeeds. A failed check reports
  the backup as saved but unverified, not as a failed backup.
- If the write fails, the backup stays unprotected and the Studio says so (the save helper's
  "Couldn’t save the file", then "Backup not saved").
- The desktop polyfill supplies `showSaveFilePicker`:
  - `createWritable` → `write` → `close`, the subset the Studio uses;
  - it is backed by `dialog.save()` and `fs.writeFile()`;
  - the plugins `tauri-plugin-dialog` and `tauri-plugin-fs` are added, with only the capabilities
    `dialog:allow-save` and `fs:allow-write-file`.

**5d. Warning about another client.**
- Run spike **H2** first, with the 5b log turned on.
- Then the Worker counts unexpected frames whether or not logging is on. Today they are only
  traced, and only when the debug log is enabled.
- A counter in `scope.onmessage` does not see the frames dropped during an open exchange or in the
  grace window (D5).
- The Worker reports them to the page using a threshold chosen from H2's data, and the Studio shows
  a non-blocking warning.

**Acceptance:**

- The Studio tests pass.
- In Chrome, "Save as" opens the native picker for a sample and for a backup (for a backup, in the
  "Backup device" click; [ADR-0001](../../docs/adr/0001-backup-save-flow.md)).
- Cancelling the picker starts no device job.
- In the desktop app, the same flows open the macOS save panel.
- H2 recorded, and the warning appears when Chrome talks to the device while the desktop app is
  idle.

**Verification:** tests, then a hardware checklist run, with the Chrome coexistence item.

**Size:** M.

### Phase 6 — Throughput measurement (hardware)

**Scope:** spike **H3** (below).

**Acceptance:**

- A breakdown of the per-page overhead, recorded in this file or in the POC report.
- If one cause dominates and the fix keeps the 6 ms pause and stays inside `apps/desktop`, it is
  made, then measured again.
- A fix that needs a Studio or Worker change is written up as a proposal instead.
- If no cause is clear, the gap is accepted and the phase is closed.

**Size:** S.

### Phase 7 — Gated: spin before each deadline

**Starts only if** the phase 2 histogram shows p99 lateness above 3 ms, or an A/B against Chrome
sounds different.

**Scope:** port `Control::wait_until` from the retired `player.rs`: wait until `deadline − 2 ms`,
release the lock, then spin until the deadline. This is not a straight copy: the POC queue is one
heap that `midi_send`, the `clear` path and `midi_close_output` change under the same mutex. After
releasing the lock to spin, the scheduler must re-lock, peek again, and pop only if the head is still
due.

**Acceptance:** p99 lateness under 1 ms, with no audible change in the A/B. After a spin to the
deadline, lateness measured at the send call is near zero by construction, so the A/B against Chrome
is the real check.

**Size:** XS.

## Risks and the spikes that retire them

| # | Risk | Impact | Retired by |
|---|---|---|---|
| R1 | `tauri://localhost` is not a secure context, so `navigator.locks` is missing and the Studio refuses to connect. | Blocks the production build. | Phase 0. Then the D3 fallback, which retires this only if the Worker-scope APIs pass too. |
| R2 | Module Workers or WASM fail under `tauri://`, for example a missing asset that falls back to `index.html`. | Blocks the production build. | Phase 0. |
| R3 | `coremidi` notifications do not arrive, or clash with `midir`'s own CoreMIDI client in the same process. | Hot-plug falls back to an improved poll. | A first step in phase 4: notifications only, logged, before the poll is removed. |
| R4 | The EP-133's CoreMIDI unique id changes across unplug and replug. | The Studio matches ports by name on every connect (`EP133` name test in `browser-transport.ts`, `portArg` match in `browser-studio-transport.ts`), so ids that change only affect the polyfill's automatic reopen and port objects held from before the replug. | The phase 1 port-id log, confirmed by H1. |
| R5 | Another client can wedge the device without sending frames we can see. | The warning cannot be trusted, so it shrinks to documentation. | H2. |
| R6 | Upstream rebases change the Studio APIs the polyfill relies on, or the strings the toasts match. | The desktop app breaks silently. | Phase 2 tests, phase 3 CI, phase 5a toast tests. |
| R7 | Changing the bundle identifier moves the webview's storage, and with it the OPFS backup checkpoints. | Data loss. An unbundled dev binary probably does not share that storage with the `.app` either (unverified). | Fix the identifier in phase 1 and never change it. |
| R8 | WKWebView coalesces the Worker's `setTimeout(6)`, so the gap is in the browser engine and cannot be fixed from `apps/desktop`. | The 8–14% gap stays (−14% read, −10% read-back, −8% upload). H3 reads one sample, so it does not cover the upload path. | H3. The gap is accepted in that case. |
| R9 | Upstream declines the generic Studio changes. | The fork carries them as patches. | Small, separate, tested commits (phase 5). The desktop app only loses "Save as" without 5c. |
| R10 | Picking the destination before a minutes-long backup feels wrong in use. | A UX regression in Chrome. Option (c) would bring back the false "backup complete": `protectSavedBackup` runs right after `downloadBlob` today, before anything is known to be written. | Phase 5 hardware run. Option (a) is chosen now, and [ADR-0001](../../docs/adr/0001-backup-save-flow.md) records the flow and the reopen condition. If the run says it feels wrong, reopen 16 with that evidence before Phase 5 closes. |

### Hardware spikes

**H1 — Unplug and replug (phase 4).** With the app open and a pattern playing:

1. Unplug the EP-133 and plug it back in, three times.
2. Log the CoreMIDI unique ids, the notifications received and how long they take.
3. Record whether the Studio reconnects and whether a file job resumes or fails cleanly.

**H2 — Two clients on one device (phase 5).**

1. Connect the desktop app. Then open the Studio in Chrome and run a sample-library refresh there.
2. Record:
   - whether the desktop Worker traces unexpected frames;
   - how many, and how fast;
   - whether the EP-133 wedges, and how to recover it (reconnect or power cycle).
3. Repeat with the desktop app mid-transfer.
4. If the device can wedge with no unexpected frames visible, 5d becomes a note on the connect
   screen.

**H3 — Where the 1.6 ms per page goes (phase 6).** Read one ~800 KB sample with timestamps at:

1. the `midir` input callback;
2. the channel send;
3. the polyfill's `midimessage` dispatch;
4. the Worker's receive;
5. the actual duration of the Worker's `silence(6)`;
6. the arrival of `midi_send`;
7. the moment the command starts running;
8. the `midir` send.

Commands without `async` run on the main thread, which they share with WKWebView and the CoreMIDI
notifications ([Calling Rust](https://v2.tauri.app/develop/calling-rust/)). For a synchronous
command, step 6 (arrival of `midi_send`) and step 7 (command start) are the same main-thread moment,
because Tauri dispatches the command in the URL-scheme callback (`ipc/protocol.rs`, unverified).
`#[tauri::command(async)]` moves the execution after that hop, not the hop itself. Steps 3–5 are taken from `performance.now()`, which is coarsened to
1 ms, so they need averaging over many pages. The Worker taps (steps 4 and 5) need a throwaway
Studio patch outside `apps/desktop`, run against the dev server.

Compare with the same read in Chrome, measured again rather than taken from the reference figures.

## Out of scope

- Windows and Linux.
- Running the protocol in Rust (option B) and the hybrid (option C).
- Raw-byte IPC channels, unless H3 points at the IPC.
- Developer ID, notarization, DMG, the updater, GitHub Releases, the Mac App Store and the sandbox.
- A CSP. Possible later hardening; D3 lists what it would need.
- More than one EP-133 at a time.
- Replacing the bridge with `tauri-plugin-midi`. The POC report gives the reasons.
- Opening an upstream PR. After phase 5, an issue upstream may propose the generic Studio changes
  and the "local runtime shell" (§2.2), with POC_REPORT.md as evidence. That is a separate decision.
- The `pads-store.ts` `readPad` bug found during the POC. It is a Studio bug unrelated to the
  desktop app; [ticket 59](../../.scratch/desktop-app/issues/59-studio-readpad-selected-pad.md)
  tracks it.
- The browser-tab audio features (`getDisplayMedia` in `audio/live-strip.ts`). They will not work in
  WKWebView, and that is accepted.

## Sources

- Tauri 2:
  - [config reference](https://v2.tauri.app/reference/config/)
  - [single-instance](https://v2.tauri.app/plugin/single-instance/)
  - [dialog](https://v2.tauri.app/plugin/dialog/)
  - [file system](https://v2.tauri.app/plugin/file-system/)
  - [macOS signing](https://v2.tauri.app/distribute/sign/macos/)
  - [updater](https://v2.tauri.app/plugin/updater/)
  - [GitHub pipeline](https://v2.tauri.app/distribute/pipelines/github/)
  - [icons](https://v2.tauri.app/develop/icons/)
- Tauri source:
  - [`protocol/mod.rs`](https://github.com/tauri-apps/tauri/blob/dev/crates/tauri/src/protocol/mod.rs)
  - [`mime_type.rs`](https://github.com/tauri-apps/tauri/blob/dev/crates/tauri-utils/src/mime_type.rs)
  - [`ipc/channel.rs` 2.13.0](https://docs.rs/tauri/2.13.0/src/tauri/ipc/channel.rs.html)
  - [`WebviewWindowBuilder::on_download`](https://docs.rs/tauri/2.13.0/tauri/webview/struct.WebviewWindowBuilder.html)
  - [`manager/webview.rs` 2.13.0](https://github.com/tauri-apps/tauri/blob/tauri-v2.13.0/crates/tauri/src/manager/webview.rs)
  - [tauri-utils `config.rs` 2.13.0](https://github.com/tauri-apps/tauri/blob/tauri-v2.13.0/crates/tauri-utils/src/config.rs)
  - [tauri-macos-sign `keychain.rs` 2.13.0](https://github.com/tauri-apps/tauri/blob/tauri-v2.13.0/crates/tauri-macos-sign/src/keychain.rs)
  - [dialog `commands.rs`](https://github.com/tauri-apps/plugins-workspace/blob/v2/plugins/dialog/src/commands.rs)
  - [single-instance macOS](https://github.com/tauri-apps/plugins-workspace/blob/v2/plugins/single-instance/src/platform_impl/macos.rs)
- wry:
  - [`wkwebview/drag_drop.rs`](https://github.com/tauri-apps/wry/blob/dev/src/wkwebview/drag_drop.rs)
  - [`wkwebview/download.rs`](https://github.com/tauri-apps/wry/blob/dev/src/wkwebview/download.rs)
- MIDI:
  - [midir CoreMIDI backend](https://github.com/Boddlnagg/midir/blob/master/src/backend/coremidi/mod.rs)
  - [midir#201](https://github.com/Boddlnagg/midir/issues/201)
  - [midir#78](https://github.com/Boddlnagg/midir/issues/78)
  - [coremidi notifications example](https://github.com/chris-zen/coremidi/blob/master/examples/notifications.rs)
  - [coremidi 0.9.2 `client.rs`](https://docs.rs/crate/coremidi/0.9.2/source/src/client.rs)
  - [Apple MIDIClientCreateWithBlock](https://developer.apple.com/documentation/coremidi/midiclientcreatewithblock(_:_:_:))
- Secure-context reports:
  - [monochrome-music/desktop-app#14](https://github.com/monochrome-music/desktop-app/issues/14)
  - [pdfcraft#201](https://github.com/PDFCraftTool/pdfcraft/issues/201)
  - [tauri#9975](https://github.com/tauri-apps/tauri/issues/9975)
  - [Web Locks on MDN](https://developer.mozilla.org/en-US/docs/Web/API/Web_Locks_API)
- Web standards:
  - [Web MIDI spec](https://webaudio.github.io/web-midi-api/)
  - [`showSaveFilePicker` on MDN](https://developer.mozilla.org/en-US/docs/Web/API/Window/showSaveFilePicker)
  - [WICG File System Access](https://wicg.github.io/file-system-access/)
- Clocks:
  - [WebKit `Performance.cpp`](https://github.com/WebKit/WebKit/blob/main/Source/WebCore/page/Performance.cpp)
  - [WebKit `CurrentTime.cpp`](https://github.com/WebKit/WebKit/blob/main/Source/WTF/wtf/CurrentTime.cpp)
  - [Rust `Instant`](https://doc.rust-lang.org/std/time/struct.Instant.html)
- [Tauri: Calling Rust from the frontend](https://v2.tauri.app/develop/calling-rust/), for which
  thread a command runs on.
- Distribution:
  - [GitHub Actions billing](https://docs.github.com/en/billing/managing-billing-for-your-products/about-billing-for-github-actions)
  - [Apple: Gatekeeper and "Open Anyway"](https://support.apple.com/en-us/102445)
- Repo: [WEB_FIRST_ARCHITECTURE.md](../../docs/architecture/WEB_FIRST_ARCHITECTURE.md),
  [POC_REPORT.md](POC_REPORT.md), and commit `4ea923f`, which retired `apps/server`.
