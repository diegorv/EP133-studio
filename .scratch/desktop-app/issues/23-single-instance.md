# 23: Single-instance plugin that focuses the existing window

**Status:** done

**Kind:** task · **Size:** S · **Wave:** 3 · **Plan refs:** D5, Phase 1

**What to build:**

D5 and the single-instance item of Phase 1. A second copy of the app must never open its own MIDI connections next to the first one.

How the plugin behaves on macOS (from its `src/platform_impl/macos.rs`, 2.5.x):
- The socket is `/tmp/<identifier with '.' and '-' replaced by '_'>_si.sock`. For `com.diegorv.koko.ep133-studio` (set by 11) that is `/tmp/com_diegorv_koko_ep133_studio_si.sock`.
- In a second copy, the plugin connects to that socket, sends its cwd and argv, and calls `std::process::exit(0)`. This happens while the plugin is initialized in `Builder::build`, before the `.setup` closure runs, so the second copy never creates a window or a MIDI client.
- A socket left behind by a crash or `kill -9` gives "connection refused". The plugin then deletes it and becomes the first instance.
- In the first instance, the callback runs on the async runtime whenever a second copy connects. That can happen before `.setup` has built the window.

Changes:
1. `apps/desktop/src-tauri/Cargo.toml`: run `cargo add tauri-plugin-single-instance@~2.5 --manifest-path apps/desktop/src-tauri/Cargo.toml`. Do not enable its `semver` or `deep-link` features. With `semver`, the socket name includes the app version, so builds of different versions would run side by side. 2.5.x needs tauri `^2.12`, which the locked 2.13.0 satisfies. 01 pins `tauri` to `~2.13`, and the pin must hold, so do not take a newer plugin line that needs tauri 2.14. Then run `cargo check --manifest-path apps/desktop/src-tauri/Cargo.toml` without `--locked` and commit `apps/desktop/src-tauri/Cargo.lock`. The lock only gains packages, mostly Linux-only ones such as zbus. No existing package changes version. The root `Cargo.lock` is not touched (D8).
2. The Rust entry module (`apps/desktop/src-tauri/src/main.rs` today; follow it if 21 has moved the builder), in `main()`:
   - Add a `const MAIN_WINDOW: &str = "main";` and use it both in the `WebviewWindowBuilder::new` call in `.setup` and in the callback. `capabilities/default.json` keeps naming `"main"`.
   - Register the plugin as the first call after `tauri::Builder::default()`, before `.manage`, `.invoke_handler`, `.setup` and any other `.plugin`.
   - Callback `|app, _argv, _cwd|`: if `app.get_webview_window(MAIN_WINDOW)` returns a window, call `unminimize()`, `show()` and `set_focus()` on it and ignore their errors. If it returns `None` (the window is not built yet), do nothing. Never `expect` or `unwrap` here, because a panic would bring down the running app.
   - Add a one-line comment above the registration: the plugin must stay first, because a second copy exits inside this plugin's init, and any plugin registered before it would already have run its setup in that copy (the Tauri docs require it first).
3. `capabilities/default.json` stays unchanged. The plugin has no JS API and no permissions.
4. `apps/desktop/README.md`, a short "Single instance" section under the structure 11 wrote:
   - Only one copy runs per identifier. A second copy started with `open -n`, by running the binary directly, or as a dev build exits with status 0 and shows nothing. The running copy comes to the front.
   - Dev and release builds share the identifier, so the socket is shared too. While the release app runs, `pnpm tauri dev` builds and then the dev app exits silently. The reverse also holds: a release app started while a dev build runs exits. Quit one before starting the other.
   - The socket path, for debugging.

No unit test: the behaviour is a process exit inside the plugin's init, and the callback only calls window methods, so a Rust test would only mock the plugin away. The shell checks below are the evidence. Whether the window really comes to the front is checked by eye in 40.

Invariant for later plugin tickets (25, 27, 45): they register after single-instance. If 25 or 27 lands before this ticket, this ticket inserts single-instance in front of their plugins.

Out of scope: reacting to argv or cwd (nothing passes files or URLs on launch), deep links, and the Finder or Dock relaunch, which LaunchServices already deduplicates.

**Blocked by:**

- [11: Final name and permanent identifier, one-command dev loop, README](11-desktop-identity-dev-loop.md)

**Unblocks:** 40

**Parallel notes:** In wave 3, 21, 22, 24 and 25 also edit the Rust entry module, the src-tauri `Cargo.toml` and lock, and (24, 25) the README. Merge one at a time and rebase. The lock conflicts are textual: regenerate it with `cargo check` instead of hand-merging. 25 and 27 also add `.plugin` calls; whichever lands last checks that single-instance is still first. 45 (wave 5) adds plugins after it.

## Acceptance criteria

In the checks, `APP` is `apps/desktop/src-tauri/target/release/bundle/macos/EP-133 Studio.app`, built with `pnpm tauri build` from `apps/desktop`. The binary name is the one 11 sets, `ep133-desktop`. No EP-133 is needed. A Finder or Dock relaunch is not valid evidence, because LaunchServices already deduplicates it. The window coming to the front is checked by eye in 40.

- [x] `cargo check --locked --manifest-path apps/desktop/src-tauri/Cargo.toml` passes, and `cargo tree -i tauri --depth 0 --locked --manifest-path apps/desktop/src-tauri/Cargo.toml` prints `tauri v2.13.x`
- [x] The `apps/desktop/src-tauri/Cargo.lock` diff only adds packages, including `tauri-plugin-single-instance` 2.5.x, and changes no existing package's version. `git diff --exit-code -- Cargo.lock` passes at the repo root
- [x] In `main()`, the `.plugin(tauri_plugin_single_instance::init(...))` call comes directly after `tauri::Builder::default()` with the order comment above it. No other `.plugin` call comes before it. The callback has no `expect` or `unwrap`, and the window label is the `MAIN_WINDOW` constant in both places
- [x] With `open "$APP"` running, `pgrep -x ep133-desktop` prints one PID, and `/tmp/com_diegorv_koko_ep133_studio_si.sock` exists as a socket (`test -S`)
- [x] With the app still running, `open -n "$APP"` followed 5 seconds later by `pgrep -x ep133-desktop` prints the same single PID. (`open` returns 0 even when the launched copy fails, so the PID count is the evidence.)
- [x] With the app still running, `"$APP/Contents/MacOS/ep133-desktop"; echo $?` returns within 5 seconds and prints `0`, and `pgrep` still prints the same single PID
- [x] With the app still running, `cargo run --manifest-path apps/desktop/src-tauri/Cargo.toml` (a dev build) exits with status 0 without opening a window, and `pgrep` still prints the same single PID
- [x] After `kill -9` of that PID, the socket file is still there. A new `open "$APP"` starts, and 5 seconds later `pgrep -x ep133-desktop` prints one new PID
- [x] The README has the "Single instance" section from item 4: the silent status-0 exit, the dev and release interaction in both directions, and the socket path

## Comments

Verified on macOS with the release bundle built by `pnpm tauri build`: `cargo check --locked` passes, `cargo tree -i tauri` prints `tauri v2.13.0`, and the lock diff adds packages only (`tauri-plugin-single-instance` 2.5.5, no removed version lines; the root `Cargo.lock` is untouched). `cargo tree -e features -p tauri-plugin-single-instance` shows no `semver` or `deep-link` feature. `cargo test --locked --workspace` passes 10 tests.

Launch checks, with the app started from the shared `CARGO_TARGET_DIR` bundle: `open` gave PID 47463 running from that bundle and the socket existed; `open -n` five seconds later still showed the same single PID; running the binary directly exited 0; `cargo run` (dev) exited 0 without a window; after `kill -9` of 47463 the socket remained and a new `open` gave PID 54814. Quitting 54814 left no `ep133-desktop` process, and the socket was removed. Nothing was connected to the EP-133.

Not verified: whether the window really comes to the front (checked by eye in 40).
