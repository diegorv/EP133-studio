# 06: 5a: tests for the toast substring mapping

**Status:** ready-for-agent

**Kind:** task · **Size:** S · **Wave:** 1 · **Plan refs:** Phase 5, D4, R6, R9

**What to build:**

Generic Studio tests (D1, R6, R9).
- Cover every branch of the toast module's mapping from error text to key: disconnected, playback disconnected, port missing, port lost, locked, permission, browser, multiple, busy and network unavailable.
- Cover the fall-through to the Details block.
- Pin the exact connect() messages, so an upstream rebase that rewords them fails a test.
- Change no code unless a branch turns out to be broken.

**Blocked by:** None (can start immediately)

**Unblocks:** nothing

**Parallel notes:** New test file; it can run beside 05. If both touch the same strings, whichever lands second reconciles them.

## Acceptance criteria

- [ ] Each mapping branch and the fall-through have a test, in each locale where the copy differs
- [ ] Rewording the connect() permission message fails a test (check with a temporary local edit)
- [ ] One commit touching only the Studio; the Studio suite passes
