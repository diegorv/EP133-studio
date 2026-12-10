# 62: Gated: match a returning port by name when its id changes across a replug

**Status:** ready-for-agent

**Kind:** task · **Size:** S · **Wave:** 6 · **Plan refs:** Phase 2, R4, H1

**What to build:**

Phase 2 says "Reopen a port that comes back, matched the way phase 1's port-id evidence says", and R4 says that if the EP-133's CoreMIDI id changes across a replug, "reconnect logic has to match ports by name". 49 reopens a returning port matched by id only. This ticket adds the name fallback for a port that comes back under a new id. It is gated on the hardware evidence.

Gate. Read the Runs section of `apps/desktop/HARDWARE_CHECKLIST.md` (03):
- 41's entry (HC-19): its Measurements block gives the EP-133 input and output ids before and after each of three replugs, and whether they changed. 41's `## Comments` line repeats the ids result.
- 40's entry (HC-15, one idle replug), if it recorded the ids.
- 57's entry (HC-16 and HC-17 replugs, the third into a different USB port), if 57 has run. Its Measurements block gives the ids before and after each replug and the USB port used. 57 also adds a `## Comments` line to this ticket when the ids changed, and sets it back to `ready-for-agent` if it was closed at the gate.
- If every recorded replug kept the same ids for both the EP-133 input and output, set `**Status:** wontfix` and add a `## Comments` line: "Closed at gate: ids unchanged across replugs — evidence: HARDWARE_CHECKLIST.md Runs entries <date> 41 <sha> (and <date> 40 <sha>, <date> 57 <sha>)". Any recorded id change, in any of these entries, means build it.
- If 41 has no entry yet, do not start.

Who needs it. The EP-133 file session (`BrowserTransport.connect()` in `apps/studio/src/api/browser-transport.ts`) picks its ports by testing `port.name` against `EP133` on every connect, from a new `requestMIDIAccess({ sysex: true })`, so a new id does not affect it. The plain MIDI path (`connectMidi` in `apps/studio/src/api/browser-studio-transport.ts`) keeps `midiOutput` and `midiInput` through an unplug. Without a rebind, those objects stay `"disconnected"` and `"pending"` after a replug that changes the id, and the device shows up as a second, separate port.

Build, test-first, in `apps/desktop/src/webmidi/` (`ports.ts` and `send-queue.ts`, after 49; built by 15, made per-access by 28, given the pending state by 35):

- Page id and native id. Each port keeps its page-facing `id` for life. The native-connection record per type and id that 28 keeps (and 49 reopens through) also stores the port's current native id. Every `midi_open_input`, `midi_open_output`, `midi_close_input`, `midi_close_output` and `midi_send` invoke uses the native id, including `clear()`'s `{ id, clear: true }` and the input channel that 49's reopen creates. The send queue maps page id to native id when a batch goes out. Until a rebind, the two are equal, so 15's contract tests see no change.
- Aliases. Every native id a port has had stays an alias for that port. `applyPortList` looks listed ids up by alias. A listed alias of a known port is that port (15's return by id), and it becomes the port's native id again.
- Rebind rule, per type, in `applyPortList`. A listed id is *unseen* when it is no port's alias. For each unseen id, take the known ports of the same type whose `state` was already `"disconnected"` before this list, that are not in this list, and whose `name` equals the listed name (exact string). Take the unseen ids in this list of the same type with that name. If both sets have exactly one entry, the listed id is a new alias of that port, and it becomes the port's native id. Otherwise the listed id is a new port (15), and the old one stays `"disconnected"`.
- A rebound port then goes through 49's return and reopen path unchanged: `state` becomes `"connected"`, closed objects get their `statechange` in that pass, and pending objects are reopened once per type and native id, with their events held until the open settles. The same per-access objects come back, with the same page `id`, on every live access.
- Log one line per rebind through `log`, in place of 15's `appeared` line for that port: `port output rebound id=<page id> native=<new id> name="<name>"` (or `input`). 49's `reopened` and `reopen failed` lines keep using the page id.

Out of scope:
- A replug faster than one listing, where the old id goes missing and the new id is listed in the same list. The old port goes `"disconnected"` in that pass and the new id becomes a new port (as 49 leaves same-id fast replugs to 39 and 57).
- Matching by anything but the exact name: a rename together with an id change is a new port.
- Renames on an unchanged id (15), the reopen itself (49), send-failure reporting (50).
- Closing the old native id in Rust. 39 closes connections for ids missing from a listing, so the old entry is gone once the port vanishes. Nothing is closed for it here.
- Any change under `apps/desktop/src-tauri/` or `apps/studio/`.

**Blocked by:**

- [41: R3 run: do CoreMIDI notifications arrive next to midir?](41-r3-hardware-run.md)
- [49: Reopen a port that comes back after a replug](49-reopen-returning-port.md)

**Unblocks:** nothing

**Parallel notes:** 47, 49 and 50 edit the same `src/webmidi/` modules; serialize them. If 49 closes as `wontfix` (its open question answered "drop"), this ticket still applies, but the rebound port follows 35's return-to-closed step instead of the reopen: rewrite the reopen test below to expect `"closed"` and a later `send()` opening the new native id. If 50 has landed, its per-port failure records name native ids; map them back to the port through the aliases. 57's third replug moves the EP-133 to a different USB port; 57 adds its id-change `## Comments` line here and reopens this ticket if it was closed at the gate (see the open questions). The poll (15) and the push (47) both go through `applyPortList`, so the rule needs no source-specific code.

## Acceptance criteria

- [ ] Gate: the `## Comments` section cites the 41 Runs entry (and 40's and 57's, if they recorded ids), and either the Status is `wontfix` with the "Closed at gate" line, or the work below is done.
- [ ] Tests are written first and seen failing, in `apps/desktop/src/webmidi/__tests__/` with 15's shared fakes. Each item below is at least one named vitest test. The first one written is the output rebind.
- [ ] Output rebind: open an output `a` named `"EP-133"`, apply a list without it, then a list with `b` named `"EP-133"`. The access's `outputs` map holds the same object under key `a`, its `id` is `"a"`, and `b` is not a key. `midi_open_output` is invoked once with `{ id: "b" }`. After it resolves, `statechange` fires on the port and then the access, showing `"connected"` and `"open"`. A later `send()` reaches `midi_send` with `id: "b"`, and `clear()` sends `{ id: "b", clear: true }`. The log has `port output rebound id=a native=b name="EP-133"` and no `port output appeared id=b` line.
- [ ] Input rebind: the same for an input. The reopen invokes `midi_open_input` with `{ id: "b", onMessage }` on a new channel, and a payload on it reaches the listener set before the unplug. Closing the input later invokes `midi_close_input` with `{ id: "b" }`.
- [ ] Second access: an access created after the rebind lists the port under `a`, and opening its object while the first access holds it open invokes nothing (28's count is per native connection).
- [ ] Ambiguous: two disconnected known outputs named `"EP-133"` with one unseen `"EP-133"` id, and one disconnected known output with two unseen `"EP-133"` ids, each create new ports. The old ports stay `"disconnected"` and no open is invoked.
- [ ] Rename plus id change: a disconnected `a` named `"EP-133"` and an unseen `b` named `"EP-133 MIDI"` give a new port `b`, and `a` stays `"disconnected"`.
- [ ] Old id returns: after a rebind of `a` to `b`, a list without `b`, then a list with `a`, brings the same object back and the next open invokes `midi_open_output` with `{ id: "a" }`. No second port is created for `a`.
- [ ] 15's, 28's, 35's and 49's tests pass unchanged. No assertion is dropped or loosened.
- [ ] From the repo root, `pnpm test:desktop` and `pnpm --filter @ep133/desktop typecheck` pass, and 15's side-effect `grep` still prints nothing.
- [ ] `git diff --stat main` shows no change under `apps/desktop/src-tauri/` or `apps/studio/`.

## Open questions

- Which id does the page see after a rebind? Default: the old page id stays, and only the native id changes. The Web MIDI spec (https://webaudio.github.io/web-midi-api/, `MIDIPort.id`) says the UA SHOULD keep a port's id when its device is removed and comes back, and code keyed on `id` keeps working. The alternative exposes the new id and moves the objects to it: a simpler factory (no page-to-native mapping), but it breaks that SHOULD and any page code keyed on the old id. Default until answered: keep the page id.
- Should the gate wait for 57? 40 and 41 replug into the same USB port. 57's third replug uses a different port or a hub, which is the case most likely to change ids, and 57 runs in a later wave. Closing at 41's gate is cheaper but may need a reopen (back to `ready-for-agent`) if 57 records a change. Waiting adds 57 as a blocker and delays this ticket. Default until answered: gate on 41 and 40 (and 57 if it has run), and reopen if 57 records an id change. 57 sends its id comment to 49, so a reopen depends on someone reading 49's comments; pointing 57 at this ticket would remove that step.
