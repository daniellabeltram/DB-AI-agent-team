// Worked example 1: the server-side path policy for Agent Console proposals (llm-agent-security skill).
// Deny wins over allow. Normalize first. This is the check that still holds when an agent is tricked.
// Run: node knowledge/security-expert/examples/01-path-policy.mjs
import assert from "node:assert/strict";
import { posix } from "node:path";

const ALLOW = [/^src\//, /^public\//, /^docs\//, /^tests\//, /^index\.html$/, /^\.claude\/agents\//, /^\.claude\/skills\//, /^knowledge\//];
const DENY = [/^netlify\/functions\//, /^netlify\.toml$/, /(^|\/)_headers$/, /(^|\/)_redirects$/, /(^|\/)package(-lock)?\.json$/,
  /^pnpm-lock\.yaml$/, /^\.npmrc$/, /^vite\.config\./, /^tsconfig.*\.json$/, /^\.github\//, /(^|\/)\.env/, /^\.claude\/settings.*\.json$/,
  /^CLAUDE\.md$/, /^src\/sw\.ts$/, /^src\/content\/payment-links\.ts$/, /\.pem$/, /\.key$/,
  // D-010 Part 1 (R1-12): the /reply page writes mail from the owner's account. Code by stem and folder, the entry at
  // any depth, and public/reply as a prefix (a static file would shadow the /reply rewrite). Case-insensitive like paths.ts.
  /^src\/reply(\.|\/)/i, /(^|\/)reply\.html?$/i, /^public\/reply/i];

export function checkPath(p) {
  if (typeof p !== "string" || p.length === 0 || p.length > 300) return "empty or too long";
  if (/[\u0000-\u001f\u007f]/.test(p)) return "control character";
  if (/[\u200b-\u200f\u202a-\u202e\u2066-\u2069]/.test(p)) return "hidden Unicode";
  if (p.includes("\\")) return "backslash";
  if (/%2e|%2f|%5c/i.test(p)) return "URL-encoded path characters";
  if (p.startsWith("/")) return "absolute path";
  if (p.split("/").includes("..")) return "parent directory";
  if (posix.normalize(p) !== p) return "not normalized";
  if (p === ".git" || p.startsWith(".git/")) return ".git";
  if (DENY.some((r) => r.test(p))) return "deny-listed";
  if (!ALLOW.some((r) => r.test(p))) return "not on the allow-list";
  return null; // ok
}

export function checkProposal(files) {
  if (files.length > 20) return ["more than 20 files"];
  return files.flatMap((f) => {
    const why = checkPath(f.path);
    if (why) return [`${JSON.stringify(f.path)}: ${why}`];
    if (f.action !== "delete" && Buffer.byteLength(f.content ?? "", "utf8") > 200 * 1024) return [`${f.path}: larger than 200 KB`];
    if (f.action !== "delete" && /\u0000/.test(f.content ?? "")) return [`${f.path}: binary content`];
    return [];
  });
}

const good = ["src/replyx.ts", "src/pages/reply-help.ts", "docs/reply.md", "src/lib/score.ts", "docs/plans/deposit.md", "tests/score.test.ts", "index.html", ".claude/agents/qa-engineer.md", "knowledge/qa-engineer/docs/playwright-emulation.md"];
const bad = {
  "../netlify.toml": "parent directory",
  "src/../netlify/functions/approve.mts": "parent directory",
  "/etc/hosts": "absolute path",
  "src\\..\\x.ts": "backslash",
  "src/%2e%2e/netlify.toml": "URL-encoded path characters",
  "src//lib/x.ts": "not normalized",
  "./src/x.ts": "not normalized",
  ".git/config": ".git",
  "netlify.toml": "deny-listed",
  "netlify/functions/console-approve.mts": "deny-listed",
  ".github/workflows/ci.yml": "deny-listed",
  "package.json": "deny-listed",
  "knowledge/package.json": "deny-listed",
  "knowledge/package-lock.json": "deny-listed",
  ".env.production": "deny-listed",
  "CLAUDE.md": "deny-listed",
  "src/sw.ts": "deny-listed",
  "src/content/payment-links.ts": "deny-listed",
  "public/_headers": "deny-listed",
  "src/reply/mailto.ts": "deny-listed",
  "src/reply.js": "deny-listed",
  "src/Reply/config.ts": "deny-listed",
  "docs/reply.html": "deny-listed",
  "public/reply/index.html": "deny-listed",
  "public/Reply.htm": "deny-listed",
  "README.md": "not on the allow-list",
  "src/x\u0000.ts": "control character",
  "src/\u202eevil.ts": "hidden Unicode",
};
for (const p of good) assert.equal(checkPath(p), null, p);
for (const [p, why] of Object.entries(bad)) assert.equal(checkPath(p), why, JSON.stringify(p));
assert.deepEqual(checkProposal(Array.from({ length: 21 }, (_, i) => ({ path: `docs/${i}.md`, content: "x" }))), ["more than 20 files"]);
assert.equal(checkProposal([{ path: "src/big.ts", content: "a".repeat(200 * 1024 + 1) }]).length, 1);
assert.equal(checkProposal([{ path: "src/bin.ts", content: "ab\u0000cd" }]).length, 1);
console.log(`Allowed ${good.length} good paths; rejected ${Object.keys(bad).length} attack paths, oversize and binary files.`);
