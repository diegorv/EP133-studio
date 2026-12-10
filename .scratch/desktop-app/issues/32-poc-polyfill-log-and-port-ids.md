# 32: POC polyfill logs to the file; port transitions logged with ids

**Status:** ready-for-agent

**Kind:** task · **Size:** XS · **Wave:** 4 · **Plan refs:** Phase 1, R4, D4

**What to build:**

Phase 1 stopgap, kept minimal, because 36 deletes the POC polyfill.
- Switch the POC polyfill's log helper and its stats line from the dev-server endpoint, which does not exist under tauri://, to 25's page log path.
- Log each port transition (a port appears, disappears, or changes name) with its midir id and name. Do not log on every one-second poll. A replug then shows both the disappear and the reappear line, whether or not the id changed (R4).

**Blocked by:**

- [25: Production log file through tauri-plugin-log, with a log path for page lines](25-production-log-plugin.md)

**Unblocks:** 40

**Parallel notes:** The POC polyfill is shared with 27 (polyfill option) and 33 (stats consumer); 36 later deletes it.

## Acceptance criteria

- [ ] In the release .app with no dev server, polyfill lines appear in the log file
- [ ] An idle minute writes no port lines
- [ ] The code logs appear, disappear and rename transitions with id and name; the device replug evidence is checked in 40
