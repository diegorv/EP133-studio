# 08: 5c: save helper that can use the picker, wired into pattern and song exports

**Status:** ready-for-agent

**Kind:** task · **Size:** M · **Wave:** 1 · **Plan refs:** Phase 5, D1, D6, R9

**What to build:**

The first vertical "Save as" slice. A generic Studio change, test-first (D1, D6, R9). Chrome gets a real save dialog. Browsers without `showSaveFilePicker` keep today's anchor download.

Today `apps/studio/src/components/ui/download.ts` has `downloadAsset(request: Promise<BinaryAsset>)` and `downloadBlob(blob, filename)`. `downloadAsset` receives a promise, so the export has already started before a picker could open. It toasts `exportFailed` on any error. The new helper takes a thunk instead.

**1. The helper.** Add it to `download.ts` (suggested name `saveAsset`):

```ts
export type SaveResult = "saved" | "cancelled" | "failed";
export interface SaveAssetOptions {
  suggestedName: string;
  types: SaveFilePickerAcceptType[]; // { description?: string; accept: Record<string, string[]> }
  signal?: AbortSignal;
}
export function saveAsset(options: SaveAssetOptions, produce: () => Promise<BinaryAsset>): Promise<SaveResult>;
```

`BinaryAsset` is `{ bytes: ArrayBuffer; filename: string; mime: string }` from `@/api/transport`.

When `window.showSaveFilePicker` exists:
1. Call it with `{ suggestedName, types }` before the helper's first `await`. An async function runs synchronously up to its first `await`, so the call still happens inside the click. Chrome rejects the picker without transient user activation.
2. Once the picker resolves, run `produce()`.
3. Then call `handle.createWritable()`, `await writable.write(asset.bytes)` (one call), then `await writable.close()`. Return `saved`.

Outcomes on the picker path:
- The picker rejects with `name === "AbortError"`: return `cancelled`. Don't run `produce`, don't toast.
- The picker rejects with any other error (for example `SecurityError` when activation was lost): return `failed`, toast `saveFailed` with the error, and don't run `produce`. Don't fall back to the anchor download, so a lost gesture shows up as an error.
- `produce` rejects: return `failed` and toast `exportFailed` with the error, as `downloadAsset` does today. Create no writable.
- `createWritable`, `write` or `close` rejects: if a writable exists, call `writable.abort()` and ignore any error it throws. Return `failed` and toast `saveFailed` with the original error.
- `signal`:
  - aborted when `produce` settles (resolved or rejected): return `cancelled`, create no writable, don't toast;
  - aborted after `write` and before `close`: call `writable.abort()`, return `cancelled`, don't toast.

  None of this ticket's call sites pass a signal. It exists for the backup cancel in 29.

Without `window.showSaveFilePicker`: run `produce()`. Then call `downloadBlob(new Blob([asset.bytes], { type: asset.mime }), asset.filename)` and return `saved`. If `produce` rejects, toast `exportFailed` and return `failed`. The fallback keeps the transport's filename, not `suggestedName`.

A known consequence: Chrome creates or empties the chosen file at pick time. If `produce` then fails, an empty file is left. That can happen for a pattern with errors, because `exportScore` throws on invalid text. See Open questions.

**2. Type declarations.** The TS DOM lib has no `showSaveFilePicker`. Check with `grep -c showSaveFilePicker node_modules/typescript/lib/lib.dom.d.ts` after install. Add a global declaration file under `apps/studio/src/`, for example `src/save-file-picker.d.ts`. `tsconfig.app.json` includes all of `src`. In it:
- augment `Window` with an optional `showSaveFilePicker(options)`;
- declare the options and accept-type shapes;
- declare its own minimal handle and writable types, not lib.dom's `FileSystemFileHandle` and `FileSystemWritableFileStream`. The handle has only `createWritable()`. The writable has only `write(data: ArrayBuffer | Uint8Array | Blob)`, `close()` and `abort(reason?)`.

`tsc` then holds the Studio to that subset, which is exactly what the desktop shim in 45 implements.

**3. i18n.** Add `saveFailed` to `enNotifications` and `zhCNNotifications` in `apps/studio/src/i18n/locales/notifications.ts`. Suggested copy: "Couldn’t save the file" / "文件保存失败". `zhCNNotifications` is typed `Record<NotificationKey, string>`, so `tsc` also enforces parity. `studioToaster.error` in `apps/studio/src/components/ui/toast.tsx` takes the key.

**4. Call sites.** Use the helper in place of `downloadAsset`:
- `apps/studio/src/components/beat/PatternEditor.tsx`: the Export menu's two `MenuItem onSelect` handlers. `produce` is `() => exportScore(format, text)`.
- `apps/studio/src/components/song/SongExportPanel.tsx`: the Download MIDI and Download MusicXML buttons. `produce` is `() => exportScore(format, exportTarget)`.

Each handler calls `saveAsset` directly, with no `await` before it.

Suggested names are `pattern.mid` and `pattern.musicxml` for both screens. Those are the names the real app downloads today: `main.tsx` installs `createBrowserStudioTransport()`, whose `exportScore` returns them even for songs. Picker types:
- MIDI: `{ accept: { "audio/midi": [".mid"] } }`
- MusicXML: `{ accept: { "application/vnd.recordare.musicxml+xml": [".musicxml"] } }`

These are the MIME types both transports use today. Define the names and types once, keyed by `ScoreFormat`, and share them between the two call sites. Leave out `description`, which is optional, so no new i18n is needed.

These two jobs run in WASM in the browser transport and read nothing from the device. In tests, the default `httpTransport` fetches `/api/midi?what=…` or `/api/musicxml?what=…`.

**Out of scope:**
- the sample WAV and multi-sample zip (18), and the backup (29, after the 16 decision);
- the desktop shim (45);
- the Chrome and desktop run (51);
- changing transport filenames.

Keep `downloadAsset` and `downloadBlob` exported and unchanged. `SamplesBackupAliasesPanel.tsx`, `sounds/sample-library-audio.ts` and `api/browser-studio-transport.ts` still use them, and `sample-library-audio.test.ts` mocks the module with only `downloadBlob`. No comment or test may mention Tauri or the desktop app (D1).

**Tests** (write them first, see them fail):
- New `apps/studio/src/components/ui/__tests__/download.test.ts`.
  - Stub the picker with `vi.stubGlobal("showSaveFilePicker", fake)`. The fake handle and writable record their calls in order.
  - Spy on `studioToaster.error` and on `HTMLAnchorElement.prototype.click`, as `song.test.tsx` does.
  - Cover every outcome listed in section 1, including that the picker is called before `produce` and before the returned promise is awaited.
  - jsdom has no `showSaveFilePicker`, so without the stub the fallback path runs.
- `apps/studio/src/components/beat/__tests__/beat.test.tsx`: render `PatternEditor`, open the Export menu and select the MIDI item.
  - Right after the select event, with no `await`, the fake picker has been called with the suggested name and MIDI types, and `fetchMock` has not been called with `/api/midi`.
  - With a picker that rejects with an `AbortError`, after flushing, `fetchMock` was never called with `/api/midi` and `studioToaster.error` was not called.
  - If the menu library runs `onSelect` after the click rather than inside it, the first assertion may wait for one flush, but the picker must still run before any `/api/midi` fetch. Say so in the commit message.
- `apps/studio/src/components/song/__tests__/song.test.tsx`:
  - The existing "opens a saved song and downloads MIDI and MusicXML through the transport" test passes unchanged. It runs the fallback and expects the Content-Disposition names `set-one.mid` and `set-one.musicxml`.
  - Add one test with the fake picker: a click on Download MIDI calls the picker synchronously, with `suggestedName: "pattern.mid"`, before any `/api/midi` fetch. The writable then receives the fetched bytes and `close` is called.

Commands, from the repo root. On a clean checkout, first run `pnpm install` and `pnpm --filter @ep133/studio build:wasm`: the WASM bindings are gitignored and `tsc -b` needs them.
- One file: `pnpm --filter @ep133/studio exec vitest run src/components/ui/__tests__/download.test.ts`
- Studio suite: `pnpm test:studio`
- Lint: `pnpm lint:studio`; types: `pnpm --filter @ep133/studio typecheck`

**Blocked by:** None (can start immediately)

**Unblocks:** 18, 29, 45

**Parallel notes:**
- 18 and 29 switch the remaining call sites after this.
- 29 may use the helper in either backup flow 16 can choose. With picker-first, `produce` is the capture. With save-after-capture, a second click calls the helper with a thunk that returns the captured bytes.
- 45 implements the same API subset on the desktop side.
- 06 adds `toast.test.tsx` to the same new `components/ui/__tests__/` folder; no file overlaps.
- 29 and 30 also add keys to `notifications.ts`; expect small rebases.

## Acceptance criteria

- [x] `download.test.ts` covers each outcome in section 1:
  - the picker is called before `produce`, and the writes happen in order (`createWritable`, `write` with the asset bytes, `close`);
  - an `AbortError` gives `cancelled` with no `produce` and no toast;
  - another picker error gives `failed` with a `saveFailed` toast and no `produce`;
  - a `produce` failure gives `failed` with an `exportFailed` toast and no writable;
  - a `write` or `close` failure calls `abort` and gives `failed` with a `saveFailed` toast;
  - both `signal` cases give `cancelled` with no toast;
  - the fallback downloads `asset.filename` with `asset.mime`, and a fallback `produce` failure toasts `exportFailed`.
- [x] The `beat.test.tsx` tests show that selecting the MIDI menu item opens the picker before any export fetch, and that a cancelled picker never fetches `/api/midi` and shows no toast.
- [x] The existing `song.test.tsx` download test passes unchanged, and the new song test shows the picker opening inside the click with `pattern.mid`.
- [x] The global declaration file's handle and writable types declare only `createWritable`, `write`, `close` and `abort`. No Studio code reaches the picker or the writable through `any` or a cast.
- [x] `saveFailed` exists in both locales. The i18n parity test (`i18n.test.tsx`, "keeps full structural key parity between en and zh-CN catalogs") passes.
- [x] `downloadAsset` and `downloadBlob` keep their signatures and behaviour.
- [x] One commit touching only `apps/studio`. `git show HEAD | grep -i tauri` prints nothing. `pnpm test:studio`, `pnpm lint:studio` and `pnpm --filter @ep133/studio typecheck` pass.

## Open questions

- Suggested filenames in the picker. The default in this ticket is `pattern.mid` / `pattern.musicxml` for both screens, which is what the real app downloads today. The alternative:
  - use the editor's pattern name (`useEditorStore` `name`) for pattern exports;
  - use the song store's `name` for song exports, falling back to `song`, but never `exportTarget`, which is the arrangement text, such as `intro x2, intro+verse`.

  The alternative gives better names but changes what users see and needs a filename sanitiser (18 extracts one for samples). Only the picker suggestion would change: the fallback keeps the transport's name.
- Empty file after a failed export. Chrome creates the file at pick time, so exporting a pattern with errors leaves a 0-byte file next to the `exportFailed` toast. The default here is to accept that. The alternative is to disable the Export items while the editor store has `issues`, which is a small UI change outside this helper.

## Comments

Verified with the 12 outcomes in `download.test.ts`, both picker cases in `beat.test.tsx`, the unchanged and new `song.test.tsx` download cases, the i18n parity test, `pnpm test:studio` (28 files, 163 tests), `pnpm lint:studio` and `pnpm --filter @ep133/studio typecheck`. `git diff main` for the sample, browser transport and device folders is empty. Not checked: real Chrome picker behaviour, since jsdom only exercises the stubbed picker. Both open questions took the ticket defaults: `pattern.mid` / `pattern.musicxml` for both screens, and a failed export may leave an empty file.
