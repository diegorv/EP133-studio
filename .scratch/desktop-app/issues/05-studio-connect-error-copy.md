# 05: 5a: show the permission message only for NotAllowedError, and the real error otherwise

**Status:** ready-for-agent

**Kind:** task · **Size:** S · **Wave:** 1 · **Plan refs:** Phase 5, D1, D4, R6, R9

**What to build:**

A generic Studio change, test-first (D1, D4, R9).
- In the browser transport's connect(), keep the SysEx-permission message only when requestMIDIAccess rejects with a NotAllowedError. For any other rejection, throw a CommandError that carries the original name and message, so the toast shows them under Details.
- Apply the same rule to the second blanket permission message, in the browser studio transport's MIDI access path.
- Keep the exact permission wording, so the toast's substring mapping still matches (R6).
- Check the NotAllowedError name against the Web MIDI spec.

**Blocked by:** None (can start immediately)

**Unblocks:** nothing

**Parallel notes:** The browser transport and its tests are also edited by 09, 17 and 27 (polyfill option). The browser studio transport is also edited by 07, 18 and 29. These are separate hunks; rebase. The pinned strings must agree with 06.

## Acceptance criteria

- [ ] New tests: a NotAllowedError rejection gives the permission message, and any other rejection keeps its name and text
- [ ] Both permission sites follow the rule
- [ ] One commit touching only the Studio, with no Tauri reference (grep), and correct in Chrome alone; the Studio suite passes
