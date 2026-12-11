import { defineConfig } from "vite";

// One IIFE file that `src-tauri` embeds as an initialization script. The entry exports
// nothing, so `name` only satisfies Vite's requirement for the `iife` format.
export default defineConfig({
  publicDir: false,
  build: {
    outDir: "dist",
    emptyOutDir: true,
    lib: {
      entry: "src/main.ts",
      formats: ["iife"],
      name: "Ep133DesktopPolyfill",
      fileName: () => "polyfill.js",
    },
  },
});
