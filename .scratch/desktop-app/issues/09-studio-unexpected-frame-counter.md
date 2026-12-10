# 09: 5d: count unexpected frames in the Worker and report them to the transport

**Status:** ready-for-agent

**Kind:** task · **Size:** M · **Wave:** 1 · **Plan refs:** Phase 5, D5, D1, R9

**What to build:**

The first 5d slice: counting and plumbing, with no UI yet. Generic Studio change, test-first (D1, D5, R9).
- A pure windowed counter module:
  - N frames within T ms, with placeholder values until H2;
  - a grace window after a timeout, abort or cancel, so the Studio's own late replies do not count;
  - a reset for each session.
- "Unexpected" means a frame with no receiver, outside the grace window. Frames that the WASM receive path drops during an open exchange are out of scope; see 30.
- Wire the counter into the Worker's frame handler whether or not debug logging is on. Keep the existing trace.
- When debug logging is on, add a trace line with the counter state (for example "unexpected frames: N in T ms"). H2 can then record the exact quantity that the threshold applies to.
- Add a Worker-to-page message variant. The browser transport handles it before its early return for "no pending job" and passes it out through a new transport option.
- The toast or connect-screen note is ticket 30.

**Blocked by:** None (can start immediately)

**Unblocks:** 19, 30

**Parallel notes:** 17 also rewrites the Worker's message dispatch (scope.onmessage), the finish/trace paths and the message types module, so expect real overlap rather than separate hunks. Land the smaller 17 first if both are in flight. The browser transport is also edited by 05.

## Acceptance criteria

- [ ] Counter unit tests cover the threshold, the window, the grace window and the reset
- [ ] A transport test with the fake Worker shows the warning reaching the new option even when no job is pending
- [ ] Counting works with the debug log off, and the counter-state trace line appears when it is on
- [ ] One commit touching only the Studio, with no Tauri reference; the Studio suite passes

## Open questions

- 5d definition (09/30): is 'no receiver and outside a grace window' the right meaning of 'unexpected'? The warning will also show in Chrome when the official Sample Tool or another tab talks to the device; is that acceptable? If H2 shows interference during open exchanges, do you want the WASM receive path changed (koii-wasm rebuild) to count dropped frames?
