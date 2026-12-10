# 10: Spike H3: per-page timestamp taps and a join script (throwaway branch)

**Status:** ready-for-agent

**Kind:** spike · **Size:** M · **Wave:** 1 · **Plan refs:** H3, Phase 6, R8, D2

**What to build:**

Phase 6 measures before anything changes (D2). This ticket builds the instrument; the human run and the decision are 20. Chrome reads at about 10 ms per 320-byte page and the POC at about 11.6 ms (D2, POC_REPORT "Transfer rates against Chrome"). The taps must show where that ~1.6 ms goes, one hop at a time.

Branch and scope:
- Branch `spike/h3-taps` from commit `b70a8d3`, the POC exactly as POC_REPORT.md describes it, in its own git worktree: `git worktree add -b spike/h3-taps <path> b70a8d3`. Not from the tip of `main`: 11 renames the POC and 36 deletes `polyfill.js`, so the files below may be gone there. It is never merged: commit locally, do not push, open no PR. 20 runs it from this local branch.
- It instruments the POC as it is at that commit: `apps/desktop/src-tauri/src/main.rs`, `apps/desktop/src-tauri/polyfill.js`, and a throwaway patch to `apps/studio/src/api/ep133/worker.ts`. It does not wait for Phase 1 or 2. The pump it taps (`pump()` in `polyfill.js`) is replaced later by 36, so 20's numbers describe the POC-era path.
- Dev loop: the POC's two terminals from `apps/desktop/README.md` (Vite on port 5185, then `cargo run --manifest-path apps/desktop/src-tauri/Cargo.toml`). `pnpm tauri dev` does not exist at this base.
- Out of scope: the upload path (see Open questions), an `async` variant of `midi_send` (31 makes fixes, 37 re-measures), and any change on `main`.

Correlation key. Only the Worker knows the page index (`readFile` in `worker.ts`: `operation === 0x01`, page `high * 256 + low`). Rust and the polyfill see raw SysEx. Every EP-133 file request frame and its reply carry the same 12-bit request id at bytes 6 and 7: `id = ((frame[6] & 0x1f) << 7) | frame[7]` (`build_request` and `match_response` in `crates/koii-device/src/protocol.rs`). Rust and polyfill taps log that id. The Worker logs the page and the id together, and the join maps id to page. Ids wrap at 4096 (`Protocol::request`), so the join matches each id to the Worker `w_send` with that id nearest in time. Taps skip frames that are not SysEx (`frame[0] !== 0xf0`) or shorter than 9 bytes. The page already forwards only SysEx to the Worker (`onFrame` in `apps/studio/src/api/browser-transport.ts`).

Taps, one line per event:

| Tap | Where | Fields |
|---|---|---|
| `w_send` | `worker.ts`: in `exchange()`, just before `notify({ type: "send" })`, only for page requests from `readFile` | `page`, `id` |
| `pump` | `polyfill.js` `pump()`: just before `invoke("midi_send")`, one line per SysEx message in the batch | `id` |
| `rs_entry` | `main.rs` `midi_send`: first statement, one line per SysEx message. Arrival and start are the same main-thread moment for a sync command | `id` |
| `rs_sent` | `main.rs` `midi_send`: after `connection.send` returns | `id` |
| `rs_cb` | `main.rs` `midi_open_input` callback: first statement | `id`, `host_us` (midir's first callback argument, raw) |
| `rs_chan` | same callback: after `on_message.send` returns | `id` |
| `pf_dispatch` | `polyfill.js` `InputShim.openPort`: first statement of `channel.onmessage` | `id` |
| `w_recv` | `worker.ts` `scope.onmessage`: first statement of the `frame` branch | `id` |
| `w_sil0`, `w_sil1` | `worker.ts` `readFile`: just before and just after `await silence(6, signal)` | `page` |
| `on` | once per side (`rust`, `page`, `worker`) when that side starts with taps on | none |

Line schema, shared by the taps and the join script:
- Every tap line goes to `apps/studio/logs/ep133-debug.log` through the Vite dev sink (`ep133DebugLogPlugin` in `apps/studio/vite.config.ts`) as `<ISO time> [h3] <JSON>`. The join reads lines containing ` [h3] ` and parses the JSON after it. The file also holds the existing Studio trace lines.
- JSON fields: `tap`; `src` (`rust`, `page` or `worker`); `wall_ms` (epoch milliseconds, float); `id` and `page` as in the table; `mono_us` (Rust only: microseconds on an `Instant` taken at process start); `host_us` (`rs_cb` only).
- Clocks: Rust `wall_ms` is the existing `epoch_ms()`. Page and Worker use `performance.timeOrigin + performance.now()`, as the polyfill's `sentMs` does. Hops inside Rust use `mono_us`. Hops that cross Rust and JS, or page and Worker, use `wall_ms`. WKWebView coarsens JS time to 1 ms, so single cross-process deltas can be negative. The join keeps them as they are, so the means over ~2,600 pages stay unbiased.
- `host_us`: find out from midir 0.11.2's CoreMIDI backend which clock it is on, and write the answer in the branch README. If it is the mach host-time base, also log `cb_host_us`, the same clock read at callback entry. The join then prints a `coremidi delivery` row. If not, log `host_us` raw and leave that row out.

Getting the lines out without disturbing the path being measured. No tap may do I/O or IPC per page.
- Rust buffers its lines in memory. A throwaway `h3_drain` command (add it to `invoke_handler`) returns and clears them.
- The polyfill buffers its own lines. Every 5 s, next to the existing `midi_stats` timer, it calls `h3_drain` and POSTs its lines plus Rust's to `/__ep133-debug-log`, as `log()` does. Each POST stays under the sink's 1 MB `DEBUG_LOG_BATCH_LIMIT`.
- The Worker buffers its lines and posts them every 64 pages and in `readFile`'s `finally`, as one `notify({ type: "log", line })` whose `line` joins the lines with `\n`, each built with `debugLine("h3", json)` from `debug-log.ts`. The page forwards them through `appendDebugLines`, which is on in dev mode.
- The existing dev trace (`trace()` in `worker.ts`, the polyfill's `log()` and its 5 s stats line) stays as it is, in both modes. It is part of the baseline for Chrome and the desktop alike.

Taps on and off:
- Rust and polyfill: on when the Rust process starts with `H3_TAPS=1`. Rust tells the polyfill, for example with a second initialization script that sets a global, or a command the polyfill calls once at load.
- Worker: on when Vite starts with `VITE_H3_TAPS=1` (`import.meta.env.VITE_H3_TAPS === "1"`).
- Off is the default. With taps off, no `[h3]` line is written, nothing is buffered, no extra `invoke` or `fetch` happens, and each tap site costs one boolean check.

Join script, on the branch, plain Node with no dependencies, written test-first:
- `node apps/desktop/h3/join.mjs <log file>` prints a plain-text report to stdout. It does not rely on line order, because the sides flush at different times. It sorts by time.
- Reads: a new read starts when a `w_send` page index does not increase. Per read, it prints pages and KB/s. KB/s comes from the existing Worker trace, so it works with taps off too: PCM bytes from `progress: Reading <N> PCM bytes from slot <S>`, divided by the time from that line to `job #<n> read-sample done in <ms> ms`. 1 KB = 1000 bytes; bytes and seconds are printed too.
- Hops, pooled over all reads. Each row has n, mean, p50 and p99 in ms (nearest rank), and its share of the mean worker period. A row is left out when no page has both ends. With page p and the next page p+1:

| Hop | From → to | Clock |
|---|---|---|
| `worker→pump` | `w_send`(p) → `pump`(p) | wall |
| `ipc out` (page → Rust, JSON number arrays) | `pump`(p) → `rs_entry`(p) | wall |
| `midir send` | `rs_entry`(p) → `rs_sent`(p) | mono |
| `device` | `rs_sent`(p) → `rs_cb`(p) | mono |
| `channel send` | `rs_cb`(p) → `rs_chan`(p) | mono |
| `ipc in` (Rust → page, `Channel<Vec<u8>>`) | `rs_chan`(p) → `pf_dispatch`(p) | wall |
| `page→worker` | `pf_dispatch`(p) → `w_recv`(p) | wall |
| `reply→silence` | `w_recv`(p) → `w_sil0`(p) | wall |
| `silence(6)` | `w_sil0`(p) → `w_sil1`(p) | wall |
| `next request` | `w_sil1`(p) → `w_send`(p+1) | wall |
| `outside worker` | `w_send`(p) → `w_recv`(p) | wall |
| `rust turnaround` | `rs_chan`(p) → `rs_entry`(p+1) | mono |

- Totals: `worker period` = `w_send`(p) → `w_send`(p+1), present in both the desktop and Chrome runs. `rust period` = `rs_entry`(p) → `rs_entry`(p+1), desktop only. The report also prints the sum of the means of the ten chained hops (`worker→pump` through `next request`) next to the mean worker period, as a check.
- A Chrome log has only Worker lines. The script prints the Worker rows and totals and exits 0.
- `apps/desktop/h3/join.test.mjs` (`node:test`) runs the script on `apps/desktop/h3/fixture.txt` (not `.log`: the root `.gitignore` ignores `*.log`), a hand-written log with hop values chosen so the expected numbers can be checked by hand. The fixture covers: one desktop read of at least four pages; a Chrome-style read with Worker lines only; a negative cross-process delta, which is kept; lines for a non-page request id, which are dropped; an id reused after the 4096 wrap, mapped to the right page; non-`[h3]` trace lines, including the two KB/s lines.

Runbook: `apps/desktop/h3/README.md` on the branch. Its first line says the branch is throwaway and never merged. It gives the exact commands, which 20 follows as written:
- WASM build and install, as in `apps/desktop/README.md`.
- Desktop, taps on: `VITE_H3_TAPS=1 pnpm --filter @ep133/studio exec vite --port 5185`, then `H3_TAPS=1 cargo run --manifest-path apps/desktop/src-tauri/Cargo.toml`.
- Desktop, taps off: the same two commands without the variables.
- Chrome, Worker taps: quit the desktop app, start Vite with `VITE_H3_TAPS=1`, and open `http://127.0.0.1:5185` in Chrome.
- The read: the 824,952-byte read fixture in slot 099 (POC criterion 4, described in 03's checklist), and the exact UI action that starts one `read-sample` job for it.
- The log: one file per run. Move `apps/studio/logs/ep133-debug.log` aside before each run, and wait 5 s after the read so the last flush lands. Check that every side logged its `on` line in a taps-on run, and that no `[h3]` line exists in a taps-off run.
- The join command: `node apps/desktop/h3/join.mjs <log file>`.
- What `host_us` turned out to be.

**Blocked by:** None (can start immediately)

**Unblocks:** 20

**Parallel notes:** A local throwaway branch, so it causes no merge conflicts on the main line. It touches `main.rs`, `polyfill.js` and `worker.ts` only on that branch. The first real log comes from the human run in 20.

## Acceptance criteria

- [x] Branch `spike/h3-taps` exists locally in its own worktree, based on `b70a8d3`, with every change committed. It is not pushed and has no PR.
- [x] `node --test apps/desktop/h3/join.test.mjs` passes. It was written before `join.mjs` and seen failing. It checks the fixture's per-read pages and KB/s, n, mean, p50 and p99 for every hop and total, the Chrome-style read with Worker rows only, the kept negative delta, the dropped non-page id and the wrapped id.
- [x] `ipc out` and `ipc in` are separate rows in the report
- [x] `cargo build --manifest-path apps/desktop/src-tauri/Cargo.toml` passes on the branch
- [x] `pnpm --filter @ep133/studio typecheck`, `pnpm lint:studio` and `pnpm test:studio` pass on the branch
- [x] Taps off: with `H3_TAPS` and `VITE_H3_TAPS` unset, `git diff main` shows every tap site behind one boolean check, and nothing is buffered, invoked or fetched
- [x] `apps/desktop/h3/README.md` holds the throwaway notice and every runbook item above, and records what `host_us` is

## Open questions

- H3 scope (10/20): include the upload path (-8%) as a second run, or keep it out of scope? Out of scope is the default here. Including it would add Worker taps around the upload's per-page delay (`UploadDelay::Page` in `crates/koii-device/src/protocol/upload.rs`, reached through `SampleUpload` in `worker.ts`) and a write-direction table in the join script.

## Comments

- The instrument is on the local branch `spike/h3-taps` at `4559ce4`, seven commits on top of `b70a8d3`. It is not pushed and not merged, and 20 runs it from this branch.
- Checked on the branch: `node --test apps/desktop/h3/join.test.mjs` passes (9 tests), the desktop crate builds, and the Studio typecheck and tests pass. `pnpm lint:studio` shows only the `noArrayIndexKey` error that already exists at `b70a8d3` and is fixed on the main line. A smoke run without the device logged the `on` lines from the Rust and page sides with the taps on, and no `[h3]` line with them off.
- Not checked: no page tap has fired yet, because that needs the EP-133. The Worker's `on` line and every per-page line first appear in 20's run.
- For 20: `rs_sent` is logged only for immediate sends in `midi_send`. File pages are immediate sends, so the hop table covers them; scheduled notes are not tapped.
- For 20: the `coremidi delivery` row spans the first packet of a reply to the callback at its last packet when the reply arrives in several packets, so it is not CoreMIDI dispatch latency alone. The branch README says so.
- For 20: keep to one `read-sample` job per log file, as the runbook says. If a read fails in a log that holds several reads, the KB/s of the failed read is paired with the next read's end and comes out too low; the hop table is not affected.
