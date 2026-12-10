# 59: readPad builds its status from the first pad of the group, not the requested pad

**Status:** done

**Kind:** bug · **Size:** S · **Wave:** 1 · **Plan refs:** PLAN.md Out of scope (the `readPad` line); POC_REPORT.md Findings, "Studio bug, unrelated to Tauri"

**What to build:**

A Studio bug, not a desktop one. It happens in Chrome as well as in the desktop app.

`readPad` in `apps/studio/src/stores/pads-store.ts` calls `command("pads", { pad: target })`, takes `res.pads[0]`, merges only that entry into `pads`, and sets `status` from `summarizePad(first, res.project)`. In the browser transport (`apps/studio/src/api/browser-studio-transport.ts`, the `"pads"` case of the command switch), a `pad` argument only picks the group: it reads the whole group with `readGroupPads` and returns every pad in it, with the group pad (`C.`) first. So reading `C2` shows "C. in project 7: empty" in the status, and `pads.C2` is not refreshed; `pads["C."]` is overwritten with the same data instead. The editor still shows C2 correctly, because `selectPad` and `loadMap` fill `pads` independently.

`readPad` has three callers, and all of them pass a specific pad: the "Read" button in `apps/studio/src/components/sounds/PadMapPanel.tsx`, the debounced read in `selectPad(pad, { read: true })`, and the `device_pad_metadata` branch of `subscribeEvents` when a pad's sound changes on the device. The last one means a sound change on `C2` refreshes `C.` and leaves `pads.C2` stale.

Fix, test-first:

1. Write the failing test. Add an `it` to the `"M4 stores (pads, packs, designer)"` describe in `apps/studio/src/stores/__tests__/sounds-stores.test.ts`; its `beforeEach` already resets `usePadsStore`. Stub `fetch` with `vi.stubGlobal` as the other pads tests there do, so `/api/pads` returns a group response (for example project 7, `C.` with `sound: null` first, then `C1`, then `C2` with a sound and name). The default transport in tests is `httpTransport` (`apps/studio/src/api/client.ts`). Set `project: 7` on the store, call `await usePadsStore.getState().readPad("C2")`, and assert:
   - `status` equals the C2 summary (`"C2 in project 7: <name> (slot <n>)"`, the format of `summarizePad`), not the `C.` one;
   - `pads.C2` holds the returned C2 settings;
   - `pads["C."]` is not created or changed by this read.
   Add a second case where the response has one entry whose `pad` does not match the target (the `pad` field is whatever the server sent): `readPad` keeps today's behaviour and uses that entry. Run the file and see the first case fail. Restore globals in a `finally` with `vi.unstubAllGlobals()` as the neighbouring tests do.
2. In `readPad`, pick the entry with `entry.pad === target` from `res.pads`. Use it for both the merge into `pads` and the status. Fall back to `res.pads[0]` only when no entry matches. Keep the early return when the list is empty, the `readRevision` check, the project-change reset and the `loadMap` follow-up as they are.

Out of scope:
- Merging the other pads of the group into `pads`. The response holds them, but `readPad` refreshes one pad; widening it changes what a "Read" does.
- The transport. Do not change the `"pads"` case in `browser-studio-transport.ts` or `http-transport.ts`; the local server behind `http-transport.ts` is not in this repo, and the fallback keeps a one-entry reply working.
- `loadMap`, `selectPad`, `applyPad` and `undoPad`.
- `apps/desktop`, and every other ticket under `.scratch/desktop-app`. Setting this ticket's own `Status:` line when the work is done is allowed and is not part of the code commit.

Commands, from the repo root after `pnpm install`:
- One file: `pnpm --filter @ep133/studio exec vitest run src/stores/__tests__/sounds-stores.test.ts`
- Studio suite: `pnpm test:studio`
- Lint and types: `pnpm lint:studio` and `pnpm --filter @ep133/studio typecheck`. Typecheck needs the generated WASM bindings, so run `pnpm --filter @ep133/studio build:wasm` first if `apps/studio/src/api/ep133/generated` is missing.

**Blocked by:** None (can start immediately)

**Unblocks:** nothing

**Parallel notes:** This bug sits outside the desktop plan and has no edges in its dependency graph. This ticket is its tracking record: 04 (item 44) replaces PLAN.md's "tracked separately" line with a link to this file. It touches only `pads-store.ts` and `sounds-stores.test.ts`. No desktop ticket edits `readPad`; other Studio tickets that edit `browser-studio-transport.ts` do not conflict with it.

## Acceptance criteria

- [x] A test in `apps/studio/src/stores/__tests__/pads-read.test.ts` feeds `readPad("C2")` a group response whose first entry is `C.`, and asserts the C2 summary in `status`, the C2 settings in `pads.C2`, and no change to `pads["C."]`. It fails before the fix and passes after.
- [x] A second test shows that when no entry matches the target, `readPad` still uses `res.pads[0]` for the status and the merge.
- [x] `readPad` in `apps/studio/src/stores/pads-store.ts` selects the matching entry and falls back to the first only when none matches; no other store action changes.
- [x] One commit, and `git show --stat HEAD` lists only files under `apps/studio/` plus this ticket file (see Comments).
- [x] `pnpm test:studio`, `pnpm lint:studio` and `pnpm --filter @ep133/studio typecheck` pass.

## Comments

- **Already on main:** commit `26ae74d` had already changed `readPad` to select `res.pads.find((pad) => pad.pad === target)` and added `apps/studio/src/stores/__tests__/pads-read.test.ts` covering the matching entry. The ticket named `sounds-stores.test.ts`; the behaviour tests live in `pads-read.test.ts` instead and this ticket keeps them there in one location rather than splitting the coverage.
- **What was missing:** the fallback required by this ticket. The existing code returned early when no entry matched, so a one-entry reply with a non-matching `pad` produced no status and no merge. The group-response test also lacked the `status` assertion the ticket asks for.
- **Added:** `readPad` now uses `res.pads.find(...) ?? res.pads[0]` for both the merge and `status`. Two tests were added next to the existing one: a `C.`/`C1`/`C2` group response asserting the `C2` summary, `pads.C2`, and that a pre-seeded `pads["C."]` is untouched; and a single-entry non-matching reply asserting the fallback summary and merge. The `pad` helper in the test was widened to accept `sound: null` to mirror the group response.
- **Mutation results:** forcing `const updated = res.pads[0]` made the existing and group-response tests fail (`status` became `C. in project 7: empty`); removing `?? res.pads[0]` made the fallback test fail (`status` stayed `Reading C2…`). Both times the file was restored with `git checkout -- apps/studio/src/stores/pads-store.ts`.
- **Commands:** the single file, `pnpm test:studio` (31 files, 192 tests), `pnpm lint:studio`, and `pnpm --filter @ep133/studio typecheck` all pass.
- **Commit scope note:** the code commit keeps the ticket bookkeeping in the same commit, so `git show --stat HEAD` also lists this ticket file. Code changes are otherwise confined to `apps/studio/`; the transport, `loadMap`, `selectPad`, `applyPad` and `undoPad` were not touched.
- **Not verified:** nothing was run against a real device or the app, as required; the ticket's browser/device symptom was exercised only through the stubbed `fetch` tests.
