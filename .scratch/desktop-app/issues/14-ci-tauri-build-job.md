# 14: CI: unsigned tauri build job that builds the Studio once

**Status:** ready-for-agent

**Kind:** task · **Size:** S · **Wave:** 2 · **Plan refs:** Phase 3, D8

**What to build:**

Phase 3's `tauri build` step. Add a second job to `.github/workflows/desktop.yml` (created by 02) that builds the release `.app` with no signing secrets. The Studio is built once in this job, and the Tauri hook that would build it again is skipped.

After 01, `apps/desktop/src-tauri/tauri.conf.json` has `build.beforeBuildCommand: "pnpm --filter @ep133/studio build"` and `build.frontendDist: "../../studio/dist"`. The Studio's `build` script (`apps/studio/package.json`) already runs the WASM build (`scripts/build-wasm.mjs`), `tsc -b` and `vite build`, so one command covers both. Each job runs on a fresh runner, so "once" means once in this job; 02's `test` job builds only the WASM, for typecheck.

- Job id `tauri-build`, `runs-on: macos-latest`, `needs: test` (02's job id). Steps, in this order:
  1. Steps 1 to 5 of the `test` job, copied as they are: checkout, pnpm, Node 22, Rust stable with `wasm32-unknown-unknown`, `Swatinem/rust-cache@v2` with the same two `workspaces` lines, the wasm-bindgen 0.2.130 cache and install, and `pnpm install --frozen-lockfile`. rust-cache adds the job id to its key by default, so this job keeps its own release-profile cache.
  2. `pnpm --filter @ep133/studio build`. Do not call `apps/site/scripts/sync-studio.mjs` or `pnpm build:web`, and set no `STUDIO_BASE` anywhere in the workflow: `apps/studio/vite.config.ts` uses `process.env.STUDIO_BASE ?? "./"`, and the site's `/studio/` base breaks the app under `tauri://localhost`.
  3. Check the Studio output before bundling. Each command must fail the step:
     ```sh
     test -f apps/studio/dist/index.html
     grep -qF 'src="./assets/' apps/studio/dist/index.html
     ls apps/studio/dist/assets/*.wasm
     ```
     The `grep` proves the base stayed relative. The `ls` proves the WASM asset was emitted.
  4. Build with the hook emptied, and fail if it ran anyway:
     ```sh
     set -o pipefail
     pnpm --filter @ep133/desktop tauri build --config '{"build":{"beforeBuildCommand":""}}' 2>&1 | tee "$RUNNER_TEMP/tauri-build.log"
     if grep -q 'Running beforeBuildCommand' "$RUNNER_TEMP/tauri-build.log"; then echo "::error::beforeBuildCommand ran"; exit 1; fi
     ```
     `--config` merges inline JSON over `tauri.conf.json`. In the Tauri CLI source (`crates/tauri-cli/src/helpers/mod.rs`, `run_hook`), an empty script string is skipped, and a hook that runs logs `Running beforeBuildCommand ...`. If the pinned CLI (2.13.x, from 01) still runs the hook, use `null` instead, which removes the key. Name the value that worked in a comment above this step. The `grep` matches the hook's log line, not the bare word: pnpm echoes the script line with its appended arguments, so the `--config` value itself lands in the log.
  5. Check that the bundle embeds this Studio build. Tauri compiles `frontendDist` into the executable through `tauri::generate_context!()` in `apps/desktop/src-tauri/src/main.rs`, so the `.app` holds no `index.html` or `.wasm` file to test with `test -f`. Look for the hashed WASM file name in the binary instead, as 01's acceptance does:
     ```sh
     shopt -s nullglob
     apps=(apps/desktop/src-tauri/target/release/bundle/macos/*.app)
     test "${#apps[@]}" -eq 1
     bin=$(find "${apps[0]}/Contents/MacOS" -type f | head -n 1)
     for wasm in apps/studio/dist/assets/*.wasm; do grep -qaF "$(basename "$wasm")" "$bin"; done
     ```
     The glob avoids hard-coding the product name, which 11 renames. Use `grep -a` on the binary, not `strings | grep -q`: under `pipefail`, `grep -q` exits early and `strings` fails with SIGPIPE.
- No signing secrets. The job uses no `secrets.*`, no `APPLE_*` variables, and no notarization. Do not pass `--no-sign`, so CI signs the same way a local build does. Ad-hoc signing (`-`, from 24) needs no secrets.
- The `.app` is not uploaded as a workflow artifact. The author can change that through the CI question below.
- If a local run shows that the inline JSON gets mangled through `pnpm` arguments, pass a file instead (`--config` also takes a path to a JSON file). Keep that file next to `tauri.conf.json` and name it in the step comment.
- Out of scope: `build:polyfill` in this job (36 adds it once the build skips the hook that would run it); the desktop vitest step (15); any change to `tauri.conf.json` (01's); `.github/workflows/deploy-web.yml`; signing, notarization and releases; a Rust toolchain pin; the deliberate-red check (42).

To run the job's commands locally on macOS: use `/tmp` in place of `$RUNNER_TEMP`, and install wasm-bindgen with `cargo install --locked --version 0.2.130 --root target/koii-wasm-tools wasm-bindgen-cli`.

**Blocked by:**

- [01: Desktop package in the workspace and a one-command release .app build](01-desktop-package-release-config.md)
- [02: CI baseline: desktop workflow with Studio and Rust tests](02-ci-baseline-workflow.md)

**Unblocks:** 36

**Parallel notes:** Edits the same workflow file as 02, 15 and 36; serialize the edits. 15 adds a step to the `test` job, and 36 adds `build:polyfill` to both jobs. 24 changes the macOS signing in `tauri.conf.json`. This job must keep passing after that change, so 24's author should rerun step 5 locally.

## Acceptance criteria

Agent part:
- [x] `.github/workflows/desktop.yml` has a `tauri-build` job with `needs: test` on `macos-latest`, with the steps above in order. `grep -nE 'secrets\.|APPLE_|STUDIO_BASE|sync-studio|build:web' .github/workflows/desktop.yml` prints nothing. `actionlint .github/workflows/desktop.yml` reports no errors if `actionlint` is installed; otherwise the YAML parses (`ruby -ryaml -e 'YAML.load_file(ARGV[0])' .github/workflows/desktop.yml`)
- [x] On macOS, starting with no `apps/studio/dist`, no `apps/studio/src/api/ep133/generated/` and no `apps/desktop/src-tauri/target/release`, the job's `run:` commands pass when run locally in order. The tauri build output has no `Running beforeBuildCommand` line. The output tail of each step is pasted into the PR or under `## Comments`
- [x] Each check fails when it should. Run locally, with the output pasted:
  - without the `--config` override, step 4 fails on its `grep`;
  - with `apps/studio/dist/assets/*.wasm` deleted, step 3 fails;
  - with `apps/studio/dist` deleted, step 3 fails, and the `tauri build` command from step 4 on its own fails with `Unable to find your web assets`;
  - after `STUDIO_BASE=/studio/ pnpm --filter @ep133/studio build`, step 3 fails on its `grep`
- [x] A comment above step 4 names the override that worked (`""` or `null`, inline or a file)
- [x] `git diff main -- .github/workflows/deploy-web.yml apps/desktop/src-tauri/tauri.conf.json` is empty

Author part (an agent does it only if the author allows pushes to the fork; see the CI question below):
- [ ] The workflow is green, with both jobs, on a PR or a `feat/desktop-*` / `docs/desktop-*` branch. The run is linked under `## Comments`, and the `tauri-build` log has no `Running beforeBuildCommand` line

## Open questions

- CI (02/14/42): may agents push throwaway branches and commits to the fork to prove the workflow, including the deliberately broken test? Should the desktop workflow be a required status check given its paths filter, and should the .app be uploaded as an artifact? Should the Rust toolchain be pinned with rust-toolchain.toml (it also affects the web deploy)?

## Comments

Local run on macOS, 2026-12-10, from the repo root. `$RUNNER_TEMP` was `/tmp/ticket14`; wasm-bindgen came from the existing `target/koii-wasm-tools/bin/wasm-bindgen` through `KOII_WASM_BINDGEN`, so the guarded install step was not exercised. GitHub-managed setup steps (checkout, pnpm, Node, Rust, caches) are Actions-only and were not run locally.

Deviation from the ticket's local recipe: `CARGO_TARGET_DIR` was set to a shared directory with warm Tauri dependencies (`.../references/loosand-ep133-studio/target/shared-desktop`), so "starting with no `apps/desktop/src-tauri/target/release`" was not exercised. Before the first build the old bundle was removed with `rm -rf "$CARGO_TARGET_DIR/release/bundle"`, and step 5 ran against `$CARGO_TARGET_DIR/release/bundle/macos`. The workflow file keeps the default path, which is what a runner has.

Starting state: no `apps/studio/dist`, no `apps/studio/src/api/ep133/generated/`.

`pnpm install --frozen-lockfile`: exit 0, `Done in 5.3s using pnpm v10.30.2` (the `${NPM_TOKEN}` `.npmrc` warning is harmless).

Step 2 — `pnpm --filter @ep133/studio build` (exit 0):

```
dist/assets/koii_wasm_bg-CTwt57TE.wasm      3,175.50 kB │ gzip: 1,009.90 kB
dist/assets/index-LXfc3YOe.js               1,539.01 kB │ gzip:   497.43 kB
(!) Some chunks are larger than 500 kB after minification.
✓ built in 864ms
```

Step 3 — the three checks (exit 0):

```
apps/studio/dist/assets/koii_wasm_bg-CTwt57TE.wasm
```

Step 4 — `pnpm --filter @ep133/desktop tauri build --config '{"build":{"beforeBuildCommand":""}}'` (exit 0), no hook line in the log (`grep -c 'Running beforeBuildCommand' $RUNNER_TEMP/tauri-build.log` → `0`):

```
   Compiling ep133-desktop v0.0.0 (.../apps/desktop/src-tauri)
    Finished `release` profile [optimized] target(s) in 33.60s
    Bundling EP-133 Studio.app (.../target/shared-desktop/release/bundle/macos/EP-133 Studio.app)
    Finished 1 bundle at:
        .../target/shared-desktop/release/bundle/macos/EP-133 Studio.app (14.70 MiB)
```

Step 5 — the bundle check, same script with `$CARGO_TARGET_DIR/release/bundle/macos` in place of `apps/desktop/src-tauri/target/release/bundle/macos` (exit 0). `grep -oaF koii_wasm_bg-CTwt57TE.wasm` on `.../EP-133 Studio.app/Contents/MacOS/ep133-desktop` printed that file name.

Override value: `""`, inline JSON. Established by running step 4 as written (exit 0, zero `Running beforeBuildCommand` lines) and then the same command without `--config` (exit 1, see below). `null` and a config file were not needed.

### Each check fails when it should

a. Step 4 without `--config` — `pnpm --filter @ep133/desktop tauri build 2>&1 | tee "$RUNNER_TEMP/case-a.log"`, exit 1. The hook ran (it rebuilt the Studio) and the log has
`7:     Running beforeBuildCommand \`pnpm --filter @ep133/studio build\``, so the step ends with `::error::beforeBuildCommand ran`.

b. Step 3 with `apps/studio/dist/assets/*.wasm` deleted, exit 1: `ls: apps/studio/dist/assets/*.wasm: No such file or directory`.

c. Step 3 with `apps/studio/dist` deleted, exit 1 (silent: `test -f apps/studio/dist/index.html`). Step 4's `tauri build` alone with the override, exit 1:
`Unable to find your web assets, did you forget to build your web app? Your frontendDist is set to "../../studio/dist" (which is .../apps/studio/dist).`

d. `STUDIO_BASE=/studio/ pnpm --filter @ep133/studio build` (exit 0), then step 3 exit 1 on the `grep` because the output is `<script type="module" crossorigin src="/studio/assets/index-CiYe3dk-.js"></script>`. Rebuilt without the variable, step 3 exit 0 again.

The Studio was rebuilt without `STUDIO_BASE` after each case, and the bundle was removed before each `tauri build`.

### Verification

- `actionlint .github/workflows/desktop.yml` exit 0, no output.
- `grep -nE 'secrets\.|APPLE_|STUDIO_BASE|sync-studio|build:web' .github/workflows/desktop.yml` prints nothing (exit 1).
- `git diff main -- .github/workflows/deploy-web.yml apps/desktop/src-tauri/tauri.conf.json` is empty.
- `git diff main -- .github/workflows/desktop.yml` is additions only; the copied setup steps diff clean against the `test` job.

Author part: pending — it needs a run on a branch and a pushed commit, which agents may not push to the remote; left for the repo owner.

