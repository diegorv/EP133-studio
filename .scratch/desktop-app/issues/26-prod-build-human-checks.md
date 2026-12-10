# 26: Phase 0 human checks: Finder drop, blob download and the connect screen

**Status:** ready-for-human

**Kind:** hardware-verification · **Size:** XS · **Wave:** 3 · **Plan refs:** Phase 0, D6

**What to build:**

Human, no device needed. Using the probe build from 13's throwaway branch:
- drag a file from Finder onto the probe page, and confirm that File objects arrive now that the native handler is disabled;
- trigger the probe's blob anchor download, and record whether and where a file is saved (the POC saved it silently to Downloads);
- if 13 could not detect the connect screen, look at the real Studio in the release build and confirm it.
Append the results to SPIKE_PROD_BUILD. That completes "every probe item has a recorded result".

**Blocked by:**

- [13: Phase 0 spike: probe the release .app and choose the D3 outcome](13-prod-build-probe.md)

**Unblocks:** nothing

**Parallel notes:** No code. It does not gate the D3 decision.

## Acceptance criteria

- [ ] The Finder drop and blob download results are in the spike note
- [ ] Every Phase 0 probe item, including the connect screen, now has a result
