# 04: Correct PLAN.md with the deep-dive findings

**Status:** ready-for-agent

**Kind:** task · **Size:** S · **Wave:** 1 · **Plan refs:** D2, D3, D4, D5, D6, D7, D8, D9, Phase 0, Phase 1, Phase 2, Phase 3, Phase 4, Phase 5, Phase 7, R1, R4, R7, R8, R10, H3, Out of scope, Sources

**What to build:**

A doc-only edit of `apps/desktop/PLAN.md`, so that later tickets and readers are not misled. Only that file changes. Each item below corrects a fact or adds a missing fact. It does not change a decision, a phase's scope or the phase order. Edit the section named in each item, in the plan's existing style: short plain sentences, no line numbers in the text. Every code claim below was checked against this checkout. Where this ticket and the "Plan corrections found in the deep dive" list in `.scratch/desktop-app/README.md` differ, follow this ticket.

Sources. Where an item gives a link, add it to the section's text or to the plan's `## Sources` list. Where an item says "(unverified)", put that word in the plan text too. Do not state an unverified claim as fact.

D2:
1. The POC's input channel is `Channel<Vec<u8>>` (`midi_open_input` in `apps/desktop/src-tauri/src/main.rs`). `Vec<u8>` is `Serialize`, so it is sent as a JSON array, and the threshold that applies is `MAX_JSON_DIRECT_EXECUTE_THRESHOLD = 8192`, measured on the serialized string. The raw 1024 one that D2 cites does not apply. The conclusion stands: frames still take the `eval` path. Source: the `ipc/channel.rs` 2.13.0 link D2 already has.
2. The per-page figures are estimates. "About 4 ms on the device" is inferred in POC_REPORT.md, not measured. "Chrome = 4 ms + the 6 ms pause" assumes zero Chrome overhead. So the 1–1.6 ms is approximate. Say so; do not replace the numbers (20 records measured ones).

D3:
3. The polyfill fallback can only patch page scope. `crypto.randomUUID` (the `capture-backup` job in `apps/studio/src/api/ep133/worker.ts`) and OPFS `getDirectory`/`createWritable` (`apps/studio/src/api/ep133/capture-backup.ts`, imported by the Worker) run in the Worker, which initialization scripts do not reach. If either is withheld inside a module Worker, the polyfill option is out, and only the localhost option or a Studio change is left.
4. The localhost fallback serves the page from an `http://localhost:<port>` origin. It probably needs a capability with `remote.urls` before IPC works from it (unverified; the config reference documents `CapabilityRemote`). The port becomes part of the storage origin, so changing it later loses the OPFS checkpoints and localStorage. That is the R7 failure.

D4 and Phase 5a:
5. There is a second blanket permission message. The connect path in `apps/studio/src/api/browser-studio-transport.ts` turns any `requestMIDIAccess({ sysex: true })` failure into "Allow MIDI permission in your browser to connect hardware." D4's reasons and 5a name only `browser-transport.ts`. Name both.

D5:
6. The single-instance socket is `/tmp/<identifier with '.' and '-' replaced by '_'>_si.sock`. For the planned identifier that is `/tmp/io_github_diegorv_ep133_studio_si.sock`. Source: the `single-instance` `macos.rs` link D5 already has.
7. LaunchServices already deduplicates a relaunch from Finder or the Dock. So the single-instance check must use `open -n` or run the binary directly. Change Phase 1's acceptance "A second launch focuses the first window" to name `open -n`.
8. The "ignored frame" trace fires whenever the Worker's `receive` is unset (`scope.onmessage` in `worker.ts`). That covers gaps between exchanges inside a running job, not only "no job waiting". During an open exchange, two kinds of frame are dropped without any trace:
   - frames that do not match the pending request (`match_response` in `crates/koii-device/src/protocol.rs` returns `Ok(None)`, and `FileProtocol::receive` in `crates/koii-wasm/src/device.rs` passes it on);
   - a matching reply that arrives in the 2.5 s grace window after the deadline (`PendingRequest::receive` returns `None` while `grace` is set).

   A reply that arrives after the grace window has failed the request is traced, as D5 says. Add the same note to 5d: a counter in `scope.onmessage` does not see the dropped frames.

D6 and Phase 5c:
9. The save call sites. Both helpers live in `apps/studio/src/components/ui/download.ts`, and they have seven calls in five modules:
   - `PatternEditor.tsx`: MIDI and MusicXML;
   - `SongExportPanel.tsx`: MIDI and MusicXML;
   - `SamplesBackupAliasesPanel.tsx`: one sample WAV, through `downloadAsset(fetchSampleWav(...))`;
   - `sample-library-audio.ts`: one WAV, or a zip of several samples, through `downloadBlob`;
   - `browser-studio-transport.ts`: the backup zip, through `downloadBlob`.

   Nothing exports aliases, whatever the panel's name says. Replace "five call sites: patterns, songs, aliases, …".
10. Not every download waits for a device read. Pattern and song exports call `exportScore`, which runs in WASM only. Only the sample WAV, the multi-sample zip and the backup read the device. Keep the picker-first decision.
11. A fact about picker-first, with no decision attached: `showSaveFilePicker` creates or empties the chosen file before it resolves ([WICG File System Access](https://wicg.github.io/file-system-access/)). So a backup that fails or is cancelled after the pick leaves a 0-byte file, or destroys the older backup the user chose to overwrite. Add this to D6's reasons and to R10's impact. 16 makes the decision.
12. `downloadAsset` takes a `Promise<BinaryAsset>`, so the device job has already started when the helper runs. Picker-first therefore needs the helper to take a function that starts the job. Add this to 5c.
13. R10's `<a download>` fallback brings back the false "backup complete". Today `protectSavedBackup` runs right after `downloadBlob`, so the backup is marked saved before anything is known to be written. Add this to R10.
14. `coremidi`'s `Client::new_with_notifications` uses `MIDIClientCreateWithBlock`. Apple documents that this block is called on an arbitrary thread ([MIDIClientCreateWithBlock](https://developer.apple.com/documentation/coremidi/midiclientcreatewithblock(_:_:_:))), so the callback must only signal the debounce. Add that a dedicated thread running a run loop, started before the Tauri builder, also meets the run-loop requirement. Present it as an option next to the main thread, without choosing between them.
15. The poll leaks clients. `midi_ports` calls `MidiInput::new` and `MidiOutput::new` on every call, and `coremidi` 0.9.2 (the version in `apps/desktop/src-tauri/Cargo.lock`) has no active `Drop` for `Client`: the dispose call is commented out ([`client.rs`](https://docs.rs/crate/coremidi/0.9.2/source/src/client.rs)). So the two clients each poll makes are never disposed. Replace "creates two new CoreMIDI clients every second" with this.

D7:
16. Both clocks count the same ticks. WebKit's `performance.now()` is `MonotonicTime::now()` minus the time origin, and on Darwin that is `mach_absolute_time` ([`Performance.cpp`](https://github.com/WebKit/WebKit/blob/main/Source/WebCore/page/Performance.cpp), [`CurrentTime.cpp`](https://github.com/WebKit/WebKit/blob/main/Source/WTF/wtf/CurrentTime.cpp)). Rust's `Instant` on Darwin uses `CLOCK_UPTIME_RAW` ([`Instant`](https://doc.rust-lang.org/std/time/struct.Instant.html)), which `man clock_gettime` defines as identical to `mach_absolute_time`. Neither clock advances during sleep, so the offset between them is constant.
17. WKWebView coarsens `performance.now()` to 1 ms (`Performance::timeResolution`, which returns 1 ms unless the page is cross-origin isolated). The Studio sets no COOP/COEP headers, so it is not isolated. A round-trip offset estimate is therefore accurate to about 1 ms at best, and each refresh can move the offset, and with it note timing, by up to about 1 ms. State this as a fact. Do not change "refreshed periodically" or the estimator: that is 46's decision.
18. Today's epoch mapping makes notes collapse after a sleep, not just skew. The polyfill's `pump` sends `atMs = performance.timeOrigin + timestamp`, and `midi_send` compares it with `epoch_ms()` (`SystemTime`). After a sleep, `performance.now()` has not advanced but the wall clock has. So every scheduled note is already past due in Rust and is sent at once on the immediate path. NTP adjustments still only skew.

D8, Phase 2 and Phase 4:
19. There is no port diff in Rust. `midi_ports` only enumerates ports. The diff and the `statechange` events are in `refresh()` in `apps/desktop/src-tauri/polyfill.js`, and they belong to the TS factory, tested with vitest. Remove "port diff" from D8's Rust bridge row and from Phase 2's Rust scope. Phase 4's verification "a port-diff unit test" becomes a vitest test in `apps/desktop`. Phase 4's Rust scope keeps re-enumerating and debouncing, as it already says.

D9:
20. The hardened runtime is on by default. `MacConfig` defaults `hardened_runtime` to `true` ([tauri-utils `config.rs`](https://github.com/tauri-apps/tauri/blob/tauri-v2.13.0/crates/tauri-utils/src/config.rs)). The bundler then passes `--options runtime` for any identity, ad-hoc `-` included ([tauri-macos-sign `keychain.rs`](https://github.com/tauri-apps/tauri/blob/tauri-v2.13.0/crates/tauri-macos-sign/src/keychain.rs)). So the microphone needs the `com.apple.security.device.audio-input` entitlement, or the hardened runtime must be turned off. Add both options to D9's scope and say the choice is made with the Phase 1 signing work. Do not choose one.

Phase 0:
21. The probe needs its own output channel. Under `tauri://` there is no `/__ep133-debug-log` endpoint: `ep133DebugLogPlugin` in `apps/studio/vite.config.ts` registers it in `configureServer` only. The Studio's debug log is also off there. So the POC polyfill's `log()` lines are lost, and the probe has to write its results through a temporary Rust command.
22. Probe item 2 checks `crypto.randomUUID` and OPFS (`getDirectory` and `createWritable`) both on the page and inside a module Worker (see item 3).
23. Phase 0 acceptance: the polyfill fallback is ruled out if any Worker-scope API is withheld.
24. Phase 0's release build already needs two settings that Phase 1's scope lists: `bundle.targets: ["app"]` (the default `"all"` also builds a DMG) and `.disable_drag_drop_handler()` (probe item 2 tests a Finder drop with the handler off). Say that Phase 0 needs both. Leave them in Phase 1's list too.

Phase 1:
25. Identifier and storage: an unbundled dev binary (`tauri dev`, `cargo run`) probably does not share WebKit storage with the `.app`, so OPFS checkpoints made in dev will not show up in release (unverified). Add this to the identifier bullet and to R7.
26. Logging: Phase 1 scope ("A Rust appender writes to `~/Library/Logs/<identifier>/`") and Phase 2's Rust scope ("An appender for the log file") describe the same component. Make Phase 2 refer to Phase 1's appender so it is built once. Do not name a library (25 chooses).

Phase 2:
27. Build order: Tauri 2.13's `prepare_pending_webview` builds a new script list, pushes `__TAURI_INTERNALS__` and the IPC scripts first, and then appends the user's initialization scripts ([`manager/webview.rs`](https://github.com/tauri-apps/tauri/blob/tauri-v2.13.0/crates/tauri/src/manager/webview.rs)). Replace "Check that Tauri's internal script runs before user initialization scripts" with that fact. Keep the runtime check and the `withGlobalTauri: true` fallback sentence; 36 removes the fallback once it is confirmed.
28. The `build.rs` guard only improves the error message, because `include_str!` already fails the compile when the file is missing.
29. Error mapping. Add these from the [Web MIDI spec](https://webaudio.github.io/web-midi-api/):
    - `open()` on a disconnected port does not reject; its `connection` goes to `"pending"`;
    - `open()` on a port that is unavailable (in use) rejects with `NotAllowedError`;
    - a failure of the underlying system in `requestMIDIAccess` rejects with `InvalidStateError`.
30. Honouring `sysex: false` needs per-access ports. In the POC every access shares one module-level `ports` map. The Studio first calls `requestMIDIAccess({ sysex: false })` (`refreshMidiPorts` in `browser-studio-transport.ts`) and then `{ sysex: true }` to connect. A check on the shared port objects would therefore break connect. Per-access port objects over a shared native connection are needed.
31. "Reopen a port that comes back" is spec conformance only. The Studio has no auto-reconnect: `browser-transport.ts` closes both ports on a disconnect `statechange`, and a reconnect goes through a new `requestMIDIAccess` that matches ports by name.
32. Acceptance: the offset estimator ("the round trip with the lowest delay") is tested with vitest, because the round-trip samples exist only on the page. `cargo test` covers the monotonic mapping. Move the item between the two lists.
33. Phase 7 gate input. The POC cannot decide the gate:
    - `Lateness` keeps only `count`, `total_us` and `max_us`;
    - `midi_stats` resets it with `mem::take` on every call, which the polyfill makes every 5 s;
    - `run_scheduler` takes `now` at the top of the loop, before the send;
    - `midi_send` never records sends that take the immediate path with a deadline already past.

    So no p50 or p99 exists today. Say that the Phase 2 histogram is new work. It must also record those late immediate-path sends, and keep a per-session total next to the 5 s window, or the p50, p99 and max that Phase 2 asks for cannot be produced.

Phase 3:
34. The WASM build script is `apps/studio/scripts/build-wasm.mjs`, not `scripts/build-wasm.mjs`. The Studio's own `build` script already runs `build:wasm`, `tsc -b` and `vite build`, so "build the WASM and the Studio once" is a single command.

Phase 4 and R4:
35. "Replug: the device reconnects without restarting the app" means the user runs Auto-connect again from the connection menu (`ConnectionMenu.tsx`). The Studio does not reconnect by itself.
36. "No new CoreMIDI client is created while the device stays plugged in" can only hold for listing ports. Each open creates a client (`midi_open_input` and `midi_open_output` call `MidiInput::new` or `MidiOutput::new`, and midir's `connect` consumes it).
37. R4's impact is narrower. The Studio matches ports by name on every connect (the `EP133` name test in `browser-transport.ts`, and the `portArg` match in `browser-studio-transport.ts`). Ids that change across a replug only affect the polyfill's automatic reopen and port objects held from before the replug.

Phase 5b:
38. No page-to-Worker start-up message exists today. `PageMessage` in `apps/studio/src/api/ep133/messages.ts` is `run`, `frame` or `cancel`, so 5b needs a new variant. The Vite debug route refuses requests without `Sec-Fetch-Site: same-origin`, and it exists only in the dev server.

Phase 7:
39. Porting `Control::wait_until` is not a straight copy. The POC queue is one heap that `midi_send`, the `clear` path and `midi_close_output` change under the same mutex. After releasing the lock to spin, the scheduler must re-lock, peek again, and pop only if the head is still due.
40. After a spin to the deadline, lateness measured at the send call is near zero by construction, so the A/B against Chrome is the real check. Add this as a note. Keep the "p99 lateness under 1 ms" criterion.

R1 and R8:
41. R1: the polyfill fallback retires R1 only if the Worker-scope APIs pass too (item 3).
42. R8: the gap is 8–14%, not 5–14% (POC_REPORT.md: −14% read, −10% read-back, −8% upload). H3 reads one sample, so it does not cover the upload path.

H3:
43. For a sync command, step 6 (arrival of `midi_send`) and step 7 (command start) are the same main-thread moment, because Tauri dispatches the command in the URL-scheme callback (`ipc/protocol.rs`; unverified unless you cite the 2.13.0 source). `#[tauri::command(async)]` moves the execution, not that hop. Steps 3–5 are taken from `performance.now()`, which is coarsened to 1 ms, so they need averaging over many pages. The Worker taps (steps 4 and 5) need a throwaway Studio patch outside `apps/desktop`, run against the dev server.

Out of scope:
44. The `readPad` bug is tracked by ticket 59 (`.scratch/desktop-app/issues/59-studio-readpad-selected-pad.md`). Replace "is tracked separately" with a sentence that links it, with a path relative to the plan: `[59](../../.scratch/desktop-app/issues/59-studio-readpad-selected-pad.md)`.

Not in this ticket, because each one is a decision another ticket owns. Leave the plan's current text:
- The D7 re-estimate policy and the estimator method: 46.
- The logging library (tauri-plugin-log or a custom appender): 25.
- Logging port ids on each transition instead of on every poll: 32.
- The D9 choice between the entitlement and turning the hardened runtime off: 24.
- Removing the `withGlobalTauri: true` fallback branch: 36.
- The D6/R10 backup flow: 16.
- Measured D2/R8 figures and the H3 upload-path run: 20.
- Whether to keep automatic reopen: 49.
- The phase order, and Phase 3's "before the workflow is merged": see the open question.

**Blocked by:** None (can start immediately)

**Unblocks:** 16, 20, 24, 46

**Parallel notes:** 16 (D6/R10), 20 (D2/R8/H3 figures), 24 (D9) and 46 (D7) are blocked on this ticket, so they edit the plan after it and do not revert its text. 25 and 32 also edit the Phase 1 and Phase 2 logging bullets with no direct edge; they sit in waves 3 and 4, so they land after this in practice. No other wave-1 ticket edits PLAN.md.

## Acceptance criteria

- [x] The commit's `git show --stat` lists only `apps/desktop/PLAN.md` (plus this ticket file, if its status is updated)
- [x] D2: items 1–2 applied
- [x] D3, R1 and R7: items 3, 4, 25 and 41 applied
- [x] D4 and 5a: item 5 applied
- [x] D5, Phase 1 acceptance and 5d: items 6–8 applied
- [x] D6, 5c and R10: items 9–15 applied
- [x] D7: items 16–18 applied, and "refreshed periodically" is still there
- [x] D8, Phase 2 and Phase 4: item 19 applied. `grep -n "port diff" apps/desktop/PLAN.md` finds no Rust-side port diff
- [x] D9: item 20 applied, naming both options without choosing
- [x] Phase 0: items 21–24 applied
- [x] Phase 1 and Phase 2: items 26–33 applied
- [x] Phase 3: `grep -n "build-wasm.mjs" apps/desktop/PLAN.md` shows only `apps/studio/scripts/build-wasm.mjs` (item 34)
- [x] Phase 4 and R4: items 35–37 applied
- [x] 5b: item 38 applied
- [x] Phase 7: items 39–40 applied, and the p99 criterion is unchanged
- [x] R8: `grep -n "5–14" apps/desktop/PLAN.md` finds nothing (item 42)
- [x] H3: item 43 applied
- [x] Out of scope: `grep -n "tracked separately" apps/desktop/PLAN.md` finds nothing, and `grep -n "59-studio-readpad-selected-pad.md" apps/desktop/PLAN.md` finds the link (item 44)
- [x] Each linked source in this ticket appears in the plan, and every claim marked "(unverified)" here is marked the same way there
- [x] No decision or phase order changed: "Phases run in order" and the items under "Not in this ticket" read as before

## Open questions

- Plan order: may PLAN.md say that the tickets' Blocked-by graph sets the order, and that phases only group scope and acceptance? The tickets already depart from "Phases run in order": 5a–5d (05–09) are in waves 1 and 2, and CI (02) and the H3 instrumentation (10) are in wave 1. If yes, add that sentence under "## Phases". Also reword Phase 3's acceptance, because 02 merges the workflow in wave 1 and the broken-test check (42) runs later. If there is no answer, leave both as they are.

## Comments

All 44 items were placed in the sections the ticket names. The listed grep checks pass, every ticket URL appears in the plan, and items 4, 25 and 43 keep their unverified marking. The "Not in this ticket" decisions and "Phases run in order" are unchanged.
