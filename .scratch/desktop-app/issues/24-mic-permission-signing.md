# 24: Microphone usage description, audio-input entitlement, ad-hoc signing and the devtools decision

**Status:** done

**Kind:** task · **Size:** S · **Wave:** 3 · **Plan refs:** D9, Phase 1

**What to build:**

D9 and the signing items of Phase 1. The Studio's live strip and sample recorder call `getUserMedia` (`apps/studio/src/audio/live-strip.ts`: `openDeviceInput` for the EP-133's USB audio, `openMicrophoneInput`; `apps/studio/src/audio/ep133-recorder.ts` uses `openDeviceInput`). macOS treats every audio input as the microphone, so the app needs a usage description, and under the hardened runtime it also needs an entitlement. Config and docs only, so there is no unit test: each item is checked by the commands in the acceptance criteria, on the release `.app`.

How Tauri 2.13 does this (checked in the `tauri-v2.13.0` source):
- `tauri-cli` `interface/rust.rs` merges `apps/desktop/src-tauri/Info.plist` (the file next to `tauri.conf.json`) into the bundle's generated Info.plist. Its keys win over the generated ones. `tauri-codegen` `context.rs` also embeds that file into the `tauri dev` binary.
- `tauri-bundler` `macos/app.rs` signs only when `bundle.macOS.signingIdentity` is set. Today no identity is set, so `pnpm tauri build` leaves the linker's ad-hoc signature in place and does not seal the bundle.
- `tauri-macos-sign` `keychain.rs` passes `--options runtime` whenever `bundle.macOS.hardenedRuntime` is true. That is the default, and it applies to the ad-hoc identity `-` too. `bundle.macOS.entitlements` takes the path of an entitlements plist.
- Under the hardened runtime, audio input needs the `com.apple.security.device.audio-input` entitlement ([Apple: Hardened Runtime](https://developer.apple.com/documentation/security/hardened-runtime), [the entitlement](https://developer.apple.com/documentation/bundleresources/entitlements/com.apple.security.device.audio-input)).
- Debug builds have the web inspector without any feature. Release builds have it only with the `tauri` crate's `devtools` Cargo feature, which 01 turns on. On macOS that feature calls private WebKit API ([Tauri: Debug](https://v2.tauri.app/develop/debug/)).

Changes:
1. Add `apps/desktop/src-tauri/Info.plist`, a plist dict with one key. Set no other key: this file overrides the generated values, such as the version and the identifier. `NSMicrophoneUsageDescription`: "EP-133 Studio uses audio input to show live levels from the EP-133 or a microphone, and to record samples."
2. Add `apps/desktop/src-tauri/Entitlements.plist` with `com.apple.security.device.audio-input` set to `true`, and no other key.
3. In `apps/desktop/src-tauri/tauri.conf.json`, add `bundle.macOS` with `"signingIdentity": "-"` and `"entitlements": "./Entitlements.plist"`. Leave `hardenedRuntime` unset, so it keeps its default of `true`. This is the default answer to the first open question. If the author chose to turn the hardened runtime off, set `"hardenedRuntime": false` and skip item 2 and the `entitlements` key.
4. Devtools: keep `features = ["devtools"]` on the `tauri` dependency in `apps/desktop/src-tauri/Cargo.toml`, so the release `.app` keeps the web inspector. This is the default answer to the second open question. Later tickets use the inspector in the release `.app`: 03's checklist accepts `devtools` as evidence for runs on the release `.app`, and 40 copies devtools console errors from the release `.app` if HC-02 or HC-04 fails. If the author chose to turn it off, remove `"devtools"` from the feature list. `cargo check --manifest-path apps/desktop/src-tauri/Cargo.toml --locked` must still pass, and the README then says that `pnpm tauri build --debug` builds an `.app` with the inspector under `src-tauri/target/debug/bundle/macos/`.
5. In `apps/desktop/README.md`, add a "Signing and permissions" section under the structure 11 wrote:
   - The release `.app` is signed ad-hoc (`signingIdentity` `-`), with the hardened runtime and the audio-input entitlement, and why: the hardened runtime is Tauri's default and is what notarization would need later (D9). Or, if the author chose otherwise, the hardened runtime is off, and why.
   - macOS may ask for microphone permission again after each rebuild. An ad-hoc signature has no team identity, so the grant is tied to the code hash, which changes with every build. PLAN.md D9 accepts this.
   - To see the prompt again: `tccutil reset Microphone com.diegorv.koko.ep133-studio`.
   - The devtools decision. With the default, the release `.app` keeps the web inspector (right-click, then Inspect Element). The feature uses private macOS API, which matters only for the App Store, and that is not planned. Turn it off before handing the app to testers.
6. In `apps/desktop/PLAN.md` D9, replace the line from 04 that leaves the hardened-runtime choice to the Phase 1 signing work with the choice made here, and link the README section. Change nothing else in the plan.
7. Check `navigator.mediaDevices` on the release `.app` built with items 1 to 3. Ticket 13's probe found it `undefined` in the release app ([SPIKE_PROD_BUILD.md](../../../apps/desktop/SPIKE_PROD_BUILD.md)), so every `getUserMedia`, `getDisplayMedia` and `enumerateDevices` call above fails or returns nothing. Rebuild the probe from the local branch `spike/prod-build-probe` on top of this ticket's changes (the note names the SHA and the commands), or use an equivalent existence-only check, and record the result in `apps/desktop/SPIKE_PROD_BUILD.md`. Check existence only: do not call `getUserMedia`. Whether the usage description and the entitlement make `navigator.mediaDevices` appear is not known. If it is still `undefined`, file a follow-up ticket.

Out of scope:
- Checking that the microphone prompt appears and that capture works. Only a person can answer the TCC prompt; 40 does this on the device. The existence check of `navigator.mediaDevices` in item 7 is in scope; recording audio is not.
- Developer ID signing, notarization, a DMG, and the sandbox (D9, "not planned").
- Any other entitlement. If the signed `.app` fails to launch or the Studio does not load under the hardened runtime, stop. Record `codesign -dv`, the crash report from `~/Library/Logs/DiagnosticReports/` or the `log show --last 5m --predicate 'process == "ep133-desktop"'` output, and ask the author before adding anything such as `com.apple.security.cs.allow-jit`.
- The Rust entry module (`apps/desktop/src-tauri/src/main.rs`).

**Blocked by:**

- [04: Correct PLAN.md with the deep-dive findings](04-plan-corrections.md)
- [11: Final name and permanent identifier, one-command dev loop, README](11-desktop-identity-dev-loop.md)

**Unblocks:** 40, 54

**Parallel notes:** This ticket edits `bundle.macOS` in the Tauri config after 11. 12 edits only `bundle.icon` in the same file, so any conflict is a textual rebase. In this wave, 23 and 25 also add README sections, and 21, 22, 23 and 25 edit `Cargo.toml`, which this ticket touches only if devtools is turned off. 14's `tauri-build` job builds this config with no secrets. Ad-hoc signing needs none, but both plists must be committed. If 14 has landed, its job must pass on this change.

## Acceptance criteria

Commands run after `pnpm tauri build` from `apps/desktop`. Here `APP` is `apps/desktop/src-tauri/target/release/bundle/macos/EP-133 Studio.app`.

- [x] `plutil -extract NSMicrophoneUsageDescription raw "$APP/Contents/Info.plist"` prints the usage string from item 1. `plutil -p` on the same file still shows CFBundleIdentifier "com.diegorv.koko.ep133-studio" and CFBundleName "EP-133 Studio"
- [x] `codesign -dv --verbose=2 "$APP"` prints `Signature=adhoc`. With the default choice, its `CodeDirectory` line shows `flags=0x10002(adhoc,runtime)`, and `codesign -d --entitlements - "$APP"` lists `com.apple.security.device.audio-input` with `true`. If the hardened runtime is off, the flags have no `runtime`. In every case, if the flags show `runtime`, the entitlement must be listed. Paste both outputs into the PR
- [x] `codesign --verify --deep --strict --verbose=2 "$APP"` passes
- [x] With nothing listening on 127.0.0.1:5175, `open "$APP"` starts the signed app, and it is still running 10 seconds later. A screenshot or a look at the window shows the Studio's connect screen. If the agent cannot see the screen, it says so in the PR
- [x] `git ls-files apps/desktop/src-tauri/Info.plist apps/desktop/src-tauri/Entitlements.plist` lists both files. If the hardened runtime is off, it lists only Info.plist
- [x] The devtools feature matches the recorded choice. With the default, `grep -n devtools apps/desktop/src-tauri/Cargo.toml` finds the feature on the `tauri` dependency
- [x] The README's "Signing and permissions" section has the signing and hardened-runtime choice with its reason, the re-prompt note, the `tccutil reset` line and the devtools decision. PLAN.md D9 names the same hardened-runtime choice
- [x] `apps/desktop/SPIKE_PROD_BUILD.md` records the `navigator.mediaDevices` result measured on the release `.app` built with this ticket's usage description and entitlement. If it is still `undefined`, this ticket files a follow-up ticket and says so in its `## Comments`, because HC-08 and HC-09 cannot pass without it

## Open questions

The defaults in items 3 and 4 apply unless the author answers before the work starts.
- D9 mic: wire the `com.apple.security.device.audio-input` entitlement and keep the hardened runtime (the default), or turn the hardened runtime off?
  - Entitlement: keeps Tauri's default protection, and it matches what notarization would need later. It costs one more file, and any other capability the runtime blocks shows up only at launch.
  - Off: one config key and no entitlements file. The app runs with less protection, and the choice has to be undone before notarization.
- Should the devtools feature stay on in the release build? It is on by default.
  - On: the release `.app` keeps the web inspector, which 03's `devtools` evidence and 40's console-error step use. The feature calls private macOS API, so App Store review would reject the app. The App Store is not planned.
  - Off: the release `.app` has no inspector. Runs that need the console must use `pnpm tauri build --debug`, which is a build kind 03 does not list, and 03 and 40 then need updating.

## Comments

Item 7 and its acceptance criterion were added because ticket 13's probe found `navigator.mediaDevices` undefined in the release app.

Built the release `.app` from this branch with `pnpm tauri build` and checked it. `plutil -extract NSMicrophoneUsageDescription raw` prints the usage string, and `plutil -p` still shows CFBundleIdentifier `com.diegorv.koko.ep133-studio` and CFBundleName `EP-133 Studio`. `codesign -dv --verbose=2` prints `Signature=adhoc` and `CodeDirectory v=20500 size=30366 flags=0x10002(adhoc,runtime) hashes=938+7 location=embedded`; `codesign -d --entitlements -` lists `com.apple.security.device.audio-input` with `[Bool] true`; and `codesign --verify --deep --strict --verbose=2` says `valid on disk` and `satisfies its Designated Requirement`. `plutil -lint` passes on both plists, and `git ls-files` lists both.

Launch: no copy was running before (`pgrep -fl ep133-desktop` printed nothing) and nothing listened on 127.0.0.1:5175. `open "$APP"` gave PID 74548 running from the shared `CARGO_TARGET_DIR` bundle, and it was still running 10 seconds later. The window was behind the front application, so it was captured by window id with `screencapture -l 36429`: it shows the Studio's main screen, with the EP-133 panel, a pattern grid and the sample bank, loaded without an error. It was quit with `kill 74548`, after `pgrep -fl ep133-desktop` printed nothing. Nothing was connected to the EP-133, and no permission prompt appeared.

Item 7: the existence check ran on a release `.app` with this ticket's usage description and entitlement, and logged `{"location_origin":"tauri://localhost","isSecureContext":true,"mediaDevices":"object","getUserMedia":"function","enumerateDevices":"function","getDisplayMedia":"function"}`. `codesign` confirms that build is ad-hoc with the runtime flag, the entitlement and the usage description. `navigator.mediaDevices` therefore exists in that build, so no follow-up ticket was filed, and the result is recorded in `apps/desktop/SPIKE_PROD_BUILD.md`. The record does not show which of the two changes made the difference. The probe branch `spike/mediadevices-check` (commit `49151a3`) stays local and unmerged.
