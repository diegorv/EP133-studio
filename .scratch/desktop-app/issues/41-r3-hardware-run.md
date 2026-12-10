# 41: R3 run: do CoreMIDI notifications arrive next to midir?

**Status:** ready-for-human

**Kind:** spike · **Size:** XS · **Wave:** 5 · **Plan refs:** R3, R4, Phase 4, H1

**What to build:**

A person with the EP-133 and a Mac runs checklist item HC-19 (the "41 R3" row of Run coverage in `apps/desktop/HARDWARE_CHECKLIST.md`, from 03) and decides R3. There is no code. R3 (PLAN.md) is the risk that `coremidi` notifications "do not arrive, or clash with `midir`'s own CoreMIDI client in the same process". This run reads 34's notification log while midir keeps listing ports through 22's enumerator and the one-second poll. 47, 48 and 53 are gated on the verdict, and 49 and 62 read the id result.

What the log holds (34 and 22):
- 34 creates the notification client in `.setup()`, before the window, and logs `coremidi notification client created`. On each notification, the `coremidi-notify` thread logs an event line, then a ports line read from CoreMIDI's global source and destination lists. The ids and names in a ports line are the same ones midir gives `midi_ports`.
  - `coremidi #3 t=1520.4ms dt=12.0ms object-removed child=source id=12345 name="EP-133" parent=entity id=? name=?`
  - `coremidi #3 ports inputs=[12345 "EP-133", 678 "IAC Bus 1"] outputs=[...]`
  - `t` is ms since the client was created, `dt` the gap since the previous notification. Numbering restarts at 1 each time the app starts.
- 22 logs one line per midir client created, with the running total and the purpose: `enumerator` (two lines, input and output, at the first port listing), `open input <id>` and `open output <id>` (each connect).
- If 32 (or 36) is in the build, the polyfill logs `port input disappeared id=… name="…"` and `appeared` lines from midir's own listing.

Build. `pnpm tauri dev` from `apps/desktop` is fine: it prints the log lines on its terminal as they happen. The release `.app` from 40's session also works, if it was built from a commit with 34; then watch `tail -f "$F"`. Use the same build for the whole run.

Paths: `F="$HOME/Library/Logs/io.github.diegorv.ep133-studio/EP-133 Studio.log"` (25; dev and release write the same file).

Before the run:
1. One client only: close any Chrome tab with the Studio and the EP Sample Tool.
2. Start the app with the EP-133 plugged in. Run "Auto-connect EP-133" from the top-bar connection menu.
3. Check the startup lines. This session's `coremidi notification client created` line comes before its first `enumerator` line, and there is no `midir client created before the CoreMIDI notification client (midir#78)` line. If the client creation logged an error instead, stop: reopen 34 (`**Status:** needs-triage`) with the line, and do not decide R3.
4. Write down the client total from the last 22 line, `git rev-parse --short HEAD` and `sw_vers -productVersion`.

The run. Do the steps in order and wait at least 10 s after each action, so each burst stands apart in the log and the poll sees each state. While doing each action, watch the terminal (or `tail -f`) and note whether the first `coremidi` line shows up as you act, or late.
1. IAC flip. In Audio MIDI Setup, Window → Show MIDI Studio, double-click "IAC Driver", and flip "Device is online". This checks notifications without the EP-133.
2. IAC flip back. Flip it back, so the setup ends as it started.
3. Replug 1. Connected and idle: unplug the EP-133, replug it, run Auto-connect.
4. Replug 2. Same as replug 1.
5. Replug 3, playing. Start a pattern with Loop on (03's standard pattern if its fixtures section names one). Unplug while it plays, replug, run Auto-connect, and start the pattern again.
6. Write down the client total from the last 22 line again.

Get this session's lines:

```sh
start=$(grep -n 'coremidi notification client created' "$F" | tail -n 1 | cut -d: -f1)
tail -n +"$start" "$F" | grep -E 'coremidi #|enumerator|open (input|output)|port (input|output) (appeared|disappeared|renamed)'
```

Read the eight events: the two IAC flips, and three unplugs and replugs. For each, record:
- the notification kinds in order, the count, the first `t`, and the burst span (last `t` minus first `t` of the burst);
- whether the first line showed up as you acted, or late (a rough figure is enough: the log has no timestamp for the moment of the unplug);
- the EP-133 input and output ids and names in the ports line after the burst. After an unplug they are absent, after a replug present;
- any `io-error` line.

Then, across the three replugs:
- whether the EP-133's ids changed, and whether a name arrived late: a ports line that lists the EP-133's id with `""`, followed by a `property-changed` line for it;
- whether this agrees with 40's HC-15 ids, if 40 has run (40 and 41 share the session).

Decide R3 from these conditions:
- **A. Arrival.** Each of the eight events logs at least one `object-removed`, `object-added`, `setup-changed` or `property-changed` line (the kinds 48 reacts to). The first one shows up as you act, well under 1 s. The ports line after each burst matches the new state.
- **B. midir unaffected.** After each unplug the Studio shows the disconnect, and after each replug Auto-connect reconnects the device without an app restart. Where the build has them, the polyfill's `disappeared` and `appeared` lines match each step. In replug 3, the pattern plays steadily until the unplug, and again after Auto-connect. No crash, hang or assertion panic.

Verdict:
- **go**: A and B hold.
- **no-go**: A fails and B holds. Notifications do not arrive, and the poll fallback works. See the open questions before closing anything.
- **undecided**: B fails. midir breaks with the notification client present, so the poll fallback is not known to work either. Telling 22's long-lived enumerator apart from 34's client needs a build without 34.

Record it:
- In `apps/desktop/HARDWARE_CHECKLIST.md`, append one entry under Runs, as 03's template says. The heading has the date, `41` and the short SHA, plus the build kind and the macOS version. Add an HC-19 row with result `pass` (A holds) or `fail`, and evidence `log`. In its Measurements block, give:
  - a per-event table with the fields above;
  - the raw `coremidi #` event lines in a fenced block (ports lines left out);
  - the port ids before and after each replug, and whether they changed;
  - the client total at the start and the end;
  - the verdict line: `R3: go`, `R3: no-go — <failed condition>` or `R3: undecided — <failed condition>`.
- Append the same verdict line under `## Comments` in this ticket, with the ids result and a pointer to the Runs entry (date, `41`, SHA). 47, 48, 49 and 53 read this, and 62 gates on the ids result.
- On go, add a `## Comments` line to 48 with the longest burst span and the kinds seen, so 48 can check that its ~100 ms quiet period fits Phase 4's 1 s disconnect.
- On no-go, set 47, 48 and 53 to `**Status:** wontfix`, each with a `## Comments` line: "Closed at gate: R3 no-go — evidence: HARDWARE_CHECKLIST.md Runs entry <date> 41 <sha>". Closed this way, they count as satisfied for 57, which then runs against 22's poll.
- On undecided, leave 47, 48 and 53 open. Set 22 and 34 to `**Status:** needs-triage`, each with a `## Comments` line giving the failed condition and the log lines. Rerun 41 after the fix, as a new Runs entry.
- Whatever the verdict, if a 22 line with purpose `enumerator` appears after the first two, the enumerator was recreated. Set 22 to `**Status:** needs-triage` with the lines. Lines with purpose `open input` or `open output` after each Auto-connect are expected. This does not change the verdict.

Out of scope: the end-to-end 1 s disconnect and `send()` checks, and a file job during an unplug (H1, 57). Debounce and pushing the port list (48). Any code change, including a dedicated run-loop thread for the notification client (see the open questions).

**Blocked by:**

- [03: HARDWARE_CHECKLIST.md with the D8 items, the deep-dive additions and a results table](03-hardware-checklist-doc.md)
- [34: R3 step: a CoreMIDI notification client that only logs](34-coremidi-notification-logger.md)

**Unblocks:** 47, 48, 53, 62

**Parallel notes:** Same hardware session as 40, and 43 can join. To use one build for both, build from a commit with 32 (or 36) and 34, as 40 says. Edits only the Runs section of `apps/desktop/HARDWARE_CHECKLIST.md`, plus `## Comments` and `**Status:**` lines in ticket files. Other run tickets only append entries, so the edits do not collide.

## Acceptance criteria

- [ ] `apps/desktop/HARDWARE_CHECKLIST.md` has a new Runs entry headed with the date, `41` and the short SHA. It gives the build kind and the macOS version, and has an HC-19 row with a result and evidence `log`
- [ ] Its Measurements block has the per-event table for all eight events (kinds in order, count, first `t`, burst span, early or late, EP-133 ids and names after the burst), and the raw `coremidi #` event lines
- [ ] The Measurements block gives the EP-133 input and output ids before and after each of the three replugs, whether they changed, whether a name arrived late, and whether that agrees with 40's HC-15 entry (or that 40 has not run)
- [ ] The client total at the start and the end is recorded. If a third `enumerator` line appeared, 22 is `needs-triage` with the lines
- [ ] The entry and this ticket's `## Comments` hold the verdict line, `R3: go`, `R3: no-go — …` or `R3: undecided — …`, and name the failed condition when it is not go
- [ ] The gated tickets match the verdict. On go, 48 has the burst comment. On no-go, 47, 48 and 53 are `wontfix` with the "Closed at gate" comment. On undecided, 22 and 34 are `needs-triage` with the evidence, and 47, 48 and 53 are unchanged
- [ ] `git diff --name-only` for the run's commit lists only `apps/desktop/HARDWARE_CHECKLIST.md` and ticket files under `.scratch/desktop-app/issues/`

## Open questions

- **No arrival on the main thread.** 34 creates the client in `.setup()` on the main thread, and leaves "a dedicated run-loop thread" for the case where 41 finds no notifications. On a no-go, either:
  - close 47, 48 and 53 now, as written above. The poll stays for good. Cheapest, but it gives up Phase 4 on a cause that a thread change might fix;
  - or first reopen 34 for a run-loop-thread variant and rerun 41 on it, closing the gated tickets only if that fails too. That costs one small change and a second hardware run.
- **34's client after a no-go.** A notification client that receives nothing is harmless, but it stays in `.setup()`, and 34's ordering check stays in 22's helpers. Keep it as a diagnostic, or remove it (a small follow-up change on 34's code)?

## Comments

- Author's answer (2026-12-10): on a no-go, close 47, 48 and 53 as written, with no run-loop-thread retry; the poll stays. 34's notification client is then removed as dead code, in a small follow-up on 34's code.
