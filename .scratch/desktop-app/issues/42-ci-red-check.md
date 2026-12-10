# 42: Prove that CI goes red on a broken polyfill test

**Status:** ready-for-human

**Kind:** hardware-verification · **Size:** XS · **Wave:** 5 · **Plan refs:** Phase 3, R6

**What to build:**

The Phase 3 acceptance step. It needs the author, because it pushes to the fork. Before the desktop workflow is merged:
1. Push a throwaway commit that breaks one polyfill vitest. Optionally break a Studio test and a cargo test too.
2. Confirm the workflow fails.
3. Revert or delete the commit.
Record the run link.

**Blocked by:**

- [36: Build the TS polyfill into an embedded IIFE, retire the POC polyfill, keep CI green](36-polyfill-build-pipeline.md)

**Unblocks:** nothing

**Parallel notes:** No code on the main line.

## Acceptance criteria

- [ ] A deliberately broken polyfill test failed the workflow once, and the run is linked
- [ ] The throwaway commit is gone from the branch

## Open questions

- CI (02/14/42): may agents push throwaway branches and commits to the fork to prove the workflow, including the deliberately broken test? Should the desktop workflow be a required status check given its paths filter, and should the .app be uploaded as an artifact? Should the Rust toolchain be pinned with rust-toolchain.toml (it also affects the web deploy)?
