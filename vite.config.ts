import { existsSync, realpathSync } from "node:fs";
import { isAbsolute, resolve, sep } from "node:path";
import { defineConfig, type Plugin } from "vite";

const root = import.meta.dirname;
const swEntry = resolve(root, "src/sw.ts");

// Build entries: the app page, plus the service worker (src/sw.ts -> dist/sw.js, no hash,
// at the site root). The console (src/console/main.ts) is loaded with a dynamic import
// from src/pages/console.ts, so public visitors never download it.
const input: Record<string, string> = { index: resolve(root, "index.html") };
if (existsSync(swEntry)) input["sw"] = swEntry;
// D-010 Part 1 (accept-decline-security R1-12): the isolated /reply page. Its own HTML entry, so its
// import closure holds only src/reply/** (deny-listed). Served at /reply through netlify.toml.
const REPLY = resolve(root, "reply.html");
input["reply"] = REPLY;

// H-3 (docs/security-review-v1.md): the bundle may only contain the repo's own source and
// installed packages. Without this, `import p from "/proc/self/environ?url"` would publish the
// build environment into dist/. Build only: Vitest (serve mode) loads tests/ and needs no guard.
const nm = resolve(root, "node_modules");
const ALLOWED = [
  resolve(root, "src") + sep,
  resolve(root, "public") + sep,
  nm + sep,
  (existsSync(nm) ? realpathSync(nm) : nm) + sep,
];
const INDEX = resolve(root, "index.html");
const inside = (id: string): boolean => {
  const file = id.split("?")[0]!;
  if (file.startsWith("\0")) return true; // Vite/Rollup virtual modules
  if (!isAbsolute(file)) return false;
  const p = resolve(file);
  return p === INDEX || p === REPLY || ALLOWED.some((a) => p.startsWith(a));
};
function confineToRepo(): Plugin {
  return {
    name: "confine-to-repo",
    apply: "build",
    enforce: "pre",
    load(id) {
      if (!inside(id)) this.error(`build refused a file outside the repo source: ${JSON.stringify(id.slice(0, 120))}`);
      return null;
    },
    generateBundle(_o, bundle) {
      // CSS url() and HTML asset links don't go through load()
      for (const out of Object.values(bundle)) {
        const srcs = out.type === "chunk" ? out.moduleIds : (out.originalFileNames ?? []).map((f) => resolve(root, f));
        for (const s of srcs) if (!inside(s)) this.error(`${out.fileName} contains a file from outside the repo source`);
      }
    },
  };
}

export default defineConfig({
  plugins: [confineToRepo()],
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
