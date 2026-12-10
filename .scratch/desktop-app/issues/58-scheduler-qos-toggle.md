# 58: Scheduler thread at USER_INTERACTIVE QoS, with a skip toggle for the before/after run

**Status:** ready-for-agent

**Kind:** task · **Size:** XS · **Wave:** 4 · **Plan refs:** D7, Phase 2, Phase 7

**What to build:**

D7's "Now" item and Phase 2's "QoS `USER_INTERACTIVE` on the scheduler thread". Today `main()` in `apps/desktop/src-tauri/src/main.rs` spawns the scheduler with `std::thread::Builder::new().name("midi-scheduler".into()).spawn(move || run_scheduler(scheduler))`, and nothing sets the thread's QoS. The retired server did it in its playback thread (`git show 4ea923f^:apps/server/src/player.rs`) with one `libc::pthread_set_qos_class_self_np(libc::qos_class_t::QOS_CLASS_USER_INTERACTIVE, 0)` call under `#[cfg(target_os = "macos")]`, and `libc = "0.2"` under `[target.'cfg(target_os = "macos")'.dependencies]` (`git show 4ea923f^:apps/server/Cargo.toml`).

1. **Dependency.** In `apps/desktop/src-tauri/Cargo.toml`, add `libc = "0.2"` under a new `[target.'cfg(target_os = "macos")'.dependencies]` table. `apps/desktop/src-tauri/Cargo.lock` already has `libc` 0.2.191 as a transitive dependency, so run `cargo check --manifest-path apps/desktop/src-tauri/Cargo.toml` without `--locked` and commit the lock. The only change is `"libc"` in the root package's dependency list. No package is added and no version moves. The root `Cargo.lock` is not touched (D8).
2. **The call, in the Rust entry module** (`main.rs`; follow it if 21 has moved code out). The names are suggestions.
   - `#[cfg(target_os = "macos")] fn set_user_interactive_qos() -> i32` wraps the `pthread_set_qos_class_self_np` call and returns its result. Put a `// SAFETY:` comment on the `unsafe` block: it changes only the calling thread's QoS and passes no pointers. Only this function is `cfg`-gated, matching the dependency table. PLAN.md says macOS only and 02's CI runs on `macos-latest`, so write no non-macOS branch.
   - An enum `SchedulerQos { UserInteractive, Skipped, Failed(i32) }` with `Display`: `user-interactive`, `skipped by EP133_SKIP_QOS`, `failed: <code>`.
   - A pure decision function, for example `fn scheduler_qos(skip: Option<&OsStr>, set_qos: impl FnOnce() -> i32) -> SchedulerQos`. If `skip` is exactly `"1"`, it returns `Skipped` and does not call `set_qos`. Otherwise it calls `set_qos`: `0` gives `UserInteractive`, any other value gives `Failed(value)`. The environment variable is read by the caller and passed in, so tests never touch the process environment.
   - The spawn closure in `main()` becomes: read `std::env::var_os("EP133_SKIP_QOS")`, compute `scheduler_qos(.., set_user_interactive_qos)`, send the result on a `std::sync::mpsc::sync_channel(1)`, then call `run_scheduler`. The call runs on the scheduler thread, so it must stay inside this closure: not in `main()`'s own body (that would set the main thread's QoS) and not in bridge-core (21 keeps it free of platform code). `run_scheduler` itself does not change.
3. **The log line.** The scheduler thread starts before `Builder::run`, and 25's logger is only installed when the log plugin's setup runs inside `run`, so a `log` call from the thread at start can be dropped. Instead, move the channel's receiver into the `.setup()` closure. After 25's startup line, `recv()` it once and log `scheduler QoS: <state>`: `log::info!` for `UserInteractive` and `Skipped`, `log::warn!` for `Failed`. Add a one-line comment on why the line is logged from `.setup()`. This keeps 25's rule that `run_scheduler` calls no `log` macro.
4. **Docs.** In `apps/desktop/README.md`, next to 25's "Logs" section, a short "Scheduler QoS" paragraph:
   - the scheduler thread runs at `QOS_CLASS_USER_INTERACTIVE`, and the startup log has one `scheduler QoS:` line with the state;
   - `EP133_SKIP_QOS=1` skips the call, so a timing run can record before and after from one build (52). Any other value, or no value, applies QoS;
   - dev: `EP133_SKIP_QOS=1 pnpm tauri dev` from `apps/desktop`;
   - release: an app opened from Finder or the Dock does not get the shell's environment. For the QoS-off run, start the binary inside the bundle from Terminal: `EP133_SKIP_QOS=1 "src-tauri/target/release/bundle/macos/koko.133studio.app/Contents/MacOS/ep133-desktop"` (11 sets the bundle and binary names). Quit any running copy first: a second copy exits silently (23).

Test first, in the `#[cfg(test)]` module in the entry module (25 adds one next to `log_lines`). No CoreMIDI client is created (02's rule).
- `scheduler_qos(Some(OsStr::new("1")), || panic!("must not be called"))` is `Skipped`, displayed as `skipped by EP133_SKIP_QOS`.
- `scheduler_qos(None, || 0)` and `scheduler_qos(Some(OsStr::new("0")), || 0)` are `UserInteractive`, displayed as `user-interactive`.
- `scheduler_qos(None, || 22)` is `Failed(22)`, displayed as `failed: 22`.
- `#[cfg(target_os = "macos")]`: on a spawned thread, `set_user_interactive_qos()` returns `0`, and `libc::pthread_get_qos_class_np(libc::pthread_self(), &mut class, &mut priority)` then reports `QOS_CLASS_USER_INTERACTIVE`. Initialize `class` to `QOS_CLASS_UNSPECIFIED` and compare the two classes as `u32`. This test checks the real FFI call, not a stub.

Out of scope:
- The lateness histogram, the stats thread and the `timing` lines: 33.
- The spin before each deadline: 55, gated on 52.
- Recording before and after on the device: 52.
- The QoS of any other thread, including 33's `midi-stats` thread and 34's `coremidi-notify` thread.

**Blocked by:**

- [11: Final name and permanent identifier, one-command dev loop, README](11-desktop-identity-dev-loop.md)
- [25: Production log file through tauri-plugin-log, with a log path for page lines](25-production-log-plugin.md)

**Unblocks:** 52, 54

**Parallel notes:** The Rust entry module, the src-tauri `Cargo.toml` and its lock are shared with 21, 22, 23, 24, 25 and 34. Whichever lands second rebases; regenerate the lock with `cargo check` instead of hand-merging. This ticket owns the scheduler spawn closure in `main()` and adds one line to `.setup()`. 33 adds its stats thread in `.setup()` and leaves the closure alone. 34 adds a `.setup()` call too. 21 moves the scheduler into bridge-core but keeps `run_scheduler` and the spawn in `main.rs`. The README is also edited by 23, 24, 25 and 33. 52 reads this ticket's `EP133_SKIP_QOS` for its QoS-off legs. 56 runs with it unset.

## Acceptance criteria

- [ ] `cargo test --locked --manifest-path apps/desktop/src-tauri/Cargo.toml` passes with the four tests above, and they fail to compile without the change
- [ ] `cargo build --locked --manifest-path apps/desktop/src-tauri/Cargo.toml` passes
- [ ] In `apps/desktop/src-tauri/Cargo.toml`, `libc` appears only under `[target.'cfg(target_os = "macos")'.dependencies]`. The `apps/desktop/src-tauri/Cargo.lock` diff only adds `"libc"` to the root package's dependencies, `libc` stays at 0.2.191, and `git diff --exit-code -- Cargo.lock` passes at the repo root
- [ ] `grep -rn pthread_set_qos_class_self_np apps/desktop/src-tauri --include='*.rs' --exclude-dir=target` prints one line, in the entry module, inside `set_user_interactive_qos`, with a `// SAFETY:` comment on the `unsafe` block. It is called only from the scheduler spawn closure
- [ ] `run_scheduler` contains no `log` macro call
- [ ] `pnpm tauri dev` from `apps/desktop` prints exactly one `scheduler QoS: user-interactive` line at startup, on the terminal and in the log file from 25. `EP133_SKIP_QOS=1 pnpm tauri dev` prints exactly one `scheduler QoS: skipped by EP133_SKIP_QOS` line instead
- [ ] The README paragraph names `EP133_SKIP_QOS=1`, the dev command, the Finder caveat and the Terminal command for the binary inside the bundle

## Open questions

- QoS baseline (moved from 33, also listed in the README's open questions): keep `EP133_SKIP_QOS` so one build records lateness before and after QoS, or drop the toggle and record only after QoS, as the plan's Phase 2 acceptance does? Default: keep it. Keeping it costs one env read, one enum variant and one README line, and gives 52 a measured QoS effect instead of a comparison against the POC's 5 s averages, which came from a different build and a coarser stat. Dropping it removes that code, and 52 then records only the QoS-on numbers plus the POC baseline.
