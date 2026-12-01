# Security review: PhotobookingTeam v1 (Wave 4)

Reviewer: Bastian (`security-expert`) · 2026-12-01 · Tree: branch `claude/keen-mayer-0yzqh8`, HEAD `4f0b4b2`. **Re-reviewed 2026-12-01 at HEAD `b9f570d`: the current verdict is in the Re-review section below.**

## Round 2 confirmation (2026-12-01, HEAD `28a31de`): APPROVE WITH NOTES

**This replaces the BLOCK below.** The Agent Console may be turned on (`CLAUDE_DAILY_TOKEN_BUDGET` > 0) once the owner has done the "Do these now" list in `docs/runbook.md`.

| Fix | Commit | Confirmed |
|---|---|---|
| H-3 confine plugin | `f190b4c` | `vite.config.ts` matches the tested snippet, plus `apply: "build"`. **Build-only is acceptable.** The secrets are only in the Netlify `vite build`. Vitest and the dev server produce no `dist/` and run without secrets. `vite.config.ts` is deny-listed. On HEAD, all 7 vectors fail the full `npm run build` (TS `?raw`, `?url` and `?url&inline` with an absolute path; `?url` with a relative path; CSS `url()`; `index.html` `<link>` and `<img>`). The clean tree builds. |
| H-3 dist guards | `28a31de` | A second, independent layer. With the plugin removed, `guard:dist` fails on the extension-less `?url` file, the base64 `?url&inline` data URL and the `?raw` text (`dist-file-set`, `dist-secrets`, `dist-env`, `dist-env-dump`, `dist-data-urls`). `vite-confine-to-repo` fails when the plugin is missing. |
| M-2 | `d3dcd92` | `public/console/index.html`, `public/console.html`, `public/Console.html`, `public/CONSOLE/x.js` and `public/console.htm` are rejected. Every `public/` file now gets the `console-surface` banner. |
| L-5 | `28a31de` | `netlify-import-extensions` guard. The function diff changes import specifiers only. |
| L-6, L-7 | `28a31de` | The `checkout` and `setup-node` SHAs match `git ls-remote` for `v4.4.0`. `main` runs are no longer cancelled. |
| ADR-008 round 2 | `0f7f8da` | Reviewed for consistency with H-3 and M-2. |

**Notes that remain:**
- Env-var scopes on the Free plan are still unverified (`netlify-engineer`).
- The M-1 residual stays accepted until the v1.1 `console.html` entry.
- L-4 and I-1 to I-3 are unchanged.
- Every diff still needs reading before Approve.

## Re-review (2026-12-01, HEAD `b9f570d`)

Commits reviewed: `2cdaec1` (H-1), `50e3ba9` (H-2, M-1, N-1, L-2, L-3), `e9486a9` (ADR-008, API 1.2.0), `b9f570d` (guards, real CSP in E2E, Zod jitless, `docs/ci/test.yml`).

### Current verdict: BLOCK (Agent Console only)

**The public site may go live now with `CLAUDE_DAILY_TOKEN_BUDGET=0`.** Booking, Netlify Forms, Stripe Payment Links, the PWA and the forecast are unaffected by the new finding. **Keep the console off (budget 0) until H-3 is fixed.**

H-2 is closed. H-1 is closed for the vector it named: Vitest no longer runs in the build. **The goal behind H-1 is still not met.** That goal was that no approved proposal can expose the build's secrets. H-3 below gets there with no code execution at all. A two-line change to an allow-listed file makes Vite copy the build machine's environment variables into `dist/` and publish them. I proved this on the real tree: typecheck, `guard:src` 20/20, `vite build` and `guard:dist` 8/8 all pass, and the env dump is served at `/assets/environ-<hash>`. I missed this vector in the first review. The fix is one small human commit to `vite.config.ts` (tested, below) plus two guard changes. When the fix is merged and the gate is green, the verdict becomes **APPROVE WITH NOTES**. No further review round is needed unless the fix differs from the one below.

### Status of the original findings

| ID | Status | Evidence |
|---|---|---|
| **H-1** | **Closed (Vitest vector)**; the goal remains open via H-3 | `package.json:18`: `build` = typecheck → `guard:src` → `vite build` → `guard:dist`. `guard:src` executes only deny-listed code: `tests/guards/lib.mjs:364-367` `loadPathPolicy` transpiles and imports `netlify/functions/_lib/paths.ts`, which is deny-listed. Typecheck doesn't execute code. |
| **H-2** | **Closed** | `paths.ts:35` denies `src/lib/(golden-hour|locations|score).ts`, matched on the lower-cased path. I checked case variants (`src/lib/Score.ts`, `SRC/LIB/SCORE.TS`): rejected. `source-guards.mjs` `server-runtime-denied` walks the real runtime import closure of `netlify/functions/*.mts` and fails on any `src/` file that isn't denied. **My `.constructor` bypass, re-run** against the new scanners (`lib.mjs` `scanBannedTokens` + `scanDangerousStrings`): the original, the folded `["con"+"structor"]`, the escaped `"\x63onstructor"` and `Reflect.get(f, "constructor")` are all **caught**. Keys built at run time (`["con","structor"].join("")`, `"rotcurtsnoc".split("").reverse().join("")`) still pass. **This is acceptable.** The scanner is defense in depth. The control is the deny-list plus the import-closure guard, which together keep every function-run `src/` file off the proposal path. Extension shadows (`src/lib/score.js`, `.tsx`, `.mts`, `score/index.ts`) are allow-listed but inert: every function import names the exact `.ts` file (`forecast.mts:16-18`, `_lib/open-meteo.ts:4-6`), and esbuild uses an exact match first. See L-5. |
| **N-1** (Quinn) | **Confirmed real; fix correct** | A nested `node_modules/` is resolved before the root one by Node, esbuild and Vite. `src/node_modules/suncalc/` would replace `suncalc` inside the forecast function, and `src/node_modules/dompurify/` would replace the console's sanitizer. Fix: `paths.ts:41` `/(^|\/)node_modules\//`, matched lower-cased. I probed `src/node_modules/…`, `src/lib/node_modules/…/package.json`, `node_modules/…` and `src/NODE_MODULES/…`: all rejected. Tests: `tests/functions/paths.test.ts:108-114`. A symlink to a real `node_modules` is impossible because proposals allow mode `100644` only. |
| **M-1** | **Fixed as designed; residual accepted for v1** (ruling below) | `paths.ts:37` denies `src/pages/console.ts`, and the `console-loader-denied` guard checks it. The `console_surface` banner (`paths.ts:230`) covers `index.html`, `src/main.ts`, `src/components/**` and `src/styles/**`. |
| L-1 | **Closed** | `tests/e2e/helpers.ts:18-64` reads the CSP from `netlify.toml`, applies it to `vite preview`, and fails on any `securitypolicyviolation`. E2E: 252/252. `src/zod-setup.ts` (jitless) removes Zod's `new Function` probe. |
| L-2 | **Closed** | `_lib/jobs.ts:386`: the lease is renewed after `recordUsage` and before tools run. A `LeaseLost` error stops tools. |
| L-3 | **Closed** | `_lib/claude.ts:52-54`: the comment is now correct (Haiku 5.5 has no server-side fallback). |
| L-4, I-1…I-3 | Unchanged | Not in this round's scope. Still notes. |

I re-ran the security suites (`paths`, `proposals`, `jobs`, `guards`: 281/281 pass) and my knowledge examples (3/3).

### New findings

| ID | Severity | Where | Problem | Fix | Owner |
|---|---|---|---|---|---|
| **H-3** | **High (blocking for the console)** | `vite.config.ts` (no restriction on what the bundle may read); `tests/guards/dist-guards.mjs:31` (scans only known extensions); any allow-listed `src/**` file, `src/styles/**` or `index.html` | **Vite reads any file named by an import, a CSS `url()` or an `index.html` asset link, including files outside the repo, and publishes it in `dist/`.** On Linux, `/proc/self/environ` holds the build process's environment variables. Proof on this tree (scratch copy, synthetic key `ANTHROPIC_API_KEY=sk-ant-api03-SYNTHETIC…` in env): adding `import p from "/proc/self/environ?url"; void p;` to `src/pages/home.ts` passed typecheck, `guard:src` 20/20, `vite build` and `guard:dist` 8/8. It produced `dist/assets/environ-<hash>`, which contains the whole environment in plain text. The guard missed it because the file has no extension, so `dist-guards.mjs:31` never reads it. `?url&inline` puts the same file into the JS as a **base64** data URL, which no text grep can see. `?raw` (plain text inside the JS) *is* caught by `dist-env`. Relative paths (`../../../../proc/self/environ?url`), a CSS `url(...)` and an `index.html` `<link>`/`<img>` with a relative path work too. **Impact:** every secret the build can see is published on the live site. That includes `GITHUB_TOKEN`, which can write any file on `main`, including `netlify/functions/**`, so the deny-list stops mattering. Env-var scopes on the Free plan are still unverified (H-1). If secrets can be kept out of the Builds scope, only build-scoped variables leak. Netlify's own secret scanning of build output might catch the plain-text form; I couldn't verify that (docs.netlify.com isn't reachable from this session), and it likely wouldn't catch base64. | **1 (required, human commit, `frontend-engineer`):** a Vite plugin in `vite.config.ts` that fails the build when any module or emitted asset comes from outside `src/`, `public/`, `index.html` or `node_modules/` (snippet below). On a scratch copy, it failed the build for all 7 vectors I tried, and the clean tree still built. **2 (required, human commit, `qa-engineer`):** `dist-guards`: scan **every** file in `dist/` whatever its extension, decode `data:…;base64,` payloads before scanning, and fail on any file outside the expected set (`index.html`, `sw.js`, the manifest, `icons/**`, and `assets/*.{js,css,png,svg,webp,woff2}`). Add a `source-guards` rule that the confine plugin is present in `vite.config.ts`. Add a regression test: a fixture build that imports `/proc/self/environ?url` must fail. **3 (`netlify-engineer` / owner):** in the Netlify UI, check whether a variable's scope can exclude **Builds** on the Free plan. If it can, set every secret to Functions only. **4:** the ADR-008 consequence "a fooled agent plus a missed diff line can't leak a secret" (`docs/adr/008-build-as-gate.md:95`) is wrong until 1 and 2 land. `software-architect` should amend it. | `frontend-engineer`, `qa-engineer`, `netlify-engineer`, `software-architect` |
| **M-2** | Medium | `paths.ts:13-14` (`public/` is allow-listed); `netlify.toml:45` (`/console*` rewrite without `force`) | **A static file can replace the console page.** The rewrite has no `force`, and as `netlify.toml:18` says, "a real file always wins". So a proposal that adds `public/console/index.html` (or `public/console.html`) would be served instead of the real console. It would get **no** `console_surface` banner. A fake login page on our own origin could capture the console password and send it away by top-level navigation, which CSP doesn't restrict. That password is also the Approve step-up password. *Shadowing for `/console/` follows Netlify's documented rule. Whether `/console` (no slash) also picks up `console.html` I couldn't test here (no `netlify-cli`, docs unreachable).* | Add `/^public\/console/` to `WRITE_DENY`; nothing legitimate lives there. Also add `/^public\//` to `CONSOLE_SURFACE`, so the banner still fires if the deny is ever lifted. Ship it in the same human commit as other `paths.ts` work. Test: `public/console/index.html`, `public/Console.html` and `public/console.html` are rejected. Required before the console is turned on. | `agent-console-engineer` (human commit), `qa-engineer` |
| L-5 | Low | `tests/guards/lib.mjs:307,336` (`candidates`) | The import-closure guard models `.ts`, `.mts`, `/index.ts` and `.js→.ts`, but not esbuild's default order for extension-less imports (`.tsx` before `.ts`). Today every function import names the exact `.ts` file, so nothing is open. A future human commit that drops the extension would let a proposed `src/lib/score.tsx` shadow the denied `score.ts`. | A `source-guards` rule: every relative import in `netlify/**` names an explicit `.ts`/`.mts` file. | `qa-engineer` |
| L-6 | Low | `docs/ci/test.yml:30,34` | `actions/checkout@v4` and `actions/setup-node@v4` aren't pinned (the file marks this as a TODO). | **Pin both to full commit SHAs before the owner copies the file into `.github/workflows/`.** This is a precondition for enabling it, not optional. | Owner (human commit), `qa-engineer` |
| L-7 | Low | `docs/ci/test.yml:19` | `cancel-in-progress: true` also cancels runs on `main`. Two Approves in a row would cancel the first commit's alarm. | `cancel-in-progress: ${{ github.ref != 'refs/heads/main' }}` | `qa-engineer` |

**H-3 fix, tested on a scratch copy of this tree** (`vite.config.ts`, human commit; merge with the existing `build` block):

```ts
import { existsSync, realpathSync } from "node:fs";
import { isAbsolute, resolve, sep } from "node:path";
import type { Plugin } from "vite";
// H-3: the bundle may only contain the repo's own source and installed packages.
const nm = resolve(root, "node_modules");
const ALLOWED = [resolve(root, "src") + sep, resolve(root, "public") + sep, nm + sep, (existsSync(nm) ? realpathSync(nm) : nm) + sep];
const INDEX = resolve(root, "index.html");
const inside = (id: string) => {
  const file = id.split("?")[0]!;
  if (file.startsWith("\0")) return true;            // Vite/Rollup virtual modules
  if (!isAbsolute(file)) return false;
  const p = resolve(file);
  return p === INDEX || ALLOWED.some((a) => p.startsWith(a));
};
function confineToRepo(): Plugin {
  return {
    name: "confine-to-repo",
    enforce: "pre",
    load(id) { if (!inside(id)) this.error(`build refused a file outside the repo source: ${JSON.stringify(id.slice(0, 120))}`); return null; },
    generateBundle(_o, bundle) {   // CSS url() and HTML asset links don't go through load()
      for (const out of Object.values(bundle)) {
        const srcs = out.type === "chunk" ? out.moduleIds : (out.originalFileNames ?? []).map((f) => resolve(root, f));
        for (const s of srcs) if (!inside(s)) this.error(`${out.fileName} contains a file from outside the repo source`);
      }
    },
  };
}
// defineConfig({ plugins: [confineToRepo()], build: { ...unchanged } })
```

Vectors it stopped (each one failed the build): TS `?raw`, `?url` and `?url&inline` with an absolute path; TS `?url` with a relative `../` path; CSS `url()`; `index.html` `<link rel="icon">` and `<img>` with relative paths. Root-absolute `index.html` links (`href="/proc/…"`) are left as plain URLs by Vite and never read. The clean tree builds unchanged. Run the full gate (unit, E2E) after adding it.

### Ruling on the residual M-1 gap

**Accept for v1, with M-2 fixed. Don't widen the banner. Schedule the `console.html` entry as the first v1.1 item.**

- Eero and Quinn are right: `src/main.ts` statically imports every page, `src/content/**` and `src/offline/register-sw.ts`, so their top-level code runs on `/console`. But widening the banner wouldn't make it complete. Any same-origin script, on any page the owner visits while logged in, can call `/api/console/*` with her cookie, or show a fake "session expired" prompt. A banner on nearly every proposal would teach the owner to ignore it, and that is worse than a precise banner on the files most likely to shape the console page.
- What limits the damage today: Approve needs the step-up password (a session alone can't commit); the deny-list is enforced on the server for every Approve, even an attacker's; and the owner reviews every diff. M-2 closes the one way to replace the console page *without* any banner.
- **v1.1:** a `console.html` entry that loads only deny-listed code and `console.css` (`vite.config.ts` and `netlify.toml`, human commits). With it, the banner can stay as it is.
- Owner habits until then (in `docs/runbook.md`): log out of the console when done, and type the console password only on `/console`, never on a prompt that appears on a public page.

### `docs/ci/test.yml`: APPROVE WITH NOTES

- **Good:** `permissions: contents: read` at the top level; no `secrets.*` and no token `env:`; `persist-credentials: false`; `pull_request` (not `pull_request_target`), so fork PRs get a read-only token and no secrets; `timeout-minutes: 20`; it runs the same `npm run build` (with the guards and the secret grep), then Vitest and E2E. Proposal-editable test code runs here with no secret to steal, which is the point of H-1 option A. It is human-installed (`.github/**` is deny-listed, and the token has no Workflows permission).
- **Before enabling:** pin the two actions to full SHAs (L-6). **Recommended:** don't cancel runs on `main` (L-7).
- `cache: npm` is acceptable. `npm ci` checks every tarball against the lockfile's integrity hashes, and the job holds no secret.

### Residual risks for the owner (updated)

- Until H-3 and M-2 are fixed: **`CLAUDE_DAILY_TOKEN_BUDGET` stays `0`.** The public site can launch.
- If any deploy ever included a file like `assets/environ-…`, or you're unsure: treat every secret as leaked and follow `docs/runbook.md` (rotate all, then Clear cache and deploy).
- Human review of every diff is still the main control for every allow-listed path. An approved change can still harm the public site, for example by sending booking data elsewhere through navigation. The guards and banners help; they don't replace reading the diff.
- **Local test runs execute proposal code** (ADR-008 residual 2). Keep production secrets out of local env and `.env` files on any machine that runs `npm test`.

### Doc drift (for `meta-agent` and `software-architect`)

- `docs/adr/008-build-as-gate.md:95` (H-3, see above).
- The `netlify-config-deploy` and `web-app-security` skills: add "the build may only bundle files from `src/`, `public/`, `index.html` and `node_modules/` (confine plugin)" once it lands.
- The `llm-agent-security` skill's deny-list: add `src/lib/{score,golden-hour,locations}.ts`, `src/pages/console.ts`, `**/node_modules/**` and `public/console*` (M-2).

---

## Original verdict (2026-12-01, HEAD `4f0b4b2`): BLOCK

The block lifts when **H-1** and **H-2** are fixed. Both are small, human-reviewed commits. Everything else is a note.

The public site (booking to Netlify Forms, Stripe Payment Links, PWA and offline drafts, forecast) is sound. Both blocking findings are about the same problem: **code that an Agent Console proposal may edit can run where the secrets are**. Today that happens in two places, during the Netlify build and inside the forecast function. That defeats the deny-list, and the deny-list is the control that still holds when an agent is fooled (LLM06).

Interim option (the owner's call): the public site may go live before the fixes if `CLAUDE_DAILY_TOKEN_BUDGET` stays `0`. With a budget of 0 no job can create a proposal, so there is nothing to Approve.

Checked: every file in `netlify/functions/**`, `src/console/**`, `netlify.toml`, `src/sw.ts`, `src/content/payment-links.ts`, `tests/guards/**`, `scripts/hash-password.mjs`, `.env.example`, `src/pages/book.ts` and `src/offline/draft-queue.ts`. I re-ran `guard:src` (17/17), five security function suites (198/198) and my knowledge examples (3/3).

---

## Findings

| ID | Severity | Where | Problem | Fix | Owner |
|---|---|---|---|---|---|
| **H-1** | **High (blocking)** | `package.json:18` (`build`), `vitest.config.ts` include, `netlify/functions/_lib/paths.ts:14` (`tests/` allow) | `npm run build` runs `vitest run` on Netlify. Vitest runs every `tests/**` file, and every `src/**` file a test imports, as Node code with filesystem and network access. All of those are proposal-editable. An approved proposal can (a) read every env var the build can see and send it out, (b) rewrite `netlify/functions/**`, `src/sw.ts`, `src/content/payment-links.ts` or `tests/guards/**` on disk before `vite build` and function bundling, because `guard:src` runs *after* the tests, and (c) poison the cached `node_modules`, which survives a revert. Point (a) is worse on the Free plan: search results summarizing Netlify's docs and blog say env-var **scopes are a Pro+ feature and the default is all scopes**, so "Functions scope only" (C-6, `.env.example`, docs/03 §5) is probably not possible on Free, and the build sees `ANTHROPIC_API_KEY`, `GITHUB_TOKEN`, `SESSION_SECRET` and the rest. *I couldn't open docs.netlify.com or netlify.com from this session; verify in the UI.* Even with scoping, (b) and (c) remain. | **Recommended (A):** don't run proposal-editable code in the Netlify build. `build` = `npm run typecheck && npm run guard:src && vite build && npm run guard:dist`. Typecheck, the deny-listed guards and `vite build` don't execute proposal-editable code. Run `vitest run` locally, in dev sessions, and in a human-written GitHub Actions workflow with `permissions: contents: read` and **no secrets** (a post-push alarm; it can't gate D-004). The deny-listed guards still gate prices, blueprints, secrets, hosts and the SW. **If the owner keeps tests in the build (B), all of these are needed, and some risk remains:** `guard:src` before `npm test`; after the tests, `git diff --exit-code HEAD` and a second guard run; confirm in the Netlify UI that no secret has the Builds scope; "Clear cache and deploy" after any incident. | Orchestrator rules (this reverses ruling 1). `frontend-engineer`: `package.json`. Owner: human commit. `software-architect`: ADR-008 update. `netlify-engineer`: check env-var scopes on the Free plan in the UI and report. |
| **H-2** | **High (blocking)** | ADR-008 risk; `netlify/functions/forecast.mts:241-243`, `tests/guards/lib.mjs:164-187` | The ruling-2a token ban can be bypassed. I ran the real `scanBannedTokens` on `const F = (() => 0).constructor; F("return this.process.env.GITHUB_TOKEN")()` and it found **nothing**: no banned identifier appears, and the payload is a string. Placed in `src/lib/score.ts`, that line runs inside the forecast function with every secret in `process.env`, and could return the token in the public `score.reasons`. The "server_runtime" banner helps, but the reviewer is a photographer reading a diff. Import closure of the server-run code: `score.ts` and `locations.ts` import nothing, and `golden-hour.ts` imports only `suncalc` (a dependency; `package.json` is deny-listed). `_lib/open-meteo.ts` value-imports `golden-hour.ts` too. | **Deny-list `src/lib/score.ts`, `src/lib/golden-hour.ts` and `src/lib/locations.ts`** in `WRITE_DENY` (add them to `jobInstructions()`'s list too). Score tuning becomes a human commit. Keep the `server_runtime` banner and the import-graph test for any future file. Defense in depth: `tests/guards` also flags `.constructor` property access and the string literals `process`, `env`, `globalThis` in `src/lib/**` and `src/content/**`, and checks that `SERVER_RUNTIME_SOURCES` ⊆ the deny-list. **v1.1 option:** move scoring and sun math to the browser so `forecast.mts` is a thin Open-Meteo proxy (contract C-3 change), then lift the deny. | `agent-console-engineer` (`paths.ts`, `claude.ts`; human commit). `qa-engineer` (`tests/guards`). Owner accepts the trade-off. |
| **M-1** | Medium | `src/pages/console.ts`, `src/main.ts`, `src/components/**`, `src/styles/**` (all proposal-editable) | The console is a lazy chunk on the **same page** as the public bundle. Proposal-editable code (the router, the loader, `components/dom.ts`, the global CSS) runs or applies on `/console`. One approved malicious change could capture the login or step-up password from the DOM and send it out by top-level navigation (CSP doesn't restrict navigation). It could also hide the risk banner with CSS. With the password, the attacker *is* the approver for every allow-listed path. | v1: add `src/pages/console.ts` to `WRITE_DENY`, and add a `console_surface` banner flag for `src/main.ts`, `src/pages/console.ts`, `src/components/**`, `src/styles/**` and `index.html`. v1.1: a separate `console.html` entry that imports only deny-listed code and `console.css` (needs `vite.config.ts` and `netlify.toml` changes: human commits). | `agent-console-engineer` (v1). `frontend-engineer` + `netlify-engineer` (v1.1). |
| L-1 | Low | `playwright.config.ts:25` (`vite preview`) | E2E never applies the `netlify.toml` headers, so "no inline styles, DOMPurify works under `style-src 'self'`" is reasoned, not tested. | In the E2E helpers, read the CSP from `netlify.toml`, add it with `page.route`, and fail on any `securitypolicyviolation` event (console chat with Markdown, job view, booking, planner). | `qa-engineer` |
| L-2 | Low | `netlify/functions/_lib/jobs.ts:334` vs `:381-411` | The lease is renewed only at the top of the loop. One gap covers a Claude call of up to 4 min plus tools: `propose_changes` reads up to 20 files with a 15 s timeout each. The lease could lapse mid-step. The `leaseOwner` fencing and the `onlyIfNew` proposal write prevent corruption, so the cost is at most a duplicate run. | Renew the lease after `recordUsage` and before running tools. | `agent-console-engineer` |
| L-3 | Low (no runtime bug) | `netlify/functions/_lib/claude.ts:52` | The comment says all three models support fallbacks. Per the docs, **Haiku 5.5 has no server-side fallback**: with `fallbacks: "default"` a refusal just stays a refusal (no 400). | Fix the comment. Behavior is already correct (refusal means no tools run, and the UI says so). | `agent-console-engineer` |
| L-4 | Low | `src/lib/contracts.ts` banners, `_lib/proposals.ts:236` | Payment and booking collapse into one banner, "Booking or payment flow", so the money path doesn't stand out. | Optional: a separate `payment_flow` banner code and label. | `agent-console-engineer` + `software-architect` |
| I-1 | Info | `console-proposals.mts:129` | The stale error uses `error.files`; the policy error uses `error.details`. Both hold paths and rule reasons only. | Use one name and document it in `docs/api.md`. | `software-architect` |
| I-2 | Info | `_lib/agents.ts:124`, `_lib/budget.ts:315` | Preloaded skills can reach 160 KB (about 40k tokens) per call, and the budget counts cache reads at full weight, so each chat turn can use about 40k of the daily budget. | Size `CLAUDE_DAILY_TOKEN_BUDGET` with this in mind (runbook). | Owner, `agent-console-engineer` |
| I-3 | Info | `_lib/diff.ts:291-305` | The Myers trace can reach about 128 MB per file at the 4,000 edit-distance cap. That fits in 1024 MB, and files are processed one at a time. | None for v1. | none |

**Knowledge and doc drift (for `meta-agent`):** `.claude/agents/agent-console-engineer.md:48` (see ruling 1), `.claude/skills/long-running-jobs/SKILL.md:23` ("3 min", see ruling 6), `.claude/skills/web-app-security/SKILL.md:27` (the skill still says `style-src 'unsafe-inline'`; the built CSP is stricter and correct), the netlify-blobs skill key table (add `auth/sessions/` and `ratelimit/`), and every "Functions scope" note if Netlify confirms scoping isn't available on Free (H-1).

---

## Rulings on the team's questions

1. **Console read policy: the skill wins.** The `llm-agent-security` skill and docs/04 §5.2 are the canonical policy (CLAUDE.md points to the skill). Reading function source exposes no secret, because secrets are only in env, and server-side checks don't rely on the code being secret. `READ_DENY` correctly keeps `_lib/auth*`, `.env*`, keys and `.claude/settings*` unreadable. Fix the agent file to say: "Agents never get a tool that reads bookings, env, `.env*`, keys or `_lib/auth*`, or that writes deny-listed paths." (`meta-agent`)
2. **Quinn's (+) deny entries: all confirmed.** They are: other lockfiles, `vitest`/`playwright` configs, nested `CLAUDE.md`, `public/sw.js`, `src/console/**`, `tests/guards/**`, `docs/decisions.md`, `*.pem` and `*.key`. Add `src/pages/console.ts` (M-1) and the three server-run `src/lib` files (H-2).
3. **Wrong step-up passwords count toward the login lockout: correct, keep it.** Otherwise a stolen session cookie would give an attacker an unlimited password oracle. `console-proposals.mts:74-79` checks the lockout before scrypt, records the failure and returns the same `login_failed` body. The lockout is keyed by the caller's IP HMAC, so an attacker can't lock the owner out.
4. **Skills preloaded into console prompts: approved.** It matches Claude Code's `skills:` behavior. Skill names are regex-checked, bodies are delimited and capped (64 KB each, 160 KB total), changes to `.claude/skills/**` get the `agent_team` banner, and paths are enforced server-side whatever the prompt says. Cost: see I-2.
5. **The `ratelimit/` key, `staleFiles` and `details[]`: approved.** `ratelimit/job-starts` holds only timestamps (no IP, no PII); add it to C-4 and `docs/api.md`. `staleFiles` and `details[]` contain repo paths (JSON-quoted, cut to 120 characters) and rule reasons. `scanContent` never echoes matched text. They go only to an authenticated session and are rendered with `textContent`.
6. **5-minute lease: correct; the skill's 3 minutes would be wrong here.** A lease must outlast the longest gap between renewals. Calls are capped at 4 min (`JOB_SETTINGS.callTimeoutMs`), so a 3-minute lease would let a Netlify retry take over a live run. Add the renewal before tools (L-2) and update the skill.
7. **ADR-008: v1 controls aren't enough.** The token guard is bypassable (shown above). **Deny-list the three files** (H-2).
8. **Build-time code: yes, an approved proposal can run code during the build, probably with the secrets.** See H-1. Recommendation: take Vitest out of the Netlify build (option A).
9. **Penny's banner request: already met.** `paths.ts:205` lists `src/lib/(pricing|booking-ref|reschedule).ts` in the payment banner, and `:206` also catches `payment|deposit|stripe|pricing|price`. Optional: a separate money-path label (L-4).
10. **The Claude call is a real, documented API, so there is no runtime bug.** The installed `@anthropic-ai/sdk` 1.9.0 types `fallbacks?: BetaFallbacksParam` (`Array<BetaFallbackParam> | 'default'`), and the `AnthropicBeta` union includes `server-side-fallback-2026-07-01`. The official "Refusals and fallback" page shows exactly `fallbacks: "default"` with `betas: ["server-side-fallback-2026-07-01"]` on `client.beta.messages`. The code also follows that page in the rest of the flow: it detects a fallback from `fallback_message` in `usage.iterations` (`fallbackModelOf`), bills from `usage.iterations` (`billedUsage`), keeps or drops echoed blocks as the page says (`echoContent`), handles `content_block_start` of type `fallback`, and checks `stop_reason === "refusal"` before any tool runs. The one inaccuracy is the Haiku comment (L-3).
11. **Headers, CSP and leaks:**
    - **`style-src 'self'`:** approved, and stricter than the skill. DOMPurify needs neither `unsafe-inline` nor `eval`, and `ALLOWED_ATTR: ["href"]` drops `style` attributes (to be proven in E2E, L-1).
    - **HSTS without `includeSubDomains`:** approved for v1. Add `includeSubDomains` (and only then consider preload) once a custom domain is set up and all its subdomains are HTTPS.
    - **Console responses:** they set `no-store`, `noindex` and `nosniff` themselves.
    - **SW bypass:** `/console*`, `/api/console/*`, every POST and every cross-origin request get no `respondWith`. Lazy chunks are never stored, and the console HTML is never cached.
    - **No PII or secrets in responses or logs:** `logEvent` carries ids, codes and counts, with control characters stripped. Upstream bodies are never read into responses (GitHub bodies are cancelled; Claude errors are mapped to fixed text). Forecast logs only the error name. Env var *names* appear only in authenticated console messages. Login logs no IP. The booking page never logs or stores the Payment Link URL (`book.ts:566`). `sessionStorage` holds only the ref, the package and a backup-date flag. Drafts hold the client's own fields on their own device, are deleted after a 2xx, and can be cleared by the user (`resend-banner.ts:67`). `.env.example` has names only. `hash-password.mjs` reads the password from a hidden prompt or stdin (never argv) and prints only the hash.

## Also verified, no findings

- **Password storage:** scrypt N=2^17, r=8, p=1 with raised `maxmem`, `timingSafeEqual`, and parameter bounds that fail closed.
- **Sessions:** 256-bit sid; HMAC `__Host-session` (HttpOnly, Secure, SameSite=Strict, Path=/); server record keyed by sha256(sid); 30 min idle and 8 h absolute timeouts; logout deletes the record.
- **Same-origin and CSRF:** `Sec-Fetch-Site` + `Origin == URL` + an HMAC CSRF header on every state change. Login also checks same-origin.
- **Rate limits:** `rateLimit` set on every endpoint; the login lockout is keyed by the IP HMAC.
- **Budget:** default 0 refuses; counts input, output, cache read and cache creation tokens.
- **Approve:** re-runs the path policy on the *stored* files; stale check; one tree, one commit and one ref update with `force: false`; approve lock; audit record.
- **Background job:** the invoke secret is compared in constant time on hashes, and the payload is `{ jobId }` only.
- **Path policy:** traversal, encoding, case, trailing dot, hidden Unicode and `.git` are all rejected, and the content scan covers keys, bidi and binary.
- **`payment-links.ts`:** origin and path check, query reset, ref regex, email prefill only. Type-only imports are enforced by the import-direction guard.

## Residual risks for the owner

- Human review of every diff stays the main control for every allow-listed path. Browser code can still be changed in harmful ways, for example sending booking data elsewhere by navigation. The banners and guards help, but they don't replace reading the diff.
- Netlify's build cache can keep tampered `node_modules`. After any suspected bad deploy: roll back, revert, then **Clear cache and deploy**, and rotate `GITHUB_TOKEN`, `ANTHROPIC_API_KEY`, `SESSION_SECRET` and `JOB_INVOKE_SECRET` (runbook, Wave 5).
- Set an Anthropic workspace spend limit, give the GitHub token an expiry, and keep 2FA on Netlify, GitHub and Stripe.

## Sources

- Installed SDK types: `node_modules/@anthropic-ai/sdk/resources/beta/messages/messages.d.ts`, `resources/beta/beta.d.ts` (v1.9.0)
- [Refusals and fallback](https://platform.claude.com/docs/en/build-with-claude/refusals-and-fallback)
- Netlify env-var scopes (search results only; the hosts weren't reachable): [Environment variables overview](https://docs.netlify.com/build/environment-variables/overview/) · [Scopes and contextual values GA](https://www.netlify.com/blog/scopes-and-contextual-values-for-environment-variables-ga/) · [Knowledge base: netlify.toml env vars](https://www.netlify.com/knowledge-base/how-to-configure-netlifytoml-redirects-headers-and-env-vars/)
