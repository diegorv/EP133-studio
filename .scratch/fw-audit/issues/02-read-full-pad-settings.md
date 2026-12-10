# 02: read the full pad settings in browser `pads`

**Status:** ready-for-agent

**Kind:** task · **Size:** S

**What to build:**

The browser `pads` command reads each pad's metadata but throws most of it
away. `DevicePad` carries only `label`, `slot`, `trimStart` and `trimEnd`, and
`toPadSettings` fills `channel`, `mode`, `level`, `attack`, `release` and
`pan` with `null` (`apps/studio/src/api/browser-studio-transport.ts:349-363`).
The Pad Map therefore cannot show the device's channel, play mode, level,
attack, release or pan.

The worker already fetches the full metadata JSON in `readPad`
(`apps/studio/src/api/ep133/worker.ts:311-322`); it only returns `sym`,
`sample.start` and `sample.end`. Return the parsed metadata too, then map it in
`toPadSettings`.

Mapping, following `references/benjaminr-mcp-koii/koii_studio/pads.py`
`describe`:

| `PadSettings` field | Device metadata | Rule |
|---|---|---|
| `sound` | `sym` | `0` → `null` |
| `name` | sample library cache | keep the current lookup |
| `channel` | `midi.channel` | `0` → `null` |
| `mode` | `sound.playmode` | `null` when the pad has no sound |
| `level` | `sound.amplitude` | `null` when the pad has no sound |
| `attack` | `envelope.attack` | `null` when the pad has no sound |
| `release` | `envelope.release` | `null` when the pad has no sound |
| `pan` | `sound.pan` | `null` when the pad has no sound; device range −16…16 |

Seams:

- `apps/studio/src/api/ep133/messages.ts` `DevicePad`: add the metadata (for
  example `metadata: Record<string, unknown>` or the parsed fields). Update
  the `pad-group` job result and the `PadGroup` type.
- `apps/studio/src/api/ep133/worker.ts` `readPad`: return the metadata it
  already reads; keep the `_raw` guard. No extra device request is needed.
- `apps/studio/src/api/browser-studio-transport.ts` `toPadSettings`: map the
  fields above; `readGroupPads` and the `pads` command need no extra loop.
- `apps/studio/src/api/types.ts` `PadSettings` already has the fields; no
  shape change.
- `apps/studio/src/stores/pads-store.ts` already stores `PadSettings`; no
  change expected.

Tests first:

- `apps/studio/src/api/__tests__/browser-studio-transport.test.ts`:
  - a populated pad maps `channel 2`, `sound.playmode "key"`,
    `sound.amplitude 100`, `envelope.attack 0`, `envelope.release 128`,
    `sound.pan -8`;
  - channel `0` becomes `null`;
  - an empty pad (`sym 0`) returns `null` for mode/level/attack/release/pan;
  - the `pads` command still returns the requested group and project.
- `apps/studio/src/stores/__tests__/sounds-stores.test.ts`: the Pad Map store
  keeps the read fields after `loadMap`.
- `apps/studio/src/components/sounds/__tests__/sounds.test.tsx`: the Pad Map
  renders a channel/mode/level from the store.

## Acceptance criteria

- [ ] Reading a pad returns `channel`, `mode`, `level`, `attack`, `release`
      and `pan`, not `null`, for a populated pad.
- [ ] `midi.channel: 0` maps to `null`; an empty pad's sound fields are `null`.
- [ ] No additional metadata request per pad: reuse the metadata the worker
      already reads.
- [ ] `readPad` still updates the requested pad, not `res.pads[0]` (the
      `pads-read.test.ts` regression stays green).
- [ ] Tests first (seen failing), then `pnpm test:studio` passes; the touched
      files pass `biome check`.

## Notes

- This ticket is the read side of ticket 01. It can land first: the write path
  needs the same parsed metadata for `mode`/`release` defaults.
- The sample library cache supplies `name`; do not add a per-pad sample
  metadata read.
