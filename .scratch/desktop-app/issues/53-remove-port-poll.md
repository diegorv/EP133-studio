# 53: Gated: switch to the pushed port source and remove the one-second poll

**Status:** ready-for-agent

**Kind:** task · **Size:** XS · **Wave:** 7 · **Plan refs:** Phase 4, D6

**What to build:**

Phase 4. Gate: 41 recorded R3 go, so 47 and 48 were built; otherwise close this ticket.
- Wire the bootstrap to the push port source.
- Delete the poll timer and any remaining periodic port-list path, in the polyfill and in Rust.
- Keep a one-shot listing only if the snapshot needs it.

**Blocked by:**

- [36: Build the TS polyfill into an embedded IIFE, retire the POC polyfill, keep CI green](36-polyfill-build-pipeline.md)
- [47: Gated: the factory consumes pushed port lists (the Phase 4 port-diff test)](47-polyfill-port-push.md)
- [48: Gated: a Rust port watcher that debounces notifications and pushes the port list](48-rust-port-watcher.md)

**Unblocks:** 57

**Parallel notes:** The bootstrap and the Rust command list are shared with 44, 45 and 48.

## Acceptance criteria

- [ ] No periodic port-list invoke remains (grep)
- [ ] Agent check: the app lists ports, and the client-creation counter stays flat while idle
