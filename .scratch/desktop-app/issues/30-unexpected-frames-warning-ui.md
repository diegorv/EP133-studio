# 30: Gated: the 5d warning with H2's threshold, or a connect-screen note

**Status:** ready-for-agent

**Kind:** task · **Size:** M · **Wave:** 3 · **Plan refs:** Phase 5, H2, R5, D5, R9

**What to build:**

The user-facing 5d slice. Generic Studio change, test-first (D1, D5, R9). The copy names no host app and no Tauri.

Gate. Read the header lines of `apps/desktop/SPIKE_H2.md`, which 19 writes: `R5 verdict: keep|shrink`, `Proposed threshold: <N> frames`, `Proposed window: <T> ms`, and the note's word on the 3000 ms grace placeholder. If the file is missing, 19 is not done: stop. The note's `Open-exchange interference` line gates 61, not this ticket: 30 has only paths A and B.

What 09 leaves in place:
- `apps/studio/src/api/ep133/unexpected-frames.ts` exports `UNEXPECTED_FRAME_THRESHOLD`, `UNEXPECTED_FRAME_WINDOW_MS` and `UNEXPECTED_FRAME_GRACE_MS` as placeholders. `worker.ts` builds its counter from them.
- The Worker posts `{ type: "unexpected-frames"; count; windowMs }`, and `BrowserTransport` forwards it to `onUnexpectedFrames?: (report: { count: number; windowMs: number }) => void` in `BrowserTransportOptions`.
- Nothing supplies that option. `ensureHardwareSession()` in `apps/studio/src/api/browser-studio-transport.ts` calls `makeHardware(onDisconnect, { onMidiMessage: handleIncomingMidiBytes })`.

Path A, `R5 verdict: keep`. The warning toast:
1. Constants. In `unexpected-frames.ts`, set the threshold and window to the note's numbers, and the grace window too if the note says it must change. Replace 09's "placeholder" comment with the reason for the numbers: the single-client peak and the lowest two-client peak they sit between, and a pointer to `apps/desktop/SPIKE_H2.md`. Keep the constants in this module only.
2. Event. In `apps/studio/src/api/types.ts`, add `{ type: "unexpected_frames"; time: number; count: number; window_ms: number }` to `StudioEvent`. Use snake_case, like the other events.
3. Transport. In `ensureHardwareSession()`, also pass `onUnexpectedFrames`, which calls `emit()` with that event (`time: nowSeconds()`, `window_ms` from `windowMs`). This is the only `makeHardware` call. `namingHardware` reuses the same transport.
4. Forwarding. The `listenEvents` switch in `bootstrap()` in `apps/studio/src/stores/studio-store.ts` forwards events to `realtimeBus.emitServerEvent` case by case, with no default. Without a new `case "unexpected_frames":` the event is silently dropped. Add it to the group that forwards without `scheduleRefresh()` (with `upload`, `device_transport` and the rest).
5. Toast. In `subscribeEvents` in `apps/studio/src/stores/device-store.ts`, handle `unexpected_frames` with `studioToaster.info(<new key>)`. `info` passes no `reason`, so `errorDetailKey` in `components/ui/toast.tsx` never runs on it. Keep it that way.
   - Show rule, unless the open question below says otherwise: once per device connection. Keep a boolean in the store state (for example `unexpectedFramesWarned`), and add it to the `beforeEach` reset in the store test. Set it when the toast shows. Clear it on a `connection` event with `!event.connected || event.simulated`, the same test the handler already uses to clear `deviceTransport`.
6. Copy. Add a key to `enNotifications` and `zhCNNotifications` in `apps/studio/src/i18n/locales/notifications.ts`, for example `otherProgramWarning`. English: "Another program may be using the EP-133." (PLAN.md D5). It must not claim certainty. `Record<NotificationKey, string>` makes a missing zh-CN entry a type error, and the parity test in `i18n/__tests__/i18n.test.tsx` covers the catalog.

Path A tests, written first and failing:
- `apps/studio/src/api/__tests__/browser-studio-transport.test.ts`: build the transport with `createHardwareTransport: (_onDisconnect, opts) => { captured = opts; return hw; }`, using an existing fake `hw` and `listenEvents`. Run the `connect` command, call `captured?.onUnexpectedFrames?.({ count: 5, windowMs: 2000 })`, and expect an event `{ type: "unexpected_frames", count: 5, window_ms: 2000 }`.
- `apps/studio/src/stores/__tests__/studio-store.test.ts`: after `bootstrap()`, `FakeEventSource.instances.at(-1)?.emit({ type: "unexpected_frames", ... })` reaches a `realtimeBus.onServerEvent` listener. This test fails until the new `case` exists.
- `apps/studio/src/stores/__tests__/device-store.test.ts`, with `vi.spyOn(studioToaster, "info")`:
  - two `unexpected_frames` events give one `info` call with the new key;
  - after a `connection` event with `connected: false`, the next one gives a second call;
  - `studioToaster.error` is never called.

Path B, `R5 verdict: shrink`. A connect-screen note, no toast:
- Add a `connection` key in `apps/studio/src/i18n/locales/en.ts` (the `Messages` type and the English value) and in `zh-CN.ts`. It tells the user to keep other programs that use the EP-133 closed while the Studio is connected. Do not invent the H2 cause in the copy.
- Render it in `apps/studio/src/components/shell/ConnectionMenu.tsx`, the menu the user opens to connect (in `Sidebar`). Use a disabled `MenuItem`, the pattern `noPorts` already uses, unless the open question below picks another place.
- Leave 09's counter, constants and transport option in place, so the Worker still traces counts. Rewrite the constants' comment: they are not tuned, because H2 showed the warning cannot be trusted (pointer to `apps/desktop/SPIKE_H2.md`). Do not add the event, the forwarding or the toast.
- Test first: extend "opens the hardware connection menu" in `apps/studio/src/components/shell/__tests__/shell.test.tsx` so the opened menu contains `enMessages.connection.<new key>`.

Out of scope: any change to `worker.ts`, `browser-transport.ts` or the counter logic (09), the WASM crates, and the proposal for counting frames the WASM receive path drops (a separate ticket).

Commands, from the repo root after `pnpm install`. Run `pnpm --filter @ep133/studio build:wasm` first if `apps/studio/src/api/ep133/generated` is missing, because typecheck needs it.
- One file: `pnpm --filter @ep133/studio exec vitest run src/stores/__tests__/device-store.test.ts`
- Studio suite: `pnpm test:studio`
- Typecheck and lint: `pnpm --filter @ep133/studio typecheck` and `pnpm lint:studio`

**Blocked by:**

- [09: 5d: count unexpected frames in the Worker and report them to the transport](09-studio-unexpected-frame-counter.md)
- [19: Spike H2: the desktop app and Chrome on one EP-133](19-h2-two-clients-spike.md)

**Unblocks:** 38

**Parallel notes:** 29, in the same wave, also edits `browser-studio-transport.ts`, `api/types.ts`, `device-store.ts` (its `subscribeEvents` backup branch) and `notifications.ts`. 18 (wave 2) edits `browser-studio-transport.ts` and `device-store.ts`, and 08 (wave 1) adds a key to `notifications.ts`. These are separate hunks, so whichever lands later rebases. When rebasing the key additions, keep `enNotifications` and `zhCNNotifications` in the same order. Path B touches only `ConnectionMenu.tsx`, the locales and the shell test.

## Acceptance criteria

- [ ] The commit message names the path taken (A or B) and quotes the `R5 verdict` line from `apps/desktop/SPIKE_H2.md`
- [ ] Path A: the three constants in `unexpected-frames.ts` match the note's numbers, and their comment gives the measured peaks they sit between and points to the note
- [ ] Path A: the transport, studio-store and device-store tests above fail before the change and pass after. Together they show an `onUnexpectedFrames` report turning into one info toast per connection, and the toast showing again after a disconnect
- [ ] Path A: `grep -n "unexpected_frames" apps/studio/src/stores/studio-store.ts` shows the forwarding case. The toast uses `studioToaster.info`, and the new key exists in `enNotifications` and `zhCNNotifications`
- [ ] Path B: the shell test shows the note in the opened connection menu, the key exists in `en.ts` and `zh-CN.ts`, and `grep -rn "unexpected_frames" apps/studio/src` prints nothing
- [ ] One commit. `git show --stat HEAD` lists only files under `apps/studio/`, and `git show HEAD | grep -i tauri` prints nothing
- [ ] `pnpm test:studio`, `pnpm --filter @ep133/studio typecheck` and `pnpm lint:studio` pass

## Open questions

- Show rule (path A): once per device connection, the default above, or a cooldown (for example every 10 minutes while reports keep coming)? With once per connection, a user who dismisses the toast gets no further hint until they reconnect. A cooldown repeats the hint during a long overlap, but it needs a clock in the store (`Date.now()`, driven by `vi.setSystemTime` in the test) and a chosen length.
- Toast style (path A): the existing `info` toast, the default above, or a warning-styled toast? `StudioToastRegion` already styles `data-type=warning` with the alert icon, but `studioToaster` has no `warning` method. Adding one is a small change to `toast.tsx`, and 06's mapping tests touch the same file.
- Note placement and wording (path B): a disabled item in the connection menu, the default above, or a line elsewhere, such as the `connection` hover tip (it shows only in Beginner mode)? The note's text is yours to approve.
- 5d definition (09/30): is "no receiver and outside a grace window" the right meaning of "unexpected"? The counter also counts frames the device sends on its own, such as its internal-error frames. In Chrome the warning will also appear when the EP Sample Tool or the desktop app talks to the device. Is that acceptable?
