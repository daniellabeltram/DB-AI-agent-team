// Server-side path policy for Agent Console tools and proposals (S-7; llm-agent-security skill; docs/04 §5.2).
// This is the check that still holds when an agent is tricked by a prompt injection, so it is strict:
//   1. shape: reject anything that isn't a plain, normalized, relative POSIX path in a safe ASCII charset
//   2. deny-list (matched case-insensitively, so `NETLIFY.TOML` or `src/SW.ts` can't slip through on a
//      case-insensitive checkout) — deny always wins
//   3. allow-list (case-sensitive)
// The approve endpoint (Wave 2) re-runs `checkProposalFiles` on the stored proposal before committing.
import { posix } from "node:path";

export const LIMITS = { maxFiles: 20, maxFileBytes: 200 * 1024, maxPathLength: 300, maxSegmentLength: 120 } as const;

/** Write allow-list (orchestrator brief / docs/04 §5.2). */
export const WRITE_ALLOW: readonly RegExp[] = [
  /^src\/./, /^public\/./, /^docs\/./, /^tests\/./, /^index\.html$/,
  /^\.claude\/agents\/./, /^\.claude\/skills\/./, /^knowledge\/./,
];

/**
 * Deny-list, tested against the lower-cased path. Entries marked (+) go beyond the orchestrator brief:
 * they come from the llm-agent-security skill or close a gap; security-expert should confirm them.
 */
export const WRITE_DENY: readonly RegExp[] = [
  /^netlify\/functions\//, /^netlify\.toml$/, /(^|\/)_headers$/, /(^|\/)_redirects$/,
  /(^|\/)package\.json$/, /(^|\/)package-lock\.json$/, /(^|\/)pnpm-lock\.yaml$/, /(^|\/)\.npmrc$/,
  /(^|\/)yarn\.lock$/, /(^|\/)npm-shrinkwrap\.json$/, // (+) other lockfiles
  /(^|\/)vite\.config\.[^/]*$/, /(^|\/)tsconfig[^/]*\.json$/,
  /(^|\/)vitest\.config\.[^/]*$/, /(^|\/)playwright\.config\.[^/]*$/, // (+) build/test tooling run by `npm run build`
  /^\.github\//, /(^|\/)\.env/, /^\.claude\/settings[^/]*\.json$/,
  /(^|\/)claude(\.local)?\.md$/, // CLAUDE.md, plus (+) nested CLAUDE.md files, which also steer agents
  /^src\/sw\.ts$/, /^public\/sw\.js$/, /^src\/content\/payment-links\.ts$/, /^src\/console\//,
  /^tests\/guards\//, /^docs\/decisions\.md$/,
  /\.pem$/, /\.key$/, // (+) from the skill
  // H-2 (security review v1): every SERVER_RUNTIME_SOURCES file. Code in them runs inside forecast.mts, next to
  // the secrets, and a token scan can't prove it harmless. A test fails if SERVER_RUNTIME_SOURCES ⊄ this list.
  /^src\/lib\/(golden-hour|locations|score)\.ts$/,
  // M-1: the console loader. It runs on /console, where the owner types the console and step-up password.
  /^src\/pages\/console\.ts$/,
  // (+) A nested node_modules/ shadows a real dependency for every file below it (Node, esbuild and Vite all
  // resolve bare imports from the nearest node_modules first). Without this, src/node_modules/suncalc/index.js
  // would replace suncalc inside the forecast function, and src/node_modules/dompurify the console's sanitizer.
  /(^|\/)node_modules\//,
  // M-2 (security re-review v1): a static file wins over the `/console*` rewrite in netlify.toml (no `force`),
  // so public/console.html or public/console/index.html would replace the console page and could capture the
  // console and step-up password. Nothing legitimate lives under this prefix, so deny all of it (console.htm,
  // console-x.html, console/…), matched on the lower-cased path like every entry here.
  /^public\/console/,
  // v2 phase 1 (docs/plans/v2-phase1-client-accounts.md P1 item 12; plan §7.11 approved deny paths):
  // client-account code and config. src/auth/** is the sign-in code (memory client, auth API, pages, copy);
  // supabase-config.ts holds the project URL and publishable key (a changed URL would send client passwords to
  // another project); supabase/** is the reviewed SQL (RLS, the role-guard trigger); scripts/** holds owner
  // tools such as hash-password.mjs. src/authors.md and src/auth.ts stay proposable (the match needs "auth/").
  /^src\/auth\//, /^src\/content\/supabase-config\.ts$/, /^supabase\//, /^scripts\//,
];

/** Read allow-list: the write allow-list plus netlify/functions (minus _lib/auth*), README.md and CLAUDE.md. */
const READ_EXTRA_ALLOW: readonly RegExp[] = [/^netlify\/functions\/./, /^README\.md$/, /^CLAUDE\.md$/];
/** Never readable, even if allow-listed (lower-cased match). */
const READ_DENY: readonly RegExp[] = [/^netlify\/functions\/_lib\/auth/, /(^|\/)\.env/, /\.pem$/, /\.key$/, /^\.claude\/settings/];

export type PathReason =
  | "not a string"
  | "empty or too long"
  | "control character"
  | "hidden Unicode"
  | "backslash"
  | "URL-encoded path characters"
  | "absolute path"
  | "parent directory"
  | "unsupported characters"
  | "not normalized"
  | ".git"
  | "deny-listed"
  | "not on the allow-list";

export type PathCheck = { ok: true; path: string } | { ok: false; reason: PathReason };

const CONTROL = /[\u0000-\u001f\u007f-\u009f]/;
const HIDDEN = /[؜᠎​-‏‪-‮⁠-⁤⁦-⁩﻿]/;
const SAFE_CHARS = /^[A-Za-z0-9._@+\-/]+$/;

/** Shape rules shared by read and write. Returns a reason, or null when the path is a clean relative path. */
export function pathShapeProblem(p: unknown): PathReason | null {
  if (typeof p !== "string") return "not a string";
  if (p.length === 0 || p.length > LIMITS.maxPathLength) return "empty or too long";
  if (CONTROL.test(p)) return "control character";
  if (HIDDEN.test(p)) return "hidden Unicode";
  if (p.includes("\\")) return "backslash";
  if (p.includes("%")) return "URL-encoded path characters";
  if (p.startsWith("/") || p.startsWith("~") || /^[A-Za-z]:/.test(p)) return "absolute path";
  const segments = p.split("/");
  if (segments.includes("..")) return "parent directory";
  if (!SAFE_CHARS.test(p)) return "unsupported characters";
  if (posix.normalize(p) !== p || p.endsWith("/")) return "not normalized";
  for (const s of segments) {
    if (s === "" || s === "." || s.length > LIMITS.maxSegmentLength) return "not normalized";
    // Windows/macOS aliasing: "netlify.toml." and "netlify.toml" can be the same file on some checkouts.
    if (s.endsWith(".")) return "not normalized";
    if (s.toLowerCase() === ".git") return ".git";
  }
  return null;
}

export function isDenied(p: string): boolean {
  const lower = p.toLowerCase();
  return WRITE_DENY.some((r) => r.test(lower));
}

/** May an agent propose a change to this path? */
export function checkWritePath(p: unknown): PathCheck {
  const shape = pathShapeProblem(p);
  if (shape) return { ok: false, reason: shape };
  const path = p as string;
  if (isDenied(path)) return { ok: false, reason: "deny-listed" };
  if (!WRITE_ALLOW.some((r) => r.test(path))) return { ok: false, reason: "not on the allow-list" };
  return { ok: true, path };
}

/** May an agent read this path with `read_file` / see it in `list_files`? */
export function checkReadPath(p: unknown): PathCheck {
  const shape = pathShapeProblem(p);
  if (shape) return { ok: false, reason: shape };
  const path = p as string;
  if (READ_DENY.some((r) => r.test(path.toLowerCase()))) return { ok: false, reason: "deny-listed" };
  if (![...WRITE_ALLOW, ...READ_EXTRA_ALLOW].some((r) => r.test(path))) return { ok: false, reason: "not on the allow-list" };
  return { ok: true, path };
}

// ---------------------------------------------------------------- content scan (S-7)

/** Shapes of real credentials (a bare prefix such as "sk-ant-" in docs is fine; a token body is not). */
const KEY_PATTERNS: readonly { name: string; re: RegExp }[] = [
  { name: "Anthropic API key", re: /sk-ant-[A-Za-z0-9_-]{20,}/ },
  { name: "GitHub token", re: /github_pat_[A-Za-z0-9_]{20,}|\bgh[pousr]_[A-Za-z0-9]{30,}/ },
  { name: "Stripe secret key", re: /\b(sk|rk)_(live|test)_[A-Za-z0-9]{10,}/ },
  { name: "Stripe webhook secret", re: /\bwhsec_[A-Za-z0-9]{20,}/ },
  { name: "AWS access key", re: /\bAKIA[0-9A-Z]{16}\b/ },
  { name: "private key", re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
  { name: "scrypt password hash", re: /scrypt\$\d+\$\d+\$\d+\$[A-Za-z0-9_-]{16,}\$[A-Za-z0-9_-]{32,}/ },
];
const BIDI_OR_ZERO_WIDTH = /[؜᠎​-‏‪-‮⁠-⁤⁦-⁩﻿]/;
/** C0 controls except tab, LF, CR (and DEL): a sign of binary content. */
const BINARY = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;
const LONE_SURROGATE = /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/;

/** Problems in one file's content (empty array = clean). Never includes the matched text itself. */
export function scanContent(content: string): string[] {
  const problems: string[] = [];
  if (LONE_SURROGATE.test(content)) problems.push("not valid UTF-8 text");
  if (BINARY.test(content)) problems.push("binary content");
  if (BIDI_OR_ZERO_WIDTH.test(content)) problems.push("hidden bidi or zero-width characters");
  for (const k of KEY_PATTERNS) if (k.re.test(content)) problems.push(`looks like a secret (${k.name})`);
  return problems;
}

// ---------------------------------------------------------------- whole proposal

export type FileAction = "create" | "update" | "delete";

export interface ProposedFile {
  path: string;
  action: FileAction;
  /** Required for create/update; absent for delete. */
  content?: string;
}

export type ProposalCheck = { ok: true; files: ProposedFile[] } | { ok: false; errors: string[] };

const ACTIONS: ReadonlySet<string> = new Set(["create", "update", "delete"]);
const FILE_KEYS: ReadonlySet<string> = new Set(["path", "action", "content", "mode"]);

/**
 * Validates untrusted proposal files: shape, path policy, ≤ 20 files, ≤ 200 KB each, UTF-8 text,
 * mode 100644 only, no duplicates (case-insensitive), and the content scan. Errors quote the path
 * as JSON so control characters can't break the console or logs.
 */
export function checkProposalFiles(files: unknown): ProposalCheck {
  if (!Array.isArray(files) || files.length === 0) return { ok: false, errors: ["files must be a non-empty list"] };
  if (files.length > LIMITS.maxFiles) return { ok: false, errors: [`more than ${LIMITS.maxFiles} files`] };
  const errors: string[] = [];
  const seen = new Set<string>();
  const out: ProposedFile[] = [];
  files.forEach((f: unknown, i) => {
    if (typeof f !== "object" || f === null || Array.isArray(f)) return void errors.push(`file ${i}: not an object`);
    const rec = f as Record<string, unknown>;
    const extra = Object.keys(rec).filter((k) => !FILE_KEYS.has(k));
    if (extra.length) return void errors.push(`file ${i}: unknown fields`);
    const label = typeof rec.path === "string" ? JSON.stringify(rec.path.slice(0, 120)) : `file ${i}`;
    const verdict = checkWritePath(rec.path);
    if (!verdict.ok) return void errors.push(`${label}: ${verdict.reason}`);
    const path = verdict.path;
    if (seen.has(path.toLowerCase())) return void errors.push(`${label}: listed twice`);
    seen.add(path.toLowerCase());
    if (rec.mode !== undefined && rec.mode !== "100644") return void errors.push(`${label}: only mode 100644 is allowed`);
    if (typeof rec.action !== "string" || !ACTIONS.has(rec.action)) return void errors.push(`${label}: unknown action`);
    const action = rec.action as FileAction;
    if (action === "delete") {
      if (rec.content !== undefined) return void errors.push(`${label}: delete must not have content`);
      out.push({ path, action });
      return;
    }
    if (typeof rec.content !== "string") return void errors.push(`${label}: content must be text`);
    if (Buffer.byteLength(rec.content, "utf8") > LIMITS.maxFileBytes) return void errors.push(`${label}: larger than 200 KB`);
    for (const problem of scanContent(rec.content)) errors.push(`${label}: ${problem}`);
    out.push({ path, action, content: rec.content });
  });
  return errors.length ? { ok: false, errors } : { ok: true, files: out };
}

// ---------------------------------------------------------------- server-computed banner (S-8)

export type RiskFlag = "booking" | "payment" | "agent-team" | "console-surface" | "server-runtime";

/**
 * Repository files outside netlify/functions/** that a Netlify Function imports at run time (ADR-008; Wave 2
 * ruling 2b). Code in these files runs inside functions, next to the secrets in env, so since the v1 security
 * review (H-2) every one of them is also in WRITE_DENY: agents can't propose them at all. Two tests guard
 * this: one walks the real import graph of netlify/functions/** and fails when this list misses a file, and
 * one fails when any entry here isn't deny-listed. The "server-runtime" banner stays as defense in depth.
 */
export const SERVER_RUNTIME_SOURCES: readonly string[] = [
  "src/lib/golden-hour.ts",
  "src/lib/locations.ts",
  "src/lib/score.ts",
];

const PAYMENT: readonly RegExp[] = [
  /^src\/lib\/(pricing|booking-ref|reschedule)\.ts$/, /^src\/content\/policy\.ts$/,
  /^src\/pages\/deposit-received/, /(payment|deposit|stripe|pricing|price)/i,
];
const BOOKING: readonly RegExp[] = [
  /^index\.html$/, /^src\/main\.ts$/, /^src\/api\.ts$/, /^src\/lib\/(booking-schema|contracts)\.ts$/,
  /^src\/content\/copy\.ts$/, /^src\/offline\//, /^src\/pages\/(book|questionnaire)/, /(booking|questionnaire|forms?\b)/i,
];
const AGENT_TEAM: readonly RegExp[] = [/^\.claude\//, /^knowledge\//];
/**
 * M-1: proposable code and styles that load on the same page as the Agent Console (the router and app shell,
 * the shared components, the global CSS). A change here could read the console password from the DOM or hide
 * this banner with CSS. src/pages/console.ts is deny-listed; it's listed too so the flag survives if that
 * ever changes. v1.1 moves the console to its own entry (console.html) that loads only deny-listed code.
 * M-2: every public/ file too. Netlify serves a real file before the `/console*` rewrite, so a static file can
 * shadow console routes; public/console* is deny-listed, and this flag keeps the banner if that deny is lifted.
 */
const CONSOLE_SURFACE: readonly RegExp[] = [
  /^index\.html$/i, /^src\/main\.ts$/i, /^src\/pages\/console\.ts$/i, /^src\/components\//i, /^src\/styles\//i,
  /^public\//i,
];

/**
 * Which sensitive areas a proposal touches. The console shows `banner` above the diff; it's computed
 * here, never taken from the model.
 */
export function proposalRiskFlags(paths: readonly string[]): { flags: RiskFlag[]; banner: string | null } {
  const flags = new Set<RiskFlag>();
  for (const p of paths) {
    if (PAYMENT.some((r) => r.test(p))) flags.add("payment");
    if (BOOKING.some((r) => r.test(p))) flags.add("booking");
    if (AGENT_TEAM.some((r) => r.test(p))) flags.add("agent-team");
    if (CONSOLE_SURFACE.some((r) => r.test(p))) flags.add("console-surface");
    if (SERVER_RUNTIME_SOURCES.includes(p.toLowerCase())) flags.add("server-runtime");
  }
  const areas = (["payment", "booking", "agent-team"] as const).filter((f) => flags.has(f));
  const surface = flags.has("console-surface");
  const server = flags.has("server-runtime");
  const list: RiskFlag[] = [...areas, ...(surface ? ["console-surface" as const] : []), ...(server ? ["server-runtime" as const] : [])];
  if (list.length === 0) return { flags: [], banner: null };
  const words = { payment: "the deposit and payment flow", booking: "the booking flow", "agent-team": "the agent team's instructions" };
  const sentences: string[] = [];
  if (areas.length) sentences.push(`This change touches ${areas.map((f) => words[f]).join(", ")}.`);
  if (surface) sentences.push("Loads on the console page too: this code or style also runs where you type your console password.");
  if (server) sentences.push("Runs on the server, next to secrets: it changes code that a server function runs.");
  sentences.push("Read every line before you approve; Approve deploys to the live site.");
  return { flags: list, banner: sentences.join(" ") };
}
