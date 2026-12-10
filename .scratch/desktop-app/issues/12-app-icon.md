# 12: Real app icon set from tauri icon

**Status:** ready-for-agent

**Kind:** task · **Size:** XS · **Wave:** 2 · **Plan refs:** D9, Phase 1

**What to build:**

D9 and Phase 1: a real icon made with `tauri icon` from a 1024 px source. Today `apps/desktop/src-tauri/icons/` holds one file, a 64×64 placeholder `icon.png`, and the Tauri config's `bundle.icon` lists only that file.
- Source: `apps/site/src/app/icon.svg`. It is the same art as the Studio favicon, which exists only as an inline data URI in `apps/studio/index.html`, so there is no Studio file to point at. Use the SVG as it is. Do not rasterise it first: `tauri icon` 2.13 takes an SVG and renders it at each output size, so the .icns gets a sharp 1024 px layer.
- Add an `icon` script to the desktop package's `package.json` (`apps/desktop/package.json`, from 01) that runs `tauri icon ../site/src/app/icon.svg`. The script records the source, and running it again regenerates the set. The CLI writes to `src-tauri/icons/` and replaces the placeholder `icon.png` with a 512 px one.
- Run `pnpm icon` from `apps/desktop` and commit everything it writes (about 50 files, under 300 KB). That includes the Store logos and the `android/` and `ios/` folders, which this macOS-only app does not use. Tauri's docs say to keep the whole set, and committing it means a rerun does not need a cleanup step.
- In `apps/desktop/src-tauri/tauri.conf.json`, set `bundle.icon` to `["icons/32x32.png", "icons/128x128.png", "icons/128x128@2x.png", "icons/icon.icns", "icons/icon.ico"]`. The bundler copies the listed .icns into the .app under its own file name.
- Out of scope: padding the art to the macOS icon grid, rounding its corners, or new artwork (see Open questions). No Rust changes.
- In the PR, show the 1024 px layer and say that the art is a full-bleed square with sharp corners and no macOS margin. The author checks the icon in Finder and the Dock while reviewing the PR, and swaps the source if needed.

**Blocked by:**

- [01: Desktop package in the workspace and a one-command release .app build](01-desktop-package-release-config.md)

**Unblocks:** nothing

**Parallel notes:** Touches `src-tauri/icons/`, the `bundle.icon` key of the Tauri config and one script line in the desktop `package.json`. 11 is in the same wave and edits other keys in the same Tauri config, so merge the two one at a time; the rebase is textual only. 24 later edits `bundle.macOS` in the same file. Nothing waits on this ticket.

## Acceptance criteria

- [x] `apps/desktop/package.json` has an `icon` script that runs `tauri icon ../site/src/app/icon.svg`, and its output in `apps/desktop/src-tauri/icons/` is committed
- [x] `file apps/desktop/src-tauri/icons/icon.png` reports 512 x 512, so the 64 px placeholder is gone
- [x] `iconutil -c iconset -o <tmp>/icon.iconset apps/desktop/src-tauri/icons/icon.icns` succeeds, and `sips -g pixelWidth -g pixelHeight` on `icon_512x512@2x.png` in that iconset reports 1024 × 1024
- [x] `bundle.icon` in `apps/desktop/src-tauri/tauri.conf.json` is exactly the five entries above, and each listed file exists
- [x] After `pnpm tauri build`, `plutil -extract CFBundleIconFile raw` on the built `.app`'s `Contents/Info.plist` names the icon, `Contents/Resources/icon.icns` exists, and `cmp` shows it is identical to `src-tauri/icons/icon.icns`
- [x] The PR description shows the 1024 px layer and states that the art is full-bleed, with no macOS margin

## Open questions

- Icon artwork. The default above ships the favicon art unchanged, and swapping it later means running the `icon` script on a new source. The options:
  - (a) Keep the favicon as it is. It matches the site and the Studio. But it is a dark square with sharp corners that fills the whole canvas, and macOS 26 draws icons that do not fit its rounded-square shape smaller, on a grey tile.
  - (b) Add a desktop-only SVG that places the favicon art on Apple's macOS grid: a rounded square inset on a transparent 1024 canvas. It sits alongside other Dock icons, but the orange corner bracket lies in the corner that the rounding cuts away, so it needs a design decision.
  - (c) You supply the artwork as an SVG, or as a square PNG of at least 1024 px.

## Comments

- Artwork: option (a), the favicon as it is. No answer arrived on the open question, so the stated default applies.
- The art is a full-bleed dark square with sharp corners and no macOS margin. To see the 1024 px layer, extract the committed icon: `iconutil -c iconset -o /tmp/icon.iconset apps/desktop/src-tauri/icons/icon.icns`, then open `/tmp/icon.iconset/icon_512x512@2x.png` (1024 × 1024). Check it in Finder and the Dock; changing the art means pointing the script at a new source and running it again.
- The set is one run of `pnpm icon` (Tauri CLI 2.13) from `tauri icon ../site/src/app/icon.svg`: 52 files, 280 KB, including the Store logos and the `android/` and `ios/` folders this macOS app does not use.
- Reruns are reproducible in content but not in bytes: the 51 other files are identical, while `icons/icon.icns` changes because the order of the blocks inside the container varies (`ic07` first in one run, `ic13` in another). `iconutil` shows all ten layers are identical. In a clean tree a rerun therefore dirties only that one file.
- Verified: `icon.png` is 512 × 512; the five `bundle.icon` files exist; `iconutil -c iconset` succeeds and its `icon_512x512@2x.png` is 1024 × 1024; after `pnpm tauri build`, the bundle's `Contents/Resources/icon.icns` is byte-identical to `src-tauri/icons/icon.icns` and `CFBundleIconFile` names it.
