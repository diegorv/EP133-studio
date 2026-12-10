# 53: Gated: switch to the pushed port source and remove the one-second poll

**Status:** ready-for-agent

**Kind:** task · **Size:** S · **Wave:** 7 · **Plan refs:** Phase 4, D6

**What to build:**

Phase 4, "Remove the poll." 47 built `createPushPortSource` and 48 built the `midi_watch_ports` command and the watcher that pushes port lists. Neither is used yet: 36's `apps/desktop/src/main.ts` still passes `createPollPortSource`, which invokes `midi_ports` every 1000 ms. This ticket wires the push source in and deletes every periodic port-list path, on the page and in Rust.

Gate. Before starting, read 41's R3 verdict line under Runs in `apps/desktop/HARDWARE_CHECKLIST.md`, and the status of 47 and 48.
- `R3: go`, and 47 and 48 are built: build this ticket.
- `R3: no-go`: build nothing. 41 sets this file to `**Status:** wontfix` with `Closed at gate: R3 no-go — evidence: HARDWARE_CHECKLIST.md Runs entry <date> 41 <sha>` under `## Comments`. If that is missing, add it. Closed this way, this ticket counts as a satisfied blocker for 57, which then runs against 22's poll.
- `R3: undecided`, or no verdict yet: do not start. A `wontfix` 47 or 48 does not by itself mean go.

What exists before this ticket (names from 15, 22, 36, 47 and 48; use whatever landed):
- `apps/desktop/src/main.ts` (36) calls `createWebMidi({ …, ports: createPollPortSource({ invoke, timers: { setInterval: … window.setInterval … } }) })`.
- `apps/desktop/src/webmidi/poll-port-source.ts` (15): `createPollPortSource`. Each `sync` invokes `midi_ports`, and the first one starts a 1000 ms interval. It is the only timer in `src/webmidi/`.
- `apps/desktop/src/webmidi/push-port-source.ts` (47): `createPushPortSource({ invoke, createChannel })`. The first `sync` subscribes once through `midi_watch_ports`, and later `sync` calls invoke nothing.
- `apps/desktop/src-tauri/src/main.rs`: the `midi_ports` command (22 reduced it to a call to `list_ports`), and `midi_watch_ports` (48), which takes its snapshot through `list_ports`. 48's `port_watcher.rs` calls `list_ports` only after a debounced CoreMIDI notification, and logs `port watcher pushed inputs=<n> outputs=<n>` or `port watcher refresh skipped: no subscriber`.

Changes:
1. **Wire the push source.** In `apps/desktop/src/main.ts`, replace the `createPollPortSource(…)` argument with `createPushPortSource({ invoke, createChannel: () => new Channel<PortList>() })`. `Channel` comes from `@tauri-apps/api/core`, which `main.ts` already imports. `PortList` is 15's type. Drop the `timers` object and the `window.setInterval` it wraps. Change nothing else in `main.ts`.
2. **Delete the poll.** Delete `apps/desktop/src/webmidi/poll-port-source.ts` and its export. With the module gone, the poll cannot be selected again by mistake. If notifications fail later, reverting this commit brings it back.
3. **Tests that used the poll.** Sort every test under `apps/desktop/src/` that references `createPollPortSource` or `midi_ports` into one of two groups:
   - Tests of the poll itself. Delete them with the module: 15's "Poll" test (one interval, a `midi_ports` invoke per `sync`), 47's "Same results as the poll" test, the `createPollPortSource(…)` call in 15's side-effect test, and the `midi_ports` entry in 15's contract test. The side-effect test keeps its `createWebMidi(…)` and `createPushPortSource(…)` cases.
   - Tests that only used the poll to feed lists to the factory (port diff, transition log, `sync` rejection from 35, and any from 28, 49 or 50). Switch them to `createPushPortSource` with the shared fake channel, or to a minimal fake `PortSource` in the shared fakes helper. Keep every assertion as it is.
   - List each deleted test and assertion by name under `## Comments`.
4. **Rust.** In `apps/desktop/src-tauri/src/main.rs`, delete the `midi_ports` command and its entry in `tauri::generate_handler!`. Keep `list_ports`, `Ports` and `PortInfo`: `midi_watch_ports` and the watcher use them, and so does 39's cleanup inside `list_ports`. The snapshot that `midi_watch_ports` returns is the only one-shot listing left, so no separate one-shot command is kept. If 48's `midi_watch_ports` does not list through `list_ports`, stop and report it under `## Comments`. Fixing it is 48's job.
5. **Leftover mentions.** Some text names `midi_ports` without calling it, and stays: 47's "One subscription" test asserts there is "no `midi_ports` invoke", and comments in 47's `push-port-source.ts` or 48's `port_watcher.rs` may say "the `midi_ports` shape". Keep those tests and do not touch those two files. In `main.rs` and `apps/desktop/README.md`, reword each comment or doc line that names `midi_ports` (48's doc comment on `midi_watch_ports` says every message is "in the `midi_ports` shape") so it names `Ports` instead. Change no code while doing it. List every `midi_ports` line that remains under `## Comments`, with the reason it stays.

No new test. The push behaviour is covered by 47's vitest and 48's cargo tests. `main.ts` is the side-effect entry, which 36 leaves without a unit test. The switch is proven by `tsc` once the poll module is gone, by the greps on the sources and on the built bundle below, and by the dev run.

Check in the running app (no EP-133 needed). Run `pnpm tauri dev` from `apps/desktop`. While checking, add a temporary `eprintln!("list_ports called")` at the top of `list_ports`. Do not commit it. The log file is `F="$HOME/Library/Logs/io.github.diegorv.ep133-studio/EP-133 Studio.log"` (25); dev also prints the lines on its terminal.
1. Idle. Leave the window on the connect screen for 60 s without touching anything MIDI. The log has this run's `[desktop] bootstrap webmidi=installed …` and `[desktop] first requestMIDIAccess: inputs=<n> outputs=<m>` lines (36). The first-access line shows the snapshot from `midi_watch_ports` reached the page. The terminal shows `list_ports called` once after the page loads, and not again in the 60 s. 22's client-creation lines show the two `enumerator` lines at the first listing and no new line in the 60 s.
2. Push. In Audio MIDI Setup, choose Window → Show MIDI Studio, double-click "IAC Driver" and flip "Device is online" twice, 5 s apart. Each flip gives 34's `coremidi #` lines, then one `port watcher pushed inputs=… outputs=…` line, and no `refresh skipped: no subscriber` line. Any `[desktop] port … appeared|disappeared` lines that follow match the change in the counts. No new 22 client line.
3. Reload. In Web Inspector (right-click → Inspect Element), run `location.reload()` in the console. The log gains a new `[desktop] bootstrap …` and `first requestMIDIAccess …` pair, and one more `list_ports called`. Flip "Device is online" twice again: each flip still gives exactly one `port watcher pushed` line, and the reloaded page logs its port lines.

Paste the lines from the three steps under `## Comments`. The unplug and replug of the EP-133, the 1 s disconnect and `send()` throwing are 57's.

Out of scope:
- Any change to `createPushPortSource`, `applyPortList`, `create-web-midi.ts`, `send-queue.ts` or the rest of `src/webmidi/`, beyond the test migration in item 3.
- Any change to `list_ports`, `port_watcher.rs`, `midi_watch_ports` (beyond item 5's doc comment wording), the notification client (34) or 39's cleanup.
- The stats thread (33) and other timers that do not list ports.
- PLAN.md and POC_REPORT.md.
- Hardware checks (57).

Commands, from the repo root: `pnpm test:desktop`, `pnpm --filter @ep133/desktop typecheck`, `pnpm --filter @ep133/desktop build:polyfill`, `cargo test --locked --workspace --manifest-path apps/desktop/src-tauri/Cargo.toml` and `cargo build --locked --manifest-path apps/desktop/src-tauri/Cargo.toml`. The cargo commands need `apps/desktop/dist/polyfill.js`, so run `build:polyfill` first (36's `build.rs` guard).

**Blocked by:**

- [36: Build the TS polyfill into an embedded IIFE, retire the POC polyfill, keep CI green](36-polyfill-build-pipeline.md)
- [41: R3 run: do CoreMIDI notifications arrive next to midir?](41-r3-hardware-run.md)
- [47: Gated: the factory consumes pushed port lists (the Phase 4 port-diff test)](47-polyfill-port-push.md)
- [48: Gated: a Rust port watcher that debounces notifications and pushes the port list](48-rust-port-watcher.md)

**Unblocks:** 57

**Parallel notes:**
- `src/main.ts` is shared with 44 and 45, which add entries to its `shims` list. This ticket only changes the `ports` argument. Whoever merges second rebases.
- The tests under `src/webmidi/__tests__/` and the shared fakes helper are shared with 28, 35, 49 and 50. Land this after any of them that are in flight, or rebase item 3 onto them.
- `main.rs` (`generate_handler!`) is shared with 21, 39, 48 and 50.

## Acceptance criteria

- [ ] The gate was read. Either this file is `wontfix` with a `Closed at gate: R3 no-go — evidence: …` comment and nothing was built, or the items below hold.
- [ ] `apps/desktop/src/main.ts` passes `createPushPortSource({ invoke, createChannel: () => new Channel<PortList>() })` as `ports`, and `apps/desktop/src/webmidi/poll-port-source.ts` does not exist.
- [ ] `grep -rnE 'createPollPortSource|poll-port-source' apps/desktop/src apps/desktop/src-tauri/src apps/desktop/README.md` and `grep -rn 'setInterval' apps/desktop/src/main.ts apps/desktop/src/webmidi` print nothing.
- [ ] No code calls or registers `midi_ports`: `grep -rnE 'fn midi_ports\b|^\s*midi_ports,' apps/desktop/src-tauri/src` and `grep -rnE "[\"']midi_ports[\"']" apps/desktop/src --exclude-dir=__tests__` print nothing.
- [ ] Every line printed by `grep -rn 'midi_ports' apps/desktop/src apps/desktop/src-tauri/src apps/desktop/README.md` is listed under `## Comments` (item 5), and none is in `main.rs` or `README.md`.
- [ ] After `pnpm --filter @ep133/desktop build:polyfill`, `grep -c 'midi_ports' apps/desktop/dist/polyfill.js` prints `0` and `grep -c 'midi_watch_ports' apps/desktop/dist/polyfill.js` prints at least `1`.
- [ ] `list_ports` is called only from `midi_watch_ports` (through 48's `subscribe`) and from the watcher's refresh in `port_watcher.rs` (`grep -rn 'list_ports' apps/desktop/src-tauri/src`).
- [ ] `pnpm test:desktop` and `pnpm --filter @ep133/desktop typecheck` pass. The only deleted tests and assertions are the poll-specific ones in item 3, each named under `## Comments`. Every other assertion is unchanged.
- [ ] `cargo test --locked --workspace --manifest-path apps/desktop/src-tauri/Cargo.toml` and `cargo build --locked --manifest-path apps/desktop/src-tauri/Cargo.toml` pass.
- [ ] The dev run is pasted under `## Comments`. Idle: the `bootstrap` and `first requestMIDIAccess` lines, one `list_ports called` in 60 s, and no 22 client-creation line after the two `enumerator` lines. Push: one `port watcher pushed` line per IAC flip and no `refresh skipped` line. Reload: the new `bootstrap` and `first requestMIDIAccess` pair, one more `list_ports called`, and one `port watcher pushed` line per flip afterwards.
- [ ] `git diff --stat main` shows no change under `apps/studio/`, to `port_watcher.rs` or `push-port-source.ts`. `grep -rn 'eprintln' apps/desktop/src-tauri/src` prints nothing.
