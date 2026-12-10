# EP-133 firmware 2.6.1 — pad / MIDI mapping verification

Status: **static and read-only checks pass; write checks pending.** The
read-only run is recorded below.

This checklist closes one question: does the pad / MIDI mapping the Studio
relies on still behave on EP-133 OS **2.6.1**? It is read-only until the
"reversible writes" section, and every write item has a restore step.

Sources of truth:

- Official EP-133 guide (OS 2.6), page **14.2 MIDI note map**:
  `sources/official/text/system.txt` in the guidebook. The 48 rows are
  `36..83`, groups A–D, order `.` `0` `Enter` `1`–`9`.
- `references/kmorrill-ep-series-sysex` — commit `3b12782` includes the
  EP-133 OS 2.6.1 regression run. The only behaviour change it reports is
  sequencer MIDI note-out (below).
- `KOII-STUDIO-NOTES.md` — the earlier OS 2.6.x run: FILE reads, pad metadata
  writes, per-pad channels and `open_project` worked.

## What is already settled statically

| Item | Evidence |
|---|---|
| Pad ↔ note 36–83 | Official 14.2 table parsed 48/48; matches `packages/core/src/device.ts` (`noteToPad`, `padToNote`) and `roles-device.test.ts` |
| Pad ↔ SysEx node | `3200 + (P−1)×1000 + group×100 + n`; matches kmorrill's fid table for all 48 pads and projects 1/9 |
| Ghidra / trailer | `trailer_2_6_1.bin` has no `midi`, `note` or `pad` strings; only `littlefs-2.10.1/lfs.c`. The mapping is in the encrypted app, so byte-level RE does not settle it |
| 2.6.1 note-out | Pads with stored channel 0 emit the note-map note; pads with channel ≥1 emit the event note (kmorrill `midi-reference.md`, live-verified) |

## Probe

The probe is read-only. It sends identity, reads `/projects.active`, reads
all 48 pad nodes and optionally listens to MIDI notes.

The probe needs `mido` and `python-rtmidi`; it imports `epsysex` from the
kmorrill checkout, so epsysex itself does not need to be installed. Create a
small venv once, from the repo root:

```sh
python3 -m venv .venv
.venv/bin/pip install mido python-rtmidi
```

Then run:

```sh
.venv/bin/python .scratch/firmware-2.6.1-mapping/probe_read_only.py --listen 20
```

If your epsysex checkout is somewhere else, pass `--epsysex-path` or set
`EPSYSEX_PATH`. If you already have a venv with mido (for example the
`hardware-validation` one), use it and pass the epsysex path explicitly.
`--list-ports` only lists MIDI ports and touches nothing. `--json` prints the
pad table as JSON.

Before running: close EP Sample Tool, the Studio and every other MIDI client.
The device file system is single-session; the epsysex lock serialises our
calls but cannot stop an external client.

## R. Read-only items

| Id | Item | Pass rule | Evidence |
|---|---|---|---|
| R1 | Identity + ports | An EP-133 input and output are found; identity reply is parseable. OS 2.5/2.6 may report zero version bytes, so record the screen/update file too | probe output |
| R2 | Active project | `/projects` metadata has `active = 3000 + (P−1)×1000`; project is 1–9 | probe output |
| R3 | 48 pad nodes | Every pad reads without `_raw`; `sym`, `midi.channel`, `sound.playmode`, trim match the device UI for the project | probe table |
| R4 | Pad press → note map | Press all 12 pads of A: expect 36–47 in order `.` `0` `Enter` `1`–`9` on channel 1. Repeat B–D (48–83) | `--listen` |
| R5 | 2.6.1 note-out law | Internal sequencer: pad with channel 0 emits its map note; pad with channel ≥1 emits the event note | `--listen` during device playback |

## W. Reversible writes (only after a full `.pak` backup)

Record before/after metadata for every item. Restore the original values and
read them back. If a write returns a firmware debug frame, stop and
power-cycle; do not continue.

| Id | Item | Pass rule |
|---|---|---|
| W1 | `midi.channel` | Pick an empty pad; write `{"midi.channel": 2}`; read back 2; restore original (usually 0); read back |
| W2 | Play mode pair | Write `{"sound.playmode": "key", "envelope.release": 128}`; read back both; restore the original pair |
| W3 | `open_project` | Use `epsysex.reload_project(cycle=True)`: switch away, switch back, read back project/group/pad, wait ~6 s, then play a known pad. Repeat once |
| W4 | `sym` assignment | Optional: assign a known slot to an empty pad, read back `sym` + trim, restore |

Why the full dance: the Studio's `open_project` writes three active values
directly (`worker.ts:374-392`) and reads back only the project. kmorrill's
`reload_project` cycles through another project and reads back every step.
The earlier "opened project 6 but sounded like another" case points at this
boundary, not at the note map.

## S. 2.6.1 sequencer note-out

| Id | Item | Pass rule |
|---|---|---|
| S1 | Channel-0 pad | Sequence event notes 60 and 64 on a pad with `midi.channel: 0`; device emits 36 and 36 if the pad is `A.` (or the pad's map note) |
| S2 | Channel-2 pad | Same events on a pad with `midi.channel: 2`; device emits 60 and 64 |

This is the official 2.6 change, and it is the only known 2.6.1 delta. The
Studio's own playback sends notes to the device, so S1/S2 affect the MIDI
monitor and any on-device sequencer use, not the computer-driven song.

## Known Studio gaps (not firmware)

1. **Fixed in this branch:** `apps/studio/src/stores/pads-store.ts`
   `readPad` used `res.pads[0]`. The `pads` command returns the whole group,
   so reading `B1` showed `B.`. It now finds the requested `target` in
   `res.pads`; `pads-read.test.ts` covers it.
2. `apps/studio/src/api/browser-studio-transport.ts` `pad_set` only accepts
   `settings.sound`; channel/mode/level are rejected. The Python `koii`
   server supported them; the browser path does not.
3. `toPadSettings` returns `channel`, `mode`, `level`, `attack`, `release`
   and `pan` as `null`; the browser Pad Map only reads `sym` and trim.
4. `docs/en/DEVICE.md` is still labelled "OS 2.5". Add the 2.6.1 note-out
   section and the `sym` observation (your 2.6 log shows populated `sym`).

## Results

| Date | Firmware | Item | Result | Evidence |
|---|---|---|---|---|
| 2026-12-10 | 2.6.1 (identity version bytes zero) | R1 identity | pass | TE family 32, member 2; ports `EP-133` in/out |
| 2026-12-10 | 2.6.1 | R2 active project | pass | project 7, fid 9000 |
| 2026-12-10 | 2.6.1 | R3 48 pad nodes | pass | project 7 and project 8 read; no `_raw`; project 8 matches `pad-changes.json` (B1 ch 2, C1 ch 3, D1–D6) |
| 2026-12-10 | 2.6.1 | R4 pad press → note | pass | A1–A9 → 39–47, B1–B9 → 51–59, C1–C9 → 63–71, D1–D9 → 75–83, all ch1, vel 100, note-off = note-on vel 0 |
| 2026-12-10 | 2.6.1 | R5 note-out law | pending | needs the device's internal sequencer |

Session notes:

- Identity reports zero version bytes, so the OS version is recorded from the
  user/device screen, not from the MIDI reply.
- Project 7 was active; project 8 is the `primeira-musica` project and its
  pad metadata matches the old `pad-changes.json` exactly.
- The pad node formula and the note map both hold on this unit. The pad press
  capture covered `1`–`9` in every group, all on channel 1 at velocity 100,
  with note-off sent as note-on velocity 0. The `.` `0` `Enter` pads were not
  pressed; the group base plus the 12-note offset and the official table put
  them at 36–38, 48–50, 60–62 and 72–74.
- The remaining question is only the runtime note-out law (R5), which needs
  the device's internal sequencer, not the computer-driven playback.
