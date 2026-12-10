# 05: 5a: show the permission message only for NotAllowedError, and the real error otherwise

**Status:** ready-for-agent

**Kind:** task · **Size:** S · **Wave:** 1 · **Plan refs:** Phase 5, D1, D4, R6, R9

**What to build:**

A generic Studio change, test-first, in its own commit (D1, D4, R9). Today both places that call `navigator.requestMIDIAccess({ sysex: true })` turn any rejection into a permission message. In the desktop app that rejection is a bridge error, so the Studio tells the user to change Chrome settings.

The rule, for both sites:
- The rejection reason has `name === "NotAllowedError"`: throw `CommandError` with the existing permission text, `"MIDI SysEx permission is required. Allow it in Chrome’s site settings and retry."`. Keep it character for character (curly apostrophe included). `errorDetailKey` in `apps/studio/src/components/ui/toast.tsx` matches its substring `midi sysex permission is required` and shows the localized `midiPermission` copy (R6).
- Any other reason: throw `CommandError(String(reason))`. For an `Error` or `DOMException` this gives `"<name>: <message>"` (only the name when the message is empty). For a string, the kind the POC polyfill rejects with, it gives the string itself. `CommandError` always sets `name` to `"CommandError"` and takes no `cause`, and the toast reads only `.message`, so the reason's name has to be in the message. No mapping branch matches it, so the toast shows it under Details.

Where:
- Site 1: `BrowserTransport.connect()` in `apps/studio/src/api/browser-transport.ts`. This is the EP-133 path.
- Site 2: `connectMidi()` in `apps/studio/src/api/browser-studio-transport.ts`, in the branch for a port that is not the simulator and does not match `EP133_PORT_PATTERN`. Users reach it by picking any other MIDI output in the connection menu. Its `NotAllowedError` branch uses site 1's permission text instead of its own `"Allow MIDI permission in your browser to connect hardware."`. That text matches no toast branch and has no localized copy. See Open questions.
- Put the rule in one small helper exported from `browser-transport.ts`, which `browser-studio-transport.ts` already imports. Both `.catch` callbacks use it.

Why `NotAllowedError` only. The Web MIDI spec (https://webaudio.github.io/web-midi-api/) and Chromium's `midi_access_initializer.cc` reject a refused permission with `NotAllowedError`. Chromium uses `InvalidStateError`, `NotSupportedError` and `AbortError` for platform failures, and `SecurityError` when the `midi` Permissions-Policy blocks the page. Chrome's own blog sample and some older builds use `SecurityError`. Site settings cannot fix a policy block, so a `SecurityError` goes to Details too. Ticket 35 makes the desktop polyfill reject bridge failures with `InvalidStateError`, never `NotAllowedError`.

Out of scope:
- The secure-context guard at the top of `connect()` and its `"Open Studio in Chrome on localhost or HTTPS…"` text, which maps to `midiBrowser`. D4 makes this `NotAllowedError` fix the plan's answer to POC_REPORT's "Studio copy" item. In the desktop app the guard fires only if the polyfill failed to install `requestMIDIAccess` (36 checks that it installs) or if a secure-context API is missing under `tauri://` (13 probes for that, 27 fixes it).
- `refreshMidiPorts()` (it requests `sysex: false` and swallows errors into an empty port list), the `"Web MIDI is unavailable in this browser…"` message, and port `open()` failures in either transport.
- `toast.tsx` and the i18n files. The mapping tests are 06.

**Blocked by:** None (can start immediately)

**Unblocks:** 06

**Parallel notes:** 06 pins this ticket's final strings, so land this one first. The browser transport and its tests are also edited by 09, 17 and 27 (polyfill option). The browser studio transport is also edited by 07, 18 and 29. These are separate hunks, so rebase.

## Acceptance criteria

- [x] Tests written first and seen failing, in `apps/studio/src/api/__tests__/browser-transport.test.ts` (override the `requestMIDIAccess` stub from the `browser()` helper so it rejects). `connect()` rejects with:
  - the exact permission text for `new DOMException("…", "NotAllowedError")`;
  - `"NotSupportedError: <text>"` for `new DOMException("<text>", "NotSupportedError")`, and the same for `SecurityError`;
  - exactly the string for a plain string reason such as `"CoreMIDI: client creation failed"`, with no permission text.
- [x] Tests in `apps/studio/src/api/__tests__/browser-studio-transport.test.ts` call `transport.command("connect", { port: "IAC Driver Bus 1", channel: 1 })` with `navigator` stubbed (`vi.stubGlobal`, undone in cleanup) so `requestMIDIAccess` rejects. `NotAllowedError` gives the permission text, and a `NotSupportedError` gives `"NotSupportedError: <text>"`.
- [x] `grep -rn "Allow MIDI permission in your browser" apps/studio/src` finds nothing, and both `.catch` callbacks call the shared helper
- [x] `pnpm test:studio`, `pnpm --filter @ep133/studio typecheck` and `pnpm lint:studio` pass from the repo root
- [x] One commit: `git show --stat HEAD` lists only files under `apps/studio/`, and `git show HEAD | grep -i tauri` prints nothing

## Open questions

- Site 2's permission text. This ticket specifies that site 2 reuses site 1's text, so a non-EP-133 port also gets the localized `midiPermission` toast (en and zh) and the Studio has one permission string. That changes the text web users see on that path. The alternative is to keep `"Allow MIDI permission in your browser to connect hardware."` on purpose. It would stay English-only under Details, and 06 would pin it as its own string. If you prefer that, change the second test and the grep check.

## Comments

Verified with `pnpm test:studio` (25 files, 114 tests), `pnpm --filter @ep133/studio typecheck`, `pnpm lint:studio`, and `grep -rn "Allow MIDI permission in your browser" apps/studio/src` (no matches). The new tests were seen failing before the fix, each against the old permission text, then passing. Site 2 took this ticket's default: it reuses site 1's permission text, and the old hardware-only string is gone. The code commit is the parent of the ticket commit, lists only files under `apps/studio/`, and `git show <code commit> | grep -i tauri` prints nothing.

