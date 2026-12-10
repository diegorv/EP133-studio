# 32: POC polyfill logs to the file; port transitions logged with ids

**Status:** done

**Kind:** task · **Size:** XS · **Wave:** 4 · **Plan refs:** Phase 1, R4, D4

**What to build:**

Phase 1 stopgap, kept minimal, because 36 deletes the POC polyfill. Its only consumer is the Phase 1 hardware run (40), which reads the replug lines from the log file (R4, HC-15).

Gate: if `apps/desktop/src-tauri/polyfill.js` no longer exists on main, 36 has landed. Then do not build anything: set `**Status:** wontfix` and add a `## Comments` line "Closed: superseded by 36, which carries transition logging in the TS factory". That counts as satisfied for 40. 15 specifies the same transition lines in the factory, and 36 sends them to the log file.

All code changes are in `apps/desktop/src-tauri/polyfill.js`, an unbundled script that `main.rs` embeds with `include_str!` as an initialization script. It cannot import modules. It reaches Tauri only through `window.__TAURI__.core.invoke` (`withGlobalTauri` is true until 36).

1. Log sink. Today `log()` POSTs to `LOG_ENDPOINT` (`/__ep133-debug-log`), a route that only the Studio's Vite dev server serves, and swallows the failure. Under `tauri://` every line is lost.
   - Replace the body of `log()` with 25's app command: ``window.__TAURI__.core.invoke("log_lines", { lines: [`[tauri-poc] ${message}`] })``. One entry per call, no trailing newline. The command logs each entry at info level with target `page`, and needs no capability change.
   - Remove `LOG_ENDPOINT` and the `fetch`.
   - Keep the `[tauri-poc]` tag at the start of each line, so the lines stay easy to grep. Drop the page-side ISO timestamp: tauri-plugin-log's default format already stamps each line.
   - Keep the `.catch(() => {})`. A failed log call must never break MIDI.
   - 25 added a second, direct `invoke("log_lines", …)` for the probe message in the `DOMContentLoaded` listener, next to the `log()` call. Remove it, so the probe is logged once, through `log()`.
   - No guard for a missing `window.__TAURI__` is needed. Every `log` call runs at DOMContentLoaded or later, after all initialization scripts have run.
   - The callers do not change: the `webview probe:` line (registered before the native Web MIDI early return, so it is logged in both paths) and the `bridge 5s:` stats line. If 33 has already changed or removed the stats consumer, keep 33's version.
2. Port transitions, in `refresh()`. Today it keys ports by `` `${type}:${id}` ``, creates a shim for a new key, and flips `state` when a known key comes back or goes missing. It never compares names. Add one `log` line per transition, using the format 15 specifies for the factory, so the log reads the same before and after 36:
   - `port input appeared id=<id> name="<name>"`, for a new key and for a known key that is listed again;
   - `port output disappeared id=<id> name="<name>"`, for a connected key that is missing from the list;
   - `port input renamed id=<id> name="<old>" -> "<new>"`, for a listed known key whose name differs. Update `port.name`. A rename does not fire `statechange`.
   - The type word is `input` or `output`, from the port's `type`.
   - A list that changes nothing logs nothing, so the one-second poll writes no lines while idle.
   - The first `refresh()` (at the Studio's first `requestMIDIAccess`) logs every connected port as appeared. That records the ids before a replug.
   - A replug where midir keeps the id logs a disappeared and an appeared line on the same key. One where the id changes logs a disappeared line on the old key and an appeared line on the new one. Both need at least one poll while the device is unplugged, so a replug faster than one second can go unseen. HC-15 waits 5 s.
3. Docs:
   - `apps/desktop/PLAN.md`, Phase 1 scope, the **Port ids** bullet: replace "Log the `midir` port ids on every poll" with logging each port transition (appear, disappear, rename) with its `midir` id and name. 04 leaves this line to this ticket.
   - `apps/desktop/README.md`: wherever it says the polyfill's `[tauri-poc]` or `log()` lines go to `apps/studio/logs/ep133-debug.log` (11's dev section, 25's "Logs" section), say they go to `~/Library/Logs/com.diegorv.koko.133studio/koko.133studio.log`, in dev and in release. The Studio's own debug log still uses the Vite route in dev until 44.

Verification. The POC polyfill has no test harness: it is a side-effecting IIFE that reads `window.__TAURI__` and starts timers as it loads (D4). The tested version of this behaviour is 15's factory. Here the check is a devtools console run in `pnpm tauri dev` (from `apps/desktop`), with no device needed, once the connect screen has listed ports (the poll starts at the first `requestMIDIAccess`). The polyfill looks up `window.__TAURI__.core.invoke` on every call, and `window.__TAURI__` is a plain writable property, so a wrapper can rewrite the `midi_ports` result:

```js
const real = window.__TAURI__;
let edit = null;
window.__TAURI__ = { ...real, core: { ...real.core, invoke: async (command, args) => {
  const result = await real.core.invoke(command, args);
  return command === "midi_ports" && edit ? edit(result) : result;
} } };
edit = (list) => ({ ...list, inputs: [...list.inputs, { id: "test-1", name: "Fake In" }] }); // wait 2 s
edit = (list) => ({ ...list, inputs: [...list.inputs, { id: "test-1", name: "Fake In 2" }] }); // wait 2 s
edit = null; // wait 2 s
```

Out of scope: the TS factory and its tests (15), the polyfill rewrite and its logging (36), the `midi_stats` shape (33), the log plugin and `log_lines` (25), the Studio debug sink (44), the Vite route in `apps/studio/vite.config.ts`, and the replug on the device (40).

**Blocked by:**

- [25: Production log file through tauri-plugin-log, with a log path for page lines](25-production-log-plugin.md)

**Unblocks:** 40

**Parallel notes:** `polyfill.js` is also edited by 27 (polyfill option: the navigator.locks shim) and 33 (the stats consumer). Whoever merges second rebases. 36 deletes the file. If 36 lands first, see the gate above. The README is shared with 25 and the other Phase 1 tickets.

## Acceptance criteria

- [x] `grep -nE '__ep133-debug-log|fetch\(' apps/desktop/src-tauri/polyfill.js` prints nothing
- [x] The console run above, in `pnpm tauri dev`, adds exactly these three lines to `koko.133studio.log`, in order: `port input appeared id=test-1 name="Fake In"`, `port input renamed id=test-1 name="Fake In" -> "Fake In 2"` and `port input disappeared id=test-1 name="Fake In 2"`, each tagged `[tauri-poc]`
- [x] After that run, `grep -c '\[tauri-poc\] port ' "$HOME/Library/Logs/com.diegorv.koko.133studio/koko.133studio.log"` gives the same count before and after 60 idle seconds
- [x] The release `.app` from `pnpm tauri build`, started with no dev server, writes exactly one new `[tauri-poc] webview probe:` line to `koko.133studio.log`, plus one appeared line for each MIDI port present at its first `requestMIDIAccess`. The `bridge 5s:` line uses the same helper; 40 sees it with the device.
- [x] PLAN.md's Phase 1 **Port ids** bullet says each transition is logged, and the README no longer says the polyfill's lines go to `apps/studio/logs/ep133-debug.log`
- [x] `git diff --stat main` touches only `apps/desktop/src-tauri/polyfill.js`, `apps/desktop/PLAN.md` and `apps/desktop/README.md`

## Comments

Verified on `t3/poc-polyfill-port-logs`, branched from `main` at `c13c389`.

- Acceptance 1: `grep -nE '__ep133-debug-log|fetch\(' apps/desktop/src-tauri/polyfill.js` prints nothing (exit 1).
- Acceptance 2 and 3, dev: `pnpm tauri dev` from `apps/desktop` with the shared `CARGO_TARGET_DIR`. Port 5175 was free before the run. The connect screen listed the ports; Connect was never clicked and nothing was sent to the device. The devtools console cannot be typed into here, so the ticket's snippet was appended after the polyfill as a temporary verification snippet: it wrapped `window.__TAURI__.core.invoke` the way the ticket does, let the first `midi_ports` result through unchanged, then set the three `edit` stages 2.5 s apart. The snippet only rewrote the `midi_ports` result. It was removed by hand afterwards, because it shared the file with the real change; `grep -nE 'THROWAWAY|test-1|Fake In|^  window.__TAURI__ = '` finds nothing and `git diff` has no trace of it. The file gained, in order:

  ```
  [2026-12-10][21:12:58][page][INFO] [tauri-poc] port input appeared id=3183111917 name="EP-133"
  [2026-12-10][21:12:58][page][INFO] [tauri-poc] port output appeared id=2121919599 name="EP-133"
  [2026-12-10][21:13:00][page][INFO] [tauri-poc] port input appeared id=test-1 name="Fake In"
  [2026-12-10][21:13:02][page][INFO] [tauri-poc] port input renamed id=test-1 name="Fake In" -> "Fake In 2"
  [2026-12-10][21:13:05][page][INFO] [tauri-poc] port input disappeared id=test-1 name="Fake In 2"
  ```

  The two real-port lines are the first refresh's appeared lines. The three `test-1` lines are exactly the ticket's, in order. `grep -c '\[tauri-poc\] port '` was 5 right after the run and 5 after 60 idle seconds.
- Acceptance 4, release: `pnpm tauri build` from `apps/desktop` with the shared `CARGO_TARGET_DIR`. The bundle is at `$CARGO_TARGET_DIR/release/bundle/macos/koko.133studio.app` (binary `Contents/MacOS/ep133-desktop`), not under `src-tauri/target`, which is the path this ticket's text and the README still name. With port 5175 free and no other copy running, the bundle binary was started directly, left about 8 s, then stopped by its own PID after checking the command line. The file gained exactly:

  ```
  [2026-12-10][21:15:51][page][INFO] [tauri-poc] webview probe: isSecureContext=true locks=true Worker=function WebAssembly=object nativeWebMidi=false ua=Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)
  [2026-12-10][21:15:52][page][INFO] [tauri-poc] port input appeared id=3183111917 name="EP-133"
  [2026-12-10][21:15:52][page][INFO] [tauri-poc] port output appeared id=2121919599 name="EP-133"
  ```

  The `[tauri-poc] webview probe:` count went 1 -> 2 and the `[tauri-poc] port ` count 5 -> 7: one appeared line for each real port, input and output `EP-133`. No dev server ran during this check.
- Acceptance 5: PLAN.md's Phase 1 **Port ids** bullet now says each transition (appear, disappear, rename) with its `midir` id and name is logged. The README's dev and Logs sections say the polyfill's `[tauri-poc]` lines go to `~/Library/Logs/com.diegorv.koko.133studio/koko.133studio.log` in dev and in release, and keep `apps/studio/logs/ep133-debug.log` for the Studio's own debug log until 44.
- Acceptance 6: `git diff --stat main -- . ':(exclude).scratch'` touches only `apps/desktop/src-tauri/polyfill.js`, `apps/desktop/PLAN.md` and `apps/desktop/README.md`. This ticket file is also in the commit, as the finishing instructions ask.

Deviations:

- The temporary snippet installed the `invoke` wrapper immediately but left the first `midi_ports` result untouched and started the edits after it, instead of installing the wrapper only after the first result. The log output is the same, and the first result cannot be observed without a wrapper in place first.
- The stages were 2.5 s apart instead of 2 s (this task allowed 2-3 s), so every stage is seen by at least two 1 s polls.

Factory check: the transition format matches ticket 15's factory in `apps/desktop/src/webmidi/ports.ts` exactly: `port ${type} appeared id=${id} name="${name}"`, `port ${type} renamed id=${id} name="${old}" -> "${new}"`, `port ${type} disappeared id=${id} name="${name}"`. No difference. Both check the rename before the reconnect, so a renamed key that comes back logs `renamed` and then `appeared` with the new name.

Paths in `refresh()`:

| Situation | Logs |
|---|---|
| new key | one `appeared` |
| known key listed again, same name, connected | nothing |
| connected key missing | one `disappeared` |
| rename, key stays connected | one `renamed` |
| rename while disconnected | on return: one `renamed`, then one `appeared` with the new name |
| a key both renamed and coming back | same as rename while disconnected: `renamed` then `appeared` with the new name |
| unchanged list | nothing |
| first refresh | one `appeared` per listed port |

The dev run exercised the new key, the rename, the appeared-then-disappear pair, an unchanged list (60 idle seconds wrote nothing), and the first refresh (the two real ports). Rename while disconnected, a renamed key returning, output ports in the rename/disappear paths, and a first refresh with no ports are reasoned from the same code, not run.

Interleavings considered:

- Overlapping polls if `midi_ports` is slow: `setInterval` can start `refresh()` before the previous one resolves. Each diff runs synchronously after its own `await`, and the later one sees the state the earlier one committed, so a transition is not logged twice. If an older list resolves after a newer one, a transient disappear/appear pair can be logged, but the state converges. Not run.
- A `log` call while `invoke` rejects: `log()` ends in `.catch(() => {})`, so the rejection is swallowed and the port state and `statechange` still happen; MIDI is unaffected. Not run (no forced rejection).
- Log-line order against port state: `log_lines` is a sync command, so its invokes are handled in call order and the lines stay in the order `refresh()` emitted them. Reasoned from main.rs, not run under a slow command.

Reasoned, not tested: the `bridge 5s:` line is unchanged and goes through the same `log()` helper, but it only logs after a send, so this run never produced one; 40 sees it with the device. A replug faster than the one-second poll can still go unseen, as the ticket notes.
