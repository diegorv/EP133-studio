# 42: Prove that CI goes red on a broken polyfill test

**Status:** ready-for-human

**Kind:** task · **Size:** XS · **Wave:** 3 · **Plan refs:** Phase 3, R6

**What to build:**

Phase 3's acceptance step, and the proof behind R6: a broken polyfill test must fail the desktop workflow. 15 adds the polyfill's vitest suite (the `createWebMidi` factory tests in `apps/desktop/src/webmidi/__tests__/`) and the `pnpm test:desktop` step to job `test` in `.github/workflows/desktop.yml`. This ticket shows that step really fails the run. It changes no code on the main line.

Do it once 15 has landed, and before anyone relies on that step as a gate (or makes the workflow a required check). PLAN Phase 3 says "before the workflow is merged", but 02 merges the workflow much earlier. Rewording the plan is 04's plan-order question, not this ticket's.

It is the author's because it pushes to the fork (`origin`). See the open question.

Steps:
1. Branch off the branch where 15 has landed (normally `main`), with a name that matches the workflow's push trigger: `git switch -c feat/desktop-ci-red-check`.
2. Break one assertion in one existing test under `apps/desktop/src/webmidi/__tests__/`. Change an expected value to a wrong value of the same type, for example the poll interval from 1000 to 999. The break must fail only at run time. The steps before `pnpm test:desktop` (Studio lint, Studio typecheck, `pnpm test:studio`, `pnpm --filter @ep133/desktop typecheck`) must still pass, or the run goes red in the wrong step. Check this locally: `pnpm --filter @ep133/desktop typecheck` passes, and `pnpm test:desktop` reports exactly one failed test.
3. Commit, then `git push -u origin feat/desktop-ci-red-check`. Push to `origin` only. Do not open a PR, and never push to `upstream`. The test file is under `apps/desktop/**`, so the paths filter matches.
4. Wait for that run to finish. Do not push again while it runs: the workflow's concurrency group cancels the run in progress, and a cancelled run proves nothing. Then check it, for example with `gh run list --branch feat/desktop-ci-red-check --workflow desktop.yml` and `gh run view <id> --log-failed` (run `gh repo set-default` to the fork first if `gh` asks). The conclusion must be `failure`, the failed step must be `pnpm test:desktop`, and the log must name the broken test. If 14 has landed, its `tauri-build` job, which `needs: test`, is skipped.
5. `git revert --no-edit HEAD`, push, and wait for the run. It must be green. The tree is now the same as the base branch, so this run also shows that the base was green and that the red came from the break alone.
6. Delete the branch: `git push origin --delete feat/desktop-ci-red-check`, then `git switch main` and `git branch -D feat/desktop-ci-red-check`. The runs stay in the Actions history.
7. Under `## Comments` at the bottom of this file, record the base commit SHA, both run URLs, the failed step and the failing test's name.

Out of scope: breaking a Studio test or a cargo test (02 already runs those steps, and the plan asks only for the polyfill test), any change to the workflow, the bootstrap or IIFE build (36), and editing PLAN.md.

**Blocked by:**

- [15: Desktop TS/Vitest scaffold and the createWebMidi factory with POC parity](15-webmidi-factory-scaffold.md)

**Unblocks:** nothing

**Parallel notes:** No code on the main line, so it conflicts with nothing. It needs only 15, not 14 or 36: the proof is about the `pnpm test:desktop` step, which 15 adds. 14 and 36 also edit the workflow, but neither moves or removes that step, so their later changes do not void this proof, and waiting for them would only leave the step unproven for longer.

## Acceptance criteria

- [ ] A run on `feat/desktop-ci-red-check` with the broken test ended in `failure`. Its failed step is `pnpm test:desktop`, every earlier step in job `test` passed, and the failed-step log names the broken test
- [ ] The run after the revert on the same branch is green
- [ ] `git ls-remote --heads origin feat/desktop-ci-red-check` prints nothing, and the broken-test commit is not on `main` (`git branch -r --contains <sha>` prints nothing)
- [ ] `## Comments` in this file has the base SHA, both run URLs, the failed step and the failing test's name

## Open questions

- May agents push throwaway `feat/desktop-*` branches to the fork and delete them afterwards (the CI question shared with 02 and 14)? If yes, this ticket can become `ready-for-agent`, with the same steps. If no, the author runs it. The cost is two macOS runs, which use more Actions minutes than Linux runs if the fork is private. The other parts of that question (a required status check, the `.app` artifact, a toolchain pin) do not affect this ticket; they live in 02 and 14.

## Comments

- Author's answer (2026-12-10): no. Agents may not push throwaway branches or commits to the fork, so the author runs this ticket. The same answer covers the push part of the CI question in 02 and 14: their author-part criteria stay with the author.
