# 10: Spike H3: per-page timestamp taps and a join script (throwaway branch)

**Status:** ready-for-agent

**Kind:** spike · **Size:** M · **Wave:** 1 · **Plan refs:** H3, Phase 6, R8, D2

**What to build:**

Phase 6, measured before anything is changed (D2). Build it on a throwaway branch or worktree. It is never merged, and it is self-contained, so it does not wait for Phase 1 or 2.
- Instrument one ~800 KB sample read at the eight H3 points:
  - Rust: the midir input callback (including the packet host-time it ignores today), after the channel send, midi_send entry (for a sync command, arrival and start are the same main-thread moment), and after the midir send. Also the turnaround from a reply's channel send to the next midi_send;
  - the polyfill's midimessage dispatch and the pump's invoke start;
  - the Worker's receive, and the real duration of silence(6).
- Clocks: use wall clock (SystemTime and Date.now) for hops that cross Rust and JS. Use monotonic time only for deltas inside Rust. JS clocks are coarsened to 1 ms, so per-hop figures are averaged over all pages.
- Key every line by page index.
- Output:
  - Rust and page-side taps write NDJSON through a throwaway log command on the branch;
  - Worker taps, and the Chrome run, go through the Vite dev sink, so the run uses the dev server.
- Pin one line schema shared by the taps and the join script. The script joins by page and prints mean, p50 and p99 per hop against the per-page total.
- A taps-off mode, for clean KB/s.
- The upload path is out of scope unless the author asks for it.

**Blocked by:** None (can start immediately)

**Unblocks:** 20

**Parallel notes:** Throwaway branch, so it causes no merge conflicts on the main line. The first real log comes from the human run in 20.

## Acceptance criteria

- [ ] The branch builds and runs under tauri dev against the dev server
- [ ] The join script prints the per-hop table from a fixture log in the pinned schema
- [ ] A taps-off mode exists
- [ ] The branch is documented as throwaway and is not merged

## Open questions

- H3 scope (10/20): include the upload path (-8%) as a second run, or keep it out of scope?
