import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig } from "vite";

const root = import.meta.dirname;
const swEntry = resolve(root, "src/sw.ts");

// Build entries: the app page, plus the service worker (src/sw.ts -> dist/sw.js, no hash,
// at the site root). The console (src/console/main.ts) is loaded with a dynamic import
// from src/pages/console.ts, so public visitors never download it.
const input: Record<string, string> = { index: resolve(root, "index.html") };
if (existsSync(swEntry)) input["sw"] = swEntry;

export default defineConfig({
  build: {
    target: "es2022",
    sourcemap: false,
    rollupOptions: {
      input,
      output: {
        entryFileNames: (chunk) => (chunk.name === "sw" ? "sw.js" : "assets/[name]-[hash].js"),
        chunkFileNames: "assets/[name]-[hash].js",
        assetFileNames: "assets/[name]-[hash][extname]",
      },
    },
  },
});
