# 14: CI: unsigned tauri build job that reuses one WASM and Studio build

**Status:** ready-for-agent

**Kind:** task · **Size:** S · **Wave:** 2 · **Plan refs:** Phase 3, D8

**What to build:**

Phase 3. Add a job to the desktop workflow that needs the test job.
- Build the WASM and the Studio once.
- Run the unsigned `pnpm tauri build` with a --config override that empties beforeBuildCommand. Prove that the override works; if it does not, fall back to an environment-flag wrapper. Record which one you used.
- Never set the site's STUDIO_BASE.
- Assert that the built .app contains the Studio index and the WASM asset.
- Decide whether to upload the .app as a workflow artifact.
- The build must pass without signing secrets, including after ad-hoc signing (24) lands.
- From 36 on, this job also runs build:polyfill, because it skips beforeBuildCommand. Ticket 36 owns that change.

**Blocked by:**

- [01: Desktop package in the workspace and a one-command release .app build](01-desktop-package-release-config.md)
- [02: CI baseline: desktop workflow with Studio and Rust tests](02-ci-baseline-workflow.md)

**Unblocks:** 36

**Parallel notes:** Same workflow file as 02, 15 and 36; serialize the edits.

## Acceptance criteria

- [ ] The workflow builds the .app on macos-latest without running the Studio build twice (the log shows the hook was skipped)
- [ ] The bundle assertion fails when the frontend is missing
- [ ] The workflow passes on the branch, and the override method is recorded

## Open questions

- CI (02/14/42): may agents push throwaway branches and commits to the fork to prove the workflow, including the deliberately broken test? Should the desktop workflow be a required status check given its paths filter, and should the .app be uploaded as an artifact? Should the Rust toolchain be pinned with rust-toolchain.toml (it also affects the web deploy)?
