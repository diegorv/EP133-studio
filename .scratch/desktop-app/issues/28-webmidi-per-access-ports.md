# 28: Per-access ports, honouring sysex:false, and a Studio contract test

**Status:** ready-for-agent

**Kind:** task · **Size:** M · **Wave:** 3 · **Plan refs:** Phase 2, D4, R6

**What to build:**

Phase 2 polyfill and D4, test-first in the factory.
- Per-access port objects over one reference-counted native connection per port id: one open and one close invoke per id, with input fanned out to every access.
- Honour sysex:false: SysEx sent through an access that did not ask for it throws NotAllowedError. Per-access ports are required for this. The Studio first makes a sysex:false access and then a sysex:true one on the same ports, so shared ports would break connect.
- A Studio contract test (R6) pins the Web MIDI calls the Studio makes:
  - the requestMIDIAccess option sequence;
  - matching ports by name;
  - open and close;
  - midimessage listeners added with addEventListener;
  - clear().
  A rebase that changes them then fails a test.

**Blocked by:**

- [15: Desktop TS/Vitest scaffold and the createWebMidi factory with POC parity](15-webmidi-factory-scaffold.md)

**Unblocks:** 35

**Parallel notes:** Same factory modules as 15, 35, 47, 49 and 50; serialize them.

## Acceptance criteria

- [ ] A vitest regression for the Studio sequence: a sysex:false access, then a sysex:true access, then a SysEx send succeeds
- [ ] Vitest: two accesses open and close the native connection once, and a sysex:false access throws NotAllowedError on SysEx
- [ ] The Studio contract test exists, and all earlier factory tests still pass
