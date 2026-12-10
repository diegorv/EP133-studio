# 01: write the full pad settings JSON in browser `pad_set`

**Status:** ready-for-agent

**Kind:** task · **Size:** M

**What to build:**

The browser `pad_set` command currently refuses anything except a sound slot:

```ts
if (typeof settings.sound !== "number") {
  throw new CommandError(
    "Browser mode currently supports assigning sample slots to pads. Use the desktop server for MIDI channel/level edits.",
  );
}
```

`PadSetParams` already accepts `sound`, `channel`, `mode`, `level`, `attack`,
`release` and `pan`, and `PadMapPanel` already sends them. Implement the full
write path.

Use the Python server as the reference for the friendly-to-device mapping
(`references/benjaminr-mcp-koii/koii_studio/pads.py`, `RANGES`,
`DEFAULT_RELEASE`, `changes_for`):

| Friendly field | Device metadata | Range / rule |
|---|---|---|
| `sound` | `sym`, `sample.start`, `sample.end` | slot 1–999; set trim to 0 and the slot's frame count; slot 0 clears `sym` |
| `channel` | `midi.channel` | 0–16; `null`, `0`, `"none"` and `"off"` become 0 |
| `mode` | `sound.playmode` | `oneshot`, `key` or `legato`; must be written with `envelope.release` in the same metadata write |
| `level` | `sound.amplitude` | 0–100 |
| `attack` | `envelope.attack` | 0–255 |
| `release` | `envelope.release` | 0–255 |
| `pan` | `sound.pan` | −16…16 |

Rules:

- One metadata merge per change. Use the existing
  `koii-device::protocol::metadata_write` validation (`sound.playmode` must be
  paired with `envelope.release`; enum values are strings).
- When `mode` changes without `release`, keep the current release if the
  current mode is the same; otherwise use `DEFAULT_RELEASE` (`oneshot` 255,
  `key`/`legato` 128). This mirrors `changes_for`.
- When `release` is sent without `mode`, send the pad's current
  `sound.playmode` alongside it.
- When `sound` changes, include every other changed field in the same write so
  the new sample's defaults do not clobber them. Reset `sample.start` to 0 and
  `sample.end` to the new slot's frame count.
- When only non-sound fields change, preserve `sym` and trim.
- Read the pad back after the write and return `before`/`after` in the
  `PadChangeResponse`. Do not report success before the readback.
- Validate ranges at the transport edge; reject unknown fields and
  out-of-range values with a clear error.

Seams:

- Add a WASM binding for a generic pad metadata write, for example
  `file_pad_metadata(node: u16, values_json: &str)` in
  `crates/koii-wasm/src/device.rs`, calling `metadata_write`.
  `file_assign_pad` is sound-only and cannot carry the other fields.
- Add or extend a worker job in `apps/studio/src/api/ep133/worker.ts`
  (`assign-pad` is the current seam, around lines 493–511) to read the before
  metadata, write the merged values, read back, and return the parsed pad.
- Update `apps/studio/src/api/browser-studio-transport.ts` `pad_set` (around
  lines 1643–1685) to stop requiring `settings.sound`, and to send every
  provided field. Keep the current sound path for `settings.sound`.
- `apps/studio/src/stores/pads-store.ts` `applyPad` already sends the fields;
  no shape change should be needed.

Tests first:

- In `apps/studio/src/api/__tests__/browser-studio-transport.test.ts`, with a
  mocked hardware transport:
  - `pad_set` with `channel` only, `mode` only, `mode` + `release`, `level`,
    `attack`, `release`, `pan`, and `sound` + `channel` together.
  - Assert the exact metadata writes (keys, values, one merge where expected).
  - Assert `sound.playmode` is never written without `envelope.release`.
  - Assert invalid values (channel 17, level 101, attack 256, pan 17) are
    rejected without touching the device.
  - Assert the readback is returned as `after` and the original is `before`.
- Add a Rust/WASM test for the new `file_pad_metadata` binding: the frame it
  produces matches `metadata_write` and the validation rejects a lone
  `sound.playmode`.
- Add a `pads-store` test that `applyPad` sends all fields and updates the pad
  from the response.

## Acceptance criteria

- [ ] `pad_set` works without `settings.sound` for channel/mode/level/attack/release/pan.
- [ ] `pad_set` with `sound` still assigns the slot, and other fields in the same call survive the assignment.
- [ ] `sound.playmode` and `envelope.release` are always paired in one write.
- [ ] Ranges match the table; invalid values never reach the device.
- [ ] The write is read back and reflected in `before`/`after`.
- [ ] Tests first (seen failing), then `pnpm test:studio` passes; the touched files pass `biome check`.
- [ ] No protocol change in `koii-device` beyond exposing `metadata_write`.
- [ ] No new use of the "Use the desktop server for MIDI channel/level edits" error.

## Notes

- `apps/studio/src/components/sounds/PadMapPanel.tsx` already renders the
  controls. Its pan slider is a separate gap (ticket 05).
- The current `pad_set` path calls `hw.assignPad`, which only supports a sound
  slot. Do not try to smuggle the other fields through `file_assign_pad`.
- The pre-existing repo `typecheck` failure comes from a stale generated
  `koii_wasm.d.ts`; rebuild the wasm or record the known failure rather than
  treating it as a new regression.
