# 45: Desktop Save as: dialog and fs plugins plus a showSaveFilePicker shim

**Status:** ready-for-agent

**Kind:** task · **Size:** S · **Wave:** 5 · **Plan refs:** Phase 5, D6

**What to build:**

The desktop side of 5c and D6, as one vertical slice.
- Rust:
  - add tauri-plugin-dialog and tauri-plugin-fs on the 2.13-compatible line, registered after single-instance;
  - give the main window only dialog:allow-save and fs:allow-write-file;
  - add no static fs scope, because the dialog's save command adds the chosen path to the scope at runtime.
- The bootstrap installs window.showSaveFilePicker when it is missing, independent of the Web MIDI early return:
  - suggestedName maps to the default path, and the accept types map to filters (extensions without the dot);
  - a null dialog result throws an AbortError DOMException;
  - createWritable on the handle buffers write() chunks (Blob, ArrayBuffer, Uint8Array). close() calls fs writeFile once with a single Uint8Array, and abort() drops the buffer.
- Bundle the dialog and fs plugin JS into the IIFE, pinned to the crate line.
- The supported API subset is exactly createWritable, write, close and abort.

**Blocked by:**

- [08: 5c: save helper that can use the picker, wired into pattern and song exports](08-studio-save-as-exports.md)
- [36: Build the TS polyfill into an embedded IIFE, retire the POC polyfill, keep CI green](36-polyfill-build-pipeline.md)

**Unblocks:** 51

**Parallel notes:** The builder chain, Cargo files and capabilities are shared with 23, 25 and 27. The bootstrap, desktop package and lockfile are shared with 36 and 44.

## Acceptance criteria

- [ ] The capability file lists exactly core:default, dialog:allow-save and fs:allow-write-file, and single-instance is still the first plugin
- [ ] Vitest with a fake invoke covers cancel (AbortError), write plus close calling writeFile once with every byte, abort writing nothing, and the filter mapping
- [ ] The shim installs even when native Web MIDI exists
- [ ] In the release .app, a pattern or song export opens the macOS save panel and writes the file (agent check, no device)
