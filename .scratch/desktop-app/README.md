# Desktop app tickets

Tickets that implement [apps/desktop/PLAN.md](../../apps/desktop/PLAN.md), the macOS desktop app built
from the Tauri POC ([POC_REPORT.md](../../apps/desktop/POC_REPORT.md)). One file per ticket in
[`issues/`](issues/). Each ticket's `Blocked by` list is the source of truth; this page is an overview.

62 tickets: 48 for an agent and 14 for a human (marked **H**: hardware
runs on the EP-133 or a decision only the author can make). A ticket whose work has landed has
`Status: done`.

## Waves

A ticket is in wave N when all its blockers are in earlier waves. Tickets in the same wave can run in
parallel; the notes name the ones that edit the same modules and should be merged one at a time.

| Wave | Tickets (← blocked by) | Notes |
|---|---|---|
| 1 | [01](issues/01-desktop-package-release-config.md) Desktop package in the workspace and a one-command release .app build<br>[02](issues/02-ci-baseline-workflow.md) CI baseline: desktop workflow with Studio and Rust tests<br>[03](issues/03-hardware-checklist-doc.md) HARDWARE_CHECKLIST.md with the D8 items, the deep-dive additions and a results table<br>[04](issues/04-plan-corrections.md) Correct PLAN.md with the deep-dive findings<br>[05](issues/05-studio-connect-error-copy.md) 5a: show the permission message only for NotAllowedError, and the real error otherwise<br>[07](issues/07-studio-debug-log-runtime-sink.md) 5b: debug log decided at runtime, with a host sink<br>[08](issues/08-studio-save-as-exports.md) 5c: save helper that can use the picker, wired into pattern and song exports<br>[09](issues/09-studio-unexpected-frame-counter.md) 5d: count unexpected frames in the Worker and report them to the transport<br>[10](issues/10-h3-instrumentation.md) Spike H3: per-page timestamp taps and a join script (throwaway branch)<br>[59](issues/59-studio-readpad-selected-pad.md) readPad builds its status from the first pad of the group, not the requested pad | No blockers. These are the desktop package and release build, the CI baseline, two docs, the generic Studio work (5a copy, 5b sink, the 5c helper with exports, the 5d counter), the throwaway H3 instrumentation, and the readPad fix (59), which sits outside the plan and has no edges. The Studio tickets 05, 07, 08 and 09 share the browser transport, browser studio transport and Worker files, so expect rebases rather than blocks. |
| 2 | [06](issues/06-studio-toast-mapping-tests.md) 5a: tests for the toast substring mapping ← 05<br>[11](issues/11-desktop-identity-dev-loop.md) Final name and permanent identifier, one-command dev loop, README ← 01<br>[12](issues/12-app-icon.md) Real app icon set from tauri icon ← 01<br>[13](issues/13-prod-build-probe.md) Phase 0 spike: probe the release .app and choose the D3 outcome ← 01<br>[14](issues/14-ci-tauri-build-job.md) CI: unsigned tauri build job that builds the Studio once ← 01, 02<br>[15](issues/15-webmidi-factory-scaffold.md) Desktop TS/Vitest scaffold and the createWebMidi factory with POC parity ← 01, 02<br>[16](issues/16-backup-save-flow-decision.md) Decide R10: picker-first or save-after-capture for backups (ADR) ← 04<br>[17](issues/17-studio-worker-debug-flag.md) 5b: tell the Worker at start-up whether logging is on ← 07, 09<br>[18](issues/18-studio-sample-save-as.md) 5c: Save as for one sample WAV and the multi-sample zip ← 08<br>[19](issues/19-h2-two-clients-spike.md) **H** Spike H2: the desktop app and Chrome on one EP-133 ← 09<br>[20](issues/20-h3-hardware-run.md) **H** Spike H3 run: attribute the per-page overhead and decide Phase 6 ← 03, 04, 10 | 06 tests the strings 05 settles. Identity and the dev loop, the icon, the Phase 0 probe, the CI tauri build job, the factory with its scaffold, the R10 ADR (human), the 5b Worker flag, sample Save as, and the human spikes H2 (19) and H3 (20). 14 and 15 both edit the CI workflow, and 11 and 12 edit the same Tauri config; merge those one at a time. 17 builds on both 07 and 09 in `worker.ts`. |
| 3 | [21](issues/21-bridge-core-split.md) Move the scheduler and clock mapping into a bridge-core with no Tauri or midir dependency ← 11<br>[22](issues/22-coremidi-enumerator-leak.md) Stop leaking CoreMIDI clients when listing ports; count client creations ← 11<br>[23](issues/23-single-instance.md) Single-instance plugin that focuses the existing window ← 11<br>[24](issues/24-mic-permission-signing.md) Microphone usage description, audio-input entitlement, ad-hoc signing and the devtools decision ← 04, 11<br>[25](issues/25-production-log-plugin.md) Production log file through tauri-plugin-log, with a log path for page lines ← 11<br>[26](issues/26-prod-build-human-checks.md) **H** Phase 0 human checks: Finder drop, blob download and Auto-connect without a device ← 03, 13<br>[27](issues/27-d3-fallback.md) Gated: the D3 secure-context fallback, re-probed until every item passes ← 06, 13<br>[28](issues/28-webmidi-per-access-ports.md) Per-access ports and honouring sysex:false ← 15<br>[29](issues/29-studio-backup-protect-after-write.md) 5c: protect a backup only after its file is written ← 08, 16, 18<br>[30](issues/30-unexpected-frames-warning-ui.md) Gated: the 5d warning with H2's threshold, or a connect-screen note ← 09, 19<br>[42](issues/42-ci-red-check.md) **H** Prove that CI goes red on a broken polyfill test ← 15<br>[61](issues/61-wasm-dropped-frames-proposal.md) Gated: propose counting the frames the WASM receive path drops ← 19 | The Rust tickets 21–25 all edit the Rust entry module and Cargo files. They can run in parallel, but merge one at a time, and keep single-instance as the first plugin. 27 is gated on the probe; a ticket closed as not needed counts as satisfied. 26 is a human check without the device. 29 and 30 share `notifications.ts`, `device-store.ts` and the browser studio transport. 42 needs only 15's test step and the author to push. 61 turns H2's note into a proposal and runs beside 30. |
| 4 | [32](issues/32-poc-polyfill-log-and-port-ids.md) POC polyfill logs to the file; port transitions logged with ids ← 25<br>[33](issues/33-lateness-histogram-qos.md) Lateness histogram in bridge-core, logged from Rust ← 21, 25<br>[34](issues/34-coremidi-notification-logger.md) R3 step: a CoreMIDI notification client that only logs ← 22, 25<br>[35](issues/35-webmidi-errors-implicit-open-pending.md) Web MIDI conformance: DOMExceptions, implicit open on send, pending state ← 28<br>[36](issues/36-polyfill-build-pipeline.md) Build the TS polyfill into an embedded IIFE, retire the POC polyfill, keep CI green ← 14, 15, 25, 27<br>[38](issues/38-coexistence-acceptance-run.md) **H** Phase 5 Chrome coexistence check: the warning appears ← 03, 11, 30<br>[39](issues/39-vanished-port-cleanup.md) Close connections and drop queued sends for ports that disappear ← 21, 22<br>[58](issues/58-scheduler-qos-toggle.md) Scheduler thread at USER_INTERACTIVE QoS, with a skip toggle for the before/after run ← 11, 25<br>[60](issues/60-studio-webmidi-contract-test.md) Studio Web MIDI contract test against the factory (R6) ← 28 | 36 is the polyfill pipeline and the hub for the rest of Phase 2. 33 (histogram) and 39 (cleanup) share bridge-core. 33, 34 and 58 all add to `.setup()`, and 58 owns the scheduler spawn closure. 32 edits the POC polyfill that 36 deletes. 60 is the Studio contract test against 28's factory. 38 is a human run. |
| 5 | [31](issues/31-gated-throughput-fix.md) Gated: the Phase 6 throughput fix inside the desktop app ← 15, 20, 21, 36<br>[40](issues/40-phase1-hardware-run.md) **H** Phase 1 hardware acceptance run ← 03, 23, 24, 26, 27, 32<br>[41](issues/41-r3-hardware-run.md) **H** R3 run: do CoreMIDI notifications arrive next to midir? ← 03, 34<br>[43](issues/43-polyfill-smoke-run.md) **H** Hardware smoke: the POC's five criteria on the TS polyfill ← 03, 21, 36<br>[44](issues/44-desktop-debug-sink.md) The desktop bootstrap supplies the Studio debug sink ← 07, 17, 36<br>[45](issues/45-desktop-save-picker-shim.md) Desktop Save as: dialog and fs plugins plus a showSaveFilePicker shim ← 08, 36<br>[46](issues/46-monotonic-clock-offset.md) Replace epoch timestamps with a monotonic clock offset (bridge and polyfill) ← 04, 21, 36<br>[49](issues/49-reopen-returning-port.md) Reopen a port that comes back after a replug ← 35 | 31 is gated on H3 (20) and builds on 36's factory wiring; it and 46 both edit `midi_send`, so merge them one at a time. The human runs 40 and 41 share one session (Phase 1 acceptance and R3), and 43 can join it. 44 and 45 share 36's bootstrap entry. 49 builds on 35's pending state in the same factory modules. |
| 6 | [37](issues/37-throughput-remeasure.md) **H** Re-measure throughput after the Phase 6 fix ← 31<br>[47](issues/47-polyfill-port-push.md) Gated: the factory consumes pushed port lists (the Phase 4 port-diff test) ← 15, 41<br>[48](issues/48-rust-port-watcher.md) Gated: a Rust port watcher that debounces notifications and pushes the port list ← 22, 41<br>[50](issues/50-send-failure-reporting.md) Report Rust send failures per port and mark the port disconnected ← 35, 46<br>[51](issues/51-save-as-hardware-run.md) **H** Phase 5 Save-as run in Chrome and in the desktop app ← 03, 18, 29, 44, 45<br>[52](issues/52-timing-run-phase7-gate.md) **H** Phase 2 timing run: lateness before and after QoS, Chrome A/B, and the Phase 7 gate ← 33, 43, 46, 58<br>[62](issues/62-match-returning-port-by-name.md) Gated: match a returning port by name when its id changes across a replug ← 41, 49 | 41 gates 47, 48 and 62 (R3 go/no-go). 47, 50 and 62 edit the same factory port and queue modules, so merge them one at a time. 37 only runs if 31 made a fix. 51 is the Save-as run. 52 is the human timing run that gates Phase 7. |
| 7 | [53](issues/53-remove-port-poll.md) Gated: switch to the pushed port source and remove the one-second poll ← 36, 41, 47, 48<br>[54](issues/54-phase2-robustness-run.md) **H** Phase 2 robustness run: send failures, hidden window, sleep/wake, 30 minutes, release throughput ← 03, 24, 33, 37, 43, 44, 50, 58<br>[55](issues/55-gated-scheduler-spin.md) Gated: spin for the last 2 ms before each deadline ← 50, 52 | 53 removes the poll (gated on R3). 54 is the Phase 2 robustness run (human). 55 is the spin, gated on 52; it rewrites the drain loop that 50 makes report failures. |
| 8 | [56](issues/56-spin-hardware-acceptance.md) **H** Phase 7 hardware acceptance for the spin ← 55<br>[57](issues/57-h1-hardware-run.md) **H** Spike H1 and Phase 4 hardware acceptance: unplug and replug ← 03, 39, 44, 50, 53 | 56 is the spin's acceptance run, closed if 55 never triggered. 57 is H1 and the Phase 4 acceptance; it runs against the improved poll if 53 was closed. |

## Dependency graph

Rounded nodes are `ready-for-human`.

```mermaid
flowchart LR
  01["01 Desktop package in the workspace and a one-co..."]
  02["02 CI baseline: desktop workflow with Studio and..."]
  03["03 HARDWARE_CHECKLIST.md with the D8 items, the ..."]
  04["04 Correct PLAN.md with the deep-dive findings"]
  05["05 5a: show the permission message only for NotA..."]
  06["06 5a: tests for the toast substring mapping"]
  07["07 5b: debug log decided at runtime, with a host..."]
  08["08 5c: save helper that can use the picker, wire..."]
  09["09 5d: count unexpected frames in the Worker and..."]
  10["10 Spike H3: per-page timestamp taps and a join ..."]
  11["11 Final name and permanent identifier, one-comm..."]
  12["12 Real app icon set from tauri icon"]
  13["13 Phase 0 spike: probe the release .app and cho..."]
  14["14 CI: unsigned tauri build job that builds the ..."]
  15["15 Desktop TS/Vitest scaffold and the createWebM..."]
  16["16 Decide R10: picker-first or save-after-captur..."]
  17["17 5b: tell the Worker at start-up whether loggi..."]
  18["18 5c: Save as for one sample WAV and the multi-..."]
  19(["19 Spike H2: the desktop app and Chrome on one E..."])
  20(["20 Spike H3 run: attribute the per-page overhead..."])
  21["21 Move the scheduler and clock mapping into a b..."]
  22["22 Stop leaking CoreMIDI clients when listing po..."]
  23["23 Single-instance plugin that focuses the exist..."]
  24["24 Microphone usage description, audio-input ent..."]
  25["25 Production log file through tauri-plugin-log,..."]
  26(["26 Phase 0 human checks: Finder drop, blob downl..."])
  27["27 Gated: the D3 secure-context fallback, re-pro..."]
  28["28 Per-access ports and honouring sysex:false"]
  29["29 5c: protect a backup only after its file is w..."]
  30["30 Gated: the 5d warning with H2's threshold, or..."]
  31["31 Gated: the Phase 6 throughput fix inside the ..."]
  32["32 POC polyfill logs to the file; port transitio..."]
  33["33 Lateness histogram in bridge-core, logged fro..."]
  34["34 R3 step: a CoreMIDI notification client that ..."]
  35["35 Web MIDI conformance: DOMExceptions, implicit..."]
  36["36 Build the TS polyfill into an embedded IIFE, ..."]
  37(["37 Re-measure throughput after the Phase 6 fix"])
  38(["38 Phase 5 Chrome coexistence check: the warning..."])
  39["39 Close connections and drop queued sends for p..."]
  40(["40 Phase 1 hardware acceptance run"])
  41(["41 R3 run: do CoreMIDI notifications arrive next..."])
  42(["42 Prove that CI goes red on a broken polyfill test"])
  43(["43 Hardware smoke: the POC's five criteria on th..."])
  44["44 The desktop bootstrap supplies the Studio deb..."]
  45["45 Desktop Save as: dialog and fs plugins plus a..."]
  46["46 Replace epoch timestamps with a monotonic clo..."]
  47["47 Gated: the factory consumes pushed port lists..."]
  48["48 Gated: a Rust port watcher that debounces not..."]
  49["49 Reopen a port that comes back after a replug"]
  50["50 Report Rust send failures per port and mark t..."]
  51(["51 Phase 5 Save-as run in Chrome and in the desk..."])
  52(["52 Phase 2 timing run: lateness before and after..."])
  53["53 Gated: switch to the pushed port source and r..."]
  54(["54 Phase 2 robustness run: send failures, hidden..."])
  55["55 Gated: spin for the last 2 ms before each dea..."]
  56(["56 Phase 7 hardware acceptance for the spin"])
  57(["57 Spike H1 and Phase 4 hardware acceptance: unp..."])
  58["58 Scheduler thread at USER_INTERACTIVE QoS, wit..."]
  59["59 readPad builds its status from the first pad ..."]
  60["60 Studio Web MIDI contract test against the fac..."]
  61["61 Gated: propose counting the frames the WASM r..."]
  62["62 Gated: match a returning port by name when it..."]
  05 --> 06
  01 --> 11
  01 --> 12
  01 --> 13
  01 --> 14
  02 --> 14
  01 --> 15
  02 --> 15
  04 --> 16
  07 --> 17
  09 --> 17
  08 --> 18
  09 --> 19
  03 --> 20
  04 --> 20
  10 --> 20
  11 --> 21
  11 --> 22
  11 --> 23
  04 --> 24
  11 --> 24
  11 --> 25
  03 --> 26
  13 --> 26
  06 --> 27
  13 --> 27
  15 --> 28
  08 --> 29
  16 --> 29
  18 --> 29
  09 --> 30
  19 --> 30
  15 --> 31
  20 --> 31
  21 --> 31
  36 --> 31
  25 --> 32
  21 --> 33
  25 --> 33
  22 --> 34
  25 --> 34
  28 --> 35
  14 --> 36
  15 --> 36
  25 --> 36
  27 --> 36
  31 --> 37
  03 --> 38
  11 --> 38
  30 --> 38
  21 --> 39
  22 --> 39
  03 --> 40
  23 --> 40
  24 --> 40
  26 --> 40
  27 --> 40
  32 --> 40
  03 --> 41
  34 --> 41
  15 --> 42
  03 --> 43
  21 --> 43
  36 --> 43
  07 --> 44
  17 --> 44
  36 --> 44
  08 --> 45
  36 --> 45
  04 --> 46
  21 --> 46
  36 --> 46
  15 --> 47
  41 --> 47
  22 --> 48
  41 --> 48
  35 --> 49
  35 --> 50
  46 --> 50
  03 --> 51
  18 --> 51
  29 --> 51
  44 --> 51
  45 --> 51
  33 --> 52
  43 --> 52
  46 --> 52
  58 --> 52
  36 --> 53
  41 --> 53
  47 --> 53
  48 --> 53
  03 --> 54
  24 --> 54
  33 --> 54
  37 --> 54
  43 --> 54
  44 --> 54
  50 --> 54
  58 --> 54
  50 --> 55
  52 --> 55
  55 --> 56
  03 --> 57
  39 --> 57
  44 --> 57
  50 --> 57
  53 --> 57
  11 --> 58
  25 --> 58
  28 --> 60
  19 --> 61
  41 --> 62
  49 --> 62
```

## Plan corrections found in the deep dive

Ticket [04](issues/04-plan-corrections.md) applies these to PLAN.md.

- D8, Phase 2 Rust scope and Phase 4 verification (wrong): the plan says to split a Rust 'port diff' out of main.rs and to test it in Rust. No such diff exists in Rust: main.rs midi_ports (lines 93-108) only enumerates ports. The diff and statechange logic live in polyfill.js refresh() (lines 189-225). It belongs in the TS factory and is tested with vitest.
- R8 (wrong): the plan gives a '5–14%' gap. POC_REPORT.md:123-125 gives -14% (read), -10% (read-back) and -8% (upload), and no 5% figure appears anywhere, so the range is 8–14%. H3 also reads a sample only, so the -8% upload path (WASM step.delay_ms, write-only hops) is not covered by H3.
- D6 'every download waits for a device read' (wrong): pattern and song exports run in WASM only (browser-studio-transport.ts:2048-2068, exportScore). Only the sample WAV, the multi-sample zip and the backup read the device. The 'five call sites including aliases' is also partly wrong: nothing exports aliases. There are 7 click sites in 5 modules.
- Phase 7 gate input (wrong): the POC does not record enough to decide the gate. Lateness keeps only count/total/max (main.rs ~44-58), and midi_stats calls mem::take every 5 s, so no p50 or p99 exists. Lateness is taken at the top of the loop rather than at the send, and immediate-path sends that are already late are never recorded. The histogram has to be new work, with a cumulative series and a late-on-arrival series.
- D2 channel threshold (partly): the Channel<Vec<u8>> in the POC (main.rs:118) is serialised to JSON, so the relevant constant is MAX_JSON_DIRECT_EXECUTE_THRESHOLD = 8192, not the raw 1024 that D2 cites. The conclusion still holds: frames take the eval path.
- D7 clock offset (partly): WebKit performance.now() and Rust Instant (CLOCK_UPTIME_RAW) are both mach_absolute_time, so the offset is constant and both clocks pause during sleep. 'Refreshed periodically' would step note timing by up to about 1 ms. Re-estimate only when a send round trip contradicts the offset (46); a refresh on wake or visibility would find the same offset. Today's epoch mapping (polyfill.js:113, main.rs epoch_ms) makes every note fire at once after a sleep, which is worse than 'skew'. WKWebView coarsens performance.now() to 1 ms, so the estimate should intersect per-sample bounds rather than take the single minimum-RTT sample.
- Phase 2 acceptance 'cargo test covers the offset estimate' (partly): the round-trip samples t0 and t1 exist only on the page, so the estimator is tested with vitest. cargo test covers the monotonic mapping.
- Phase 3 (partly): the WASM build script is apps/studio/scripts/build-wasm.mjs, not scripts/build-wasm.mjs. A single Studio build already covers WASM, tsc and vite. Nothing forces CI to come after Phase 2, and a minimal workflow can land right away.
- D3 polyfill fallback (partly): it only works in page scope. crypto.randomUUID (worker.ts:442) and OPFS createWritable (capture-backup.ts, imported by the Worker) run in Worker scope, which initialization scripts do not reach. Phase 0 must probe both inside a module Worker. If either is withheld, only the localhost option or a Studio change is left.
- D3 localhost fallback (partly, unverified against the docs): the page gets a remote origin, which probably needs a capability with remote.urls for IPC. The port becomes part of the storage origin, so changing it later loses the OPFS checkpoints, the same failure as R7.
- Phase 0 (partly): bundle.targets ['app'] must already be set in Phase 0, or the default 'all' also builds a DMG. The probe also needs an output channel (a temporary Rust command), because under tauri:// there is no Vite log endpoint and the Studio log is off. The drag-drop switch it probes effectively lands in Phase 0.
- D9 ad-hoc signing (partly): tauri-utils MacConfig defaults hardened_runtime to true. Third-party reports say ad-hoc signing then applies --options runtime, and the mic is denied without the com.apple.security.device.audio-input entitlement. Not checked in the tauri-bundler source. D9 mentions only NSMicrophoneUsageDescription.
- D5 single-instance (partly): the socket is /tmp/<identifier with '.' and '-' replaced by '_'>_si.sock, not '<identifier>_si.sock'. A Finder or Dock relaunch is already deduplicated by LaunchServices, so the acceptance must use `open -n` or a direct binary run. A dev build exits silently (status 0) while the release app runs.
- Identifier and storage (partly, unverified): an unbundled `cargo run`/dev binary probably does not share WebKit storage with the .app, so OPFS checkpoints made in dev will not show up in release.
- Phase 1 + Phase 2 logging (partly): the plan builds a custom Rust appender twice. tauri-plugin-log already writes to ~/Library/Logs/<identifier> (LogDir) and supports max_file_size and rotation, so decide once in Phase 1. 'Log port ids on every poll' would flood the file at one line a second; log each transition instead.
- Phase 2 build order (partly): Tauri 2.13's manager/webview.rs (L163-230) injects __TAURI_INTERNALS__ before user initialization scripts, so withGlobalTauri:false is safe and the fallback branch is not needed. The build.rs guard only improves the error message, because include_str! already fails when the file is missing.
- Phase 2 'Honour sysex:false' (partly): the POC's port objects are shared by every access. The Studio first makes a sysex:false access (getState) and then a sysex:true one on the same ports. A naive check would therefore break connect, and per-access ports over a ref-counted native connection are required.
- Phase 2 error mapping (partly): per the spec, open() on a disconnected port does not reject (it goes to 'pending'), an unavailable port's open() rejects with NotAllowedError, and an underlying-system failure in requestMIDIAccess maps to InvalidStateError. The plan leaves these out.
- Phase 2 'Reopen a port that comes back' (partly): the Studio has no auto-reconnect. It closes both ports on a disconnect and reconnects through a new requestMIDIAccess, matching by name. Automatic reopen is spec conformance only.
- Phase 4 acceptance (partly): 'replug reconnects without restarting' means the user re-runs Auto-connect from the connection menu. 'No new CoreMIDI client' is only achievable for the port-list path, because midir connect() consumes self and each open creates a client. The POC also leaks two CoreMIDI clients per second (MidiInput/Output::new on every poll, and coremidi Client has no Drop).
- D6/Phase 4 'client on the main thread in setup' (partly): setup does run on the main thread. But Apple documents MIDIClientCreateWithBlock callbacks as arriving on an arbitrary thread, so the callback must only signal. A dedicated CFRunLoop thread started before the builder is an equally valid placement, and it keeps notifications off the main thread.
- R4 impact (partly): the Studio already matches ports by name on every connect, so changing ids only affect automatic reopen and stale shims.
- D4/5a (partly): browser-studio-transport.ts:845-847 has a second blanket 'Allow MIDI permission' message that 5a must also cover.
- 5b (partly): no page-to-Worker start-up message exists today (PageMessage is run/frame/cancel), so a new variant is needed. The Vite debug route requires Sec-Fetch-Site same-origin and does not exist in production builds.
- D5/5d 'ignored frame when no job is waiting' (partly): the trace fires when `receive` is unset, which includes gaps between exchanges inside a running job. A late reply inside the retry window is consumed as the reply. A stray frame during an open exchange is silently dropped by the WASM receive path (Ok(None)) and is never traced.
- D6/5c picker-first (partly): the WICG spec creates or empties the chosen file before showSaveFilePicker returns. A failed or cancelled backup therefore leaves a 0-byte file, or destroys the old backup being overwritten. download.ts also has to take a thunk, because the job starts when the promise argument is evaluated. R10's <a download> fallback brings back the false 'backup complete'.
- H3 (partly): for a sync command, step 6 (arrival) and step 7 (start) are the same main-thread moment, because tauri ipc/protocol.rs dispatches in the URL-scheme callback. #[tauri::command(async)] moves execution but not that hop. The JS-side steps are coarsened to 1 ms and need averaging. The Worker taps (4, 5) need a throwaway Studio patch outside apps/desktop and must run against the dev server.
- Phase 7 (partly): 'port wait_until' is not a straight copy. The POC queue is a shared heap that midi_send, clear and close mutate, so after the spin the code must re-lock, re-peek and pop only if the head is still due. Lateness measured at the send call is near zero by construction, so the A/B is the real check.
- D2 per-page figures (partly): the '4 ms on the device' is inferred, not measured, and 'Chrome overhead 0' is an assumption. The 1.6 ms delta is only as exact as those rounded numbers.
- Phase 0 polyfill logging (confirmed gap): polyfill.js posts to /__ep133-debug-log, which exists only in the Vite dev server. In a tauri:// production build only the bridge and polyfill lines can reach a file, and only once a Rust log path exists.

## Open questions for the author

Collected from the tickets' `## Open questions` sections, which hold the options, defaults and tradeoffs. Each ticket proceeds with its stated default until you answer.

Plan and process
- Plan order (02, 04): may PLAN.md say the Blocked-by graph sets the order and phases only group scope, so CI (02) and H3 (10, 20) land before Phase 2?
- CI (02, 14, 36, 42): may agents push throwaway branches to the fork to prove the workflow, including the deliberately broken test? Required status check? Upload the .app as an artifact? Pin the Rust toolchain?
- 43: should 46 wait for the polyfill smoke run (add 43 to 46's Blocked by)?

Build, identity and permissions
- Icon artwork (12): ship the favicon art, or supply artwork?
- D3 (13, 27): if `tauri://localhost` is not a secure context and the polyfill option is out, accept tauri-plugin-localhost and its costs?
- D9 mic (24): add the audio-input entitlement and keep the hardened runtime, or turn the hardened runtime off? Keep devtools in the release build?
- Downloads in Phase 1 (26): only if the human checks save no file, how does Phase 1 treat downloads?

Studio changes
- Permission text (05): site 2 reuses site 1's localized text by default.
- Save as (08, 18): suggested filenames for pattern exports and for one sample; keep or avoid the 0-byte file Chrome leaves after a failed export.
- Backup flow (16): option (a), (b) or (c), and decide now or after 51 times a real backup?
- Backup details (29): Cancel does not stop the Worker capture; two toasts for a failed write; the picker name vs capture timestamp.
- 5d (09, 30): is "no receiver and outside a grace window" the right meaning of "unexpected"? Show rule, toast style and note placement for the warning; is the warning in Chrome acceptable?

Spikes and measurements
- H2 (19): is a mid-transfer read enough, or also an upload to an empty slot?
- H3 (10, 20): include the upload path as a second run? Are the 50% and reliability thresholds right? If `ipc out` dominates, may 31 use a raw invoke body for `midi_send`?
- Throughput (37): the keep/revert bar for the Phase 6 fix.
- QoS baseline (58): keep `EP133_SKIP_QOS` for a before/after run, or record only after QoS?
- Robustness (54): the follow-up thresholds, and which follow-up if HC-30 crosses one (an App Nap fix is not in the plan).
- Spin (55, 56): the CPU budget for the 2 ms spin, and the keep rule if there is none. If the spin is not enough: THREAD_TIME_CONSTRAINT_POLICY or CoreMIDI timestamped sends?

Ports and replug
- Vanished ports (39): close their connections, or only drop queued sends?
- R3 (41): on a no-go, retry on a dedicated run-loop thread or close? Keep 34's client afterwards?
- Auto-reopen (49): keep it as the plan says, or drop it as YAGNI?
- Send failures (50): the return-to-connected rule (a 2 s hold or not).
- Replug timing (57): does the 1 s rule apply on the poll path?
- Name fallback (62): which id the page sees after a rebind, and whether the gate waits for 57.
