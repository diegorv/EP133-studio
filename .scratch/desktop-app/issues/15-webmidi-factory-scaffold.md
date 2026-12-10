# 15: Desktop TS/Vitest scaffold and the createWebMidi factory with POC parity

**Status:** ready-for-agent

**Kind:** task · **Size:** M · **Wave:** 2 · **Plan refs:** Phase 2, Phase 3, D4, D8, R6

**What to build:**

Phase 2 polyfill, D4 and D8. Test-first.
- Scaffold:
  - in the desktop package: TypeScript and Vitest at the versions the Studio and mcp-relay use, vite for the later IIFE build, and @tauri-apps/api pinned to the tauri crate's 2.13 line;
  - a tsconfig with DOM libs, and a vitest config with the node environment (jsdom is not needed);
  - test and typecheck scripts, a root test:desktop script, and the desktop package in the root typecheck;
  - the regenerated root lockfile;
  - a test:desktop step in the CI workflow, so the factory tests run in CI from the start (R6).
- The factory createWebMidi({ invoke, createChannel, clock, timers, log, ports }) returns requestMIDIAccess. It has:
  - no side effects at load: per-instance state and no timers;
  - a port source injected through one apply-port-list entry point, so the poll now and the push in Phase 4 share one diff;
  - a batching send queue that keeps send() order across batches;
  - clear() removing only that output's timed messages;
  - a port diff that fires statechange on the port and then on the access;
  - an onmidimessage setter that opens the port implicitly;
  - no set of accesses that keeps growing;
  - channel payloads wrapped in Uint8Array;
  - no midi_stats polling, because Rust logs its own stats (33).
- It is not wired into the app yet; that is 36.

**Blocked by:**

- [01: Desktop package in the workspace and a one-command release .app build](01-desktop-package-release-config.md)
- [02: CI baseline: desktop workflow with Studio and Rust tests](02-ci-baseline-workflow.md)

**Unblocks:** 28, 36, 47

**Parallel notes:** Pure TS in the desktop package, so it runs in parallel with all Rust and Studio work. The lockfile and workflow are shared with 01, 14, 36 and 45. 28, 35, 47, 49 and 50 later edit the same factory modules; serialize them.

## Acceptance criteria

- [ ] The root test:desktop and typecheck include the desktop package, and the CI workflow runs the desktop vitest
- [ ] `pnpm install --frozen-lockfile` passes, and @tauri-apps/api is pinned to 2.13.x
- [ ] Vitest with a fake invoke, fake channel and fake timers covers send order across batches, clear() filtering, statechange on the port and the access, and implicit open through onmidimessage
- [ ] Importing the module starts no timers and touches no globals, and repeated requestMIDIAccess calls do not grow internal tracking
