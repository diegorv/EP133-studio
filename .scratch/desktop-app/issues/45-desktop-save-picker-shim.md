# 45: Desktop Save as: dialog and fs plugins plus a showSaveFilePicker shim

**Status:** done

**Kind:** task · **Size:** S · **Wave:** 5 · **Plan refs:** Phase 5 (5c), D6

**What to build:**

Test-first: write the shim tests in item 1 and see them fail before writing the shim.

The desktop side of 5c and D6. WKWebView has no `window.showSaveFilePicker` (13's probe expects it absent), so 08's `saveAsset` helper falls back to `<a download>` in the app. This ticket supplies the picker with `dialog.save()` and `fs.writeFile()`. After it lands, every Studio export that goes through 08's helper opens the macOS save panel. No Studio code changes.

The contract is 08's global declaration in `apps/studio/src/save-file-picker.d.ts` (or whatever name 08 used), and nothing more:
- `showSaveFilePicker({ suggestedName?, types? })`, where each type is `{ description?: string; accept: Record<string, string[]> }`;
- the handle has only `createWritable()`;
- the writable has only `write(data: ArrayBuffer | Uint8Array | Blob)`, `close()` and `abort(reason?)`.

Today's call sites (08, 18, 29) all pass one type with one MIME and one extension, and no `description`.

1. **Shim, test-first.** New `apps/desktop/src/shims/save-file-picker.ts` exports `installSaveFilePicker(win, deps)`. Like 15's factory and 36's `bootstrap`, it has no side effects at import and reads no globals. `win` is typed `object`: lib.dom has no `showSaveFilePicker`, so a `{ showSaveFilePicker?: … }` type would reject `window` as having no properties in common. `deps` is:

   ```ts
   interface SaveFilePickerDeps {
     save(options: { defaultPath?: string; filters?: { name: string; extensions: string[] }[] }): Promise<string | null>;
     writeFile(path: string, data: Uint8Array): Promise<void>;
   }
   ```

   `save` from `@tauri-apps/plugin-dialog` and `writeFile` from `@tauri-apps/plugin-fs` must fit this type with no adapter. `main.ts` passes them directly (item 3), so `tsc` checks it.

   Behaviour:
   - If `"showSaveFilePicker" in win`, leave it alone. Otherwise define it with `Object.defineProperty` (writable, configurable), with no cast.
   - `showSaveFilePicker(options = {})` calls `deps.save` once:
     - `defaultPath` is `suggestedName` when it is a non-empty string. Otherwise leave the key out.
     - `filters` has one entry per element of `types` that has at least one extension. `extensions` are all the values in that type's `accept`, in order, with one leading `.` stripped, duplicates and empty strings dropped. `name` is the type's `description` when it is non-empty, otherwise the extensions joined with `", "`. Leave the key out when no entry is left.
     - Other picker options (`id`, `startIn`, `excludeAcceptAllOption`) are ignored.
   - `save` resolves `null` (the panel was cancelled): reject with `new DOMException("The user aborted a request.", "AbortError")`. 08 maps that to `cancelled`.
   - `save` rejects: reject with the same value, unchanged. Tauri rejects with a string, which has no `name`, so 08 maps it to `failed` and toasts `saveFailed`. `studioToaster.error` accepts a string reason.
   - `save` resolves a path: resolve a handle whose `createWritable()` resolves a new writable for that path. Each writable has its own buffer. Nothing is written to disk until `close()`. Unlike Chrome, a cancelled or failed export leaves no empty file (16 relies on this).
   - `write(data)` takes a `Uint8Array`, an `ArrayBuffer` or a `Blob`. It keeps a copy of the bytes, so later changes to the caller's buffer are not written. A `Blob` is read with `arrayBuffer()`. Chunks keep the order of the `write` calls, even when a `Blob` read finishes after a later write. Any other argument (string, `DataView`, another typed array, a `{ type: "write" }` object) rejects with a `TypeError`. This stays loud: a new Studio use needs a matching change here.
   - `close()` joins the chunks into one `Uint8Array` and calls `deps.writeFile(path, bytes)` once. It does this even with no chunks, which gives an empty file, as in Chrome. It rejects with `writeFile`'s error unchanged, never with an `AbortError`.
   - `abort()` drops the buffer, never calls `writeFile`, and resolves. It resolves after `close()` too, because 08 calls `abort()` after a failed `close()` and ignores the result.
   - After `close()` or `abort()` has been called, `write()` and `close()` reject with a `TypeError`.

   The whole file crosses IPC in one `writeFile` call. With a `Uint8Array`, the plugin sends it as a raw request body (`plugin:fs|write_file`, path and options in headers), not as a JSON number array. Peak page memory is about twice the file size (the chunks plus the joined copy). The largest real file is the backup zip, which 51 saves.

   Tests in `apps/desktop/src/shims/__tests__/save-file-picker.test.ts`. They use a plain `win` object and fake `save` and `writeFile` that record their calls, under 15's vitest setup (node environment; `DOMException` and `Blob` are Node globals):
   - an existing `showSaveFilePicker` on `win` stays the same function; a missing one is installed; installing calls neither fake;
   - `{ suggestedName: "pattern.mid", types: [{ accept: { "audio/midi": [".mid"] } }] }` calls `save` with `{ defaultPath: "pattern.mid", filters: [{ name: "mid", extensions: ["mid"] }] }`;
   - a `description` becomes the filter name; two MIME keys in one `accept` merge into one filter without duplicates; an entry with no extensions is skipped; no `types` and no `suggestedName` give `save({})`;
   - cancel: `save` resolves `null`, the promise rejects with a `DOMException` named `AbortError`, and `writeFile` is never called;
   - a `save` rejection with the string `"denied"` rejects with `"denied"`;
   - writes of a `Uint8Array`, an `ArrayBuffer` and a `Blob`, then `close()`, call `writeFile` once, with the picked path and one `Uint8Array` that equals the three chunks in order. `writeFile` is not called before `close()`. Changing the first `Uint8Array` after its `write` does not change the written bytes;
   - `close()` with no writes calls `writeFile` with an empty `Uint8Array`;
   - `abort()` after writes resolves, `writeFile` is never called, and a later `write` or `close` rejects with a `TypeError`;
   - `writeFile` rejecting with `"io error"` makes `close()` reject with `"io error"`, and a following `abort()` resolves;
   - a second `close()` rejects with a `TypeError`, and `writeFile` was called once;
   - `write("text")` rejects with a `TypeError`.
2. **JS packages.** From the repo root: `pnpm --filter @ep133/desktop add -D @tauri-apps/plugin-dialog@~2.9.0 @tauri-apps/plugin-fs@~2.8.0`, and commit `pnpm-lock.yaml`. Each npm package keeps the same major.minor as its crate (item 4). Both ask for `@tauri-apps/api` `^2.13.0`, which 15's `~2.13.0` pin satisfies, so only one copy should resolve.
3. **Registration.** In `apps/desktop/src/main.ts` (36's entry), import `save` from `@tauri-apps/plugin-dialog` and `writeFile` from `@tauri-apps/plugin-fs`. Add `{ name: "showSaveFilePicker", install: () => installSaveFilePicker(window, { save, writeFile }) }` to the `shims` list passed to `bootstrap`. 36's bootstrap runs `shims` before its Web MIDI check, and its tests already show that shims run when native `requestMIDIAccess` exists. Vite bundles both plugin modules into `apps/desktop/dist/polyfill.js`. They call `invoke` from `@tauri-apps/api/core`, so `withGlobalTauri` stays `false`.
4. **Rust.**
   - `cargo add tauri-plugin-dialog@~2.9 tauri-plugin-fs@~2.8 --manifest-path apps/desktop/src-tauri/Cargo.toml`. dialog 2.9.0 and fs 2.8.0 ask for tauri `^2.13` and Rust 1.94. 01 pins tauri to `~2.13`, and that pin must hold: if a newer plugin line needs tauri 2.14, stay on these lines. Then run `cargo check --manifest-path apps/desktop/src-tauri/Cargo.toml` without `--locked` and commit `apps/desktop/src-tauri/Cargo.lock`. On today's lock this only adds `tauri-plugin-dialog` 2.9.0, `tauri-plugin-fs` 2.8.0, `tauri-plugin` 2.8.0, `rfd` 0.18.0 and `objc2-uniform-type-identifiers`. No existing package changes version.
   - In the Rust entry module (`src/main.rs` today; follow 21 if it moved the builder), add `.plugin(tauri_plugin_dialog::init())` and `.plugin(tauri_plugin_fs::init())` after every existing `.plugin(...)` call. Single-instance (23) stays first. No `plugins` section in `tauri.conf.json`: neither plugin needs config.
   - `capabilities/default.json`: add `"dialog:allow-save"` and `"fs:allow-write-file"` to `permissions`. If 27 built its localhost branch, `capabilities/localhost.json` gets the same two, because 27 keeps both files' permissions equal and plugin commands from that origin need it. Add no `fs:scope*`, `fs:default`, `dialog:default` or other fs permission, and no `scope` entry. The dialog's `save` command adds the picked file to the fs scope at runtime (`plugins/dialog/src/commands.rs`: `try_fs_scope().allow_file(&path)`), so `write_file` allows exactly the files the user picked. The grant lives in memory and lasts until the app quits.
   - `tauri-build` checks permission identifiers at build time: an unknown one fails `cargo check` with `Permission … not found`.

Out of scope: any change under `apps/studio` (08, 18, 29); `showOpenFilePicker`, `getFile`, `keepExistingData` and streamed writes; Tauri's `on_download` handler (D6 rejected it); the hardware and Chrome run (51); a CSP.

**Commands**, from the repo root (on a clean checkout, run `pnpm install` first):
- `pnpm --filter @ep133/desktop exec vitest run src/shims/__tests__/save-file-picker.test.ts`
- `pnpm test:desktop` and `pnpm --filter @ep133/desktop typecheck`
- `pnpm --filter @ep133/desktop build:polyfill`, then `cargo test --locked --workspace --manifest-path apps/desktop/src-tauri/Cargo.toml`
- `pnpm tauri dev` from `apps/desktop`

**Blocked by:**

- [08: 5c: save helper that can use the picker, wired into pattern and song exports](08-studio-save-as-exports.md)
- [36: Build the TS polyfill into an embedded IIFE, retire the POC polyfill, keep CI green](36-polyfill-build-pipeline.md)

**Unblocks:** 51

**Parallel notes:**
- 36 depends on 27, which is gated. This ticket waits for 27's outcome too, and reads it in `SPIKE_PROD_BUILD.md` to know whether `localhost.json` exists.
- Shared with 23, 25 and 27: the builder chain, the src-tauri `Cargo.toml` and `Cargo.lock`, and the capability files. Regenerate the lock with `cargo check` instead of hand-merging.
- Shared with 36 and 44: `src/main.ts`'s `shims` list, the desktop `package.json` and `pnpm-lock.yaml`. 44 adds its own entry to `shims`; keep both.
- CI needs no change: 36's `build:polyfill` steps and 14's tauri build job build the new code and crates.

## Acceptance criteria

Agent part:
- [x] `save-file-picker.test.ts` covers every case in item 1, was seen failing before the shim existed, and passes. `pnpm test:desktop` and `pnpm --filter @ep133/desktop typecheck` pass.
- [x] `grep -nE '(^|[^.[:alnum:]_])(window|navigator|document|__TAURI__|__TAURI_INTERNALS__)([^[:alnum:]_]|$)' apps/desktop/src/shims/save-file-picker.ts` prints nothing. `src/main.ts` registers the shim and passes the plugins' `save` and `writeFile` without a cast or wrapper.
- [x] After `pnpm --filter @ep133/desktop build:polyfill`, `apps/desktop/dist/polyfill.js` contains `plugin:dialog|save` and `plugin:fs|write_file`. 36's checks on that file still pass: no `import` or `export` lines, and no `__TAURI__` global.
- [x] `pnpm install --frozen-lockfile` passes. `pnpm --filter @ep133/desktop why @tauri-apps/api` shows only 2.13.x. The lock has `@tauri-apps/plugin-dialog` 2.9.x and `@tauri-apps/plugin-fs` 2.8.x under the `apps/desktop` importer.
- [x] `cargo check --locked --manifest-path apps/desktop/src-tauri/Cargo.toml` passes. `cargo tree -i tauri --depth 0 --locked --manifest-path apps/desktop/src-tauri/Cargo.toml` prints `tauri v2.13.x`. The `apps/desktop/src-tauri/Cargo.lock` diff only adds packages, including `tauri-plugin-dialog` 2.9.x and `tauri-plugin-fs` 2.8.x. `git diff --exit-code -- Cargo.lock` passes at the repo root.
- [x] The diff to each capability file adds exactly `dialog:allow-save` and `fs:allow-write-file` and nothing else. The rest of the permissions are what 25 and 27 left (`core:default`, plus 27's `allow-…` command permissions if it built the localhost branch). `grep -nE 'fs:(scope|default|write-all|allow-[a-z]+-write)|dialog:default|"scope"' apps/desktop/src-tauri/capabilities/*.json` prints nothing.
- [x] The two `.plugin(...)` calls come after every other `.plugin(...)` call in the builder chain. If 23 has landed, single-instance is still the first.
- [x] `cargo test --locked --workspace --manifest-path apps/desktop/src-tauri/Cargo.toml` passes after `build:polyfill`.

Author part (a click in the macOS save panel; no EP-133 needed, because pattern exports run in WASM):
- [x] In `pnpm tauri dev`, the pattern editor's Export > MIDI opens the macOS save panel with `pattern.mid` filled in. Saving writes the file: `head -c 4` on it prints `MThd`. Saving over an existing file replaces it after the panel's own confirmation. Cancel writes nothing and shows no toast. If saving shows a `saveFailed` toast, record the error text (Web Inspector console) under `## Comments` and set `**Status:** needs-info`. A denied write reads `forbidden path`. Do not add a static fs scope to work around it.

## Comments

The shim is `apps/desktop/src/shims/save-file-picker.ts`; `main.ts` passes `save` from `@tauri-apps/plugin-dialog` and `writeFile` from `@tauri-apps/plugin-fs` straight into it, so `tsc` proves the deps type fits. No Studio file changed.

Tests: `save-file-picker.test.ts` (18 tests) failed on the missing module before the shim existed. Each test was then proven able to fail by mutating the shim one behaviour at a time and restoring it: the existing-picker check, the descriptor flags, `defaultPath`, filter merge/dedupe, the empty-`suggestedName` omission, the AbortError, the pass-through of a `save` rejection, the byte copy, the Blob ordering, a per-writable buffer, the empty-file close, abort's no-write, the pass-through of `writeFile`'s error, the second-close guard, the `ArrayBuffer` branch, and (with the type guard also removed) string rejection. DataView and other typed-array rejection cannot be separated from the guard's `TypeError` by an unnatural mutation; the guard is one condition, so removing it cannot make those two cases pass.

Concurrency and aliasing pinning: `bytes` from a `Uint8Array` or `ArrayBuffer` are copied at `write()` call time (`slice()`); the copy test mutates the caller's buffer after `write` and still sees the original bytes. Chunks are stored at their call index, not appended on resolution, so the ordering test gates a Blob read, lets a later write resolve first, and still gets call order. Close joins once and writes once.

Reasoned, not tested:
- `close()` while a Blob read is still pending: close awaits all recorded writes; only the ordering test (which awaits writes first) exercises the buffer, not close-during-read.
- `abort()` while a Blob read is pending: abort drops the array; the read may still resolve into the dropped array and never reaches the disk.
- A Blob whose `arrayBuffer()` rejects: the write rejects and `close()` rejects with the same error; no test drives a failing Blob.
- Cross-realm `Blob`/`Uint8Array` values: the page passes same-realm values.

Save-panel evidence (screenshots and the saved file are in `/tmp/koko-45-save/`):
- `01-pattern-editor.png`, `02-export-menu.png`: Beat tab, Export menu with `MIDI (.mid)` and `XML (.musicxml)`.
- `03-save-panel-initial.png`: the first panel, `Save As:` `pattern` (macOS hid the `.mid` extension on a fresh destination) and `Where: Downloads`. The second and third openings showed `pattern.mid` (`10-home-reopened.png`, `13-second-save-panel.png`); the shim passes `suggestedName` as `defaultPath`, pinned by the mapping test. The extension was added by macOS on save.
- `08-after-cancel.png`: Cancel closed the panel, no file was created and no toast appeared.
- `11-inside-symlink.png`, `12-after-save.png`: saved `pattern.mid` in `/tmp/koko-45-save/`; `head -c 4` printed `MThd`, 164 bytes.
- `14-replace-prompt.png`: the panel's own "`pattern.mid` already exists. Do you want to replace it?" prompt.
- `15-after-replace.png`: after Replace, the file (which was overwritten with `OLD` before the second save) is 164 bytes again, starts `MThd`, and its mtime changed from 1796953171 to 1796953265. No `saveFailed` toast in any step; no static fs scope was added.

Getting the panel into `/tmp` needed a route the CLI supports: the save sheet is not exposed as an AX window, so the Where popup could not be expanded, and raw key events posted to the app never reached the panel (`cmd+shift+g` and a plain key both did nothing). I typed an absolute path into `Save As:` once; macOS made it a literal filename with colons in Downloads (that file had `MThd` and was deleted). The successful route was a temporary `~/000-koko-45 -> /tmp/koko-45-save` symlink, entered through the panel's file browser with a headed absolute-coordinate double click; the symlink was removed afterwards. All writes landed in `/tmp/koko-45-save/`.

While the app ran, the log showed one boot-time `first requestMIDIAccess: inputs=1 outputs=1` and CoreMIDI enumerator lines; nobody opened a connection or sent MIDI. The first launch was quit by PID after I misclicked the window's titlebar Close control; it was relaunched and stopped by PID when the checks were done.
