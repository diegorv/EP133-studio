# 44: The desktop bootstrap supplies the Studio debug sink

**Status:** ready-for-agent

**Kind:** task · **Size:** XS · **Wave:** 5 · **Plan refs:** Phase 5, D4

**What to build:**

The desktop side of 5b. In the bootstrap, define the global sink with 07's contract. It forwards batched lines to 25's log path inside try/catch. The Studio's batching and the log rotation bound the volume; add a cap if per-frame traces need one. The Studio never depends on Tauri. Once 17 has landed, Worker lines reach the file too.

**Blocked by:**

- [07: 5b: debug log decided at runtime, with a host sink](07-studio-debug-log-runtime-sink.md)
- [36: Build the TS polyfill into an embedded IIFE, retire the POC polyfill, keep CI green](36-polyfill-build-pipeline.md)

**Unblocks:** nothing

**Parallel notes:** The bootstrap entry is shared with 45.

## Acceptance criteria

- [ ] In the release .app, Studio page lines appear in the log file, and Worker lines too once 17 has landed
- [ ] Vitest: the sink forwards batches and swallows errors
