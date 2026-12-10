# 02: CI baseline: desktop workflow with Studio and Rust tests

**Status:** ready-for-agent

**Kind:** task · **Size:** S · **Wave:** 1 · **Plan refs:** Phase 3, D8, R6

**What to build:**

Phase 3, landed early so the refactor-heavy phases have CI from the start. Add the desktop workflow on macos-latest.
- Triggers: PRs, and pushes to feat/desktop-* and docs/desktop-*. Add a paths filter (desktop app, Studio, crates, lockfiles, the workflow itself) and a cancel-in-progress concurrency group.
- Toolchain steps copied from the web deploy workflow:
  - pnpm from packageManager, with cache;
  - Node 22;
  - Rust stable with the wasm32-unknown-unknown target;
  - wasm-bindgen-cli 0.2.130, cached where the Studio's WASM build script looks, with the cache key tied to the pin.
- rust-cache lists both the root workspace and the standalone src-tauri workspace.
- Jobs:
  - Studio vitest, lint and typecheck;
  - `cargo test --locked --workspace` for the root crates;
  - `cargo test --locked --workspace` for the src-tauri manifest. --workspace makes sure a later bridge-core sub-crate (21) gets tested.
- Unit-tested code must never create CoreMIDI clients on the runner.
- The web deploy workflow is not touched.
- Out of scope here: the tauri build job (14), the desktop vitest step (15), build:polyfill (36) and the deliberate-red check (42).

**Blocked by:** None (can start immediately)

**Unblocks:** 14, 15

**Parallel notes:** Creates the workflow file. 14, 15 and 36 later add a job or steps to it; serialize those edits.

## Acceptance criteria

- [ ] The workflow passes on a desktop branch. Pushing to the fork needs the author's OK
- [ ] A warm run restores both the root and the src-tauri target caches
- [ ] The src-tauri step tests the whole standalone workspace
- [ ] The web deploy workflow is unchanged and still workflow_dispatch only

## Open questions

- Plan order: may PLAN.md be changed to land CI early (02) and run H3 (10, 20) before Phase 2? The tickets are built that way, but 04 deliberately does not rewrite the plan's phase order without your OK.
- CI (02/14/42): may agents push throwaway branches and commits to the fork to prove the workflow, including the deliberately broken test? Should the desktop workflow be a required status check given its paths filter, and should the .app be uploaded as an artifact? Should the Rust toolchain be pinned with rust-toolchain.toml (it also affects the web deploy)?
