# 17: 5b: tell the Worker at start-up whether logging is on

**Status:** ready-for-agent

**Kind:** task · **Size:** S · **Wave:** 2 · **Plan refs:** Phase 5, D4, D1, R9

**What to build:**

Generic Studio change, test-first (D1, D4, R9).
- Add a page-to-Worker message variant that carries the debug flag.
- The browser transport posts it right after creating the Worker and before any run.
- In the Worker, replace the reads of the load-time constant with a per-Worker flag set by that message. Extract that logic so it can be tested without a real Worker.
- The Worker keeps sending its log lines to the page, which forwards them through the runtime debug log to the host sink.

**Blocked by:**

- [07: 5b: debug log decided at runtime, with a host sink](07-studio-debug-log-runtime-sink.md)

**Unblocks:** nothing

**Parallel notes:** 09 also rewrites the Worker's message dispatch, finish/trace paths and message types; land whichever is smaller first and rebase the other. The browser transport is also edited by 05.

## Acceptance criteria

- [ ] A transport test shows the flag message is posted before the first run
- [ ] A Worker logic test shows it stays silent until enabled and traces after
- [ ] A transport test shows Worker lines reaching a fake host sink end to end; dev mode in Chrome still logs
- [ ] No module anywhere reads the load-time debug constant (grep); one commit touching only the Studio; the Studio suite passes
