# 35: Web MIDI conformance: DOMExceptions, implicit open on send, pending state

**Status:** ready-for-agent

**Kind:** task · **Size:** M · **Wave:** 4 · **Plan refs:** Phase 2, D4

**What to build:**

Phase 2 polyfill and D4, test-first in the factory, building on 28's per-access ports.
- send() on a disconnected port throws InvalidStateError.
- send() on a connected but closed port opens it implicitly. Its messages wait for the open, so their order is kept.
- A pending connection state.
- A bridge failure in requestMIDIAccess rejects with InvalidStateError, never NotAllowedError, so 5a does not show the permission copy.
- An open() failure rejects with NotAllowedError.

**Blocked by:**

- [28: Per-access ports, honouring sysex:false, and a Studio contract test](28-webmidi-per-access-ports.md)

**Unblocks:** 49, 50

**Parallel notes:** Same factory modules as 28, 47, 49 and 50; serialize them.

## Acceptance criteria

- [ ] Vitest covers the error mapping, implicit open keeping order, and the pending state
- [ ] A requestMIDIAccess bridge failure is never a NotAllowedError
- [ ] All earlier factory tests still pass
