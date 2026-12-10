# 49: Reopen a port that comes back after a replug

**Status:** ready-for-agent

**Kind:** task · **Size:** S · **Wave:** 6 · **Plan refs:** Phase 2, R4, H1

**What to build:**

A Phase 2 spec-conformance item, built on the shared apply-port-list entry point so the poll and the push behave the same.
- An open port that disconnects goes to pending. When the port list shows it again, it reopens and fires statechange.
- Match by id. Add a name fallback only if 41 (or 40) recorded that ids change across a replug.
- Update the name of an existing id when it changes.
- The Studio itself closes ports on a disconnect and reconnects through a new requestMIDIAccess. That must keep working when the id changes.

**Blocked by:**

- [35: Web MIDI conformance: DOMExceptions, implicit open on send, pending state](35-webmidi-errors-implicit-open-pending.md)
- [41: R3 run: do CoreMIDI notifications arrive next to midir?](41-r3-hardware-run.md)

**Unblocks:** nothing

**Parallel notes:** Same port module as 28, 35, 47 and 50; serialize them.

## Acceptance criteria

- [ ] Vitest: open, disconnect, pending, return, reopened, with statechange at each step
- [ ] Vitest for the id-change case, following 41's recorded evidence, which a comment cites
- [ ] A fresh requestMIDIAccess after a replug sees the returning port as connected

## Open questions

- Auto-reopen (49) is spec conformance only; the Studio reconnects through a new requestMIDIAccess. Keep it, as the plan says, or drop it as YAGNI?
