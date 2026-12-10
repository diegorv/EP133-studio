# 19: Spike H2: the desktop app and Chrome on one EP-133

**Status:** ready-for-human

**Kind:** spike · **Size:** S · **Wave:** 2 · **Plan refs:** H2, Phase 5, R5, D5

**What to build:**

Human with the EP-133. This retires R5 before the threshold is fixed.
1. Run the desktop app under tauri dev. The Studio debug log is on there, so the Worker's ignored-frame trace and 09's counter lines reach the log without the 5b sink. Use the POC's two-terminal flow, or `pnpm tauri dev` if 11 has landed.
2. Connect it, then open the Studio in Chrome and run a sample-library refresh there.
3. Repeat while the desktop app is mid-transfer.
4. Record:
   - the counter values in counter units, and the raw trace;
   - whether frames arrive while the desktop app is idle or during its own exchanges;
   - whether the desktop job fails with a protocol error;
   - whether the EP-133 wedges, and how to recover (reconnect or power cycle).
5. Write a short spike note next to the plan. It proposes a threshold and window in the counter's units and gives the R5 verdict: keep the warning, or shrink 5d to a connect-screen note.

**Blocked by:**

- [09: 5d: count unexpected frames in the Worker and report them to the transport](09-studio-unexpected-frame-counter.md)

**Unblocks:** 30

**Parallel notes:** Only one Chrome tab. Never run it in the same session as a timing run (20, 37, 52, 54), because a second client corrupts those measurements.

## Acceptance criteria

- [ ] The idle and mid-transfer runs are both recorded, with counter values, timing and wedge/recovery behaviour
- [ ] A threshold and window are proposed in the counter's units
- [ ] The R5 keep-or-shrink verdict is recorded
