# 24: Microphone usage description, audio-input entitlement, ad-hoc signing and the devtools decision

**Status:** ready-for-agent

**Kind:** task · **Size:** S · **Wave:** 3 · **Plan refs:** D9, Phase 1

**What to build:**

D9 and Phase 1.
- Add an Info.plist with NSMicrophoneUsageDescription next to the Tauri config, where Tauri merges it automatically. The live strip calls getUserMedia.
- Set the macOS signing identity to ad-hoc ("-").
- Tauri turns the hardened runtime on by default, which probably denies the mic without the audio-input entitlement. Either wire an entitlements file with that key, or turn the hardened runtime off. Choose one, and record why in the README.
- Decide whether the devtools feature from 01 stays on in the release build, and record it.
- Add a README line: macOS may ask for the mic again after each rebuild, because ad-hoc re-signing changes the cdhash (accepted in D9).

**Blocked by:**

- [11: Final name and permanent identifier, one-command dev loop, README](11-desktop-identity-dev-loop.md)

**Unblocks:** 40

**Parallel notes:** The bundle.macOS section of the Tauri config is shared with 12 and 27. Low conflict risk.

## Acceptance criteria

- [ ] `plutil -p` on the built app's Info.plist shows the usage string
- [ ] `codesign -d --entitlements -` on the built .app shows the ad-hoc signature, plus either the audio-input entitlement or no hardened runtime, matching the recorded choice
- [ ] The devtools-in-release decision and the TCC re-prompt note are in the README; the actual mic capture is checked in 40

## Open questions

- D9 mic: wire the com.apple.security.device.audio-input entitlement, or turn the hardened runtime off (24)?
- Should the devtools feature stay on in the release build (24)?
