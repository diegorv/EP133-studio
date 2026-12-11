# Desktop tickets: handoff

For the session that continues the ticket pipeline in [README.md](README.md). It holds what the ticket files and the code do not say: how the pipeline is run, the rules that grew out of its failures, and what each remaining ticket inherits from the reviews of the ones before it. Delete a section once it is no longer true.

## Where things stand

- 39 tickets are `done`: 01 to 18, 21 to 25, 28, 29, 32 to 36, 39, 44, 45, 46, 49, 50, 58, 59 and 60. Ticket 27 is `wontfix`, closed at its gate.
- **Agents may launch the app and use the EP-133.** The author ruled on the incident below: the device is free and fully backed up, and agents may connect, send and drive the window with the `agent-desktop` CLI (`agent-desktop skills get desktop` is its guide; a click on a combobox needs `--headed`). Changing what is stored on the device (uploads, deletes, project edits) still needs a reason in the ticket.
- The product was renamed to **koko.133studio**, identifier `com.diegorv.koko.133studio`, bundle `koko.133studio.app`. Tickets that are not `done` already use the new names. `done` tickets, `POC_REPORT.md`, `SPIKE_PROD_BUILD.md` and every `## Comments` section keep the old names on purpose: they record what was built and measured.
- Nothing is in flight: no agent running, no ticket branch unmerged.

## The pipeline

The author's instructions for this work:

1. One ticket at a time, in dependency order, each in its own worktree.
2. Implement with `opencode-go/deepseek-v4.1-flash` (provider OpenCode).
3. Review the diff with `claude-opus-5-5`, for severe bugs only. Style and nice-to-haves are out.
4. If the review requires changes, `claude-sonnet-5-5` fixes them and Opus reviews again. At most four reviews per ticket. If the fourth still finds a severe bug, the ticket does not land and its dependents are skipped.
5. On approval, merge into `main` and push to `origin`. The author's other sessions also commit to `main`: fetch first, push only when it is a fast-forward of the remote, never force.
6. The orchestrating session does not implement or review code itself. It writes the briefs, merges, and keeps the ticket bookkeeping.

The implementer sets `**Status:** done` in its ticket commit, ticks only the acceptance boxes it verified, and appends a `## Comments` note. A box only a person can check (a hardware run, a CI run on the remote) stays unticked on a `done` ticket.

## Rules for every brief

Each came from something that went wrong.

- **One heavy ticket at a time.** Anything that compiles Rust, runs `tauri build` or runs the Studio suite counts as heavy. Three in parallel drove the load average to 35 on ten cores and made a UI test flake. A docs-only ticket, or the TypeScript `apps/desktop` suite (two seconds), can run beside a heavy one.
- **Shared Cargo target for the desktop crate.** `export CARGO_TARGET_DIR=<main checkout>/target/shared-desktop`. Builds are then incremental. The bundle lands in `$CARGO_TARGET_DIR/release/bundle/macos/`, not under `apps/desktop/src-tauri/target`, so a brief must say so wherever a ticket names the default path. Docs still describe the default path. Remove `$CARGO_TARGET_DIR/release/bundle` before a build whose check counts the `.app` files.
- **wasm-bindgen.** `export KOII_WASM_BINDGEN=<main checkout>/target/koii-wasm-tools/bin/wasm-bindgen`. A fresh worktree has no `node_modules` and no generated WASM bindings: `pnpm install --frozen-lockfile`, then `pnpm --filter @ep133/studio build:wasm` before any Studio typecheck.
- **Process safety.** No `pkill`, no `killall`. An agent stops only what it started, by PID, after checking the executable path. One agent's `pkill -f "node.*vite"` killed a process from another worktree.
- **Device safety.** The EP-133 plugged into this Mac is free for agents (see above). Never call `getUserMedia` or answer a macOS permission prompt: those grants belong to the author.
- **The idle app connected by itself.** During 58, an agent left `pnpm tauri dev` running while it edited `main.rs`; the watcher restarted the app. About 33 s after the page loaded, the app opened the EP-133 input and output and sent MIDI: 63 messages in the first 5 s, then a 3-byte message about once a second for 26 s. Nobody clicked Connect. The evidence is the 21:38 UTC lines of `koko.133studio.log`. Cause not confirmed. The suspect is the Studio's Remote MCP relay (`apps/studio/src/stores/remote-mcp-store.ts`): its token sits in the webview's localStorage and it reconnects by itself, so another session's MCP calls could reach this window. The other suspect is state restored after the restart. Earlier launches, stopped within 10 to 60 s and never edited during, did not connect. 36 left the dev and release apps idle for about 80 s each and saw no open or send. Rules that stay: stop a launch by PID when its check is done, never edit sources while `tauri dev` runs, and report any open or send nobody clicked for.
- **Never signal a process group.** During 25, a group kill took down the agent's own shell.
- **The installed app belongs to the author.** `/Applications/EP-133 Studio.app` is an old build with the old identifier and no single-instance plugin. Agents do not delete, replace or quit it. If `pgrep -fl ep133-desktop` shows a copy before a launch check, the check is skipped and reported as not done.
- **Ports.** 5175 is the Studio dev server. If something listens there it is the author's: the agent skips the check and does not kill it.
- **No pushes by agents.** That is why the "Author part" boxes of 02 and 14 are unticked.
- **Test first, and prove the test can fail.** For a test that passes on first run, the brief asks for a mutation: break the code, see the test fail, restore.
- **Vitest 5.1.2 does not flag a rejection from a `vi.fn()` implementation as unhandled.** A test meant to fail on an unhandled rejection must use a plain function fake (44's review proved the `vi.fn()` version passes with the `.catch` removed).
- **Reviewers mutate in the implementer's worktree**, one change at a time, restored with `git checkout`, ending with a clean `git status` and the same HEAD. Copying a worktree to `/tmp` was too heavy.
- **Throwaway spikes** live on local branches that are never merged or pushed. A ticket whose spec needs code the ticket puts out of scope does that part on such a branch.
- **The Studio does not know its host.** No "tauri" or "desktop" in `apps/studio/src`, its tests or its commit messages.
- **Rust tickets conflict in `main.rs`.** 25, 33, 34 and 58 all add to `.setup()`. A branch cut before another lands conflicts; the orchestrator merges `main` into the ticket branch, keeps both sides, runs the workspace tests and sends the merged HEAD to review. Order in `.setup()` today: startup line, `scheduler QoS:` line, `midi_notifications::start`, the `midi-stats` thread, the window.
- **Studio Web MIDI lines are pinned.** 60's `apps/desktop/src/webmidi/__tests__/studio-contract.test.ts` fails when any Studio line mentioning Web MIDI changes. A Studio ticket must run `pnpm test:desktop`; a change there updates `EXPECTED_STUDIO_MIDI_LINES` and re-checks the factory.

## What the reviews found

Seven tickets in a row passed their first review. Then four needed a fix round: 10, 13, 16 and 35. In the next wave, 32, 33, 34, 59 and 60 passed first time; 25 and 29 did not. Then 39 passed first time and 49 needed one fix round. 36, 44, 45, 46 and 50 passed first time.

- **10**: a new parameter was inserted before an existing one of the same type, so two callers silently passed their timeout as the page index. It was in `worker.ts`, which no test can import.
- **13**: a failed row of the probe was recorded with no follow-up and no owner.
- **16**: the ADR stated a mechanism for today's code that does not exist (a `cancel` message nobody sends).
- **35**: a message could reach Rust before its output was open, on a path the implementer had itself created and not tested.
- **25**: tauri-plugin-log builds the active file with `with_extension("log")`, so the product name `koko.133studio` gave `koko.log`. The file name is now set explicitly: active `koko.133studio.log`, rotated `koko.133studio.log_<date>.log`. A second round found a ticked release box that described a run made before the fix; the release check was rerun.
- **29**: the store set `backupBusy` after `await command("backup")`, and the picker now runs inside that call, so a picker that rejects at once left the store stuck at "Backing up…". `startBackup` now sets busy before the call. No test pins "no `await` in the store before `command`"; only the transport side is pinned.
- **49**: a reopen that settled after the port had gone away again was never closed, so the next open reused a connection from before the unplug (dead after 39). Fixed with `closeIfUnheld` in `settleReturn`'s drop branch. Two conformance tests rewritten from 35 had also lost their `closes: 1` guard while the implementer reported "no assertion dropped"; restored. Check such claims with a mutation.

The pattern: the implementer follows a precise spec faithfully and reports honestly, including what it did not test. It goes wrong where no test can reach, and on paths it adds that the ticket did not enumerate. So a brief should name the file with no test coverage and ask for a table of its paths, and should ask the implementer to list the interleavings of anything concurrent. The edges it reports as "reasoned, not tested" are where the reviewer should look first.

## The queue

No agent-ready ticket remains. Everything left waits for a hardware result or the author.

Notes for the tickets that touch this code next:

- Since 46, the wire is `deadlineUs`/`sentUs` with `deny_unknown_fields` on `OutMessage`, and the pump captures a batch before it awaits the clock-offset estimate (awaiting first breaks 35's open-gate tests). 46's review: only the "offset above the receipt bound" direction of the discrepancy check is tested.
- Since 50, `midi_send` returns `{ nowUs, failures: [{ id, kind: "send" | "notOpen", error, count }] }`. A `send` record marks the output disconnected with a 2 s hold (the ticket's Option A). 50's review, for 55 (which rewrites the drain loop): a failure in a late-arriving timed batch is recorded, but no test pins it (`bridge-core/src/lib.rs`, the `send_batch` path). A stale `send` record can mark a port that the poll dropped and re-listed within one round trip; it recovers after the hold.

Eight tickets wait for a hardware result: 30 and 61 (run 19), 31 (run 20), 47, 48, 53 and 62 (run 41), 55 (run 52).

## With the author

- **Unplug run for 50, done by the author on 2026-12-11 (`main` at `df24810`, `pnpm tauri dev`), for 54 HC-16 and 57 step 3.** Pattern playing, cable pulled at 10:27:03 UTC. CoreMIDI notified `offline` and `object-removed` for both endpoints at once; the next poll (10:27:04) closed both vanished connections (39), the page logged `port … disappeared` for both, and the Studio logged `disconnect: The EP-133 disconnected.` and stopped sending. The log has no `output send failed`, `output send rejected` or `midi_send failed` line: 50's send-failure path was not exercised, because the poll and 39 got there first. The 5 s `timing` window that ends at 10:27:06 counts 28 sends, about 2.4 s of this pattern from 10:27:01, so some sends probably went to the removed destination with no error. That suggests `MIDISend` does not fail for an unplugged destination, but the log's 1 s timestamps cannot prove it. Replug: ports reappeared within 1 s of CoreMIDI's `object-added`, Connect and Play worked again. Also seen in both runs that day: the first batch after Play arrives about 25 to 29 ms late (`late_on_arrival`); in the author's run `wake` p50 was 5 ms against about 1 ms in the agent's run the same morning (for 52). The plugged-in smoke run passed earlier on `7247c88`: one `clock offset=` line (at page load, before Connect), `send n=260`, no failure or discrepancy line, no panic.
- **CI has never run on the remote.** The "Author part" of 02 and 14: push a `feat/desktop-*` branch and check that both jobs are green, that the `tauri-build` log has no `Running beforeBuildCommand` line, and that the bundle lands in the default path. Ticket 42, the deliberately red test, is also the author's.
- **Ticket 17** has one unticked manual check, in Chrome with the EP-133 connected.
- **Hardware sessions**, as the author grouped them: 26 (no device, unblocked now); 19 and 20; 40, 41 and 43; then 52, 51, 38, 54 and 57. The answers the author gave to each run's open questions are under `## Comments` in those tickets.
- **For 40**: the microphone prompt and real capture (HC-08, HC-09) were never exercised; `navigator.mediaDevices` exists in the signed build, and that is all that was measured. Tab audio needs the Screen Recording permission. The grant can be lost after each rebuild.
- **After the rename**: screenshots still show the old name. Three places render the name in upper case through a CSS class. The old app is still in `/Applications`.
- **Boxes left for the author**: 33's playback check (connect to the EP-133 or an IAC bus, play 15 s, see `lateness window`/`session` lines every 5 s, the `bridge 5s:` line, and the `midi_stats` readout).
- **For 41**: 34's `t` and `dt` are taken when the callback runs on the main run loop, so a busy main thread adds to both.
- **For 52**: `send` reads the clock per entry; `wake` uses one `now` per drain by design. Entries drained at the start of `send_batch` count in both.
- **For 51 (and any change to the save picker shim)**: 45's review found two edges no test pins, both correct in the code today. `close()` awaits pending `Blob` reads (`await Promise.all(this.pending)` in `apps/desktop/src/shims/save-file-picker.ts`); deleting that line passes all tests, and only a caller that does not await `write` before `close` would notice (`download.ts` awaits). The `ArrayBuffer` branch copies with `slice(0)`; dropping the copy also passes. `abort()` after a `close()` that is still waiting on a read does not stop the write, as in browsers. Agents drive the macOS save panel with `agent-desktop` only with difficulty: the sheet is not exposed as a window, so 45 reached `/tmp` through a temporary symlink in `~`.
- **For 48**: 39 cleans up vanished connections with the listing it just made, after releasing the enumerator lock. Today `midi_ports` is the only caller, so nothing races it. Once 48's watcher thread also calls `list_ports`, a stale listing's cleanup can close a port the page just reopened from a newer listing. The window is small and goes away with 53; the fix, if needed, is to run `close_vanished` while still holding the enumerator lock (enumerator then outputs, enumerator then inputs; nothing takes them in the other order).
- **For 62 (and any change to `ports.ts`)**: two narrow paths in 49's reopen, found by its second review and left as they are. (1) An object that called `open()` while disconnected holds no reference, so when a newer return joins a reopen that the port's earlier departure drops, the drop branch closes the shared open and the newer return opens again: an extra close and open, correct end state. 49's Comments say the close is a no-op in that case; that is only true for objects that held a reference. (2) Fixed: in that same case, a rejected fresh open used to leave an unhandled rejection and an object stuck `"pending"`, and `#settleReturn` now treats a throw from that `acquire` like a failed reopen (`opened = false`), pinned by a test in `reopen-returning-port.test.ts`. No test pins the catch's `#holding = false`: it only matters when a second object still holds a reference while that `acquire` fails. (3) Older than 49's fix, found by the same review: `close()` called during that `await acquire` sees `"pending"`, so its `#releaseHeld` releases a reference the object has not taken yet (another holder's, if any), and on success the code after the `await` sets the port `"open"` although the caller closed it.
- **Log folder leftovers**: `koko.log` and three `koko.133studio_<date>.log` files from 25's runs before the name fix. The five-file cap does not count them, so they stay until deleted by hand.
- **Stale wording**: `apps/desktop/PLAN.md` says `PageMessage` is `run`, `frame` or `cancel`. A `debug` variant exists since 17.

## Local branches

Never pushed, kept on purpose:

- `spike/h3-taps` at `4559ce4`: the instrument for run 20. Cut from the POC commit `b70a8d3`, so it has the old names.
- `spike/prod-build-probe` at `70fd89f`: the release-build probe that 26 rebuilds.
- `spike/mediadevices-check` at `49151a3`: the probe behind 24's measurement.

`spike/h3-taps-fix` points at the same commit as `spike/h3-taps` and can be deleted. Merged `t3/*` branches and their worktrees under `~/.t3/worktrees` are leftovers.
