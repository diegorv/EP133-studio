# 27: Gated: the D3 secure-context fallback, re-probed until every item passes

**Status:** wontfix

**Kind:** task · **Size:** M · **Wave:** 3 · **Plan refs:** Phase 0, Phase 1, D1, D3, R1, R7, R9

**What to build:**

Apply the D3 outcome that 13 recorded in `apps/desktop/SPIKE_PROD_BUILD.md`. Only one branch below runs. The polyfill branch is about a day. The localhost branch is larger, because it adds an app ACL manifest.

Gate. Read the D3 outcome in `SPIKE_PROD_BUILD.md`. 13's trigger set is `isSecureContext`, the lock request, `randomUUID` (page and Worker) and OPFS `getDirectory` and `createWritable` (page and Worker). Look for the author's answer to the D3 question (Open questions) in that note and under this file's `## Comments`.

| 13's outcome | This ticket |
|---|---|
| none | Close at the gate: set `**Status:** wontfix` and append under `## Comments`: `Closed at gate: <one-line reason> — evidence: <link to the SPIKE_PROD_BUILD.md row>`. A wontfix ticket with a "Closed at gate" comment counts as a satisfied blocker for 36 and 40. |
| polyfill | Build the polyfill branch. |
| localhost, with the author's acceptance and a port recorded | Build the localhost branch. |
| localhost pending (no recorded answer) | Build nothing. Set `**Status:** needs-info` and add a comment that quotes the Open question. |
| Studio change (polyfill ruled out, localhost declined) | Build nothing. Add a "Studio change needed" section to `SPIKE_PROD_BUILD.md`: each withheld API, the Studio code that needs it (`crypto.randomUUID` in `apps/studio/src/api/ep133/worker.ts`, OPFS in `apps/studio/src/api/ep133/capture-backup.ts`, `navigator.locks` in `apps/studio/src/api/browser-transport.ts`) and what breaks without it. Set `**Status:** needs-info` with a comment asking the author to file the Studio-change ticket and re-link 36 and 40 to it. They stay blocked while this ticket is open. |

WebKit gaps that 13 listed as follow-ups (a trigger row that fails while `isSecureContext` is true, a missing `mediaDevices`) are not this ticket.

Polyfill branch. 13 found every Worker-scope row and `addModule` passing, so only page scope needs help. Two commits, Studio first:
1. Studio commit: generic, test-first, only files under `apps/studio/` (D1, R9).
   - In `BrowserTransport.connect()` (`apps/studio/src/api/browser-transport.ts`), drop `!window.isSecureContext` from the guard, leaving the pure feature check `!navigator.requestMIDIAccess || !navigator.locks`.
   - Keep the message `"Open Studio in Chrome on localhost or HTTPS to connect over Web MIDI."` exactly. `errorDetailKey` in `apps/studio/src/components/ui/toast.tsx` maps its substring `to connect over web midi` to `midiBrowser`. The text still fits: `requestMIDIAccess` (Web MIDI spec) and `navigator.locks` are both `[SecureContext]`, so a browser on plain HTTP still fails the feature check. Browser behaviour is unchanged, which is the case for upstream.
   - Tests first, in `apps/studio/src/api/__tests__/browser-transport.test.ts` with the `browser()` helper: after `browser()`, `vi.stubGlobal("isSecureContext", false)` and expect `connect()` to resolve (fails before the change); with `navigator` stubbed without `locks`, expect `connect()` to reject with the exact message.
   - 06's `apps/studio/src/components/ui/__tests__/toast.test.tsx` has the case "`isSecureContext` false → `midiBrowser`", which now fails by design. Change its trigger to `navigator.locks` missing and keep the expected key. Change no other test.
2. Desktop commit, in `apps/desktop/src-tauri/polyfill.js`:
   - Add a standalone function `installLocksShim()`. Call it after the `window.top !== window` return and before the `nativeWebMidi` early return. It uses nothing else from the polyfill (no `invoke`, no port state), so 36 can move it into the TS bootstrap as is.
   - It does nothing when `navigator.locks` exists. Otherwise it defines `navigator.locks` with `Object.defineProperty`. Its `request` implements only what the Studio uses:
     - `request(name, { ifAvailable: true }, callback)`: if `name` is held in this page, call `callback(null)`. Otherwise mark it held, call `callback({ name, mode: "exclusive" })`, and release it when the callback's promise settles. Return a promise of the callback's result or rejection.
     - Any other call shape rejects with a `NotSupportedError` `DOMException`, so a new Studio use fails loudly instead of silently losing exclusion.
   - The lock is per page. That is enough: the app has one window (23), and a Chrome tab never shared locks with the webview (H2, 19).

Localhost branch. One commit under `apps/desktop/src-tauri/`:
- Add `tauri-plugin-localhost = "2"` to `Cargo.toml` and refresh `Cargo.lock` with `cargo check`. The plugin needs Rust 1.94 or newer (Tauri docs).
- In `main.rs`, a named constant `LOCALHOST_PORT` with the author's port. Its comment says the port is part of the webview's storage origin (localStorage, OPFS backup checkpoints) and must never change (R7).
- Release builds only (`!tauri::is_dev()`, which is `!cfg!(feature = "custom-protocol")` in Tauri 2.13):
  - register `tauri_plugin_localhost::Builder::new(LOCALHOST_PORT).build()` after single-instance (23's invariant; if 23 has not landed, register it last and 23 inserts itself first);
  - build the `main` window with `WebviewUrl::External` on `http://localhost:<port>` instead of `WebviewUrl::App("index.html")`.
  - Dev builds (`pnpm tauri dev`, `cargo build`, `cargo test`) keep `WebviewUrl::App`. The plugin serves only embedded assets, and a dev build embeds none (01).
- IPC from that origin. Tauri 2.13 rejects every command from a non-local origin, app commands included, unless a capability with a matching `remote` context grants it (the `!is_local` check in `crates/tauri/src/webview/mod.rs`). App commands can only be granted once the app has a manifest:
  - `build.rs`: `tauri_build::try_build(tauri_build::Attributes::new().app_manifest(tauri_build::AppManifest::new().commands(&[...])))`, listing every command in `generate_handler!`. This generates `allow-<command>` permissions; take the exact identifiers from `permissions/autogenerated` after a build.
  - A manifest also turns the check on for local origins, so `capabilities/default.json` (the `devUrl` page) adds the same `allow-…` permissions.
  - New `capabilities/localhost.json`: `windows: ["main"]`, `remote: { "urls": ["http://localhost:<port>"] }` (that origin only, no wildcard), and the same permissions as `default.json`.
  - Append a comment under `## Comments` in each open ticket that adds a command or pins the capability contents (25 if open, 36, 45): new commands go into the manifest list, and new permissions go into both capability files.
- Port ownership, unless the author's answer waives it. The plugin binds `localhost:<port>` on a background thread and panics there if the port is taken. The window would then load whatever owns the port, with the IPC grants above. Set a random per-launch token as a response header with the plugin's `on_request` hook. In `.setup()`, before building the window, fetch `/index.html` from the port with a plain `std::net::TcpStream` (a few retries over about 1 s) and build the window only if the token matches. Otherwise log the error and exit. Do not check the port in `main()` before the builder: a second copy would exit there before single-instance focuses the first window (23).

Re-probe, both branches:
- 13's probe lives on the local branch `spike/prod-build-probe`. It was never pushed, so run on the Mac where 13 ran or ask the author to push it. In a throwaway worktree, check out this ticket's branch and merge `spike/prod-build-probe` into it. Never merge the result to the main line.
- Localhost only: on that throwaway branch, load the `probe` window from `http://localhost:<port>/probe.html`, add `probe` to `localhost.json`'s `windows`, and add `probe_log` to the manifest commands.
- Add two probe-page rows under `apps/studio/src/probe/`:
  - a second `navigator.locks.request("ep133-probe", { ifAvailable: true }, …)`, made while the first is held, gets `null`;
  - `new BrowserTransport(() => {}).connect()`, imported from `apps/studio/src/api/browser-transport.ts`, with no EP-133 plugged in, rejects with `"No EP-133 MIDI port pair found. Check USB and power, then retry."`. Without the fallback it rejects with the "Open Studio in Chrome…" text.
- Build and run with the commands in `SPIKE_PROD_BUILD.md`: `rm -f /tmp/ep133-prod-probe.ndjson`, `pnpm tauri build` from `apps/desktop`, open the .app, wait 20 s, quit, read the file.
- Expected values are 13's, with these changes:
  - polyfill: `isSecureContext` false on the page and in the Worker (recorded, not a failure); `typeof navigator.locks` is `object`; the guard inputs are `function` and `object`;
  - localhost: origin `http://localhost:<port>`; `isSecureContext` true on the page and in the Worker;
  - both: the two new rows above.
  Rows 13 expects to be absent (`showSaveFilePicker`, the init-script marker in the Worker) must still be absent. The missing-path row is recorded only.
- Stop rule: if a row still fails and its fix is outside the chosen branch, stop. Do not widen the shim or touch other Studio code. Record the failing rows, set `**Status:** needs-info`, and add a comment that names them.

Record: append a "D3 fallback re-run" section to `apps/desktop/SPIKE_PROD_BUILD.md` with the throwaway branch and commit SHA, the date, the macOS version (`sw_vers -productVersion`), and a table with item, scope, expected, result and pass for every row. For the localhost branch, also state the port and that it must never change.

Out of scope: the hand checks on the fallback build (40 runs the final build); moving the shim into the TS bootstrap and its vitest (36); a CSP (D3 keeps `csp: null`; Tauri's configured headers do not reach the localhost server, which matters only once a CSP exists).

**Blocked by:**

- [06: 5a: tests for the toast substring mapping](06-studio-toast-mapping-tests.md)
- [13: Phase 0 spike: probe the release .app and choose the D3 outcome](13-prod-build-probe.md)

**Unblocks:** 36, 40

**Parallel notes:** The polyfill branch's Studio commit edits `connect()` in the browser transport, also edited by 05, 09 and 17 (separate hunks; rebase). It changes one case in 06's toast test, which is why 06 is a blocker. Its desktop commit edits the POC polyfill, also edited by 32 and 33; 36 later deletes it. The localhost branch edits the builder chain, `build.rs`, the Cargo files and the capabilities, shared with 23, 25 and 45; single-instance stays the first plugin. Its app manifest changes the rules for every later command and permission (25, 36, 45).

## Acceptance criteria

- [x] The gate is applied: this file is `wontfix` with a `Closed at gate: … — evidence: …` comment, or `needs-info` with a comment naming the open question or the failing rows, or one branch is built
- [ ] If built: `SPIKE_PROD_BUILD.md` has the re-run section, and every row matches its expected value, including `randomUUID` and OPFS in the module Worker, the second lock request (`null`) and the no-device connect message
- [ ] Polyfill: the new `isSecureContext` false test was seen failing before the guard change. `pnpm --filter @ep133/studio exec vitest run src/api/__tests__/browser-transport.test.ts`, `pnpm test:studio`, `pnpm --filter @ep133/studio typecheck` and `pnpm lint:studio` pass from the repo root
- [ ] Polyfill: `git show --stat <studio commit>` lists only files under `apps/studio/`, and `git show <studio commit> | grep -i tauri` prints nothing
- [ ] Polyfill: `installLocksShim` is a standalone function called before the `nativeWebMidi` return, and `node --check apps/desktop/src-tauri/polyfill.js` passes
- [ ] Localhost: `LOCALHOST_PORT` carries the never-change comment, and `capabilities/localhost.json` lists exactly `http://localhost:<port>` under `remote.urls`
- [ ] Localhost: `cargo build` and `cargo test` pass in `apps/desktop/src-tauri`, and `pnpm tauri dev` still loads the Studio from `devUrl` and reaches the connect screen
- [ ] Localhost, unless the ownership check was waived: with another process listening on the port before launch, the release .app opens no window and logs the token mismatch

## Open questions

- D3, only if 13's outcome is localhost: do you accept tauri-plugin-localhost? It keeps the Studio unchanged. The costs: the plugin's "considerable security risks" warning; a loopback HTTP server that any local process can read; the port becomes part of the storage origin forever (R7); an app manifest makes every command need a permission in two capability files; and a process that takes the port first would get the webview and its IPC grants, which the ownership check closes. If yes, name the port (suggestion: one in 1024–49151 that `lsof -i :<port>` shows free and IANA lists as unassigned, never 49152 and up, the macOS ephemeral range) and say whether the ownership check may be skipped. If no, this ticket takes the Studio-change row of the gate.

## Comments

- Closed at gate: 13's D3 outcome is none. `tauri://localhost` is a secure context on the page and in the Worker, the lock request is granted, and `crypto.randomUUID` and OPFS work in both scopes, so no fallback is needed — evidence: [SPIKE_PROD_BUILD.md, "D3 outcome"](../../../apps/desktop/SPIKE_PROD_BUILD.md#d3-outcome).
- The D3 open question below needs no answer, because the outcome is not localhost.
- The one row of 13's probe that failed, `navigator.mediaDevices`, is outside this ticket: 24 owns the follow-up (see the note).
