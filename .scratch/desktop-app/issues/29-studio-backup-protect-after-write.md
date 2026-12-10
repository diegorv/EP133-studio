# 29: 5c: protect a backup only after its file is written

**Status:** done

**Kind:** task · **Size:** M · **Wave:** 3 · **Plan refs:** Phase 5, D1, D6, R10, R9

**What to build:**

Generic Studio change, test-first, in its own commit (D1, D6, R9). First read 16's ADR (`docs/adr/0001-backup-save-flow.md`, or the number 16 used). It picks option (a), (b) or (c). Build the "Every option" part, then only the section for the chosen option. Where the ADR's flow differs from a detail below, the ADR wins; say so in the commit message.

**Today.**
- Click path: the "Backup device" button in `apps/studio/src/components/device/SamplesBackupAliasesPanel.tsx` runs `void startBackup()`. The device store's `startBackup` (`apps/studio/src/stores/device-store.ts`) calls `command("backup", {})` (`api/client.ts`) with no `await` before it. In `apps/studio/src/api/browser-studio-transport.ts`, `tracedCommand` calls `runCommand`, which awaits `ensureWasm()` before its `switch`.
- `case "backup"` checks `activeHardware()` and `backupStatus.running`, emits stage `reading` and returns `"backup started"`. In the background, one `enqueueHardware` task runs:
  1. `hw.captureBackup([], onProgress)`;
  2. `downloadBlob(...)`, an `<a download>` click with no success signal, skipped when `document` is undefined;
  3. `hw.protectSavedBackup(cap.token, ...)`, unconditionally.

  It then emits `done`. Any error emits `failed`. So a protect failure after the download shows "Device backup failed", even though the file was saved.
- `case "cancel_backup"` only sets `backupCancelled` and emits `cancelled`. The Worker capture keeps running to the end. `worker.ts` would abort a job on a `{ type: "cancel" }` page message, but no page code sends one; the end of the device session terminates the Worker instead. The transport then drops the result.
- `protectSavedBackup` is the Worker's `protect-backup` job. It re-reads the device and compares it with the captured checksums. It throws if the device changed, or if the Worker no longer holds the capture (after a new capture or the end of the session).
- `captureBackup` in `apps/studio/src/api/ep133/capture-backup.ts` names the archive `EP-133-backup-<created>.zip`, where `<created>` is `new Date().toISOString()` with `:` and `.` replaced by `-`. It is set when the capture starts. The same root names the folder inside the zip, and `created` goes into `manifest.json`. The file imports the WASM bindings, so page code must not import it.
- In the device store, `subscribeEvents` treats only `done`, `failed` and `cancelled` as not running. It toasts `backupFailed` on `failed` and `backupComplete` on `done`. The panel's progress line shows the raw stage string and turns red only for `failed`.
- `api/http-transport.ts` posts `/api/backup`. The device-store test ("loads samples, triggers backup/cancel + SSE progress, and sets/removes aliases") drives the backup through it with a stubbed `fetch`. Leave that file unchanged.

**Every option.**
1. A protect failure after the file was written is no longer `failed`. Emit stage `unverified` with `error` set to protect's message and the same `downloaded` and `copied` counts as `done`. `backupStatus` gets the same fields with `running: false`.
2. Device store `subscribeEvents`: add `unverified`, and `not-saved` where the option uses it, to the not-running stages. On `unverified`, call `studioToaster.error("backupUnverified", event.error)`. On `not-saved`, call `studioToaster.error("backupNotSaved")`.
3. Panel: the progress bar and text turn red for `not-saved` and `unverified`, as they do for `failed`.
4. Add the keys to `enNotifications` and `zhCNNotifications` in `apps/studio/src/i18n/locales/notifications.ts`, in the same order in both. `zhCNNotifications` is typed `Record<NotificationKey, string>`, so `tsc` enforces parity, and the parity test in `i18n/__tests__/i18n.test.tsx` covers the catalog. Suggested copy:
   - `backupUnverified`: "Backup saved, but not verified against the device" / "备份已保存，但未能与设备核对"
   - `backupNotSaved` (options a and b): "Backup not saved" / "备份未保存"
5. `device-store.test.ts`: new test. Emit `{ type: "backup", stage: "not-saved" }` and `{ type: "backup", stage: "unverified", error: "boom" }` on `realtimeBus`, with `vi.spyOn(studioToaster, "error")`. After each, `backupBusy` is false and the matching toast was called (`"backupUnverified", "boom"` for the second). The existing backup test passes unchanged.

**Option (a): picker first.** The transport's backup branch calls 08's helper (`saveAsset(options, produce)` in `components/ui/download.ts`, or whatever name 08 used) where it calls `downloadBlob` today. No new transport method, and no change to `http-transport.ts` or the store's `startBackup`.
1. Synchronous path. The picker must open inside the click. Move the backup branch so it runs before `await ensureWasm()` in `runCommand`; it needs no WASM. The path from the click to `showSaveFilePicker` then has no `await`. Keep `startBackup` calling `command("backup")` with no `await` before it.
2. Filename. Add `apps/studio/src/api/ep133/backup-filename.ts` exporting `backupRoot(created: string): string`, the rule above. `capture-backup.ts` uses it, so its output is unchanged. The transport's `suggestedName` is `` `${backupRoot(new Date().toISOString())}.zip` ``. Picker types are `[{ accept: { "application/zip": [".zip"] } }]`.
3. Create one `AbortController` per backup and pass its `signal` to the helper. `cancel_backup` aborts it, and otherwise behaves as today. It may replace the `backupCancelled` flag.
4. `produce` runs the capture through `enqueueHardware` and returns `{ bytes, filename: cap.filename, mime: "application/zip" }`. `bytes` is an `ArrayBuffer` holding exactly the archive's bytes; avoid copying when `cap.archive.buffer` already is exactly that. Keep `cap` for the token. If the capture rejects, record the error, abort the controller and rethrow. With step 7, the helper then returns `cancelled` and does not toast `exportFailed`. The transport emits `failed` with the capture's message, so the store shows `backupFailed` as today.
5. After the helper resolves:
   - `saved`: run `protectSavedBackup(cap.token)` through `enqueueHardware`, then emit `done`, or `unverified` if it rejects;
   - `cancelled`: no protect. After a capture failure, emit `failed` (step 4). After the user's Cancel, emit nothing more, because `cancel_backup` already emitted `cancelled`. Otherwise the picker was cancelled and no capture ran: emit `cancelled`;
   - `failed`: the picker failed with an error other than `AbortError`, or `createWritable`, `write` or `close` failed. The helper has already toasted `saveFailed` and aborted the writable if one existed. No protect; emit `not-saved`.
6. Remove the `typeof document` guard and the `downloadBlob` import, which this leaves unused.
7. Signal precedence in the helper. 08's ticket says both "`produce` rejects: toast `exportFailed`" and "signal aborted when `produce` settles: return `cancelled`, don't toast", and has no test for both at once. Its fallback path (no `showSaveFilePicker`) does not read the signal, so a Cancel during the capture would still download, where today `backupCancelled` skips it. Only this ticket passes a signal (18 and 08's call sites don't). In `apps/studio/src/components/ui/download.ts`, make `saveAsset` check `signal?.aborted` as soon as `produce` settles, before it handles the result or the error, on both paths: return `cancelled`, create no writable, don't call `downloadBlob`, don't toast. If 08's helper already does this, change no code, but add the tests.

Known and unchanged:
- In Chrome the picked file is created or emptied at pick time, so a cancel or failure leaves an empty file (16's ADR, HC-27).
- After Cancel, the Worker capture still runs to the end (see Open questions).
- Without `showSaveFilePicker` (Firefox, Safari), the helper downloads `cap.filename` with `<a download>` and returns `saved`, so protect runs as it does today. There is no write signal on that path. A Cancel or a capture failure during the capture skips the download (step 7), as `backupCancelled` does today.
- The stage reads `reading`, and the store's `backupStarting` toast shows, while the picker is open.

Tests for (a), in `apps/studio/src/api/__tests__/browser-studio-transport.test.ts`:
- Add a `describe` block. Use `fakeHardware(...)` and connect it as "uploads raw PCM from the sample library to a slot over USB" does.
- Stub the picker with `vi.stubGlobal("showSaveFilePicker", fake)`. Reuse 08's fake if 08 put it in a shared helper. The fake handle and writable, and the `protectSavedBackup` mock, push to one call log, so the tests can assert order.
- Spy on `studioToaster.error`.
- Cases:
  - Call `transport.command("backup", {})` without awaiting it. The fake picker has already been called, with a `suggestedName` matching `/^EP-133-backup-.+\.zip$/` and the zip types, and `captureBackup` has not.
  - Order: `createWritable`, `write` (with the archive's bytes), `close`, then `protectSavedBackup("t", ...)`. The last backup event is `done`.
  - A picker that rejects with `new DOMException("", "AbortError")`: no `captureBackup`, no protect, the last event is `cancelled`, and no toast.
  - `write` rejects: `abort` is called, there is no protect, and the last event is `not-saved`. Repeat with `close` rejecting.
  - `captureBackup` rejects with `new Error("boom")`: no `createWritable`, no protect, the last event is `failed` with `error: "boom"`, and `studioToaster.error` was not called with `"exportFailed"`.
  - Cancel during the capture. `captureBackup` waits on a deferred; call `cancel_backup`, then resolve the deferred. There is no `createWritable` and no protect, and the last event is `cancelled`.
  - Cancel during the write. `write` waits on a deferred; call `cancel_backup`, then resolve it. `abort` is called, `close` is not, and there is no protect.
  - `protectSavedBackup` rejects after `close`: the last event is `unverified`, with protect's message.
  - Fallback, with no picker stub. Spy on `URL.createObjectURL` and `HTMLAnchorElement.prototype.click`, as `song.test.tsx` does. The anchor click comes before protect (compare `mock.invocationCallOrder`), and the last event is `done`.
  - Fallback, `captureBackup` rejects with `new Error("boom")`: no anchor click, no protect, the last event is `failed` with `error: "boom"`, and `studioToaster.error` was not called with `"exportFailed"`.
  - Fallback, Cancel during the capture (deferred as above): no anchor click, no protect, and the last event is `cancelled`.
- In `apps/studio/src/components/ui/__tests__/download.test.ts` (08's file), for step 7, with a `produce` that aborts the controller and then rejects:
  - with the picker stub: `cancelled`, no `createWritable`, no `studioToaster.error` call;
  - without it: `cancelled`, no anchor click, no toast;
  - without it, a `produce` that aborts the controller and then resolves: `cancelled`, no anchor click.
- Remove the backup lines, from `vi.stubGlobal("document", undefined)` to `vi.unstubAllGlobals()`, from "wires samples, pads, backup, and upload through the unified hardware transport". The new block covers them.
- New `apps/studio/src/api/__tests__/backup-filename.test.ts`: `backupRoot("2026-12-10T09:08:07.123Z")` gives `EP-133-backup-2026-12-10T09-08-07-123Z`.

**Option (b): capture, then a "Save backup…" click.**
1. `case "backup"` captures as today, without the download.
   - On success, keep `{ asset, token }` (asset built as in (a) step 4) in the transport closure. Emit a new stage `captured`, with `running: false`.
   - Drop the held capture on a new backup, on `cancel_backup` and in `clearDeviceCaches`.
2. Add a `save_backup` command to `CommandMap` in `api/types.ts`, typed `{ req: Record<string, never>; res: string }`.
   - Its branch runs before `await ensureWasm()`, like (a) step 1. With nothing held, it throws a `CommandError`.
   - It calls 08's helper with `suggestedName: asset.filename`, the zip types and `produce: async () => asset`.
   - `saved`: protect, then `done` or `unverified`, then drop the held capture.
   - `cancelled`: stay in `captured`.
   - `failed`: stay in `captured`, so the user can retry; the helper has already toasted `saveFailed`.
   - Follow the ADR for a user who never saves, a reload and any timeout. Use `not-saved` and `backupNotSaved` only if the ADR has the capture dropped unsaved.
3. Device store:
   - a `saveBackup` action that calls `command("save_backup", {})` with no `await` before it;
   - `captured` joins the not-running stages and toasts `studioToaster.info("backupCaptured")`.
4. Panel: a "Save backup…" button, shown while `backup.stage === "captured"`, runs `void saveBackup()`.
5. i18n:
   - `device.saveBackup` in the `Messages` type and in `en.ts` and `zh-CN.ts`;
   - `backupCaptured` in both notification catalogs.

   Suggested copy:
   - "Save backup…" / "保存备份…"
   - "Backup ready. Choose Save backup… to write the file." / "备份已就绪，请点击“保存备份…”写入文件。"
6. Remove the `downloadBlob` call and import. No page-side filename: the capture's name is known by then.

Tests for (b):
- In the transport test file, the same fake picker and call log as (a):
  - `backup` ends in `captured` and calls neither the picker nor protect;
  - `save_backup` called without awaiting has already called the picker with `cap.filename`;
  - order: `write`, `close`, protect, `done`;
  - a picker `AbortError` keeps `captured`, and a second `save_backup` then saves;
  - a `write` failure calls `abort`, keeps `captured` and runs no protect;
  - a protect failure gives `unverified`;
  - `save_backup` with nothing held rejects.
- Device store: `captured` is not busy and toasts `backupCaptured`.
- `components/device/__tests__/device.test.tsx`: with the store's `backup` set to stage `captured`, the panel shows "Save backup…", and a click posts `/api/save_backup`.

**Option (c): backups keep `<a download>`.** No picker and no `not-saved` stage.
- Keep `downloadBlob` and the order: capture, download, protect. Build the "Every option" part, so a protect failure gives `unverified`.
- If the ADR changes what `done` says, update `backupComplete` in both locales.
- Tests: in "wires samples, pads, backup, and upload…", replace `vi.stubGlobal("document", undefined)` with spies on `URL.createObjectURL` and `HTMLAnchorElement.prototype.click`. Assert that the click comes before `protectSavedBackup` and that the anchor's `download` is `cap.filename`. Add one test where protect rejects, which gives `unverified`.

**Out of scope:**
- 08's helper, except the signal precedence in (a) step 7;
- the desktop shim (45) and the hardware run (51);
- `http-transport.ts`;
- the Worker's capture and protect jobs, and aborting the Worker capture on Cancel.

No comment or test may mention Tauri or the desktop app (D1).

**Commands**, from the repo root. On a clean checkout, first run `pnpm install` and `pnpm --filter @ep133/studio build:wasm`: the WASM bindings are gitignored, and `tsc -b` needs them.
- One file: `pnpm --filter @ep133/studio exec vitest run src/api/__tests__/browser-studio-transport.test.ts` (the same for `src/stores/__tests__/device-store.test.ts`, `src/i18n/__tests__/i18n.test.tsx` and, for (a), `src/components/ui/__tests__/download.test.ts`)
- Studio suite: `pnpm test:studio`
- Lint: `pnpm lint:studio`; types: `pnpm --filter @ep133/studio typecheck`

**Blocked by:**

- [08: 5c: save helper that can use the picker, wired into pattern and song exports](08-studio-save-as-exports.md)
- [16: Decide R10: picker-first or save-after-capture for backups (ADR)](16-backup-save-flow-decision.md)
- [18: 5c: Save as for one sample WAV and the multi-sample zip](18-studio-sample-save-as.md)

**Unblocks:** 51

**Parallel notes:**
- 18 edits the end of `fetchSampleWav` and the imports of `browser-studio-transport.ts`; this ticket edits the backup branches, `runCommand` and the imports. Land 18 first.
- 05 (`connectMidi`) and 07 (`tracedCommand`) edit other hunks of the same file; rebase. After 07, `tracedCommand` must still call `runCommand` with no `await` before it.
- 30, in the same wave, also edits `subscribeEvents` in `device-store.ts`, `notifications.ts` and `api/types.ts`. 08 adds `saveFailed` to `notifications.ts`. Rebase the key additions and keep the two catalogs in the same order.

## Acceptance criteria

- [x] The commit message names the option chosen in 16's ADR. The code has the "Every option" part and only that option's section.
- [x] The transport tests listed for the chosen option fail before the change and pass after. Together they show:
  - protect runs only after `close` resolved (a, b) or after the anchor click (c);
  - protect never runs after a failed, cancelled or never-started write.
- [x] (a) The picker is called synchronously from `command("backup")`, before `captureBackup`. A cancelled picker never calls `captureBackup`. A Cancel during the capture creates no writable. A Cancel during the write calls `abort` and not `close`.
- [x] (a) A capture failure ends in `failed` with the capture's message and no `exportFailed` toast, with and without the picker. The step 7 cases in `download.test.ts` pass, and 08's existing cases there pass unchanged.
- [ ] (b) `save_backup` calls the picker synchronously. A cancelled or failed save keeps the capture for a retry.
- [x] A protect failure after a good write ends in `unverified` and the `backupUnverified` toast, not `failed`.
- [x] The new `device-store.test.ts` test passes, and the existing backup test there passes unchanged.
- [x] `backupUnverified`, plus `backupNotSaved` (a) or `backupCaptured` and `device.saveBackup` (b), exist in both locales. The i18n parity test passes.
- [x] `git diff HEAD~1 --stat` shows no change to `apps/studio/src/api/http-transport.ts`.
- [x] One commit touching only `apps/studio`. `git show HEAD | grep -i tauri` prints nothing. `pnpm test:studio`, `pnpm lint:studio` and `pnpm --filter @ep133/studio typecheck` pass.

## Open questions

- **Cancel does not stop the device read.** Today and after this ticket, Cancel only drops the result: the Worker capture runs to the end and holds the device, so a new backup waits behind it. 03's HC-27 passes either way: it requires only that nothing is marked saved, and records whether a `capture-backup done` line follows the Cancel.
  - Default: accept that.
  - Alternative: a follow-up ticket for a per-job abort message to the Worker (`PageMessage` in `messages.ts`, the `onmessage` handler in `worker.ts`, `BrowserTransport`). The Worker already passes an `AbortSignal` through the capture, so this is protocol work rather than capture work.
- **Two toasts for a failed write (a).** By default the helper toasts `saveFailed` with the reason, and the store adds `backupNotSaved`.
  - Alternative: no store toast for `not-saved`, and the panel's progress line shows a localized "Backup not saved". That needs a `device.backupNotSaved` message in place of the notification key.
- **Timestamp mismatch (a).** The picker's suggested name uses the click time. The folder inside the zip and the manifest's `created` use the capture's start, seconds or minutes later.
  - Default: accept the mismatch.
  - Alternative: add `created` to the `capture-backup` job (`Job` in `messages.ts`, `worker.ts`, the `captureBackup` signatures in `capture-backup.ts`, `browser-transport.ts` and `HardwareDeviceTransport`) so all three names match.

## Comments

Implemented as option (a), "picker first", from `docs/adr/0001-backup-save-flow.md`: `feat(studio): save backups through the picker before the capture (option a)`, plus a separate bookkeeping commit for this file.

### Choices

- Every option: a failed protect emits `unverified` with the file's `downloaded`/`copied` counts; a failed picker, write or close emits `not-saved`. Both stages stop `backupBusy`, turn the panel red, and have `backupUnverified`/`backupNotSaved` in both catalogs.
- Where the ADR and the ticket differ, the ADR won. The picker path of `saveAsset` already checked `signal?.aborted` after `produce` settles, so only the no-picker fallback needed that check, not "both paths" as the ticket words it. The picker path is unchanged.
- `cancel_backup` now aborts one `AbortController` per backup and the `backupCancelled` flag is gone. A Cancel during protect still suppresses the final event, as the flag did.
- `api/http-transport.ts` and the Worker jobs are unchanged.
- `startBackup` in the device store changed, overriding the ticket's "no change to `startBackup`" (review finding). That rule kept the click-to-picker path free of `await`, and the change keeps it free. The store used to set `backupBusy` and the `starting` stage only after `await command("backup")`. The picker now runs inside that call, so when `showSaveFilePicker` returns an already-rejected promise (`SecurityError`/`NotAllowedError` with no user activation, a cross-origin iframe or a picker already open; also an immediate `AbortError`), the final `cancelled`/`not-saved` event reached the store first and the late `set` overwrote it. The button stayed on "Backing up…" until a reload, and Cancel answered "no backup running". Now `startBackup` sets `backupBusy: true` and the `starting` stage synchronously before calling the command, and the `catch` restores the previous `backupBusy`/`backup` when the command throws (no hardware). When the store is already busy it leaves state alone, so a "backup already running" answer can't overwrite the running backup's progress. After the command it adds the answer's `message` only while the stage is still `starting`.
- New tests: a store-level test in `browser-studio-transport.test.ts` wires the real browser transport to the real store (`setStudioTransport`, events bridged through `realtimeBus.emitServerEvent`) with a picker that rejects at once with `AbortError` and with `SecurityError`; it asserts `backupBusy` ends false and the stage is the final event's (`cancelled`/`not-saved`). It failed before the fix with `backupBusy` still true. Two tests in `device-store.test.ts` cover a rejected command clearing the busy state and an "already running" answer leaving the running backup's state untouched. The rejected-command test fails when the `catch` restore is removed, and the already-running test fails when the already-busy guard is removed (both mutations restored).

### Open questions

- Cancel does not stop the device read: accepted (Default).
- Two toasts for a failed write: accepted (Default). The helper toasts `saveFailed` with the reason and the store adds `backupNotSaved`.
- Timestamp mismatch: accepted (Default). The picker's suggestion is the click time; the zip's root and manifest `created` are the capture's start.

### Mutation results

Every new test was run before the change and failed for the expected reason: the missing `backup-filename` module, `failed`/`saved` instead of `cancelled`, `backupBusy` still true, the picker never called, `done` instead of `not-saved`/`unverified`. Four new tests already passed on the old code because they pin existing behaviour: the fallback anchor-before-protect order, the fallback capture failure, the fallback Cancel during capture, and the picker capture failure. They were mutated to prove they can fail: skipping the fallback download fails the order test; removing the fallback signal check fails the Cancel test and the step 7 resolve case; removing the picker signal check fails the capture-failure test. All mutations were restored before the final run.

### Reasoned but not tested

- Cancel during the picker: `cancel_backup` aborts and emits `cancelled`; if the picker still resolves, the capture runs, then the helper sees the signal and writes nothing. The end of the device read is already accepted.
- A second `backup` while one runs: `backupStatus.running` returns "backup already running" before any picker call.
- Session ending during capture: `clearDeviceCaches` drops the status; the capture rejects, the transport aborts and emits `failed`.
- Session ending during write: the write can still finish, then protect's `enqueueHardware` throws "Disconnected from the EP-133." and the event is `unverified`.
- Cancel during protect: protect finishes, the signal check suppresses `done`, and only `cancel_backup`'s `cancelled` remains, as before.
- A write rejection racing a Cancel: the helper returns `failed` and the transport emits `not-saved` after `cancelled`; not pinned.
