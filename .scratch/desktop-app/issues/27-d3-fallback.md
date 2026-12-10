# 27: Gated: the D3 secure-context fallback, re-probed until every item passes

**Status:** ready-for-agent

**Kind:** task · **Size:** S · **Wave:** 3 · **Plan refs:** Phase 0, Phase 1, D3, R1, R7

**What to build:**

Gate: start only if 13 recorded that isSecureContext, navigator.locks or another required secure-context API fails under tauri://localhost. Otherwise close this ticket as not needed, with a note in SPIKE_PROD_BUILD. A ticket closed that way counts as satisfied for its dependents (36, 40).
- Localhost option:
  - tauri-plugin-localhost on a fixed, documented port that must never change, because the port is part of the storage origin (the same data-loss class as R7);
  - load the window from the external localhost URL;
  - add a capability that allows IPC from that origin (check against the Tauri docs);
  - register it after single-instance.
- Polyfill option, valid only if every Worker-scope API passed:
  - a separate, test-first, generic Studio commit that turns the browser transport's guard into a pure feature check (requestMIDIAccess and navigator.locks exist). The Studio learns nothing about Tauri (D1);
  - a page-scope navigator.locks shim in the desktop init script, written as a standalone function so 36 can move it into the TS bootstrap.
Re-run the 13 probe with the fallback active, including the Worker-scope items inside a module Worker, until every item passes. Record the re-run.

**Blocked by:**

- [13: Phase 0 spike: probe the release .app and choose the D3 outcome](13-prod-build-probe.md)

**Unblocks:** 36, 40

**Parallel notes:** The localhost option touches the window URL, Cargo files, capabilities and plugin order, shared with 23, 25 and 45; single-instance stays first. The polyfill option touches the browser transport's guard (also 05, 09, 17) and the POC polyfill (also 32).

## Acceptance criteria

- [ ] The gate decision is recorded in SPIKE_PROD_BUILD
- [ ] If built: every Phase 0 probe item, including randomUUID and OPFS inside a module Worker, passes in the release .app with the fallback, and the re-run is recorded
- [ ] Localhost: the port is a named constant documented as permanent, and the IPC capability is scoped to that origin
- [ ] Polyfill: the Studio commit is separate, test-first and has no Tauri reference, and the Studio suite passes
