# Hardware checklist

## 1. How to use it

Every hardware run starts here. A run ticket looks up its own row in [Run coverage](#3-run-coverage),
runs the ids that row lists, and appends one entry under [Runs](#6-runs). Earlier entries are never
edited: rerunning a failed item means a new entry.

One client only: no Chrome tab with the Studio and no EP Sample Tool, unless an item says otherwise.
Close everything else that holds the MIDI ports first.

The ids are fixed. A later item takes the next free number, and a dropped item stays listed as
retired.

## 2. Items

The items and pass rules are fixed. "Same as Chrome" means the result the Studio gives for the same
action in Chrome.

### The POC's five criteria

| Id | Item | How to run it | Pass rule | Evidence |
|---|---|---|---|---|
| HC-01 | Connect: start the app and run "Auto-connect EP-133" | Start the app and press "Auto-connect EP-133" in the sidebar's connection menu. | The Studio shows the device connected, the pad groups load, and no error toast appears | UI |
| HC-02 | Sample library: open it and let the names load | Open the Sample Library panel and press "Read library"; leave the window alone until the names have arrived. | Every used slot is listed and gets its name, with no error | UI |
| HC-03 | Audition: a pad, and a slot in the sample library | Click a pad in the Pad Bank Snapshot, then select a slot in the Sample Library and press "Audition". | Both are heard on the device. The POC confirmed the library audition only in the log, so a log line alone is not a pass | ear |
| HC-04 | Upload and download a WAV: upload the read fixture to an empty slot other than 099, download that slot, then delete it | In the Sample Library press "Upload" and choose the read fixture; note the empty slot it lands in (not 099). Select that slot, press "Download", then delete it with "Delete" and confirm. | The progress bar moves, the upload ends with no error, and the downloaded WAV is 2 ch, 46,875 Hz, 16-bit with 824,952 bytes of audio | file |
| HC-05 | Pattern timing: the standard pattern at 150 and at 179 BPM, Loop on, at least 1 min each | Load the standard pattern, set "BPM" to 150 and turn on "Loop" in the transport, then play for at least 1 min. Repeat at 179 BPM. | Steady by ear, with no dropped, doubled or bunched hats | ear |

### Build and launch

| Id | Item | How to run it | Pass rule | Evidence |
|---|---|---|---|---|
| HC-06 | Production build: build the release `.app` as the desktop README says, copy it to `/Applications`, quit any dev server, start the app from Finder | Build with `pnpm tauri build`, follow `apps/desktop/README.md` to copy the `.app` to `/Applications`, quit any dev server, and start the app from Finder. Then run HC-01 in this build and check the log folder. | The Studio loads (no blank window), and HC-01 passes in this build. A log file appears in `~/Library/Logs/io.github.diegorv.ep133-studio/` | log |
| HC-07 | Single instance: with HC-06's app running, run `open -n` on the bundle, then run the binary in `Contents/MacOS` directly | With HC-06's app running, run `open -n` on the installed `.app`, then run the binary under `Contents/MacOS` directly. Separately, start a `tauri dev` build next to the release app once and note its exit status. | Both second copies exit, and the first window comes to the front. A Dock or Finder relaunch is not evidence, because LaunchServices already deduplicates it. Record only: a dev build started next to it exits with status 0 | UI |

### Audio input

The sound designer records from the EP-133's USB audio by default (`designer-store.ts`,
`startRecording` with `input = "device"`). Tab-audio recording (`getDisplayMedia`) is out of scope
(PLAN.md "Out of scope"), so it gets no item.

| Id | Item | How to run it | Pass rule | Evidence |
|---|---|---|---|---|
| HC-08 | Record from the EP-133: sound designer, Sample tab, "● Record EP-133" | Open the Sound Designer, go to the "Sample" tab and press "● Record EP-133". Allow the macOS microphone prompt on first use, record a take, and stop it with "■ Stop rec". | The macOS microphone prompt appears on first use. After allowing, the take records and is kept. A new prompt after a rebuild is expected (D9) and is not a failure | UI |
| HC-09 | Record from the mic: same tab, "Mic" | In the Sound Designer's "Sample" tab, press "Mic", record a take and stop it with "■ Stop rec". | Same as HC-08 | UI |
| HC-10 | Live strip: the sidebar's "USB" toggle ("Listen EP-133 Audio"), then quit and restart the app | Turn on the "USB" toggle in the sidebar (its accessible name is "Listen EP-133 Audio") and read the live strip at the bottom of the window, then quit and restart the app. | The meter strip shows the EP-133 input after the toggle. After the restart it attaches by itself without a prompt (the Studio auto-starts it only when the microphone permission reads as granted) | UI |

### Drag and drop

Ticket 01 turns off Tauri's native drag-drop handler, which changes HTML5 drag and drop for the whole
window, so the in-page drags are checked too.

| Id | Item | How to run it | Pass rule | Evidence |
|---|---|---|---|---|
| HC-11 | A WAV from Finder onto the sample library: the slot list, a slot row, and a bank tab | Open the Sample Library and drag a WAV from Finder onto the slot list, then onto one slot row, then onto a bank tab, one drop each. | Each drop starts an upload that completes, same as Chrome | log |
| HC-12 | A WAV from Finder onto an inspector pad, and onto a pad group | With a project loaded, open the Sample Library inspector (the "Pads and waveform" panel) and drag a WAV from Finder onto one pad, then onto one group button A–D. | Uploads, then assigns, same as Chrome | log |
| HC-13 | A library slot row dragged onto an inspector pad, and onto a pad group (`application/x-ep133-slots`) | Drag a slot row from the Sample Library list onto one pad in the inspector, then onto one group button A–D. | The slot is assigned, same as Chrome | UI |
| HC-14 | A pattern dragged from the pattern list into the song arranger, then an arranger section dragged to a new position (`text/koii-studio-name`, `text/koii-studio-section`) | In the Song view, drag a pattern from the Patterns list onto the Song Timeline, then drag the section it created to another position. | The section is added, then moved | UI |

### Unplug and replug

| Id | Item | How to run it | Pass rule | Evidence |
|---|---|---|---|---|
| HC-15 | Idle unplug: connected, no job running. Unplug, wait 5 s, replug, run "Auto-connect EP-133" | With the app connected and idle, unplug the EP-133, wait 5 s, replug it, and press "Auto-connect EP-133". Read the port-transition lines before and after from the log. | The Studio shows the disconnect and reconnects without an app restart. Record the port ids before and after from the log's port-transition lines, and whether they changed (R4) | log |
| HC-16 | Unplug during pattern playback, then replug and run Auto-connect | Start pattern playback, unplug the EP-133, replug it, and press "Auto-connect EP-133". If ticket 50 has not landed, open the devtools console to see the throw. | No hang or crash. The disconnect shows within 1 s (required from Phase 4 on; before that, record the delay). The next `send()` throws: the log shows the send failure and the port marked disconnected (from ticket 50 on), or the devtools console shows the throw. Playback works again after Auto-connect. Ticket 50's vitest covers the throw itself; this item checks it on the device | log |
| HC-17 | Unplug during a file job (a sample-library refresh, a sample read or a backup), then replug and run Auto-connect | Start a "Read library" refresh, a sample read or a "Backup device", unplug mid-job, replug, then press "Auto-connect EP-133" and press "Read library" again. | The job ends with an error message, or finishes after the reconnect. It never hangs and never reports a success it did not finish. HC-02 works afterwards | log |
| HC-18 | Client count: device plugged in, app idle, no connect, for 2 min | Leave the EP-133 plugged in with the app idle and nothing connected for 2 min, then read the CoreMIDI client-creation counter (ticket 22) at the start and the end of the log. | The CoreMIDI client-creation counter (ticket 22) in the log does not grow | log |
| HC-19 | CoreMIDI notifications (R3): toggle an IAC bus in Audio MIDI Setup, then unplug and replug the EP-133 three times, once with a pattern playing | In Audio MIDI Setup, toggle an IAC bus, then unplug and replug the EP-133 three times, one of them with a pattern playing. Read ticket 34's notification logger in the log and write the sequence into Measurements. | Each event produces logged notifications (ticket 34's logger) within 1 s. The sequence goes in Measurements | log |

### Another client on the device

| Id | Item | How to run it | Pass rule | Evidence |
|---|---|---|---|---|
| HC-20 | Desktop app connected and idle; the Studio in Chrome, connected to the same device, runs a sample-library refresh | Connect the desktop app, leave it idle, then connect the Studio in Chrome to the same EP-133 and press "Read library" there. Watch the desktop app's window. | The desktop app shows the "another program may be using the EP-133" warning. If ticket 30 took the R5 path instead, the connect-screen note is present | UI |
| HC-21 | One client only: a normal session that includes a full backup | Run a normal session in the desktop app alone, including a full backup with "Backup device", and watch for the warning. | No "another program" warning appears | UI |

### Save as

Run in Chrome and in the desktop app. Backups follow the flow chosen in ticket 16's ADR.

| Id | Item | How to run it | Pass rule | Evidence |
|---|---|---|---|---|
| HC-22 | A sample WAV, from the sample library and from the Backup & Aliases panel | In Chrome and in the desktop app, select a WAV slot in the Sample Library and press "Download" (or its "⬇ WAV" button), then select a sample in the Backup & Aliases panel and press "⬇ WAV". | The save panel opens (desktop: the macOS save panel; Chrome: its native picker), and the WAV is written at the chosen path and opens | file |
| HC-23 | A multi-sample zip from the sample library | Select several slots in the Sample Library and press "Download (n)". | Same as HC-22, and the zip opens | file |
| HC-24 | Pattern exports (the beat editor's Export menu) and song exports (Download MIDI, Download MusicXML) | In the beat editor open the "Export" menu and pick "MIDI (.mid)", then "XML (.musicxml)"; in the Song view press "Download MIDI" and "Download MusicXML". | Same as HC-22 | file |
| HC-25 | A full backup ("Backup device") | Press "Backup device" in the Backup & Aliases panel, choose a destination in the save panel, and let the capture and the write finish. Record the duration and the R10 verdict in Measurements. | The file is written, and the backup is marked saved only after the write succeeds. Record the duration and the R10 verdict in Measurements | file |
| HC-26 | Cancel the save panel | Press "Backup device", then cancel the save panel; repeat with a sample "Download". | No device job starts (for backups, at the point 16's flow defines), and nothing is marked saved | UI |
| HC-27 | Cancel mid-backup | Press "Backup device", choose a destination, and press "Cancel" in the backup progress while the capture runs. Note what is left at the destination and whether a `capture-backup done` line still follows the Cancel. | The backup is not marked saved: no "Device backup complete." toast and no `[worker] job #<n> protect-backup start` line after the Cancel. Record what is left at the destination (a picker-first flow leaves a 0-byte or emptied file), and whether a `capture-backup done` line still follows the Cancel (ticket 29 leaves the Worker capture running to the end; whether it should stop is 29's open question) | log |
| HC-28 | Failed write: pick a folder, then make it unwritable before the write (for example `chmod a-w` while the capture runs) | Press "Backup device", pick an empty folder in the save panel, and run `chmod a-w` on it while the capture runs. If the panel refuses the folder up front, record that instead. | The Studio says the write failed, and the backup is not marked saved. If the save panel refuses the folder up front, record that as the result | UI |
| HC-29 | Overwrite: save over an existing file | Save a sample WAV, then save it again to the same path and accept the replace prompt; do the same with a backup. | The panel asks before replacing, and the file then holds the new content | file |

### Long session, timing and throughput

| Id | Item | How to run it | Pass rule | Evidence |
|---|---|---|---|---|
| HC-30 | Hidden window: the standard pattern playing, the window minimised (⌘M) for 2 min, then hidden (⌘H) for 2 min | Play the standard pattern, minimise the window with ⌘M for 2 min, then hide it with ⌘H for 2 min. If ticket 33's histogram exists, read the window p99 for each state. | Timing sounds as steady as with the window visible. If ticket 33's histogram exists, record the window p99 for each state | ear |
| HC-31 | Sleep and wake: connected with the standard pattern playing, Apple menu → Sleep, wait 1 min, wake | With the EP-133 connected and the standard pattern playing, choose Apple menu → Sleep, wait 1 min, then wake the Mac. | No burst of notes fires at once on wake (D7). Playback timing is steady once playing again, and the device works after Auto-connect if it dropped | ear |
| HC-32 | A 30-minute session: normal use including at least 10 min of pattern playback and some file jobs (HC-02, HC-04) | Run a 30-minute session of normal use, with at least 10 min of pattern playback and the file jobs from HC-02 and HC-04. | No crash, hang, unexpected disconnect or error toast. Timing at the end sounds the same as at the start | UI |
| HC-33 | Lateness: the standard pattern at both tempos, at least 5 min each | Play the standard pattern at 150 and at 179 BPM for at least 5 min each, then read the `wake` series from ticket 33's `lateness window` and `lateness session` lines, with the QoS state. | The `wake` series is no worse than the baseline (2–4 ms mean, about 5 ms max per 5 s window), or the run ticket's threshold where it sets one. Record mean, p50, p99 and max of the `wake`, `send` and `late_on_arrival` series from ticket 33's `lateness window` and `lateness session` lines, with the QoS state | log |
| HC-34 | Chrome A/B: the same pattern and tempo in Chrome, then in the desktop app, one connected at a time | Play the same pattern at the same tempo in Chrome, then in the desktop app, with one client connected at a time. | No audible difference | ear |
| HC-35 | Throughput: read the read fixture at least 3 times, taps off | Read the read fixture from the Sample Library at least 3 times with taps off, and note the KB/s of each read and the read count next to the baseline and the H3 figures. | Record only: KB/s per read and the read count, next to the baseline and the H3 figures | log |

## 3. Run coverage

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

Every id appears in at least one row. Ticket 42 (CI red check) is not a hardware item and is not
listed.

## 4. Reference fixtures

Every timing and throughput run (20, 37, 52, 54, 56) uses these, so the numbers compare.

- **Read fixture.** A WAV with 824,952 bytes of audio (2 ch, 46,875 Hz, 16-bit) in slot 099, as in
  POC criterion 4. The WAV stays outside the repo.
  - Setup: the first run that needs it uploads it to slot 099, then fills in the two fields below.
  - Later runs check that slot 099 still holds it.
  - Same device state every time: one client, no other MIDI app open.
  - Source file name: to fill in on the first run that uploads it.
  - `shasum -a 256`: to fill in on the same run.

- **Standard pattern.** Straight 16th-note hats (a hat on every step) at 150 BPM and at 179 BPM, Loop
  on in the transport.
  - Setup: build it once in the beat editor, save it under a fixed name, and fill in that name below.
    Every run loads that saved pattern and changes only the tempo.
  - Name: to fill in on the first run.

- **H3 breakdown.** The H3 per-hop breakdown lives in `apps/desktop/SPIKE_H3.md`, next to
  `SPIKE_PROD_BUILD.md`. Ticket 20 writes it. HC-35 and ticket 37 compare against it.

## 5. Baseline and evidence

The POC baseline (2026-12-09, [POC_REPORT.md](POC_REPORT.md), "Hardware results" and "Timing") is
what the pass rules compare against: connect in 39 ms; 535 names in 10.55 s; read at 27.5 KB/s
against about 32 KB/s in Chrome; upload at 32.1 KB/s; lateness of 2–4 ms mean and about 5 ms max per
5 s window; IPC of about 1 ms mean. The report holds the tables; they are not copied here.

Where the log is:

- `~/Library/Logs/io.github.diegorv.ep133-studio/` once ticket 25 has landed.
- Before that, only `tauri dev` logs, to `apps/studio/logs/ep133-debug.log` through the Vite dev
  route.

What a release build logs: only bridge and polyfill lines until ticket 44 (Studio page lines) and
ticket 17 (Worker lines) have landed. `apps/studio/src/api/debug-log.ts` turns the Studio log on only
in development mode today. Until then, Studio-side evidence (connect time, read KB/s, ignored-frame
traces) comes from what the UI shows, or from a `tauri dev` run.

The evidence column takes one of:

- `log`: quote the line.
- `UI`.
- `ear`.
- `file`: path and size.
- `devtools`.

## 6. Runs

<!--
One entry per run, oldest first.

### YYYY-MM-DD, run <ticket>, <short SHA>

- Build: tauri dev | release `.app` (ad-hoc signed) | Chrome <version>
- macOS: <version>

| Id | Result | Evidence | Notes |
|---|---|---|---|
| <id> | pass | ear | |

A result is `pass`, `fail`, `skipped` (with the reason) or `n/a`.

Measurements (fill in only the fields that apply):

- Workload: fixture, tempo, duration.
- Lateness: series (`wake`, `send` or `late_on_arrival`), scope (window or session), QoS (on or off),
  mean, p50, p99, max.
- Throughput: KB/s per read, read count.
- Ports: ids before and after.
- Notifications: the sequence with ms offsets.
- Client counter: start and end.
- Backup: duration, R10 verdict.
-->
