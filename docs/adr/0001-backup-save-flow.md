# 0001. Save a backup through the picker before the capture

- **Status:** Accepted
- **Date:** 2026-12-10
- **Scope:** `apps/studio` "Backup device", and the desktop app that embeds the Studio.
- **Plan:** D1, D6, R10, Phase 5 (5c and its acceptance). Ticket 16 decides this; ticket 29 builds it; ticket 51 measures it.

## Context

"Backup device" saves a zip of the device. Today the click runs this path:

1. The button in `apps/studio/src/components/device/SamplesBackupAliasesPanel.tsx` calls `startBackup` in `apps/studio/src/stores/device-store.ts`. It awaits `command("backup", {})`, then toasts "Starting device backup…". The transport returns "backup started" while the work runs in the background.
2. In `apps/studio/src/api/browser-studio-transport.ts`, `case "backup"` starts one `enqueueHardware` task:
   1. `hw.captureBackup([], onProgress)`, which takes minutes. `captureBackup` in `apps/studio/src/api/ep133/capture-backup.ts` makes the name `EP-133-backup-<ISO time>.zip` when the capture starts, where the time is `new Date().toISOString()` with `:` and `.` replaced by `-`. The same root names the folder inside the zip and the `created` field in `manifest.json`.
   2. `downloadBlob(...)`, an `<a download>` click that gives no success or failure signal. It is skipped when there is no `document`, and when the backup was cancelled during the capture.
   3. `hw.protectSavedBackup(cap.token, ...)`, in the same task and with no check that a file was written. On a complete capture it is skipped only by that same cancel, which returns from the task between the capture and the download.
3. `protectSavedBackup` is the Worker's `protect-backup` job in `apps/studio/src/api/ep133/worker.ts`. It re-reads the live device and compares it with the captured checksums. It fails if the device changed, or if the Worker no longer holds the capture: a new capture clears it, and the end of the device session drops it: `BrowserTransport.disconnect()` terminates the Worker. (`worker.ts` also clears it on a `{ type: "cancel" }` page message, but no page code sends one today.) The backup's own Cancel (`cancel_backup`) only sets a flag in the transport and emits `cancelled`; it does not reach the Worker, so the capture keeps running to the end and the result is dropped.

The stage ends at `done` and the toast says "Device backup complete." even if no file was written. In the desktop app the `<a download>` fallback saves silently to `~/Downloads` (`POC_REPORT.md`). In Chrome the browser decides where it goes, also with no write signal.

The facts this decision rests on:

- `showSaveFilePicker` needs transient user activation. Chrome throws a `SecurityError` without it ([spec, "is allowed to show a file picker"](https://wicg.github.io/file-system-access/#is-allowed-to-show-a-file-picker)), and activation expires a short time after the click ([MDN](https://developer.mozilla.org/en-US/docs/Glossary/Transient_activation)). A picker cannot open on its own when the capture finishes: it needs the original click, or a new one.
- The spec empties the chosen file at pick time: "Set entry's binary data to an empty byte sequence" ([spec, `showSaveFilePicker`](https://wicg.github.io/file-system-access/#api-showsavefilepicker)). So with the picker first, a capture that fails or is cancelled leaves a 0-byte file, and picking an older backup to overwrite destroys it before the device is read.
- D1: `apps/studio` must not know which host runs it. One flow serves both Chrome and the desktop app unless the author accepts a host switch, which D1 rules out today.
- `saveAsset(options, produce)` in `apps/studio/src/components/ui/download.ts` already covers the picker-first shape with `options = { suggestedName, types, signal? }` and returns `"saved" | "cancelled" | "failed"`.
- Re-running a capture is cheaper than the first run: `capture-backup.ts` caches sample PCM in OPFS and reuses unchanged sounds.

## Options

All three keep the picker first for pattern, song and sample exports. They differ only for the backup.

**(a) Picker first.** The picker opens in the "Backup device" click, then the capture runs, then the write, then protect.

- For: one click, and a cancel in the picker starts no device job. It maps directly onto `saveAsset`.
- Against: in Chrome, a failed or cancelled capture leaves a 0-byte file, and picking an older backup destroys it before the capture starts. The timestamped suggested name makes that unlikely, but possible. The picker must open in the click before the store's first `await`, and the page must make the filename before the capture.

**(b) Capture, then a "Save backup…" click.** The capture runs first. A new stage shows "Save backup…"; its click opens the picker, then the write, then protect.

- For: the disk is untouched until there is something to write, and the dialog appears when the user expects it.
- Against: a second click, a new stage and new i18n strings, and the zip stays in page memory until saved. It also needs answers for a user who never clicks Save or reloads, whether the button times out, and that protect gives "saved but unverified" if the device changed between the capture and the click.

**(c) Keep `<a download>` for backups.**

- For: no new UI and no new picker code for backups.
- Against: no write signal, so "backup complete" and protect still run whether or not a file was written. That is today's bug, which D6 set out to fix. The desktop app saves the backup silently to `~/Downloads`.

## Decision

Option (a), picked on 2026-12-10 before ticket 51 timed a real backup. One click is the smallest flow, a cancelled picker starts no device job, and it maps onto the helper that 29 already needs. Option (b) buys a touched-disk-only-when-ready guarantee with a second click, a new stage and new strings; option (c) gives up the write signal that motivates the change. D1 also favours the single flow that needs no host switch.

The known cost is accepted: in Chrome the chosen file is created or emptied at pick time, so a capture that fails or is cancelled leaves a 0-byte file, and picking an older backup to overwrite destroys it before the device is read. The timestamped suggested name makes an accidental overwrite unlikely, not impossible.

## The flow 29 builds

1. **The picker opens in the "Backup device" click.** `startBackup` calls `command("backup", {})` with no `await` before it, and 29 moves the backup branch of `runCommand` before its `await ensureWasm()` so the path from the click to `showSaveFilePicker` has no `await`. The store's "Starting device backup…" toast and the `reading` stage show while the picker is open. The picker's `suggestedName` is made in the page, by a new `backupRoot(created)` in `apps/studio/src/api/ep133/backup-filename.ts`: `EP-133-backup-<ISO time>.zip` by the same rule as today. The picker's `types` are `[{ accept: { "application/zip": [".zip"] } }]`.
2. **A cancel in the picker starts no device job.** `showSaveFilePicker` rejects with an `AbortError`; the helper returns `"cancelled"` with no toast; the transport emits `cancelled`. No capture, no protect, no file. `cancel_backup` is not involved.
3. **The capture runs.** `produce` runs the capture through `enqueueHardware` and returns `{ bytes, filename, mime: "application/zip" }`, with `bytes` holding exactly the archive. `capture-backup.ts` still makes its own name when the capture starts, and that name still names the folder inside the zip, the manifest's `created` and the returned `filename`. The suggestion from step 1 and the capture's name can differ by the seconds or minutes between the click and the capture; 29 accepts that mismatch.
4. **A cancel mid-backup writes nothing.** `cancel_backup` aborts the backup's `AbortController` and emits `cancelled`. The helper stops at its next signal check: no writable is created if the cancel arrives during the capture, and a writable that already exists is aborted without `close()` if it arrives during the write. No protect runs, and the transport emits nothing more. In Chrome the file the picker chose stays empty, or the older backup the user chose is already gone; in the desktop app the disk is untouched. The Worker capture itself still runs to the end, as it does today (29's open question).
5. **The file is written.** Only after `createWritable`, `write` and `close` succeed does the helper return `"saved"`.
6. **Protect runs only after a good write.** On `"saved"`, the transport calls `protectSavedBackup(cap.token)` through `enqueueHardware`.
   - Protect succeeds: stage `done` with the sound and reuse counts, the progress bar fills, and the toast says "Device backup complete.".
   - Protect fails: stage `unverified` with protect's message and the same counts as `done`, the progress line turns red, and the toast says the backup was saved but not verified against the device, with the check's message. This is "saved but unverified", not a failed backup.
7. **A failed write is "not saved".** If the picker fails with an error other than `AbortError`, or `createWritable`, `write` or `close` fails, the helper aborts any writable and toasts "Couldn’t save the file" with the reason, then returns `"failed"`. No protect runs. The transport emits `not-saved`, the progress line turns red, and the store adds the "Backup not saved" toast. The user sees both the save error and the backup verdict.
8. **A capture failure is a failed backup.** If the capture rejects, the transport records the error, aborts the controller and rethrows. The helper sees the aborted signal as soon as `produce` settles, returns `"cancelled"` and toasts nothing. The transport then emits `failed` with the capture's message, and the store toasts "Device backup failed". No protect runs and no `exportFailed` toast appears.
9. **Without `showSaveFilePicker` (Firefox, Safari), the helper falls back to `<a download>`.** It downloads the capture's bytes and returns `"saved"`, so protect runs as it does today; that path has no write signal. 29 adds the signal check after `produce` settles so a cancel or a capture failure skips the download, as the current `backupCancelled` flag does.

Where the filename is made: the picker's suggestion is made in the page, by the transport through `backupRoot(new Date().toISOString())`; the zip's own name, folder and manifest are still made inside the capture. They are not kept in sync (29's accepted mismatch).

What the helper does today, and what 29 still has to add:

- On the picker path, `saveAsset` already checks `signal?.aborted` after `produce` settles, before handling its result or error, and again before `close()`. A picker `AbortError` returns `"cancelled"`; another picker error toasts `saveFailed` and returns `"failed"`; a write or close error aborts the writable, toasts `saveFailed` and returns `"failed"`.
- Its no-picker fallback does not read `options.signal` at all. 29 adds that check to it (and tests both paths); without it, a Cancel during the capture would still download.
- `saveAsset` takes a `produce` that returns the bytes, so 29 has to build the `BinaryAsset` from the capture and create one `AbortController` per backup. The backup branch also has to move ahead of `ensureWasm()` as in step 1; the helper cannot make the picker open inside the click on its own.

## Desktop app

The flow applies to the desktop app unchanged: D1 says the Studio does not know which host runs it, so there is one flow, one helper and one set of stages and toasts. Only the disk behaviour differs. Ticket 45 specifies a desktop shim that supplies `showSaveFilePicker` with `dialog.save()` at pick time and `fs.writeFile()` at `close()`, so it will touch the disk only at write time. With that shim, a cancelled or failed capture leaves the disk untouched, so the 0-byte and overwrite cost is Chrome's only.

## Reopen condition

If ticket 51's R10 verdict says the picker-first backup feels wrong in use, reopen ticket 16 with that evidence (the host, the backup duration, and what felt wrong) before Phase 5 closes. 51 records the verdict in Measurements and sets 16 to `needs-triage`; the option can then be revisited with a measured run behind it.

## Consequences

- Chrome can leave a 0-byte file, or lose the file the user chose to overwrite, when a backup fails or is cancelled after the pick. The desktop app cannot.
- The same flow serves Chrome and the desktop app, so no host branch enters `apps/studio`.
- The no-picker fallback still has no write signal, so on Firefox and Safari protect runs after a download that may not be a write.
- A Cancel does not stop the Worker capture; it only drops the result. That is today's behaviour and 29's open question, not part of this decision.
- The picker's suggested name and the zip's own name can differ by seconds or minutes; 29 accepts the mismatch.
