# 19: Spike H2: the desktop app and Chrome on one EP-133

**Status:** ready-for-human

**Kind:** spike · **Size:** M · **Wave:** 2 · **Plan refs:** H2, Phase 5, R5, D5

**What to build:**

Human with the EP-133. Run the desktop app and the Studio in Chrome on one device, record what the desktop's Worker sees, and write `apps/desktop/SPIKE_H2.md`. Ticket 30 reads that note to choose between the 5d warning and a connect-screen note (R5), and to set the counter's constants.

What the desktop can observe, from the code:
- CoreMIDI delivers the EP-133's replies to every client, so the desktop's Worker also gets Chrome's replies.
- With no exchange open (`receive` unset in `apps/studio/src/api/ep133/worker.ts`), the `frame` branch traces `ignored frame from the EP-133 (<n> bytes)`. After 09 it also traces `unexpected frames: <count> in <windowMs> ms`, or `frame inside the grace window, not counted`. 09's placeholder constants are a 5-frame threshold, a 2000 ms window and a 3000 ms grace window. The counter's report reaches the transport, but nothing shows it until 30.
- During an open exchange, a frame that doesn't match the request is dropped: `FileProtocol.receive` in `crates/koii-wasm/src/device.rs` returns nothing, and the `receive` closure in `exchange()` emits no trace. The counter never sees these frames.
- The reply matcher (`match_response` in `crates/koii-device/src/protocol.rs`) checks only the request id. Every session's ids start at 0x300, so Chrome's reply can be taken as the desktop's. That shows up as a wrong-content error (for example "unexpected answer about node", "metadata came back out of order", or "arrived damaged" on a read), not as a timeout. An internal-error frame from the device fails any open exchange, whatever its id.

Setup, from the repo root, on main with 09 merged:
1. Throwaway branch for the tap. It is committed there, never merged, and the note links it. In `exchange()` in `worker.ts`, when `protocol.receive(bytes)` returns `undefined`, add a `trace` call with the text `h2: unmatched frame during <request> (<n> bytes)`, built from the closure's `request` and `bytes.length`. That shows Chrome's frames landing during the desktop's own exchanges. A matching reply that arrives in the 2.5 s grace after the first timeout also returns `undefined`, so it shows up as unmatched too.
2. Desktop app under tauri dev, from the branch. If 11 has landed, run `pnpm tauri dev` from `apps/desktop`. Otherwise use the two-terminal flow in `apps/desktop/README.md` (build the WASM, run `vite --port 5185`, then `cargo run`). Its Studio is a development build, so the Worker's lines reach `apps/studio/logs/ep133-debug.log` without 5b. A release `.app` does not log the Studio lines.
3. Chrome on a production build, so its Studio logs nothing. `debugLogEnabled` in `apps/studio/src/api/debug-log.ts` is `MODE === "development"`. Every dev server appends to that one log file, and its lines carry no client id. Run `pnpm --filter @ep133/studio build`, then `pnpm --filter @ep133/studio exec vite preview --port 4173`, and open http://127.0.0.1:4173 in Chrome. The port flag is required, because the preview config also takes 5175 with `strictPort`. Never open Chrome on the desktop's dev server (5185, or 5175 after 11). Allow MIDI when Chrome asks. Use one Chrome tab, and keep the EP Sample Tool and other MIDI apps closed.
4. Every job in this spike only reads from the device. Run no upload, delete, rename or backup in either client.

Runs. Before each run, truncate the log (`: > apps/studio/logs/ep133-debug.log`), and copy it aside afterwards. Use the Studio's UI names: "Auto-connect EP-133", "Disconnect", the sample library's "Refresh sample library" button, and its "Download" button.
- Control, desktop only, once. Connect the desktop app, refresh the sample library, download a sample of about 800 KB, then stay idle for 2 min. Use slot 099's read fixture if 03's checklist names it. Otherwise use any sample of that size, and use the same one in every run. This run gives the single-client noise floor.
- Idle, 3 times. The desktop app is connected and idle. In Chrome, connect, refresh the sample library, wait for it to finish, then close the tab.
- Mid-transfer, 3 times. Connect Chrome first, with no job running. In the desktop app, start the download of the same sample (about 30 s at the POC's 27.5 KB/s). Once its progress moves, refresh the sample library in Chrome. Close the tab when both jobs have ended.

After each two-client run, close the Chrome tab, then refresh the sample library in the desktop app. Count the device as wedged if that refresh does not finish without an error within 60 s. To recover, try these in order and stop at the first that works: Disconnect, then Auto-connect EP-133 in the desktop app; quit and restart the desktop app; switch the EP-133 off and on.

Record, per run, in the note:
- From the desktop log only: the number of ignored-frame lines; the first and last timestamps and frames per second; the highest `<count>` the counter lines reached; the number of grace-window lines and `h2: unmatched frame` lines. Quote a short excerpt, and keep the full logs out of git (`*.log` is ignored).
- The desktop job's outcome, with the exact error text if it failed.
- Chrome's outcome, with the exact error text if it failed.
- Wedged or not, and which recovery step worked.

The counter lines count within 09's placeholder 2000 ms window. To try another window, count the ignored-frame timestamps instead.

Write `apps/desktop/SPIKE_H2.md`. Start it with these four lines, so 30 can read them:
- `R5 verdict: keep` or `R5 verdict: shrink`. Use PLAN.md H2 step 4's rule. Shrink if any run wedged the device while the desktop log showed no counted unexpected frame in that run. Otherwise keep.
- `Proposed threshold: <N> frames`, and `Proposed window: <T> ms`. Choose them above the control run's highest count and below the lowest peak among the idle runs. Say whether the 3000 ms grace placeholder needs to change.
- `Open-exchange interference: yes` or `no`. Yes if any mid-transfer run logged `h2: unmatched frame` lines, or if its desktop job failed. This is 30's third branch.

Then add the per-run table, the setup (commit SHA, the tap branch, macOS and Chrome versions, the desktop run flow used), and the excerpts.

Out of scope: any change merged to main other than the note, including PLAN.md (04 owns it), the checklist and the counter constants (30 sets them).

**Blocked by:**

- [09: 5d: count unexpected frames in the Worker and report them to the transport](09-studio-unexpected-frame-counter.md)

**Unblocks:** 30, 61

**Parallel notes:** A second client corrupts timing and throughput numbers, so never run this in the same session as 20, 37, 52, 54 or 56. Before any other hardware run that follows in the same sitting, close Chrome and switch the EP-133 off and on.

## Acceptance criteria

- [ ] `apps/desktop/SPIKE_H2.md` starts with the `R5 verdict`, `Proposed threshold`, `Proposed window` and `Open-exchange interference` lines, each with a value
- [ ] The note has the control run, three idle runs and three mid-transfer runs. Each has the ignored-frame count, frames per second, peak counter count, grace and unmatched line counts, both clients' job outcomes with error text, and wedge and recovery
- [ ] The recorded counter values come only from the desktop client: Chrome ran a production build from `vite preview` on port 4173, and the note says so
- [ ] The threshold and window are justified against the control run and the idle runs, and the verdict follows the rule above
- [ ] The tap lives only on the throwaway branch, which the note names. The commit on main touches only `apps/desktop/SPIKE_H2.md` (`git show --stat HEAD`)

## Open questions

- Mid-transfer job: is a read enough, or should one mid-transfer run also upload to an empty slot (then delete it)? A read keeps the device's content safe, but it can't show whether another client can corrupt a write. An upload answers that, at the risk of a half-written slot and a wedge mid-write.

## Comments

- Author's answer (2026-12-10): a read is not enough. One mid-transfer run also uploads to an empty slot and deletes it afterwards, accepting the risk of a half-written slot and a wedge mid-write. For that one run this overrides setup step 4 ("Every job in this spike only reads"). 30, 61 and 38 wait for the note.
