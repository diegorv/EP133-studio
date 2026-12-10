# 16: Decide R10: picker-first or save-after-capture for backups (ADR)

**Status:** ready-for-human

**Kind:** spike · **Size:** XS · **Wave:** 2 · **Plan refs:** D6, R10, Phase 5

**What to build:**

The author decides; an agent may draft. Per the WICG spec, Chrome creates or empties the chosen file at pick time. So picker-first plus a minutes-long capture leaves a 0-byte file when the capture fails or is cancelled. If the user chose to overwrite an older backup, that backup is already gone. Options:
- (a) picker-first, as D6 says;
- (b) capture, then a fresh "Save backup…" click (a new user activation), then write, then protect;
- (c) R10's anchor-download fallback, which brings back the false "backup complete" in Chrome.
Record the choice as an ADR in the repo's ADR folder, and update D6 and R10 in the plan.

**Blocked by:**

- [04: Correct PLAN.md with the deep-dive findings](04-plan-corrections.md)

**Unblocks:** 29

**Parallel notes:** Edits PLAN.md after 04, which is why it is blocked on 04. 20 also edits the plan. 29 implements the decision.

## Acceptance criteria

- [ ] The ADR records the options, the 0-byte and overwrite risk, and the chosen option
- [ ] D6 and R10 in the plan reflect the decision

## Open questions

- R10 backup flow (16): (a) picker-first as D6 says, (b) capture, then a 'Save backup…' click, then write and protect, or (c) the anchor-download fallback?
