# 36: Build the TS polyfill into an embedded IIFE, retire the POC polyfill, keep CI green

**Status:** ready-for-agent

**Kind:** task · **Size:** M · **Wave:** 4 · **Plan refs:** Phase 2, Phase 3, D3, D4, D8, R6

**What to build:**

The Phase 2 build order.
- Bootstrap entry:
  - runs in the top frame only, and skips when native requestMIDIAccess exists;
  - installs createWebMidi using invoke and Channel from @tauri-apps/api core, with channels created at open time;
  - logs through 25's log path, replacing the Phase 1 stopgap;
  - leaves a hook point outside the Web MIDI early return, so 44 and 45 can install shims there;
  - carries 27's navigator.locks shim if the polyfill option was chosen. If the localhost option was chosen, check the IIFE and IPC against that origin.
- A Vite library config: iife format, a name, a dedicated gitignored output folder, and no public-dir copy.
- A build:polyfill script, chained into beforeDevCommand and beforeBuildCommand.
- build.rs fails with a clear message when the file is missing.
- The Rust embed points at the new file, and the POC polyfill is deleted.
- withGlobalTauri is set to false. Tauri 2.13's source shows its internals are injected before user init scripts; confirm it at runtime too.
- In the same change, the CI workflow runs build:polyfill before cargo test and before 14's tauri build job, which skips beforeBuildCommand. CI never goes red.
- Update the README's dev flow.
- The deliberately broken CI check is in 42.

**Blocked by:**

- [14: CI: unsigned tauri build job that reuses one WASM and Studio build](14-ci-tauri-build-job.md)
- [15: Desktop TS/Vitest scaffold and the createWebMidi factory with POC parity](15-webmidi-factory-scaffold.md)
- [25: Production log file through tauri-plugin-log, with a log path for page lines](25-production-log-plugin.md)
- [27: Gated: the D3 secure-context fallback, re-probed until every item passes](27-d3-fallback.md)

**Unblocks:** 42, 43, 44, 45, 46, 53

**Parallel notes:** Touches the Tauri config hooks, the Rust embed, the CI workflow, the desktop package and lockfile, and the README. These overlap with 14, 15, 33 (stats consumer), 44 and 45.

## Acceptance criteria

- [ ] cargo build without the built file fails with the clear message
- [ ] `pnpm tauri dev` and the release build both load the new polyfill: ports are listed and the connect screen appears (agent check, no device)
- [ ] Polyfill log lines reach the log file through invoke, with withGlobalTauri false
- [ ] The CI cargo test and tauri build jobs both run build:polyfill and stay green
- [ ] Any D3 shim from 27 lives in the bootstrap and has a vitest
