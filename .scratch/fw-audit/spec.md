# Firmware 2.6.1 browser mapping audit

**Status:** ready-for-agent

**Scope:** EP-133 K.O. II OS 2.6.1, the browser transport of Loosand EP-133 Studio.
**Audit date:** 2026-12-10.

## Verdict

The protocol-level pad/MIDI mapping is verified on 2.6.1. The browser app does
not expose all of it yet. This audit splits the remaining work into five
tickets, one per gap.

## Verified on hardware (2.6.1)

| Item | Result |
|---|---|
| Pad → MIDI note | A1–A9 → 39–47, B1–B9 → 51–59, C1–C9 → 63–71, D1–D9 → 75–83, all ch1, velocity 100, note-off = note-on velocity 0 |
| Pad → SysEx node | `3200 + (P−1)×1000 + group×100 + n`; read on projects 7/8/9, written on 7 and 9 |
| `midi.channel` | 0 → 2 → 0 on project 7 A4, read back each step |
| Play mode and release | oneshot/255 → key/128 → oneshot/255 on project 7 D1, read back each step |
| `sym` + trim | slot 601 assigned to project 9 A. and cleared to `{"sym": 0}` |
| Open project | `reload_project(9, cycle=True)` and back to 7, with project/group/pad readbacks and a 6 s settle |
| Sequencer note-out | channel 0 emits the map note (42, 38, 37, 75, 63, 51); channel ≥1 emits the event note (60) |

Evidence and the full run record:
`.scratch/firmware-2.6.1-mapping/README.md`.

The `readPad` target bug (`res.pads[0]` instead of the requested pad) is fixed
in `apps/studio/src/stores/pads-store.ts` with a regression test in
`apps/studio/src/stores/__tests__/pads-read.test.ts`.

## Gaps

| Ticket | Gap |
|---|---|
| [01](issues/01-pad-set-full-settings.md) | `pad_set` in the browser only writes the sound slot; channel, mode, level, attack, release and pan are rejected |
| [02](issues/02-read-full-pad-settings.md) | The browser `pads` command reads only `sym` and trim; channel, mode, level, attack, release and pan are returned as `null` |
| [03](issues/03-open-project-reload-dance.md) | `open_project` sets the project directly; it does not cycle away/back or read back group/pad |
| [04](issues/04-browser-pad-undo.md) | `pad_undo` has no browser implementation, so the Pad Map Undo button fails |
| [05](issues/05-pan-range-alignment.md) | The Pad Map pan slider is −100…100, while the device's `sound.pan` is −16…16 |

Ticket 04 depends on 01 for full-field undo. Ticket 05 becomes user-visible
once 01 lands.

## Out of scope

- `docs/en/DEVICE.md` is still labelled "OS 2.5" and has no 2.6.1 note-out
  section. That is a documentation follow-up, not a browser transport gap.
- The full project-write HIL suite (`references/kmorrill-ep-series-sysex/tools/test_device_json.py`)
  was not run in this audit. It is the next level for project TAR/pattern
  writes; this audit covered the live pad metadata and MIDI mapping.
- The repo's pre-existing `typecheck` failure (stale generated
  `koii_wasm.d.ts`) and `lint` failure in `DesignControls.tsx` are unrelated.

## References

- Pad press and note-out run: `.scratch/firmware-2.6.1-mapping/README.md`.
- Reference implementation for friendly pad settings, ranges, mode/release
  pairing and undo: `references/benjaminr-mcp-koii/koii_studio/pads.py`.
- Reference for the project reload dance:
  `references/kmorrill-ep-series-sysex/epsysex/fileclient.py` `reload_project`.
- Device format: `references/kmorrill-ep-series-sysex/docs/project-format.md`.
