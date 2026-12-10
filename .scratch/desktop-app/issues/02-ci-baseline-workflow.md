# 02: CI baseline: desktop workflow with Studio and Rust tests

**Status:** ready-for-agent

**Kind:** task · **Size:** S · **Wave:** 1 · **Plan refs:** Phase 3, D8, R6

**What to build:**

Phase 3, landed early so the refactor-heavy phases have CI from the start. Create `.github/workflows/desktop.yml`. Today the only workflow is `.github/workflows/deploy-web.yml` (manual `workflow_dispatch` only), and nothing runs the tests in CI.

- Triggers: `pull_request`, and `push` to the branches `feat/desktop-*` and `docs/desktop-*`. Both take the same `paths` filter:
  - `apps/desktop/**`, `apps/studio/**`, `packages/**` (the Studio depends on `@ep133/core`, `@ep133/hardware` and `@ep133/ui` through `workspace:*`);
  - `crates/**` and `tests/**` (`crates/koii-notation/tests/shared_vectors.rs` reads `tests/fixtures/notation_contract.json`);
  - `Cargo.toml`, `Cargo.lock`, `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`;
  - `.github/workflows/desktop.yml`.
- `concurrency`: group `desktop-${{ github.ref }}`, `cancel-in-progress: true`. Top-level `env: CARGO_TERM_COLOR: always`.
- One job with the id `test` on `macos-latest`. 14 adds a job that `needs: test`, so keep that id. Steps, in this order:
  1. `actions/checkout@v4`.
  2. Toolchain, copied from `deploy-web.yml` with the same action versions: `pnpm/action-setup@v4` with no version (it reads `packageManager`, pnpm@10.30.2); `actions/setup-node@v4` with Node 22 and `cache: pnpm`; `dtolnay/rust-toolchain@stable` with `targets: wasm32-unknown-unknown`.
  3. `Swatinem/rust-cache@v2` with both Cargo workspaces. `apps/desktop/src-tauri/Cargo.toml` has an empty `[workspace]` table, so it is a standalone workspace with its own `Cargo.lock` and `target/`:
     ```yaml
     workspaces: |
       . -> target
       apps/desktop/src-tauri -> target
     ```
  4. The wasm-bindgen CLI cache and install, copied from `deploy-web.yml`: `actions/cache@v4` on `target/koii-wasm-tools` with key `${{ runner.os }}-wasm-bindgen-0.2.130`, then the guarded `cargo install --locked --version 0.2.130 --root target/koii-wasm-tools wasm-bindgen-cli`. `apps/studio/scripts/build-wasm.mjs` looks for the CLI at `target/koii-wasm-tools/bin/wasm-bindgen`, and `crates/koii-wasm/Cargo.toml` pins `wasm-bindgen = "=0.2.130"`.
  5. `pnpm install --frozen-lockfile`.
  6. `pnpm --filter @ep133/studio build:wasm`. The bindings in `apps/studio/src/api/ep133/generated/` are gitignored, and `worker.ts`, `backup.ts`, `capture-backup.ts`, `archive-review-worker.ts` (all in `apps/studio/src/api/ep133/`) and `apps/studio/src/audio/encode-wav-worker.ts` import `koii_wasm.js` from there statically. Without this step `tsc -b` fails on a clean checkout. The Studio's `typecheck` script does not build WASM; only `build` does.
  7. `pnpm lint:studio` (Biome already ignores the generated folder).
  8. `pnpm --filter @ep133/studio typecheck`. Not the root `pnpm typecheck`, which also checks the site and mcp-relay.
  9. `pnpm test:studio` (vitest run).
  10. `cargo test --locked --workspace` for the root crates (koii-device, koii-notation, koii-studio, koii-wasm).
  11. `cargo test --locked --workspace --manifest-path apps/desktop/src-tauri/Cargo.toml`. Today this package has no tests, so the step only proves that the app crate and its `build.rs` compile. Locally it passes with `running 0 tests` and needs no Studio dist. `--workspace` makes a later sub-crate (21) run without another workflow edit.
- Tests that run here must not create CoreMIDI clients on the runner. Today only `MidiWire::open` in `crates/koii-device/src/files.rs` (reached through `DeviceFiles::default`) and the Tauri commands in `apps/desktop/src-tauri/src/main.rs` call `MidiInput::new` or `MidiOutput::new`, and no test reaches either. This ticket adds no test; it is a rule for later tests, which use a seam such as `DeviceFiles::with_connector`.
- `.github/workflows/deploy-web.yml` is not touched.
- Out of scope: the tauri build job (14), the desktop vitest step (15), `build:polyfill` before `cargo test` (36), a Rust toolchain pin, and the deliberate-red check (42).

**Blocked by:** None (can start immediately)

**Unblocks:** 14, 15

**Parallel notes:** Creates the workflow file. 14, 15 and 36 later add a job or steps to it; serialize those edits. 01 runs in parallel and adds `apps/desktop` to the pnpm workspace and lockfile; the paths filter and `pnpm install --frozen-lockfile` already cover it, so the order of the two does not matter.

## Acceptance criteria

Agent part:
- [x] `.github/workflows/desktop.yml` has the triggers, paths filter, concurrency group, job id `test` and steps listed above, in that order. `actionlint` reports no errors if it is installed; otherwise the YAML parses (for example `ruby -ryaml -e 'YAML.load_file(ARGV[0])' .github/workflows/desktop.yml`)
- [x] On a clean checkout on macOS (no `apps/studio/src/api/ep133/generated/`, no `node_modules`), the job's `run:` commands pass when run locally in the workflow's order, and the output tail of each is pasted into the PR or under `## Comments`
- [x] `git diff main -- .github/workflows/deploy-web.yml` is empty, and that file still has only `workflow_dispatch`

Author part (an agent does it only if the author allows pushes to the fork; see the CI question below):
- [ ] The workflow is green on a PR or a `feat/desktop-*` / `docs/desktop-*` branch, and the run is linked under `## Comments`
- [ ] A second run on the same lockfiles restores the rust-cache entry (the step log reports a cache hit), and its src-tauri `cargo test` log has no `Compiling tauri` line

## Open questions

- Plan order: may PLAN.md be changed to land CI early (02) and run H3 (10, 20) before Phase 2? The tickets are built that way, but 04 deliberately does not rewrite the plan's phase order without your OK. For 02 this also means the deliberate-red check (42) runs after 36, so it no longer gates merging this workflow, as Phase 3's acceptance says it should.
- CI (02/14/42): may agents push throwaway branches and commits to the fork to prove the workflow, including the deliberately broken test? Should the desktop workflow be a required status check given its paths filter, and should the .app be uploaded as an artifact? Should the Rust toolchain be pinned with rust-toolchain.toml (it also affects the web deploy)?

## Comments

Clean-checkout run on macOS (Node v26.14.0 locally, pnpm 10.30.2, rustc 1.98.1). `actionlint .github/workflows/desktop.yml` reports no errors; the YAML also parses with `ruby -ryaml`.

- `cargo install --locked --version 0.2.130 --root target/koii-wasm-tools wasm-bindgen-cli` (guarded) — exit 0:
  ```
      Finished `release` profile [optimized] target(s) in 1m 20s
    Installing .../target/koii-wasm-tools/bin/wasm-bindgen
     Installed package `wasm-bindgen-cli v0.2.130`
  ```
- `pnpm install --frozen-lockfile` — exit 0:
  ```
  Packages: +328
  Progress: resolved 328, reused 328, downloaded 0, added 328, done
  Done in 4.5s using pnpm v10.30.2
  ```
- `pnpm --filter @ep133/studio build:wasm` — exit 0:
  ```
     Compiling koii-wasm v0.1.0 (...)
      Finished `release` profile [optimized] target(s) in 1m 06s
  ```
- `pnpm lint:studio` — exit 0:
  ```
  Checked 128 files in 197ms. No fixes applied.
  ```
- `pnpm --filter @ep133/studio typecheck` — exit 0 (`tsc -b` prints nothing).
- `pnpm test:studio` — exit 0:
  ```
   Test Files  25 passed (25)
        Tests  111 passed (111)
     Duration  8.52s
  ```
- `cargo test --locked --workspace` — exit 0, 40 tests passed across the workspace test binaries (one suite has 0 tests), plus doc-tests with 0 tests:
  ```
  test result: ok. 26 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out
  test result: ok. 2 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out
  test result: ok. 4 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out
  test result: ok. 3 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out
  test result: ok. 4 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out
  test result: ok. 1 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out
  ```
- `cargo test --locked --workspace --manifest-path apps/desktop/src-tauri/Cargo.toml` — exit 0:
  ```
      Finished `test` profile [unoptimized + debuginfo] target(s) in 1m 19s
  running 0 tests
  test result: ok. 0 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out
  ```
The `noArrayIndexKey` error in `DesignControls.tsx` that blocked the first run was fixed in a separate commit on this branch. The Author part boxes stay unticked: agents may not push to the fork, so the green run and the second rust-cache run wait for the owner.
