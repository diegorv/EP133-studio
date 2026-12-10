# Desktop tickets: handoff

For the session that continues the ticket pipeline in [README.md](README.md). It holds what the ticket files and the code do not say: how the pipeline is run, the rules that grew out of its failures, and what each remaining ticket inherits from the reviews of the ones before it. Delete a section once it is no longer true.

## Where things stand

- 24 tickets are `done`: 01 to 18, 21 to 24, 28 and 35. Ticket 27 is `wontfix`, closed at its gate.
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
- **Device safety.** An EP-133 is plugged into this Mac and another session uses it. An agent may start the app, which lists ports by itself. It must never trigger a connect action, send anything to the device, call `getUserMedia`, or answer a permission prompt.
- **The installed app belongs to the author.** `/Applications/EP-133 Studio.app` is an old build with the old identifier and no single-instance plugin. Agents do not delete, replace or quit it. If `pgrep -fl ep133-desktop` shows a copy before a launch check, the check is skipped and reported as not done.
- **Ports.** 5175 is the Studio dev server. If something listens there it is the author's: the agent skips the check and does not kill it.
- **No pushes by agents.** That is why the "Author part" boxes of 02 and 14 are unticked.
- **Test first, and prove the test can fail.** For a test that passes on first run, the brief asks for a mutation: break the code, see the test fail, restore.
- **Reviewers mutate in the implementer's worktree**, one change at a time, restored with `git checkout`, ending with a clean `git status` and the same HEAD. Copying a worktree to `/tmp` was too heavy.
- **Throwaway spikes** live on local branches that are never merged or pushed. A ticket whose spec needs code the ticket puts out of scope does that part on such a branch.
- **The Studio does not know its host.** No "tauri" or "desktop" in `apps/studio/src`, its tests or its commit messages.

## What the reviews found

Seven tickets in a row passed their first review. Then four needed a fix round: 10, 13, 16 and 35.

- **10**: a new parameter was inserted before an existing one of the same type, so two callers silently passed their timeout as the page index. It was in `worker.ts`, which no test can import.
- **13**: a failed row of the probe was recorded with no follow-up and no owner.
- **16**: the ADR stated a mechanism for today's code that does not exist (a `cancel` message nobody sends).
- **35**: a message could reach Rust before its output was open, on a path the implementer had itself created and not tested.

The pattern: the implementer follows a precise spec faithfully and reports honestly, including what it did not test. It goes wrong where no test can reach, and on paths it adds that the ticket did not enumerate. So a brief should name the file with no test coverage and ask for a table of its paths, and should ask the implementer to list the interleavings of anything concurrent. The edges it reports as "reasoned, not tested" are where the reviewer should look first.

## The queue

Fifteen tickets can be done now. In dependency order, with the Rust ones serialised because they share `main.rs` and the Cargo files:

| Ticket | Blocked by | Inherited notes |
|---|---|---|
| 25 production log | 11 | Register its plugin after single-instance, which must stay first. The log file is named after the product, and a file name with a dot (`koko.133studio.log`) has not been tried at runtime. Check the plugin line against the `tauri = "~2.13"` pin. |
| 29 backup protect after write | 08, 16, 18 | Build from `docs/adr/0001-backup-save-flow.md`. `saveAsset`'s no-picker fallback ignores `signal`; the ADR says 29 adds that check. No page-to-Worker cancel path exists today: a Cancel only drops the result. |
| 32 POC polyfill logs | 25 | Use the factory's transition line format (`port input appeared id=… name="…"`), so the log reads the same before and after 36. |
| 33 lateness histogram | 21, 25 | `drain_due` measures every entry of one call against a single `now`, so a burst under-reports slightly. Entries drained by the leading drain in `send_batch` are counted in `stats.scheduled`. Say both in the ticket's notes, because 52 reads `send` p99. |
| 34 CoreMIDI notification logger | 22, 25 | The notification client must exist before any midir client. The enumerator is created lazily inside `list_ports`, which is the one place to assert the order. |
| 36 polyfill build pipeline | 14, 15, 25, 27 | First time the factory runs in the real webview, and CI runs Node 22 while the suite has only run on Node 26. Unpinned factory paths: `open()` retried after a failure; recovery after the first `midi_ports` fails; messages on a closed input. The pump sends an empty `midi_send` batch when a failed open drops every queued entry: harmless in Rust, but it adds an IPC sample, and skipping it is one line. |
| 39 vanished port cleanup | 21, 22 | Reuse `Scheduler::clear`. `bridge-core` has four behaviours no test pins: draining past an unknown or failing output; draining at exactly the deadline; the sequence tie-break between equal deadlines; an immediate-send error in the middle of a batch. Add those tests before changing the drain loop. |
| 44 desktop debug sink | 07, 17, 36 | The sink contract is in `apps/studio/src/api/debug-log.ts`. Worker lines arrive only for connects made after the sink is installed. |
| 45 desktop Save as shim | 08, 36 | Implement exactly the subset declared in `apps/studio/src/save-file-picker.d.ts`. Touch the disk only at `close()`: the ADR relies on it. |
| 46 monotonic clock | 04, 21, 36 | The author decided 46 does not wait for the smoke run in 43. |
| 49 reopen a returning port | 35 | Replaces the pending-to-closed step on return. A pending object releases its reference exactly once. An access dropped while it holds a reference leaks it, and a later open then reuses the connection made before the unplug. |
| 50 send failure reporting | 35, 46 | `drain_due` ignores sink errors today. Same unpinned `bridge-core` behaviours as 39. |
| 58 scheduler QoS | 11, 25 | Owns the scheduler spawn closure in `main.rs`. |
| 59 readPad | none | Probably already fixed on `main` by `26ae74d`, from another session. Its test is in `pads-read.test.ts`, not the file the ticket names, and the ticket asks for a second case. Verify the acceptance criteria before writing code. |
| 60 Studio Web MIDI contract test | 28 | The factory now maps errors and has a pending state (35). |

Suggested order: 25, then 32, 33, 34, 58 (they all add to `.setup()`); 36; 39, 44, 45, 46; 49, 50; with 29, 59 and 60 fitted in whenever no heavy ticket runs.

Eight tickets wait for a hardware result: 30 and 61 (run 19), 31 (run 20), 47, 48, 53 and 62 (run 41), 55 (run 52).

## With the author

- **CI has never run on the remote.** The "Author part" of 02 and 14: push a `feat/desktop-*` branch and check that both jobs are green, that the `tauri-build` log has no `Running beforeBuildCommand` line, and that the bundle lands in the default path. Ticket 42, the deliberately red test, is also the author's.
- **Ticket 17** has one unticked manual check, in Chrome with the EP-133 connected.
- **Hardware sessions**, as the author grouped them: 26 (no device, unblocked now); 19 and 20; 40, 41 and 43; then 52, 51, 38, 54 and 57. The answers the author gave to each run's open questions are under `## Comments` in those tickets.
- **For 40**: the microphone prompt and real capture (HC-08, HC-09) were never exercised; `navigator.mediaDevices` exists in the signed build, and that is all that was measured. Tab audio needs the Screen Recording permission. The grant can be lost after each rebuild.
- **After the rename**: the logo is still drawn as "EP-133 STUDIO" (`docs/assets/logo.svg`, `logo-dark.svg`, `packages/ui/src/brand-logo.tsx`), and sixteen screenshots show the old name, one of them the site's Open Graph image. Three places render the name in upper case through a CSS class. `README.md` links to `ep133.app/studio`, the upstream deployment. The old app is still in `/Applications`.
- **Stale wording**: `apps/desktop/PLAN.md` says `PageMessage` is `run`, `frame` or `cancel`. A `debug` variant exists since 17.

## Local branches

Never pushed, kept on purpose:

- `spike/h3-taps` at `4559ce4`: the instrument for run 20. Cut from the POC commit `b70a8d3`, so it has the old names.
- `spike/prod-build-probe` at `70fd89f`: the release-build probe that 26 rebuilds.
- `spike/mediadevices-check` at `49151a3`: the probe behind 24's measurement.

`spike/h3-taps-fix` points at the same commit as `spike/h3-taps` and can be deleted. Merged `t3/*` branches and their worktrees under `~/.t3/worktrees` are leftovers.
