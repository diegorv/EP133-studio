# 48: Gated: a Rust port watcher that debounces notifications and pushes the port list

**Status:** ready-for-agent

**Kind:** task · **Size:** M · **Wave:** 6 · **Plan refs:** Phase 4, D6, R3

**What to build:**

Phase 4. Gate: 41 recorded R3 go; otherwise close this ticket and keep 22's poll.
- A new module with a one-line hook in setup. It builds on 34's notification client, which is kept in managed state.
- The callback only signals. A worker drains signals until about 100 ms of quiet, then refreshes through 22's enumerator path, so ids and names stay identical to midir's and 39's cleanup applies.
- It triggers on setup changed, object added or removed, and property changed. It logs IO errors.
- The command contract is shared with 47: a watch-ports command takes a channel and returns a snapshot of the full input and output lists (id, name). It then pushes full lists, and replaces any previously stored channel, which keeps a page reload safe.

**Blocked by:**

- [22: Stop leaking CoreMIDI clients when listing ports; count client creations](22-coremidi-enumerator-leak.md)
- [41: R3 run: do CoreMIDI notifications arrive next to midir?](41-r3-hardware-run.md)

**Unblocks:** 53

**Parallel notes:** The setup block and bridge state are shared with 21, 34 and 39. It can be developed beside 47 against the shared contract.

## Acceptance criteria

- [ ] A cargo test of the coalescing loop with a real mpsc and short timeouts, with no CoreMIDI in tests
- [ ] The contract is documented in the module
- [ ] 22's counter shows no new client from the watcher path
