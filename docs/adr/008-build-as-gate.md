# ADR-008: `npm run build` is the release gate

- **Status:** **Accepted with these amendments, pending the owner's final sign-off.** Proposed 2026-11-30 (software-architect). Amended 2026-12-01 by the orchestrator's rulings on security review v1 (`docs/security-review-v1.md`, findings H-1, H-2 and M-1). Amended again 2026-12-01 (security round 2) for the re-review's findings **H-3** and **M-2** and its ruling on the M-1 residual (decisions 8 and 9). It works inside D-001…D-007 and reopens none of them.
- **Deciders:** owner (final sign-off); drafted by `software-architect`; reviewed by `security-expert` (BLOCK on the 2026-11-30 version, lifted by H-1 and H-2; re-review BLOCK for the console only on H-3, which becomes APPROVE WITH NOTES once decision 9 and the M-2 deny land and the gate is green), `qa-engineer` and `netlify-engineer`.
- **Console precondition met (2026-12-01, HEAD `28a31de`):** decision 9 (H-3) and the M-2 deny are merged and `npm run build` is green; security verdict APPROVE WITH NOTES. The owner turns the console on (`CLAUDE_DAILY_TOKEN_BUDGET` > 0) after the runbook's "Do these now" list.
- **Changes elsewhere:** this ADR reverses **Wave 2 ruling 1** (`docs/plans/v1-wave2-brief.md`: "build runs all Vitest tests"). It replaces the `build` line of plan C-7. It makes deny-listing, not the ruling 2a token guard, the main control for server-run `src/lib` code. Contract changes are in `docs/api.md` 1.2.0.

## Context

- **D-004:** Agent Console *Approve* commits straight to `main`, and every push to `main` is a production deploy. There is no pull request and no Deploy Preview.
- **D-006:** the GitHub token has Contents read/write only. It has no Workflows permission, and `.github/**` is deny-listed. Without a PR flow, a GitHub Actions check can't gate the token's direct commits, and D-004 rules that flow out.
- **D-005:** Free plan. Every build costs credits, so the gate must be cheap and must never call paid or rate-limited services.
- Netlify publishes a deploy only when the build command succeeds. A failed build never replaces the live site (`netlify-config-deploy` skill). *Unverified: docs.netlify.com wasn't reachable from this session. Check against the Netlify deploy docs.*
- **Security review v1 (BLOCK):** the threat that matters is not a broken build. It is **proposal-editable code that runs where the secrets are**:
  - **H-1:** the 2026-11-30 build ran `vitest run` on Netlify. Vitest executes every `tests/**` file, and every `src/**` file a test imports, as Node code. All of those are proposal-editable. An approved proposal could read every env var the build can see, rewrite deny-listed files on disk before bundling, or poison the cached `node_modules`. On the Free plan, env-var scopes are probably **not** available, so the build likely sees every secret. *Unverified: `netlify-engineer` checks this in the UI.*
  - **H-2:** `forecast.mts` runs `src/lib/{score,golden-hour,locations}.ts` at request time, next to `process.env`. The ruling 2a token guard can be bypassed (`(() => 0).constructor` plus a string payload), so a "pure" file can still read secrets.
  - **M-1:** the console is a lazy chunk on the same page as the public bundle. Proposal-editable browser code runs on `/console`, where the owner types the login and step-up passwords.
- **Security re-review (2026-12-01, HEAD `b9f570d`):**
  - **H-3:** the build can leak secrets **without executing anything**. Vite reads any file named by an `import` (`?url`, `?raw`, `?url&inline`), a CSS `url()` or an `index.html` asset link (`<link>`, `<img>`), including files **outside the repo** by absolute or `../` path, and publishes it in `dist/`. On Linux, `/proc/self/environ` holds the build's environment variables. Bastian proved it on this tree: a two-line change to an allow-listed file passed typecheck, `guard:src`, `vite build` and `guard:dist`, and served the environment at `/assets/environ-<hash>`. The old `guard:dist` skipped the file because it has no extension, and `?url&inline` hides it as base64.
  - **M-2:** `public/` is allow-listed and the `/console*` rewrite in `netlify.toml` has no `force`, so a real file wins. A proposed `public/console/index.html` (or `public/console.html`) would replace the console page with no banner, and a fake login there could capture the console password, which is also the Approve step-up password.

So the build is still the only automated check that every change passes, whether it comes from a human push or an Approve commit. But it must not **execute** anything a proposal can edit, and it must not **read or publish** any file from outside the repo's own source.

## Decision

### 0. The principle: proposal-editable code never executes where the secrets are

| Where code runs | What's there | Proposal-editable code may run there? | v1 control |
|---|---|---|---|
| **Netlify build** | Probably every env var (Free plan, H-1), readable as the file `/proc/self/environ` (H-3) | **No**, and proposal-editable files may not make the build **read** anything outside the repo source | `build` runs only parse-only steps and deny-listed code (decision 1); the `confineToRepo` plugin and the full-scan `guard:dist` (decision 9) |
| **Netlify Functions** at request time | Every env var | **No** | `netlify/functions/**` is deny-listed, and every `src/` file in a function's runtime import closure is deny-listed (decision 7) |
| **Browser, public pages** | No secrets; client PII during the wizard | Yes, after the owner reads the diff | `booking_payment_flow` banner; the deny-listed guards in the build |
| **Browser, `/console`** | The owner's password, session cookie and CSRF token | Console code: **no**. The shared shell: yes in v1 (residual accepted, see Consequences) | `src/console/**`, `src/pages/console.ts` and `public/console*` deny-listed; `console_surface` banner, now also on `public/**` (decision 8). First v1.1 item: a separate `console.html` entry |
| **GitHub Actions** | No secrets; `contents: read` | Yes | An alarm only (decision 6) |
| **The owner's machine** (`npm test` after a pull) | Whatever the local environment holds | Yes | Keep no production secrets in the local env or `.env` files (decision 6) |

### 1. The build command is the gate, and it runs no proposal-editable code

`netlify.toml` runs `npm run build`, and C-7 now defines it as:

```
build = npm run typecheck && npm run guard:src && vite build && npm run guard:dist
```

| Step | What it executes | Proposal-editable code executed? |
|---|---|---|
| `typecheck` (`tsconfig.json` and `tsconfig.functions.json`, both deny-listed) | `tsc` reads and type-checks. It runs nothing | No |
| `guard:src` (`tests/guards/source-guards.mjs`, deny-listed) | It parses proposable files with the TypeScript compiler API. It evaluates only `netlify/functions/_lib/paths.ts` (`loadPathPolicy`), which is deny-listed and imports only `node:path` | No |
| `vite build` (`vite.config.ts`, deny-listed; one inline plugin, `confineToRepo`, decision 9) | It transforms and bundles. It doesn't run app code. The plugin only compares module and asset paths against the allowed roots and fails the build otherwise | No |
| `guard:dist` (`tests/guards/dist-guards.mjs`, deny-listed) | It reads **every** file in `dist/` whatever its extension, decodes `data:…;base64,` payloads before scanning, and fails on any file outside the expected set (decision 9) | No |

Any non-zero exit fails the deploy, and the previous deploy stays live. **`vitest` is no longer part of `build`.** Order matters: `guard:src` runs before `vite build`, so a rule violation stops the build before any bundling.

### 2. The gate's expected values live where proposals can't reach them

Unchanged from the 2026-11-30 version, plus a new rule. These are deny-listed for console proposals: the guards (`tests/guards/**`); the build and test tooling (`package.json`, lockfiles, `tsconfig*.json`, `vite.config.*`, `vitest.config.*`, `playwright.config.*`); and `netlify.toml` (`_lib/paths.ts` `WRITE_DENY`). A proposal can't loosen the pinned contract copies: the C-1 field list, the price table, the secret patterns, the outbound-host allow-list and the `dist/sw.js` source check.

**New rule:** guards **parse** proposable files and never `import` them. A guard may evaluate only deny-listed code. Today the guards import only `node:*`, `typescript` and `./lib.mjs`, and `loadPathPolicy` evaluates `paths.ts` from a `data:` URL, which can't resolve relative imports, so it fails closed. `qa-engineer` keeps it that way.

### 3. The gate is hermetic

Unchanged. No step calls Claude, GitHub, Stripe, Netlify APIs or Open-Meteo. The build passes offline, so it's deterministic and free.

### 4. Contracts are pinned twice, on purpose

Unchanged. `src/lib/contracts.ts` (proposable) is the developer copy, and `tests/guards/` (deny-listed) is the independent copy. The guards compare them by parsing, and a disagreement fails the build.

### 5. Trust boundary for imports

Unchanged. Deny-listed console code (`src/console/**`, `netlify/functions/console-*`, `agent-job-background`, `_lib/**`) imports proposable files with `import type` only, and `src/content/payment-links.ts` follows the same rule. The source guard enforces it.

### 6. Tests run locally and in a secrets-free GitHub Actions workflow (H-1)

- `npm test` (Vitest: unit and function tests) and `npm run test:e2e` run in dev sessions and on the owner's machine.
- **GitHub Actions** runs a workflow proposed at `docs/ci/test.yml`, which the **owner** commits as `.github/workflows/test.yml`. `.github/**` is deny-listed, and the PAT has no Workflows permission (D-006). The workflow must have:
  - `on: push` to `main`, plus `workflow_dispatch`;
  - `permissions: contents: read`;
  - **no secrets** and no `environment`, never `pull_request_target`, and no cache shared with any privileged workflow;
  - these steps: `npm ci`, `npm run typecheck`, `npm run guard:src`, `npm test`.
- **It's an alarm, not a gate.** It runs *after* the push, while Netlify deploys in parallel. A red run means: Instant rollback in Netlify, then a revert commit. It can't gate D-004 commits, and that's accepted.
- **A rule for every future check:** a check that must **block a deploy** goes in `tests/guards/` (deny-listed, parse-only, run by `build`). A check in Vitest only raises the alarm. For example, the H-2 check that the runtime import closure is deny-listed is in `guard:src` (`server-runtime-denied`), not only in `tests/functions/proposals.test.ts`.

### 7. Server-run `src/lib` code is deny-listed (H-2)

- `src/lib/score.ts`, `src/lib/golden-hour.ts` and `src/lib/locations.ts` are added to `WRITE_DENY` and to the deny list in `jobInstructions()`. **In v1, score tuning, sun math and location presets change only through human commits.**
- Invariant: **`SERVER_RUNTIME_SOURCES` ⊆ `WRITE_DENY`**, and every `src/` file in the runtime import closure of `netlify/functions/*.mts` is in `SERVER_RUNTIME_SOURCES`. `guard:src` enforces both in the build.
- The ruling 2a token guard stays as defense in depth, extended with `.constructor` access and the string literals `process`, `env` and `globalThis` in `src/lib/**` and `src/content/**`. It is no longer the control the design relies on.
- The `server_runtime` banner stays in the contract. Under the invariant, it can't appear on an approvable proposal in v1, so it is a dormant backstop. Removing it would be a major contract bump for no gain.
- **v1.1 option (owner):** move scoring and sun math to the browser. `forecast.mts` then becomes a thin Open-Meteo proxy (a C-3 change: `score` and `sun` computed client-side), its runtime closure no longer includes those files, and the deny can be lifted. The guard allows lifting a deny only once no function imports the file at run time.

### 8. The console page is narrowed (M-1)

- `src/pages/console.ts` (the lazy loader) is added to `WRITE_DENY`.
- A new server-computed banner, **`console_surface`**, marks proposals that touch `src/main.ts`, `src/components/**`, `src/styles/**` or `index.html`. That code runs, or applies, on `/console`. The banner text tells the owner to check that nothing reads, sends or hides anything on the console page.
- **M-2 (re-review):** `/^public\/console/` is added to `WRITE_DENY` (matched on the lower-cased path, like every deny), so no proposal can add a static file (`public/console/index.html`, `public/console.html`, `public/Console.html`) that Netlify would serve instead of the console. Nothing legitimate lives there. `/^public\//` is added to the `console_surface` path groups, so the banner still fires if that deny is ever lifted and on any other static file a proposal adds. `public/_headers` and `public/_redirects` were already denied. Owner: `agent-console-engineer` (Quinn), human commit to `_lib/paths.ts`, with tests that the three paths above are rejected and that a `public/` change gets the banner.
- **M-1 residual: accepted for v1** (security-expert ruling, re-review). The banner is **not** widened to the whole main-bundle closure (see residual risk 1). The precondition is the M-2 deny above.
- **v1.1, first item:** a separate `console.html` entry that imports only deny-listed code and its own `console.css`, so no proposal-editable module runs on the console page. This needs `vite.config.ts` (a second Rollup input, kept inside `confineToRepo`), `netlify.toml` (the `/console*` rewrite points at `console.html`) and `guard:dist` (the expected set gains `console.html`) changes, so it takes human commits (`frontend-engineer` + `netlify-engineer` + `qa-engineer`). The `console_surface` banner stays as it is after that.

### 9. The build bundles only the repo's own source (H-3)

Proposal-editable files may not make the build read, and so publish, any file outside the repo source. Two independent controls, both in deny-listed files, both blocking:

| Control | Where · owner | What it does | What it catches |
|---|---|---|---|
| **`confineToRepo` Vite plugin** (primary) | `vite.config.ts` (deny-listed) · `frontend-engineer` (Piper), human commit | `enforce: "pre"`, `apply: "build"`. Allowed roots: `src/`, `public/`, `index.html` and `node_modules/` (plus its real path). Virtual modules (`\0…`) pass. `load()` fails the build for any other module id; `generateBundle()` re-checks every chunk's `moduleIds` and every asset's `originalFileNames`, because CSS `url()` and `index.html` asset links don't go through `load()` | All 7 vectors in the re-review: `?raw`, `?url`, `?url&inline` with an absolute path; `?url` with a `../` path; CSS `url()`; `index.html` `<link rel="icon">` and `<img>` with relative paths. It also refuses repo files outside those roots (`.env*`, `netlify/**`, `.claude/**`) |
| **Full-scan `guard:dist`** (independent check) | `tests/guards/dist-guards.mjs` (deny-listed) · `qa-engineer` (Tess), human commit | Reads every file in `dist/`, any extension; decodes `data:…;base64,` payloads and scans the decoded bytes for the secret patterns and env markers; fails on any file outside the expected set: `index.html`, `sw.js`, `manifest.webmanifest`, `icons/**`, `assets/*.{js,css,png,svg,webp,woff2}` | A leak that gets past the plugin, in plain text or base64 |
| **Plugin-present rule** | `tests/guards/source-guards.mjs` · `qa-engineer` | Fails if `vite.config.ts` no longer registers `confineToRepo` in `plugins` | A later human commit that drops the plugin by mistake |
| **Regression test** | `tests/guards/**` · `qa-engineer` | A fixture build that imports `/proc/self/environ?url` must fail | The plugin and the guard stay wired |

- Root-absolute `index.html` links (`href="/proc/…"`) are left by Vite as plain URLs and never read, so they need no rule.
- Symlinks can't reach outside the roots: proposals allow file mode `100644` only.
- Vitest (serve mode) doesn't load the plugin (`apply: "build"`). That's fine: Vitest doesn't run in the Netlify build (decision 1), and the Actions workflow holds no secret (decision 6).
- **Env-var scopes are not a control in this design.** Whether the Free plan can keep a variable out of the **Builds** scope is still unverified (H-1). `netlify-engineer` and the owner check it in the Netlify UI; if it works, every secret is set to Functions only, as defense in depth. Netlify's own secret scanning of build output is also unverified, and it likely wouldn't see base64, so the design doesn't count on it either.

## Consequences

- **+** No proposal-editable code runs in the build or in a function (decisions 1 and 7), **and** the build bundles nothing from outside the repo source (decision 9). Only with both does "a fooled agent plus a missed diff line can't leak a secret" hold. **Until decision 9 is merged (the `confineToRepo` plugin and the full-scan `guard:dist`) and the gate is green, it does not hold (H-3)**, and the console stays off (`CLAUDE_DAILY_TOKEN_BUDGET = 0`). With both in place, the deny-list control holds again (LLM06).
- **+** One gate for human pushes and Approve commits alike, with no new server, no PR flow and no new Netlify cost. It fits D-001, D-004, D-005 and D-006. The build is also faster and uses fewer credits than with Vitest.
- **+** A broken contract (renamed form field, wrong price, leaked secret pattern, SW built from the wrong file) still can't reach production, because those checks are guards.
- **−** **A behavior regression that only a Vitest test catches can now reach production.** The Actions alarm reports it minutes later, and the fix is rollback plus revert. The owner accepts this in exchange for H-1.
- **−** The gate runs *after* the commit. A failed Approve leaves a red commit on `main` and costs one build, but the site stays up.
- **−** Score, golden-hour and location changes are human commits in v1 (H-2). This is a product trade-off the owner accepts with this ADR.
- **−** GitHub Actions is a second place that runs code. It holds no secret and deploys nothing, so it is not a server under D-001. It runs within GitHub's free Actions allowance: unlimited minutes for a public repo, a monthly quota for a private one. *Unverified: confirm the quota for this repo's plan.*
- **Residual risks (for `security-expert` and the owner):**
  1. **The M-1 surface is bigger than the banner list. Accepted for v1** (security-expert ruling, re-review, with M-2 fixed). `src/main.ts` statically imports every public page, `src/content/**`, `src/components/**` and `src/offline/register-sw.ts`, so the top-level code of every module in the main bundle runs on `/console`. Any same-origin script on any page the owner visits while logged in can also call `/api/console/*` with her cookie or show a fake "session expired" prompt. Widening the banner to the whole closure would put it on almost every proposal, and the owner would stop noticing it. What limits the damage: Approve needs the step-up password (a session alone can't commit), the server enforces the deny-list on every Approve, and the owner reads every diff. Owner habits until v1.1 (`docs/runbook.md`): log out of the console when done, and type the console password only on `/console`, never on a prompt on a public page. **The fix is the `console.html` entry, the first v1.1 item** (decision 8).
  2. **Local test runs execute proposal code** on the owner's machine after a pull. The code was already reviewed at Approve, but keep production secrets out of local env and `.env` files on any machine that runs `npm test`.
  3. **Netlify's build cache** can keep tampered `node_modules` from a past incident. After any suspected bad deploy: roll back, revert, then **Clear cache and deploy**, and rotate secrets (runbook, Wave 5).
  4. **Env-var scopes on the Free plan** are still unverified (H-1, H-3). The design doesn't depend on them: decisions 1 and 9 are the controls. If the UI lets a variable exclude **Builds** on Free, set every secret to Functions only as defense in depth, so a future build-side leak would expose only build-scoped variables. Docs that say "Functions scope only" need a caveat until `netlify-engineer` confirms (see `docs/api.md` §7).
  5. **Config files that Vite discovers on its own:** without an inline `css.postcss`, Vite searches for `postcss.config.*` from the project root, and `.env*` is deny-listed. The root isn't proposable (`WRITE_ALLOW` holds only `index.html` there), so this is closed today. As defense in depth, a human commit can set `css: { postcss: {} }` in `vite.config.ts` (optional).
  6. **H-3 before the fix.** If any past deploy published a file like `assets/environ-…`, or you're unsure, treat every secret the build could see as leaked: rotate all of them, then **Clear cache and deploy** (`docs/runbook.md`).
  7. **What the allowed roots contain is still published.** `confineToRepo` stops files from *outside* `src/`, `public/`, `index.html` and `node_modules/`; it doesn't judge what a proposal writes *inside* them. A secret can only get there by being committed, and `guard:dist` greps for the secret patterns. Human review of the diff stays the main control for every allow-listed path, including changes that harm the public site (for example, sending booking data elsewhere by navigation).
  8. **The `guard:dist` expected set is strict on purpose.** A proposal that adds a new kind of file to `public/` (say `robots.txt` or a `.jpg`) fails the build until a human commit extends the list in `tests/guards/`. This costs a red build now and then; it's the price of catching extension-less files like `environ-<hash>`.
- **Node version:** `netlify.toml` sets `NODE_VERSION = "22"` and `package.json` requires `>=22.12.0`. Check that the Netlify image's Node 22 is ≥ 22.12 (*unverified here*).
- **devDependencies:** the build needs `typescript` and `vite`, and the guards need `typescript`. Don't set `NODE_ENV=production` in the Netlify build environment: npm then skips devDependencies, and the build fails (closed, but fails).

## Alternatives considered

| Option | Why not |
|---|---|
| **(B) Keep Vitest in the build, hardened:** run `guard:src` before the tests, `git diff --exit-code HEAD` and a second guard run after them, no secret with the Builds scope, clear the cache after incidents | Proposal code still runs with whatever env the build sees, and Free-plan scoping is probably not available. The cache can still be poisoned. More steps for weaker protection (H-1) |
| GitHub Actions with required status checks on `main` | Required checks block direct pushes, so the token would need a PR flow, which D-004 rejects. It also needs the Workflows permission, which D-006 excludes |
| Deploy Preview, then promote | That's the PR/preview flow D-004 rejected |
| Run tsc and Vitest inside the approve function before committing | It needs the full tree and `node_modules` in a 60 s / 1024 MB sync function, and it would run proposal code next to the secrets, the H-1 problem again |
| Token guard only for server-run `src/lib` (the 2026-11-30 controls 1–3) | Shown to be bypassable (H-2) |
| Move scoring to the browser now | Correct direction, but it changes C-3, the forecast function, the planner and the tests during a fix round. Deferred to v1.1 (decision 7) |
| Separate `console.html` now | Needs `vite.config.ts`, `netlify.toml` and routing changes during a fix round. Deferred to v1.1 as its first item (decision 8) |
| H-3: rely on env scopes alone (no secret in Builds) | Unverified on the Free plan; even if it works it's a setting, not a check, and it's invisible in the repo. Kept as defense in depth (residual risk 4) |
| H-3: `guard:dist` alone, no plugin | A scan only finds encodings it knows. Base64 is decodable, but a future Vite transform or asset type could hide the bytes another way. The plugin stops the read itself; the guard is the independent second check |
| H-3: plugin alone, no full-scan guard | One control in one file. A later human edit to `vite.config.ts` could weaken it, and the old guard missed extension-less files. Two independent controls in two deny-listed files, plus the plugin-present rule |
| M-2: `force = true` on the `/console*` rewrite in `netlify.toml` | Would also stop a static file from shadowing the console, but it doesn't stop other `public/console*` files and touches routing during a fix round. The deny is simpler and enough; the v1.1 `console.html` change revisits this rewrite anyway |
| M-1: widen `console_surface` to the whole main-bundle closure | The banner would fire on almost every proposal and the owner would learn to ignore it. Rejected by the security-expert ruling (residual risk 1) |
| No automated gate, review only | One missed line in a diff could ship a broken booking form or a leaked key straight to clients |

## Follow-ups (routed by the orchestrator)

- `frontend-engineer` (human commit, deny-listed file): `package.json` `build` = `npm run typecheck && npm run guard:src && vite build && npm run guard:dist`, and keep `test` = `vitest run`.
- `agent-console-engineer` (human commit, deny-listed files): `_lib/paths.ts` `WRITE_DENY` adds `src/lib/score.ts`, `src/lib/golden-hour.ts`, `src/lib/locations.ts` and `src/pages/console.ts`; `jobInstructions()` lists them; `proposalRiskFlags` adds `console_surface`; `contracts.ts` `ProposalBanner` adds `console_surface` and `CONTRACT_VERSION` becomes `"1.2.0"`.
- `qa-engineer` (`tests/guards/**`, deny-listed): keep `server-runtime-denied`; add the `.constructor` and string-literal tokens; add a self-check that guard files import only `node:*`, `typescript` and `./lib.mjs`; test that `console_surface` fires for the four path groups.
- `netlify-engineer`: write `docs/ci/test.yml` to decision 6 for the owner to commit; check env-var scopes on the Free plan in the UI; confirm Node ≥ 22.12, that devDependencies install, and that a failed build keeps the previous deploy.
- `security-expert`: confirm that H-1 and H-2 are closed against the committed `package.json` and `paths.ts`, and rule on residual risk 1. *Done in the re-review: H-1 (Vitest vector) and H-2 closed; residual risk 1 accepted for v1 with M-2 fixed.*
- `meta-agent`: the `system-architecture` skill (module table: the four newly deny-listed files), the `netlify-config-deploy` skill (the `build` command, scopes caveat), and the `.claude/agents/agent-console-engineer.md` drift noted in the review.
- **Security round 2 (H-3, M-2), all human commits to deny-listed files:**
  - `frontend-engineer` (Piper): `vite.config.ts` registers `confineToRepo` (decision 9). It is present in the tree as of this amendment; keep it, and run the full gate (typecheck, unit, E2E, `build`) after it.
  - `qa-engineer` (Tess): `guard:dist` scans every file, decodes `data:…;base64,` payloads and enforces the expected set; a `source-guards` rule that `confineToRepo` is registered; the `/proc/self/environ?url` regression fixture; tests for the M-2 paths and the `public/` banner. Also L-5 (explicit `.ts`/`.mts` imports in `netlify/**`) and L-7 (`cancel-in-progress` off on `main`).
  - `agent-console-engineer` (Quinn): `_lib/paths.ts` adds `/^public\/console/` to `WRITE_DENY` and `/^public\//` to the `console_surface` groups; `jobInstructions()` lists the new deny.
  - `netlify-engineer` (Nell) and the owner: check in the Netlify UI whether a variable's scope can exclude **Builds** on the Free plan; if yes, set every secret to Functions only. Report the result so residual risk 4 and `docs/api.md` §7 can be updated.
  - `security-expert` (Bastian): confirm the merged fix matches the tested one; then the verdict moves to APPROVE WITH NOTES and the owner may raise `CLAUDE_DAILY_TOKEN_BUDGET` above 0.
  - `meta-agent` (Mira): the `netlify-config-deploy` and `web-app-security` skills ("the build may only bundle files from `src/`, `public/`, `index.html` and `node_modules/`"); the `llm-agent-security` skill's deny-list (`src/lib/{score,golden-hour,locations}.ts`, `src/pages/console.ts`, `**/node_modules/**`, `public/console*`); the `system-architecture` skill's module table (`public/console*` denied, `public/**` gets the `console_surface` banner).
  - Owner: L-6, pin `actions/checkout` and `actions/setup-node` to full commit SHAs before copying `docs/ci/test.yml` into `.github/workflows/`.
- Owner: final sign-off on this ADR. **v1.1 backlog, in order:** (1) the `console.html` entry (closes the accepted M-1 residual), (2) browser-side scoring (lifts H-2's deny).

## Amendment log

- **2026-11-30:** proposed (build = typecheck → test:unit → guard:src → vite build → guard:dist).
- **2026-12-01, Wave 2 ruling 1:** `build` ran all Vitest tests. **Reversed** on 2026-12-01 (H-1).
- **2026-12-01, security fix round:** decisions 0, 1, 6, 7 and 8 rewritten or added per the orchestrator's rulings on H-1, H-2 and M-1. Status: accepted with amendments, pending the owner's final sign-off.
- **2026-12-01, security round 2 (re-review at `b9f570d`):** H-3 added to Context; decision 0 (build row: no reads outside the repo source; console row: `public/console*`), decision 1 (`vite build` has one plugin; `guard:dist` scans everything) and decision 8 (M-2 deny and `public/` banner; M-1 residual accepted; `console.html` is the first v1.1 item) amended; **decision 9 (H-3) added**. The consequence "a fooled agent plus a missed diff line can't leak a secret" is now conditional on decision 9. Residual risks 1 and 4 rewritten; 6–8 added. Alternatives and follow-ups extended. Status unchanged: pending the owner's final sign-off.
- **Related: ADR-009 / D-009 with amendment A1 (planned, not built; rewritten in Wave D2, 2026-12-01).**
  - **Decision 0's console row, when v2 ships:** the 'Browser, `/console`' row becomes 'Browser, the auth site (`<auth-host>`: `/console*`, `/login`, `/signup`, `/auth/*`, `/account`)'.
    - What's there: 'The owner's Supabase session (memory only, never stored or broadcast), the console-password unlock (typed once per session) and the console password on every Approve; clients' sessions, also memory only'.
    - Proposal-editable code may run there? '**No**'.
    - v2 control: 'The console and the sign-in pages live on a **second Netlify site** that serves only `console.html` and `auth.html`, which load only deny-listed code and npm packages (ADR-009 Invariant A, two-site form). That site never redirects to another origin. The main site loads no Supabase code and redirects those paths to the auth site'.
  - **Residual risk 1 is closed** for the console and the sign-in pages at that point. The `console_surface` banner stays, for a fake console-password prompt on a main-site page. Decision 8's v1.1 item (`console.html`) becomes a v2 prerequisite, on the auth site.
  - **The gate runs per site.** The main site builds with `npm run build` (decision 1, unchanged). The auth site builds with `npm run build:auth`, which runs only deny-listed scripts: the guards and `vite build` of the two entries.
  - **`guard:dist` runs per output, each with its own expected set:**
    - `dist/` is the v1 set, **without** `console.html` and `auth.html`, and with no Supabase host and no `sb_publishable_`.
    - `dist-auth/` is exactly `console.html`, `auth.html`, their hashed assets and the site's headers and redirects files; no `index.html`, `sw.js` or manifest.
  - **`guard:src` gains:**
    - each entry's import closure ⊆ `WRITE_DENY` ∪ npm packages;
    - the forbidden browser-storage and broadcast APIs inside that closure;
    - `RESTRICTED_HOSTS`: the Supabase host only in `src/content/supabase-config.ts`, `<auth-host>` only in `src/content/site-origins.ts`; nothing is added to the open outbound hosts;
    - one CSP check per site;
    - the secret patterns `sb_secret_` and a JWT whose payload has `role` = `service_role` or `anon`, in both guards.

    The pinned list is V2-C7.
  - **Residual risk 4 (H-1) shrinks.** Every console secret moves to the auth site (A1, R-28). After the 14-day soak the main site's build can see at most `OPEN_METEO_API_KEY`, and the auth site's build runs no proposal-editable code.
  - Status unchanged.
