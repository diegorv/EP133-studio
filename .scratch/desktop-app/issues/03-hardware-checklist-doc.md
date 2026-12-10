# 03: HARDWARE_CHECKLIST.md with the D8 items, the deep-dive additions and a results table

**Status:** ready-for-agent

**Kind:** task · **Size:** S · **Wave:** 1 · **Plan refs:** D5, D6, D7, D8, D9, Phase 1, Phase 2, Phase 4, Phase 5, Phase 6, Phase 7, H1, H2, H3, R3, R4, R10

**What to build:**

Create `apps/desktop/HARDWARE_CHECKLIST.md`, next to PLAN.md. Doc only. Every hardware run ticket runs from this file and records its results in it. The run tickets cite the item ids below rather than restating the items, so the ids are fixed here, before the file exists. Ids never change: a later item takes the next free number, and a dropped item stays listed as retired.

The file has these sections, in this order.

**1. How to use it.** A short paragraph. A run looks up its ticket in Run coverage, runs those ids, and appends one entry under Runs. Rerunning a failed item means a new entry; earlier entries are never edited. One client only (no Chrome tab with the Studio, no EP Sample Tool) unless the item says otherwise.

**2. Items.** One table with these columns: id, item, how to run it, pass rule, evidence. Use the ids, items and pass rules below. Write the "how to run" text in one or two sentences, with the Studio's UI names (quoted below where they matter). "Same as Chrome" means the result the Studio gives for the same action in Chrome.

The POC's five criteria (D8, POC_REPORT.md "Hardware results"):

| Id | Item | Pass rule |
|---|---|---|
| HC-01 | Connect: start the app and run "Auto-connect EP-133" | The Studio shows the device connected, the pad groups load, and no error toast appears |
| HC-02 | Sample library: open it and let the names load | Every used slot is listed and gets its name, with no error |
| HC-03 | Audition: a pad, and a slot in the sample library | Both are heard on the device. The POC confirmed the library audition only in the log, so a log line alone is not a pass |
| HC-04 | Upload and download a WAV: upload the read fixture to an empty slot other than 099, download that slot, then delete it | The progress bar moves, the upload ends with no error, and the downloaded WAV is 2 ch, 46,875 Hz, 16-bit with 824,952 bytes of audio |
| HC-05 | Pattern timing: the standard pattern at 150 and at 179 BPM, Loop on, at least 1 min each | Steady by ear, with no dropped, doubled or bunched hats |

Build and launch (D5, D9, Phase 1):

| Id | Item | Pass rule |
|---|---|---|
| HC-06 | Production build: build the release `.app` as the desktop README says, copy it to `/Applications`, quit any dev server, start the app from Finder | The Studio loads (no blank window), and HC-01 passes in this build. A log file appears in `~/Library/Logs/io.github.diegorv.ep133-studio/` |
| HC-07 | Single instance: with HC-06's app running, run `open -n` on the bundle, then run the binary in `Contents/MacOS` directly | Both second copies exit, and the first window comes to the front. A Dock or Finder relaunch is not evidence, because LaunchServices already deduplicates it. Record only: a dev build started next to it exits with status 0 |

Audio input (D9). The sound designer records from the EP-133's USB audio by default (`designer-store.ts`, `startRecording` with `input = "device"`). Tab-audio recording (`getDisplayMedia`) is out of scope (PLAN.md "Out of scope"), so it gets no item.

| Id | Item | Pass rule |
|---|---|---|
| HC-08 | Record from the EP-133: sound designer, Sample tab, "● Record EP-133" | The macOS microphone prompt appears on first use. After allowing, the take records and is kept. A new prompt after a rebuild is expected (D9) and is not a failure |
| HC-09 | Record from the mic: same tab, "Mic" | Same as HC-08 |
| HC-10 | Live strip: the sidebar's "USB" toggle ("Listen EP-133 Audio"), then quit and restart the app | The meter strip shows the EP-133 input after the toggle. After the restart it attaches by itself without a prompt (the Studio auto-starts it only when the microphone permission reads as granted) |

Drag and drop (D6). Ticket 01 turns off Tauri's native drag-drop handler, which changes HTML5 drag and drop for the whole window, so the in-page drags are checked too:

| Id | Item | Pass rule |
|---|---|---|
| HC-11 | A WAV from Finder onto the sample library: the slot list, a slot row, and a bank tab | Each drop starts an upload that completes, same as Chrome |
| HC-12 | A WAV from Finder onto an inspector pad, and onto a pad group | Uploads, then assigns, same as Chrome |
| HC-13 | A library slot row dragged onto an inspector pad, and onto a pad group (`application/x-ep133-slots`) | The slot is assigned, same as Chrome |
| HC-14 | A pattern dragged from the pattern list into the song arranger, then an arranger section dragged to a new position (`text/koii-studio-name`, `text/koii-studio-section`) | The section is added, then moved |

Unplug and replug (D6, Phase 2, Phase 4, H1, R3, R4):

| Id | Item | Pass rule |
|---|---|---|
| HC-15 | Idle unplug: connected, no job running. Unplug, wait 5 s, replug, run "Auto-connect EP-133" | The Studio shows the disconnect and reconnects without an app restart. Record the port ids before and after from the log's port-transition lines, and whether they changed (R4) |
| HC-16 | Unplug during pattern playback, then replug and run Auto-connect | No hang or crash. The disconnect shows within 1 s (required from Phase 4 on; before that, record the delay). The next `send()` throws: the log shows the send failure and the port marked disconnected (from ticket 50 on), or the devtools console shows the throw. Playback works again after Auto-connect. Ticket 50's vitest covers the throw itself; this item checks it on the device |
| HC-17 | Unplug during a file job (a sample-library refresh, a sample read or a backup), then replug and run Auto-connect | The job ends with an error message, or finishes after the reconnect. It never hangs and never reports a success it did not finish. HC-02 works afterwards |
| HC-18 | Client count: device plugged in, app idle, no connect, for 2 min | The CoreMIDI client-creation counter (ticket 22) in the log does not grow |
| HC-19 | CoreMIDI notifications (R3): toggle an IAC bus in Audio MIDI Setup, then unplug and replug the EP-133 three times, once with a pattern playing | Each event produces logged notifications (ticket 34's logger) within 1 s. The sequence goes in Measurements |

Another client on the device (D5, H2, R5):

| Id | Item | Pass rule |
|---|---|---|
| HC-20 | Desktop app connected and idle; the Studio in Chrome, connected to the same device, runs a sample-library refresh | The desktop app shows the "another program may be using the EP-133" warning. If ticket 30 took the R5 path instead, the connect-screen note is present |
| HC-21 | One client only: a normal session that includes a full backup | No "another program" warning appears |

Save as (D6, R10). Run in Chrome and in the desktop app. Backups follow the flow chosen in ticket 16's ADR:

| Id | Item | Pass rule |
|---|---|---|
| HC-22 | A sample WAV, from the sample library and from the Backup & Aliases panel | The save panel opens (desktop: the macOS save panel; Chrome: its native picker), and the WAV is written at the chosen path and opens |
| HC-23 | A multi-sample zip from the sample library | Same as HC-22, and the zip opens |
| HC-24 | Pattern exports (the beat editor's Export menu) and song exports (Download MIDI, Download MusicXML) | Same as HC-22 |
| HC-25 | A full backup ("Backup device") | The file is written, and the backup is marked saved only after the write succeeds. Record the duration and the R10 verdict in Measurements |
| HC-26 | Cancel the save panel | No device job starts (for backups, at the point 16's flow defines), and nothing is marked saved |
| HC-27 | Cancel mid-backup | The backup is not marked saved: no "Device backup complete." toast and no `[worker] job #<n> protect-backup start` line after the Cancel. Record what is left at the destination (a picker-first flow leaves a 0-byte or emptied file), and whether a `capture-backup done` line still follows the Cancel (ticket 29 leaves the Worker capture running to the end; whether it should stop is 29's open question) |
| HC-28 | Failed write: pick a folder, then make it unwritable before the write (for example `chmod a-w` while the capture runs) | The Studio says the write failed, and the backup is not marked saved. If the save panel refuses the folder up front, record that as the result |
| HC-29 | Overwrite: save over an existing file | The panel asks before replacing, and the file then holds the new content |

Long session, timing and throughput (D7, Phase 2, Phase 6, Phase 7, H3):

| Id | Item | Pass rule |
|---|---|---|
| HC-30 | Hidden window: the standard pattern playing, the window minimised (⌘M) for 2 min, then hidden (⌘H) for 2 min | Timing sounds as steady as with the window visible. If ticket 33's histogram exists, record the window p99 for each state |
| HC-31 | Sleep and wake: connected with the standard pattern playing, Apple menu → Sleep, wait 1 min, wake | No burst of notes fires at once on wake (D7). Playback timing is steady once playing again, and the device works after Auto-connect if it dropped |
| HC-32 | A 30-minute session: normal use including at least 10 min of pattern playback and some file jobs (HC-02, HC-04) | No crash, hang, unexpected disconnect or error toast. Timing at the end sounds the same as at the start |
| HC-33 | Lateness: the standard pattern at both tempos, at least 5 min each | The `wake` series is no worse than the baseline (2–4 ms mean, about 5 ms max per 5 s window), or the run ticket's threshold where it sets one. Record mean, p50, p99 and max of the `wake`, `send` and `late_on_arrival` series from ticket 33's `lateness window` and `lateness session` lines, with the QoS state |
| HC-34 | Chrome A/B: the same pattern and tempo in Chrome, then in the desktop app, one connected at a time | No audible difference |
| HC-35 | Throughput: read the read fixture at least 3 times, taps off | Record only: KB/s per read and the read count, next to the baseline and the H3 figures |

**3. Run coverage.** One table: run ticket, build, must pass, record only. Content:

| Run | Build | Must pass | Record only |
|---|---|---|---|
| 40 Phase 1 | release `.app` | HC-01–09, HC-11–14 | HC-10, HC-15 |
| 41 R3 | tauri dev is fine | none | HC-19, then the R3 go/no-go |
| 43 TS polyfill smoke | tauri dev and release `.app` | HC-01–05 | none |
| 52 Phase 2 timing | as the ticket says | HC-33 with QoS on, HC-34 | HC-33 with QoS off |
| 54 Phase 2 robustness | release `.app` (required for HC-35) | HC-01–05, HC-16 | HC-30–32, HC-35 |
| 38 Phase 5 coexistence | release `.app` (tauri dev if it is not ready) | HC-20, HC-21 | none |
| 51 Phase 5 Save as | Chrome and release `.app` | HC-22–29 | backup duration and R10 verdict |
| 37 Phase 6 re-measure | the same build kind as 20's baseline, and Chrome | none | HC-35 |
| 57 H1 and Phase 4 | release `.app` or tauri dev | HC-16 (three times), HC-17, HC-18 | the H1 data in Measurements |
| 56 Phase 7 spin | the spin build | HC-33 at 56's `wake` threshold, HC-34 | HC-33's `send` p99 (sanity line, under 1 ms expected) |

Every id appears in at least one row. Ticket 42 (CI red check) is not a hardware item and is not listed.

**4. Reference fixtures.** Every timing and throughput run (20, 37, 52, 54, 56) uses these, so the numbers compare:
- Read fixture: a WAV with 824,952 bytes of audio (2 ch, 46,875 Hz, 16-bit) in slot 099, as in POC criterion 4. The WAV stays outside the repo. The first run that needs it uploads it to slot 099 and writes the source file name and its `shasum -a 256` into this section. Later runs check that slot 099 still holds it. Same device state every time: one client, no other MIDI app open.
- Standard pattern: straight 16th-note hats (a hat on every step) at 150 BPM and at 179 BPM, Loop on in the transport. Build it once in the beat editor, save it under a fixed name, and write that name into this section.
- The H3 per-hop breakdown lives in `apps/desktop/SPIKE_H3.md`, next to `SPIKE_PROD_BUILD.md`. Ticket 20 writes it. HC-35 and ticket 37 compare against it.

**5. Baseline and evidence.**
- The POC baseline (2026-12-09, POC_REPORT.md), which the pass rules compare against: connect in 39 ms; 535 names in 10.55 s; read 27.5 KB/s against about 32 KB/s in Chrome; upload 32.1 KB/s; lateness 2–4 ms mean and about 5 ms max per 5 s window; IPC about 1 ms mean. Link to the report; do not copy its tables.
- Where the log is: `~/Library/Logs/io.github.diegorv.ep133-studio/` once ticket 25 has landed. Before that, only tauri dev logs, to `apps/studio/logs/ep133-debug.log` through the Vite dev route.
- What a release build logs: only bridge and polyfill lines until ticket 44 (Studio page lines) and ticket 17 (Worker lines) have landed. `apps/studio/src/api/debug-log.ts` turns the Studio log on only in development mode today. Until then, Studio-side evidence (connect time, read KB/s, ignored-frame traces) comes from what the UI shows, or from a tauri dev run.
- The evidence column takes one of: `log` (quote the line), `UI`, `ear`, `file` (path and size), `devtools`.

**6. Runs.** Empty, apart from a commented template. Each run appends one entry, oldest first:
- A heading: date, run ticket, short commit SHA.
- Fixed fields: build kind (`tauri dev`, release `.app` with ad-hoc signing, or Chrome with its version), and the macOS version.
- A results table: id, result, evidence, notes. A result is one of `pass`, `fail`, `skipped` (with the reason) or `n/a`.
- A Measurements block. Fill in only the fields that apply: workload (fixture, tempo, duration); lateness per series and scope (series `wake`, `send` or `late_on_arrival`; scope window or session; QoS on or off; mean, p50, p99, max); KB/s and read count; port ids before and after; the notification sequence with ms offsets; the client counter at the start and the end; backup duration and the R10 verdict.

Out of scope: running any item, editing PLAN.md (ticket 04 edits D8 in parallel), the desktop README (tickets 11, 23, 24 and 25), and any code, script or CI change.

**Blocked by:** None (can start immediately)

**Unblocks:** 20, 26, 38, 40, 41, 43, 51, 54, 57

**Parallel notes:** A new file, so it is fully parallel with 04, which rewords PLAN.md's D8 text but not the items. Run tickets only append entries under Runs, or fill in the fixture fields, so their edits do not collide. Tickets 37, 52 and 56 also use this file (fixtures, HC-33–35), but in the graph they depend on 03 only through other tickets (20, 43).

## Acceptance criteria

- [x] `apps/desktop/HARDWARE_CHECKLIST.md` exists, with the six sections in order: how to use it, items, run coverage, reference fixtures, baseline and evidence, runs
- [x] The items table has HC-01 to HC-35 with the items and pass rules in this ticket, and each of D8's seven hardware bullets maps to at least one id
- [x] The run coverage table lists 37, 38, 40, 41, 43, 51, 52, 54, 56 and 57, and every id from HC-01 to HC-35 appears in at least one row
- [x] The fixtures section defines the read fixture and the standard pattern with setup steps, and names `apps/desktop/SPIKE_H3.md`
- [x] Runs holds only the template, with no invented results
- [x] `git diff --stat` shows only the new file

## Comments

Verified: the six sections are in order, HC-01 to HC-35 match this ticket row by row, run coverage
spans all 35 ids across 37, 38, 40, 41, 43, 51, 52, 54, 56 and 57, the fixtures name `SPIKE_H3.md`,
and Runs holds only the commented template. No item was run. D8's seven bullets map to HC-01–05,
HC-06, HC-15–17, HC-20, HC-11–12, HC-22/25/26 and HC-32.
