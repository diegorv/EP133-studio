# 18: 5c: Save as for one sample WAV and the multi-sample zip

**Status:** ready-for-agent

**Kind:** task · **Size:** S · **Wave:** 2 · **Plan refs:** Phase 5, D1, D6, R9

**What to build:**

Generic Studio change, test-first, in its own commit (D1, D6, R9). It moves the two sample downloads onto the save helper from 08, so in Chrome the picker opens at the click, before the device read, and a cancel reads nothing.

Starting point, once 08 has landed:
- `apps/studio/src/components/ui/download.ts` has 08's helper (suggested name `saveAsset(options, produce)`, with `options` = `{ suggestedName, types, signal? }`). It returns `saved`, `cancelled` or `failed`, and toasts failures itself. It calls `showSaveFilePicker` before its first `await` and runs `produce` only after the picker resolves. Without a picker it runs `produce` and downloads `asset.filename`. Use whatever name 08 gave it.
- Two call sites still read first and save after:
  - `apps/studio/src/components/sounds/sample-library-audio.ts`, `downloadSamples(sounds)`. It reads every slot with `fetchSampleWav`, then calls `downloadBlob`. One sound gives one WAV named by the transport's `filename`. More than one gives `EP-133 Samples.zip` (`fflate` `zipSync`, level 0), with entries named by each transport `filename`. `SampleLibrary.tsx` calls it from the Download button through `run(label, operation)`.
  - `apps/studio/src/components/device/SamplesBackupAliasesPanel.tsx`, the sample inspector's `messages.device.wav` button (label "⬇ WAV"): `downloadAsset(fetchSampleWav(selectedSound.slot))`.
- The WAV filename is built inline at the end of `fetchSampleWav` in `apps/studio/src/api/browser-studio-transport.ts`. The stem is `` `${slot padded to 3 digits} ${name}` ``, cut to 60 code points, with every character outside `[\p{L}\p{N}_-]` replaced by `_`, plus `.wav`. `name` is what the device read returns: the slot's metadata name, or else its file name. `http-transport.ts` uses the `Content-Disposition` name, or `${slot padded}.wav`.

Build:
1. New module `apps/studio/src/api/sample-filename.ts` exporting `sampleWavFilename(slot: number, name: string): string`, with the exact rule above moved out of the transport. `fetchSampleWav` in the browser studio transport calls it, so the transport's filename does not change. Don't touch `http-transport.ts`.
2. `downloadSamples` in `sample-library-audio.ts`:
   - Accepts `Array<Pick<SampleDirectoryEntry, "slot" | "name">>`, so both callers can pass their sounds, and returns the helper's result (`Promise<SaveResult>`).
   - Calls the helper with no `await` before it. One sound: `suggestedName` is `sampleWavFilename(sound.slot, sound.name)` from the listing, and types are `[{ accept: { "audio/wav": [".wav"] } }]`. More than one: `suggestedName` is `EP-133 Samples.zip`, and types are `[{ accept: { "application/zip": [".zip"] } }]`.
   - `produce` holds today's work: read the slots one at a time with `fetchSampleWav`, then return a `BinaryAsset`. One sound: the fetched asset as it is. More than one: the zip, with `filename` `EP-133 Samples.zip` and `mime` `application/zip`, and its entries still named by each fetched `filename`. `BinaryAsset.bytes` is an `ArrayBuffer`, so pass the zip's bytes as one with exactly the zip's length.
   - An empty list opens no picker and resolves `cancelled`.
3. `SamplesBackupAliasesPanel.tsx`: the WAV button calls `downloadSamples([selectedSound])`. Remove the `fetchSampleWav` and `downloadAsset` imports this leaves unused.
4. `SampleLibrary.tsx`:
   - `run`'s `operation` may resolve `"cancelled"`. Then `run` clears the status line (`setStatus("")`) and sets no failure, where it would otherwise show "Done". Busy is released in `finally`, as today.
   - The Download button's operation awaits `downloadSamples(selectedOrActive)`. On `cancelled` it returns `"cancelled"`. On `failed` it throws `new Error(t("下载失败", "Download failed"))`, so `run`'s existing catch shows it in red. The helper has already shown the toast.

The picker still opens inside the click. `run` checks its guards, sets busy and the "Downloading…" status, then calls `operation()` synchronously from its async block. `downloadSamples` calls the helper before any `await`. The library stays busy while the picker is open, which blocks other library jobs. If a guard fails, `run` returns and no picker opens.

Naming. The single WAV's picker suggestion now comes from the listing name, not the device read, because the picker opens before the read. Both names come from the same slot metadata and go through the same `sampleWavFilename`, so they match once the listing's names have loaded. They differ only for a slot whose name has not loaded yet: its listing name is the file name, such as `146.pcm`, which gives `146_146_pcm.wav`. They also differ if the sound was renamed on the device since the listing. The anchor fallback still saves the device's name, and zip entries still use it. The PR description must call out this change for the author. See Open questions.

Out of scope: the helper itself and the pattern and song exports (08); the backup (29); the desktop shim (45); `http-transport.ts`; waveform and preview reads (`readSampleWave`, `device-store.ts` `selectSample`), which keep calling `fetchSampleWav` directly. No comment or test may mention Tauri or the desktop app (D1).

Tests, written first and seen failing:
- New `apps/studio/src/api/__tests__/sample-filename.test.ts`: `(146, "VOX_LFREAQ vocal")` → `146_VOX_LFREAQ_vocal.wav`; `(5, "kick")` → `005_kick.wav`; punctuation and spaces become `_`, letters outside ASCII (for example `é`, `鼓`) are kept; a long name is cut so the stem is 60 code points; `(146, "146.pcm")` → `146_146_pcm.wav`.
- `apps/studio/src/api/__tests__/browser-studio-transport.test.ts`, "downloads a sample slot as WAV over USB and skips reads aborted while queued": passes unchanged, still expecting `146_VOX_LFREAQ_vocal.wav`. This proves the extraction kept the transport's name.
- `apps/studio/src/components/sounds/__tests__/sample-library-audio.test.ts`: the module mock of `@/components/ui/download` now provides the helper instead of `downloadBlob`. The fake records `options`, checks that `fetchSampleWav` has not been called yet, runs `produce` and returns `saved`. Give the listing entries real names (for example `know rimshot 1`), not `${slot}.pcm`.
  - One sound: `suggestedName` is `144_know_rimshot_1.wav` with the WAV types. Have the `fetchSampleWav` mock return a different filename (for example `144_renamed.wav`), and check that the produced asset keeps it.
  - Two sounds: `suggestedName` is `EP-133 Samples.zip` with the zip types, `mime` is `application/zip`, and the unzipped entries are the device filenames in slot order, as the existing test asserts.
  - An empty list never calls the helper.
- `apps/studio/src/components/sounds/__tests__/sounds.test.tsx`, reusing the setup of "auditions the focused slot without reading a waveform…" (two selected sounds, `Download (2)`). Stub the picker with `vi.stubGlobal("showSaveFilePicker", fake)`:
  - Right after `fireEvent.click` on `Download (2)`, with no `await`, the fake has been called with `suggestedName: "EP-133 Samples.zip"` and the zip types.
  - With a fake that rejects with `new DOMException("", "AbortError")`, after flushing: no `fetch` call for `/api/sample.wav` without `preview=1`, no status text ("Done" or a failure), `studioToaster.error` not called, and `Download (2)` enabled again.
  - With a fake that resolves and a `/api/sample.wav` response with `ok: false`: the status shows "Download failed".
- `apps/studio/src/components/device/__tests__/device.test.tsx`: in the panel, select `custom snare` (slot 701) as the existing test does, then click "⬇ WAV" with the picker stubbed:
  - the fake was called synchronously with `suggestedName: "701_custom_snare.wav"` and the WAV types;
  - with an `AbortError` fake, after flushing, the number of `fetch` calls for `/api/sample.wav?slot=701` is unchanged from before the click. Selecting the sample already reads it once for the waveform. `studioToaster.error` is not called.

Commands, from the repo root. On a clean checkout, first run `pnpm install` and `pnpm --filter @ep133/studio build:wasm`: the WASM bindings are gitignored and `tsc -b` needs them.
- One file: `pnpm --filter @ep133/studio exec vitest run src/components/sounds/__tests__/sample-library-audio.test.ts`
- Studio suite: `pnpm test:studio`
- Lint: `pnpm lint:studio`; types: `pnpm --filter @ep133/studio typecheck`

**Blocked by:**

- [08: 5c: save helper that can use the picker, wired into pattern and song exports](08-studio-save-as-exports.md)

**Unblocks:** 29, 51

**Parallel notes:**
- In `browser-studio-transport.ts` this ticket only touches the end of `fetchSampleWav` and adds an import. 29 edits the backup region of the same file and its tests, so land this first. 05 and 07 edit other hunks there; rebase.
- 51 is the Chrome and desktop run that exercises these two buttons.

## Acceptance criteria

- [x] `sample-filename.test.ts` covers the cases listed, and the browser studio transport's WAV download test passes unchanged with `146_VOX_LFREAQ_vocal.wav`.
- [x] `sample-library-audio.test.ts` shows the listing-based suggestion for one sound, `EP-133 Samples.zip` for several, no read before the helper is called, and the device filenames on the produced WAV and zip entries.
- [x] `sounds.test.tsx` shows that the library's picker opens inside the click with the zip name, that a cancel reads no sample and leaves no status, failure or toast, and that a failed read shows "Download failed".
- [x] `device.test.tsx` shows that the inspector's WAV button opens the picker inside the click with `701_custom_snare.wav`, and that a cancel adds no sample read.
- [x] No caller of `downloadAsset` remains in `SamplesBackupAliasesPanel.tsx`, and `sample-library-audio.ts` no longer imports `downloadBlob`.
- [x] The PR description states that the single-WAV picker suggestion now comes from the listing name, with the `146_146_pcm.wav` case, for the author's review.
- [x] One commit touching only `apps/studio`. `git show HEAD | grep -i tauri` prints nothing. `pnpm test:studio`, `pnpm lint:studio` and `pnpm --filter @ep133/studio typecheck` pass.

## Open questions

- Suggested name for one sample. The default here is `sampleWavFilename(slot, listing name)`. It matches today's name once names have loaded, but gives `146_146_pcm.wav` for a slot whose name is still loading. The existing test "names WAV files after the sound the device returned, not the listing's file name" shows the device name was chosen on purpose for this case. The alternatives:
  - when the listing name is still the slot's file name (`<digits>.pcm`), suggest `${slot padded}.wav`, the name the http transport already falls back to. That is a small extra rule in `sampleWavFilename`'s caller, with one more test;
  - keep the device name by reading before the picker. That breaks D6's picker-first rule and needs a second click, so it is not recommended.

## Comments

Verified with `pnpm test:studio` (31 files, 190 tests), `pnpm lint:studio`, and
`pnpm --filter @ep133/studio typecheck`. The browser studio transport's WAV
download test passes unchanged with `146_VOX_LFREAQ_vocal.wav`, and the new
`sample-filename.test.ts` pins the other cases. `grep -n "downloadAsset"` in
`SamplesBackupAliasesPanel.tsx` and `grep -n "downloadBlob"` in
`sample-library-audio.ts` print nothing; the transport diff is one import and the
end of `fetchSampleWav`.

Naming change for review: the single WAV's picker suggestion now comes from the
listing name, not the device read, because the picker opens before the read.
Both go through `sampleWavFilename`, so they match once the listing's names have
loaded. A slot whose name has not loaded yet suggests its file name: slot 146
with `146.pcm` gives `146_146_pcm.wav`. The zip entries and the no-picker
fallback still save the device name. There is no pull request in this workflow,
so this statement is also in the code commit's message body.

The open question took the ticket's default, `sampleWavFilename(slot, listing
name)`; the alternative rule for unloaded names was not added.
