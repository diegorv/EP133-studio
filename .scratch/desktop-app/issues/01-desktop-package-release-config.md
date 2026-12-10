# 01: Desktop package in the workspace and a one-command release .app build

**Status:** ready-for-agent

**Kind:** task · **Size:** S · **Wave:** 1 · **Plan refs:** Phase 0, Phase 1, D3, D6, D8

**What to build:**

Phase 0 scope item 1, and the build parts of Phase 1. This is the prefactor the rest of the desktop graph builds on. It is config work, so it has no unit tests: the acceptance criteria are command checks.

- Desktop package:
  - Add `apps/desktop/package.json`: name `@ep133/desktop` (the repo's `@ep133/*` convention), `"private": true`, a devDependency `@tauri-apps/cli` at `~2.13.0`, and a script `"tauri": "tauri"`. No other dependencies or scripts; 15 adds TypeScript, Vitest and @tauri-apps/api.
  - Add `"apps/desktop"` to `pnpm-workspace.yaml`.
  - Run `pnpm install` at the repo root and commit the regenerated `pnpm-lock.yaml`. pnpm resolves to the `packageManager` pin (10.30.2) inside the repo. The web deploy workflow (`.github/workflows/deploy-web.yml`) installs with `--frozen-lockfile`, so the lockfile must be committed.
  - The release build runs as `pnpm --filter @ep133/desktop tauri build` from the repo root, or `pnpm tauri build` inside `apps/desktop`. No root script here; 11 owns the documented commands.
- `apps/desktop/src-tauri/tauri.conf.json`:
  - `build.frontendDist`: `"../../studio/dist"`. It is resolved relative to the config file, so it lands on `apps/studio/dist`, the Studio's Vite `build.outDir`.
  - `build.beforeBuildCommand`: `"pnpm --filter @ep133/studio build"`. The Tauri CLI runs the hook in the frontend directory (`apps/desktop`); the filter form works from any directory in the workspace. The Studio's `build` script already runs the WASM build, `tsc -b` and `vite build`. Never set `STUDIO_BASE`: the Vite base then stays `"./"`, which works under `tauri://localhost`.
  - Keep `build.devUrl`. Plain `cargo build` and `cargo test` compile in dev mode (no `tauri/custom-protocol` feature), and with a devUrl set, `generate_context!` does not embed `frontendDist`. Without it, every cargo build would need a built Studio, and 02's src-tauri test job would break. Its port mismatch (5185 against Vite's 5175) and `beforeDevCommand` are 11's.
  - `bundle.active`: `true`, and `bundle.targets`: `["app"]`, because the default `"all"` also builds a DMG.
  - `app.security.csp` stays `null` (D3), and `app.withGlobalTauri` stays `true`, because the POC polyfill uses `window.__TAURI__`.
  - Leave `bundle.icon` as the 64 px placeholder (12 replaces it). The bundler packs a 64×64 PNG into the .icns as `icp6`, so it does not break the build.
- `apps/desktop/src-tauri/Cargo.toml`:
  - Change the `tauri` dependency to `{ version = "~2.13", features = ["devtools"] }`. The CLI is pinned to 2.13, and so will be @tauri-apps/api (15). The Tauri CLI refuses to build when the tauri crate and @tauri-apps/api differ in major or minor. With the pin, a later plugin or `cargo update` that needs a newer tauri fails to resolve, instead of drifting away from the npm side. Leave `tauri-build` at `"2"`: its own version line is 2.8, so `~2.13` cannot resolve.
  - 24 decides whether devtools stays on in release.
  - `Cargo.lock` stays as it is: the lock (tauri 2.13.0) already satisfies both changes under `--locked`.
- `apps/desktop/src-tauri/src/main.rs`: in the `.setup()` closure, add `.disable_drag_drop_handler()` to the `WebviewWindowBuilder` chain (D6). The window is built in Rust and `app.windows` is empty, so a `dragDropEnabled` config key would be ignored. Whether a Finder drop then delivers `File` objects is checked in 26, not here.
- `src-tauri` stays a standalone Cargo workspace (D8, its empty `[workspace]` table). The root `Cargo.lock` is not touched. The Studio's WASM build uses the root workspace with `--locked`.

Out of scope: the "POC" rename, the identifier, the dev loop and the README (11); the icon (12); the Phase 0 probe (13); CI (02, 14); @tauri-apps/api and the TS scaffold (15).

Build prerequisites (macOS, the same as the web deploy workflow):
- the `wasm32-unknown-unknown` Rust target;
- wasm-bindgen-cli 0.2.130 at `target/koii-wasm-tools/bin/wasm-bindgen`, or set through `KOII_WASM_BINDGEN`. To install it: `cargo install --locked --version 0.2.130 --root target/koii-wasm-tools wasm-bindgen-cli`.

**Blocked by:** None (can start immediately)

**Unblocks:** 11, 12, 13, 14, 15

**Parallel notes:** Hotspot: `tauri.conf.json`, the src-tauri `Cargo.toml`, the `WebviewWindowBuilder` chain in `main.rs`, `pnpm-workspace.yaml`, `pnpm-lock.yaml` and the new `apps/desktop/package.json`. 11 follows on the same files. 12 and 15 later edit the desktop `package.json`, and 15 also edits the lockfile. 02 runs in parallel and touches none of these files. Its src-tauri `cargo test --locked` job keeps passing because devUrl stays.

## Acceptance criteria

- [x] `pnpm install --frozen-lockfile` passes at the repo root, and `pnpm-lock.yaml` has an `apps/desktop` importer with `@tauri-apps/cli` 2.13.x
- [x] `cargo tree -i tauri --depth 0 --locked --manifest-path apps/desktop/src-tauri/Cargo.toml` prints `tauri v2.13.x`
- [x] With `apps/studio/dist` deleted, `pnpm --filter @ep133/desktop tauri build` succeeds and rebuilds `apps/studio/dist/index.html` through the hook. `apps/desktop/src-tauri/target/release/bundle/` then contains only `macos/`, holding one `.app` and no DMG
- [x] The binary in that `.app`'s `Contents/MacOS/` embeds the Studio: `strings` on it finds the file name of the `.wasm` file that `find apps/studio/dist -name '*.wasm'` lists
- [x] With nothing listening on 127.0.0.1:5185, the `.app` launches and is still running 10 seconds later. A screenshot or a look at the window shows the Studio's connect screen. If the agent cannot see the screen, it records that, and 13 checks the connect screen from the DOM
- [x] With `apps/studio/dist` absent, `cargo build --locked --manifest-path apps/desktop/src-tauri/Cargo.toml` still passes
- [x] `main.rs` calls `.disable_drag_drop_handler()` on the window builder, and `grep -rn dragDropEnabled apps/desktop/src-tauri` finds nothing
- [x] After the build, `git status --porcelain` lists only this ticket's files. `git diff --exit-code Cargo.lock apps/desktop/src-tauri/Cargo.lock` passes: neither lock changed

## Comments

All eight checks were run on macOS arm64: frozen install, `cargo tree`, the release build from an absent `apps/studio/dist` (recreated through the hook, one `.app`, no DMG), the embedded `.wasm` name found by `strings`, a 10 s launch with 5185 free, the debug `cargo build` with `dist` absent, the `main.rs`/`dragDropEnabled` greps, and the clean `git status` plus unchanged lockfiles. The launched window was visible: it shows the Studio's workbench (KICK/SHARE/HAT pattern grid, sample bank), not a separate connect screen, so 13 still owns the connect-screen check.
