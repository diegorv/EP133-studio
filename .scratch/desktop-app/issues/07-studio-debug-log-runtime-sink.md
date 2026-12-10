# 07: 5b: debug log decided at runtime, with a host sink

**Status:** ready-for-agent

**Kind:** task · **Size:** S · **Wave:** 1 · **Plan refs:** Phase 5, D1, D4, R9

**What to build:**

Generic Studio change, test-first (D1, D4, R9).
- Replace the debug-log module's load-time constant with a function evaluated on each call. Logging is on in dev mode, or when a host sink function exists on globalThis.
- Define and document the sink contract: its name (for example __ep133DebugSink), its signature (a batch of lines), and that it is read at call time.
- When a sink exists, flush hands the batched lines to it inside try/catch and skips the dev-server POST, which would 404 in production. Keep the batching so volume stays bounded.
- Update the page-side readers in the browser studio transport and the browser transport.
- Fix the "dev-only" comments that are now wrong.
- The Worker flag is ticket 17.

**Blocked by:** None (can start immediately)

**Unblocks:** 17, 44

**Parallel notes:** Touches the browser studio transport (also 05, 18, 29) and the browser transport (also 05, 09, 17). 17 and 44 build on the contract.

## Acceptance criteria

- [ ] A new debug-log test file covers dev on/off, a sink present, a throwing sink that does not break callers, and line order
- [ ] The sink contract is documented in the Studio
- [ ] No page-side module (debug log, browser transport, browser studio transport) reads a load-time debug constant (grep). The Worker is ticket 17
- [ ] Without a sink the web app behaves as before; one commit touching only the Studio, with no Tauri reference; the Studio suite passes
