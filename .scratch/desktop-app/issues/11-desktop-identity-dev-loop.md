# 11: Final name and permanent identifier, one-command dev loop, README

**Status:** ready-for-agent

**Kind:** task · **Size:** S · **Wave:** 2 · **Plan refs:** Phase 1, D9, R7

**What to build:**

The identity and docs parts of Phase 1. Config, a rename and docs only, so there is no new test: each item is checked by running the command in the acceptance criteria.

1. Rename away from "POC". Each new value drops "POC" from the old one and adds nothing else. The window title is the one exception: it also drops the "(Tauri …)" suffix.
   - `apps/desktop/src-tauri/tauri.conf.json`: `productName` "EP-133 Studio POC" becomes "EP-133 Studio". The .app becomes `EP-133 Studio.app`.
   - `apps/desktop/src-tauri/Cargo.toml`: the package `name` "ep133-desktop-poc" becomes "ep133-desktop". It is also the binary name, because `mainBinaryName` is not set. Reword the comment on the empty `[workspace]` table so it no longer says "POC". Keep the table itself, because the crate stays a standalone workspace (D8).
   - `apps/desktop/src-tauri/Cargo.lock`: run `cargo check --manifest-path apps/desktop/src-tauri/Cargo.toml` without `--locked`. It rewrites only the root package's name. Commit that change, and make sure no dependency version moved.
   - `apps/desktop/src-tauri/src/main.rs`:
     - the `CLIENT` constant (the CoreMIDI client name other MIDI tools see) becomes "EP-133 Studio";
     - the window title in `setup` becomes "EP-133 Studio". The window is built in Rust and `app.windows` is empty, so no config key sets the title;
     - the midir connection names "ep133-poc-in" and "ep133-poc-out", in `midi_open_input` and `midi_open_output`, become "ep133-in" and "ep133-out".
2. Set `identifier` in `tauri.conf.json` from "dev.local.ep133-studio-poc" to `com.diegorv.koko.ep133-studio`. PLAN.md decided this value, and R7 says it must never change again. The webview's storage is keyed by it, including the OPFS backup checkpoints. So are the single-instance socket (23), the log folder under ~/Library/Logs (25) and the mic permission (24). Nothing is migrated from the POC identifier.
3. Make the dev loop one command, in `tauri.conf.json` `build`:
   - Set `devUrl` to `http://127.0.0.1:5175`. That is the host and port `apps/studio/vite.config.ts` already uses, with `strictPort`. Do not change the Vite config. The POC's 5185 existed only for the README's manual `vite --port 5185` workaround.
   - Add `beforeDevCommand`: `pnpm --filter @ep133/studio build:wasm && pnpm --filter @ep133/studio dev`.
     - The Studio `dev` script is plain `vite`. `build:wasm` is chained only into `build`, and `apps/studio/src/api/ep133/generated/` is gitignored, so a fresh checkout has no bindings. Without `build:wasm`, the Worker's import of `generated/koii_wasm.js` fails.
     - Once the WASM is built, a rerun is a cargo no-op plus wasm-bindgen.
     - `--filter` makes the command independent of the working directory the Tauri CLI picks.
     - The Tauri CLI runs the string through `sh -c`, so `&&` works. It waits up to 180 s for the dev URL.
     - 36 later chains `build:polyfill` into the same command.
   - Leave `frontendDist` and `beforeBuildCommand` as 01 set them.
4. Rewrite `apps/desktop/README.md`. Drop the POC wording, the two-terminal flow and port 5185. It covers:
   - What it is: the Studio in a Tauri 2 window. WKWebView has no Web MIDI, so `src-tauri/polyfill.js` implements it on top of the midir commands in `src-tauri/src/main.rs`. Link PLAN.md, and link POC_REPORT.md as history.
   - Prerequisites, all from the repo root:
     - Rust with `rustup target add wasm32-unknown-unknown`;
     - Node 22 and pnpm (the root `packageManager` pins the pnpm version);
     - `cargo install --locked --version 0.2.130 --root target/koii-wasm-tools wasm-bindgen-cli`, the line `apps/studio/scripts/build-wasm.mjs` prints. Or set `KOII_WASM_BINDGEN` to an existing wasm-bindgen 0.2.130;
     - `pnpm install --frozen-lockfile`.
   - Keep the warning that only one client may hold the EP-133 file session: close Chrome tabs with the Studio, EP Sample Tool and other MIDI tools first.
   - Dev: `pnpm tauri dev` from `apps/desktop`.
     - It builds the WASM, starts Vite on 127.0.0.1:5175 and opens the window.
     - Port 5175 must be free, so stop any `pnpm dev:studio` first.
     - To run the Studio in Chrome at the same time (19, 38), open http://127.0.0.1:5175 in Chrome. Both clients then append to the same debug log.
     - In dev, the polyfill's lines and the Studio's debug log go to `apps/studio/logs/ep133-debug.log` through the Vite dev route. Do not describe a release log; 25 adds it.
   - Build: `pnpm tauri build` from `apps/desktop` produces `src-tauri/target/release/bundle/macos/EP-133 Studio.app`.
   - Install and run: `rm -rf "/Applications/EP-133 Studio.app"`, then `cp -R "src-tauri/target/release/bundle/macos/EP-133 Studio.app" /Applications/`, then `open "/Applications/EP-133 Studio.app"`. The release app needs no dev server.
   - Storage: dev and release builds do not share localStorage or OPFS backups. Dev loads `http://127.0.0.1:5175`, release loads the bundled origin, and WebKit keeps storage per origin.
   - Identifier: never change `com.diegorv.koko.ep133-studio`. Changing it moves the app's storage, OPFS backup checkpoints included (PLAN.md R7).

Out of scope:
- `src-tauri/polyfill.js`, including its `[tauri-poc]` log tag. 32 edits its log helper, and 36 deletes the file.
- PLAN.md and POC_REPORT.md. They record the POC's history, including port 5185.
- The `version` field, the icon (12), single-instance (23), Info.plist and signing (24), and the release log file (25). Their README sections come with those tickets.

**Blocked by:**

- [01: Desktop package in the workspace and a one-command release .app build](01-desktop-package-release-config.md)

**Unblocks:** 21, 22, 23, 24, 25, 38, 58

**Parallel notes:** 01 creates the desktop package and the `tauri` script, and sets `frontendDist` and `beforeBuildCommand` in the same Tauri config. 11 edits that config, Cargo.toml, the src-tauri lock, the Rust entry module and the README after 01. In wave 2:
- 12 edits `bundle.icon` in the same config file. Expect a textual rebase only.
- If 14 has landed and its bundle assertion names `EP-133 Studio POC.app`, update that path in the desktop workflow in this change.
- The Rust tickets 21–25 rebase onto the rename. 23, 24 and 25 add README sections under the structure written here.

## Acceptance criteria

- [x] `grep -niw poc apps/desktop/src-tauri/tauri.conf.json apps/desktop/src-tauri/Cargo.toml apps/desktop/src-tauri/Cargo.lock apps/desktop/src-tauri/src/main.rs` prints nothing, and the README heading does not say "POC"
- [x] `cargo check --manifest-path apps/desktop/src-tauri/Cargo.toml --locked` passes. `git diff` of `apps/desktop/src-tauri/Cargo.lock` changes only the root package's name, and `git diff --exit-code -- Cargo.lock` passes at the repo root
- [x] After `pnpm tauri build`, `plutil -p "apps/desktop/src-tauri/target/release/bundle/macos/EP-133 Studio.app/Contents/Info.plist"` shows CFBundleName "EP-133 Studio" and CFBundleIdentifier "com.diegorv.koko.ep133-studio", and CFBundleExecutable has no "poc"
- [x] Fresh-checkout dev loop, on a Mac with a display and no EP-133 needed: run `rm -rf apps/studio/src/api/ep133/generated` and make sure nothing listens on 127.0.0.1:5175. Then `pnpm tauri dev` from `apps/desktop` builds the WASM, starts Vite and opens a window titled "EP-133 Studio" that reaches the Studio's connect screen. The devtools console shows no failed import of `generated/koii_wasm.js`
- [x] Following the README's install steps, the copied `/Applications/EP-133 Studio.app` starts and shows the connect screen with no dev server running
- [x] The README has every command listed in item 4 (the wasm32 target, the wasm-bindgen install line or `KOII_WASM_BINDGEN`, `pnpm install --frozen-lockfile`, `pnpm tauri dev`, `pnpm tauri build`, the .app path, the copy and `open` lines), plus the one-client warning, the storage note and the never-change-the-identifier note. It has no `--port 5185` and no two-terminal flow

## Comments

Verified in the worktree: the `poc` greps, `cargo check --locked` (only the root crate's name in the Cargo.lock diff, the repo's own lock unchanged), `pnpm tauri build` and `plutil`, the dev loop with the WASM bindings removed first, and the README's install steps against `/Applications`. The devtools console was not available, so the missing `generated/koii_wasm.js` import was checked through `apps/studio/logs/ep133-debug.log` and the `tauri dev` output instead, both clean; the checkout was not fresh-cloned, only its generated bindings were removed. The repo owner changed the identifier to `com.diegorv.koko.ep133-studio` before the ticket landed.
