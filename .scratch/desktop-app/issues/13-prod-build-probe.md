# 13: Phase 0 spike: probe the release .app and choose the D3 outcome

**Status:** ready-for-agent

**Kind:** spike · **Size:** S · **Wave:** 2 · **Plan refs:** Phase 0, D3, D6, R1, R2

**What to build:**

Retire R1 and R2 without the device. Probe the release .app that 01 builds, served from `tauri://localhost`, and write `apps/desktop/SPIKE_PROD_BUILD.md` with the results and the D3 outcome. Runs on a Mac.

Probe branch:
- Work on a local branch `spike/prod-build-probe` in its own worktree, cut from the main line after 01 merged. Commit the probe there. It is never merged and not pushed unless the author asks. 26 and 27 rebuild it from this branch.
- Toolchain for the Studio build that 01's `beforeBuildCommand` runs: the `wasm32-unknown-unknown` Rust target, and wasm-bindgen-cli 0.2.130, found through `KOII_WASM_BINDGEN`, `target/koii-wasm-tools/bin` or PATH (see `apps/studio/scripts/build-wasm.mjs`).

Probe shape on the branch:
- Output: a temporary command `probe_log(line: String)` in `apps/desktop/src-tauri/src/main.rs`, registered in `generate_handler!`, that appends the line and a newline to `/tmp/ep133-prod-probe.ndjson`. The Vite log endpoint does not exist under `tauri://` and the Studio debug log is off, so this is the only channel. One JSON object per line: `page` (`probe` or `studio`), `scope` (`page` or `worker`), `item`, and `value` or `error`.
- A probe page built by the Studio's own pipeline: `apps/studio/probe.html` added as a second input in `apps/studio/vite.config.ts` (`build.rollupOptions.input`), with its scripts under `apps/studio/src/probe/`. This way the probe's Worker and WASM URLs go through the same Vite build as the Studio's.
- A probe init script, `apps/desktop/src-tauri/probe-init.js`, added with a second `.initialization_script()` after `polyfill.js`. It sets `globalThis.__ep133ProbeInit = true`.
- Two windows from `setup()`: `main` loads the real Studio (`index.html`) as today, and a second window `probe` loads `probe.html`. Add `probe` to the `windows` list in `capabilities/default.json`. Both windows get both init scripts, and the `probe` builder also calls `.disable_drag_drop_handler()` like 01's `main` builder. Without it the default handler swallows Finder drops, and the drop zone logs nothing in 26.
- A Worker has no `window.__TAURI__`, so Worker results are posted to the probe page, which logs them.

Probe page items (`probe` window). Each item is one log line:
- `location.origin`, `isSecureContext`, `typeof navigator.locks`, and `navigator.locks.request("ep133-probe", { ifAvailable: true }, …)` with the lock it got. These are the options the browser transport uses for `ep133-file-session`.
- On the page and inside a module Worker: `crypto.randomUUID` (type and one call), and OPFS (`navigator.storage.getDirectory()`, then a file handle's `createWritable()`, write, close, then remove the test entry). The Studio uses both in Worker scope: the backup token in `api/ep133/worker.ts` and the checkpoints in `api/ep133/capture-backup.ts`. An init script cannot shim Worker scope.
- In the Worker: `self.isSecureContext`, and `typeof self.__ep133ProbeInit` (do init scripts run in Worker scope).
- The Worker is a module Worker. It reports that it started, then dynamically imports `api/ep133/generated/koii_wasm.js` and calls its default `init()`, as `api/ep133/worker.ts` does.
- On the page: the `content-type` of the built `koii_wasm_bg.wasm` (URL from a Vite `?url` import), and `WebAssembly.compileStreaming(fetch(url))`. A wrong type alone does not break the Studio, because the wasm-bindgen glue falls back to `WebAssembly.instantiate` (PLAN D3).
- A same-origin `fetch` of a built asset (status), and a `fetch` of a missing path: status, `content-type`, and whether the body is `index.html` (tauri#9975).
- `audioWorklet.addModule` from a blob URL, as `audio/ep133-recorder.ts` does.
- Existence only: `navigator.mediaDevices`, `navigator.clipboard` and `window.showSaveFilePicker`. Do not call `getUserMedia`: the app has no `NSMicrophoneUsageDescription` until 24.
- For 26: a visible drop zone that logs the count, names, sizes and types of `dataTransfer.files` on drop, and a button that clicks a blob `<a download>` and logs the click. The drop only reaches the page because both window builders call `.disable_drag_drop_handler()` (see above).

Real Studio items (`main` window), logged by the init script, which only runs these checks when `probe.html` is not the page:
- whether `[data-studio-shell]` appears, and the `aria-label` of the `[aria-label^="Hardware connection:"]` trigger (`ConnectionMenu.tsx`);
- after 10 s, whether the text "Loading studio state…" (`App.tsx`) is gone, and the text of every `p.text-te-red` inside `[data-studio-shell]`. The store's first `refreshState` loads the page-scope WASM (`ensureWasm` in `api/browser-studio-transport.ts`). The loading text goes away when `refreshState` finishes either way: on failure `ModuleBody` in `App.tsx` shows the store's `error` in a `p.text-te-red` instead. So the page WASM started only if the loading text is gone and no such error text is present. Also log the URL of the `.wasm` entry in `performance.getEntriesByType("resource")` and its `content-type`;
- the guard inputs of `BrowserTransport.connect` in `api/browser-transport.ts`: `isSecureContext`, `typeof navigator.requestMIDIAccess` (installed by `polyfill.js`) and `typeof navigator.locks`.

Out of scope: the Studio's own file-session Worker (`api/ep133/worker.ts`). It starts only after `connect` finds an EP-133 port pair and gets the lock, so it waits for the Phase 1 hardware run (40). The probe Worker that imports the same glue stands in for it. Clicking through the UI is also out; the hand checks go to 26.

Run: `rm -f /tmp/ep133-prod-probe.ndjson`, build with 01's `pnpm tauri build`, open the .app from `apps/desktop/src-tauri/target/release/bundle/macos/`, wait 20 s, quit, read the file.

`apps/desktop/SPIKE_PROD_BUILD.md`, on the main line:
- the probe branch, its commit SHA, the build and run commands, and the results-file path;
- a table with item, scope, expected, result and pass. Expected values: origin `tauri://localhost`; `isSecureContext` true on the page and in the Worker; the lock request resolves with a lock; `randomUUID` a function that returns a UUID on the page and in the Worker; `getDirectory` and `createWritable` resolve on the page and in the Worker; `addModule` resolves; `mediaDevices` and `clipboard` exist; the init-script marker is absent in the Worker; the module Worker starts, the dynamic import and `init()` resolve; wasm `content-type` `application/wasm` and `compileStreaming` resolves; the same-origin fetch is 200; `showSaveFilePicker` is absent; the Studio shell and the connection trigger render, the loading text is gone and no `p.text-te-red` error text is present, and the guard inputs are true, function and object. The missing-path row has no expected value; it explains R2 symptoms;
- a hand-check list for 26 with expected results: a Finder drop logs at least one file with its name and size; the download button saves a file (record where); in the Studio, "Hardware connection" then "Auto-connect EP-133" with no device shows the missing-port-pair toast, not the one about opening Chrome on localhost or HTTPS;
- the D3 outcome, from this table. The trigger set is `isSecureContext`, the lock request, `randomUUID` (page and Worker) and OPFS `getDirectory` and `createWritable` (page and Worker).

| Result | D3 outcome |
|---|---|
| `isSecureContext` true and the lock request resolves | none; 27 closes as not needed |
| otherwise, and every Worker-scope row and `addModule` pass | polyfill (27's polyfill option) |
| otherwise | localhost if the author accepts it (open question below), else Studio change: a new ticket |

A trigger-set row that fails while `isSecureContext` is true is not a D3 case. It is a WebKit gap: record its effect on the Studio (OPFS missing only turns off backup checkpoints; `randomUUID` missing in the Worker breaks backup capture) and list it as a follow-up ticket. If the outcome is polyfill and `mediaDevices` is missing, say that microphone recording would not work. Say whether the author's answer to the D3 question is already recorded.

**Blocked by:**

- [01: Desktop package in the workspace and a one-command release .app build](01-desktop-package-release-config.md)

**Unblocks:** 26, 27

**Parallel notes:** The probe branch is throwaway, so it causes no merge conflicts. If 11 has merged, the probe runs under its product name and identifier, and the OPFS test entry lands in that storage, so the probe removes it. A localhost outcome sends 27 into the window URL, capabilities and plugin order, which 23, 25 and 45 also touch.

## Acceptance criteria

- [x] `spike/prod-build-probe` builds with `pnpm tauri build`, and one run of the .app writes `/tmp/ep133-prod-probe.ndjson` with a line for every probe page item and every real Studio item, including the Worker-scope `randomUUID`, OPFS, `isSecureContext` and init-marker lines
- [x] `apps/desktop/SPIKE_PROD_BUILD.md` has the branch, commit SHA, commands, results-file path and the table with expected, result and pass for every item
- [x] The note lists the hand checks for 26 (Finder drop, blob download, Auto-connect without a device) with their expected results
- [x] The note states the D3 outcome (none, polyfill, localhost pending or accepted, or Studio change), the rows that decided it, and any WebKit gaps as follow-ups
- [ ] `git diff --name-only` for this ticket's merge to the main line lists only `apps/desktop/SPIKE_PROD_BUILD.md`

## Open questions

- D3: if the probe shows `tauri://localhost` is not a secure context and the polyfill option is out, do you accept tauri-plugin-localhost? It keeps the Studio unchanged, but the plugin warns of "considerable security risks" (a loopback port any local process can reach, Tauri's headers do not apply), and the port becomes part of the storage origin forever (the R7 data-loss class). Declining means a Studio change, for example making the Worker-scope code work without a secure context. 13 does not wait for the answer; it records the outcome as localhost pending, and 27 needs the answer before it starts.

## Comments

Verified: the final release build and one run wrote a line for every probe page, Worker and real
Studio item; every item matched its expected value except `navigator.mediaDevices`, which the webview
does not expose, and the Studio's Resource Timing row, which cannot be read because the webview
reports no resource entries. D3 outcome: **none** — `tauri://localhost` is a secure context
and the lock request, `randomUUID` and OPFS all pass on the page and in the Worker, so 27 closes as
not needed. Probe branch `spike/prod-build-probe` at
`70fd89ff79ed12af73fecc256863236cd51c3525`. The last acceptance box is left unticked on purpose: the
main-line diff is this note plus this ticket file, no app code.

