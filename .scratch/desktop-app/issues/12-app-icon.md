# 12: Real app icon set from tauri icon

**Status:** ready-for-agent

**Kind:** task · **Size:** XS · **Wave:** 2 · **Plan refs:** D9, Phase 1

**What to build:**

D9 and Phase 1. Today's icon is a 64 px placeholder.
- Make a square source of at least 1024 px. Rasterise the Studio's SVG favicon, unless the author supplies artwork.
- Run `tauri icon` through the desktop package's CLI and commit the generated set, including the .icns.
- Set bundle.icon to the generated list.
- The author approves both the source and the result. That approval is a short human step.

**Blocked by:**

- [01: Desktop package in the workspace and a one-command release .app build](01-desktop-package-release-config.md)

**Unblocks:** nothing

**Parallel notes:** Touches only the icons folder and one line of the Tauri config. Nothing waits on it.

## Acceptance criteria

- [ ] The source is square and at least 1024 px
- [ ] The generated icons, including the .icns, are committed, and bundle.icon lists them
- [ ] The release .app shows the icon in Finder and the Dock (screenshot), and the author has approved it

## Open questions

- Icon: is a rasterised Studio SVG favicon acceptable as the 1024 px source, or will you supply artwork (12)?
