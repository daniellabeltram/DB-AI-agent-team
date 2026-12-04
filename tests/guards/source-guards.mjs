// Source guards (owner: qa-engineer, Wave 2). DENY-LISTED: human-reviewed only.
// Run: node tests/guards/source-guards.mjs   (npm run guard:src; part of `npm run build`)
//
// Every rule prints PASS, FAIL or SKIP. A rule that needs a file that doesn't exist yet SKIPs with a note.
// Exit code 1 when any rule FAILs. Rules are never weakened to get green; findings go to the file's owner.

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, posix, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import * as L from "./lib.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const rel = (p) => relative(ROOT, p).split(sep).join("/");
const read = (r) => readFileSync(join(ROOT, r), "utf8");
const has = (r) => existsSync(join(ROOT, r));

function files(dir, exts) {
  const base = join(ROOT, dir);
  if (!existsSync(base)) return [];
  const out = [];
  const go = (d) => {
    for (const name of readdirSync(d)) {
      if (name === "node_modules" || name === ".gitkeep") continue;
      const p = join(d, name);
      if (statSync(p).isDirectory()) go(p);
      else if (!exts || exts.some((e) => name.endsWith(e))) out.push(rel(p));
    }
  };
  go(base);
  return out.sort();
}

const TS = [".ts", ".mts"];
// F-1: the rules below that must also see a stray script file in src/ (it would not be accepted by src-file-types, but is scanned anyway).
const TSJS = [".ts", ".mts", ".js", ".mjs"];
const results = [];

/** rule(id, description, fn) where fn returns { violations: [{file,line,message}], skip?: string, checked?: n } */
function rule(id, description, fn) {
  let r;
  try {
    r = fn();
  } catch (e) {
    r = { violations: [{ file: "(guard)", line: 0, message: `guard crashed: ${e instanceof Error ? e.message : String(e)}` }] };
  }
  results.push({ id, description, ...r });
}

const scan = (list, fn) => {
  const violations = [];
  for (const f of list) for (const v of fn(read(f), f)) violations.push({ file: f, line: v.line ?? 0, message: v.message });
  return { violations, checked: list.length };
};

/* 1 secrets ---------------------------------------------------------------- */
rule("secrets", "no secret-shaped strings in src/, public/, index.html, netlify/ (paths.ts holds the scanner's own patterns), .env.example", () => {
  const list = [...files("src"), ...files("public"), ...files("netlify"),
    ...["index.html", ".env.example", "netlify.toml"].filter(has)];
  return scan(list, (t) => L.scanSecrets(t));
});

/* 2 no VITE secrets -------------------------------------------------------- */
rule("vite-secrets", "no VITE_* variable with a secret-like name in source or env files", () => {
  const list = [...files("src"), ...["index.html", ".env.example", "vite.config.ts", ".env", ".env.local", ".env.production"].filter(has)];
  return scan(list, (t) => L.scanViteSecrets(t));
});

rule("server-env-in-browser", "server env names (ANTHROPIC_API_KEY, GITHUB_TOKEN, ...) never appear in browser-bound src/ code (src/lib, content, pages, components, offline, main, api, styles)", () => {
  const browserDirs = ["src/lib", "src/content", "src/pages", "src/components", "src/offline", "src/styles", "src/auth"];
  const list = [...browserDirs.flatMap((d) => files(d)), ...["src/main.ts", "src/api.ts", "src/sw.ts"].filter(has)];
  return scan(list, (t, f) => L.scanServerEnvNames(t, f));
});

/* 3 outbound hosts --------------------------------------------------------- */
rule("outbound-hosts", "http(s) hosts: open-meteo API only in _lib/open-meteo.ts, buy.stripe.com only in payment-links.ts and sw.ts, nothing unknown", () => {
  const violations = [];
  let checked = 0;
  for (const f of [...files("src", TSJS), ...files("netlify", TSJS)]) {
    checked++;
    for (const v of L.scanHostsTs(read(f), f, f)) violations.push({ file: f, line: v.line, message: v.message });
  }
  for (const f of files("src", [".css"])) {
    checked++;
    for (const v of L.scanHostsRaw(read(f), f, { stripCssComments: true })) violations.push({ file: f, line: v.line, message: v.message });
  }
  for (const f of ["index.html", ...files("public")].filter((x) => has(x) && /\.(html|webmanifest|json|svg)$/.test(x))) {
    checked++;
    for (const v of L.scanHostsRaw(read(f), f, { stripHtmlComments: true })) violations.push({ file: f, line: v.line, message: v.message });
  }
  return { violations, checked };
});

rule("src-file-types", "F-1: src/** holds only .ts and .css files, so a .js, .mjs or .mts file can never shadow a deny-listed .ts module", () => {
  const all = files("src");
  return { violations: L.unexpectedSrcFiles(all).map((f) => ({ file: f, line: 0, message: "only .ts and .css files are allowed under src/ (extension shadowing)" })), checked: all.length };
});

/* Phase 1 client accounts (D-009 A2) --------------------------------------- */
// These rules scan whatever exists. A rule with nothing to scan SKIPs with a note (other agents add the files in parallel).
const textFiles = (dir) => files(dir).filter((f) => !/\.(png|jpe?g|webp|ico|woff2?|gif|avif)$/i.test(f));
const phase1Files = () => [...textFiles("src"), ...textFiles("netlify"), ...textFiles("public"), ...textFiles("supabase"),
  ...["index.html", "vite.config.ts", "netlify.toml", ".env.example"].filter(has)];
const skipIfNone = (r, note) => (r.checked ? r : { ...r, skip: note });

rule("supabase-host", `${L.SUPABASE_HOST} appears only in src/content/supabase-config.ts and netlify.toml; any other Supabase host or look-alike fails`, () =>
  skipIfNone(scan(phase1Files(), (t, f) => L.scanSupabaseHost(t, f)), "no source files to scan"));

rule("supabase-publishable-key", "sb_publishable_ appears in source only in src/content/supabase-config.ts", () => {
  const r = scan(phase1Files(), (t, f) => L.scanPublishableKey(t, f));
  return has(L.SUPABASE_CONFIG_FILE) ? r : { ...r, note: "supabase-config.ts does not exist yet" };
});

rule("supabase-env-names", "SUPABASE_SECRET_KEY, SUPABASE_SERVICE_ROLE_KEY, SERVICE_ROLE_KEY, SUPABASE_JWT_SECRET are used nowhere (src, netlify, vite config, netlify.toml, .env.example); no VITE_SUPABASE_*", () => {
  const list = phase1Files().filter((f) => !f.startsWith("tests/"));
  const a = scan(list, (t, f) => L.scanSupabaseEnvNames(t, f));
  const b = scan(list.filter((f) => !/\.(?:css|svg|webmanifest|json)$/.test(f)), (t) => L.scanViteSecrets(t).filter((x) => /VITE_SUPABASE/.test(x.message)));
  return { violations: [...a.violations, ...b.violations], checked: a.checked };
});

rule("hidden-characters", "no bidi controls, zero-width or other invisible characters in src, netlify, public, supabase, index.html, netlify.toml (includes src/auth/**)", () =>
  // paths.ts holds the path policy's own invisible-character regexes as literal characters, like the secret scanner's patterns (see the secrets rule).
  skipIfNone(scan(phase1Files(), (t) => L.scanHiddenChars(t)), "no source files to scan"));

/* 4 ruling 2a -------------------------------------------------------------- */
// Orchestrator ruling (F4): booking-ref.ts is browser-only and may use globalThis (crypto, sessionStorage).
// The exemption is void if any netlify/** file reaches it through imports, directly or via other modules.
const BROWSER_ONLY_GLOBALTHIS = "src/lib/booking-ref.ts";
rule("server-shared-tokens", "ruling 2a: no process/Netlify/globalThis/fetch/eval/Function/require/XMLHttpRequest/import()/atob/fromCharCode in src/lib/** and src/content/** (booking-ref.ts exempt from globalThis only while no netlify/** file imports it)", () => {
  const readOrNull = (p) => (has(p) ? read(p) : null);
  const chain = L.importChainTo(readOrNull, files("netlify", TS), BROWSER_ONLY_GLOBALTHIS);
  const exemptActive = chain === null;
  const violations = [];
  if (!exemptActive) violations.push({ file: chain[0], line: 0, message: `${BROWSER_ONLY_GLOBALTHIS} is exempt from the globalThis ban only while server code never imports it, but it is reachable: ${chain.join(" -> ")}` });
  const list = [...files("src/lib", TS), ...files("src/content", TS)];
  for (const f of list) {
    for (const v of L.scanBannedTokens(read(f), f)) {
      if (exemptActive && f === BROWSER_ONLY_GLOBALTHIS && /"globalThis"/.test(v.message)) continue;
      violations.push({ file: f, line: v.line ?? 0, message: v.message });
    }
  }
  return { violations, checked: list.length };
});

rule("server-shared-strings", "H-2: no .constructor access and no process/env/globalThis/constructor/Function strings (templates and concatenations folded) in src/lib/** and src/content/**", () =>
  scan([...files("src/lib", TS), ...files("src/content", TS)], L.scanDangerousStrings));

// H-2: code that a function runs must not be proposal-editable. The list lives in paths.ts (Quinn); the deny list decides.
const policy = await L.loadPathPolicy(read("netlify/functions/_lib/paths.ts"));
rule("server-runtime-denied", "H-2: every SERVER_RUNTIME_SOURCES file, and every src/ file in the runtime import closure of netlify/functions/*.mts, is matched by WRITE_DENY (paths.ts)", () => {
  const readOrNull = (p) => (has(p) ? read(p) : null);
  const violations = [];
  for (const f of policy.SERVER_RUNTIME_SOURCES) {
    if (!has(f)) violations.push({ file: f, line: 0, message: "listed in SERVER_RUNTIME_SOURCES but does not exist" });
    else if (!policy.isDenied(f)) violations.push({ file: f, line: 0, message: "in SERVER_RUNTIME_SOURCES but not matched by WRITE_DENY: a console proposal could change code that runs next to the secrets" });
  }
  const entries = files("netlify/functions", [".mts"]).filter((f) => f.split("/").length === 3);
  const closure = L.runtimeImportClosure(readOrNull, entries).filter((f) => f.startsWith("src/"));
  for (const f of closure) {
    if (!policy.isDenied(f)) violations.push({ file: f, line: 0, message: "reachable from netlify/functions/*.mts at run time but not matched by WRITE_DENY (add it to WRITE_DENY in paths.ts)" });
    if (!policy.SERVER_RUNTIME_SOURCES.includes(f) && !f.startsWith("src/console/") && f !== "src/content/payment-links.ts" && f !== "src/sw.ts") violations.push({ file: f, line: 0, message: "reachable from netlify/functions/*.mts but missing from SERVER_RUNTIME_SOURCES" });
  }
  return { violations, checked: closure.length + policy.SERVER_RUNTIME_SOURCES.length };
});

rule("console-loader-denied", "M-1: src/pages/console.ts (the loader that runs on /console next to the login form) is matched by WRITE_DENY", () => ({
  violations: policy.isDenied("src/pages/console.ts") ? [] : [{ file: "src/pages/console.ts", line: 0, message: "not matched by WRITE_DENY: an approved proposal could capture the console password in the DOM" }],
  checked: 1,
}));

/* H-3 / L-5 (security review 2026-12-01) ---------------------------------- */
rule("vite-confine-to-repo", "H-3: vite.config.ts defines the confineToRepo plugin (enforce pre, load and generateBundle hooks that fail the build) and calls it in `plugins`", () => {
  if (!has("vite.config.ts")) return { violations: [{ file: "vite.config.ts", line: 0, message: "missing" }] };
  return scan(["vite.config.ts"], (t, f) => L.scanViteConfigConfinement(t, f));
});

rule("netlify-import-extensions", "L-5: every relative import, re-export and import() in netlify/** names an explicit .ts or .mts file", () =>
  scan(files("netlify", TS), (t, f) => L.scanImportExtensions(t, f)));

/* 5 import direction ------------------------------------------------------- */
// D-010 Part 1: src/reply/** is deny-listed too (WRITE_DENY in paths.ts), so it counts as deny-listed code here.
const DENY_SRC = (p) => p.startsWith("src/console/") || p.startsWith("src/reply/") || p === "src/sw.ts" || p === "src/content/payment-links.ts";
const isDenyListed = (p) => DENY_SRC(p) || p.startsWith("netlify/functions/") || p.startsWith("netlify/") || p.startsWith("tests/guards/");
// Ruling 2: these two functions import the pure scoring libraries at runtime, by design (ADR-008 risk, owner decides).
const VALUE_IMPORT_EXCEPTIONS = {
  "netlify/functions/forecast.mts": ["src/lib/golden-hour", "src/lib/locations", "src/lib/score"],
  "netlify/functions/_lib/open-meteo.ts": ["src/lib/golden-hour"],
};
rule("import-direction", "deny-listed code (src/console/**, src/reply/**, src/sw.ts, payment-links.ts, netlify/**) value-imports only deny-listed files; proposal-editable files only via `import type` (ruling 2 exceptions listed)", () => {
  const list = [...files("src/console", TSJS), ...files("src/reply", TSJS), ...files("netlify", TSJS), ...["src/sw.ts", "src/content/payment-links.ts"].filter(has)];
  const violations = [];
  for (const f of list) {
    for (const imp of L.valueImports(read(f), f)) {
      if (!imp.spec.startsWith(".")) continue;
      const target = posix.normalize(posix.join(posix.dirname(f), imp.spec)).replace(/\.(m?ts|js|mjs)$/, "");
      if (isDenyListed(target + ".ts") || isDenyListed(target)) continue;
      if ((VALUE_IMPORT_EXCEPTIONS[f] ?? []).includes(target)) continue;
      violations.push({ file: f, line: imp.line, message: `value ${imp.kind} of proposal-editable ${target} from deny-listed code; use \`import type\` (a console proposal could change what this code runs)` });
    }
  }
  return { violations, checked: list.length };
});

/* D-010 Part 1: the reply closure (accept-decline-security R1-12) --------- */
rule("reply-closure", "R1-12: src/reply/** imports only src/reply/**, uses none of fetch/XMLHttpRequest/sendBeacon/WebSocket/storage/timers/innerHTML/script navigation, and reply.html and reply.css load only src/reply assets", () => {
  const list = files("src/reply", TSJS);
  const violations = [];
  for (const f of list) {
    for (const v of L.scanReplyImports(read(f), f)) violations.push({ file: f, line: v.line, message: v.message });
    for (const v of L.scanReplyBannedApis(read(f), f)) violations.push({ file: f, line: v.line, message: v.message });
  }
  for (const f of files("src/reply", [".css"])) for (const v of L.scanReplyCss(read(f))) violations.push({ file: f, line: v.line, message: v.message });
  if (!has("reply.html")) violations.push({ file: "reply.html", line: 0, message: "missing" });
  else {
    for (const v of L.scanReplyHtml(read("reply.html"))) violations.push({ file: "reply.html", line: v.line, message: v.message });
    for (const v of L.scanReplyMetaCsp(read("reply.html"))) violations.push({ file: "reply.html", line: v.line, message: v.message });
  }
  if (list.length === 0) violations.push({ file: "src/reply", line: 0, message: "no reply sources found (the guard would be checking nothing)" });
  return { violations, checked: list.length + 1 };
});

rule("reply-link-importers", "only src/components/booking-state.ts and src/lib/booking-schema.ts import src/reply/link.ts", () => {
  const list = files("src", TSJS).filter((f) => !f.startsWith("src/reply/"));
  const violations = [];
  for (const f of list) for (const v of L.scanReplyLinkImporters(read(f), f)) violations.push({ file: f, line: v.line, message: v.message });
  for (const f of L.REPLY_LINK_IMPORTERS) {
    if (!has(f)) violations.push({ file: f, line: 0, message: "listed as a reply-link importer but missing (update the guard with the change)" });
    else if (!L.valueImports(read(f), f).some((i) => i.spec.endsWith("reply/link"))) violations.push({ file: f, line: 0, message: "listed as a reply-link importer but no longer imports it (the allow-list must stay tight)" });
  }
  return { violations, checked: list.length };
});

rule("console-isolation", "src/console/** is reachable only through the dynamic import in src/pages/console.ts, and index.html never references it", () => {
  const violations = [];
  const others = [...files("src", TS)].filter((f) => !f.startsWith("src/console/") && f !== "src/pages/console.ts");
  for (const f of others) {
    for (const imp of L.valueImports(read(f), f)) {
      if (/(^|\/)console(\/|$)/.test(imp.spec) && imp.spec.startsWith(".")) {
        const target = posix.normalize(posix.join(posix.dirname(f), imp.spec));
        if (target.startsWith("src/console")) violations.push({ file: f, line: imp.line, message: `imports ${imp.spec}; only src/pages/console.ts may (lazily)` });
      }
    }
  }
  if (has("src/pages/console.ts")) {
    const imps = L.valueImports(read("src/pages/console.ts"), "src/pages/console.ts").filter((i) => i.spec.includes("console"));
    for (const i of imps) if (i.kind !== "dynamic-import") violations.push({ file: "src/pages/console.ts", line: i.line, message: "static import of the console; it must be a dynamic import() so public visitors never download it" });
  }
  if (has("index.html") && /src\/console|console\/main/.test(L.blankHtmlComments(read("index.html")))) {
    violations.push({ file: "index.html", line: 1, message: "index.html references the console entry" });
  }
  return { violations, checked: others.length };
});

rule("auth-isolation", "F-G3: src/auth/** and src/content/supabase-config.ts are reached from the rest of src/ only by src/pages/auth.ts, and only through a dynamic import()", () => {
  const list = files("src", TS).filter((f) => !f.startsWith("src/auth/") && f !== L.SUPABASE_CONFIG_FILE);
  const violations = [];
  for (const f of list) for (const v of L.scanAuthIsolation(read(f), f)) violations.push({ file: f, line: v.line, message: v.message });
  const loader = has(L.AUTH_LOADER_FILE) ? L.valueImports(read(L.AUTH_LOADER_FILE), L.AUTH_LOADER_FILE).filter((i) => i.spec.includes("auth/")) : [];
  if (has(L.AUTH_LOADER_FILE) && loader.length === 0) violations.push({ file: L.AUTH_LOADER_FILE, line: 1, message: "no import() of the auth chunk found (the guard would be checking nothing)" });
  return { violations, checked: list.length };
});

/* 6 DOM safety ------------------------------------------------------------- */
const UI = () => [...files("src/pages", TS), ...files("src/components", TS)];
rule("inner-html", "no innerHTML/outerHTML/insertAdjacentHTML/document.write with non-literal data in src/pages/**, src/components/**, src/console/**, src/main.ts, src/api.ts (sanitizer calls allowed)", () =>
  scan([...UI(), ...files("src/console", TS), ...["src/main.ts", "src/api.ts"].filter(has)], (t, f) => L.scanDangerousHtml(t, f)));

rule("inline-style", "no style= attributes, <style> blocks, setAttribute('style'), cssText in src/** or index.html (CSP style-src 'self')", () => {
  const ts = scan(files("src", TS), (t, f) => L.scanInlineStyleTs(t, f));
  const html = has("index.html") ? scan(["index.html"], (t) => L.scanInlineStyleHtml(t)) : { violations: [], checked: 0 };
  return { violations: [...ts.violations, ...html.violations], checked: ts.checked + html.checked };
});

rule("status-text", 'no "Booked"/"Confirmed" status text in src/content/**, src/pages/**, src/components/**', () =>
  scan([...files("src/content", TS), ...UI()], (t, f) => L.scanStatusText(t, f)));

/* 7 forms: blueprint == schema == pinned list ------------------------------ */
function formRule(id, formName, constName, pinned) {
  rule(id, `index.html "${formName}" blueprint == ${constName} (src/lib/contracts.ts) == pinned list in tests/guards/lib.mjs, honeypot and data-netlify set`, () => {
    if (!has("index.html")) return { violations: [], skip: "index.html missing" };
    const forms = L.parseForms(read("index.html"));
    const form = forms[formName];
    if (!form) return { violations: [], skip: `no <form name="${formName}"> in index.html yet (netlify-engineer adds it)` };
    const violations = [];
    const push = (m) => violations.push({ file: "index.html", line: form.line, message: m });
    if (form.attrs["data-netlify"] !== "true") push('data-netlify="true" missing');
    if (form.attrs["netlify-honeypot"] !== "bot-field") push('netlify-honeypot="bot-field" missing');
    if (!form.hidden) push("blueprint form must be hidden");
    for (const d of L.diffFieldLists(form.fields, pinned, "blueprint", "the pinned list")) push(d.message);
    if (has("src/lib/contracts.ts")) {
      const c = L.extractConstStringArray(read("src/lib/contracts.ts"), constName);
      if (!c) violations.push({ file: "src/lib/contracts.ts", line: 1, message: `${constName} not found` });
      else {
        for (const d of L.diffFieldLists(c, pinned, constName, "the pinned list")) violations.push({ file: "src/lib/contracts.ts", line: 1, message: d.message });
        for (const d of L.diffFieldLists(form.fields, c, "blueprint", constName)) push(d.message);
      }
    }
    return { violations, checked: 1 };
  });
}
formRule("blueprint-booking", "booking", "BOOKING_FIELDS", L.PINNED_BOOKING_FIELDS);
formRule("blueprint-questionnaire", "questionnaire", "QUESTIONNAIRE_FIELDS", L.PINNED_QUESTIONNAIRE_FIELDS);

rule("form-names-unique", "blueprint forms have unique names, and the page sends only form-names that exist", () => {
  if (!has("index.html")) return { violations: [], skip: "index.html missing" };
  const html = L.blankHtmlComments(read("index.html"));
  const names = [...html.matchAll(/<form\b[^>]*\bname\s*=\s*"([^"]+)"/gi)].map((m) => m[1]);
  const violations = names.filter((n, i) => names.indexOf(n) !== i).map((n) => ({ file: "index.html", line: 1, message: `duplicate form name ${n}` }));
  const known = new Set(names);
  for (const f of [...files("src/pages", TS), ...files("src", TS).filter((x) => x === "src/lib/contracts.ts" || x === "src/lib/booking-schema.ts")]) {
    for (const m of read(f).matchAll(/["']form-name["']\s*[,:]\s*["']([a-z-]+)["']/g)) {
      if (!known.has(m[1])) violations.push({ file: f, line: 0, message: `sends form-name "${m[1]}" but no blueprint form of that name exists` });
    }
  }
  return { violations, checked: names.length };
});

/* 8 prices (D-007) --------------------------------------------------------- */
rule("price-table", "pricing.ts constants and Dawn's PACKAGES strings == D-007; docs/decisions.md still shows the same table", () => {
  const violations = [];
  const bad = (file, message) => violations.push({ file, line: 0, message });
  const D = L.D007;
  // the formula applied to the guard's own expected totals (keeps the table honest)
  for (const [id, p] of Object.entries(D.fixed)) {
    if (Math.round((p.total * D.depositPercent) / 100) !== p.deposit || p.total - p.deposit !== p.balance) bad("tests/guards/lib.mjs", `D007 table for ${id} is internally inconsistent`);
  }
  if (!has("src/lib/pricing.ts")) return { violations, skip: "src/lib/pricing.ts missing" };
  const pr = read("src/lib/pricing.ts");
  const fixed = L.extractObjectConst(pr, "FIXED_TOTAL_CENTS");
  for (const [id, p] of Object.entries(D.fixed)) if (fixed?.[id] !== p.total) bad("src/lib/pricing.ts", `FIXED_TOTAL_CENTS.${id} is ${fixed?.[id]}, D-007 says ${p.total}`);
  for (const [n, want] of [["DEPOSIT_PERCENT", D.depositPercent]]) {
    const got = L.extractNumberConst(pr, n);
    if (got !== want) bad("src/lib/pricing.ts", `${n} is ${got}, D-007 says ${want}`);
  }
  if (has("src/content/policy.ts")) {
    const pk = L.extractObjectConst(read("src/content/policy.ts"), "PACKAGES");
    const want = D.fixed;
    for (const [id, p] of Object.entries(want)) {
      const got = pk?.[id];
      if (!got) { bad("src/content/policy.ts", `PACKAGES.${id} missing`); continue; }
      if (got.priceLine !== p.price) bad("src/content/policy.ts", `PACKAGES.${id}.priceLine "${got.priceLine}" != "${p.price}"`);
      if (got.depositLine !== p.depositLine) bad("src/content/policy.ts", `PACKAGES.${id}.depositLine "${got.depositLine}" != "${p.depositLine}"`);
      if (got.balanceLine !== p.balanceLine) bad("src/content/policy.ts", `PACKAGES.${id}.balanceLine "${got.balanceLine}" != "${p.balanceLine}"`);
    }
    const pol = read("src/content/policy.ts");
    for (const phrase of ["20%", "non-refundable", "48 hours", "bad weather", "balance is due on the day of your shoot"]) {
      if (!pol.includes(phrase)) bad("src/content/policy.ts", `deposit policy wording lost "${phrase}" (D-007)`);
    }
  }
  if (has("src/content/payment-links.ts")) {
    const pl = read("src/content/payment-links.ts");
    for (const [id, p] of Object.entries(D.fixed)) {
      const line = pl.split("\n").find((l) => new RegExp(`^\\s*"?${id}"?:`).test(l));
      if (!line) bad("src/content/payment-links.ts", `${id} has no PAYMENT_LINKS entry`);
      else if (!line.includes(p.depositLine)) bad("src/content/payment-links.ts", `${id} link comment does not state the ${p.depositLine} deposit`);
    }
  }
  if (has("docs/decisions.md")) {
    const d = read("docs/decisions.md");
    for (const p of Object.values(D.fixed)) {
      const name = p.name.replace(/[.*+?^${}()|[\]\\\/]/g, "\\$&");
      if (!new RegExp(`\\|\\s*${name}\\s*\\|\\s*\\${p.price}\\b.*\\*\\*\\${p.depositLine}\\*\\*\\s*\\|\\s*\\${p.balanceLine}\\s*\\|`).test(d)) bad("docs/decisions.md", `D-007 A1 row for ${p.name} no longer matches the guard's table; the decision wins, so update tests/guards/lib.mjs together with a new decision record`);
    }
  }
  return { violations, checked: 1 };
});

/* 9 headers ---------------------------------------------------------------- */
rule("csp", `netlify.toml CSP: script-src 'self', no unsafe-inline/eval, connect-src exactly 'self' https://${L.SUPABASE_HOST} (no wildcard, scheme source or extra host), frame-ancestors 'none'`, () => {
  if (!has("netlify.toml")) return { violations: [], skip: "netlify.toml missing" };
  return scan(["netlify.toml"], (t) => [...L.scanCsp(t), ...L.replyCspMissing(t)]);
});

/* 10 manifest -------------------------------------------------------------- */
rule("manifest", "public/manifest.webmanifest: standalone, 192 + 512 + maskable icons that exist, no console shortcut, no prefer_related_applications", () => {
  if (!has("public/manifest.webmanifest")) return { violations: [], skip: "manifest missing" };
  const violations = [];
  const bad = (m) => violations.push({ file: "public/manifest.webmanifest", line: 1, message: m });
  const m = JSON.parse(read("public/manifest.webmanifest"));
  if (m.display !== "standalone") bad(`display is ${m.display}`);
  if (m.prefer_related_applications === true) bad("prefer_related_applications is true");
  const icons = m.icons ?? [];
  if (!icons.some((i) => i.sizes === "192x192")) bad("no 192x192 icon");
  if (!icons.some((i) => i.sizes === "512x512" && !i.purpose)) bad("no plain 512x512 icon");
  if (!icons.some((i) => String(i.purpose ?? "").includes("maskable"))) bad("no maskable icon");
  for (const i of icons) if (!has(`public${i.src}`)) bad(`icon ${i.src} missing from public/`);
  for (const s of m.shortcuts ?? []) if (/console/i.test(`${s.url} ${s.name}`)) bad(`shortcut "${s.name}" points at the console`);
  return { violations, checked: 1 };
});

/* 11 service worker source ------------------------------------------------- */
rule("sw-source", "src/sw.ts mentions /console and /api/console only inside routeFor() (the bypass), and never touches buy.stripe.com in code", () => {
  if (!has("src/sw.ts")) return { violations: [], skip: "src/sw.ts missing" };
  return scan(["src/sw.ts"], (t) => L.scanSwSourceConsoleRefs(t));
});

/* report ------------------------------------------------------------------- */
let fail = 0, pass = 0, skip = 0;
for (const r of results) {
  if (r.skip) { skip++; console.log(`SKIP  ${r.id}: ${r.skip}`); continue; }
  if (r.violations.length) {
    fail++;
    console.log(`FAIL  ${r.id}: ${r.description}`);
    for (const v of r.violations) console.log(`        ${v.file}${v.line ? `:${v.line}` : ""}  ${v.message}`);
  } else {
    pass++;
    console.log(`PASS  ${r.id} (${r.checked ?? 0} file${r.checked === 1 ? "" : "s"})${r.note ? `  note: ${r.note}` : ""}`);
  }
}
console.log(`\nsource guards: ${pass} passed, ${fail} failed, ${skip} skipped of ${results.length} rules`);
process.exit(fail ? 1 : 0);
