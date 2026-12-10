# 25: Production log file through tauri-plugin-log, with a log path for page lines

**Status:** done

**Kind:** task · **Size:** S · **Wave:** 3 · **Plan refs:** Phase 1, Phase 2, D4

**What to build:**

Phase 1's minimum logging, and Phase 2's "appender for the log file". It is built once here, so Phase 2 does not rewrite it. Today nothing in `apps/desktop/src-tauri` logs: `src/main.rs` has no `log`, `println!` or `eprintln!` calls, and the `[tauri-poc]` lines come from `polyfill.js`, which POSTs them to the Vite dev route `/__ep133-debug-log`. That route does not exist under `tauri://`.

1. **Plugin.** In `apps/desktop/src-tauri/Cargo.toml`, add `tauri-plugin-log = "2"` and `log = "0.4"`.
   - tauri-plugin-log 2.10.2 asks for tauri `^2.12` and Rust 1.90, so it resolves against 01's `tauri = "~2.13"` pin. If `cargo` wants a newer tauri, pick an older 2.x plugin instead of moving tauri.
   - 22 also adds `log = "0.4"`. Whichever lands second keeps one entry.
   - Register `tauri_plugin_log::Builder::new()` on the app builder in `main()`. Keep its default targets (Stdout and LogDir), its default format and its UTC timestamps. Set:
     - `.level(log::LevelFilter::Info)`, so dependency crates' debug and trace output stays out of the file;
     - `.max_file_size(LOG_MAX_BYTES)`, with `const LOG_MAX_BYTES: u128 = 5_000_000;`;
     - `.rotation_strategy(RotationStrategy::KeepSome(5))`. The default, `KeepOne`, deletes the file when it reaches the cap, which would drop hardware-run evidence (40, 41, 52) in the middle of a run. KeepSome renames it to `koko.133studio.log_<date>.log` and keeps the newest five, so the folder stays under about 30 MB.
   - LogDir resolves to `~/Library/Logs/<identifier>/` (Tauri 2.13 `app_log_dir`), so after 11 it is `~/Library/Logs/com.diegorv.koko.133studio/`. Set the file name explicitly: `.targets([Target::new(TargetKind::Stdout), Target::new(TargetKind::LogDir { file_name: Some("koko.133studio.log".into()) })])`. The default name is the package name `koko.133studio`, and the plugin builds the active path with `Path::with_extension("log")`, which would turn it into `koko.log`. `targets()` replaces the defaults, so Stdout is listed again. Dev and release share the identifier, so they write the same file.
   - Order: single-instance (23) is the first plugin, and this one comes right after it. If 23 has not landed, this is the only plugin; 23 puts single-instance in front when it lands.
   - The logger is installed when the plugin's setup runs inside `Builder::run`. `log` calls made earlier in `main()` go nowhere. The app's `.setup()` closure runs later, so it can log.
2. **Rust lines.** Every Rust line uses the `log` macros, never `println!` or `eprintln!`. In the `.setup()` closure, before the window is built, log one info line with the product name, the version and the log folder from `app.path().app_log_dir()`. It proves the Rust path works and tells the reader where the file is.
3. **Page log path.** Add an app command `log_lines(lines: Vec<String>)` in `src/main.rs`, registered in `generate_handler!`.
   - It logs each entry, in order, with `log::info!(target: "page", "{line}")`. Each entry is one line with no trailing newline. That matches 07's sink contract (`(lines: string[]) => void`), so 44 forwards batches unchanged, and 32 and 36 call it with one-entry arrays.
   - Make it a plain sync command, like the `midi_*` commands, so calls are handled in the order they arrive.
   - Why an app command and not the plugin's JS API: `build.rs` calls plain `tauri_build::build()` with no app manifest, so Tauri 2.13 does not check app commands against capabilities from local origins (the `tauri://` page and the `devUrl` page both count as local). `capabilities/default.json` stays at `core:default`, which keeps 45's "exactly these permissions" true. The plugin route would need `log:default` there, and the `@tauri-apps/plugin-log` package cannot be imported by the unbundled `polyfill.js`, which is embedded with `include_str!` and calls `window.__TAURI__.core.invoke`.
4. **End-to-end page line.** In `src-tauri/polyfill.js`, in the existing `DOMContentLoaded` listener, also send the webview probe message through `window.__TAURI__.core.invoke("log_lines", { lines: [message] })`, with a `.catch(() => {})`. Keep the existing `log()` call; 32 replaces that helper and folds this call into it.
5. **Scheduler thread.** `run_scheduler` (the `midi-scheduler` thread) calls no `log` macro. The plugin writes on the calling thread, and the scheduler holds the outputs mutex while it loops, so a log call there is file I/O under the lock. Put a short comment on `run_scheduler` saying so. Its counters leave through `midi_stats`; 33 logs a summary from another thread.
6. **Docs.**
   - `apps/desktop/README.md`, a "Logs" section under the structure 11 wrote:
     - the file `~/Library/Logs/com.diegorv.koko.133studio/koko.133studio.log`, shared by dev and release builds;
     - `tail -f "$HOME/Library/Logs/com.diegorv.koko.133studio/koko.133studio.log"`;
     - rotation: 5 MB per file, five old files kept as `koko.133studio.log_<date>.log`;
     - `tauri dev` also prints the lines on the terminal;
     - in dev, the Studio's own debug log and the polyfill's `log()` lines still go to `apps/studio/logs/ep133-debug.log` through the Vite route, until 32 and 44 move them.
   - `apps/desktop/PLAN.md`: replace Phase 1's "A Rust appender writes to `~/Library/Logs/<identifier>/`" with the choice made here (tauri-plugin-log, LogDir, the cap and rotation, page lines through `log_lines`). Make Phase 2's Rust-scope appender bullet, in whatever wording 04 left, point to it, and name `log_lines` in Phase 2's "Send log lines through `invoke`" bullet.

Test first, in a `#[cfg(test)]` module next to `log_lines` (or in the entry module, if 21 has moved code out): install a capturing logger with `log::set_boxed_logger`, call `log_lines` with two entries, and assert two info records with target `page`, the same text and the same order. Filter by target, because other tests may log too. Run `cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml`. No CoreMIDI client is created (02's rule).

Out of scope:
- Switching the POC polyfill's `log()` helper and its stats line to `log_lines`, and port-transition lines: 32.
- The lateness summary: 33. CoreMIDI notification lines: 34.
- The TS bootstrap's logging: 36. The Studio debug sink: 44.
- The plugin's JS package, its `Webview` target and any `remote` capability entry.
- The Vite dev route `/__ep133-debug-log` in `apps/studio/vite.config.ts`; it stays for the web app and dev runs.

**Blocked by:**

- [11: Final name and permanent identifier, one-command dev loop, README](11-desktop-identity-dev-loop.md)

**Unblocks:** 32, 33, 34, 36, 58

**Parallel notes:** The builder chain in the Rust entry module, `Cargo.toml` and the src-tauri `Cargo.lock` are shared with 21, 22, 23, 24 and 34, and with 27 if it takes the localhost option. 45 adds plugins later. Single-instance stays the first plugin. 22 adds the same `log` dependency. The README is also edited by 23 and 24. `polyfill.js` is next edited by 32, which builds on this change. `PLAN.md` is edited by 04 first.

## Acceptance criteria

- [x] `cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml` passes, including the `log_lines` test, which fails without the command
- [x] `cargo tree --manifest-path apps/desktop/src-tauri/Cargo.toml -i tauri --depth 0` prints `tauri v2.13.x`, and `git diff --exit-code -- Cargo.lock` passes at the repo root
- [x] `capabilities/default.json` is unchanged. If 23 has landed, single-instance is the first `.plugin(...)` and the log plugin the second
- [x] After `pnpm tauri build`, open the .app from `apps/desktop/src-tauri/target/release/bundle/macos/` with no dev server running, wait for the connect screen and quit. `~/Library/Logs/com.diegorv.koko.133studio/koko.133studio.log` then has a new startup line with the log folder, and a `page` line with the webview probe text (`isSecureContext=`, `locks=`)
- [x] `pnpm tauri dev` from `apps/desktop` prints the startup line on the terminal, and appends the startup and `page` lines to the same file
- [x] Rotation: set `LOG_MAX_BYTES` to `500` locally, run `pnpm tauri dev` twice, and `ls ~/Library/Logs/com.diegorv.koko.133studio/` shows the active file `koko.133studio.log` and at least one `koko.133studio.log_<date>.log`. Restore the constant; the committed value is `5_000_000`
- [x] `run_scheduler` contains no `log` macro call and carries the comment on why. `grep -nE 'println!|eprintln!' apps/desktop/src-tauri/src/*.rs` prints nothing
- [x] The README "Logs" section and the PLAN.md Phase 1 and Phase 2 logging bullets name the plugin, the file path, the rotation and `log_lines`

## Comments

Verified:

- `cargo test --locked --manifest-path apps/desktop/src-tauri/Cargo.toml`: 3 passed. The `log_lines` test first failed to compile (`no log_lines in the root`). After it passed, mutating the target to `page-mutation` made it fail (`left: []`), then the mutation was reverted.
- `tauri-plugin-log 2.10.2` resolves with `tauri v2.13.0`; the root `Cargo.lock` is untouched, `apps/desktop/src-tauri/Cargo.lock` carries the new packages.
- `capabilities/default.json` unchanged; single-instance is still the first `.plugin(...)`, the log plugin the second.
- Release: `pnpm tauri build` with `CARGO_TARGET_DIR` shared, then the `.app` binary started directly (PID checked with `ps -o pid,command`), 10 s, then `kill` by that PID. The bundle is at `$CARGO_TARGET_DIR/release/bundle/macos/koko.133studio.app`, not under `src-tauri/target`. The log file gained the startup line with the log folder and the `page` probe line (`isSecureContext=true locks=true`). The process was never connected to the device. This first run was made before the file name was set explicitly (see the last paragraph), when the file was still `koko.log`.
- Release, repeated after the file name fix (`f9a3d78`): `pnpm tauri build` from `apps/desktop` with the shared `CARGO_TARGET_DIR` finished with exit 0 and bundled `koko.133studio.app` (15.08 MiB). `pgrep -fl ep133-desktop` found no running copy. `koko.133studio.log` was 486 bytes, 4 lines before the launch. The bundle's `Contents/MacOS/ep133-desktop` was started directly with no dev server, left 12 s, then stopped with `kill` on its own PID (command line checked with `ps -o pid,command -p`). The file then held 1113 bytes, 9 lines, and the run appended these lines (the same text went to the process's stdout):
  - `[2026-12-10][20:58:13][ep133_desktop][INFO] koko.133studio 0.0.0 starting, log folder /Users/diegorv/Library/Logs/com.diegorv.koko.133studio`
  - `[2026-12-10][20:58:13][page][INFO] webview probe: isSecureContext=true locks=true Worker=function WebAssembly=object nativeWebMidi=false ua=Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)`
  - three `[ep133_desktop][INFO] CoreMIDI client created: enumerator (total 1|2)` / `CoreMIDI port enumerator created` lines from the port listing at startup.

  No connect action was triggered and nothing was sent to the device. No `ep133-desktop` process was left running afterwards.
- Dev: `pnpm tauri dev`, the startup and `page` lines appeared on the terminal (once each) and in `koko.133studio.log`. Stopped by SIGTERM to each PID after checking its command line (pnpm, tauri.js, Vite, the app). Port 5175 was free before each run and free afterwards.
- Rotation: `LOG_MAX_BYTES = 500`, two `pnpm tauri dev` runs, folder then held the active `koko.133studio.log` and `koko.133studio.log_2026-12-10_20-52-19.log`, `..._20-52-21.log`, `..._20-52-50.log`. Restored to `5_000_000`; `git diff` shows the constant unchanged.
- `grep -nE 'println!|eprintln!' apps/desktop/src-tauri/src/*.rs` prints nothing; `run_scheduler` has only the explanatory doc comment.

File name: the first implementation kept the default LogDir target, whose file name is the package name `koko.133studio`. The plugin builds the active path with `Path::with_extension("log")`, which replaces the extension after the last dot, so the file was `koko.log`, while rotated files were `koko.133studio_<date>.log`. A review caught the mismatch with this ticket and with 32, 34, 36, 41, 44, 52, 53, 54 and 57. The fix sets `file_name: Some("koko.133studio.log".into())` on the LogDir target and lists Stdout again, because `targets()` replaces the defaults. The active file is now `koko.133studio.log` and rotated files are `koko.133studio.log_<YYYY-MM-DD_HH-MM-SS>.log`, which the plugin's old-file filter still counts for the five-file cap. Stdout prints each line once.

Reasoned, not tested: the plugin's five-file retention beyond the observed rotation; `app_log_dir()` erroring; `window.__TAURI__` missing or the invoke rejecting in `polyfill.js`; a `log` call before the plugin's setup. The test installs a capturing logger with `log::set_logger(&STATIC)` rather than `set_boxed_logger`, because the latter needs log's non-default `alloc` feature; the assertion (two info records, target `page`, same text and order) is the one the ticket asks for.
