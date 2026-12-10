# 06: 5a: tests for the toast substring mapping

**Status:** ready-for-agent

**Kind:** task · **Size:** S · **Wave:** 2 · **Plan refs:** Phase 5, D4, R6, R9

**What to build:**

Generic Studio tests (D4, R6, R9). `errorDetailKey` in `apps/studio/src/components/ui/toast.tsx` lowercases the error text and matches it against English substrings and regexes to pick a localised detail key. If an upstream rebase rewords a message, the toast silently drops back to the raw text under "Technical details" (R6). The only test today is one case in `apps/studio/src/i18n/__tests__/i18n.test.tsx` (midiPlaybackDisconnected, through `<App/>`).

Write one new file, `apps/studio/src/components/ui/__tests__/toast.test.tsx`.

- Test approach. `errorDetailKey` is not exported. Do not export it. Render `<StudioToastRegion />`, call `studioToaster.error(title, reason)` inside `act`, and assert on the `[data-slot="toast"]` element. A mapped reason shows `notifications[key]` as the description and has no `<details>`. An unmapped reason shows no description and has a `<details>` block whose summary is `notifications.details` and whose body is the trimmed raw text. Compare against `enMessages` / `zhCNMessages` from `@/i18n/locales/*`, and set the locale with `useI18nStore.getState().setLocale(...)`. Copy the setup from `i18n.test.tsx` (`@testing-library/jest-dom/vitest`, `cleanup` in `afterEach`). The toast queue is a module-level `createToaster` instance, so it can outlive `cleanup()`: dismiss each toast with its Dismiss button (as `i18n.test.tsx` does), or otherwise make sure each test asserts only on its own toast.
- Mapping cases, with literal reasons (English):
  - Disconnected: `connect the ep-133 first`, `not connected to a midi device`, `not connected to the ep-133`, and a bare `Not connected.`. Each gives `midiPlaybackDisconnected` when the title is `playbackFailed`, and `midiDisconnected` for any other title (use `connectFailed`). `Not connected yet` falls through (the bare form is anchored).
  - Port missing: `No MIDI outputs found`, `No MIDI output matching …`, `No EP-133 MIDI port pair found…`.
  - Port lost: `…disconnected while opening…`, `The MIDI session ended.`, `Could not send MIDI to the EP-133. Reconnect and try again.`.
  - Locked, permission, browser, multiple: one case each.
  - Busy: `…MIDI session to finish closing.` and `A device operation is already running.`.
  - Network unavailable: `Failed to fetch`, `Load failed`, and `NetworkError when attempting to fetch resource` with and without the trailing dot. The same text inside a longer sentence falls through (these are anchored).
  - A string reason (not an `Error`) maps the same way. Surrounding whitespace is trimmed. An empty reason, or none, shows neither a description nor Details.
  - The second permission message in `apps/studio/src/api/browser-studio-transport.ts` (`connectMidi`, the non-EP-133 port path; today `Allow MIDI permission in your browser to connect hardware.`, which matches no branch). Use its text as 05 leaves it and assert what it does today: `midiPermission` if 05 made it reuse the permission wording, Details otherwise.
  - Some of these strings come from the local server behind `apps/studio/src/api/http-transport.ts`, which is not in this repo: the `not connected to…` forms and `No MIDI output…`. Those cases only pin the patterns against representative text.
- Real-source cases. These catch the R6 failure: a test with its own copy of a string keeps passing after upstream rewords the real one. Construct `BrowserTransport` from `apps/studio/src/api/browser-transport.ts` with stubbed globals, take the error it really throws, pass it to `studioToaster.error("connectFailed", error)`, and assert the mapped `en` description. Copy the stubs you need from the `browser()` helper and `MockPort` in `apps/studio/src/api/__tests__/browser-transport.test.ts` (`isSecureContext`, `navigator.requestMIDIAccess`, `navigator.locks`, `Worker`). Do not refactor that file. Cases:
  - `isSecureContext` false → `midiBrowser`.
  - `requestMIDIAccess` rejects with `new DOMException("denied", "NotAllowedError")` → `midiPermission`. After 05, only a NotAllowedError gives the permission text. Tests for other rejection types belong to 05.
  - Two connected EP-133 inputs → `midiMultiple`.
  - No EP-133 ports → `midiPortMissing`.
  - The lock callback receives `null` → `midiLocked`.
  - `input.open()` leaves the port `disconnected` → `midiPortLost`.
  - `connect()` again while a session is open → `midiBusy` (`Wait for the previous MIDI session…`).
  - `readSamples(...)` with no session → `midiDisconnected` (`Connect the EP-133 first.`).
  - `readSamples(...)` while an upload is pending → `midiBusy` (`already running`).
- Locale. The mapping does not depend on locale: it reads the English error text, and `i18n.test.tsx` already checks en/zh-CN key parity. Run the cases above in `en`. Add one test that renders a mapped toast and an unmapped one in `zh-CN`. It asserts `zhCNMessages.notifications[key]` for the mapped toast, and the `技术详情` summary (`zhCNMessages.notifications.details`) for the unmapped one.
- Code changes. None are expected: every real string listed above matches its branch today. If a test shows a real message that no longer maps, fix the pattern in `toast.tsx` in the same commit, with that test failing first. Do not change any transport message text.
- Out of scope: mapping messages that fall through today (for example `The EP-133 disconnected.` from `BrowserTransport.disconnect`, or `Could not play the pad over MIDI…`), changing notification copy, and `connect()` behaviour (05).

Commands, from the repo root:
- One file: `pnpm --filter @ep133/studio exec vitest run src/components/ui/__tests__/toast.test.tsx`
- Studio suite: `pnpm test:studio`
- Lint: `pnpm lint:studio`; types: `pnpm --filter @ep133/studio typecheck`

**Blocked by:**
- [05: 5a: show the permission message only for NotAllowedError, and the real error otherwise](05-studio-connect-error-copy.md)

**Unblocks:** 27

**Parallel notes:** Adds one test file and edits no existing file. It waits for 05 because 05 settles the strings it checks: the `connect()` permission text, the second permission site in the browser studio transport, and the secure-context guard text. Whatever 05 does, the guard must still contain `to connect over Web MIDI`. 27 edits `connect()` after this ticket and changes one case here. 09 and 17 also edit `connect()` and are not ordered against this ticket; whichever lands after it runs these tests, so a reword there fails here.

## Acceptance criteria

- [x] `apps/studio/src/components/ui/__tests__/toast.test.tsx` exists. Each `errorDetailKey` branch has a test asserting the rendered `en` description, and the disconnected branch is covered for both `playbackFailed` and another title. The fall-through has a test asserting the Technical details block with the raw text and no description. Empty and anchored edge cases are covered as listed above.
- [x] One test renders a mapped toast and an unmapped one in `zh-CN` and asserts the `zhCNMessages` description and Details summary.
- [x] The nine real-source cases drive `BrowserTransport` and assert the mapped description. To check: temporarily change one word of the permission text in `BrowserTransport.connect` so it no longer contains `MIDI SysEx permission is required`, and the permission case fails. Revert the change afterwards.
- [x] `errorDetailKey` stays private, and `toast.tsx` is unchanged unless a test showed a broken branch.
- [x] One commit touching only `apps/studio`. `pnpm test:studio`, `pnpm lint:studio` and `pnpm --filter @ep133/studio typecheck` pass.

## Comments

Verified 26 tests in `apps/studio/src/components/ui/__tests__/toast.test.tsx`: every mapping branch, the nine real `BrowserTransport` error cases, the browser studio transport's permission path, and the zh-CN rendering. Mutation checks (each reverted): rewording the permission text in `midiAccessError` failed "maps a NotAllowedError from MIDI access"; rewording `Connect the EP-133 first.` failed "maps readSamples without a session"; removing the anchors from the `Failed to fetch` pattern failed "does not map the anchored network text inside a longer sentence". `toast.tsx` is unchanged, and `pnpm test:studio` (26 files, 140 tests), `pnpm lint:studio` and `pnpm --filter @ep133/studio typecheck` pass.
