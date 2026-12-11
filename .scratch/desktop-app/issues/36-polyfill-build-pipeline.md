# 36: Build the TS polyfill into an embedded IIFE, retire the POC polyfill, keep CI green

**Status:** done

**Kind:** task · **Size:** M · **Wave:** 4 · **Plan refs:** Phase 2, Phase 3, D3, D4, D8, R6

**What to build:**

The Phase 2 build order. 15 wrote the `createWebMidi` factory and `createPollPortSource` in `apps/desktop/src/webmidi/` but wired nothing into the app. This ticket adds the bootstrap that installs them, builds it with Vite into one IIFE file, embeds that file in place of `apps/desktop/src-tauri/polyfill.js`, deletes the POC polyfill, and adds the build to the Tauri hooks and to CI in the same change, so CI never goes red.

What the POC does today, and what has to survive: `polyfill.js` is an unbundled IIFE that `main.rs` embeds with `.initialization_script(include_str!("../polyfill.js"))` on the `main` window built in `.setup()`. It returns at once in a non-top frame (`window.top !== window`). It logs a `webview probe:` line, then returns without installing anything when native `navigator.requestMIDIAccess` exists. It reaches Tauri through `window.__TAURI__.core` (`invoke`, `Channel`), so `app.withGlobalTauri` is `true` in `tauri.conf.json`. After 25 and 32, its `log()` goes through the `log_lines` app command.

1. **Bootstrap, test-first.** `apps/desktop/src/bootstrap.ts` exports `bootstrap(win, options)` and has no side effects at import. `win` is a structural subset of `Window` (`top`, `isSecureContext`, `navigator` with `userAgent`, `locks` and `requestMIDIAccess`), so tests pass plain objects. `options` is `{ log, createWebMidi, shims }`: `log(message)`, a `createWebMidi()` thunk that returns `{ requestMIDIAccess }`, and `shims: { name: string; install(): void }[]`. In order:
   - If `win.top !== win`, return. Nothing is installed, no shim runs, nothing is logged.
   - Run each shim's `install()` inside try/catch. A throw logs `shim <name> failed: <error>` and the next step still runs. This list is the hook point for code that must run even when native Web MIDI exists: 27's `navigator.locks` shim, 44's debug sink, 45's `showSaveFilePicker`.
   - If `win.navigator.requestMIDIAccess` already exists, leave it as it is and do not call `createWebMidi`. Otherwise call it once and set `win.navigator.requestMIDIAccess` to a wrapper around its `requestMIDIAccess` (cast; the factory's types do not match lib.dom's, see 15). The wrapper logs once, when the first call settles: `first requestMIDIAccess: inputs=<n> outputs=<m>` (the access's map sizes), or `first requestMIDIAccess failed: <error>`. It returns or rejects with exactly what the factory gave.
   - Log one start line, synchronously in this call: `bootstrap webmidi=<installed|native> isSecureContext=<bool> locks=<bool> ua=<userAgent>`. It replaces the POC's `webview probe:` line.
2. **Entry.** `apps/desktop/src/main.ts` is the only module with side effects and the only one that reads globals. It imports `invoke` and `Channel` from `@tauri-apps/api/core` and calls `bootstrap(window, …)` with:
   - ``log = (message) => invoke("log_lines", { lines: [`[desktop] ${message}`] }).catch(() => {})``. 25's command, one entry per call. A failed log call never breaks MIDI. The `[desktop]` tag replaces 32's `[tauri-poc]`;
   - `createWebMidi: () => createWebMidi({ invoke, createChannel: () => new Channel(), clock: performance, log, ports: createPollPortSource({ invoke, timers: { setInterval: (handler, ms) => window.setInterval(handler, ms) } }) })`. Channels are created at open time, inside the factory. The same `log` carries 15's port-transition lines (`port input appeared id=… name="…"` and the others), which 03's HC-15, 40, 49 and 57 read;
   - `shims`: empty, unless 27 took the polyfill option (item 7).

   Every IPC call reads `window.__TAURI_INTERNALS__` when it is made. The start line is the only call made while the init script runs, so its presence in the log proves at runtime that Tauri's scripts ran first. The source already says so: Tauri 2.13's `prepare_pending_webview` (`crates/tauri/src/manager/webview.rs`) pushes `__TAURI_INTERNALS__` and the IPC scripts, then appends the user's initialization scripts.
3. **Vite build.** In `apps/desktop`:
   - devDependency `vite` `^8.4.0` (the Studio's version);
   - `vite.config.ts` with `build.lib`: `entry: "src/main.ts"`, `formats: ["iife"]`, `name: "Ep133DesktopPolyfill"` (Vite requires a name for `iife`; the entry exports nothing, so no global is set), `fileName: () => "polyfill.js"`. Set `build.outDir: "dist"`, `publicDir: false` and `emptyOutDir: true`;
   - add `vite.config.ts` to `tsconfig.json`'s `include`. `vitest.config.ts` from 15 takes precedence for vitest, so the test setup does not change;
   - script `"build:polyfill": "vite build"`;
   - `pnpm install` at the repo root, and commit `pnpm-lock.yaml`.

   The output is `apps/desktop/dist/polyfill.js`. The root `.gitignore` already ignores `dist/`, so no `.gitignore` change. Nothing else writes to `apps/desktop/dist`: `frontendDist` is `../../studio/dist`.
4. **Rust.**
   - `apps/desktop/src-tauri/build.rs`: before `tauri_build::build()`, compute `<CARGO_MANIFEST_DIR>/../dist/polyfill.js`. Print `cargo:rerun-if-changed=<path>`, so that a deleted file reruns the script and hits this guard instead of the raw `include_str!` error. If the file is missing, panic with a message that names the path and the fix: `run \`pnpm --filter @ep133/desktop build:polyfill\``. Otherwise print `cargo:rustc-env=EP133_POLYFILL_PATH=<path>`. Plain `cargo build`, `cargo run` and `cargo test` do not run the `before*` hooks, which is why the guard exists. `include_str!` would fail anyway; the guard only makes the message clear.
   - In the window builder in the Rust entry module (today `.setup()` in `src/main.rs`; 21–25 may have moved code around it), use `.initialization_script(include_str!(env!("EP133_POLYFILL_PATH")))`. Change no other call in the chain.
   - Delete `apps/desktop/src-tauri/polyfill.js`. Rewrite the header comment of `src/main.rs`, which names `polyfill.js`, to point at `apps/desktop/src/`.
   - `tauri.conf.json`: set `app.withGlobalTauri` to `false`. Nothing reads `window.__TAURI__` any more. `capabilities/default.json` does not change: `log_lines` and the `midi_*` commands are app commands, which 25 shows are not checked against capabilities from local origins.
5. **Hooks**, in `tauri.conf.json` `build`. Prepend the polyfill build and keep the commands 01 and 11 wrote:
   - `beforeDevCommand`: `pnpm --filter @ep133/desktop build:polyfill && ` followed by 11's command. The polyfill build is a one-shot that finishes before Vite starts, and the Tauri CLI compiles the Rust app only once the dev URL answers, so the file exists by then.
   - `beforeBuildCommand`: `pnpm --filter @ep133/desktop build:polyfill && pnpm --filter @ep133/studio build`.
   - There is no watch mode. After editing `apps/desktop/src/`, restart `pnpm tauri dev`. The output folder is outside `src-tauri`, so the Tauri dev watcher does not see it.
6. **CI**, in `.github/workflows/desktop.yml` (02, 14, 15). Add a step `pnpm --filter @ep133/desktop build:polyfill`:
   - in job `test`, right before the `cargo test --locked --workspace --manifest-path apps/desktop/src-tauri/Cargo.toml` step. The root-workspace `cargo test` step does not compile `src-tauri` and needs nothing;
   - in job `tauri-build`, right before the `tauri build` step. 14 empties `beforeBuildCommand` there with `--config` (or a config file, whichever its step comment names), so the hook's polyfill build does not run.
   Both jobs already run `pnpm install --frozen-lockfile` earlier.
7. **27's outcome.** Read 27's result in `apps/desktop/SPIKE_PROD_BUILD.md`, and record which case applies under `## Comments`:
   - closed as not needed: nothing to do;
   - polyfill option: move its standalone `navigator.locks` shim function out of `polyfill.js` into `apps/desktop/src/shims/locks.ts`. It takes the window it patches as an argument and installs only when `navigator.locks` is missing. Register it in `main.ts`'s `shims`, and give it a vitest for the call the browser transport makes: `request(name, { ifAvailable: true }, callback)` gets a lock while the name is free and `null` while it is held;
   - localhost option: no code here. The release-app criterion below (log lines through `invoke`) proves that IPC works from that origin with 27's capability.
8. **Docs.**
   - `apps/desktop/README.md`: the polyfill is the TypeScript in `apps/desktop/src/`, built to `apps/desktop/dist/polyfill.js` by `pnpm tauri dev` and `pnpm tauri build`. Plain `cargo build` or `cargo test` on `src-tauri` needs `pnpm --filter @ep133/desktop build:polyfill` first. Restart `pnpm tauri dev` after editing `src/`. Polyfill lines in the log file are tagged `[desktop]`. Drop every mention of `src-tauri/polyfill.js` and `[tauri-poc]`.
   - `apps/desktop/PLAN.md`, Phase 2 build order: once the start line has shown up in both runs below, replace the "If it does not, keep `withGlobalTauri: true` and use `window.__TAURI__`" fallback with the confirmed fact. 04 leaves this to this ticket.
   - `POC_REPORT.md` stays as it is (history).

Behaviour that changes with the POC's deletion: the page-side `bridge 5s:` stats line and its `midi_stats` call go away (15's factory never invokes `midi_stats`; Rust logs its own stats in 33).

Out of scope: the factory and its tests (15, and 28, 35, 47, 49, 50 later); the Studio debug sink (44); the save picker and the dialog and fs plugin JS (45); the monotonic clock (46); the push port source and removing the poll (53); the Vite dev route `/__ep133-debug-log` in `apps/studio/vite.config.ts`; a watch mode for the polyfill; the deliberately broken CI check (42).

Test commands, from the repo root: `pnpm test:desktop`, `pnpm --filter @ep133/desktop typecheck`, `pnpm --filter @ep133/desktop build:polyfill`, `cargo test --locked --workspace --manifest-path apps/desktop/src-tauri/Cargo.toml`, and `pnpm tauri dev` / `pnpm tauri build` from `apps/desktop`. The log file is `~/Library/Logs/com.diegorv.koko.133studio/koko.133studio.log` (25).

**Blocked by:**

- [14: CI: unsigned tauri build job that builds the Studio once](14-ci-tauri-build-job.md)
- [15: Desktop TS/Vitest scaffold and the createWebMidi factory with POC parity](15-webmidi-factory-scaffold.md)
- [25: Production log file through tauri-plugin-log, with a log path for page lines](25-production-log-plugin.md)
- [27: Gated: the D3 secure-context fallback, re-probed until every item passes](27-d3-fallback.md)

**Unblocks:** 31, 43, 44, 45, 46, 53

**Parallel notes:**
- 32 edits `polyfill.js`, which this ticket deletes. If 32 is still open when this merges, its own gate closes it as superseded. If it merged first, its `[tauri-poc] port …` lines become the factory's `[desktop] port …` lines here, in the same format.
- 33 reworks the POC's stats consumer. If 33 has not landed, the log has no periodic timing line between this merge and 33.
- Shared files: `tauri.conf.json` (01, 11, 24, 27, 45); the window builder in the Rust entry module (21–25, 27, 45); the desktop workflow (02, 14, 15); the desktop `package.json` and `pnpm-lock.yaml` (01, 12, 15, 45); the README (11, 23, 24, 25, 32); PLAN.md (04, 25, 32). Merge one at a time.
- 44 and 45 add entries to `shims` in `src/main.ts`, and 45 also adds plugin JS to the bundle.

## Acceptance criteria

Agent part:
- [x] Tests are written first and seen failing, in `apps/desktop/src/__tests__/bootstrap.test.ts`, with plain fake `win` objects:
  - a non-top frame installs nothing, runs no shim and logs nothing;
  - with a native `requestMIDIAccess`, the same function stays, `createWebMidi` is not called, the shims run, and the start line says `webmidi=native`;
  - without one, `requestMIDIAccess` is installed, the shims run, and the start line says `webmidi=installed`;
  - a shim that throws is logged as `shim <name> failed: …`, and Web MIDI is still installed;
  - the first call that resolves with an access holding 1 input and 2 outputs logs `first requestMIDIAccess: inputs=1 outputs=2`, a second call logs nothing, and a first call that rejects logs the failure and rejects with the same error.
- [x] `pnpm test:desktop` and `pnpm --filter @ep133/desktop typecheck` pass. `grep -nE '(^|[^.[:alnum:]_])(window|navigator|performance|console|fetch|__TAURI__)([^[:alnum:]_]|$)' apps/desktop/src/bootstrap.ts` prints nothing.
- [x] `pnpm --filter @ep133/desktop build:polyfill` leaves exactly one file, `apps/desktop/dist/polyfill.js`. `grep -nE '^(import|export) ' apps/desktop/dist/polyfill.js` and `grep -nE '__TAURI__[^_]' apps/desktop/dist/polyfill.js` print nothing, and `git status --porcelain` lists nothing under `apps/desktop/dist`.
- [x] With `apps/desktop/dist` deleted, `cargo build --manifest-path apps/desktop/src-tauri/Cargo.toml` fails, and its output contains `pnpm --filter @ep133/desktop build:polyfill`. After `build:polyfill` it passes. Deleting the file again after a successful build gives the same message, not an `include_str!` error.
- [x] `apps/desktop/src-tauri/polyfill.js` is gone. `grep -rnE 'polyfill\.js|__TAURI__[^_]|tauri-poc' apps/desktop/src-tauri/src apps/desktop/src-tauri/tauri.conf.json` prints nothing. `grep -nE 'src-tauri/polyfill\.js|__TAURI__[^_]|tauri-poc' apps/desktop/README.md` prints nothing (the README does name `dist/polyfill.js`, see item 8). `tauri.conf.json` has `"withGlobalTauri": false`, and both `before*` commands start with `pnpm --filter @ep133/desktop build:polyfill &&` and still contain 01's and 11's commands. `capabilities/default.json` is unchanged.
- [x] Dev: with `apps/desktop/dist` deleted, `pnpm tauri dev` from `apps/desktop` builds the file and opens the window. After the connect screen loads, the log file has a new `[desktop] bootstrap webmidi=installed isSecureContext=true …` line and a `[desktop] first requestMIDIAccess: inputs=… outputs=…` line. No device needed.
- [x] Release: after `pnpm tauri build` from `apps/desktop`, the `.app` under `src-tauri/target/release/bundle/macos/`, started with no dev server, writes the same two lines. Under the localhost option this also proves IPC from that origin.
- [x] Port lines: with at least one MIDI port on the Mac (an EP-133, or an IAC Driver bus turned on in Audio MIDI Setup), the release run logs one `[desktop] port … appeared id=… name="…"` line per port after the first access. `grep -c '\[desktop\] port ' "$HOME/Library/Logs/com.diegorv.koko.133studio/koko.133studio.log"` gives the same count before and after 60 idle seconds. If the Mac has no MIDI port, record that under `## Comments`; 43 then sees the lines with the device.
- [x] `.github/workflows/desktop.yml` has the `build:polyfill` step right before the src-tauri `cargo test` step in job `test`, and right before the `tauri build` step in job `tauri-build`. It parses (`actionlint`, or `ruby -ryaml -e 'YAML.load_file(ARGV[0])' .github/workflows/desktop.yml`). Starting with no `apps/desktop/dist`, both jobs' `run:` commands pass when run locally on macOS in order (14's notes on `$RUNNER_TEMP` apply), and the output tails are pasted under `## Comments`.
- [x] 27's case (not needed, polyfill or localhost) is recorded under `## Comments`. If polyfill: `apps/desktop/src/shims/locks.ts` exists, is registered in `src/main.ts`, and has the vitest from item 7.
- [x] The README says what item 8 lists. PLAN.md's Phase 2 build order no longer has the `withGlobalTauri: true` fallback and states the runtime confirmation. `pnpm install --frozen-lockfile` passes, and `pnpm-lock.yaml` has `vite` under the `apps/desktop` importer.

Author part (an agent does it only if the author allows pushes to the fork; see the CI question below):
- [ ] The workflow is green with both jobs on a PR or a `feat/desktop-*` / `docs/desktop-*` branch, and the run is linked under `## Comments`.

## Open questions

- CI (02/14/42): may agents push throwaway branches and commits to the fork to prove the workflow, including the deliberately broken test? Should the desktop workflow be a required status check given its paths filter, and should the .app be uploaded as an artifact? Should the Rust toolchain be pinned with rust-toolchain.toml (it also affects the web deploy)?

## Comments

**Ticket 27's case: closed as not needed.** `apps/desktop/SPIKE_PROD_BUILD.md` ends `D3 outcome` with `none`: `isSecureContext` was true on the page and in the Worker, the `ep133-file-session` lock request resolved with `{ ifAvailable: true }`, and `crypto.randomUUID` and OPFS worked in both scopes. So no `navigator.locks` shim exists, `apps/desktop/src/shims/locks.ts` was not created, and `shims` in `src/main.ts` is `[]`. Both launches below report `locks=true` in the start line, which matches the spike.

**What was built.**

- `apps/desktop/src/bootstrap.ts`: `bootstrap(win, options)`; no side effects at import. Order: non-top frame returns before anything runs; shims in try/catch, each failure logged as `shim <name> failed: <message>`; native `requestMIDIAccess` kept as it is, otherwise the factory created once and its method wrapped so the first settled call logs `first requestMIDIAccess: inputs=<n> outputs=<m>` or `first requestMIDIAccess failed: <message>` and the wrapper returns or rejects with exactly what the factory gave; then the synchronous start line.
- `apps/desktop/src/bootstrap-target.ts`: **a path the ticket did not enumerate.** Type-only module (`PageNavigator`, `BootstrapTarget`). The acceptance grep matches any bare `navigator` token in `bootstrap.ts`, a property declaration included, so the structural subset of `Window` lives next door and `bootstrap.ts` only ever writes `win.navigator`. No runtime code; covered by the desktop typecheck and by the runtime tests passing real-shaped objects. Reasoned, not tested: nothing to exercise at runtime.
- `apps/desktop/src/main.ts`: the only side-effecting module. `log` is `invoke("log_lines", { lines: [\`[desktop] ${message}\`] }).catch(() => {})`; the same `log` goes to `createWebMidi`, so 15's port-transition lines reach the file with the `[desktop]` tag. `createWebMidi` gets `invoke` from `@tauri-apps/api/core`, `createChannel: () => new Channel()` (channels created at open time), `clock: performance`, and `ports: createPollPortSource` with `setInterval` forwarded to the page's timer. `shims: []`.
- `apps/desktop/vite.config.ts`: library mode, `entry: src/main.ts`, `formats: ["iife"]`, `name: "Ep133DesktopPolyfill"`, `fileName: () => "polyfill.js"`, `outDir: "dist"`, `publicDir: false`, `emptyOutDir: true`. Added to `tsconfig.json`'s `include`; `vitest.config.ts` still takes precedence, so the test setup is unchanged. Script `build:polyfill` is `vite build`.
- `apps/desktop/src-tauri/build.rs`: `cargo:rerun-if-changed=<.../dist/polyfill.js>`, a panic naming the path and `run \`pnpm --filter @ep133/desktop build:polyfill\`` when it is missing, then `cargo:rustc-env=EP133_POLYFILL_PATH=<path>`.
- `apps/desktop/src-tauri/src/main.rs`: only `.initialization_script(include_str!(env!("EP133_POLYFILL_PATH")))` and the header comment changed; the comment points at `apps/desktop/src/` and does not name the deleted file. Everything else in `.setup()` is untouched.
- `apps/desktop/src-tauri/polyfill.js` deleted. `tauri.conf.json`: `withGlobalTauri: false`; both `before*` commands now start with `pnpm --filter @ep133/desktop build:polyfill &&` and keep 01's and 11's commands. `capabilities/default.json` unchanged.
- `.github/workflows/desktop.yml`: `Build the desktop polyfill` (`pnpm --filter @ep133/desktop build:polyfill`) before `Test the desktop app crate` in `test`, and before `Build the desktop app` in `tauri-build`.
- README: a `## Polyfill` section (built by `pnpm tauri dev`/`build`, `dist/polyfill.js`, no watch mode, restart dev after editing `src/`, plain `cargo build`/`cargo test` needs `build:polyfill`), `[desktop]` tags, and no mention of `src-tauri/polyfill.js` or `[tauri-poc]`. PLAN.md's Phase 2 build order states the runtime confirmation instead of the `withGlobalTauri: true` fallback.

**Behaviour that went away with the POC.** The page-side `bridge 5s:` stat line and its `midi_stats` call are gone with the file; 33's Rust `timing` lines are the only periodic timing records.

**Tests, fail-first.** `apps/desktop/src/__tests__/bootstrap.test.ts` has the six acceptance cases and was written before `bootstrap.ts`; the first `pnpm test:desktop` run failed with `Cannot find module '../bootstrap'`. Every case was then proven able to fail by mutating the code one change at a time (each restored byte-identically afterwards): dropping the non-top guard fails the non-top test; inverting the native check fails the native, install, shim and both first-call tests; dropping the shim try/catch fails the throwing-shim test; logging every call instead of the first fails the second-call test; adding 1 to the input count fails the counts test. `pnpm test:desktop` → 9 files, 83 tests; `pnpm --filter @ep133/desktop typecheck` → exit 0; the `bootstrap.ts` global-token grep prints nothing.

**Build and Rust guard.** `build:polyfill` leaves exactly `apps/desktop/dist/polyfill.js` (11,668 bytes, IIFE, minified; no top-level `import`/`export`, no `__TAURI__` with a following non-underscore), and `git status --porcelain` lists nothing under `dist`. With `apps/desktop/dist` deleted, `cargo build --manifest-path apps/desktop/src-tauri/Cargo.toml` exits 101 with `.../apps/desktop/src-tauri/../dist/polyfill.js is missing; run \`pnpm --filter @ep133/desktop build:polyfill\``; after `build:polyfill` it exits 0; deleting only `polyfill.js` again exits 101 with the same message and no `include_str!` error (the guard, not the compiler). `cargo test --locked --workspace --manifest-path apps/desktop/src-tauri/Cargo.toml` → 12 passed.

**Dev launch** (`pnpm tauri dev` from `apps/desktop`, started with `apps/desktop/dist` removed; the hook built it). Log file lines, first two runs of the new bootstrap:

```
[2026-12-11][01:02:06][page][INFO] [desktop] bootstrap webmidi=installed isSecureContext=true locks=true ua=Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)
[2026-12-11][01:02:07][page][INFO] [desktop] port input appeared id=3183111917 name="EP-133"
[2026-12-11][01:02:07][page][INFO] [desktop] port output appeared id=2121919599 name="EP-133"
[2026-12-11][01:02:07][page][INFO] [desktop] first requestMIDIAccess: inputs=1 outputs=1
```

The window showed the Studio's connect screen (`/tmp/dev-connect.png`, taken with agent-desktop). The start line is the only `log_lines` call made while the init script runs, so its presence proves Tauri's IPC scripts were installed before ours with `withGlobalTauri: false`.

**Release launch.** `pnpm tauri build` from `apps/desktop` produced `koko.133studio.app` (15.14 MiB) at `$CARGO_TARGET_DIR/release/bundle/macos/` (shared target dir, as the brief sets: the default `apps/desktop/src-tauri/target/...` was not used). Started from `/Contents/MacOS/ep133-desktop` with no dev server:

```
[2026-12-11][01:04:36][page][INFO] [desktop] bootstrap webmidi=installed isSecureContext=true locks=true ua=Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)
[2026-12-11][01:04:36][page][INFO] [desktop] port input appeared id=3183111917 name="EP-133"
[2026-12-11][01:04:36][page][INFO] [desktop] port output appeared id=2121919599 name="EP-133"
[2026-12-11][01:04:36][page][INFO] [desktop] first requestMIDIAccess: inputs=1 outputs=1
```

That is the same two required lines plus one port line per port, and it proves IPC from the release origin (27's localhost case did not apply; 27 closed as not needed).

**Port-count check, 60 idle seconds.** `grep -c '\[desktop\] port ' "$HOME/Library/Logs/com.diegorv.koko.133studio/koko.133studio.log"` was `4` right after the release window loaded and `4` after 60 idle seconds (2 of the 4 came from the dev run). The release run logged exactly one `[desktop] port input appeared` and one `[desktop] port output appeared` and no `disappeared` or `renamed` line. The EP-133 was plugged in throughout.

**Auto-connect observation.** Neither run opened a port or sent MIDI by itself. In dev the app had been up 82 s before anything was clicked and in release 80 s; the new lines above were the only ones after the start-up lines — no `CoreMIDI client created: open input/output`, no `timing`/`lateness` and no `midi_send` line. The single `first requestMIDIAccess` at +1 s is the connect screen listing ports, which the ticket expects; it does not open them. So the 58 incident (HANDOFF, "The idle app connected by itself") did not reproduce here.

**Connect check in the release app.** The `Hardware connection: Browser simulator` combobox was opened with agent-desktop; a headless click is refused with `POLICY_DENIED` (`shows_menu`), so the explicitly requested click ran `--headed` (one window raise, nothing else). The menu's `Auto-connect EP-133` item clicked cleanly (`delivered_verified`, `effect: observed`). The screenshot `/tmp/release-connected.png` shows the Studio on the device: the panel badge `EP-133`, `Synced: project/group/pad · MIDI clk 102 for live BPM`, `Read EP-133`, and the sample bank listing `222 / 222 samples`. Log lines from that click:

```
[2026-12-11][01:06:35][ep133_desktop][INFO] CoreMIDI client created: open input 3183111917 (total 3)
[2026-12-11][01:06:35][ep133_desktop][INFO] CoreMIDI client created: open output 2121919599 (total 4)
[2026-12-11][01:06:35][timing][INFO] lateness window wake n=0 | send n=0 | late_on_arrival n=0 | ipc n=60 mean=1.72 p50=2.00 p99=2.52 max=2.52
[2026-12-11][01:06:35][timing][INFO] lateness session wake n=0 | send n=0 | late_on_arrival n=0 | ipc n=60 mean=1.72 p50=2.00 p99=2.52 max=2.52
```

The connect produced **no new `[desktop]` line**: the factory logs port transitions, reopens and send failures, and this connect changed no port. The `[desktop]` lines it did produce are the four above from load. The `open input`/`open output` client lines and the `timing ... ipc n=60` sample are Rust's, and they prove the factory's channels and `midi_send` worked against the device (the 222-sample listing is the device's answer). Nothing on the device was written: no upload, delete or project edit, and the app was stopped by PID right after the screenshot.

**CI, local run.** `ruby -ryaml -e 'YAML.load_file(...)'` parses the workflow. Both jobs were run from the repo root on macOS with the shared `CARGO_TARGET_DIR` and `KOII_WASM_BINDGEN`, starting with no `apps/desktop/dist`. `test` steps, in order, all exit 0: `pnpm install --frozen-lockfile`, `build:wasm`, `lint:studio`, Studio typecheck, `test:studio`, desktop typecheck, `test:desktop` (83 passed), root `cargo test --locked --workspace`, `build:polyfill`, `cargo test ... --manifest-path apps/desktop/src-tauri/Cargo.toml`. Tail of the last step, after the new polyfill step:

```
running 12 tests
...
test result: ok. 12 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s
```

`tauri-build` steps, all exit 0: `pnpm install --frozen-lockfile`, Studio `build`, the Studio-output check, `build:polyfill`, `tauri build --config '{"build":{"beforeBuildCommand":""}}'`, the bundle check. Tail:

```
    Bundling koko.133studio.app (.../target/shared-desktop/release/bundle/macos/koko.133studio.app)
    Finished 1 bundle at:
        .../target/shared-desktop/release/bundle/macos/koko.133studio.app (15.14 MiB)
```

`grep -c 'Running beforeBuildCommand' /tmp/ticket36/tauri-build.log` → `0`, so the override still skips the hook and the polyfill comes from its own step. Deviation, as in 14: the bundle check's `apps/desktop/src-tauri/target/release/bundle/macos/*.app` was run against `$CARGO_TARGET_DIR/release/bundle/macos/*.app`, because the shared target dir moves the bundle; the workflow keeps the default path a runner has.

**Node 22.** The CI jobs pin `node-version: 22` while this machine's default is 26.14.0. Under mise's 22.23.5 (`PATH` pointed at it, `node -v` → `v22.23.5`), `pnpm test:desktop` → 9 files, 83 tests passed. Node 26 still passes it too.

**Lockfile.** No `pnpm-lock.yaml` change was needed: `vite ^8.4.0` was already in `apps/desktop/package.json` and under the `apps/desktop` importer in the lockfile, so `pnpm install --frozen-lockfile` passes unchanged.

**Reasoned, not tested.** A rejected `log_lines` call (the `.catch(() => {})` in `src/main.ts` was never forced). `clock.timeOrigin` in a scheduled send (the timing lines above cover `ipc`; no pattern was played, so no scheduled note exercised the clock mapping — 46 and 50 cover that path). The `setInterval` return value (the poll source ignores it). A real shim in `src/main.ts` (`shims` is empty; the shim path itself is tested with fakes). The `include_str!(env!(...))` path on a machine where `CARGO_MANIFEST_DIR` differs from this worktree (it is absolute, built by `build.rs`; the release build and both launches here prove it end to end). The remote workflow run, including the unticked Author box. The 58 auto-connect incident was not reproduced, so its cause remains unconfirmed.
