// Dist guards (owner: qa-engineer, Wave 2). DENY-LISTED: human-reviewed only.
// Run after `vite build`: node tests/guards/dist-guards.mjs   (npm run guard:dist; last step of `npm run build`)
// Exit code 1 when any rule FAILs.

import { existsSync, lstatSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import * as L from "./lib.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const DIST = join(ROOT, "dist");
const rel = (p) => relative(ROOT, p).split(sep).join("/");
const read = (p) => readFileSync(join(ROOT, p), "utf8");

// Every file under dist/, whatever its name or extension (H-3). Symlinks are reported, never followed.
const symlinks = [];
function walkDist(dir = DIST, out = []) {
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    const st = lstatSync(p);
    if (st.isSymbolicLink()) symlinks.push(rel(p));
    else if (st.isDirectory()) walkDist(p, out);
    else out.push(rel(p));
  }
  return out.sort();
}

if (!existsSync(DIST)) {
  console.log("FAIL  dist/ does not exist; run `vite build` first");
  process.exit(1);
}

const all = walkDist();
// Phase 1 accounts: the Supabase host may sit in lazy chunks only (dist-supabase proves the main entry and its static imports hold none).
const mainClosure = L.mainEntryClosure(all.map((f) => ({ path: f.replace(/^dist\//, ""), bytes: readFileSync(join(ROOT, f)) }))).closure;
const TEXT = all.filter((f) => /\.(js|mjs|css|html|webmanifest|json|txt|svg|map)$/.test(f));
const results = [];
const rule = (id, description, fn) => {
  let r;
  try { r = fn(); } catch (e) { r = { violations: [{ file: "(guard)", line: 0, message: `guard crashed: ${e instanceof Error ? e.message : String(e)}` }] }; }
  results.push({ id, description, ...r });
};
const scan = (list, fn) => {
  const violations = [];
  for (const f of list) for (const v of fn(read(f), f)) violations.push({ file: f, line: v.line ?? 0, message: v.message });
  return { violations, checked: list.length };
};

// H-3: these rules read EVERY file in dist/ (any extension, or none), decode data: URLs and long base64 runs, and
// check the file set. The rule bodies live in lib.mjs (distContentRules) so tests/unit/guards.test.ts can feed them a fake build.
for (const r of L.distContentRules(all.map((f) => ({ path: f.replace(/^dist\//, ""), bytes: readFileSync(join(ROOT, f)) })))) {
  if (r.id === "dist-file-set") r.violations.push(...symlinks.map((f) => ({ file: f, line: 0, message: "symbolic link in dist/" })));
  results.push(r);
}

rule("dist-no-extras", "no source maps, .env files or .pem/.key files in dist/", () => {
  const bad = all.filter((f) => /\.map$|(^|\/)\.env|\.(pem|key)$/.test(f));
  return { violations: bad.map((f) => ({ file: f, line: 0, message: "must not be published" })), checked: all.length };
});

rule("dist-outbound-hosts", "built JS/HTML/CSS/manifest reference no unknown host and no restricted host (Open-Meteo API, Stripe, GitHub, Anthropic)", () => {
  const violations = [];
  for (const f of TEXT.filter((x) => /\.(js|html|css|webmanifest)$/.test(x))) {
    let text = read(f);
    if (/^dist\/assets\/.*\.js$/.test(f)) {
      // payment-links.ts is bundled into the main chunk (orchestrator ruling): in app chunks, and only there,
      // buy.stripe.com may appear as the origin constant "https://buy.stripe.com" or as a Payment Link
      // "https://buy.stripe.com/<id>". The source guard pins which source file it comes from; dist/sw.js stays fully restricted.
      text = text.replace(/https:\/\/buy\.stripe\.com(?:\/[A-Za-z0-9_]{1,200})?(?![A-Za-z0-9_.\/-])/g, "");
      // D-010 (accept-decline-plan §3.1): MAIN_ORIGIN (src/reply/config.ts) is bundled into app chunks because the booking
      // form builds reply links. Only that exact origin, as a quoted or path-prefixed literal, and only in app chunks.
      // The source guard pins its file; dist/sw.js and the HTML stay fully restricted.
      text = text.replace(/https:\/\/photobooking-beltram\.netlify\.app(?=\/|["'`])/g, "");
      // Owner request 2026-12-04: the footer and home link to her Instagram profile (navigation only, never fetched).
      // Only that exact profile URL, and only in app chunks; the source guard pins it to src/components/ui-text.ts.
      text = text.split("https://www.instagram.com/dbeltramphotography/").join("");
      // The bundled zod library carries JSON Schema $schema identifiers. They name a schema dialect and are never fetched.
      if (!mainClosure.has(f.replace(/^dist\//, ""))) text = text.split(`https://${L.SUPABASE_HOST}`).join("");
      // The auth chunk bundles EMAIL_CONFIRM_URL and PASSWORD_RESET_URL: those two URLs and the bare origin, outside the main closure only.
      text = L.stripLazyAuthUrls(text, mainClosure.has(f.replace(/^dist\//, "")));
      text = text.replace(/https?:\/\/json-schema\.org\/[A-Za-z0-9_\/.#-]*/g, "");
    }
    for (const v of L.scanHostsRaw(text, f.replace(/^dist\//, "dist:"))) violations.push({ file: f, line: v.line, message: v.message });
  }
  return { violations, checked: TEXT.length };
});

rule("dist-index", "dist/index.html: no inline <script> or <style>, no style= attribute, links the manifest and apple-touch-icon", () => {
  if (!existsSync(join(DIST, "index.html"))) return { violations: [{ file: "dist/index.html", line: 0, message: "missing" }] };
  const html = read("dist/index.html");
  const clean = L.blankHtmlComments(html);
  const violations = L.scanInlineStyleHtml(html).map((v) => ({ file: "dist/index.html", line: v.line, message: v.message }));
  for (const m of clean.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    if (!/\bsrc\s*=/.test(m[1]) && m[2].trim()) violations.push({ file: "dist/index.html", line: 0, message: "inline <script> (CSP script-src 'self')" });
  }
  if (!/rel="manifest"/.test(clean)) violations.push({ file: "dist/index.html", line: 0, message: "no manifest link" });
  if (!/rel="apple-touch-icon"/.test(clean)) violations.push({ file: "dist/index.html", line: 0, message: "no apple-touch-icon link" });
  return { violations, checked: 1 };
});

rule("dist-public-has-no-console", "files linked from dist/index.html (the public bundle) contain no /api/console calls, so public visitors never download console code", () => {
  if (!existsSync(join(DIST, "index.html"))) return { violations: [], skip: "dist/index.html missing" };
  const html = read("dist/index.html");
  const linked = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+\.js)"/g)].map((m) => `dist${m[1]}`);
  const violations = [];
  for (const f of linked) {
    if (!existsSync(join(ROOT, f))) { violations.push({ file: f, line: 0, message: "linked from index.html but missing" }); continue; }
    const t = read(f);
    if (t.includes("/api/console")) violations.push({ file: f, line: 0, message: "public bundle contains /api/console (console code leaked into the main chunk)" });
  }
  return { violations, checked: linked.length };
});

// D-010 Part 1: reply.html shares assets/config-*.js (src/reply/config.ts + Vite's modulepreload polyfill) with index.html. Accepted, but only
// while everything reply.html loads is small, named for a reply module and free of every banned API (distReplyRule in lib.mjs).
// C-1: literals that exist only in source outside src/reply/ (a literal also present in src/reply/ is shared, not foreign).
const srcFiles = (dir) => { const out = []; const go = (d) => { for (const n of readdirSync(d)) { const p = join(d, n); if (lstatSync(p).isDirectory()) go(p); else if (/\.ts$/.test(n)) out.push(p); } }; go(join(ROOT, dir)); return out; };
const lits = (list) => new Set(list.flatMap((p) => L.sourceLiterals(readFileSync(p, "utf8"), rel(p))));
const replyAll = [...lits(srcFiles("src/reply"))].join("\0"); // a literal that is a piece of a reply literal is shared, not foreign
const foreignLiterals = [...lits(srcFiles("src").filter((p) => !rel(p).startsWith("src/reply/")))].filter((l) => !replyAll.includes(l));
results.push(L.distReplyRule(all.map((f) => ({ path: f.replace(/^dist\//, ""), bytes: readFileSync(join(ROOT, f)) })), { foreignLiterals }));

rule("dist-sw", "dist/sw.js exists, is classic script (no export), was built from src/sw.ts, and references /console and /api/console only as startsWith() bypass tests", () => {
  const violations = [];
  const bad = (m) => violations.push({ file: "dist/sw.js", line: 0, message: m });
  if (!existsSync(join(DIST, "sw.js"))) return { violations: [{ file: "dist/sw.js", line: 0, message: "missing (vite.config.ts must build src/sw.ts to /sw.js)" }] };
  const js = read("dist/sw.js");
  if (L.hasEsmExport(js)) bad("contains an ES module export; a classic service worker must not");
  if (/\bimport\s*\(|^\s*import\s/m.test(js)) bad("contains import statements; the SW must be one self-contained file");
  if (!existsSync(join(ROOT, "src/sw.ts"))) bad("src/sw.ts missing, so dist/sw.js cannot be traced to it");
  else {
    const fp = L.swFingerprints(read("src/sw.ts"));
    const hit = fp.filter((s) => js.includes(s));
    if (fp.length >= 4 && hit.length / fp.length < 0.8) bad(`only ${hit.length} of ${fp.length} string literals from src/sw.ts appear in dist/sw.js (stale or not built from it)`);
    for (const v of L.scanSwSourceConsoleRefs(read("src/sw.ts"))) violations.push({ file: "src/sw.ts", line: v.line, message: v.message });
  }
  for (const v of L.scanSwBuiltConsoleRefs(js)) bad(v.message);
  if (/buy\.stripe\.com/.test(js)) bad("buy.stripe.com appears in the SW code; the SW must never touch it (cross-origin bypass only)");
  return { violations, checked: 1 };
});

rule("dist-manifest", "dist manifest: standalone, 192 and 512 icons exist in dist, no console shortcut", () => {
  const f = "dist/manifest.webmanifest";
  if (!existsSync(join(ROOT, f))) return { violations: [{ file: f, line: 0, message: "missing" }] };
  const m = JSON.parse(read(f));
  const violations = [];
  const bad = (msg) => violations.push({ file: f, line: 0, message: msg });
  if (m.display !== "standalone") bad(`display is ${m.display}`);
  for (const s of m.shortcuts ?? []) if (/console/i.test(`${s.url} ${s.name}`)) bad(`shortcut "${s.name}" targets the console`);
  for (const i of m.icons ?? []) if (!existsSync(join(DIST, i.src))) bad(`icon ${i.src} missing from dist`);
  if (!(m.icons ?? []).some((i) => i.sizes === "192x192") || !(m.icons ?? []).some((i) => i.sizes === "512x512")) bad("needs 192x192 and 512x512 icons");
  return { violations, checked: 1 };
});

let fail = 0, pass = 0, skip = 0;
for (const r of results) {
  if (r.skip) { skip++; console.log(`SKIP  ${r.id}: ${r.skip}`); continue; }
  if (r.violations.length) {
    fail++;
    console.log(`FAIL  ${r.id}: ${r.description}`);
    for (const v of r.violations) console.log(`        ${v.file}${v.line ? `:${v.line}` : ""}  ${v.message}`);
  } else {
    pass++;
    console.log(`PASS  ${r.id} (${r.checked ?? 0} file${r.checked === 1 ? "" : "s"})`);
  }
}
console.log(`\ndist guards: ${pass} passed, ${fail} failed, ${skip} skipped of ${results.length} rules`);
process.exit(fail ? 1 : 0);
