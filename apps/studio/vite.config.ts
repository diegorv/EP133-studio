import fs from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import path from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

const GUIDE_PREFIX = "/__local-guide";

const ASSET_MIME_TYPES: Record<string, string> = {
  ".svg": "image/svg+xml; charset=utf-8",
  ".webp": "image/webp",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
};

function sendNotFound(res: ServerResponse, message = "not found"): void {
  res.statusCode = 404;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify({ error: message }));
}

function resolveInsideRoot(rootDir: string, relativePath: string): string | null {
  if (!relativePath || relativePath.includes("\0")) return null;
  const resolvedRoot = path.resolve(rootDir);
  const resolvedTarget = path.resolve(resolvedRoot, relativePath);
  if (resolvedTarget !== resolvedRoot && !resolvedTarget.startsWith(`${resolvedRoot}${path.sep}`)) {
    return null;
  }
  return resolvedTarget;
}

function createLocalGuideMiddleware(guideRoot: string) {
  const assetsRoot = path.join(guideRoot, "assets");
  const catalogFile = path.join(guideRoot, "guides", "catalog.json");

  return (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const rawUrl = req.url;
    if (!rawUrl?.startsWith(GUIDE_PREFIX)) {
      next();
      return;
    }

    if (req.method !== "GET" && req.method !== "HEAD") {
      sendNotFound(res, "method not allowed");
      return;
    }

    if (!fs.existsSync(guideRoot)) {
      sendNotFound(res, "local guide mirror unavailable");
      return;
    }

    const parsedUrl = new URL(rawUrl, "http://127.0.0.1");
    const subPath = parsedUrl.pathname.slice(GUIDE_PREFIX.length);

    if (subPath === "/catalog.json") {
      if (!fs.existsSync(catalogFile)) {
        sendNotFound(res, "catalog not found");
        return;
      }
      res.statusCode = 200;
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.setHeader("Cache-Control", "no-cache");
      res.end(fs.readFileSync(catalogFile));
      return;
    }

    if (subPath === "/doc") {
      const relDocPath = parsedUrl.searchParams.get("path") ?? "";
      if (!relDocPath.endsWith(".md")) {
        sendNotFound(res, "invalid doc path");
        return;
      }
      const targetDoc = resolveInsideRoot(guideRoot, relDocPath);
      if (!targetDoc || !fs.existsSync(targetDoc) || !fs.statSync(targetDoc).isFile()) {
        sendNotFound(res, "doc not found");
        return;
      }
      res.statusCode = 200;
      res.setHeader("Content-Type", "text/markdown; charset=utf-8");
      res.setHeader("Cache-Control", "no-cache");
      res.end(fs.readFileSync(targetDoc));
      return;
    }

    if (subPath.startsWith("/assets/")) {
      let decodedRelAsset: string;
      try {
        decodedRelAsset = decodeURIComponent(subPath.slice("/assets/".length));
      } catch {
        sendNotFound(res, "invalid asset encoding");
        return;
      }
      const targetAsset = resolveInsideRoot(assetsRoot, decodedRelAsset);
      if (!targetAsset || !fs.existsSync(targetAsset) || !fs.statSync(targetAsset).isFile()) {
        sendNotFound(res, "asset not found");
        return;
      }
      const ext = path.extname(targetAsset).toLowerCase();
      const mime = ASSET_MIME_TYPES[ext];
      if (!mime) {
        sendNotFound(res, "unsupported asset type");
        return;
      }
      res.statusCode = 200;
      res.setHeader("Content-Type", mime);
      res.setHeader("Cache-Control", "public, max-age=3600");
      res.end(fs.readFileSync(targetAsset));
      return;
    }

    sendNotFound(res);
  };
}

function localEp133GuidePlugin(): Plugin {
  const guideRoot = path.resolve(import.meta.dirname, "../../docs/.local/ep133-reference");
  return {
    name: "local-ep133-guide",
    configureServer(server) {
      server.middlewares.use(createLocalGuideMiddleware(guideRoot));
    },
    configurePreviewServer(server) {
      server.middlewares.use(createLocalGuideMiddleware(guideRoot));
    },
  };
}

const DEBUG_LOG_BATCH_LIMIT = 1024 * 1024;

// Receives batches from src/api/debug-log.ts. Dev server only; `vite preview` serves a production build.
function ep133DebugLogPlugin(): Plugin {
  const logFile = path.resolve(import.meta.dirname, "logs/ep133-debug.log");
  return {
    name: "ep133-debug-log",
    configureServer(server) {
      fs.mkdirSync(path.dirname(logFile), { recursive: true });
      server.middlewares.use("/__ep133-debug-log", (req, res, next) => {
        if (req.method !== "POST") return next();
        // Any site open in the browser can send a simple POST here. Only the Studio page and its
        // Worker are same-origin, and pages cannot forge Sec-Fetch-Site.
        if (req.headers["sec-fetch-site"] !== "same-origin") {
          res.statusCode = 403;
          res.end();
          return;
        }
        const chunks: Buffer[] = [];
        let size = 0;
        req.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size > DEBUG_LOG_BATCH_LIMIT) {
            res.statusCode = 413;
            res.end();
            req.destroy();
            return;
          }
          chunks.push(chunk);
        });
        req.on("end", () => {
          fs.appendFile(logFile, Buffer.concat(chunks), (error) => {
            res.statusCode = error ? 500 : 204;
            res.end();
          });
        });
      });
    },
  };
}

export default defineConfig({
  base: process.env.STUDIO_BASE ?? "./",
  plugins: [react(), tailwindcss(), localEp133GuidePlugin(), ep133DebugLogPlugin()],
  build: {
    outDir: "dist",
  },
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "src"),
    },
  },
  server: {
    host: "127.0.0.1",
    port: 5175,
    strictPort: true,
  },
  preview: {
    host: "127.0.0.1",
    port: 5175,
    strictPort: true,
  },
});
