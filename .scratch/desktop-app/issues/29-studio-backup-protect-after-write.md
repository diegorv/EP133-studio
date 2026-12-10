# 29: 5c: protect a backup only after its file is written

**Status:** ready-for-agent

**Kind:** task · **Size:** M · **Wave:** 3 · **Plan refs:** Phase 5, D6, R10, R9

**What to build:**

Generic Studio change, test-first (D1, D6, R9), following the R10 decision in 16.
- The backup command carries only JSON. Give the browser transport's backup a page-side save path, through a transport method or a sink, and keep the http transport working for the device-store tests.
- Order: capture, then write (awaiting close), then protectSavedBackup.
- If the write fails or is cancelled, skip protect, set a not-saved stage, and show a message with a new i18n key.
- If protect fails after a good write, say "saved but unverified".
- A cancel mid-backup aborts the writable.
- Make the backup filename in the page, not in the Worker, where the picker needs it in advance.
- Rewrite the transport test that stubs out document, so it checks write-before-protect and no protect after a failed write.

**Blocked by:**

- [08: 5c: save helper that can use the picker, wired into pattern and song exports](08-studio-save-as-exports.md)
- [16: Decide R10: picker-first or save-after-capture for backups (ADR)](16-backup-save-flow-decision.md)

**Unblocks:** 51

**Parallel notes:** Same browser studio transport file as 18 (land 18 first if both are in flight). Also touches the device store, the transport types and i18n.

## Acceptance criteria

- [ ] Tests: protect runs only after a successful close and never after a failed or cancelled write, and "not saved" exists in every locale
- [ ] The behaviour matches the 16 ADR
- [ ] One commit touching only the Studio; the device-store tests and the Studio suite pass
