# 18: 5c: Save as for one sample WAV and the multi-sample zip

**Status:** ready-for-agent

**Kind:** task · **Size:** S · **Wave:** 2 · **Plan refs:** Phase 5, D6, R9

**What to build:**

Generic Studio change, test-first (D1, R9).
- Extract the slot/name filename sanitiser from the browser studio transport into a shared helper, so a name can be suggested before the device read.
- Use it in the sample inspector's WAV button and in the sample library's download. More than one selected sample gives the EP-133 Samples zip.
- A cancelled picker starts no sample fetch. The library treats a cancel as silent, not as a failure.
- The suggested name changes from the name the device returns to the listing name. Update that test deliberately, and get the author's OK.

**Blocked by:**

- [08: 5c: save helper that can use the picker, wired into pattern and song exports](08-studio-save-as-exports.md)

**Unblocks:** 51

**Parallel notes:** Edits the browser studio transport's sample-fetch region and its tests, which 29 (backup region), 07 and 05 also edit. Prefer landing it before 29.

## Acceptance criteria

- [ ] Tests: a cancel starts no device read, and the suggested names for one sample and for the zip are correct
- [ ] The author has approved the naming change
- [ ] One commit touching only the Studio; the Studio suite passes

## Open questions

- Sample filenames (18): may the suggested WAV name change from the name the device returns to the listing name, given the picker has to suggest it before the read?
