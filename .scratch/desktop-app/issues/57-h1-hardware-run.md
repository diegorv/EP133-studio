# 57: Spike H1 and Phase 4 hardware acceptance: unplug and replug

**Status:** ready-for-human

**Kind:** hardware-verification · **Size:** S · **Wave:** 8 · **Plan refs:** Phase 4, H1, R3, R4

**What to build:**

A person with the EP-133 and a Mac runs the "57 H1 and Phase 4" row of Run coverage in `apps/desktop/HARDWARE_CHECKLIST.md` (03): HC-16 three times, HC-17 and HC-18, plus the H1 data. They append one entry under Runs. The items and their pass rules are in the checklist. This ticket gives the order, the setup, how each check is measured, and what a failure does. There is no code.

Gate. Read 53's status first.
- 53 is done: the **push path**. 48's watcher pushes port lists after CoreMIDI notifications, and the poll is gone.
- 53 is `wontfix` with a `Closed at gate: R3 no-go` comment (41 closes 47, 48 and 53 that way, and says it counts as satisfied for this ticket): the **poll path**. 15's `createPollPortSource` lists ports every 1000 ms through 22's enumerator.
- 53 is still open: do not start.

How the checks are measured:
- **Disconnect delay.** tauri-plugin-log stamps lines to the second (25 keeps its default format), and nothing logs the moment of the unplug. So the delay comes from a video. Film the Mac's USB socket and the Studio's connection menu in one frame with a phone (60 fps if it has it). The delay is the time from the frame where the cable leaves the socket to the frame where the menu label reads "No MIDI device" and its dot turns amber. Count frames and divide by the frame rate.
- **`send()` throws.** The Studio never calls `send()` on a disconnected port. Its file session (`BrowserTransport` in `apps/studio/src/api/browser-transport.ts`) drops the session in the same `statechange` handler, and both `sendMidi` functions swallow throws. So the check is made from the devtools console, with a second access that holds a reference to the EP-133 output. 50 logs the first throw after each disconnect as `output send rejected id=<id>: port disconnected`.
- **Log lines.** Use one build for the whole run. `pnpm tauri dev` from `apps/desktop` is fine and has the web inspector. The release `.app` works too if 24 kept the `devtools` feature (right-click, then Inspect Element). Both write `F="$HOME/Library/Logs/io.github.diegorv.ep133-studio/EP-133 Studio.log"` (25). With 44, the Studio's page and Worker lines land in the same file.

What the log holds:
- 22: one line per midir client created, with the running total and the purpose: `enumerator` (two lines at the first port listing), then `open input <id>` and `open output <id>` at each connect.
- 34: `coremidi #<n> t=…ms dt=…ms <kind> …` event lines and `coremidi #<n> ports inputs=[…] outputs=[…]` lines. `t` and `dt` are in ms and come from a monotonic clock, so they cannot be compared with the Studio's ISO times. Use them only for gaps inside a burst.
- 48 (push path only): `port watcher pushed inputs=<n> outputs=<n>`.
- 15, through 36's `[desktop]` log: `port input|output appeared|disappeared|renamed id=<id> name="<name>"`.
- 39: `closed vanished input|output id=<id>` lines, after the listing that no longer has the id.
- 50: `output send failed id=<id> kind=<kind> count=<n>: <error>` and `port output failed id=<id> …` when a Rust send to the unplugged port fails, and `output send rejected id=<id>: port disconnected` for the first throw.
- The Studio (44): `<ISO time> [device] disconnect: The EP-133 disconnected.`

Get this session's lines (if 41's no-go removed 34's client, start from this session's first line instead):

```sh
start=$(grep -n 'coremidi notification client created' "$F" | tail -n 1 | cut -d: -f1)
tail -n +"$start" "$F" | grep -E 'coremidi #|enumerator|open (input|output)|port (input|output) (appeared|disappeared|renamed|failed)|output send (failed|rejected)|closed vanished|port watcher|disconnect:'
```

Before the run:
1. Check that the blockers are on main, and note the path from the gate.
2. One client only: close any Chrome tab with the Studio and the EP Sample Tool.
3. Start the app with the EP-133 plugged in. Do not connect. Open the devtools console.
4. Write down `git rev-parse --short HEAD`, `sw_vers -productVersion` and the build kind.

The run. Wait at least 5 s after each unplug before replugging, so the listing sees the port gone (a faster replug can go unseen; step 6 tests that on purpose).
1. **HC-18, idle.** Leave the app on the connect screen for 2 min. Note the client total from the last 22 line at the start and the end.
2. **Connect.** Run "Auto-connect EP-133" from the connection menu. In the console, take a reference to the EP-133 output. Do not call `send()` on it yet: an implicit open (35) would add an `open output` client.

   ```js
   navigator.requestMIDIAccess().then((a) => { window.ep = [...a.outputs.values()].find((p) => /ep[\s–-]*133/i.test(p.name ?? "")); console.log(ep?.id, ep?.state); });
   ```

3. **HC-16, three times.** Start 03's standard pattern with Loop on. Start the video, then unplug.
   - When the menu shows "No MIDI device", run `try { ep.send([0x80, 60, 0]); console.log("no throw"); } catch (e) { console.log(e.name); }`. It must print `InvalidStateError`.
   - Replug, wait 5 s, run Auto-connect, start the pattern again and check that it plays. Then run the snippet from step 2 again, for the next unplug.
   - For the third time, replug into a different USB port on the Mac (or through a hub). CoreMIDI may then give the device new ids, which is the R4 case. Write down which port you used.
4. **HC-17.** Open the sample library and start a refresh (HC-02; the POC took about 10 s for 535 names). Unplug about 3 s into it. Wait 5 s, replug, run Auto-connect, and run HC-02 again. Note the message the Studio shows for the job, and whether anything hung.
5. **Counter.** Write down the client total again.
6. **Fast replug (record only).** Connected, with the pattern playing: unplug and replug within about half a second. Record whether the Studio shows a disconnect. If it does not, record whether the pattern sounds on the device again without any action, and whether HC-02 still works. 39 and 49 leave this case to this run.

Pass rules:
- HC-16, each time: the video delay is 1000 ms or less; the console prints `InvalidStateError` and the log has an `output send rejected` line for the EP-133 output's id; Auto-connect reconnects without an app restart, and the pattern plays again. On the poll path, a delay over 1000 ms is recorded as `fail` with the note "poll interval" until the open question is answered.
- HC-17: the checklist's rule. The job ends with an error message, or finishes after the reconnect. It never hangs and never reports a success it did not finish. HC-02 works afterwards.
- HC-18: the client total does not change during the 2 min. Across the whole session there are exactly two `enumerator` lines, and every other creation line is an `open input` or `open output` that follows an Auto-connect.

Record it. In `apps/desktop/HARDWARE_CHECKLIST.md`, append one entry under Runs, as 03's template says: the date, `57` and the short SHA in the heading, then the build kind, the macOS version and the path (push or poll). The results table has the rows `HC-16 #1`, `HC-16 #2`, `HC-16 #3`, `HC-17` and `HC-18`. The Measurements block holds:
- a table with one row per unplug (the three HC-16 unplugs, the HC-17 unplug and the fast replug): video delay in ms; which line came first after the unplug (a 34 burst, 48's push, 15's `disappeared` line or 50's `output send failed`); the 34 kinds in order and the burst span; the 39 lines; the 50 lines; the console result; Auto-connect and playback after;
- the EP-133 input and output ids before and after each replug, the USB port used, and whether they changed;
- whether any Rust send to the unplugged port failed (50's `output send failed` lines). 50 says no one has checked whether `MIDISend` fails for an unplugged destination;
- the HC-17 job, its message and outcome;
- the client total at the start of HC-18, at its end, and after the run;
- the fast-replug result;
- the raw lines from the command above, in a fenced block, with the `coremidi # … ports` lines left out.

On a fail, add a `## Comments` line to the ticket below, with the lines and a pointer to the Runs entry, and set it to `**Status:** needs-triage`:
- the client total grows while idle, or a third `enumerator` line appears: 22;
- a delay over 1000 ms on the push path: 48 (its debounce constants), with the 34 burst lines;
- the console send does not throw `InvalidStateError`, or no `output send rejected` line appears: 50;
- anything else: leave a `## Comments` line here and ask the author which ticket owns it.

If the ids changed in any replug, add a `## Comments` line to [62](62-match-returning-port-by-name.md) with the ids, even when nothing failed: 62 is the gated name fallback, built only when a run records changed ids. If 62 was closed at its gate, set it back to `**Status:** ready-for-agent`. 49 matches by id only, so it needs no line.

Out of scope: any code change, including the poll interval and the debounce constants. HC-15 (idle replug), which 40 runs. Non-EP-133 ports.

**Blocked by:**

- [03: HARDWARE_CHECKLIST.md with the D8 items, the deep-dive additions and a results table](03-hardware-checklist-doc.md)
- [39: Close connections and drop queued sends for ports that disappear](39-vanished-port-cleanup.md)
- [44: The desktop bootstrap supplies the Studio debug sink](44-desktop-debug-sink.md)
- [50: Report Rust send failures per port and mark the port disconnected](50-send-failure-reporting.md)
- [53: Gated: switch to the pushed port source and remove the one-second poll](53-remove-port-poll.md)

**Unblocks:** nothing

**Parallel notes:** Can share a session with 38, 51 or 54, if the build has every blocker of this ticket. After 38's two-client run, close Chrome and switch the EP-133 off and on first. Edits only the Runs section of the checklist, plus `## Comments` and `**Status:**` lines in ticket files, so it does not collide with other run tickets.

## Acceptance criteria

- [ ] `apps/desktop/HARDWARE_CHECKLIST.md` has a new Runs entry headed with the date, `57` and the short SHA. It gives the build kind, the macOS version and the path (push or poll), and has the rows `HC-16 #1` to `#3`, `HC-17` and `HC-18`, each with a result and evidence
- [ ] All three HC-16 rows pass: video delay of 1000 ms or less, `InvalidStateError` in the console with an `output send rejected` line in the log, and a reconnect through Auto-connect with the pattern playing again
- [ ] The ids before and after each replug are recorded, with the USB port used and whether they changed. If they changed, Auto-connect still reconnected. If they never changed, the entry says so
- [ ] HC-17 passes by the checklist's rule, and the job's message and outcome are recorded
- [ ] HC-18 passes: the client total does not change during the 2 idle minutes, the session has exactly two `enumerator` lines, and the totals are recorded
- [ ] The Measurements block has the per-unplug table, whether a Rust send to the unplugged port failed, the fast-replug result and the raw log lines
- [ ] Every fail is recorded and routed as the "On a fail" list says. The ticket stays open until a new Runs entry passes
- [ ] `git diff --name-only` for the run's commit lists only `apps/desktop/HARDWARE_CHECKLIST.md` and ticket files under `.scratch/desktop-app/issues/`

## Open questions

- **The 1 s rule on the poll path.** PLAN.md Phase 4 asks for the disconnect within 1 s. On the poll path the wait is anywhere from 0 to 1000 ms, plus CoreMIDI's own removal and the delivery, so some unplugs fail at random. Options:
  - keep 1 s. Phase 4 then fails on the poll path, unless the interval changes;
  - accept one poll interval plus 250 ms (1.25 s) on the poll path. This changes Phase 4's acceptance in PLAN.md;
  - shorten the poll to 500 ms in 15's poll source (a code change before this run). 1 s then holds with margin. It doubles the `midi_ports` invokes, which create no client after 22.

## Comments

- Author's answer (2026-12-10): on the poll path, accept one poll interval plus 250 ms (1.25 s). The poll stays at 1 s and no code changes. If this run happens on the poll path, PLAN.md's Phase 4 acceptance takes the 1.25 s wording.
