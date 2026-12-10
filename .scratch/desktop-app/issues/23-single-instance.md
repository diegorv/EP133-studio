# 23: Single-instance plugin that focuses the existing window

**Status:** ready-for-agent

**Kind:** task · **Size:** S · **Wave:** 3 · **Plan refs:** D5, Phase 1

**What to build:**

D5 and Phase 1.
- Add tauri-plugin-single-instance and register it as the first plugin on the app builder.
- Its callback unminimizes, shows and focuses the main window.
- Document in the README that a dev build exits silently (status 0) while the release app runs, because they share the identifier's socket.
- Invariant for every later plugin ticket (25, 27, 45): it registers after single-instance. If one of them lands first, this ticket moves single-instance to the front.

**Blocked by:**

- [11: Final name and permanent identifier, one-command dev loop, README](11-desktop-identity-dev-loop.md)

**Unblocks:** 40

**Parallel notes:** The builder chain, Cargo files and README are shared with 25, 27 and 45. Whichever lands last keeps single-instance first.

## Acceptance criteria

- [ ] With the release .app running, `open -n` on the bundle and a direct run of the binary both exit and focus the first window. A plain Dock or Finder relaunch is not valid evidence, because LaunchServices already deduplicates it
- [ ] Single-instance is the first registered plugin, and every other registered plugin comes after it
- [ ] The README gotcha is documented
