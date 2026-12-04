// Shared guard helpers (owner: qa-engineer). DENY-LISTED for console proposals: tests/guards/** is human-reviewed.
//
// Pure functions: each takes source text and returns a list of violations { line, rule, message }.
// source-guards.mjs and dist-guards.mjs walk the tree and call these; tests/unit/guards.test.ts feeds them
// deliberately bad snippets, so a guard that stops working shows up as a failing unit test.
//
// TypeScript sources are checked through the TypeScript compiler's AST (typescript is already a devDependency),
// so comments never trigger a rule and strings are looked at only by the rules that care about strings.

import { createHash } from "node:crypto";
import { posix } from "node:path";
import ts from "typescript";

/* ------------------------------------------------------------------ */
/* Expected values live here (the tree is checked against them)        */
/* ------------------------------------------------------------------ */

/** C-1, pinned by the orchestrator plan. Order matters (the blueprint lists fields in this order). */
export const PINNED_BOOKING_FIELDS = [
  "bot-field", "subject", "booking_ref", "package", "event_hours", "total_cents", "deposit_cents",
  "balance_cents", "terms_accepted", "preferred_date", "backup_date", "time_of_day", "location",
  "adults", "children", "pets", "name", "name_pronunciation", "email", "phone", "contact_method",
  "purpose", "notes", "consent", "forecast_score_shown",
  // D-010 (2026-12-04): the reply links, appended after forecast_score_shown (plan §3.1). 25 -> 27.
  "reply_accept", "reply_decline",
];

/** Stage 2 questionnaire, pinned by software-architect in Wave 1 (src/lib/contracts.ts QUESTIONNAIRE_FIELDS). */
export const PINNED_QUESTIONNAIRE_FIELDS = [
  "bot-field", "subject", "booking_ref", "package", "preferred_date", "location", "people",
  "must_have_shots", "avoid", "wardrobe", "comfort_needs", "indoor_outdoor", "event_timeline",
  "deadline", "notes", "consent",
];

/** D-007 (amendment A1, 2026-12-03) price table in whole cents (C-2). Strings are what Dawn's PACKAGES shows to clients. `name` is the row label in docs/decisions.md. */
export const D007 = {
  depositPercent: 20,
  fixed: {
    headshots: { name: "Professional Headshots", total: 20000, deposit: 4000, balance: 16000, price: "$200", depositLine: "$40.00", balanceLine: "$160.00" },
    "headshots-rush": { name: "Professional Headshots, rush", total: 25000, deposit: 5000, balance: 20000, price: "$250", depositLine: "$50.00", balanceLine: "$200.00" },
    engagement: { name: "Engagement Photoshoot", total: 70000, deposit: 14000, balance: 56000, price: "$700", depositLine: "$140.00", balanceLine: "$560.00" },
    family: { name: "Family Photos", total: 45000, deposit: 9000, balance: 36000, price: "$450", depositLine: "$90.00", balanceLine: "$360.00" },
    graduation: { name: "Graduation", total: 55000, deposit: 11000, balance: 44000, price: "$550", depositLine: "$110.00", balanceLine: "$440.00" },
    "adult-birthday": { name: "Adult Birthday Parties", total: 75000, deposit: 15000, balance: 60000, price: "$750", depositLine: "$150.00", balanceLine: "$600.00" },
    "baby-toddler": { name: "Baby / Toddler Photography", total: 35000, deposit: 7000, balance: 28000, price: "$350", depositLine: "$70.00", balanceLine: "$280.00" },
    "kids-birthday": { name: "Kids Birthday Parties", total: 50000, deposit: 10000, balance: 40000, price: "$500", depositLine: "$100.00", balanceLine: "$400.00" },
    "real-estate": { name: "Residential Real Estate", total: 25000, deposit: 5000, balance: 20000, price: "$250", depositLine: "$50.00", balanceLine: "$200.00" },
  },
  /** School Plays: a quote request. No amounts, no Payment Link. */
  quote: { id: "school-play", name: "School Plays" },
};

/** Ruling 2a: banned in every src/lib/** and src/content/** file (they run on the server too). */
export const BANNED_SERVER_SHARED_TOKENS = [
  "process", "Netlify", "globalThis", "fetch", "eval", "Function", "require", "XMLHttpRequest", "atob", "fromCharCode",
];

/** Phase 1 client accounts (D-009 A2): the one Supabase project the app may talk to. */
export const SUPABASE_HOST = "kzlsrvoofsfgesfwfbky.supabase.co";
/** Repo-relative files that may hold the Supabase host and the publishable key. */
export const SUPABASE_CONFIG_FILE = "src/content/supabase-config.ts";

/** Hosts allowed anywhere in source (documentation, namespaces, tests). */
export const OPEN_HOSTS = ["open-meteo.com", "www.w3.org", "localhost", "example.com", "example.org", "github.com"];
/** Hosts allowed only in the listed repo-relative files (ruling 8 and the plan). */
export const RESTRICTED_HOSTS = {
  "api.open-meteo.com": ["netlify/functions/_lib/open-meteo.ts"],
  "customer-api.open-meteo.com": ["netlify/functions/_lib/open-meteo.ts"],
  "archive-api.open-meteo.com": [],
  "buy.stripe.com": ["src/content/payment-links.ts", "src/sw.ts"],
  "api.github.com": ["netlify/functions/_lib/github.ts"],
  "api.anthropic.com": ["netlify/functions/_lib/claude.ts"],
  [SUPABASE_HOST]: [SUPABASE_CONFIG_FILE, "netlify.toml"],
  // Phase 1 (D-009 A2): the main site's own origin, used only for the Supabase email redirect URLs.
  // D-010 (accept-decline-plan §3.1): MAIN_ORIGIN for reply links lives in src/reply/config.ts. Security-expert to confirm.
  "photobooking-beltram.netlify.app": [SUPABASE_CONFIG_FILE, "src/reply/config.ts"],
  // Owner request 2026-12-04: a plain footer link to her Instagram. Navigation only; the CSP still allows no fetch to it.
  "www.instagram.com": ["src/components/ui-text.ts"],
};

/** Secret shapes. A bare prefix in a comment is fine, a token body is not. */
export const SECRET_PATTERNS = [
  { name: "Anthropic API key", re: /sk-ant-[A-Za-z0-9_-]{20,}/ },
  { name: "GitHub fine-grained token", re: /github_pat_[A-Za-z0-9_]{20,}/ },
  { name: "GitHub token", re: /\bgh[pousr]_[A-Za-z0-9]{30,}/ },
  { name: "Stripe secret or restricted key", re: /\b[sr]k_(live|test)_[A-Za-z0-9]{10,}/ },
  { name: "Stripe publishable key (the app holds no Stripe key)", re: /\bpk_(live|test)_[A-Za-z0-9]{10,}/ },
  { name: "Stripe webhook secret", re: /\bwhsec_[A-Za-z0-9]{10,}/ },
  { name: "AWS access key id", re: /\bAKIA[0-9A-Z]{16}\b/ },
  { name: "Supabase secret key (sb_secret_)", re: /sb_secret_[A-Za-z0-9_-]{20,}/ },
  { name: "Private key block", re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
];

/** Supabase env names that no file may use at all (the app holds only the URL and the publishable key, in supabase-config.ts). */
export const SUPABASE_BANNED_ENV_NAMES = ["SUPABASE_SECRET_KEY", "SUPABASE_SERVICE_ROLE_KEY", "SERVICE_ROLE_KEY", "SUPABASE_JWT_SECRET"];

/** Env names that must never reach the browser (C-6), and never appear as VITE_*. */
export const SERVER_ENV_NAMES = [
  "ANTHROPIC_API_KEY", "GITHUB_TOKEN", "CONSOLE_PASSWORD_HASH", "SESSION_SECRET", "JOB_INVOKE_SECRET", "OPEN_METEO_API_KEY",
  ...SUPABASE_BANNED_ENV_NAMES,
];

/** Names from `names` found in `piece`; a name that is part of a longer matched name (SERVICE_ROLE_KEY inside SUPABASE_SERVICE_ROLE_KEY) counts once. */
function matchedNames(piece, names) {
  const hit = names.filter((n) => piece.includes(n));
  return hit.filter((n) => !hit.some((o) => o !== n && o.includes(n)));
}

/* ------------------------------------------------------------------ */
/* AST helpers                                                         */
/* ------------------------------------------------------------------ */

export function parseTs(text, fileName = "x.ts") {
  return ts.createSourceFile(fileName, text, ts.ScriptTarget.ES2022, true, fileName.endsWith(".mjs") || fileName.endsWith(".js") ? ts.ScriptKind.JS : ts.ScriptKind.TS);
}

function lineOf(sf, node) {
  return sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
}

function walk(node, visit) {
  visit(node);
  ts.forEachChild(node, (c) => walk(c, visit));
}

const textOfLiteral = (n) => (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n) ? n.text : null);

/** All text pieces of string-like nodes: plain strings, templates (head, spans) and JSX text. */
function stringPieces(sf) {
  const out = [];
  walk(sf, (n) => {
    if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) out.push({ text: n.text, node: n });
    else if (ts.isTemplateHead(n) || ts.isTemplateMiddle(n) || ts.isTemplateTail(n)) out.push({ text: n.text, node: n });
  });
  return out;
}

/** const NAME = ["a", "b"] as const  ->  ["a", "b"] (null when not found). */
export function extractConstStringArray(text, name) {
  const sf = parseTs(text);
  let found = null;
  walk(sf, (n) => {
    if (found || !ts.isVariableDeclaration(n) || !ts.isIdentifier(n.name) || n.name.text !== name || !n.initializer) return;
    let init = n.initializer;
    while (ts.isAsExpression(init) || ts.isSatisfiesExpression(init) || ts.isParenthesizedExpression(init)) init = init.expression;
    if (ts.isArrayLiteralExpression(init)) found = init.elements.map((e) => textOfLiteral(e)).filter((t) => t !== null);
  });
  return found;
}

/** const NAME = 123  ->  123 */
export function extractNumberConst(text, name) {
  const sf = parseTs(text);
  let found = null;
  walk(sf, (n) => {
    if (found !== null || !ts.isVariableDeclaration(n) || !ts.isIdentifier(n.name) || n.name.text !== name || !n.initializer) return;
    if (ts.isNumericLiteral(n.initializer)) found = Number(n.initializer.text);
  });
  return found;
}

/** const NAME = { a: { x: "s", y: 1 }, b: 2 }  ->  { a: { x: "s", y: 1 }, b: 2 } (only literals; others become undefined). */
export function extractObjectConst(text, name) {
  const sf = parseTs(text);
  const toValue = (e) => {
    while (ts.isAsExpression(e) || ts.isSatisfiesExpression(e) || ts.isParenthesizedExpression(e)) e = e.expression;
    if (ts.isCallExpression(e) && e.arguments[0]) return toValue(e.arguments[0]); // Object.freeze({...})
    if (ts.isObjectLiteralExpression(e)) {
      const o = {};
      for (const p of e.properties) {
        if (!ts.isPropertyAssignment(p)) continue;
        const key = ts.isIdentifier(p.name) || ts.isStringLiteral(p.name) ? p.name.text : null;
        if (key !== null) o[key] = toValue(p.initializer);
      }
      return o;
    }
    if (ts.isNumericLiteral(e)) return Number(e.text);
    const s = textOfLiteral(e);
    return s === null ? undefined : s;
  };
  let found = null;
  walk(sf, (n) => {
    if (found || !ts.isVariableDeclaration(n) || !ts.isIdentifier(n.name) || n.name.text !== name || !n.initializer) return;
    found = toValue(n.initializer);
  });
  return found;
}

/* ------------------------------------------------------------------ */
/* Rules                                                               */
/* ------------------------------------------------------------------ */

/** Ruling 2a: banned identifiers, string-keyed access and dynamic import in server-shared code. */
export function scanBannedTokens(text, fileName, banned = BANNED_SERVER_SHARED_TOKENS) {
  const sf = parseTs(text, fileName);
  const v = [];
  const isKeyPosition = (n) => {
    const p = n.parent;
    return (
      (ts.isPropertyAssignment(p) && p.name === n) ||
      (ts.isPropertySignature(p) && p.name === n) ||
      (ts.isMethodDeclaration(p) && p.name === n) ||
      (ts.isPropertyDeclaration(p) && p.name === n) ||
      (ts.isEnumMember(p) && p.name === n)
    );
  };
  walk(sf, (n) => {
    if (ts.isIdentifier(n) && banned.includes(n.text) && !isKeyPosition(n)) {
      v.push({ line: lineOf(sf, n), rule: "banned-token", message: `"${n.text}" is banned in src/lib and src/content (they also run on the server)` });
    } else if (ts.isElementAccessExpression(n) && n.argumentExpression && textOfLiteral(n.argumentExpression) !== null && banned.includes(textOfLiteral(n.argumentExpression))) {
      v.push({ line: lineOf(sf, n), rule: "banned-token", message: `["${textOfLiteral(n.argumentExpression)}"] element access is banned` });
    } else if (ts.isCallExpression(n) && n.expression.kind === ts.SyntaxKind.ImportKeyword) {
      v.push({ line: lineOf(sf, n), rule: "banned-token", message: "dynamic import() is banned in src/lib and src/content" });
    }
  });
  return v;
}

/** Words that must not appear in strings in server-shared code (H-2): the way to reach process.env without naming it. */
export const BANNED_SERVER_SHARED_STRINGS = ["process", "env", "globalThis", "constructor", "Function"];

/** Static value of a string-like expression (literals, templates without live parts, `+` chains, parens, `as`), else null. */
function staticString(n) {
  if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) return n.text;
  if (ts.isParenthesizedExpression(n) || ts.isAsExpression(n) || ts.isNonNullExpression(n) || ts.isSatisfiesExpression?.(n)) return staticString(n.expression);
  if (ts.isNumericLiteral(n)) return n.text;
  if (ts.isTemplateExpression(n)) {
    let out = n.head.text;
    for (const sp of n.templateSpans) {
      const v = staticString(sp.expression);
      if (v === null) return null;
      out += v + sp.literal.text;
    }
    return out;
  }
  if (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.PlusToken) {
    const a = staticString(n.left);
    const b = staticString(n.right);
    return a === null || b === null ? null : a + b;
  }
  return null;
}

/**
 * H-2: `.constructor` property access (dot or element access, also with a statically built key) and string values that
 * contain process / env / globalThis / constructor / Function as whole words. Static concatenations and templates are
 * folded first, so "proc" + "ess" and `${"con"}structor` are caught. Comments are ignored (AST based).
 */
export function scanDangerousStrings(text, fileName, words = BANNED_SERVER_SHARED_STRINGS) {
  const sf = parseTs(text, fileName);
  const v = [];
  const re = new RegExp(`(?<![A-Za-z0-9_$])(${words.join("|")})(?![A-Za-z0-9_$])`);
  const inTypePosition = (n) => {
    for (let p = n.parent; p; p = p.parent) if (ts.isLiteralTypeNode(p) || ts.isImportTypeNode(p) || ts.isTypeNode(p)) return true;
    return false;
  };
  const visit = (n) => {
    if (ts.isPropertyAccessExpression(n) && n.name.text === "constructor") {
      v.push({ line: lineOf(sf, n), rule: "constructor-access", message: ".constructor access is banned in src/lib and src/content (it reaches Function)" });
    } else if (ts.isElementAccessExpression(n)) {
      const key = n.argumentExpression ? staticString(n.argumentExpression) : null;
      if (key === "constructor") v.push({ line: lineOf(sf, n), rule: "constructor-access", message: '["constructor"] element access is banned (it reaches Function)' });
    }
    const isStringy = ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n) || ts.isTemplateExpression(n) || (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.PlusToken);
    if (isStringy && !ts.isLiteralTypeNode(n.parent) && !inTypePosition(n)) {
      const folded = staticString(n);
      if (folded !== null) {
        const m = re.exec(folded);
        if (m) {
          v.push({ line: lineOf(sf, n), rule: "dangerous-string", message: `string "${m[1]}" is banned in src/lib and src/content (static strings, templates and concatenations are folded)` });
          return; // reported once for the whole folded expression
        }
        if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) return;
        // folded to something clean: children cannot add a hit that the fold missed, except through key checks above
      } else if (ts.isTemplateExpression(n)) {
        // live parts: check the literal pieces on their own, then keep walking the expressions
        for (const piece of [n.head.text, ...n.templateSpans.map((s) => s.literal.text)]) {
          const m = re.exec(piece);
          if (m) v.push({ line: lineOf(sf, n), rule: "dangerous-string", message: `template text contains "${m[1]}", which is banned in src/lib and src/content` });
        }
        for (const sp of n.templateSpans) visit(sp.expression);
        return;
      }
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return v;
}

/**
 * Value (non-type) imports and re-exports with a relative specifier.
 * Returns [{ line, spec, kind }]. `import type`, `import { type X }` and `export type` are excluded.
 */
export function valueImports(text, fileName) {
  const sf = parseTs(text, fileName);
  const out = [];
  walk(sf, (n) => {
    if (ts.isImportDeclaration(n) && ts.isStringLiteral(n.moduleSpecifier)) {
      const c = n.importClause;
      let value = true;
      if (c) {
        if (c.isTypeOnly) value = false;
        else if (!c.name && c.namedBindings && ts.isNamedImports(c.namedBindings) && c.namedBindings.elements.length > 0 && c.namedBindings.elements.every((e) => e.isTypeOnly)) value = false;
      }
      if (value) out.push({ line: lineOf(sf, n), spec: n.moduleSpecifier.text, kind: "import" });
    } else if (ts.isExportDeclaration(n) && n.moduleSpecifier && ts.isStringLiteral(n.moduleSpecifier)) {
      let value = true;
      if (n.isTypeOnly) value = false;
      else if (n.exportClause && ts.isNamedExports(n.exportClause) && n.exportClause.elements.length > 0 && n.exportClause.elements.every((e) => e.isTypeOnly)) value = false;
      if (value) out.push({ line: lineOf(sf, n), spec: n.moduleSpecifier.text, kind: "export-from" });
    } else if (ts.isCallExpression(n) && n.expression.kind === ts.SyntaxKind.ImportKeyword && n.arguments[0] && ts.isStringLiteral(n.arguments[0])) {
      out.push({ line: lineOf(sf, n), spec: n.arguments[0].text, kind: "dynamic-import" });
    }
  });
  return out;
}

/** Every relative import specifier (type-only ones included), for reachability checks. */
export function relativeImportSpecs(text, fileName) {
  const sf = parseTs(text, fileName);
  const out = [];
  walk(sf, (n) => {
    if ((ts.isImportDeclaration(n) || ts.isExportDeclaration(n)) && n.moduleSpecifier && ts.isStringLiteral(n.moduleSpecifier)) out.push(n.moduleSpecifier.text);
    else if (ts.isCallExpression(n) && n.expression.kind === ts.SyntaxKind.ImportKeyword && n.arguments[0] && ts.isStringLiteral(n.arguments[0])) out.push(n.arguments[0].text);
  });
  return out.filter((s) => s.startsWith("."));
}

/**
 * Does any file reachable from `starts` (following relative imports of any kind) import `target`?
 * `readFile(path)` returns source text or null; `exists(path)` is unused by callers that pass null for missing files.
 * Returns the import chain (array of paths) or null. Paths are repo-relative, posix, with extension.
 */
export function importChainTo(readFile, starts, target) {
  const norm = (p) => p.replace(/\/+/g, "/");
  const candidates = (base) => [base, `${base}.ts`, `${base}.mts`, `${base}/index.ts`, base.replace(/\.(m?js)$/, ".ts")];
  const seen = new Set();
  const queue = starts.map((s) => [s]);
  while (queue.length) {
    const chain = queue.shift();
    const file = chain[chain.length - 1];
    if (seen.has(file)) continue;
    seen.add(file);
    if (file === target) return chain;
    const text = readFile(file);
    if (text === null || text === undefined) continue;
    for (const spec of relativeImportSpecs(text, file)) {
      const parts = (file.split("/").slice(0, -1).join("/") + "/" + spec).split("/");
      const stack = [];
      for (const part of parts) { if (part === "..") stack.pop(); else if (part !== "." && part !== "") stack.push(part); }
      const base = norm(stack.join("/"));
      const hit = candidates(base).find((c) => c === target || readFile(c) !== null && readFile(c) !== undefined);
      if (hit) queue.push([...chain, hit]);
    }
  }
  return null;
}

/**
 * Every repo file that runs when any of `starts` runs: the transitive closure over relative value imports, re-exports
 * and dynamic import() (type-only imports are erased at build time, so they don't count). Returns a sorted list of
 * repo-relative posix paths that exist (per readFile), start files included.
 */
export function runtimeImportClosure(readFile, starts) {
  const candidates = (base) => [base, `${base}.ts`, `${base}.mts`, `${base}/index.ts`, base.replace(/\.(m?js)$/, ".ts")];
  const seen = new Set();
  const queue = [...starts];
  while (queue.length) {
    const file = queue.pop();
    if (seen.has(file)) continue;
    const text = readFile(file);
    if (text === null || text === undefined) continue;
    seen.add(file);
    const sf = parseTs(text, file);
    const specs = valueImports(text, file).map((i) => i.spec);
    walk(sf, (n) => {
      if (ts.isCallExpression(n) && n.expression.kind === ts.SyntaxKind.ImportKeyword && n.arguments[0] && ts.isStringLiteral(n.arguments[0])) specs.push(n.arguments[0].text);
    });
    for (const spec of specs.filter((x) => x.startsWith("."))) {
      const stack = [];
      for (const part of (file.split("/").slice(0, -1).join("/") + "/" + spec).split("/")) {
        if (part === "..") stack.pop();
        else if (part !== "." && part !== "") stack.push(part);
      }
      const hit = candidates(stack.join("/")).find((c) => readFile(c) !== null && readFile(c) !== undefined);
      if (hit) queue.push(hit);
    }
  }
  return [...seen].sort();
}

/** Loads the real path policy (netlify/functions/_lib/paths.ts, which only imports node:path) so guards test the real lists. */
export async function loadPathPolicy(pathsTsSource) {
  const js = ts.transpileModule(pathsTsSource, { compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 } }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(js).toString("base64")}`);
}

/** innerHTML / outerHTML / insertAdjacentHTML / document.write with anything but a literal or a sanitizer call. */
export function scanDangerousHtml(text, fileName) {
  const sf = parseTs(text, fileName);
  const v = [];
  const isSafeValue = (e) => {
    while (ts.isParenthesizedExpression(e) || ts.isAsExpression(e)) e = e.expression;
    if (ts.isStringLiteral(e) || ts.isNoSubstitutionTemplateLiteral(e)) return true;
    // DOMPurify.sanitize(...) / sanitize(...) : the console's Markdown path
    if (ts.isCallExpression(e)) {
      const f = e.expression;
      const name = ts.isPropertyAccessExpression(f) ? f.name.text : ts.isIdentifier(f) ? f.text : "";
      return /^(sanitize|sanitizeHtml|renderSafeMarkdown)$/.test(name) || (ts.isPropertyAccessExpression(f) && ts.isIdentifier(f.expression) && f.expression.text === "DOMPurify" && name === "sanitize");
    }
    return false;
  };
  const target = (n) => (ts.isPropertyAccessExpression(n) ? n.name.text : ts.isElementAccessExpression(n) && textOfLiteral(n.argumentExpression) ? textOfLiteral(n.argumentExpression) : "");
  walk(sf, (n) => {
    if (ts.isBinaryExpression(n) && (n.operatorToken.kind === ts.SyntaxKind.EqualsToken || n.operatorToken.kind === ts.SyntaxKind.PlusEqualsToken)) {
      const t = target(n.left);
      if ((t === "innerHTML" || t === "outerHTML") && !isSafeValue(n.right)) {
        v.push({ line: lineOf(sf, n), rule: "inner-html", message: `${t} assigned a non-literal value; use textContent or DOM APIs` });
      }
    } else if (ts.isCallExpression(n)) {
      const t = target(n.expression);
      if (t === "insertAdjacentHTML" && !(n.arguments[1] && isSafeValue(n.arguments[1]))) {
        v.push({ line: lineOf(sf, n), rule: "inner-html", message: "insertAdjacentHTML with a non-literal value" });
      }
      if (t === "write" && ts.isPropertyAccessExpression(n.expression) && ts.isIdentifier(n.expression.expression) && n.expression.expression.text === "document") {
        v.push({ line: lineOf(sf, n), rule: "inner-html", message: "document.write is banned" });
      }
    }
  });
  return v;
}

/** CSP is style-src 'self': no style= attributes, <style> blocks or setAttribute("style") in TS strings. */
export function scanInlineStyleTs(text, fileName) {
  const sf = parseTs(text, fileName);
  const v = [];
  for (const { text: s, node } of stringPieces(sf)) {
    if (/<style\b/i.test(s)) v.push({ line: lineOf(sf, node), rule: "inline-style", message: "<style> block in a string (CSP style-src 'self')" });
    if (/\sstyle\s*=/i.test(s)) v.push({ line: lineOf(sf, node), rule: "inline-style", message: "style= attribute in a string (CSP style-src 'self')" });
  }
  walk(sf, (n) => {
    if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression) && n.expression.name.text === "setAttribute" && n.arguments[0] && textOfLiteral(n.arguments[0]) !== null && textOfLiteral(n.arguments[0]).toLowerCase() === "style") {
      v.push({ line: lineOf(sf, n), rule: "inline-style", message: 'setAttribute("style", ...) is blocked by CSP style-src \'self\'' });
    }
    if (ts.isPropertyAccessExpression(n) && n.name.text === "cssText") {
      v.push({ line: lineOf(sf, n), rule: "inline-style", message: "style.cssText is an inline style; use a class from base.css" });
    }
  });
  return v;
}

/** HTML text: same rule, outside comments. */
export function scanInlineStyleHtml(html) {
  const clean = blankHtmlComments(html);
  const v = [];
  const re = /<style\b|<[a-zA-Z][^>]*\sstyle\s*=/gi;
  for (let m = re.exec(clean); m; m = re.exec(clean)) {
    v.push({ line: lineAt(clean, m.index), rule: "inline-style", message: m[0].toLowerCase().startsWith("<style") ? "<style> block" : "style= attribute" });
  }
  return v;
}

/** "Booked" / "Confirmed" as status text. A negation just before ("not booked", "until confirmed") is fine. */
export function scanStatusText(text, fileName) {
  const sf = parseTs(text, fileName);
  const v = [];
  for (const { text: s, node } of stringPieces(sf)) {
    const re = /\b(booked|confirmed)\b/gi;
    for (let m = re.exec(s); m; m = re.exec(s)) {
      const before = s.slice(Math.max(0, m.index - 40), m.index).toLowerCase();
      if (/\b(not|never|until|isn't|aren't|yet|before|unless)\b|n't\b/.test(before)) continue;
      // "can be booked for up to 8 hours" states a rule, not a booking status.
      if (/\b(can|could|may|might|to|must)\s+be\s*$/.test(before)) continue;
      v.push({ line: lineOf(sf, node), rule: "status-text", message: `"${m[0]}" as status text (D-007: Daniella still confirms the date)` });
    }
  }
  return v;
}

/** Every http(s) URL host in string literals; flags unknown hosts and restricted hosts outside their files. */
export function scanHostsTs(text, fileName, relPath) {
  const sf = parseTs(text, fileName);
  const v = [];
  for (const { text: s, node } of stringPieces(sf)) v.push(...checkHostsIn(s, relPath, lineOf(sf, node)));
  return v;
}

export function scanHostsRaw(text, relPath, { stripHtmlComments = false, stripCssComments = false } = {}) {
  let t = text;
  if (stripHtmlComments) t = blankHtmlComments(t);
  if (stripCssComments) t = t.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "));
  const v = [];
  const lines = t.split("\n");
  lines.forEach((l, i) => v.push(...checkHostsIn(l, relPath, i + 1)));
  return v;
}

export function checkHostsIn(s, relPath, line) {
  const v = [];
  const re = /\bhttps?:\/\/([A-Za-z0-9.-]+)/gi;
  for (let m = re.exec(s); m; m = re.exec(s)) {
    const host = (m[1] ?? "").toLowerCase().replace(/\.$/, "");
    if (!host) continue;
    if (Object.hasOwn(RESTRICTED_HOSTS, host)) {
      if (!RESTRICTED_HOSTS[host].includes(relPath)) {
        v.push({ line, rule: "outbound-host", message: `${host} may appear only in ${RESTRICTED_HOSTS[host].join(" and ") || "no file"}` });
      }
      continue;
    }
    if (OPEN_HOSTS.some((h) => host === h || host.endsWith(`.${h}`))) continue;
    v.push({ line, rule: "outbound-host", message: `unknown host ${host} (add it to the allow-list in tests/guards/lib.mjs only with security-expert's say-so)` });
  }
  return v;
}

export function scanSecrets(text, { exemptBare = true } = {}) {
  void exemptBare;
  const v = [];
  const lines = text.split("\n");
  lines.forEach((l, i) => {
    for (const p of SECRET_PATTERNS) if (p.re.test(l)) v.push({ line: i + 1, rule: "secret", message: `${p.name} shape` });
    v.push(...scanJwtLine(l).map((x) => ({ line: i + 1, ...x })));
  });
  return v;
}

/** Roles a Supabase JWT may never carry in our files: the legacy service_role and anon keys (R-1: only the publishable key is ours). */
const BANNED_JWT_ROLES = ["service_role", "anon"];

/**
 * JWT-shaped literals (three base64url parts, the first two starting `eyJ`) are decoded; a payload with role service_role or anon fails.
 * A raw `"role":"service_role"` (also single-quoted or unquoted key) fails too. Reports the role only, never the token.
 */
export function scanJwtLine(l) {
  const v = [];
  for (const m of l.matchAll(/eyJ[A-Za-z0-9_-]{4,}\.(eyJ[A-Za-z0-9_-]{4,})\.[A-Za-z0-9_-]*/g)) {
    let payload = null;
    try { payload = JSON.parse(Buffer.from((m[1] ?? "").replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8")); } catch { payload = null; }
    const role = payload && typeof payload === "object" ? payload.role : undefined;
    if (BANNED_JWT_ROLES.includes(role)) v.push({ rule: "secret", message: `JWT literal whose payload has role "${role}" (a legacy Supabase key: it bypasses RLS or is the old public key; the app holds only sb_publishable_)` });
  }
  if (/["']?\brole["']?\s*:\s*["']service_role["']/.test(l) || /\\?["']role\\?["']\s*:\s*\\?["']service_role/.test(l)) {
    v.push({ rule: "secret", message: '"role":"service_role" literal (a Supabase service key payload)' });
  }
  return v;
}

/** VITE_ variables whose name suggests a secret, in source, env files or built output. */
export function scanViteSecrets(text) {
  const v = [];
  const lines = text.split("\n");
  lines.forEach((l, i) => {
    for (const m of l.matchAll(/VITE_[A-Z0-9_]+/g)) {
      if (/^VITE_SUPABASE/.test(m[0])) v.push({ line: i + 1, rule: "vite-secret", message: `${m[0]}: no VITE_SUPABASE_* variable is allowed (the URL and publishable key live only in ${SUPABASE_CONFIG_FILE})` });
      else if (/KEY|SECRET|TOKEN|PASSWORD|HASH|CREDENTIAL|PRIVATE/.test(m[0])) v.push({ line: i + 1, rule: "vite-secret", message: `${m[0]} would be bundled into the browser` });
    }
  });
  return v;
}

/** Server env names must not appear in browser-bound text at all (C-6). */
export function scanServerEnvNames(text, fileName = "x.ts") {
  // Code only (identifiers and string pieces): a name inside a comment ships nothing to the browser.
  const sf = parseTs(text, fileName);
  const v = [];
  walk(sf, (n) => {
    let piece = null;
    if (ts.isIdentifier(n)) piece = n.text;
    else if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n) || ts.isTemplateHead(n) || ts.isTemplateMiddle(n) || ts.isTemplateTail(n)) piece = n.text;
    if (piece === null) return;
    for (const name of matchedNames(piece, SERVER_ENV_NAMES)) v.push({ line: lineOf(sf, n), rule: "server-env-in-browser", message: `${name} referenced in browser-bound code` });
  });
  return v;
}

/** Plain-text variant for built output (comments are already gone from minified bundles). */
export function scanServerEnvNames_raw(text) {
  const v = [];
  text.split("\n").forEach((l, i) => {
    for (const n of matchedNames(l, SERVER_ENV_NAMES)) v.push({ line: i + 1, rule: "server-env-in-browser", message: `${n} present in built output` });
  });
  return v;
}

/* ------------------------------------------------------------------ */
/* HTML blueprints                                                  */
/* ------------------------------------------------------------------ */

export function blankHtmlComments(html) {
  return html.replace(/<!--[\s\S]*?-->/g, (m) => m.replace(/[^\n]/g, " "));
}

function lineAt(text, index) {
  return text.slice(0, index).split("\n").length;
}

/** { name: { attrs: {data-netlify:"true"...}, hidden: bool, fields: ["bot-field", ...] } } for every <form> in the HTML. */
export function parseForms(html) {
  const clean = blankHtmlComments(html);
  const forms = {};
  const re = /<form\b([^>]*)>([\s\S]*?)<\/form>/gi;
  for (let m = re.exec(clean); m; m = re.exec(clean)) {
    const attrs = {};
    for (const a of (m[1] ?? "").matchAll(/([a-zA-Z_:][-a-zA-Z0-9_:.]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g)) {
      attrs[a[1].toLowerCase()] = a[2] ?? a[3] ?? a[4] ?? "";
    }
    const fields = [];
    for (const f of (m[2] ?? "").matchAll(/<(?:input|textarea|select)\b[^>]*?\bname\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)) fields.push(f[1] ?? f[2]);
    const name = attrs.name ?? `(unnamed@${lineAt(clean, m.index)})`;
    forms[name] = { attrs, hidden: "hidden" in attrs, fields, line: lineAt(clean, m.index) };
  }
  return forms;
}

/** Compare a blueprint field list to an expected list; ordered equality plus a readable diff. */
export function diffFieldLists(actual, expected, labelA, labelB) {
  const v = [];
  const missing = expected.filter((f) => !actual.includes(f));
  const extra = actual.filter((f) => !expected.includes(f));
  const dupes = actual.filter((f, i) => actual.indexOf(f) !== i);
  if (missing.length) v.push({ rule: "blueprint", message: `${labelA} lacks ${missing.join(", ")} (present in ${labelB}); Netlify would drop them` });
  if (extra.length) v.push({ rule: "blueprint", message: `${labelA} has extra ${extra.join(", ")} (absent from ${labelB})` });
  if (dupes.length) v.push({ rule: "blueprint", message: `${labelA} repeats ${[...new Set(dupes)].join(", ")}` });
  if (!missing.length && !extra.length && !dupes.length && actual.join("|") !== expected.join("|")) {
    v.push({ rule: "blueprint", message: `${labelA} has the same fields as ${labelB} in a different order` });
  }
  return v;
}

/* ------------------------------------------------------------------ */
/* Service worker                                                      */
/* ------------------------------------------------------------------ */

/** In src/sw.ts, "/console" and "/api/console" may appear only inside routeFor() (the bypass check). */
export function scanSwSourceConsoleRefs(text) {
  const sf = parseTs(text, "sw.ts");
  const v = [];
  const inside = (n) => {
    for (let p = n.parent; p; p = p.parent) if (ts.isFunctionDeclaration(p) && p.name?.text === "routeFor") return true;
    return false;
  };
  for (const { text: s, node } of stringPieces(sf)) {
    if (/\/console|\/api\/console/.test(s) && !inside(node)) {
      v.push({ line: lineOf(sf, node), rule: "sw-console", message: `"${s}" in src/sw.ts outside routeFor() (the SW must never cache or even fetch console routes)` });
    }
  }
  // the bypass check itself must exist
  if (!/startsWith\(\s*["']\/console["']\s*\)/.test(text) || !/startsWith\(\s*["']\/api\/console["']\s*\)/.test(text)) {
    v.push({ line: 1, rule: "sw-console", message: "routeFor() no longer bypasses /console and /api/console" });
  }
  return v;
}

/** Built sw.js: every console reference is the argument of a startsWith() bypass test. */
export function scanSwBuiltConsoleRefs(js) {
  const all = [...js.matchAll(/\/(?:api\/)?console/g)].length;
  const ok = [...js.matchAll(/startsWith\(\s*["']\/(?:api\/)?console["']\s*\)/g)].length;
  const v = [];
  if (all !== ok) v.push({ line: 1, rule: "sw-console", message: `dist/sw.js has ${all - ok} console reference(s) that are not startsWith() bypass tests` });
  if (ok < 2) v.push({ line: 1, rule: "sw-console", message: "dist/sw.js lacks the /console and /api/console bypass tests" });
  return v;
}

export function hasEsmExport(js) {
  return /(^|[;\n}])\s*export\s*(\{|default\b|const\b|let\b|var\b|function\b|class\b|\*)/.test(js);
}

/** Distinct string literals (>= 8 chars) of src/sw.ts: used to prove dist/sw.js was built from it. */
export function swFingerprints(text) {
  const sf = parseTs(text, "sw.ts");
  const set = new Set();
  for (const { text: s } of stringPieces(sf)) if (s.length >= 8 && !/\s/.test(s) && !/^https?:/.test(s)) set.add(s);
  return [...set];
}

/* ------------------------------------------------------------------ */
/* Headers (netlify.toml)                                              */
/* ------------------------------------------------------------------ */

/** connect-src is exactly these two sources, in this order (phase 1 client accounts, plan item 9). */
export const EXPECTED_CONNECT_SRC = ["'self'", `https://${SUPABASE_HOST}`];

const CSP_RE = /Content-Security-Policy\s*=\s*(?:"""([\s\S]*?)"""|"((?:[^"\\]|\\.)*)"|'([^']*)')/;
const CONSOLE_CONNECT_SRC = ["'self'"];

/** One policy string: the directives every site policy needs, and connect-src exactly `expected`. */
function checkCsp(cspRaw, expected, where) {
  const v = [];
  const csp = cspRaw.replace(/\s+/g, " ");
  const tag = where ? ` (${where})` : "";
  const exp = expected;
  const directives = csp.split(";").map((s) => s.trim()).filter(Boolean);
  const dir = (name) => (directives.find((s) => s.startsWith(`${name} `) || s === name) ?? "");
  if (!/script-src 'self'(?! .*'unsafe)/.test(csp) && !dir("script-src").startsWith("script-src 'self'")) v.push({ line: 1, rule: "csp", message: `script-src must start with 'self'${tag}` });
  for (const d of ["script-src", "style-src", "default-src"]) if (/'unsafe-(inline|eval)'/.test(dir(d))) v.push({ line: 1, rule: "csp", message: `${d} allows unsafe-inline or unsafe-eval` });
  if (!/frame-ancestors 'none'/.test(csp)) v.push({ line: 1, rule: "csp", message: "frame-ancestors 'none' missing" });
  const connects = directives.filter((d) => d === "connect-src" || d.startsWith("connect-src "));
  if (connects.length !== 1) {
    v.push({ line: 1, rule: "csp", message: connects.length ? "connect-src appears more than once" : `connect-src is missing; it must be exactly ${exp.join(" ")}` });
  } else {
    const tokens = (connects[0] ?? "").split(" ").slice(1);
    if (tokens.join(" ") !== exp.join(" ")) {
      const extra = tokens.filter((t) => !exp.includes(t));
      const missing = exp.filter((t) => !tokens.includes(t));
      v.push({ line: 1, rule: "csp", message: `connect-src must be exactly ${exp.join(" ")}${extra.length ? `; not allowed: ${extra.join(" ")}` : ""}${missing.length ? `; missing: ${missing.join(" ")}` : ""}` });
    }
  }
  // The Supabase host (or any wildcard or scheme-wide source) must not be smuggled in through another directive.
  for (const d of directives) {
    const [name, ...tokens] = d.split(" ");
    if (name === "connect-src") continue;
    for (const t of tokens) {
      if (t === "*" || /^(?:https?|wss?):$/.test(t) || /supabase\.co/i.test(t) || t.startsWith("*.")) v.push({ line: 1, rule: "csp", message: `${name} allows ${t} (only connect-src may name the Supabase host; no wildcards or scheme-wide sources)` });
    }
  }
  return v;
}

/** D-010 Part 1 (accept-decline-security R1-14): the only policy allowed on the reply page, exact match after whitespace collapse. */
export const REPLY_CSP_PATHS = ["/reply", "/reply.html"];
export const REPLY_CSP = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'none'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'";

/** R1-14 / N-2: what both reply header blocks must carry, exactly (the CSP is compared after whitespace collapse). */
export const REPLY_HEADERS = {
  "Content-Security-Policy": REPLY_CSP,
  "Cache-Control": "no-store",
  "Cross-Origin-Opener-Policy": "same-origin",
  "X-Robots-Tag": "noindex",
  "Referrer-Policy": "no-referrer",
};

/**
 * D-010 (R1-14, N-2): every path in REPLY_CSP_PATHS must have its own [[headers]] block in netlify.toml, and each block must carry
 * all five reply headers with exactly the expected values. Deleting one line from either block fails. Used by the source rule on the real file.
 */
export function replyCspMissing(toml) {
  const blocks = toml.split(/^\s*\[\[headers\]\]/m).slice(1).map((chunk) => chunk.split(/^\s*\[\[(?!headers\])/m)[0]);
  const out = [];
  for (const path of REPLY_CSP_PATHS) {
    const mine = blocks.filter((b) => /^\s*for\s*=\s*"([^"]*)"/m.exec(b)?.[1] === path);
    if (mine.length === 0) { out.push({ line: 1, rule: "csp", message: `netlify.toml has no [[headers]] block for "${path}" (D-010, R1-14)` }); continue; }
    for (const [name, want] of Object.entries(REPLY_HEADERS)) {
      const values = mine.flatMap((b) => [...b.matchAll(new RegExp(`^\\s*${name}\\s*=\\s*"([^"\\n]*)"`, "gmi"))].map((m) => m[1].replace(/\s+/g, " ").trim()));
      if (values.length === 0) out.push({ line: 1, rule: "csp", message: `the [[headers]] block for "${path}" has no ${name} (R1-14, N-2)` });
      else if (values.some((v) => v.toLowerCase() !== want.toLowerCase())) out.push({ line: 1, rule: "csp", message: `${name} for "${path}" must be exactly "${want}" (R1-14, N-2)` });
    }
  }
  return out;
}

/**
 * netlify.toml headers. The site-wide policy (a [[headers]] block for "/*", or one with no `for`) must be exactly the one-host
 * version. A block for "/console" or "/console/*" may carry its own policy (F-5), which must be the same strict policy with
 * connect-src exactly 'self' and no Supabase host anywhere. Any other block with a policy must equal one of those two.
 */
export function scanCsp(toml) {
  const blocks = toml.split(/^\s*\[\[headers\]\]/m).slice(1).map((chunk) => {
    const next = chunk.search(/^\s*\[\[(?!headers\])/m);
    const text = next >= 0 ? chunk.slice(0, next) : chunk;
    const forM = /^\s*for\s*=\s*"([^"]*)"/m.exec(text);
    const cspM = CSP_RE.exec(text);
    return { path: forM?.[1], csp: cspM ? (cspM[1] ?? cspM[2] ?? cspM[3] ?? "") : null };
  }).filter((b) => b.csp !== null);
  const site = blocks.filter((b) => b.path === undefined || b.path === "/*");
  const consoles = blocks.filter((b) => b.path === "/console" || (b.path ?? "").startsWith("/console/"));
  const reply = blocks.filter((b) => REPLY_CSP_PATHS.includes(b.path));
  const other = blocks.filter((b) => !site.includes(b) && !consoles.includes(b) && !reply.includes(b));
  if (site.length === 0) return [{ line: 1, rule: "csp", message: "netlify.toml has no Content-Security-Policy header for /*" }];
  const v = [];
  if (site.length > 1) v.push({ line: 1, rule: "csp", message: "more than one site-wide Content-Security-Policy block" });
  v.push(...checkCsp(site[0]?.csp ?? "", EXPECTED_CONNECT_SRC, "site-wide /*"));
  for (const b of consoles) v.push(...checkCsp(b.csp ?? "", CONSOLE_CONNECT_SRC, `for = "${b.path}"`));
  // D-010 Part 1 (R1-14): /reply and /reply.html carry the isolated reply policy, exactly. No other policy passes.
  for (const b of reply) if (b.csp.replace(/\s+/g, " ").trim() !== REPLY_CSP) v.push({ line: 1, rule: "csp", message: `the Content-Security-Policy for "${b.path}" must be exactly the D-010 reply policy (R1-14: connect-src 'none', form-action 'none', no inline script or style)` });
  // The reply blocks must exist in the real file; see replyCspMissing (checked by the source rule, not by this synthetic-input scanner).
  // Any other block must use one of the two reviewed policies (same connect-src as the site or the console).
  for (const b of other) {
    const asSite = checkCsp(b.csp ?? "", EXPECTED_CONNECT_SRC, `for = "${b.path}"`);
    const asConsole = checkCsp(b.csp ?? "", CONSOLE_CONNECT_SRC, `for = "${b.path}"`);
    if (asSite.length > 0 && asConsole.length > 0) v.push({ line: 1, rule: "csp", message: `the Content-Security-Policy for "${b.path}" is neither the site policy nor the console policy` }, ...asSite);
  }
  return v;
}

/* ------------------------------------------------------------------ */
/* Phase 1 client accounts (D-009 A2): Supabase host, publishable key, hidden characters */
/* ------------------------------------------------------------------ */

/**
 * Every hostname-shaped token that is a Supabase host (a `supabase.co`/`.com`/`.in`/`.net` label pair) or contains the project
 * ref. The token must equal SUPABASE_HOST exactly and sit in an owner file, or it is a violation. The whole token is compared,
 * so `kzlsrvoofsfgesfwfbky.supabase.co.evil.example` and `evil-kzlsrvoofsfgesfwfbky.supabase.co` fail. Works on any text
 * (TS, TOML, HTML, CSS, env files), comments included: the host belongs in two files and nowhere else.
 */
export function scanSupabaseHost(text, relPath) {
  const v = [];
  const ref = SUPABASE_HOST.split(".")[0];
  const owners = RESTRICTED_HOSTS[SUPABASE_HOST];
  text.split("\n").forEach((l, i) => {
    for (const m of l.matchAll(/[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+|[A-Za-z0-9-]*kzlsrvoofsfgesfwfbky[A-Za-z0-9-]*/g)) {
      const host = m[0].toLowerCase();
      const supabaseish = /(?:^|\.)supabase\.(?:co|com|in|net)(?:\.|$)/.test(host) || host.includes(ref);
      if (!supabaseish) continue;
      if (host !== SUPABASE_HOST) v.push({ line: i + 1, rule: "supabase-host", message: `look-alike or other Supabase host "${host}"; only ${SUPABASE_HOST} is allowed` });
      else if (!owners.includes(relPath)) v.push({ line: i + 1, rule: "supabase-host", message: `${SUPABASE_HOST} may appear only in ${owners.join(" and ")}` });
    }
  });
  return v;
}

/** `sb_publishable_` may appear in source only in the config file. (Built output has its own chunk rule.) */
export function scanPublishableKey(text, relPath) {
  if (relPath === SUPABASE_CONFIG_FILE) return [];
  const v = [];
  text.split("\n").forEach((l, i) => {
    if (l.includes("sb_publishable_")) v.push({ line: i + 1, rule: "publishable-key", message: `sb_publishable_ may appear only in ${SUPABASE_CONFIG_FILE}` });
  });
  return v;
}

/**
 * The four banned Supabase env names in any file. TypeScript and JavaScript are read through the AST (identifiers and strings, so a
 * comment explaining the ban is fine); other text (netlify.toml, .env.example) ignores full-line # comments.
 */
export function scanSupabaseEnvNames(text, fileName = "x.ts") {
  const v = [];
  if (/\.(?:m?[tj]s|tsx?)$/.test(fileName)) {
    const sf = parseTs(text, fileName);
    walk(sf, (n) => {
      let piece = null;
      if (ts.isIdentifier(n)) piece = n.text;
      else if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n) || ts.isTemplateHead(n) || ts.isTemplateMiddle(n) || ts.isTemplateTail(n)) piece = n.text;
      if (piece === null) return;
      for (const name of matchedNames(piece, SUPABASE_BANNED_ENV_NAMES)) v.push({ line: lineOf(sf, n), rule: "supabase-env-name", message: `${name} is banned: the app holds only the Supabase URL and publishable key, in ${SUPABASE_CONFIG_FILE}` });
    });
    return v;
  }
  text.split("\n").forEach((l, i) => {
    if (/^\s*#/.test(l)) return;
    for (const name of matchedNames(l, SUPABASE_BANNED_ENV_NAMES)) v.push({ line: i + 1, rule: "supabase-env-name", message: `${name} is banned (no secret or JWT-secret env name for Supabase)` });
  });
  return v;
}

/** Invisible and bidirectional-control characters that can hide code in a diff (Trojan Source), plus stray control characters. */
const HIDDEN_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u00AD\u034F\u061C\u115F\u1160\u17B4\u17B5\u180B-\u180F\u200B-\u200F\u202A-\u202E\u2060-\u206F\u3164\uFEFF\uFFA0\uFFF9-\uFFFB]|[\u{E0000}-\u{E007F}]/u;
export function scanHiddenChars(text) {
  const v = [];
  text.split("\n").forEach((l, i) => {
    const m = HIDDEN_RE.exec(l);
    if (m) v.push({ line: i + 1, rule: "hidden-char", message: `hidden or control character U+${(m[0].codePointAt(0) ?? 0).toString(16).toUpperCase().padStart(4, "0")} at column ${m.index + 1}` });
  });
  return v;
}

/* ------------------------------------------------------------------ */
/* H-3 (security review 2026-12-01): nothing from outside the repo may reach dist/ unseen          */
/* ------------------------------------------------------------------ */

/** Files that may exist in dist/ (paths relative to dist/). Anything else fails `dist-file-set`: add to this list only with security-expert's say-so. */
export const DIST_EXPECTED = [
  /^index\.html$/,
  /^sw\.js$/,
  /^manifest\.webmanifest$/,
  /^icons\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9._-]+\.(?:png|svg|webp|ico)$/,
  /^assets\/[A-Za-z0-9._-]+\.(?:js|css|png|svg|webp|woff2)$/,
  // 2026-12-03, owner request (theme switch and flowers): the pre-paint theme script and the stroke-only flower masks.
  /^theme-init\.js$/,
  /^flora\/[a-z0-9-]+\.svg$/,
  // 2026-12-03, owner request (portfolio): her own photos, EXIF stripped, webp only.
  /^work\/[a-z0-9-]+\.webp$/,
  // 2026-12-04, owner accepted D-010 (Accept / Decline, Part 1): the isolated /reply page (reply.html, served at /reply).
  // Its JS and CSS are under assets/ and already allowed above.
  /^reply\.html$/,
];

/** Paths (relative to dist/) that match none of DIST_EXPECTED. An `environ-<hash>` file has no extension, so it lands here. */
export function unexpectedDistFiles(relPaths) {
  return relPaths.filter((p) => !DIST_EXPECTED.some((re) => re.test(p)));
}

/** Env names that start a line in a dump of a process environment (/proc/self/environ, `env`, `printenv`). */
export const ENV_DUMP_NAMES = [
  "PATH", "HOME", "USER", "LOGNAME", "PWD", "OLDPWD", "SHELL", "HOSTNAME", "LANG", "TERM", "TMPDIR",
  "NODE_VERSION", "NODE_ENV", "NODE_OPTIONS", "NPM_CONFIG_USER_AGENT", "INIT_CWD", "BUILD_ID", "CONTEXT", "DEPLOY_URL",
  "SITE_ID", "SITE_NAME", "NETLIFY", "NETLIFY_BUILD_BASE", "REPOSITORY_URL", "COMMIT_REF", "CI",
];

// Separators between two entries of a dump: a real NUL or newline, or the same written as an escape inside a JS string.
const ENV_SEP = String.raw`(?:^|[\0\r\n"'\x60]|\\u0000|\\x00|\\0|\\n|\\r)`;

/**
 * Environment-dump shapes: known names (`PATH=`, `HOME=` ...) at the start of an entry, `KEY=value<NUL>KEY=` runs,
 * and three or more `UPPER_CASE=` entries. Reports line numbers only, never the matched text (it may be a secret).
 */
export function scanEnvDump(text) {
  const v = [];
  const known = new RegExp(`${ENV_SEP}(${ENV_DUMP_NAMES.join("|")})=`, "g");
  for (let m = known.exec(text); m; m = known.exec(text)) {
    v.push({ line: lineAt(text, m.index), rule: "env-dump", message: `environment-dump shape: an entry starting ${m[1]}= (a process environment may have been copied into the build)` });
    if (v.length >= 5) break;
  }
  const nul = /[A-Z][A-Z0-9_]{1,}=[^\0\n]*(?:\0|\\u0000|\\x00)[A-Z_][A-Z0-9_]*=/g;
  const hit = nul.exec(text);
  if (hit) v.push({ line: lineAt(text, hit.index), rule: "env-dump", message: "environment-dump shape: KEY=value followed by a NUL and another KEY= (the layout of /proc/self/environ)" });
  const entry = new RegExp(`${ENV_SEP}[A-Z][A-Z0-9_]{2,}=`, "g");
  const entries = [...text.matchAll(entry)];
  if (entries.length >= 3) v.push({ line: lineAt(text, entries[0].index), rule: "env-dump", message: `environment-dump shape: ${entries.length} UPPER_CASE= entries that each start a line or a NUL-separated record` });
  return v;
}

/**
 * Every `data:` URL in JS, CSS or HTML text, decoded to bytes (base64 or percent-encoded).
 * The payload ends at the quote that opened the string, at `)` for url(...), or at whitespace.
 * Returns [{ index, mime, header, base64, bytes, text }] where `text` is the decoded bytes read as latin1 (NULs kept).
 */
export function extractDataUrls(text) {
  const out = [];
  const re = /data:([^,"'`\s()\\]{0,200}),/g;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    const header = m[1];
    const start = m.index + m[0].length;
    const opener = m.index > 0 ? text[m.index - 1] : "";
    let end = text.length;
    if (opener === '"' || opener === "'" || opener === "`") {
      for (let i = start; i < text.length; i++) {
        if (text[i] === "\\") { i++; continue; }
        if (text[i] === opener) { end = i; break; }
      }
    } else {
      const stop = /[\s"'`)>]/g;
      stop.lastIndex = start;
      const s = stop.exec(text);
      if (s) end = s.index;
    }
    let payload = text.slice(start, end);
    const base64 = /;base64$/i.test(header);
    let bytes;
    if (base64) {
      payload = payload.replace(/\\[nrt]/g, "").replace(/\\\//g, "/");
      if (payload.includes("%")) payload = payload.replace(/%([0-9A-Fa-f]{2})/g, (_s, h) => String.fromCharCode(parseInt(h, 16)));
      bytes = Buffer.from(payload.replace(/\s+/g, "").replace(/-/g, "+").replace(/_/g, "/"), "base64");
    } else {
      bytes = Buffer.from(payload.replace(/%([0-9A-Fa-f]{2})/g, (_s, h) => String.fromCharCode(parseInt(h, 16))), "latin1");
    }
    out.push({ index: m.index, mime: header.split(";")[0].toLowerCase(), header, base64, bytes, text: bytes.toString("latin1") });
    re.lastIndex = Math.max(re.lastIndex, end);
  }
  return out;
}

/**
 * The text itself plus everything hidden inside it: `data:` URLs (base64 or percent-encoded, nested up to 3 deep) and long
 * base64 runs (48+ characters). Each variant is { label, text }, scanned by the same rules as the file.
 */
export function expandDistText(text, label = "file", depth = 0) {
  const out = [{ label, text }];
  if (depth >= 3) return out;
  extractDataUrls(text).forEach((d, i) => {
    out.push(...expandDistText(d.text, `${label} > data: URL #${i + 1} (${d.mime || "no mime type"}${d.base64 ? ", base64" : ""})`, depth + 1));
  });
  if (depth === 0) {
    const seen = new Set();
    for (const m of text.matchAll(/[A-Za-z0-9+/]{48,}={0,2}/g)) {
      if (seen.has(m[0]) || seen.size >= 200) continue;
      seen.add(m[0]);
      const decoded = Buffer.from(m[0], "base64").toString("latin1");
      out.push({ label: `${label} > base64 run at offset ${m.index}`, text: decoded });
    }
  }
  return out;
}

/** Data URLs whose type says "unknown bytes": Vite gives an extension-less file application/octet-stream. */
export function scanDataUrlTypes(text) {
  const v = [];
  for (const d of extractDataUrls(text)) {
    if (d.mime === "" || d.mime === "application/octet-stream" || d.mime === "text/plain") {
      v.push({ line: lineAt(text, d.index), rule: "data-url-type", message: `data: URL with type "${d.mime || "(none)"}" (what Vite emits for a file with no known extension); expected an image or font` });
    }
  }
  return v;
}

/**
 * Phase 1 client accounts: the lazy auth chunk bundles the two email-link URLs from supabase-config.ts. In a chunk OUTSIDE the main
 * entry's static closure, and only there, these exact strings are removed before the host scan: the bare origin
 * "https://photobooking-beltram.netlify.app", ".../auth/confirm" and ".../auth/reset-password". Anything else on that host (another
 * path, a trailing slash, a query, userinfo, a longer host name) is left in place and fails. In the main closure, html, css, sw.js and
 * the manifest nothing is removed. The match must end at a closing quote (N-2).
 */
export const LAZY_AUTH_ORIGIN = "https://photobooking-beltram.netlify.app";
export function stripLazyAuthUrls(text, inMainClosure) {
  if (inMainClosure) return text;
  const re = new RegExp(`${LAZY_AUTH_ORIGIN.replace(/[.]/g, "\\.")}(?:/auth/(?:confirm|reset-password))?(?=["'\`])`, "g");
  return text.replace(re, "");
}

/** Markers of the supabase-js family in minified output (library names, header values and API paths survive minification). */
const SUPABASE_JS_MARKERS = /GoTrueClient|@supabase\/|supabase-js|gotrue-js|postgrest-js|realtime-js|storage-js|functions-js|X-Supabase-Api-Version|\/(?:auth|rest|storage|functions|realtime)\/v1\b/;

/**
 * The files the page loads before any user action: the module scripts and modulepreload links of dist/index.html, plus every chunk
 * they import statically (`import"./x.js"`, `import{a}from"./x.js"`, `export*from"./x.js"`). Dynamic `import("./x.js")` is lazy and
 * not followed. Returns { found, entries, closure: Set of paths relative to dist/ }; found is false when index.html names no script.
 */
export function mainEntryClosure(entries) {
  const byPath = new Map(entries.map((e) => [e.path, Buffer.from(e.bytes).toString("latin1")]));
  const html = byPath.get("index.html") ?? "";
  const roots = new Set();
  const norm = (ref, from) => {
    const clean = ref.split(/[?#]/)[0] ?? "";
    const parts = (clean.startsWith("/") ? clean.slice(1) : `${from ? from.split("/").slice(0, -1).join("/") + "/" : ""}${clean}`).split("/");
    const out = [];
    for (const p of parts) { if (p === "..") out.pop(); else if (p !== "." && p !== "") out.push(p); }
    return out.join("/");
  };
  for (const m of blankHtmlComments(html).matchAll(/<(script|link)\b([^>]*)>/gi)) {
    const attrs = m[2] ?? "";
    const isScript = m[1]?.toLowerCase() === "script";
    const ref = isScript ? /\bsrc\s*=\s*["']([^"']+)["']/i.exec(attrs)?.[1] : (/\brel\s*=\s*["']?modulepreload/i.test(attrs) ? /\bhref\s*=\s*["']([^"']+)["']/i.exec(attrs)?.[1] : undefined);
    if (ref && /\.m?js(?:[?#].*)?$/.test(ref) && !/^[a-z]+:\/\//i.test(ref)) roots.add(norm(ref, "index.html"));
  }
  const closure = new Set();
  const queue = [...roots];
  while (queue.length) {
    const f = queue.pop();
    if (closure.has(f) || !byPath.has(f)) continue;
    closure.add(f);
    for (const m of (byPath.get(f) ?? "").matchAll(/\b(?:import|from)\s*["']((?:\.{1,2}\/|\/)[^"']+?\.m?js)["']/g)) queue.push(norm(m[1] ?? "", f));
  }
  return { found: roots.size > 0, entries: [...roots], closure };
}

/**
 * Phase 1 client accounts, built output. The main entry and everything it imports statically must hold no supabase-js, no
 * `sb_publishable_` and no Supabase host. Those may live only in lazy chunks under assets/. Any other file (html, css, sw.js,
 * manifest) holds none of them. If a key is present and no entry can be found in index.html, that fails too (cannot prove it is lazy).
 */
export function distSupabaseRule(entries) {
  const { found, closure } = mainEntryClosure(entries);
  const violations = [];
  for (const e of entries) {
    const text = Buffer.from(e.bytes).toString("latin1");
    const isChunk = /^assets\/[^/]+\.m?js$/.test(e.path);
    const inMain = closure.has(e.path);
    const variants = expandDistText(text, `dist/${e.path}`);
    const withKey = variants.some((x) => x.text.includes("sb_publishable_"));
    const withHost = variants.some((x) => x.text.toLowerCase().includes(SUPABASE_HOST));
    const withLib = SUPABASE_JS_MARKERS.test(text);
    const at = `dist/${e.path}`;
    const add = (message) => violations.push({ file: at, line: 0, message });
    if (inMain) {
      if (withLib) add("the main entry (or a chunk it imports statically) contains supabase-js; it must load only through a dynamic import() from the auth pages");
      if (withKey) add("the main entry (or a chunk it imports statically) contains sb_publishable_");
      if (withHost) add(`the main entry (or a chunk it imports statically) contains ${SUPABASE_HOST}`);
    } else if (!isChunk) {
      if (withKey) add("sb_publishable_ outside a lazy JS chunk (html, css, sw.js, manifest and other files may never hold it)");
      if (withHost) add(`${SUPABASE_HOST} outside a lazy JS chunk`);
      if (e.path === "sw.js" && withLib) add("sw.js contains supabase-js");
    } else if (withKey && !found) {
      add("contains sb_publishable_ but dist/index.html names no entry script, so it cannot be shown that this chunk is lazy");
    }
  }
  return { id: "dist-supabase", description: "built output: the main entry chunk (and its static imports) has no supabase-js, no sb_publishable_ and no Supabase host; the key and host live only in lazy chunks", violations, checked: entries.length };
}

/**
 * The dist/ content rules, on in-memory entries [{ path (relative to dist/), bytes }] so unit tests can feed a fake build.
 * Every file is read whatever its extension; data: URLs and long base64 runs are decoded and scanned too.
 * Returns [{ id, description, violations: [{ file, line, message }], checked }].
 */
export function distContentRules(entries) {
  const withBare = (t) => t.split("\n").flatMap((l, i) => (/sk-ant-|github_pat_|ghp_/.test(l) ? [{ line: i + 1, message: "bare secret prefix (CI grep `sk-ant-|github_pat_|ghp_`)" }] : []));
  const perVariant = (fn) => {
    const violations = [];
    for (const e of entries) {
      const text = Buffer.from(e.bytes).toString("latin1");
      for (const variant of expandDistText(text, `dist/${e.path}`)) {
        const seen = new Set();
        for (const x of fn(variant.text)) {
          const key = `${x.line}|${x.message}`;
          if (seen.has(key)) continue;
          seen.add(key);
          violations.push({ file: variant.label, line: variant.label === `dist/${e.path}` ? x.line ?? 0 : 0, message: x.message });
        }
      }
    }
    return violations;
  };
  return [
    { id: "dist-file-set", description: "dist/ holds only expected files (index.html, sw.js, the manifest, icons/**, assets/*.{js,css,png,svg,webp,woff2}); a file such as environ-<hash> fails", violations: unexpectedDistFiles(entries.map((e) => e.path)).map((p) => ({ file: `dist/${p}`, line: 0, message: "not an expected dist file (H-3: Vite can publish any file it is told to read; add to DIST_EXPECTED only with security-expert's say-so)" })), checked: entries.length },
    { id: "dist-secrets", description: "every dist/ file, and every data: URL or base64 run inside it, has no secret-shaped string, and the CI grep `sk-ant-|github_pat_|ghp_` finds nothing", violations: perVariant((t) => [...scanSecrets(t), ...withBare(t)]), checked: entries.length },
    { id: "dist-env", description: "every dist/ file (and decoded data: URL) has no VITE_ secret name and no server env name (C-6)", violations: perVariant((t) => [...scanViteSecrets(t), ...scanServerEnvNames_raw(t)]), checked: entries.length },
    { id: "dist-env-dump", description: "H-3: no environment-dump shape (PATH=/HOME= entries, KEY=value NUL KEY=) in any dist/ file or decoded data: URL", violations: perVariant(scanEnvDump), checked: entries.length },
    { id: "dist-data-urls", description: "H-3: data: URLs in JS, CSS and HTML are images or fonts, not unknown bytes (application/octet-stream)", violations: entries.filter((e) => /\.(js|css|html)$/.test(e.path)).flatMap((e) => scanDataUrlTypes(Buffer.from(e.bytes).toString("latin1")).map((x) => ({ file: `dist/${e.path}`, line: x.line, message: x.message }))), checked: entries.length },
    distSupabaseRule(entries),
  ];
}

/**
 * H-3 source rule: vite.config.ts defines `confineToRepo` (a plugin with enforce "pre", a `load` and a `generateBundle` hook that fail
 * the build) and lists a call to it in `plugins`. Comments don't count (AST). If it is missing, say so: never weaken this rule.
 */
export function scanViteConfigConfinement(text, fileName = "vite.config.ts") {
  const sf = parseTs(text, fileName);
  const v = [];
  let decl = null;
  walk(sf, (n) => {
    if (ts.isFunctionDeclaration(n) && n.name?.text === "confineToRepo") decl = n;
    else if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.name.text === "confineToRepo" && n.initializer) decl = n.initializer;
  });
  if (!decl) return [{ line: 1, rule: "confine-to-repo", message: "vite.config.ts does not define confineToRepo (H-3: the build must refuse files from outside the repo)" }];
  const props = new Map();
  let fails = false;
  walk(decl, (n) => {
    if ((ts.isMethodDeclaration(n) || ts.isPropertyAssignment(n)) && ts.isIdentifier(n.name)) props.set(n.name.text, ts.isPropertyAssignment(n) ? n.initializer : n);
    if (ts.isThrowStatement(n) || (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression) && n.expression.name.text === "error")) fails = true;
  });
  const at = lineOf(sf, decl);
  const pre = props.get("enforce");
  if (!pre || textOfLiteral(pre) !== "pre") v.push({ line: at, rule: "confine-to-repo", message: 'confineToRepo must have enforce: "pre" so its load() runs before Vite reads the file' });
  for (const hook of ["load", "generateBundle"]) if (!props.has(hook)) v.push({ line: at, rule: "confine-to-repo", message: `confineToRepo has no ${hook}() hook (load() sees imports; generateBundle() sees CSS url() and index.html links)` });
  if (!fails) v.push({ line: at, rule: "confine-to-repo", message: "confineToRepo never fails the build (no this.error() or throw)" });
  let used = false;
  const arrayHasCall = (arr) => arr.elements.some((e) => ts.isCallExpression(e) && ts.isIdentifier(e.expression) && e.expression.text === "confineToRepo");
  walk(sf, (n) => {
    if (ts.isPropertyAssignment(n) && (ts.isIdentifier(n.name) || ts.isStringLiteral(n.name)) && n.name.text === "plugins" && ts.isArrayLiteralExpression(n.initializer) && arrayHasCall(n.initializer)) used = true;
    if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.name.text === "plugins" && n.initializer && ts.isArrayLiteralExpression(n.initializer) && arrayHasCall(n.initializer)) used = true;
  });
  if (!used) v.push({ line: at, rule: "confine-to-repo", message: "confineToRepo() is defined but not called inside the `plugins` array" });
  return v;
}

/**
 * L-5: every relative import, re-export, dynamic import() and import("...") type in netlify/** names an explicit .ts or .mts file,
 * so a proposed src/lib/score.tsx can never shadow score.ts. Type-only imports are checked too.
 */
export function scanImportExtensions(text, fileName) {
  const sf = parseTs(text, fileName);
  const v = [];
  const check = (spec, node, kind) => {
    if (!spec.startsWith(".")) return;
    if (!/[^/]\.m?ts$/.test(spec)) v.push({ line: lineOf(sf, node), rule: "import-extension", message: `relative ${kind} "${spec}" has no .ts or .mts extension (L-5: extension-less imports resolve in esbuild's order and could be shadowed)` });
  };
  walk(sf, (n) => {
    if ((ts.isImportDeclaration(n) || ts.isExportDeclaration(n)) && n.moduleSpecifier && ts.isStringLiteral(n.moduleSpecifier)) {
      check(n.moduleSpecifier.text, n, ts.isImportDeclaration(n) ? "import" : "re-export");
    } else if (ts.isCallExpression(n) && n.expression.kind === ts.SyntaxKind.ImportKeyword && n.arguments[0]) {
      const a = n.arguments[0];
      if (ts.isStringLiteral(a) || ts.isNoSubstitutionTemplateLiteral(a)) check(a.text, n, "dynamic import()");
      else v.push({ line: lineOf(sf, n), rule: "import-extension", message: "dynamic import() with a non-literal specifier cannot be checked (L-5)" });
    } else if (ts.isImportTypeNode(n) && ts.isLiteralTypeNode(n.argument) && ts.isStringLiteral(n.argument.literal)) {
      check(n.argument.literal.text, n, 'import("...") type');
    } else if (ts.isImportEqualsDeclaration(n) && ts.isExternalModuleReference(n.moduleReference) && ts.isStringLiteral(n.moduleReference.expression)) {
      check(n.moduleReference.expression.text, n, "import =");
    }
  });
  return v;
}

/**
 * src/** holds only .ts and .css (Bastian F-1): a .js, .mjs or .mts file next to a deny-listed .ts module could shadow it through
 * Vite's resolve.extensions order. Returns the offending repo-relative paths. Declaration files (.d.ts) are .ts and pass.
 */
export function unexpectedSrcFiles(paths) {
  return paths.filter((p) => p.startsWith("src/") && !/\.(?:ts|css)$/.test(p));
}

/**
 * F-G3 (auth-isolation): the lazy auth chunk (src/auth/**) and the Supabase config (src/content/supabase-config.ts) are reached from
 * the rest of src/ ONLY by src/pages/auth.ts, and only through a dynamic import(). Anything else would pull supabase-js (and the
 * project URL and key) into the main bundle. Files inside src/auth/** may import each other and supabase-config.
 * Type-only imports are erased at build time and are allowed. `relPath` is the repo-relative posix path of the file scanned.
 */
export const AUTH_LOADER_FILE = "src/pages/auth.ts";
export function scanAuthIsolation(text, relPath) {
  if (relPath.startsWith("src/auth/") || relPath === SUPABASE_CONFIG_FILE) return [];
  const out = [];
  for (const imp of valueImports(text, relPath)) {
    if (!imp.spec.startsWith(".")) continue;
    const target = posix.normalize(posix.join(posix.dirname(relPath), imp.spec)).replace(/\.(m?ts|js|mjs)$/, "");
    const isAuth = target === "src/auth" || target.startsWith("src/auth/");
    const isCfg = target === SUPABASE_CONFIG_FILE.replace(/\.ts$/, "");
    if (!isAuth && !isCfg) continue;
    if (relPath === AUTH_LOADER_FILE && imp.kind === "dynamic-import") continue;
    const why = relPath === AUTH_LOADER_FILE ? `${imp.kind} of ${target}; ${AUTH_LOADER_FILE} may only use a dynamic import()` : `${imp.kind} of ${target}; only ${AUTH_LOADER_FILE} may reach it, through a dynamic import()`;
    out.push({ line: imp.line, message: why });
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* D-010 Part 1: the reply closure (accept-decline-security R1-12)     */
/* ------------------------------------------------------------------ */

/**
 * The /reply page (reply.html + src/reply/**) runs next to the owner's mail app and writes mail in her name, so its code is
 * a closed set: src/reply/** imports only src/reply/**, and only two proposable files may import the link builder.
 */
export const REPLY_DIR = "src/reply/";
export const REPLY_LINK_FILE = "src/reply/link.ts";
/** The only files outside src/reply/ that may import src/reply/link.ts (the wizard's wireValues and the schema's `mismatch` check). */
export const REPLY_LINK_IMPORTERS = ["src/components/booking-state.ts", "src/lib/booking-schema.ts"];

const resolveSpec = (relPath, spec) => posix.normalize(posix.join(posix.dirname(relPath), spec)).replace(/\.(m?ts|js|mjs)$/, "");

/** Every import, export-from and import() in src/reply/**, type-only ones included, must name another file in src/reply/. */
export function scanReplyImports(text, relPath) {
  const sf = parseTs(text, relPath);
  const out = [];
  walk(sf, (n) => {
    let spec = null;
    let dynamic = false;
    if ((ts.isImportDeclaration(n) || ts.isExportDeclaration(n)) && n.moduleSpecifier && ts.isStringLiteral(n.moduleSpecifier)) spec = n.moduleSpecifier.text;
    else if (ts.isCallExpression(n) && n.expression.kind === ts.SyntaxKind.ImportKeyword) { dynamic = true; spec = n.arguments[0] && ts.isStringLiteral(n.arguments[0]) ? n.arguments[0].text : ""; }
    else if (ts.isImportEqualsDeclaration(n)) spec = "(import =)";
    if (spec === null) return;
    const line = lineOf(sf, n);
    if (dynamic) out.push({ line, message: "dynamic import() in src/reply/** (it would make a lazy chunk; the reply page is one closed set)" });
    else if (!spec.startsWith(".")) out.push({ line, message: `imports "${spec}"; src/reply/** imports only src/reply/** (no npm packages, no node: modules)` });
    else if (!(resolveSpec(relPath, spec) + "/").startsWith(REPLY_DIR)) out.push({ line, message: `imports "${spec}" which is outside src/reply/; the reply closure holds only deny-listed reply code (R1-12)` });
  });
  return out;
}

/** Outside src/reply/, only REPLY_LINK_IMPORTERS may import src/reply/link.ts (type-only imports are erased and allowed). */
export function scanReplyLinkImporters(text, relPath) {
  if (relPath.startsWith(REPLY_DIR)) return [];
  const out = [];
  for (const imp of valueImports(text, relPath)) {
    if (!imp.spec.startsWith(".")) continue;
    if (resolveSpec(relPath, imp.spec) !== REPLY_LINK_FILE.replace(/\.ts$/, "")) continue;
    if (!REPLY_LINK_IMPORTERS.includes(relPath)) out.push({ line: imp.line, message: `${imp.kind} of ${REPLY_LINK_FILE}; only ${REPLY_LINK_IMPORTERS.join(" and ")} may build reply links` });
  }
  return out;
}

/** Identifiers that may not appear (as a name, not as a key or a string) anywhere in src/reply/**. */
export const REPLY_BANNED_NAMES = [
  "fetch", "XMLHttpRequest", "WebSocket", "EventSource", "localStorage", "sessionStorage", "indexedDB", "caches",
  "setTimeout", "setInterval", "setImmediate", "requestAnimationFrame", "requestIdleCallback",
  "BroadcastChannel", "postMessage", "eval", "Function", "globalThis", "importScripts", "Worker", "SharedWorker", "navigator",
];
/** Property names that may not be used (x.sendBeacon, x.innerHTML ...). */
export const REPLY_BANNED_PROPS = [
  "sendBeacon", "innerHTML", "outerHTML", "insertAdjacentHTML", "insertAdjacentElement", "cookie", "cookieStore",
  "serviceWorker", ...REPLY_BANNED_NAMES,
];
/** Objects whose computed access (`window[x]`) could reach a banned API without naming it. */
const REPLY_HOST_OBJECTS = ["window", "self", "globalThis", "document", "location", "history", "navigator", "top", "parent", "frames"];
/** `location.assign(...)`, `location.replace(...)`, `window.open(...)`, `document.write(...)`, `location.href = ...`. */
const REPLY_BANNED_CALLS = [["location", "assign"], ["location", "replace"], ["location", "reload"], ["window", "open"], ["document", "write"], ["document", "writeln"], ["document", "open"]];

/**
 * R1-12: the reply page has no network, no storage, no timers, no HTML strings, no navigation by script. It reads
 * location.hash, calls history.replaceState and renders with textContent. AST-based, so comments and strings never match,
 * and a computed access (`window[x]`, `document["inner"+"HTML"]`) is refused outright.
 */
export function scanReplyBannedApis(text, relPath) {
  const sf = parseTs(text, relPath);
  const out = [];
  const add = (n, message) => out.push({ line: lineOf(sf, n), message });
  const isKey = (n) => {
    const p = n.parent;
    return (ts.isPropertyAssignment(p) && p.name === n) || (ts.isPropertySignature(p) && p.name === n) || (ts.isMethodSignature(p) && p.name === n) ||
      (ts.isPropertyDeclaration(p) && p.name === n) || (ts.isMethodDeclaration(p) && p.name === n) || (ts.isEnumMember(p) && p.name === n) ||
      (ts.isPropertyAccessExpression(p) && p.name === n) || (ts.isBindingElement(p) && p.propertyName === n) ||
      ((ts.isImportSpecifier(p) || ts.isExportSpecifier(p)) && p.propertyName === n);
  };
  const host = (e) => (ts.isIdentifier(e) ? e.text : ts.isPropertyAccessExpression(e) && ts.isIdentifier(e.name) ? e.name.text : "");
  walk(sf, (n) => {
    if (ts.isIdentifier(n) && REPLY_BANNED_NAMES.includes(n.text) && !isKey(n)) add(n, `"${n.text}" is banned in src/reply/** (no network, storage, timers or dynamic code, R1-12)`);
    else if (ts.isPropertyAccessExpression(n) && REPLY_BANNED_PROPS.includes(n.name.text)) add(n, `.${n.name.text} is banned in src/reply/** (R1-12)`);
    else if (ts.isElementAccessExpression(n)) {
      const lit = textOfLiteral(n.argumentExpression);
      const owner = host(n.expression);
      if (lit === null) { if (REPLY_HOST_OBJECTS.includes(owner)) add(n, `computed access on ${owner} is banned in src/reply/** (it can hide a banned API)`); }
      else if (REPLY_BANNED_PROPS.includes(lit)) add(n, `["${lit}"] is banned in src/reply/** (R1-12)`);
    } else if (ts.isCallExpression(n)) {
      if (n.expression.kind === ts.SyntaxKind.ImportKeyword) add(n, "dynamic import() is banned in src/reply/**");
      const f = n.expression;
      if (ts.isPropertyAccessExpression(f)) {
        const owner = host(f.expression);
        if (REPLY_BANNED_CALLS.some(([o, m]) => o === owner && m === f.name.text)) add(n, `${owner}.${f.name.text}() is banned in src/reply/** (the only action is the owner's tap on a mailto: link, R1-11)`);
      }
    } else if (ts.isNewExpression(n) && ts.isIdentifier(n.expression) && n.expression.text === "Function") add(n, "new Function is banned in src/reply/**");
    else if (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.EqualsToken && ts.isPropertyAccessExpression(n.left)) {
      const o = host(n.left.expression);
      if ((o === "location" && ["href", "pathname", "search", "hash", "host", "hostname", "protocol"].includes(n.left.name.text)) || (o === "window" && n.left.name.text === "location") || (o === "document" && n.left.name.text === "location")) {
        add(n, `assigning ${o}.${n.left.name.text} is banned in src/reply/** (script navigation, R1-12)`);
      }
    }
  });
  return out;
}

/** reply.html and reply.css: only src/reply/ assets, no inline script or style, no @import, no url(). */
export function scanReplyHtml(html) {
  const clean = blankHtmlComments(html);
  const out = [];
  for (const v of scanInlineStyleHtml(html)) out.push(v);
  for (const m of clean.matchAll(/<(script|link|img|iframe|form|a|base|object|embed|meta)\b([^>]*)>/gi)) {
    const tag = m[1].toLowerCase();
    const attrs = m[2] ?? "";
    const line = lineAt(clean, m.index ?? 0);
    if (tag === "script") {
      const src = /\bsrc\s*=\s*["']([^"']+)["']/i.exec(attrs)?.[1];
      if (!src) out.push({ line, message: "inline <script> in reply.html (CSP script-src 'self')" });
      else if (!src.startsWith("/src/reply/")) out.push({ line, message: `reply.html loads ${src}; only /src/reply/** is allowed` });
    } else if (tag === "link") {
      const href = /\bhref\s*=\s*["']([^"']+)["']/i.exec(attrs)?.[1] ?? "";
      if (!href.startsWith("/src/reply/")) out.push({ line, message: `reply.html links ${href || "(no href)"}; only /src/reply/** is allowed` });
    } else if (tag === "meta") {
      if (/http-equiv\s*=\s*["']?refresh/i.test(attrs)) out.push({ line, message: "meta refresh in reply.html" });
    } else {
      out.push({ line, message: `<${tag}> in reply.html: the page has no links, forms, frames or images (R1-1, R1-11)` });
    }
  }
  return out;
}

/** N-3: the backstop meta policy in reply.html, if present, must be the R1-14 policy minus frame-ancestors (a meta tag ignores it). Order is free. */
export function scanReplyMetaCsp(html) {
  const clean = blankHtmlComments(html);
  const want = new Set(REPLY_CSP.split(";").map((d) => d.trim()).filter((d) => d && !d.startsWith("frame-ancestors")));
  const metas = [...clean.matchAll(/<meta\b[^>]*http-equiv\s*=\s*["']?content-security-policy["']?[^>]*>/gi)];
  if (metas.length === 0) return [{ line: 1, message: "no <meta http-equiv=\"Content-Security-Policy\"> backstop in reply.html (N-3)" }];
  const out = [];
  for (const m of metas) {
    const content = /\bcontent\s*=\s*"([^"]*)"/i.exec(m[0])?.[1] ?? "";
    const got = new Set(content.split(";").map((d) => d.trim().replace(/\s+/g, " ")).filter(Boolean));
    const same = got.size === want.size && [...want].every((d) => got.has(d));
    if (!same) out.push({ line: lineAt(clean, m.index ?? 0), message: "the meta CSP in reply.html must hold exactly the R1-14 directives (without frame-ancestors)" });
  }
  return out;
}

/** String literals of 10+ characters in a source file (templates' fixed parts too). Used to spot foreign code in the reply chunks. */
export function sourceLiterals(text, fileName) {
  return stringPieces(parseTs(text, fileName)).map((p) => p.text).filter((t) => t.length >= 10);
}

export function scanReplyCss(css) {
  const out = [];
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "));
  for (const m of clean.matchAll(/@import\b|url\s*\(/gi)) out.push({ line: lineAt(clean, m.index ?? 0), message: `${m[0]} in reply CSS: no external or extra resources` });
  return out;
}

/* dist side ----------------------------------------------------------- */

/** Vite's modulepreload polyfill (a fixed IIFE at the top of the first chunk). It calls fetch() only in browsers without modulepreload. */
const VITE_PRELOAD_POLYFILL = /^\(function\(\)\{const \w+=document\.createElement\("link"\)\.relList;[\s\S]*?\}\)\(\);/;
/** sha256 of Vite 7.3.8's modulepreload polyfill as minified into the first chunk. A Vite bump changes it: re-read the new polyfill, then update this. */
export const VITE_POLYFILL_SHA256 = "a65b3d5bf6bce151b448147ec0e782129ad0b3acc7610fd6930cc5429003d2f4";
export const REPLY_DIST_MAX_BYTES = 24 * 1024;
/** What may never appear in a chunk the reply page loads (the polyfill is cut out first). */
export const REPLY_DIST_MARKERS = [
  /\bfetch\b/, /XMLHttpRequest/, /sendBeacon/, /WebSocket/, /EventSource/, /localStorage/, /sessionStorage/, /indexedDB/, /\bcaches\b/, /\bsetTimeout\b/, /\bsetInterval\b/,
  /\.innerHTML\b/, /\.outerHTML\b/, /insertAdjacentHTML/, /document\.cookie/, /BroadcastChannel/, /postMessage/, /serviceWorker/, /\beval\s*\(/, /new Function/, /\bimport\s*\(/,
  /\/api\//, /\/console/, /supabase/i, /buy\.stripe\.com/, /form-name/, /sb_publishable_/, /document\.write/, /window\.open/, /location\.(?:assign|replace|href\s*=)/,
];
const normRef = (ref, from) => {
  const clean = ref.split(/[?#]/)[0] ?? "";
  const parts = (clean.startsWith("/") ? clean.slice(1) : `${from ? from.split("/").slice(0, -1).join("/") + "/" : ""}${clean}`).split("/");
  const out = [];
  for (const p of parts) { if (p === "..") out.pop(); else if (p !== "." && p !== "") out.push(p); }
  return out.join("/");
};

/**
 * D-010 Part 1, built output. reply.html may load only its own entry chunk, the chunk(s) that entry imports statically, and its CSS.
 * Sharing `assets/config-*.js` with index.html is accepted (it holds constants only: the origin, the owner's address; plus Vite's
 * preload polyfill), but ONLY if everything reply.html loads is small, named for a reply module, and free of every banned API.
 * Heuristic by design: the real proof is the source rule (src/reply/** imports only src/reply/**), because Rollup puts a module in
 * a shared chunk only when both entries reach it.
 * C-1 (security review): the polyfill is cut out only if it is byte-for-byte Vite's (pinned sha256), so nothing else can hide behind the
 * `fetch` exemption; and no string literal that exists only in source OUTSIDE src/reply/ (`foreignLiterals`, computed by dist-guards.mjs)
 * may appear in any chunk reply.html loads. A literal that also lives in src/reply/ (the owner's address) is not foreign.
 * `entries` = [{ path (relative to dist/), bytes }].
 */
export function distReplyRule(entries, { foreignLiterals = [], polyfillSha256 = VITE_POLYFILL_SHA256 } = {}) {
  const byPath = new Map(entries.map((e) => [e.path, Buffer.from(e.bytes).toString("utf8")]));
  const violations = [];
  const bad = (file, message) => violations.push({ file: `dist/${file}`, line: 0, message });
  const html = byPath.get("reply.html");
  if (html === undefined) return { id: "dist-reply", description: "dist/reply.html loads only reply chunks", violations: [{ file: "dist/reply.html", line: 0, message: "missing (vite.config.ts must build reply.html)" }], checked: 0 };
  const clean = blankHtmlComments(html);
  for (const v of scanInlineStyleHtml(html)) bad("reply.html", v.message);
  for (const v of scanReplyMetaCsp(html)) bad("reply.html", v.message);
  const roots = new Set();
  for (const m of clean.matchAll(/<(script|link)\b([^>]*)>/gi)) {
    const attrs = m[2] ?? "";
    const isScript = m[1].toLowerCase() === "script";
    const ref = (isScript ? /\bsrc\s*=\s*["']([^"']+)["']/i : /\bhref\s*=\s*["']([^"']+)["']/i).exec(attrs)?.[1];
    if (isScript && !ref) { bad("reply.html", "<script> without src (inline script)"); continue; }
    if (!ref) continue;
    if (!/^\/assets\/[A-Za-z0-9._-]+\.(?:m?js|css)$/.test(ref)) { bad("reply.html", `loads "${ref}"; only /assets/*.js and /assets/*.css are allowed (no external host, no other path)`); continue; }
    roots.add(normRef(ref, "reply.html"));
  }
  if (![...roots].some((r) => r.endsWith(".js"))) bad("reply.html", "no module script found");
  const closure = new Set();
  const queue = [...roots];
  while (queue.length) {
    const f = queue.pop();
    if (closure.has(f)) continue;
    if (!byPath.has(f)) { bad(f, "named by reply.html (or imported by its chunk) but missing from dist/"); continue; }
    closure.add(f);
    if (!f.endsWith(".js")) continue;
    for (const m of (byPath.get(f) ?? "").matchAll(/\b(?:import|from)\s*["']((?:\.{1,2}\/|\/)[^"']+?\.m?js)["']/g)) queue.push(normRef(m[1] ?? "", f));
  }
  let total = 0;
  for (const f of closure) {
    const text = byPath.get(f) ?? "";
    total += Buffer.byteLength(text);
    if (f.endsWith(".css")) {
      for (const v of scanReplyCss(text)) bad(f, v.message);
      continue;
    }
    if (!/^assets\/(?:reply|config)-[A-Za-z0-9_-]+\.m?js$/.test(f)) bad(f, "reply.html loads a chunk not named for a reply module (expected assets/reply-*.js, or the shared assets/config-*.js); a chunk named for other code could carry proposable code");
    const poly = VITE_PRELOAD_POLYFILL.exec(text)?.[0];
    if (poly !== undefined && createHash("sha256").update(poly).digest("hex") !== polyfillSha256) bad(f, "the code at the top of this chunk looks like a modulepreload polyfill but is not Vite's pinned one (VITE_POLYFILL_SHA256); it may hide a fetch. After a Vite upgrade, re-read the polyfill and update the pin");
    const code = text.replace(VITE_PRELOAD_POLYFILL, "");
    for (const lit of foreignLiterals) if (code.includes(lit)) { bad(f, `contains the literal ${JSON.stringify(lit.slice(0, 40))} which exists in source outside src/reply/ (code that is not from src/reply/)`); break; }
    for (const re of REPLY_DIST_MARKERS) if (re.test(code)) bad(f, `contains ${re} (the reply page may not use it, R1-12)`);
  }
  if (total > REPLY_DIST_MAX_BYTES) bad("reply.html", `everything reply.html loads is ${total} bytes (limit ${REPLY_DIST_MAX_BYTES}); a bigger set may carry code that is not from src/reply/`);
  return { id: "dist-reply", description: "dist/reply.html loads only its own entry, the chunk(s) that entry shares, and its CSS; each is small, named for a reply module, and free of every banned API (the shared assets/config-*.js is accepted)", violations, checked: closure.size };
}
