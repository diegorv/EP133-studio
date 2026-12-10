# 11: Final name and permanent identifier, one-command dev loop, README

**Status:** ready-for-agent

**Kind:** task · **Size:** S · **Wave:** 2 · **Plan refs:** Phase 1, D9, R7

**What to build:**

The identity and docs parts of Phase 1.
- Rename away from "POC": the product name "EP-133 Studio", the crate and binary name (this regenerates the src-tauri lock), the MIDI client name constant, the window title, the connection labels and the README heading.
- Set the permanent bundle identifier io.github.diegorv.ep133-studio. It must never change again (R7). WebKit storage with the OPFS backup checkpoints, the single-instance socket, the log folder and the mic TCC grant are all keyed by it.
- Make the dev loop one command. beforeDevCommand starts the Studio dev server, and devUrl matches its real port: the config says 5185, while Vite defaults to 5175 with strictPort.
- Rewrite the README:
  - prerequisites: the wasm32 target, and wasm-bindgen 0.2.130 in the koii-wasm-tools location or through its override variable;
  - `pnpm tauri dev` and `pnpm tauri build`;
  - copying the .app to /Applications, and running it;
  - a note that dev and release builds probably do not share WebKit storage.

**Blocked by:**

- [01: Desktop package in the workspace and a one-command release .app build](01-desktop-package-release-config.md)

**Unblocks:** 21, 22, 23, 24, 25, 38

**Parallel notes:** Same Tauri config, Cargo and README files as 01, on which it is blocked. The Rust tickets 21–25 rebase onto the rename.

## Acceptance criteria

- [ ] plutil on the built .app shows the name EP-133 Studio and the identifier io.github.diegorv.ep133-studio
- [ ] `pnpm tauri dev` starts the Studio dev server and the window in one command
- [ ] No "POC" remains in the crate name, client name, window title or port labels (grep)
- [ ] The README covers prerequisites, dev, build, installing to /Applications and running; the root Cargo.lock is unchanged
