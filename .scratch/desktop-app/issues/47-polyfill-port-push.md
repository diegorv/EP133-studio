# 47: Gated: the factory consumes pushed port lists (the Phase 4 port-diff test)

**Status:** ready-for-agent

**Kind:** task · **Size:** S · **Wave:** 6 · **Plan refs:** Phase 4, D6, D8

**What to build:**

The Phase 4 polyfill side. Gate: 41 recorded R3 go; otherwise close this ticket as not needed. It is built against the contract written here and in 48: a watch-ports command takes a channel, returns a snapshot of the full input and output lists (id, name), and then pushes full lists.
- The first requestMIDIAccess subscribes once, with the injected createChannel, and awaits the snapshot. Later calls reuse the cached list.
- Every push goes through the shared apply-port-list entry point.
- The diff also updates a port's name when its id is unchanged.
- The port source stays injected, so the poll can still be selected until 53.

**Blocked by:**

- [15: Desktop TS/Vitest scaffold and the createWebMidi factory with POC parity](15-webmidi-factory-scaffold.md)
- [41: R3 run: do CoreMIDI notifications arrive next to midir?](41-r3-hardware-run.md)

**Unblocks:** 53

**Parallel notes:** The factory's port module is shared with 28, 35, 49 and 50; serialize them. If 48 changes the contract, update both.

## Acceptance criteria

- [ ] Vitest with a fake channel and fake invoke covers unplug/replug diffs, a name update on an existing id, and a single subscription across repeated requestMIDIAccess calls
- [ ] send() to an unplugged port throws in tests
