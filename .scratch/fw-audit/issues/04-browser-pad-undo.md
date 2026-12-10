# 04: implement browser pad undo

**Status:** ready-for-agent

**Kind:** task · **Size:** S

**Blocked by:** 01

**What to build:**

The Pad Map's Undo button calls `command("pad_undo")`
(`apps/studio/src/components/sounds/PadMapPanel.tsx:388`,
`apps/studio/src/stores/pads-store.ts:373-404`), but the browser transport has
no `pad_undo` case. In browser mode the button fails and the user gets the
"Undoing last pad change…" error toast.

Implement a one-step, in-memory undo for the browser:

- On a successful `pad_set` (ticket 01), remember
  `{ pad, project, before, changedKeys }`. `before` is the pad metadata read
  before the write; `changedKeys` are the device keys the change wrote.
- On `pad_undo`, write the restored keys back, read the pad, and clear the
  entry. Return the existing `PadChangeResponse` shape:
  `{ project, pad, before: current, after: restored, message }`.
- Clear the entry on `project_open`, on disconnect and after a successful
  undo. A second undo with no entry should fail with a clear message, not a
  silent success.
- Keep it to one step and in memory; the Python server's 200-entry
  `pad-changes.json` history is out of scope.

Restore rules, following `_restoring` in
`references/benjaminr-mcp-koii/koii_studio/pads.py`:

- For every changed key that existed in `before`, write the old value.
- For a key the change added:
  - `sym`, `midi.channel` and `sample.start` go back to their unset values
    (`0` for all three);
  - if the pad had a sound and no safe unset value exists, fail with "can't
    undo: the pad had no <key> before" rather than leaving a partial change.
- If `sound.playmode` is restored, write `envelope.release` with it (the old
  release, or the default for the old mode). The device rejects a lone
  playmode.
- If `sym` is restored to 0, it is enough to empty the pad; do not invent trim
  values.
- Read the pad back after the restore before reporting success.

Seams:

- `apps/studio/src/api/browser-studio-transport.ts`: add `case "pad_undo"` to
  the command switch and keep the one-step state in the transport instance.
  Reuse the ticket 01 metadata-write helper.
- `apps/studio/src/stores/pads-store.ts` `undoPad`: no payload change; keep
  the existing response handling.
- `apps/studio/src/api/types.ts` `PadChangeResponse` already has
  `before`/`after`.

Tests first:

- `apps/studio/src/api/__tests__/browser-studio-transport.test.ts`:
  - `pad_set` with channel then `pad_undo` restores the before channel and
    returns `before`/`after`;
  - `pad_set` with sound then `pad_undo` clears it to `{"sym": 0}`;
  - a second `pad_undo` fails cleanly;
  - `project_open` clears the undo entry.
- `apps/studio/src/stores/__tests__/sounds-stores.test.ts`: `undoPad` updates
  the pad from the response and shows the success toast.
- `apps/studio/src/components/sounds/__tests__/sounds.test.tsx`: the Undo
  button is enabled after a pad edit and calls the command.

## Acceptance criteria

- [ ] The browser `pad_undo` command is implemented and the Pad Map Undo
      button works.
- [ ] One-step undo restores every changed field and reads it back.
- [ ] A second undo without a change fails with a clear message.
- [ ] Project switch and disconnect clear the undo entry.
- [ ] No persistence and no history file.
- [ ] Tests first (seen failing), then `pnpm test:studio` passes; the touched
      files pass `biome check`.

## Notes

- A sound-only undo can be implemented before 01, but this ticket targets the
  full fields and should land after 01 to avoid rework.
- Use the same metadata-write path as `pad_set`; do not introduce a second
  writer.
