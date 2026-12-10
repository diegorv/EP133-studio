# 25: Production log file through tauri-plugin-log, with a log path for page lines

**Status:** ready-for-agent

**Kind:** task · **Size:** S · **Wave:** 3 · **Plan refs:** Phase 1, Phase 2, D4

**What to build:**

Phase 1's minimum logging, and Phase 2's "appender for the log file". It is decided once, so Phase 2 does not rewrite it.
- Adopt tauri-plugin-log with the LogDir target, which resolves to the identifier's folder under ~/Library/Logs. Set a max file size and rotation. Register it after single-instance.
- Expose a log path for page lines: either the plugin's JS API with its capability, or a small log command. Record which; the TS polyfill (36) and the debug sink (44) reuse it.
- Bridge lines go through the log facade.
- No file I/O on the scheduler thread.
- Document the log location in the README.
- Switching the POC polyfill to this path, and port-transition logging, are ticket 32.

**Blocked by:**

- [11: Final name and permanent identifier, one-command dev loop, README](11-desktop-identity-dev-loop.md)

**Unblocks:** 32, 33, 34, 36

**Parallel notes:** The builder chain, Cargo files and README are shared with 21, 22, 23 and 34. Single-instance stays first.

## Acceptance criteria

- [ ] In the release .app with no dev server, bridge lines appear under ~/Library/Logs/io.github.diegorv.ep133-studio/ and rotate at the size cap (checked with a small cap)
- [ ] The page log path works when called from the devtools console
- [ ] tauri dev still logs, and the scheduler thread does no file I/O
