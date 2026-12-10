# 37: Re-measure throughput after the Phase 6 fix

**Status:** ready-for-human

**Kind:** hardware-verification · **Size:** S · **Wave:** 6 · **Plan refs:** Phase 6, H3

**What to build:**

Human with the EP-133. Phase 6 says a fix is "made, then measured again". 31 makes at most one fix, as a single commit inside `apps/desktop`. This ticket reads the sample fixture without that commit and with it, in one sitting. It then keeps or reverts the commit by the rule below and records the result.

Gate. Read 31's file first.
- 31 closed at its gate: 31 has already set this file to `Status: wontfix` and added a `Closed at gate:` comment under `## Comments`. Nothing runs.
- 31's `## Comments` has `Fix: Option <A|B|C> — commit <sha> — …`: run this ticket with that `<sha>`.
- 31 is `Status: needs-triage` with no `Fix:` line (the raw invoke body for `ipc out`, or an Option C that SPIKE_H3.md left without concrete code): do not run. Leave this file unchanged and blocked until 31 resolves into one of the two cases above.

Why the "before" is measured again. 20's figures in `apps/desktop/SPIKE_H3.md` come from the POC-era bridge and `polyfill.js` on the `spike/h3-taps` branch, in another session. Since then 21 has moved `midi_send`'s loop into bridge-core and 36 has replaced `polyfill.js` with the TS factory, so 20's taps-off numbers are no valid baseline. Both desktop arms here run on the main line, which has no taps, so "taps off" needs no switch. 20's figures stay in SPIKE_H3.md as context. This ticket does not use `spike/h3-taps`.

Setup:
- A checkout of `main`, set up as `apps/desktop/README.md` says (`pnpm install --frozen-lockfile`, the WASM toolchain). Every desktop arm runs `pnpm tauri dev` from `apps/desktop`, the same build kind as 20. Its `beforeDevCommand` rebuilds the WASM and the polyfill, so switching commits needs no other build step.
- The read fixture from `apps/desktop/HARDWARE_CHECKLIST.md` ("Reference fixtures"): the WAV with 824,952 bytes of audio in slot 099.
- One client at a time. No Chrome tab with the Studio during the desktop arms, the desktop app quit before the next arm starts, and no EP Sample Tool or other MIDI app. Same device state for every arm: no project change and no power cycle. Leave the Mac's clock alone during the session.

One read: in the sample library, select slot 099 and press "Download". If a save panel opens, save anywhere. The panel falls outside the measured span.

KB/s per read comes from the Worker trace (`apps/studio/src/api/ep133/worker.ts`). Take the PCM bytes from `progress: Reading 824952 PCM bytes from slot 99`, and divide them by the time from that line's timestamp to the timestamp of the next `job #<n> read-sample done in <ms> ms` line. 1 KB = 1000 bytes, the same as 10's join script, so the figures compare with SPIKE_H3.md. The progress line also confirms that slot 099 still holds the fixture. The Worker traces only in dev mode, which is why every arm uses the dev server. The lines land in `apps/studio/logs/ep133-debug.log` through the Vite route. In a desktop arm, once 44 has landed, they land in the desktop log in `~/Library/Logs/io.github.diegorv.ep133-studio/` instead. Move the log aside after each arm so each arm's reads stay apart.

Runs. At least 3 reads per arm, in this order. Keep every read and drop no outliers.
1. Parent: `git checkout <sha>^`, then `pnpm tauri dev`, "Auto-connect EP-133", and the reads.
2. Fix: quit the app, `git checkout <sha>`, then `pnpm tauri dev`, "Auto-connect EP-133", and the reads.
3. Chrome: quit the app, run `pnpm --filter @ep133/studio dev`, open its URL in Chrome, connect, and do the reads. Record the Chrome version. This arm is for the record only and does not enter the decision.

Runs 1 and 2 leave the checkout on a detached HEAD. After the Chrome arm, run `git checkout main` before the revert and the record commit, so neither lands on a detached HEAD.

Decision. For each desktop arm, take the mean of its per-read KB/s, and take its spread (max minus min).
- Keep the commit if the fix mean exceeds the parent mean by more than the larger of the two spreads.
- Otherwise revert it. A fix that is no faster still carries 31's costs. For Option A, those costs are that batch order rests on the factory's one-in-flight guard, and that `midi_close_output` can overtake an in-flight batch.

Revert, if the decision is revert: `git revert <sha>` on `main`, as its own commit. If 46 or 50 have since changed the same lines, remove only the fix's own change and keep theirs. Then run these from the repo root, and they must pass: `pnpm --filter @ep133/desktop build:polyfill`, `cargo test --locked --workspace --manifest-path apps/desktop/src-tauri/Cargo.toml`, `pnpm test:desktop` and `pnpm --filter @ep133/desktop typecheck`. An agent may make the revert from the decision recorded here.

Record, in one commit made after the revert, if there is one:
- `apps/desktop/SPIKE_H3.md`: a section "Re-measure (37)" with the date, `<sha>` and its option, the parent SHA, and the macOS and Chrome versions. For each arm, it gives the read count, the KB/s per read, the mean and the spread. It also gives the fix minus the parent, in KB/s and in %, and the gap still left to Chrome (the Chrome mean minus the mean of the kept arm). Last, it gives the decision with the numbers the rule used, and the revert SHA if the commit was reverted.
- `apps/desktop/HARDWARE_CHECKLIST.md`: one new entry under Runs for HC-35 (record only), with each arm's build and KB/s per read in its Measurements block.
- This file: under `## Comments`, `Result: <keep|revert> — fix <mean> KB/s, parent <mean> KB/s, larger spread <spread> KB/s — revert <sha|none>`.

Out of scope: any code change other than the revert; the upload path; a release-build measurement (54 records HC-35 in the release `.app`); and edits to PLAN.md or POC_REPORT.md.

**Blocked by:**

- [31: Gated: the Phase 6 throughput fix inside the desktop app](31-gated-throughput-fix.md)

**Unblocks:** 54

**Parallel notes:** A second client corrupts the figures, so this never runs in the same sitting as H2 (19) or another timing run (52, 54, 56). Run it before 46 and 50 land if possible, so that a revert applies cleanly. If this ticket reverts Option A, 50 has no `(async)` attribute to keep.

## Acceptance criteria

- [ ] If 31 closed at its gate, this file is `Status: wontfix` with its `Closed at gate:` comment, and nothing else was run or recorded
- [ ] If 31 is `needs-triage` with no `Fix:` line, nothing was run and this file is unchanged
- [ ] Otherwise, SPIKE_H3.md has the "Re-measure (37)" section with at least 3 reads for each of the parent, fix and Chrome arms, all from one sitting with the same device state, giving the per-read KB/s, the means and the spreads
- [ ] Every read's log has `Reading 824952 PCM bytes from slot 99`
- [ ] The section's decision follows the rule, with the means and spreads it used
- [ ] If reverted: `git log --oneline main` shows the revert of `<sha>`, and the four commands above pass after it
- [ ] `HARDWARE_CHECKLIST.md` has one new Runs entry for 37 covering HC-35, and earlier entries are unchanged
- [ ] This file's `## Comments` has the `Result:` line, and the record commit's `git show --stat` lists only `SPIKE_H3.md`, `HARDWARE_CHECKLIST.md` and this file

## Open questions

- Keep/revert bar: the default is that the fix mean beats the parent mean by more than the larger spread, with at least 3 reads per arm (about 30 s per read). A fixed bar, such as at least 3% of the parent mean, is simpler to read but ignores noise. Five reads per arm tighten the spread but cost about a minute more per arm. A separate question: should an Option A that is no faster be kept anyway, because it frees the main thread? The default reverts it, because of the ordering costs above. Confirm before the run.

## Comments

- Author's answer (2026-12-10): the default bar is confirmed. The fix mean must beat the parent mean by more than the larger spread, with 3 reads per arm. An Option A that is no faster is reverted.
