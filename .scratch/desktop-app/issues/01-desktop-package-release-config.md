# 01: Desktop package in the workspace and a one-command release .app build

**Status:** ready-for-agent

**Kind:** task · **Size:** S · **Wave:** 1 · **Plan refs:** Phase 0, Phase 1, D3, D6, D8

**What to build:**

Phase 0 scope item 1, and the build parts of Phase 1. This is the prefactor the rest of the desktop graph builds on.
- Add a private desktop package to the pnpm workspace. Pin @tauri-apps/cli to the 2.13.x line that matches the tauri crate, add a `tauri` script, and commit the regenerated root lockfile. The web deploy workflow installs with --frozen-lockfile.
- Tauri config:
  - frontendDist points at the Studio's dist folder, relative to the config file;
  - bundle.active true and bundle.targets ["app"], because the default "all" also builds a DMG;
  - beforeBuildCommand runs the Studio's own build, which already covers WASM, tsc and vite. STUDIO_BASE is never set, so the base stays relative and works under tauri://localhost;
  - csp stays null (D3);
  - withGlobalTauri stays true while the POC polyfill exists.
- Turn on the tauri devtools Cargo feature. Ticket 24 decides whether it stays on in release.
- Call disable_drag_drop_handler() on the Rust window builder (D6). The window is built in Rust, so a config key would be ignored. The Phase 0 Finder-drop probe item needs this switch.
- src-tauri stays a standalone Cargo workspace (D8), and the root Cargo.lock is not touched.

**Blocked by:** None (can start immediately)

**Unblocks:** 11, 12, 13, 14, 15

**Parallel notes:** Hotspot: the Tauri config, Cargo.toml and the src-tauri lock, the window builder in the Rust entry module, the root lockfile and the workspace file. 11 follows on the same files. 02 runs in parallel and touches none of them.

## Acceptance criteria

- [ ] `pnpm install --frozen-lockfile` passes at the repo root with the desktop package in the workspace
- [ ] From a clean Studio dist, `pnpm tauri build` produces only an .app (no DMG), and the .app launches and loads the bundled Studio without the dev server
- [ ] The window builder disables the native drag-drop handler, and no dragDropEnabled key is added
- [ ] The root Cargo.lock is unchanged
