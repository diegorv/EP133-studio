# 05: align the Pad Map pan range with the device (−16…16)

**Status:** ready-for-agent

**Kind:** task · **Size:** S

**Blocked by:** 01

**What to build:**

The Pad Map pan slider uses `min={-100}` and `max={100}`
(`apps/studio/src/components/sounds/PadMapPanel.tsx:327-339`). The device's
pad setting `sound.pan` is **−16…16**:

- `references/benjaminr-mcp-koii/koii_studio/pads.py` `RANGES`:
  `"pan": ("sound.pan", -16, 16)`.
- `references/kmorrill-ep-series-sysex/docs/project-format.md`: pad record
  byte 18 is −16…16.

Today the browser transport rejects every non-sound setting, so the mismatch
is hidden. Once ticket 01 lands, the UI would send −100…100 and the device
would reject or clamp it.

Pick one:

1. **Recommended:** change the slider to −16…16 and show the raw device value.
   This matches the Python server and avoids a conversion the UI has to keep
   in sync.
2. Scale the −100…100 UI value to −16…16 on write and back on read, with
   rounding and a test. This is more work for a value the device displays as
   −16…16.

Use the same range in `PadSetParams` validation (ticket 01) and in the read
path (ticket 02). The label/value display should not imply a percentage if the
stored value is the device's integer.

Seams:

- `apps/studio/src/components/sounds/PadMapPanel.tsx` pan slider (and its
  label if it says percent).
- `apps/studio/src/api/browser-studio-transport.ts` `pad_set` validation and
  `toPadSettings` readback (tickets 01/02).
- `apps/studio/src/api/types.ts` `PadSettings` / `PadSetParams` comments if
  they mention a range.

Tests first:

- `apps/studio/src/components/sounds/__tests__/sounds.test.tsx`: the pan
  slider exposes min −16 and max 16 (or the chosen scale), and the value
  shown matches the stored value.
- `apps/studio/src/api/__tests__/browser-studio-transport.test.ts` (with the
  ticket 01 write path): `pad_set` with `pan: -16` and `pan: 16` is accepted;
  `pan: -17` and `pan: 17` are rejected without touching the device.
- `apps/studio/src/stores/__tests__/sounds-stores.test.ts`: the store keeps a
  −16…16 pan from the readback.

## Acceptance criteria

- [ ] The UI cannot produce a pan outside the device range.
- [ ] The write path and the read path use the same range.
- [ ] The displayed value is the device's value (or the documented scale).
- [ ] Tests first (seen failing), then `pnpm test:studio` passes; the touched
      files pass `biome check`.

## Notes

- The Python server's friendly `pan` is already −16…16; keep the browser in
  line with it rather than inventing a third convention.
- The Pad Map's `level` (0–100), `attack`/`release` (0–255) and `channel`
  (1–16 or none) already match the device; pan is the only range mismatch.
