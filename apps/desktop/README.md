# EP-133 Studio desktop POC (Tauri 2, macOS)

Throwaway prototype: the unchanged `apps/studio` dev server inside a Tauri 2 window. WKWebView has no
Web MIDI, so `src-tauri/polyfill.js` implements the subset the Studio uses on top of `midir` commands
in `src-tauri/src/main.rs`.

What was tested, the results and what a real version needs: [POC_REPORT.md](POC_REPORT.md).

Only one client may hold the EP-133 file session: close Chrome tabs with the Studio, EP Sample Tool
and other MIDI tools first.

```sh
# from the repo root, once
pnpm install --frozen-lockfile
KOII_WASM_BINDGEN=<path to wasm-bindgen> node apps/studio/scripts/build-wasm.mjs

# terminal 1: Studio dev server on the port tauri.conf.json expects
pnpm --filter @ep133/studio exec vite --port 5185

# terminal 2: build and open the window
cargo run --manifest-path apps/desktop/src-tauri/Cargo.toml
```

The bridge logs `[tauri-poc]` lines (webview probe, IPC and scheduler timing every 5 s) to
`apps/studio/logs/ep133-debug.log`.
