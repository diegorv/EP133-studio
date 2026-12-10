# 61: Gated: propose counting the frames the WASM receive path drops

**Status:** ready-for-agent

**Kind:** task · **Size:** S · **Wave:** 3 · **Plan refs:** Phase 5, H2, D5, R9

**What to build:**

A written proposal, or a closed ticket. No code change. 09's counter sees only frames that arrive while no exchange is open. 19 (spike H2) records whether another client's frames also land during the desktop's own exchanges. If they do, this ticket writes down what it would take to count them too, so the author can decide. 30 owns the warning or connect-screen note and its constants. This ticket owns only the proposal.

Gate. Read the `Open-exchange interference:` line at the top of `apps/desktop/SPIKE_H2.md`, which 19 writes. If the file is missing, 19 is not done: stop.
- `no`: close. Set `Status: wontfix` and append under `## Comments`: `Closed at gate: Open-exchange interference: no — evidence: apps/desktop/SPIKE_H2.md`. Dependents count a ticket closed this way as satisfied.
- `yes`: write the proposal below as a new issue file, then append under this ticket's `## Comments`: `Proposal: <NN-slug>.md`.

What the code does today:
- `exchange()` in `apps/studio/src/api/ep133/worker.ts` sets the module-level `receive` to a closure that calls `protocol.receive(bytes)`. When that returns `undefined`, the closure does nothing and emits no trace.
- `FileProtocol::receive` in `crates/koii-wasm/src/device.rs` returns `Ok(None)` when `PendingRequest::receive` (`crates/koii-device/src/protocol.rs`) returns `Ok(None)`. That happens for a frame that does not match the request id, and also for a matching reply during the 2.5 s grace after the first timeout (`PendingRequest.grace`). `FileProtocol` cannot tell the two apart today.
- 09's counter and the `ignored frame from the EP-133` trace run only from the `frame` branch of `scope.onmessage`, when `receive` is unset. 09's counter and dispatch function live in `apps/studio/src/api/ep133/unexpected-frames.ts`.
- `match_response` in `protocol.rs` checks only the request id. `Protocol::default()` starts every session's ids at 0x300, so another client's reply with the same id is accepted as ours. That shows up as a wrong-content error, not as a dropped frame. An internal-error frame (`0x33`) fails any open exchange, whatever its id.
- `PendingRequest::receive` is also called by the native `request_for_while` in `crates/koii-device/src/files.rs`. A change to its return type reaches the native path too.
- The Worker builds one `FileProtocol` per session (`const wasm = init().then(() => new FileProtocol())` in `worker.ts`), so a counter stored in it lasts one session, like 09's.
- The generated bindings in `apps/studio/src/api/ep133/generated/` are gitignored. `pnpm --filter @ep133/studio build:wasm` (`apps/studio/scripts/build-wasm.mjs`) rebuilds them with `cargo build -p koii-wasm --target wasm32-unknown-unknown` and `wasm-bindgen` 0.2.130. `.github/workflows/deploy-web.yml` installs that toolchain.

The proposal. Create `.scratch/desktop-app/issues/<NN>-<slug>.md`, with `NN` the next free number in that directory when you commit, in the same ticket format as this one, `**Status:** needs-triage`, and `**Blocked by:**` 09 and 19. It must have these four parts:
1. Evidence from `apps/desktop/SPIKE_H2.md`. For each mid-transfer run, quote the count of `h2: unmatched frame` lines and the desktop job's outcome with its exact error text. Say that 19's tap also counts a matching reply that lands in the grace after the first timeout, so the count can overstate dropped frames. If every mid-transfer run logged zero unmatched lines and the `yes` came only from a failed desktop job, say that counting dropped frames would not have shown anything in those runs.
2. The change. Pick one shape and say why, naming the other:
   - a counter in `FileProtocol` (`crates/koii-wasm/src/device.rs`): `receive` bumps it when a request is pending and `PendingRequest::receive` returns `Ok(None)`, and a new method returns and clears it. Only koii-wasm changes, but a reply in the grace phase counts as unmatched;
   - a new return shape: `PendingRequest::receive` (or a new method next to it) tells "not ours" apart from "ours, but in the grace phase", and `FileProtocol::receive` passes that to JS. This is exact, but it changes koii-device and the native caller in `files.rs`.
   Then say how `exchange()` feeds it to the counter in `unexpected-frames.ts`: where the closure calls `counter.frame()` (or 09's dispatch function), which trace line it emits, and that the counter's report rule and grace window stay as 09 and 30 left them. Name the tests that would prove it: a Rust unit test in the `tests` module of `protocol.rs` or a new one in `device.rs` (`cargo test -p koii-device` or `-p koii-wasm`), and a Vitest case in `apps/studio/src/api/__tests__/unexpected-frames.test.ts` if the dispatch function changes. The closure in `worker.ts` has no test, because Vitest cannot import that file.
3. The cost: the files under `crates/` that change, the rebuild with `pnpm --filter @ep133/studio build:wasm` and the binding changes it produces (a new method on `FileProtocol`, or a new return type from `receive`), the effect on `pnpm --filter @ep133/studio typecheck`, and the upstream impact (R9). The WASM crates come from upstream, unlike the Studio-only 09 and 30. If upstream declines, the fork carries a patch to the protocol crates and must rebase it on every upstream change to `protocol.rs` or `device.rs`.
4. What it cannot fix: a reply from another client with the same id is accepted as ours. It is never dropped, so no counter sees it, and it surfaces only as a wrong-content error. Fixing that needs ids that do not collide across clients, which this proposal does not cover. Quote the H2 error text that looks like this case, if any.

Out of scope: any change under `crates/` or `apps/`, the warning, the connect-screen note and the counter constants (30), and the `.scratch/desktop-app/README.md` overview. The proposal is not scheduled until the author triages it.

**Blocked by:**

- [19: Spike H2: the desktop app and Chrome on one EP-133](19-h2-two-clients-spike.md)

**Unblocks:** nothing

**Parallel notes:** 30 reads the same note and runs in parallel. It touches only `apps/studio/`, and this ticket touches only `.scratch/desktop-app/issues/`. Another new ticket may take the next free number at the same time, so check the directory again just before you commit.

## Acceptance criteria

- [ ] This ticket's `## Comments` quotes the `Open-exchange interference:` line from `apps/desktop/SPIKE_H2.md`
- [ ] `no`: `**Status:** wontfix` and the closed-at-gate comment are in this file
- [ ] `yes`: the new issue file exists with `**Status:** needs-triage`, and it has the four parts: H2 evidence with unmatched-line counts and the desktop error text per mid-transfer run, the chosen change with the alternative and the tests, the cost including `build:wasm` and R9, and the id-collision limit. This ticket's comment links it
- [ ] One commit. `git show --stat HEAD` lists only files under `.scratch/desktop-app/issues/`
