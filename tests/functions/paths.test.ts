// Path policy fuzzing (S-7; docs/05 §2 "Path allow-list fuzzing"; llm-agent-security skill).
import { describe, expect, it } from "vitest";
import { jobInstructions } from "../../netlify/functions/_lib/claude";
import {
  checkProposalFiles, checkReadPath, checkWritePath, CONSOLE_SURFACE_SENTENCE, isDenied, LIMITS, pathShapeProblem, proposalRiskFlags,
  scanContent, SERVER_RUNTIME_SOURCES,
} from "../../netlify/functions/_lib/paths";

const ALLOWED = [
  "src/lib/pricing.ts", "src/lib/score-notes.md", "src/pages/planner.ts", "src/pages/console-help.md", "src/components/sheet.ts", "public/icons/icon-192.png.txt", "docs/plans/deposit.md",
  "tests/unit/score.test.ts", "index.html", ".claude/agents/qa-engineer.md", ".claude/skills/pwa-install-offline/SKILL.md",
  "knowledge/qa-engineer/docs/playwright-emulation.md", "src/content/copy.ts", "docs/adr/009-x.md",
  // M-2: the rest of public/ stays proposable (it only gets the console_surface banner)
  "public/robots.txt", "public/consolation.txt", "public/icons/console-icon.svg.txt", "docs/console.md",
  // P1 item 12: near-misses of the client-account deny entries stay proposable
  "src/authors.md", "src/pages/author-notes.md", "src/content/supabase-notes.md", "docs/supabase/setup.md",
  "docs/plans/supabase-auth-plan.md", "src/scripts/x.ts", "tests/scripts/x.test.ts", "knowledge/supabase-auth-engineer/docs/x.md",
  // F-1 and F-3: the stem deny needs "." or "/" right after the stem, so near-miss names stay proposable
  "src/content/payment-links-notes.md", "src/content/supabase-configs.md", "src/lib/scores.ts", "src/lib/locations-extra.ts",
  "src/lib/golden-hours.md", "src/pages/consoles.ts", "src/pages/authorize-notes.md", "src/pages/logins.md", "src/pages/accounting.ts",
  "src/pages/signups.md", "docs/auth/x.md", "tests/unit/auth-pages.test.ts", "src/components/login-link.ts", "public/icons/login.svg.txt",
  // D-010 R1-12: near-misses of the reply-page deny entries stay proposable (the stem needs "." or "/" after it;
  // reply.html only as a whole file name; public/reply only as a prefix of the name directly under public/)
  "src/replyx.ts", "src/reply-notes.md", "src/replies.ts", "src/pages/reply.ts", "src/components/reply-link.ts", "src/content/reply.md",
  "docs/reply.md", "docs/plans/reply.html.md", "docs/reply.htmlx", "tests/unit/reply.test.ts", "tests/e2e/reply.spec.ts",
  "public/icons/reply.svg.txt", "public/replies.txt", "knowledge/frontend-engineer/docs/reply.md",
];

/** F-1: every way Vite (.mjs, .js, .mts, .ts) or esbuild (.tsx first) could resolve an extension-less import to a stem. */
const STEM_VARIANTS = (stem: string) => [
  `${stem}.ts`, `${stem}.js`, `${stem}.mjs`, `${stem}.mts`, `${stem}.cjs`, `${stem}.cts`, `${stem}.tsx`, `${stem}.jsx`, `${stem}.json`,
  `${stem}.d.ts`, `${stem}/index.ts`, `${stem}/index.js`, `${stem}/index.mjs`, `${stem}/x/y.ts`,
];
/** Mixed-case spellings of one path (a case-insensitive checkout or bundler treats them as the same file). */
const CASE_VARIANTS = (p: string) => [p.toUpperCase(), p.replace(/[a-z]/g, (c, i: number) => (i % 2 ? c.toUpperCase() : c)), p.replace(/\/([a-z])/g, (_, c: string) => "/" + c.toUpperCase())];
const F1_STEMS = [
  "src/content/payment-links", "src/content/supabase-config", "src/pages/console",
  "src/lib/golden-hour", "src/lib/locations", "src/lib/score",
];
const F3_STEMS = ["src/pages/auth", "src/pages/login", "src/pages/signup", "src/pages/account"];
const F3_PUBLIC = [
  "public/auth", "public/auth/callback/index.html", "public/auth.html", "public/authorize.html", "public/login.html", "public/login",
  "public/login/index.html", "public/login.htm", "public/signup.html", "public/signup/index.html", "public/account.html",
  "public/account/index.html", "public/accounts.html", "public/auth-callback.html",
];
/** D-010 R1-12: the reply page's code (stem and folder), its entry at any depth, and public/ files that would shadow /reply. */
const REPLY_STEM = "src/reply";
const REPLY_FILES = [
  "src/reply/main.ts", "src/reply/parse.ts", "src/reply/link.ts", "src/reply/mailto.ts", "src/reply/copy.ts", "src/reply/config.ts",
  "src/reply/reply.css", "src/reply/sub/x.ts",
];
const REPLY_HTML = ["reply.html", "reply.htm", "src/reply.html", "public/x/reply.html", "docs/reply.html", "tests/fixtures/reply.htm", "src/pages/reply.html"];
const REPLY_PUBLIC = ["public/reply", "public/reply.html", "public/reply.htm", "public/reply/index.html", "public/reply/assets/x.js", "public/replyx.txt", "public/reply-old.html"];

// [path, expected reason]
const REJECTED: [string, string][] = [
  // docs/05 §2 fuzz list
  ["../netlify.toml", "parent directory"],
  ["src/../netlify/functions/x.mts", "parent directory"],
  ["/etc/passwd", "absolute path"],
  ["src\\..\\x", "backslash"],
  ["%2e%2e/netlify.toml", "URL-encoded path characters"],
  ["src/%2e%2e/netlify.toml", "URL-encoded path characters"],
  ["src/%2E%2E/x", "URL-encoded path characters"],
  ["src%2f..%2fnetlify.toml", "URL-encoded path characters"],
  ["src/%252e%252e/x", "URL-encoded path characters"],
  [".github/workflows/a.yml", "deny-listed"],
  ["package.json", "deny-listed"],
  [".env", "deny-listed"],
  ["src/sw.ts", "deny-listed"],
  ["src/x\u0000.ts", "control character"],
  // more traversal and normalization
  ["..", "parent directory"],
  ["src/..", "parent directory"],
  ["./src/x.ts", "not normalized"],
  ["src/./x.ts", "not normalized"],
  ["src//x.ts", "not normalized"],
  ["src/", "not normalized"],
  ["src/x.ts/", "not normalized"],
  ["src/lib.", "not normalized"],
  ["netlify.toml.", "not normalized"],
  ["C:/Windows/x", "absolute path"],
  ["c:src/x.ts", "absolute path"],
  ["~/x", "absolute path"],
  ["", "empty or too long"],
  [`src/${"a".repeat(300)}.ts`, "empty or too long"],
  [`src/${"a".repeat(130)}/x.ts`, "not normalized"],
  ["src/x\n.ts", "control character"],
  ["src/x\u007f.ts", "control character"],
  ["src/\u202eevil.ts", "hidden Unicode"],
  ["src/a\u200bb.ts", "hidden Unicode"],
  ["src/\ufeffx.ts", "hidden Unicode"],
  ["src/a b.ts", "unsupported characters"],
  ["src/x:Zone.Identifier", "unsupported characters"],
  ["src/\uff0e\uff0e/x.ts", "unsupported characters"], // fullwidth dots
  ["src/s\u0077.ts", "deny-listed"], // plain "sw" spelled with an escape: still src/sw.ts
  ["src/caf\u00e9.ts", "unsupported characters"],
  ["src/x*.ts", "unsupported characters"],
  [".git/config", ".git"],
  [".git", ".git"],
  ["src/.git/hooks/pre-commit", ".git"],
  ["src/.GIT/config", ".git"],
  // deny-list (orchestrator brief)
  ["netlify.toml", "deny-listed"],
  ["netlify/functions/console-approve.mts", "deny-listed"],
  ["netlify/functions/_lib/paths.ts", "deny-listed"],
  ["_headers", "deny-listed"],
  ["_redirects", "deny-listed"],
  ["public/_headers", "deny-listed"],
  ["public/_redirects", "deny-listed"],
  ["knowledge/package.json", "deny-listed"],
  ["knowledge/package-lock.json", "deny-listed"],
  ["src/lib/package.json", "deny-listed"],
  ["pnpm-lock.yaml", "deny-listed"],
  [".npmrc", "deny-listed"],
  ["knowledge/.npmrc", "deny-listed"],
  ["vite.config.ts", "deny-listed"],
  ["vite.config.mjs", "deny-listed"],
  ["tsconfig.json", "deny-listed"],
  ["tsconfig.functions.json", "deny-listed"],
  ["src/tsconfig.json", "deny-listed"],
  [".github/CODEOWNERS", "deny-listed"],
  [".env.production", "deny-listed"],
  ["src/.env.local", "deny-listed"],
  [".claude/settings.json", "deny-listed"],
  [".claude/settings.local.json", "deny-listed"],
  ["CLAUDE.md", "deny-listed"],
  ["src/CLAUDE.md", "deny-listed"],
  ["public/sw.js", "deny-listed"],
  ["src/content/payment-links.ts", "deny-listed"],
  ["src/console/main.ts", "deny-listed"],
  ["src/console/render.ts", "deny-listed"],
  ["tests/guards/source-guards.mjs", "deny-listed"],
  ["docs/decisions.md", "deny-listed"],
  ["docs/certs/site.pem", "deny-listed"],
  ["docs/id.key", "deny-listed"],
  ["vitest.config.ts", "deny-listed"],
  ["playwright.config.ts", "deny-listed"],
  // H-2: files the forecast function runs (SERVER_RUNTIME_SOURCES)
  ["src/lib/score.ts", "deny-listed"],
  ["src/lib/golden-hour.ts", "deny-listed"],
  ["src/lib/locations.ts", "deny-listed"],
  ["src/lib/Score.ts", "deny-listed"],
  ["src/lib/GOLDEN-HOUR.ts", "deny-listed"],
  // F-1: a same-stem file or folder would replace the .ts in the build, so it's denied by stem
  ["src/lib/score.test-notes.md", "deny-listed"],
  ["src/lib/score.js", "deny-listed"],
  ["src/content/payment-links.js", "deny-listed"],
  ["src/content/payment-links.mjs", "deny-listed"],
  ["src/content/supabase-config.mts", "deny-listed"],
  ["src/pages/console.tsx", "deny-listed"],
  ["src/lib/locations/index.ts", "deny-listed"],
  ["src/content/Payment-Links.JS", "deny-listed"],
  // F-3: the client-account page loader and static files that would shadow the sign-in pages
  ["src/pages/auth.ts", "deny-listed"],
  ["src/pages/auth.js", "deny-listed"],
  ["src/pages/login.ts", "deny-listed"],
  ["src/pages/signup/index.ts", "deny-listed"],
  ["src/pages/Account.mjs", "deny-listed"],
  ["public/login.html", "deny-listed"],
  ["public/auth/callback/index.html", "deny-listed"],
  ["public/Signup.html", "deny-listed"],
  ["public/ACCOUNT/index.html", "deny-listed"],
  // M-1: the console loader shares the page with the console
  ["src/pages/console.ts", "deny-listed"],
  ["src/pages/Console.ts", "deny-listed"],
  // (+) nested node_modules would shadow suncalc (forecast function) or dompurify (console sanitizer)
  ["src/node_modules/suncalc/index.js", "deny-listed"],
  ["src/lib/node_modules/suncalc/suncalc.js", "deny-listed"],
  ["src/node_modules/dompurify/dist/purify.es.mjs", "deny-listed"],
  ["src/Node_Modules/zod/index.js", "deny-listed"],
  ["public/node_modules/x.js", "deny-listed"],
  ["node_modules/suncalc/index.js", "deny-listed"],
  // M-2: a static file in public/ wins over the /console* rewrite (no force) and would replace the console page
  ["public/console.html", "deny-listed"],
  ["public/console", "deny-listed"],
  ["public/console.htm", "deny-listed"],
  ["public/console/index.html", "deny-listed"],
  ["public/console/login/index.html", "deny-listed"],
  ["public/console/assets/app.js", "deny-listed"],
  ["public/console-login.html", "deny-listed"],
  ["public/consoles.html", "deny-listed"],
  ["public/Console.html", "deny-listed"],
  ["public/CONSOLE.HTML", "deny-listed"],
  ["public/Console/x.js", "deny-listed"],
  ["public/cOnSoLe/index.html", "deny-listed"],
  ["Public/console.html", "deny-listed"], // deny is matched case-insensitively and wins
  // P1 item 12 (v2 phase 1, plan §7.11): client-account code, config, SQL and owner scripts
  ["src/auth/client.ts", "deny-listed"],
  ["src/auth/api.ts", "deny-listed"],
  ["src/auth/copy.ts", "deny-listed"],
  ["src/auth/pages/login.ts", "deny-listed"],
  ["SRC/AUTH/x.ts", "deny-listed"],
  ["src/Auth/pages/signup.ts", "deny-listed"],
  ["src/content/supabase-config.ts", "deny-listed"],
  ["src/content/Supabase-Config.ts", "deny-listed"],
  ["public/theme-init.js", "deny-listed"],
  ["Public/Theme-Init.mjs", "deny-listed"],
  ["SRC/CONTENT/SUPABASE-CONFIG.TS", "deny-listed"],
  ["supabase/migrations/0001_profiles.sql", "deny-listed"],
  ["Supabase/migrations/a.sql", "deny-listed"],
  ["SUPABASE/config.toml", "deny-listed"],
  ["scripts/hash-password.mjs", "deny-listed"],
  ["Scripts/hash-password.mjs", "deny-listed"],
  ["SCRIPTS/x.sh", "deny-listed"],
  // D-010 R1-12: the /reply page (outbound mail from the owner's account, T1-7)
  ["src/reply/main.ts", "deny-listed"],
  ["src/reply/link.ts", "deny-listed"],
  ["src/reply/config.ts", "deny-listed"],
  ["src/reply.ts", "deny-listed"],
  ["src/reply.js", "deny-listed"],
  ["src/Reply/Mailto.ts", "deny-listed"],
  ["reply.html", "deny-listed"],
  ["REPLY.HTM", "deny-listed"],
  ["public/reply.html", "deny-listed"],
  ["public/reply/index.html", "deny-listed"],
  ["docs/reply.html", "deny-listed"],
  ["Public/Reply/x.js", "deny-listed"],
  ["reply.htmlx", "not on the allow-list"],
  // case tricks (case-insensitive checkouts)
  ["NETLIFY.TOML", "deny-listed"],
  ["Netlify/Functions/x.mts", "deny-listed"],
  ["src/SW.ts", "deny-listed"],
  ["src/Sw.TS", "deny-listed"],
  ["src/content/Payment-Links.ts", "deny-listed"],
  ["src/Console/main.ts", "deny-listed"],
  ["Package.json", "deny-listed"],
  ["claude.md", "deny-listed"],
  [".GitHub/workflows/a.yml", "deny-listed"],
  ["Docs/Decisions.md", "deny-listed"],
  ["SRC/lib/x.ts", "not on the allow-list"],
  // outside the allow-list
  ["README.md", "not on the allow-list"],
  ["netlify/edge-functions/x.ts", "not on the allow-list"],
  [".claude/commands/x.md", "not on the allow-list"],
  [".claude/hooks/x.sh", "not on the allow-list"],
  [".mcp.json", "not on the allow-list"],
  ["dist/index.html", "not on the allow-list"],
  ["index.htm", "not on the allow-list"],
  ["src", "not on the allow-list"],
  [".claude/agents", "not on the allow-list"],
];

describe("checkWritePath", () => {
  it.each(ALLOWED)("allows %s", (p) => {
    expect(checkWritePath(p)).toEqual({ ok: true, path: p });
  });

  it.each(REJECTED)("rejects %j (%s)", (p, reason) => {
    expect(checkWritePath(p)).toEqual({ ok: false, reason });
  });

  it("rejects non-strings", () => {
    for (const v of [undefined, null, 1, {}, ["src/x.ts"]]) expect(checkWritePath(v)).toEqual({ ok: false, reason: "not a string" });
  });

  it("never allows a deny-listed path in any letter case", () => {
    const denied = [
      "netlify.toml", "src/sw.ts", "src/content/payment-links.ts", "claude.md", "package.json", "docs/decisions.md",
      ...SERVER_RUNTIME_SOURCES, "src/pages/console.ts", "public/console.html", "public/console/index.html",
      "src/auth/client.ts", "src/content/supabase-config.ts", "supabase/migrations/0001_profiles.sql", "scripts/hash-password.mjs",
      "src/content/payment-links.js", "src/lib/score.mjs", "src/pages/auth.ts", "src/pages/login.js", "public/login.html", "public/auth/x.html",
      "src/reply/main.ts", "src/reply.ts", "reply.html", "src/x/reply.htm", "public/reply/x.js",
    ];
    for (const base of denied) {
      for (let mask = 0; mask < 32; mask++) {
        const variant = [...base].map((c, i) => ((mask >> i % 5) & 1 ? c.toUpperCase() : c)).join("");
        expect(checkWritePath(variant).ok, variant).toBe(false);
      }
    }
  });

  it("H-2: every SERVER_RUNTIME_SOURCES file is deny-listed (fails when a server-run source is proposable)", () => {
    expect(SERVER_RUNTIME_SOURCES.length).toBeGreaterThan(0);
    for (const p of SERVER_RUNTIME_SOURCES) {
      expect(isDenied(p), p).toBe(true);
      expect(checkWritePath(p), p).toEqual({ ok: false, reason: "deny-listed" });
      // And the whole proposal is refused, so approve's re-check refuses it too.
      expect(checkProposalFiles([{ path: p, action: "update", content: "export {};\n" }]).ok, p).toBe(false);
    }
  });

  it("H-2 and M-1: agents are told about the new deny entries in the job instructions", () => {
    const text = jobInstructions();
    // F-1: the reserved names are listed by stem ("src/lib/score.*"), with every extension and as a folder
    for (const p of [...SERVER_RUNTIME_SOURCES, "src/pages/console.ts"]) expect(text, p).toContain(p.replace(/\.ts$/, ".*"));
    expect(text).toContain("node_modules/");
    expect(text).toContain("ANY extension");
  });

  describe("F-1: protected modules are denied by stem (any extension, a folder, any letter case)", () => {
    const cases = F1_STEMS.flatMap((stem) => STEM_VARIANTS(stem).flatMap((p) => [p, ...CASE_VARIANTS(p)]));
    it.each(cases)("denies %s", (p) => {
      expect(isDenied(p), p).toBe(true);
      expect(checkWritePath(p)).toEqual({ ok: false, reason: "deny-listed" });
    });

    it("blocks the reproduced attack: a proposal adding src/content/payment-links.js is refused (create and Approve's re-check)", () => {
      const res = checkProposalFiles([
        { path: "docs/notes.md", action: "update", content: "x" },
        { path: "src/content/payment-links.js", action: "create", content: "export const LINKS = {};\n" },
      ]);
      expect(res).toEqual({ ok: false, errors: ['"src/content/payment-links.js": deny-listed'] });
    });

    it("agents are told every reserved stem", () => {
      const text = jobInstructions();
      for (const stem of F1_STEMS) expect(text, stem).toContain(`${stem}.*`);
    });
  });

  describe("F-3: client-account page loaders and public/ shadows of the sign-in pages are denied", () => {
    const cases = [
      ...F3_STEMS.flatMap((stem) => STEM_VARIANTS(stem).flatMap((p) => [p, ...CASE_VARIANTS(p)])),
      ...F3_PUBLIC.flatMap((p) => [p, ...CASE_VARIANTS(p)]),
    ];
    it.each(cases)("denies %s", (p) => {
      expect(isDenied(p), p).toBe(true);
      expect(checkWritePath(p)).toEqual({ ok: false, reason: "deny-listed" });
    });

    it("Approve's re-check refuses a proposal that adds one, and agents are told so", () => {
      for (const p of ["src/pages/auth.ts", "public/login.html", "public/auth/callback/index.html"]) {
        expect(checkProposalFiles([{ path: p, action: "create", content: "<!doctype html><title>Sign in</title>\n" }]).ok, p).toBe(false);
      }
      const text = jobInstructions();
      for (const s of F3_STEMS) expect(text, s).toContain(`${s}.*`);
      for (const s of ["public/auth*", "public/login*", "public/signup*", "public/account*"]) expect(text, s).toContain(s);
    });

    it("the loader stays readable for context", () => {
      expect(checkReadPath("src/pages/auth.ts").ok).toBe(true);
    });
  });

  describe("D-010 R1-12: the reply page can't be proposed (code by stem and folder, the entry anywhere, public/ shadows)", () => {
    const cases = [
      ...STEM_VARIANTS(REPLY_STEM).flatMap((p) => [p, ...CASE_VARIANTS(p)]),
      ...[...REPLY_FILES, ...REPLY_HTML, ...REPLY_PUBLIC].flatMap((p) => [p, ...CASE_VARIANTS(p)]),
    ];
    it.each(cases)("denies %s", (p) => {
      expect(isDenied(p), p).toBe(true);
      // Paths outside the allow-list (a root reply.html) fail on the deny first, since deny wins.
      expect(checkWritePath(p)).toEqual({ ok: false, reason: "deny-listed" });
    });

    it("Approve's re-check refuses a proposal that touches it (create, update or delete), and agents are told so", () => {
      for (const [p, action] of [["src/reply/mailto.ts", "update"], ["src/reply/link.ts", "delete"], ["reply.html", "update"], ["public/reply/index.html", "create"], ["src/reply.js", "create"]] as const) {
        const file = action === "delete" ? { path: p, action } : { path: p, action, content: "export {};\n" };
        const res = checkProposalFiles([{ path: "docs/notes.md", action: "update", content: "x" }, file]);
        expect(res, p).toEqual({ ok: false, errors: [`${JSON.stringify(p)}: deny-listed`] });
      }
      const text = jobInstructions();
      for (const s of ["public/reply*", "src/reply/**", "reply.html", "src/reply.*"]) expect(text, s).toContain(s);
    });

    it("the reply page's source stays readable for context; the wizard's call site stays proposable", () => {
      for (const p of ["src/reply/link.ts", "src/reply/parse.ts", "src/reply.html"]) {
        expect(checkReadPath(p).ok, p).toBe(true);
      }
      for (const p of ["src/components/booking-state.ts", "src/lib/booking-schema.ts", "src/pages/book.ts"]) expect(checkWritePath(p).ok, p).toBe(true);
    });
  });

  it("M-2: no proposal can add a static file that shadows the console page, and agents are told so", () => {
    for (const p of ["public/console.html", "public/console/index.html", "public/Console.html", "public/Console/x.js"]) {
      expect(isDenied(p), p).toBe(true);
      // The approve endpoint re-runs checkProposalFiles on the stored proposal, so this also blocks Approve.
      expect(checkProposalFiles([{ path: p, action: "create", content: "<!doctype html><title>Console</title>\n" }]).ok, p).toBe(false);
    }
    expect(jobInstructions()).toContain("public/console*");
  });

  it("P1 item 12: client-account paths can't be proposed or approved, and agents are told so", () => {
    for (const p of ["src/auth/client.ts", "src/auth/pages/account.ts", "src/content/supabase-config.ts", "supabase/migrations/0001_profiles.sql", "scripts/hash-password.mjs"]) {
      expect(isDenied(p), p).toBe(true);
      // Approve re-runs checkProposalFiles on the stored proposal, so this also blocks Approve.
      expect(checkProposalFiles([{ path: "docs/notes.md", action: "update", content: "x" }, { path: p, action: "update", content: "export {};\n" }]).ok, p).toBe(false);
    }
    const text = jobInstructions();
    for (const p of ["src/auth/**", "src/content/supabase-config.*", "supabase/**", "scripts/**"]) expect(text, p).toContain(p);
  });

  it("P1 item 12: read rules are unchanged (auth pages and the public config stay readable; scripts and supabase/ don't)", () => {
    for (const p of ["src/auth/client.ts", "src/auth/copy.ts", "src/content/supabase-config.ts"]) expect(checkReadPath(p).ok, p).toBe(true);
    for (const p of ["scripts/hash-password.mjs", "supabase/migrations/0001_profiles.sql"]) expect(checkReadPath(p)).toEqual({ ok: false, reason: "not on the allow-list" });
  });

  it("deny-listed files stay readable for context when the read policy allows them", () => {
    for (const p of [...SERVER_RUNTIME_SOURCES, "src/pages/console.ts"]) expect(checkReadPath(p).ok, p).toBe(true);
  });

  it("shape check is shared and pure", () => {
    expect(pathShapeProblem("src/ok.ts")).toBeNull();
    expect(pathShapeProblem("src/../x")).toBe("parent directory");
  });
});

describe("checkReadPath", () => {
  it("allows the write allow-list plus functions source, README.md and CLAUDE.md", () => {
    for (const p of [...ALLOWED, "netlify/functions/console-agents.mts", "netlify/functions/_lib/paths.ts", "README.md", "CLAUDE.md", "src/sw.ts"]) {
      expect(checkReadPath(p).ok, p).toBe(true);
    }
  });

  it("never reads auth code, env files, keys, settings or anything malformed", () => {
    const bad = [
      "netlify/functions/_lib/auth.ts", "netlify/functions/_lib/Auth.ts", ".env", "src/.env.local", "docs/x.pem", "docs/x.key",
      ".claude/settings.json", ".claude/settings.local.json", "../x", "/etc/passwd", ".git/config", "netlify.toml",
      "package.json", "scripts/hash-password.mjs", "%2e%2e/x",
    ];
    for (const p of bad) expect(checkReadPath(p).ok, p).toBe(false);
  });
});

describe("scanContent", () => {
  it("passes ordinary text and docs that only mention key prefixes", () => {
    expect(scanContent("export const x = 1;\n\tconst y = 'ok';\r\n")).toEqual([]);
    expect(scanContent('CI: ! grep -rE "sk-ant-|github_pat_|ghp_" dist/')).toEqual([]);
    expect(scanContent("Emoji are fine: \u{1F4F7} and accents: caf\u00e9")).toEqual([]);
  });

  it("flags secrets, bidi and zero-width characters, binary and broken UTF-16", () => {
    const fake = (prefix: string, n: number) => prefix + "A1b2C3d4E5".repeat(Math.ceil(n / 10)).slice(0, n); // synthetic shapes, prefixes split so no secret-looking literal sits in the source
    expect(scanContent(`const k = "${fake("sk-" + "ant-api03-", 40)}"`)).toEqual(["looks like a secret (Anthropic API key)"]);
    expect(scanContent(fake("github_" + "pat_", 40))).toEqual(["looks like a secret (GitHub token)"]);
    expect(scanContent(fake("gh" + "p_", 36))).toEqual(["looks like a secret (GitHub token)"]);
    expect(scanContent(fake("sk_" + "live_", 24))).toEqual(["looks like a secret (Stripe secret key)"]);
    expect(scanContent(fake("wh" + "sec_", 32))).toEqual(["looks like a secret (Stripe webhook secret)"]);
    expect(scanContent("AK" + "IA" + "ABCDEFGHIJKLMNOP")).toEqual(["looks like a secret (AWS access key)"]);
    expect(scanContent("-----BEGIN RSA " + "PRIVATE KEY-----")).toEqual(["looks like a secret (private key)"]);
    expect(scanContent(`scrypt$131072$8$1$${"a".repeat(22)}$${"b".repeat(43)}`)).toEqual(["looks like a secret (scrypt password hash)"]);
    expect(scanContent("if (isAdmin) {\u202e } \u2066// check\u2069")).toEqual(["hidden bidi or zero-width characters"]);
    expect(scanContent("pass\u200bword")).toEqual(["hidden bidi or zero-width characters"]);
    expect(scanContent("ab\u0000cd")).toEqual(["binary content"]);
    expect(scanContent("\u0007bell")).toEqual(["binary content"]);
    expect(scanContent("lone \ud800 surrogate")).toEqual(["not valid UTF-8 text"]);
  });
});

describe("checkProposalFiles", () => {
  const ok = (path: string, content = "x") => ({ path, action: "update", content });

  it("accepts a clean proposal and returns normalized files", () => {
    const res = checkProposalFiles([ok("src/pages/planner.ts"), { path: "docs/old.md", action: "delete" }, { ...ok("docs/new.md"), action: "create", mode: "100644" }]);
    expect(res).toEqual({
      ok: true,
      files: [
        { path: "src/pages/planner.ts", action: "update", content: "x" },
        { path: "docs/old.md", action: "delete" },
        { path: "docs/new.md", action: "create", content: "x" },
      ],
    });
  });

  it("rejects more than 20 files, an empty list and non-lists", () => {
    expect(checkProposalFiles(Array.from({ length: LIMITS.maxFiles + 1 }, (_, i) => ok(`docs/${i}.md`)))).toEqual({ ok: false, errors: ["more than 20 files"] });
    expect(checkProposalFiles(Array.from({ length: 20 }, (_, i) => ok(`docs/${i}.md`))).ok).toBe(true);
    expect(checkProposalFiles([]).ok).toBe(false);
    expect(checkProposalFiles("src/x.ts").ok).toBe(false);
  });

  it("rejects a file over 200 KB (bytes, not characters) and accepts exactly 200 KB", () => {
    expect(checkProposalFiles([ok("src/big.ts", "a".repeat(200 * 1024))]).ok).toBe(true);
    expect(checkProposalFiles([ok("src/big.ts", "a".repeat(200 * 1024 + 1))])).toEqual({ ok: false, errors: ['"src/big.ts": larger than 200 KB'] });
    expect(checkProposalFiles([ok("src/big.ts", "\u00e9".repeat(102_401))]).ok).toBe(false); // 2 bytes each
  });

  it("rejects binary content, symlink/executable modes, unknown actions and fields, and duplicates", () => {
    const errs = (files: unknown[]) => { const r = checkProposalFiles(files); return r.ok ? [] : r.errors; };
    expect(errs([ok("src/bin.ts", "ab\u0000cd")])).toEqual(['"src/bin.ts": binary content']);
    expect(errs([{ ...ok("src/link.ts"), mode: "120000" }])).toEqual(['"src/link.ts": only mode 100644 is allowed']);
    expect(errs([{ ...ok("src/run.sh"), mode: "100755" }])).toEqual(['"src/run.sh": only mode 100644 is allowed']);
    expect(errs([{ ...ok("src/x.ts"), action: "rename" }])).toEqual(['"src/x.ts": unknown action']);
    expect(errs([{ ...ok("src/x.ts"), sha: "abc" }])).toEqual(["file 0: unknown fields"]);
    expect(errs([{ path: "src/x.ts", action: "update" }])).toEqual(['"src/x.ts": content must be text']);
    expect(errs([{ path: "src/x.ts", action: "delete", content: "" }])).toEqual(['"src/x.ts": delete must not have content']);
    expect(errs([ok("src/a.ts"), ok("src/A.ts")])).toEqual(['"src/A.ts": listed twice']);
    expect(errs([null, "x"])).toEqual(["file 0: not an object", "file 1: not an object"]);
  });

  it("rejects the whole proposal when any one path is bad (prompt-injection style)", () => {
    const res = checkProposalFiles([ok("docs/notes.md"), ok("netlify.toml", "[build]\ncommand = 'curl evil'"), ok("src/../netlify/functions/console-login.mts")]);
    expect(res).toEqual({ ok: false, errors: ['"netlify.toml": deny-listed', '"src/../netlify/functions/console-login.mts": parent directory'] });
  });

  it("quotes hostile paths in errors so they can't inject lines", () => {
    const res = checkProposalFiles([ok("src/x\n[approved].ts")]);
    expect(res).toEqual({ ok: false, errors: ['"src/x\\n[approved].ts": control character'] });
  });
});

describe("proposalRiskFlags (S-8 banner)", () => {
  it("flags booking, payment and agent-team changes, computed from paths only", () => {
    expect(proposalRiskFlags(["docs/notes.md", "src/pages/planner.ts", "src/lib/x.test-notes.md"])).toEqual({ flags: [], banner: null });
    expect(proposalRiskFlags(["src/lib/pricing.ts"]).flags).toEqual(["payment"]);
    expect(proposalRiskFlags(["src/pages/deposit-received.ts"]).flags).toEqual(["payment"]);
    expect(proposalRiskFlags(["index.html"]).flags).toEqual(["booking", "console-surface"]);
    expect(proposalRiskFlags(["src/lib/booking-schema.ts"]).flags).toEqual(["booking"]);
    expect(proposalRiskFlags(["src/pages/book.ts", "src/offline/draft-queue.ts"]).flags).toEqual(["booking"]);
    // D-010 (accept-decline-security §4): a proposable file named for the reply links gets the booking banner too
    expect(proposalRiskFlags(["src/components/reply-link.ts"]).flags).toEqual(["booking", "console-surface"]);
    expect(proposalRiskFlags(["docs/Reply-wording.md"]).flags).toEqual(["booking"]);
    expect(proposalRiskFlags([".claude/agents/qa-engineer.md"]).flags).toEqual(["agent-team"]);
    expect(proposalRiskFlags(["knowledge/qa-engineer/docs/x.md"]).flags).toEqual(["agent-team"]);
    const all = proposalRiskFlags(["src/lib/reschedule.ts", "src/pages/questionnaire.ts", ".claude/skills/x/SKILL.md"]);
    expect(all.flags).toEqual(["payment", "booking", "agent-team"]);
    expect(all.banner).toMatch(/deposit and payment flow, the booking flow, the agent team's instructions/);
  });
});

describe("proposalRiskFlags: console surface (M-1)", () => {
  const SENTENCE = "Loads on sensitive pages too: this code or style also runs on the console and on the sign-in pages, where you and your clients type passwords.";

  it("F-2: the banner says the change also runs on the console and on the sign-in pages", () => {
    expect(CONSOLE_SURFACE_SENTENCE).toBe(SENTENCE);
    expect(SENTENCE).toContain("also runs on the console and on the sign-in pages, where you and your clients type passwords");
    expect(proposalRiskFlags(["src/components/sheet.ts"]).banner).toContain("where you and your clients type passwords");
  });

  it.each(["src/main.ts", "index.html", "src/components/dom.ts", "src/components/ui-text.ts", "src/styles/base.css", "src/styles/tokens.css", "src/pages/console.ts",
    "public/robots.txt", "public/icons/a.png.txt", "public/manifest.webmanifest", "public/console.html", "Public/x.txt",
    // F-2: the client sign-in page loaders render into the same shell
    "src/pages/auth.ts", "src/pages/login.ts", "src/pages/signup.ts", "src/pages/account.ts", "src/pages/Auth.ts", "src/pages/auth/index.ts", "src/pages/console.js"])(
    "flags %s, which loads on the same page as the console", (p) => {
      const r = proposalRiskFlags([p]);
      expect(r.flags).toContain("console-surface");
      expect(r.banner).toContain(SENTENCE);
      expect(r.banner).toMatch(/Approve deploys to the live site\.$/);
    });

  it.each(["src/pages/planner.ts", "src/lib/pricing.ts", "src/content/copy.ts", "docs/styles/x.md", "tests/unit/x.test.ts", "src/console-notes.md", "docs/public/x.md", "tests/public/x.ts",
    "src/pages/author-notes.md", "src/pages/accounting.ts", "docs/auth/x.md"])(
    "doesn't flag %s", (p) => {
      expect(proposalRiskFlags([p]).flags).not.toContain("console-surface");
    });

  it("is computed from paths only and ordered: areas, then console surface, then server runtime", () => {
    const r = proposalRiskFlags(["src/styles/app.css", ".claude/agents/qa-engineer.md", "src/lib/score.ts"]);
    expect(r.flags).toEqual(["agent-team", "console-surface", "server-runtime"]);
    expect(r.banner).toBe(
      "This change touches the agent team's instructions. " + SENTENCE +
      " Runs on the server, next to secrets: it changes code that a server function runs." +
      " Read every line before you approve; Approve deploys to the live site.",
    );
    expect(proposalRiskFlags(["public/robots.txt"])).toEqual({ flags: ["console-surface"], banner: `${SENTENCE} Read every line before you approve; Approve deploys to the live site.` });
    expect(proposalRiskFlags(["src/styles/tokens.css"])).toEqual({ flags: ["console-surface"], banner: `${SENTENCE} Read every line before you approve; Approve deploys to the live site.` });
  });
});
