# 03: open projects with the full reload dance

**Status:** ready-for-agent

**Kind:** task · **Size:** M

**What to build:**

The browser `open_project` path (`apps/studio/src/api/ep133/worker.ts:374-392`)
sets the target project, reads the project back, then writes the group and pad
cursors. It does **not** cycle through another project, read the group/pad
back, or confirm the device loaded the project's sounds. The earlier
"opened project 6 but sounded like another project" case points at this
boundary.

Use the kmorrill `reload_project(cycle=True)` sequence as the reference
(`references/kmorrill-ep-series-sysex/epsysex/fileclient.py`):

1. Read the current project and the current group/pad cursor.
2. If the target is not current, pick another project, set it as active and
   read it back. This forces the target's reload when it is selected again.
3. Set the target project active and read it back.
4. Set the target group (A) active and read it back.
5. Set the target group's first pad active and read it back.
6. Wait 6 s before playback or map reload.

If a readback does not match, stop and report the last confirmed project. Do
not send the remaining writes. If the target project has no active group/pad,
skip those readbacks (project 9 is a valid empty project).

Seams:

- `crates/koii-device/src/protocol/pads.rs` `open_project_writes` currently
  returns the three direct writes. Extend it or add a sibling that also
  returns the alternate-project write and the group/pad node ids needed for
  the readbacks.
- `crates/koii-wasm/src/device.rs` `file_open_project` returns one step at a
  time. Add a binding for the extra write/node ids, or return a step list.
  Keep the worker as the orchestrator so it can read back between steps.
- `apps/studio/src/api/ep133/worker.ts` `open-project`:
  - read the current project;
  - send the cycle write;
  - read back the project, group and pad;
  - keep the existing 6 s settle and the "the EP-133 stayed on project N"
    error for a failed project readback.
- `apps/studio/src/api/browser-studio-transport.ts` `project_open` keeps its
  response shape (`project`, `previous`, `message`).

Tests first:

- There is no worker test file today. Extract the step sequence into a small
  testable helper in `worker.ts` or `koii-device`, then test it with a fake
  wire:
  - switching 7 → 9 writes an alternate project first, then 9, then group A
    and the first pad;
  - the readback sequence includes project, group and pad;
  - a failed group readback stops before the pad write;
  - an empty project tolerates missing group/pad readbacks.
- `apps/studio/src/api/__tests__/browser-studio-transport.test.ts`: the
  `project_open` command still returns `{ project, previous, message }` and
  refreshes the Pad Map.
- `apps/studio/src/stores/__tests__/sounds-stores.test.ts`: opening a project
  invalidates the pad map and reloads the selected group.

## Acceptance criteria

- [ ] A different project is opened through the cycle: alternate → target →
      group A → first pad, with a readback after each write.
- [ ] The 6 s settle remains.
- [ ] A failed readback stops the sequence and reports the last confirmed
      project.
- [ ] An empty project (no active group/pad) works.
- [ ] Tests first (seen failing), then `pnpm test:studio` passes; the touched
      files pass `biome check`.

## Notes

- The direct sequence is what the Python server does
  (`references/benjaminr-mcp-koii/koii_studio/pads.py` `open_project`). It
  worked on 2.6 but had the wrong-sounds report; the cycle + readbacks is the
  safe version validated with `epsysex`.
- The 6 s wait is about playback after a project switch, not about the
  metadata readback. Keep it even when the readbacks pass.
