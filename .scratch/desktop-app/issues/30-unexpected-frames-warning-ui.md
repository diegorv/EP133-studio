# 30: Gated: the 5d warning with H2's threshold, or a connect-screen note

**Status:** ready-for-agent

**Kind:** task · **Size:** S · **Wave:** 3 · **Plan refs:** Phase 5, H2, R5, D5, R9

**What to build:**

The user-facing 5d slice, built once from the H2 data. Generic Studio change, test-first (D1, D5, R9). Gate: read 19's spike note.
- If H2 showed the device can wedge with no visible frames (R5 "shrink"), add a connect-screen note instead of the toast.
- Otherwise:
  - set the counter's window and threshold constants from H2's numbers;
  - the device store shows the warning from 09's transport option through the info toaster, with a typed i18n key in every locale;
  - the wording must not claim certainty ("another program may be using the EP-133");
  - show it once per session or with a cooldown;
  - do not route it through the error-text mapping.
- If H2 showed the other client's replies landing during open exchanges, write a follow-up proposal for counting the frames the WASM receive path drops. Do not change the WASM crate here.

**Blocked by:**

- [09: 5d: count unexpected frames in the Worker and report them to the transport](09-studio-unexpected-frame-counter.md)
- [19: Spike H2: the desktop app and Chrome on one EP-133](19-h2-two-clients-spike.md)

**Unblocks:** 38

**Parallel notes:** Touches the counter module, the device store and i18n.

## Acceptance criteria

- [ ] The constants cite the H2 numbers in a comment, or the connect-screen note exists with the H2 reason
- [ ] Store and i18n tests: the toast shows once per cooldown and every locale has the key (or the note has a test)
- [ ] One commit touching only the Studio; the Studio suite passes

## Open questions

- 5d definition (09/30): is 'no receiver and outside a grace window' the right meaning of 'unexpected'? The warning will also show in Chrome when the official Sample Tool or another tab talks to the device; is that acceptable? If H2 shows interference during open exchanges, do you want the WASM receive path changed (koii-wasm rebuild) to count dropped frames?
