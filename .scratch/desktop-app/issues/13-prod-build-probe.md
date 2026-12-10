# 13: Phase 0 spike: probe the release .app and choose the D3 outcome

**Status:** ready-for-agent

**Kind:** spike · **Size:** S · **Wave:** 2 · **Plan refs:** Phase 0, D3, R1, R2

**What to build:**

Retire R1 and R2.
- Build a temporary probe (an initialization script or a probe page) on a throwaway branch. It is committed there, never merged, and the spike note links to it.
- Under tauri:// there is no dev-server log endpoint and the Studio log is off. Results therefore go out through a temporary Rust command that appends JSON lines to a file.
- Record every Phase 0 item:
  - origin, isSecureContext, navigator.locks, and a locks.request round trip;
  - crypto.randomUUID and OPFS (getDirectory, then createWritable), on the page and inside a module Worker. The Studio's Worker and its backup checkpoints use them there, and an init script cannot shim Worker scope;
  - audioWorklet.addModule from a blob URL, and whether mediaDevices exists;
  - whether init scripts run in Worker scope;
  - a module Worker with a dynamic import();
  - the WASM content-type, and instantiateStreaming;
  - a same-origin asset fetch, and whether a missing path returns index.html (tauri#9975);
  - whether showSaveFilePicker exists.
- Then load the real Studio in the release build. The probe reports whether the Worker and WASM started and whether the connect screen rendered, by checking the DOM. If that cannot be detected, 26 checks it by eye.
- Write SPIKE_PROD_BUILD next to the plan. It ends with the D3 outcome: none, localhost or polyfill. The polyfill option is ruled out if any Worker-scope API is withheld.

**Blocked by:**

- [01: Desktop package in the workspace and a one-command release .app build](01-desktop-package-release-config.md)

**Unblocks:** 26, 27

**Parallel notes:** The probe branch is throwaway. The outcome decides 27, and it may change the window URL and capabilities that 23 and 25 touch.

## Acceptance criteria

- [ ] Every automatable Phase 0 item has a recorded result, with page and Worker scope listed separately for randomUUID and OPFS
- [ ] Whether the real Studio's Worker and WASM start, and whether the connect screen renders, is recorded (or handed to 26)
- [ ] The D3 outcome is recorded with its reasons
- [ ] Only the spike note lands on the main line; the probe lives on its throwaway branch

## Open questions

- D3: if the Phase 0 probe (13) shows tauri://localhost is not a secure context, do you accept tauri-plugin-localhost, despite its 'considerable security risks' warning and a storage origin tied to the port forever? The polyfill option only works if every Worker-scope API passes.
