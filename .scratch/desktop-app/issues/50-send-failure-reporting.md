# 50: Report Rust send failures per port and mark the port disconnected

**Status:** ready-for-agent

**Kind:** task · **Size:** M · **Wave:** 6 · **Plan refs:** Phase 2, D4

**What to build:**

Phase 2, built after 46 so it extends the monotonic wire contract and does not race it.
- midi_send returns failures per port id, not just the first error string of a batch.
- Failures on the scheduler thread, which are dropped today, reach the page through a channel or event that carries the port id. bridge-core collects them through the sink's error path.
- In the factory, a failure marks that port disconnected, fires statechange, and makes the next send() throw InvalidStateError synchronously.
- Define when a later port list may flip the port back to connected, so the poll or the push does not undo it at once.

**Blocked by:**

- [35: Web MIDI conformance: DOMExceptions, implicit open on send, pending state](35-webmidi-errors-implicit-open-pending.md)
- [46: Replace epoch timestamps with a monotonic clock offset (bridge and polyfill)](46-monotonic-clock-offset.md)

**Unblocks:** 54

**Parallel notes:** The midi_send contract and the factory queue are shared with 46 (already landed), 31 and the port module tickets 47 and 49.

## Acceptance criteria

- [ ] cargo test: bridge-core collects failures per id
- [ ] Vitest: a failure marks only that port disconnected, statechange fires, the next send() throws synchronously, and the return-to-connected rule holds
- [ ] No send failure is only console.error'd any more
