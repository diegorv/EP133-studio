# 08: 5c: save helper that can use the picker, wired into pattern and song exports

**Status:** ready-for-agent

**Kind:** task · **Size:** M · **Wave:** 1 · **Plan refs:** Phase 5, D1, D6, R9

**What to build:**

The first vertical "Save as" slice. Generic Studio change, test-first (D1, D6, R9).
- Add a generic save function to the download module. It takes a suggested name, the file types and a thunk that produces the bytes, and returns saved, cancelled or failed.
- When showSaveFilePicker exists:
  1. open the picker synchronously at the click;
  2. then run the thunk;
  3. then createWritable, write and close, awaiting close.
- A picker AbortError returns cancelled, shows no toast and never runs the thunk.
- Without the picker, run the thunk and fall back to the existing blob anchor download.
- Support aborting the writable, so a cancel mid-job can use it.
- Add global TypeScript declarations for the picker, which the TS lib lacks, and a save-failed i18n key in every locale.
- Switch the pattern editor's and the song export panel's MIDI and MusicXML exports to the helper. Each call site decides the suggested name and MIME type. These jobs run in WASM only, with no device read. Menu items must open the picker synchronously inside the user gesture.
- The helper is generic. How backups use it is decided in 16 and built in 29.

**Blocked by:** None (can start immediately)

**Unblocks:** 18, 29, 45

**Parallel notes:** 18 and 29 switch the remaining call sites after this. 45 implements the same API subset on the desktop side.

## Acceptance criteria

- [ ] New download tests with a fake picker and writable: the picker path writes after the thunk; cancel never runs the thunk and shows no toast; a write failure returns failed; without a picker it falls back to the anchor download
- [ ] A test shows that a cancelled picker never starts a pattern export, and the existing song export filename tests still pass through the fallback
- [ ] The API subset is exactly createWritable, write, close and abort; the i18n completeness test passes
- [ ] One commit touching only the Studio, with no Tauri reference; the Studio suite passes
