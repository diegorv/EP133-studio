# 31: Gated: the Phase 6 throughput fix inside the desktop app

**Status:** ready-for-agent

**Kind:** task · **Size:** S · **Wave:** 5 · **Plan refs:** Phase 6, H3, D2, D7, R8

**What to build:**

Phase 6 makes at most one fix, and only inside `apps/desktop`. 20 measured where the desktop app loses time on each 320-byte read page and recorded the decision in `apps/desktop/SPIKE_H3.md`. This ticket reads that decision, then either makes the one fix it names or closes. 37 re-measures the fix on the device and keeps or reverts it.

Gate. Read the decision and the dominant row in `apps/desktop/SPIKE_H3.md`, then act on the matching line:

| Decision in SPIKE_H3.md | This ticket |
|---|---|
| accept: `silence(6)`, no dominant row, or an unattributable result | Close at the gate. |
| Studio/Worker proposal: `reply→silence`, `next request`, or page-side time in `browser-transport.ts` | Close at the gate. The proposal lives in SPIKE_H3.md; 31 makes no Studio or Worker change. |
| `midir send` | Option A below. |
| `ipc in` or `channel send` | Option B below. |
| `ipc out`, and the author said no to a raw invoke body (20's open question) | Close at the gate. |
| `ipc out`, and the author said yes | Do not start. Set `Status: needs-triage` and add a comment saying the raw invoke body needs its own scope: a binary format for `midi_send` that carries the id, bytes, deadline and clear, read through `tauri::ipc::Request` and `InvokeBody::Raw`. It changes the same wire contract as 46 and 50, so it does not fit this ticket's size. |
| `worker→pump` or `page→worker`, with the time inside the POC `polyfill.js` | Option C below. |

To close at the gate, set `Status: wontfix` and append under `## Comments`: `Closed at gate: <decision and dominant row> — evidence: apps/desktop/SPIKE_H3.md`. Close 37 the same way, in its own file. Dependents count a ticket closed this way as satisfied.

20 measured the POC-era path: the `pump()` in `polyfill.js` and the bridge as it was before 21. By the time this ticket runs, 21 has moved `midi_send`'s loop into `send_batch` in `apps/desktop/src-tauri/bridge-core/`, and 36 has replaced `polyfill.js` with the TS factory in `apps/desktop/src/webmidi/`. The Rust command names and the hops 20 timed on the Rust side are unchanged. For a page-side row, first check that the code 20 blamed still exists in the factory (Option C).

Option A: `#[tauri::command(async)]` on `midi_send`.
- In `apps/desktop/src-tauri/src/main.rs`, change `#[tauri::command]` on `midi_send` to `#[tauri::command(async)]`. Keep it a plain `fn`, not `async fn`: the body has no `.await` and holds the `std::sync::Mutex` in `SharedOutputs`. Nothing else changes.
- Effect: without `async`, a command runs on the main thread, which it shares with WKWebView and the CoreMIDI notifications (H3, [Calling Rust](https://v2.tauri.app/develop/calling-rust/)). With the attribute, the body runs inside a future on Tauri's async runtime. The dispatch hop (`ipc out`) does not get shorter. The send itself takes the same time on another thread, which is why 37 decides whether the fix stays.
- Ordering. Tauri may now run two `midi_send` calls at once, so batch order depends on the factory never having two in flight. 15's vitest `keeps one midi_send in flight` (in `apps/desktop/src/webmidi/__tests__/`) is the guard, and it must stay green. Order inside a batch, and against due scheduled entries, is `send_batch`'s and is covered by 21's bridge-core tests. `midi_send` and the scheduler thread already share the same `Outputs` lock, so their relation does not change.
- The other commands stay sync on the main thread. A `midi_close_output` invoked while a batch is in flight can now run before that batch, which then fails with "MIDI output is not open". This already happens to messages still waiting in the page queue, and the Studio closes its ports only on disconnect (`browser-studio-transport.ts`). Say so in the commit message. Add no code for it.
- The IPC one-way stat is taken at the start of the body. From now on it includes the hop onto the runtime.
- No new test. The change has no behaviour a unit test can observe without the Tauri runtime. The guards are the existing suites named above, and the effect is measured by 37.

Option B: a raw-byte inbound channel.
- In `midi_open_input` in `main.rs`, change `on_message: Channel<Vec<u8>>` to `Channel<InvokeResponseBody>` (`tauri::ipc::InvokeResponseBody`), and send `InvokeResponseBody::Raw(bytes.to_vec())` from the midir callback. A `Channel<Vec<u8>>` goes out as a JSON number array. A raw body arrives in JS as an `ArrayBuffer`. Tauri 2.13 still delivers raw payloads under 1024 bytes through `eval`, as `new Uint8Array([…]).buffer` (`MAX_RAW_DIRECT_EXECUTE_THRESHOLD` in [`ipc/channel.rs`](https://docs.rs/tauri/2.13.0/src/tauri/ipc/channel.rs.html)), and EP-133 frames are below that. D2 therefore expects a small gain.
- Factory: the channel payload type in `WebMidiDeps.createChannel` (`create-web-midi.ts`) becomes `ArrayBuffer`. The input port in `ports.ts` still dispatches `midimessage` with `data` as a `Uint8Array` over those bytes.
- Test first. Change 15's input test so the fake channel delivers `new Uint8Array([0xf0, 1, 0xf7]).buffer`. It must fail `pnpm --filter @ep133/desktop typecheck` before the type changes. Then make it pass, with the handler and the `addEventListener` listener both getting a `Uint8Array` equal to `[0xf0, 1, 0xf7]`. 15's type-only check, that `Channel` from `@tauri-apps/api/core` satisfies `WebMidiDeps`, must still pass.
- The outbound direction (`midi_send`'s JSON arguments) does not change.

Option C: page-side JS in the factory.
- SPIKE_H3.md names the code in `polyfill.js` that took the time. Find its counterpart in `apps/desktop/src/webmidi/`: `send-queue.ts` for `worker→pump`, and the input dispatch in `ports.ts` for `page→worker`.
- If that code no longer exists, for example the POC pump's per-batch stats that 36 removed, close at the gate with that reason. If SPIKE_H3.md names no concrete code, set `Status: needs-triage` and say what is missing.
- Otherwise make that one change. If it changes anything a test can observe, write the vitest first and see it fail. If it does not, 15's suite is the guard and must stay green.

For every option:
- The fix is one commit with nothing else in it, so 37 can build the fix and its parent on the same device state, and revert the commit cleanly.
- After the commit, append under `## Comments`: `Fix: Option <A|B|C> — commit <sha> — dominant row <row> in SPIKE_H3.md`.

Out of scope: Studio or Worker changes, the raw invoke body for `midi_send`, the 6 ms `silence(6)` pause, the upload path unless SPIKE_H3.md decided on it, and any measurement on the device (37).

**Blocked by:**

- [15: Desktop TS/Vitest scaffold and the createWebMidi factory with POC parity](15-webmidi-factory-scaffold.md)
- [20: Spike H3 run: attribute the per-page overhead and decide Phase 6](20-h3-hardware-run.md)
- [21: Move the scheduler and clock mapping into a bridge-core with no Tauri or midir dependency](21-bridge-core-split.md)
- [36: Build the TS polyfill into an embedded IIFE, retire the POC polyfill, keep CI green](36-polyfill-build-pipeline.md)

**Unblocks:** 37

**Parallel notes:** 21 owns the `midi_send`/scheduler refactor and 36 owns the factory's wiring; both have landed. 46 runs in the same wave. It renames `midi_send`'s fields in `main.rs` and `send-queue.ts`, so serialize with it, and whoever lands second rebases. 50 comes later and changes `midi_send`'s return type. It must keep the `(async)` attribute if Option A landed. Option B touches `ports.ts`, which 28, 35, 47 and 49 also edit.

## Acceptance criteria

- [ ] This ticket's `## Comments` records the gate outcome with the dominant row from `apps/desktop/SPIKE_H3.md`: a `Closed at gate:` line with `Status: wontfix` (and 37 closed the same way), a `needs-triage` comment, or a `Fix:` line with the commit SHA
- [ ] If Option A: `grep -n "tauri::command(async)" apps/desktop/src-tauri/src/main.rs` shows only `midi_send`, and `midi_send` is still a plain `fn`
- [ ] If Option B: the changed input test was seen failing first. `grep -n "Channel<Vec<u8>>" apps/desktop/src-tauri/src/main.rs` prints nothing
- [ ] If Option C: the change is in `apps/desktop/src/webmidi/`, and any behaviour change has a vitest that was seen failing first
- [ ] If a fix was made, these pass from the repo root: `pnpm --filter @ep133/desktop build:polyfill` (36's script, needed by the build guard), then `cargo test --locked --workspace --manifest-path apps/desktop/src-tauri/Cargo.toml` (it includes 21's bridge-core tests), `pnpm test:desktop` (it includes `keeps one midi_send in flight`) and `pnpm --filter @ep133/desktop typecheck`
- [ ] If a fix was made: `pnpm tauri dev` in `apps/desktop` starts the app with no panic in the terminal, and the connect screen appears (agent check, no device)
- [ ] If a fix was made: `git show --stat <sha>` lists only the files of that option, and no file under `apps/studio/`
