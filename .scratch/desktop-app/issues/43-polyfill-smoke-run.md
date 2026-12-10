# 43: Hardware smoke: the POC's five criteria on the TS polyfill

**Status:** ready-for-human

**Kind:** hardware-verification · **Size:** XS · **Wave:** 5 · **Plan refs:** Phase 2, D8

**What to build:**

A person with the EP-133 and a Mac runs the "43 TS polyfill smoke" row of the Run coverage table in `apps/desktop/HARDWARE_CHECKLIST.md` (03): HC-01 to HC-05, once in `pnpm tauri dev` and once in the release `.app`. They append one Runs entry per build. The items, how to run them and their pass rules are in the checklist. This ticket gives the setup, the order, the evidence in each build and what a failure does. There is no code.

What it proves. It is the first device run of 36's TypeScript polyfill (the `createWebMidi` factory from 15, built into `apps/desktop/dist/polyfill.js` and embedded in place of the deleted `src-tauri/polyfill.js`). HC-05's pattern playback sends timestamped notes through `midi_send` into the Rust scheduler, so it is also the device check of 21's move of the scheduler into `bridge-core` (21 hands that check to this ticket). Run it as soon as its blockers are on main, ideally before 46 lands. 46 changes the wire timestamps, and a failure on a build without 46 points at 36 or 21 only.

Paths used below:
- `LOGS` is `~/Library/Logs/io.github.diegorv.ep133-studio/`. The active file is `EP-133 Studio.log`, rotated files sit next to it (25), so grep `"$LOGS"*.log`.
- `APP` is `/Applications/EP-133 Studio.app` (11).
- `STUDIO_LOG` is `apps/studio/logs/ep133-debug.log`, where the Studio's debug log goes in dev through the Vite route.

Before the run:
1. Check out main with 03, 21 and 36 merged. In that checkout, `test -e apps/desktop/src-tauri/polyfill.js` fails and `test -d apps/desktop/src-tauri/bridge-core` succeeds. Write down `git rev-parse --short HEAD`, `sw_vers -productVersion`, and whether 44, 45 and 46 are in this commit (their ticket status or `git log`). Both builds come from this one commit.
2. Read 36's `## Comments` for 27's case (not needed, polyfill shim, or localhost). It goes in both entries' notes, because it decides the release `.app`'s origin.
3. Read the HC-04 row of the checklist. If it carries 26's expected-failure note for blob downloads and 45 is not in the build, the download half of HC-04 in the release `.app` is recorded as `fail`, expected until 45, and does not block this ticket. The upload half must still pass. tauri dev loads `http://127.0.0.1:5175`, where the POC's blob download worked, so the exception does not apply there.
4. Read the checklist's Reference fixtures section for the read fixture file and the standard pattern's name. If no pattern name is written there yet, this run builds the standard pattern as that section says and writes its name in.
5. One client only: close every Chrome tab with the Studio, the EP Sample Tool and other MIDI apps.

The run:
1. tauri dev. Make sure `lsof -nP -iTCP:5175 -sTCP:LISTEN` prints nothing, then run `pnpm tauri dev` from `apps/desktop`. Run HC-01 to HC-05 in order. Quit the app with ⌘Q and stop the dev command.
2. Release `.app`. `lsof -nP -iTCP:5175 -sTCP:LISTEN` prints nothing again (a running dev build holds the single-instance socket, 23). From `apps/desktop`, run `pnpm tauri build`, then `rm -rf "$APP"` and `cp -R "src-tauri/target/release/bundle/macos/EP-133 Studio.app" /Applications/`. Start it from Finder and run HC-01 to HC-05 in order.

HC-05 uses the standard pattern at 150 and at 179 BPM, Loop on, at least 1 min each, and passes when it is steady by ear with no dropped, doubled or bunched hats (03). The numbers and the Chrome A/B are 52's (HC-33, HC-34), not this run's.

Evidence in each build (03's evidence kinds: `log`, `UI`, `ear`, `file`, `devtools`):
- Both builds: quote the `[desktop] bootstrap webmidi=installed …` start line and the `[desktop] first requestMIDIAccess: inputs=… outputs=…` line from `"$LOGS"*.log` for this session (36). They show the TS polyfill is the one running. A `[tauri-poc]` line in this session means the old polyfill is still embedded; stop and tell the author.
- tauri dev: the Studio's debug log is on in development mode (`apps/studio/src/api/debug-log.ts`), so HC-01, HC-02 and HC-04 also get `log` evidence. Quote the `connect ok in … ms` line, the name-loading job lines and the upload and read-back lines, next to the POC baseline in the checklist. They are in `STUDIO_LOG`, or in `"$LOGS"*.log` if 44 is in the build, because a host sink replaces the dev POST (07).
- Release `.app`: until 44 and 17 land, the Studio writes no log lines in a release build. HC-01 to HC-05 are evidenced by `UI`, `ear` and `file`, as the checklist's evidence column says. HC-01 in this build is the first check that the connected Studio, not only the connect screen, renders on the TS polyfill (36 checks only log lines and the connect screen).
- HC-03 needs `ear` for both the pad and the library slot. The POC heard only the pad.
- HC-04: give the downloaded file's path and size. `afinfo <file>` shows its channels, rate, bit depth and audio byte count.
- If 33 is in the build, also quote one `lateness window` line from the HC-05 playback in each entry. It is context for 52, not a pass rule here.

Must pass: HC-01 to HC-05 in both builds. The only exception is the download half of HC-04 in the release `.app`, under the condition in step 3 above.

When an item fails:
- Record `fail` with what was seen. Copy the devtools console errors: in tauri dev, right-click and Inspect Element; in the release `.app` the same, if 24 kept devtools on. Rerunning it later is a new entry; earlier entries stay as they are (03).
- Add a `## Comments` line here with the item, the build and the evidence, and set the likely owner to `Status: needs-triage` with the same evidence: 36 by default; 27 when only the release `.app` fails with the `midiBrowser` toast or a `navigator.locks` error; 21 when only HC-05 fails (or 46 too, if it is in the build).
- This ticket and 52 stay open until a later entry has a `pass` for every failed item.

Out of scope: HC-06 and HC-07 (the install and single-instance checks are 40's), lateness numbers and the Chrome A/B (52), unplug and replug (40, 54, 57), the save panel (45, 51), and any code change.

**Blocked by:**

- [03: HARDWARE_CHECKLIST.md with the D8 items, the deep-dive additions and a results table](03-hardware-checklist-doc.md)
- [21: Move the scheduler and clock mapping into a bridge-core with no Tauri or midir dependency](21-bridge-core-split.md)
- [36: Build the TS polyfill into an embedded IIFE, retire the POC polyfill, keep CI green](36-polyfill-build-pipeline.md)

**Unblocks:** 52, 54

**Parallel notes:** Edits only the Runs section of `apps/desktop/HARDWARE_CHECKLIST.md` (plus the fixture name if this run builds the standard pattern), and `## Comments` lines here and in any ticket it reopens. Other run tickets only append entries, so the edits do not collide. Can share a session with 40 and 41. If 40 runs on a release `.app` built from a commit with 36 and 21, run HC-01 to HC-05 once on that `.app` and record the results in both 40's entry and this ticket's release entry, with the note "same run as 40's entry". 41 is fine on the tauri dev half.

## Acceptance criteria

- [ ] `apps/desktop/HARDWARE_CHECKLIST.md` has two new Runs entries, each headed with the date, `43` and the same short commit SHA: one with build kind `tauri dev`, one with build kind release `.app`. Each gives the macOS version and has one result row for each id from HC-01 to HC-05, each with an evidence kind from the checklist
- [ ] Each entry's notes give 27's case and whether 44, 45 and 46 are in the build, and quote that session's `[desktop] bootstrap webmidi=installed` and `[desktop] first requestMIDIAccess` lines
- [ ] The tauri dev entry quotes the Studio's `connect ok in … ms` line and the name-loading and upload read-back lines, from `apps/studio/logs/ep133-debug.log` or from the log file if 44 is in the build
- [ ] HC-01 to HC-05 are `pass` in both entries. The only allowed exception is the download half of HC-04 in the release `.app`, recorded as `fail` and expected until 45, when the HC-04 row carries 26's expected-failure note and 45 is not in the build
- [ ] HC-03 is evidenced by ear for both the pad and the library slot. HC-04 gives the downloaded file's path, size and format. HC-05's Measurements give the pattern name, both tempos and the duration at each
- [ ] Every must-pass item that failed on the way has a `## Comments` line here naming the ticket that was set to `needs-triage`
- [ ] `git diff --name-only` for the run's commit lists only `apps/desktop/HARDWARE_CHECKLIST.md` and ticket files under `.scratch/desktop-app/issues/`

## Open questions

- Should 46 wait for this run (add 43 to 46's Blocked by)? Yes: a failure here can only come from 36 or 21, and the old epoch wire format is checked on the device before 46 replaces it. The cost is that 46, then 50 and 54, wait for a hardware session as well as for 21 and 36. No: 46 starts as soon as 21 and 36 land, and if it is in the build when this runs, a HC-05 failure has three suspects (21, 36, 46). 52 waits for both 43 and 46 either way.

## Comments

- Author's answer (2026-12-10): no, 46 does not wait for this run. 46 starts when 21 and 36 land. If HC-05 then fails with 46 in the build, the suspects are 21, 36 and 46.
