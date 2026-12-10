# 25: Production log file through tauri-plugin-log, with a log path for page lines

**Status:** ready-for-agent

**Kind:** task · **Size:** S · **Wave:** 3 · **Plan refs:** Phase 1, Phase 2, D4

**What to build:**

Phase 1's minimum logging, and Phase 2's "appender for the log file". It is built once here, so Phase 2 does not rewrite it. Today nothing in `apps/desktop/src-tauri` logs: `src/main.rs` has no `log`, `println!` or `eprintln!` calls, and the `[tauri-poc]` lines come from `polyfill.js`, which POSTs them to the Vite dev route `/__ep133-debug-log`. That route does not exist under `tauri://`.

1. **Plugin.** In `apps/desktop/src-tauri/Cargo.toml`, add `tauri-plugin-log = "2"` and `log = "0.4"`.
   - tauri-plugin-log 2.10.2 asks for tauri `^2.12` and Rust 1.90, so it resolves against 01's `tauri = "~2.13"` pin. If `cargo` wants a newer tauri, pick an older 2.x plugin instead of moving tauri.
   - 22 also adds `log = "0.4"`. Whichever lands second keeps one entry.
   - Register `tauri_plugin_log::Builder::new()` on the app builder in `main()`. Keep its default targets (Stdout and LogDir), its default format and its UTC timestamps. Set:
     - `.level(log::LevelFilter::Info)`, so dependency crates' debug and trace output stays out of the file;
     - `.max_file_size(LOG_MAX_BYTES)`, with `const LOG_MAX_BYTES: u128 = 5_000_000;`;
     - `.rotation_strategy(RotationStrategy::KeepSome(5))`. The default, `KeepOne`, deletes the file when it reaches the cap, which would drop hardware-run evidence (40, 41, 52) in the middle of a run. KeepSome renames it to `EP-133 Studio_<date>.log` and keeps the newest five, so the folder stays under about 30 MB.
   - LogDir resolves to `~/Library/Logs/<identifier>/` (Tauri 2.13 `app_log_dir`), so after 11 it is `~/Library/Logs/io.github.diegorv.ep133-studio/`. The file name defaults to the package name, which Tauri takes from `productName`: `EP-133 Studio.log`. Dev and release share the identifier, so they write the same file.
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
     - the file `~/Library/Logs/io.github.diegorv.ep133-studio/EP-133 Studio.log`, shared by dev and release builds;
     - `tail -f "$HOME/Library/Logs/io.github.diegorv.ep133-studio/EP-133 Studio.log"`;
     - rotation: 5 MB per file, five old files kept as `EP-133 Studio_<date>.log`;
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

- [ ] `cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml` passes, including the `log_lines` test, which fails without the command
- [ ] `cargo tree --manifest-path apps/desktop/src-tauri/Cargo.toml -i tauri --depth 0` prints `tauri v2.13.x`, and `git diff --exit-code -- Cargo.lock` passes at the repo root
- [ ] `capabilities/default.json` is unchanged. If 23 has landed, single-instance is the first `.plugin(...)` and the log plugin the second
- [ ] After `pnpm tauri build`, open the .app from `apps/desktop/src-tauri/target/release/bundle/macos/` with no dev server running, wait for the connect screen and quit. `~/Library/Logs/io.github.diegorv.ep133-studio/EP-133 Studio.log` then has a new startup line with the log folder, and a `page` line with the webview probe text (`isSecureContext=`, `locks=`)
- [ ] `pnpm tauri dev` from `apps/desktop` prints the startup line on the terminal, and appends the startup and `page` lines to the same file
- [ ] Rotation: set `LOG_MAX_BYTES` to `500` locally, run `pnpm tauri dev` twice, and `ls ~/Library/Logs/io.github.diegorv.ep133-studio/` shows the active file and at least one `EP-133 Studio_<date>.log`. Restore the constant; the committed value is `5_000_000`
- [ ] `run_scheduler` contains no `log` macro call and carries the comment on why. `grep -nE 'println!|eprintln!' apps/desktop/src-tauri/src/*.rs` prints nothing
- [ ] The README "Logs" section and the PLAN.md Phase 1 and Phase 2 logging bullets name the plugin, the file path, the rotation and `log_lines`
