// Shared guard helpers (owner: qa-engineer). DENY-LISTED for console proposals: tests/guards/** is human-reviewed.
//
// Pure functions: each takes source text and returns a list of violations { line, rule, message }.
// source-guards.mjs and dist-guards.mjs walk the tree and call these; tests/unit/guards.test.ts feeds them
// deliberately bad snippets, so a guard that stops working shows up as a failing unit test.
//
// TypeScript sources are checked through the TypeScript compiler's AST (typescript is already a devDependency),
// so comments never trigger a rule and strings are looked at only by the rules that care about strings.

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
];

/** Stage 2 questionnaire, pinned by software-architect in Wave 1 (src/lib/contracts.ts QUESTIONNAIRE_FIELDS). */
export const PINNED_QUESTIONNAIRE_FIELDS = [
  "bot-field", "subject", "booking_ref", "package", "preferred_date", "location", "people",
  "must_have_shots", "avoid", "wardrobe", "comfort_needs", "indoor_outdoor", "event_timeline",
  "deadline", "notes", "consent",
];

/** D-007 price table in whole cents (C-2). Strings are what Dawn's PACKAGES shows to clients. */
export const D007 = {
  depositPercent: 30,
  eventPerHourCents: 20000,
  eventMinHours: 2,
  fixed: {
    mini: { total: 17500, deposit: 5250, balance: 12250, price: "$175", depositLine: "$52.50", balanceLine: "$122.50" },
    portrait: { total: 30000, deposit: 9000, balance: 21000, price: "$300", depositLine: "$90.00", balanceLine: "$210.00" },
    couples: { total: 32500, deposit: 9750, balance: 22750, price: "$325", depositLine: "$97.50", balanceLine: "$227.50" },
    family: { total: 37500, deposit: 11250, balance: 26250, price: "$375", depositLine: "$112.50", balanceLine: "$262.50" },
  },
  event: { price: "$200 per hour", depositLine: "$60.00 per hour", balanceLine: "$140.00 per hour", depositPerHour: 6000, balancePerHour: 14000 },
};

/** Ruling 2a: banned in every src/lib/** and src/content/** file (they run on the server too). */
export const BANNED_SERVER_SHARED_TOKENS = [
  "process", "Netlify", "globalThis", "fetch", "eval", "Function", "require", "XMLHttpRequest", "atob", "fromCharCode",
];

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
  { name: "Private key block", re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
];

/** Env names that must never reach the browser (C-6), and never appear as VITE_*. */
export const SERVER_ENV_NAMES = [
  "ANTHROPIC_API_KEY", "GITHUB_TOKEN", "CONSOLE_PASSWORD_HASH", "SESSION_SECRET", "JOB_INVOKE_SECRET", "OPEN_METEO_API_KEY",
];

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
  const re = /\bhttps?:\/\/([A-Za-z0-9.-]+)/g;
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
  });
  return v;
}

/** VITE_ variables whose name suggests a secret, in source, env files or built output. */
export function scanViteSecrets(text) {
  const v = [];
  const lines = text.split("\n");
  lines.forEach((l, i) => {
    for (const m of l.matchAll(/VITE_[A-Z0-9_]+/g)) {
      if (/KEY|SECRET|TOKEN|PASSWORD|HASH|CREDENTIAL|PRIVATE/.test(m[0])) v.push({ line: i + 1, rule: "vite-secret", message: `${m[0]} would be bundled into the browser` });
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
    for (const name of SERVER_ENV_NAMES) if (piece.includes(name)) v.push({ line: lineOf(sf, n), rule: "server-env-in-browser", message: `${name} referenced in browser-bound code` });
  });
  return v;
}

/** Plain-text variant for built output (comments are already gone from minified bundles). */
export function scanServerEnvNames_raw(text) {
  const v = [];
  text.split("\n").forEach((l, i) => {
    for (const n of SERVER_ENV_NAMES) if (l.includes(n)) v.push({ line: i + 1, rule: "server-env-in-browser", message: `${n} present in built output` });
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

export function scanCsp(toml) {
  const v = [];
  const m = toml.match(/Content-Security-Policy\s*=\s*(?:"""([\s\S]*?)"""|"((?:[^"\\]|\\.)*)"|'([^']*)')/);
  if (!m) return [{ line: 1, rule: "csp", message: "netlify.toml has no Content-Security-Policy header" }];
  const csp = (m[1] ?? m[2] ?? m[3] ?? "").replace(/\s+/g, " ");
  const dir = (name) => (csp.split(";").map((s) => s.trim()).find((s) => s.startsWith(`${name} `) || s === name) ?? "");
  if (!/script-src 'self'(?! .*'unsafe)/.test(csp) && !dir("script-src").startsWith("script-src 'self'")) v.push({ line: 1, rule: "csp", message: "script-src must start with 'self'" });
  for (const d of ["script-src", "style-src", "default-src"]) if (/'unsafe-(inline|eval)'/.test(dir(d))) v.push({ line: 1, rule: "csp", message: `${d} allows unsafe-inline or unsafe-eval` });
  if (!/frame-ancestors 'none'/.test(csp)) v.push({ line: 1, rule: "csp", message: "frame-ancestors 'none' missing" });
  if (!/connect-src 'self'(;|$| )/.test(csp)) v.push({ line: 1, rule: "csp", message: "connect-src must be 'self'" });
  return v;
}
