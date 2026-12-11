# koko.133studio desktop (Tauri 2, macOS)

A desktop studio for your EP-133 K.O. II.

The Studio in a Tauri 2 window. WKWebView has no Web MIDI, so a TypeScript polyfill in
[`src/`](src/) implements the subset the Studio uses on top of the `midir` commands in
`src-tauri/src/main.rs`.

The plan: [PLAN.md](PLAN.md). The prototype's findings, as history: [POC_REPORT.md](POC_REPORT.md).

Only one client may hold the EP-133 file session: close Chrome tabs with the Studio, EP Sample Tool
and other MIDI tools first.

## Prerequisites

From the repo root:

- Rust, with the WebAssembly target: `rustup target add wasm32-unknown-unknown`.
- Node 22 and pnpm; the root `packageManager` pins the pnpm version.
- wasm-bindgen 0.2.130, either installed where `apps/studio/scripts/build-wasm.mjs` looks for it:

  ```sh
  cargo install --locked --version 0.2.130 --root target/koii-wasm-tools wasm-bindgen-cli
  ```

  or pointed at an existing 0.2.130 through `KOII_WASM_BINDGEN`.
- Dependencies: `pnpm install --frozen-lockfile`.

## Dev

From `apps/desktop`:

```sh
pnpm tauri dev
```

This builds the polyfill and the WASM bindings, starts Vite on `http://127.0.0.1:5175` and opens the
window. Port 5175 must be free, so stop any `pnpm dev:studio` first.

To run the Studio in Chrome at the same time, open `http://127.0.0.1:5175` in Chrome. Both clients
then append to the same debug log.

In dev, the polyfill's `[desktop]` lines go to
`~/Library/Logs/com.diegorv.koko.133studio/koko.133studio.log` (see [Logs](#logs)). The Studio's page
and Worker debug lines go there too, in release as well. Under `pnpm tauri dev` the host sink
replaces the POST to the Vite route; a Chrome tab on the dev server has no sink, so it still writes
`apps/studio/logs/ep133-debug.log`.

## Polyfill

The polyfill is the TypeScript in `apps/desktop/src/`, bundled by Vite into one IIFE at
`apps/desktop/dist/polyfill.js`. `pnpm tauri dev` and `pnpm tauri build` build it through their
`before*` commands, and `src-tauri` embeds that file as the window's initialization script.

There is no watch mode. After editing anything in `src/`, restart `pnpm tauri dev`.
`dist/polyfill.js` lives outside `src-tauri`, so the Tauri dev watcher does not see it.

Plain `cargo build` or `cargo test` on `src-tauri` does not run the `before*` commands. Run
`pnpm --filter @ep133/desktop build:polyfill` from the repo root first, or `build.rs` stops with the
same instruction.

## Build

From `apps/desktop`:

```sh
pnpm tauri build
```

The bundle lands at `src-tauri/target/release/bundle/macos/koko.133studio.app`.

## Logs

Dev and release builds write `~/Library/Logs/com.diegorv.koko.133studio/koko.133studio.log`, because
they share the identifier:

```sh
tail -f "$HOME/Library/Logs/com.diegorv.koko.133studio/koko.133studio.log"
```

Each file is capped at 5 MB; a full file is renamed to `koko.133studio.log_<date>.log` and the newest
five are kept. `pnpm tauri dev` also prints the lines on the terminal.

The file name is set explicitly in `main.rs`. The plugin derives the active file name with
`Path::with_extension("log")`, which replaces everything after the last dot, so its default name
`koko.133studio` would shorten to `koko.log`.

In dev and in release, the polyfill's `[desktop]` lines go to this file, through the `log_lines`
command. The Studio's page and Worker debug lines go there too, through the same command, in release
and under `pnpm tauri dev`. Under `pnpm tauri dev` the sink replaces the POST to the Vite route; a
Chrome tab on the dev server has no sink, so it still writes
`apps/studio/logs/ep133-debug.log`.

While MIDI is sent, the `timing` target writes a `lateness window` and a `lateness session` line
every 5 s, each naming four series: `wake` (deadline to the scheduler's wake time), `send` (deadline
to just before each send, read from the clock per entry), `late_on_arrival` (a scheduled time that
had already passed when the batch arrived, measured in Rust) and `ipc` (page send to command start).

The page's `clock` lines report the offset between its clock and Rust's: `clock offset=<µs>
width=<µs> samples=<n>` each time an estimate is adopted, `clock offset samples disagree, using the
tightest round trip` when no single offset fits the samples, and `clock discrepancy=<µs> us,
re-estimating` when a send's round trip contradicts the offset by more than 2 ms.

## Scheduler QoS

The scheduler thread runs at `QOS_CLASS_USER_INTERACTIVE`, so macOS schedules it ahead of background
work. Each start writes one `scheduler QoS:` line to the log with the state it got.

`EP133_SKIP_QOS=1` skips the call, so a timing run can record before and after from one build. Any
other value, or no value, applies QoS. In dev, from `apps/desktop`:

```sh
EP133_SKIP_QOS=1 pnpm tauri dev
```

An app opened from Finder or the Dock does not get the shell's environment. For the QoS-off run, quit
any running copy first (a second copy exits silently, see [Single instance](#single-instance)), then
start the binary inside the bundle from Terminal:

```sh
EP133_SKIP_QOS=1 "src-tauri/target/release/bundle/macos/koko.133studio.app/Contents/MacOS/ep133-desktop"
```

## Install and run

```sh
rm -rf "/Applications/koko.133studio.app"
cp -R "src-tauri/target/release/bundle/macos/koko.133studio.app" /Applications/
open "/Applications/koko.133studio.app"
```

The release app needs no dev server.

## Signing and permissions

`pnpm tauri build` signs the `.app` ad-hoc (`bundle.macOS.signingIdentity` `-`), with the hardened
runtime and the `com.apple.security.device.audio-input` entitlement from
`src-tauri/Entitlements.plist`. The hardened runtime is Tauri's default and is what notarization
would need later (PLAN.md D9), and macOS treats every audio input as the microphone, so the
entitlement is what lets the app open one under it.

`src-tauri/Info.plist` adds `NSMicrophoneUsageDescription`, the sentence macOS shows in the
permission prompt. It holds only that key because the file overrides the generated Info.plist.

macOS may ask for microphone permission again after each rebuild. An ad-hoc signature has no team
identity, so the grant is tied to the code hash, which changes with every build. This is accepted
(PLAN.md D9). To see the prompt again:

```sh
tccutil reset Microphone com.diegorv.koko.133studio
```

The release `.app` keeps the web inspector, because the `tauri` dependency has the `devtools`
feature: right-click, then Inspect Element. The feature calls private macOS API, which matters only
for App Store review, and the App Store is not planned. Turn it off before handing the app to
testers.

## Single instance

Only one copy runs per identifier. A second copy started with `open -n`, by running the binary
directly, or as a dev build exits with status 0 and shows nothing; the running copy comes to the
front.

Dev and release builds share the identifier and therefore the socket. While the release app runs,
`pnpm tauri dev` builds and then the dev app exits silently. The reverse also holds: a release app
started while a dev build runs exits. Quit one before starting the other.

The socket is `/tmp/com_diegorv_koko_133studio_si.sock`.

## Storage

Dev and release builds do not share localStorage or OPFS backups. Dev loads `http://127.0.0.1:5175`,
release loads the bundled origin, and WebKit keeps storage per origin.

## Identifier

Never change `com.diegorv.koko.133studio`. Changing it moves the app's storage, OPFS backup
checkpoints included ([PLAN.md](PLAN.md), R7).
