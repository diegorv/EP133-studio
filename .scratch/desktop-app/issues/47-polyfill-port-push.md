# 47: Gated: the factory consumes pushed port lists (the Phase 4 port-diff test)

**Status:** ready-for-agent

**Kind:** task · **Size:** S · **Wave:** 6 · **Plan refs:** Phase 4, D6, D8, R3

**What to build:**

Test-first. The Phase 4 polyfill side: a push port source for the `createWebMidi` factory that 15 builds in `apps/desktop/src/webmidi/`. Rust pushes the port list through a channel (48) instead of the page polling `midi_ports` every second.

Gate. Before starting, read 41's R3 entry under Runs in `apps/desktop/HARDWARE_CHECKLIST.md`.
- Go: build this ticket.
- No-go: build nothing. Set `**Status:** wontfix` and append under `## Comments`: `Closed at gate: R3 no-go — evidence: <link to 41's Runs entry>`. A wontfix ticket with a `Closed at gate:` comment counts as a satisfied blocker for 53.

What 15 already provides, and this ticket does not change: `createWebMidi(deps)` takes `ports: PortSource`, where `sync(apply)` is called by every `requestMIDIAccess` and resolves once `apply` has seen a current list. `applyPortList` in `ports.ts` is the only way lists enter the factory. It creates, disconnects and reconnects ports, updates `name` when a known id comes with a new name, fires `statechange`, and logs `port <type> appeared|disappeared|renamed …` lines through `log`. A list that changes nothing does nothing. `createPollPortSource` in `poll-port-source.ts` stays as it is, and the bootstrap keeps using it until 53 switches it.

Command contract, shared with 48 (the Rust side implements it under these names):
- `midi_watch_ports` with args `{ onPorts: <channel> }` (Rust parameter `on_ports: Channel<Ports>`). It returns a snapshot with the same shape as `midi_ports`: `{ inputs: [{ id, name }], outputs: [{ id, name }] }`.
- After that, every message on the channel is a full list in the same shape, never a delta.
- Rust computes the snapshot and stores the channel under the lock the watcher pushes under, so every push on that channel is newer than the snapshot. A new call replaces the stored channel, so a page reload (a new factory, a new channel) is safe.

New module `apps/desktop/src/webmidi/push-port-source.ts`, exporting `createPushPortSource({ invoke, createChannel }): PortSource`:
- `invoke` is 15's `Invoke` type. `createChannel` returns `{ onmessage: (list: PortList) => void }`. It is a separate dependency from the factory's input channel, which carries `number[]`. 53 passes `() => new Channel<PortList>()`.
- Nothing runs at `createPushPortSource`: no channel, no invoke (15's side-effect rule).
- The first `sync(apply)` creates one channel, sets its `onmessage`, then invokes `midi_watch_ports`. Pushes go to the `apply` from that first call. A push that arrives before the snapshot resolves is held, keeping only the latest one. When the snapshot resolves, `apply(snapshot)` runs, then `apply(held)` if there is one, and `sync` resolves. After that, each push calls `apply` at once.
- Concurrent `sync` calls while the subscription is in flight await the same subscription: one channel, one invoke.
- Later `sync` calls after a successful subscription resolve without any invoke. Pushes keep the factory's list current.
- If `midi_watch_ports` rejects, every waiting `sync` rejects with that error, and nothing is cached. The next `sync` creates a new channel and invokes again. The factory turns the rejection into a `requestMIDIAccess` rejection (with 35's `InvalidStateError` once 35 has landed).

Tests, in `apps/desktop/src/webmidi/__tests__/push-port-source.test.ts`, with 15's shared fakes. The fake channel in the shared helper may need a type parameter for `PortList` payloads. Tests drive pushes by calling the fake channel's `onmessage`. The first failing test is the unplug/replug diff through the factory with the push source.

Out of scope:
- The Rust watcher and `midi_watch_ports` itself (48).
- Wiring `src/main.ts` to the push source, and deleting the poll (53).
- Any behaviour change in `applyPortList`, `create-web-midi.ts`, `send-queue.ts` or `poll-port-source.ts`. If a test here fails because of one of them, report it rather than changing 15's rules.
- Reopening a returning port (49), error names (35), per-access ports (28), send failures (50).
- Any change under `apps/desktop/src-tauri/` or `apps/studio/`.

Commands, from the repo root: `pnpm test:desktop`, `pnpm --filter @ep133/desktop typecheck`.

**Blocked by:**

- [15: Desktop TS/Vitest scaffold and the createWebMidi factory with POC parity](15-webmidi-factory-scaffold.md)
- [41: R3 run: do CoreMIDI notifications arrive next to midir?](41-r3-hardware-run.md)

**Unblocks:** 53

**Parallel notes:** A new module plus tests, so it does not edit 15's `src/webmidi/` modules. 28, 35, 49 and 50 edit those modules and may land before or after this ticket. Whoever merges second rebases, and this ticket's tests run against whatever is on main (assert through access maps, events and log lines, not through port-object identity across accesses, which 28 changes). The shared fakes helper is the one file most likely to conflict. 48 is built beside this ticket against the contract above; if 48 has already landed with a different command name, argument key or payload shape, match 48's code and say so under `## Comments`.

## Acceptance criteria

- [ ] The gate was read: either this file is `wontfix` with a `Closed at gate: R3 no-go — evidence: …` comment and nothing was built, or the items below hold.
- [ ] Tests are written first and seen failing, in `apps/desktop/src/webmidi/__tests__/push-port-source.test.ts`. Each item below is at least one named vitest test.
- [ ] Unplug and replug: a factory with `createPushPortSource`, a snapshot with one input and one output. A push without the output fires `statechange` for it with `state` `"disconnected"`, and the access's `outputs` no longer has it. A push with it again fires `statechange` with `"connected"`, and the access lists it again.
- [ ] Send after unplug: after the push without the output, `send([0x90, 60, 100])` on the output object taken before the push throws a `DOMException` named `InvalidStateError` synchronously, and no `midi_send` is invoked.
- [ ] Rename: a push where a known id comes with a new name updates that port's `name` and fires no `statechange`.
- [ ] Transition log: the unplug, replug and rename pushes produce exactly 15's `port … appeared|disappeared|renamed …` lines, and a push identical to the current list logs nothing.
- [ ] Same results as the poll: the same sequence of lists, fed once through `createPollPortSource` (fake `midi_ports` results and fake timers) and once through `createPushPortSource` (snapshot, then pushes), gives the same `statechange` sequence (type, id, state) and the same log lines.
- [ ] One subscription: three `requestMIDIAccess` calls, two of them started before the snapshot resolves, make one `createChannel` call and one `midi_watch_ports` invoke with `{ onPorts: <that channel> }`, and no `midi_ports` invoke.
- [ ] Early push: with the snapshot held unresolved, a push that drops a port, then the snapshot resolving with that port, leaves the port disconnected once `requestMIDIAccess` resolves.
- [ ] Failed subscription: with `midi_watch_ports` rejecting, `requestMIDIAccess` rejects. The next `requestMIDIAccess` creates a new channel and invokes `midi_watch_ports` again, and succeeds when that invoke resolves.
- [ ] No side effects: 15's side-effect test also covers `createPushPortSource(…)` (no timer, no invoke, no `createChannel` call), and 15's `grep` over `apps/desktop/src/webmidi/*.ts` still prints nothing.
- [ ] A type-only check, covered by `pnpm --filter @ep133/desktop typecheck`, shows that `() => new Channel<PortList>()` from `@tauri-apps/api/core` satisfies `createPushPortSource`'s `createChannel`.
- [ ] From the repo root, `pnpm test:desktop` and `pnpm --filter @ep133/desktop typecheck` pass. 15's existing tests change only in the shared fakes helper and the side-effect test's added case. No assertion is dropped or loosened.
- [ ] `git diff --stat main` shows no change under `apps/desktop/src-tauri/` or `apps/studio/`, and none to `apps/desktop/src/webmidi/poll-port-source.ts`.
