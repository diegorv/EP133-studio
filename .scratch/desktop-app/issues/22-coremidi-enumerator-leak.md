# 22: Stop leaking CoreMIDI clients when listing ports; count client creations

**Status:** ready-for-agent

**Kind:** task · **Size:** XS · **Wave:** 3 · **Plan refs:** D6, Phase 4, R3

**What to build:**

Phase 4 prework and the R3 fallback ("an improved poll"). Today the port-list command creates a new midir input and output on every one-second poll: two CoreMIDI clients a second, never disposed.
- Keep one long-lived midir input and output in the bridge state, used only to list ports and names. That keeps ids and names identical to what the open commands match.
- Create the enumerator lazily, on the first port-list call. Never create it in setup or when the state is registered: the notification client (34) must exist before any midir client (midir#78).
- Add a counter of every CoreMIDI client the bridge creates, logged on each creation. Phase 4's "no new client" acceptance needs it, because CoreMIDI cannot list a process's clients.

**Blocked by:**

- [11: Final name and permanent identifier, one-command dev loop, README](11-desktop-identity-dev-loop.md)

**Unblocks:** 34, 39, 48

**Parallel notes:** The bridge state and the port-list command in the Rust entry module are shared with 21, 25, 34 and 39.

## Acceptance criteria

- [ ] Repeated port-list calls create no new client: the counter stays flat over 60 s idle in tauri dev (no device needed)
- [ ] The enumerator is created lazily, on the first port-list call (the code shows it, and its creation is logged)
- [ ] Port ids and names keep their current format; cargo build passes
