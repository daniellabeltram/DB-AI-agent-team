# ADR-008: `npm run build` is the release gate

- **Status:** **Accepted with these amendments, pending the owner's final sign-off.** Proposed 2026-11-30 (software-architect). Amended 2026-12-01 by the orchestrator's rulings on security review v1 (`docs/security-review-v1.md`, findings H-1, H-2 and M-1). It works inside D-001…D-007 and reopens none of them.
- **Deciders:** owner (final sign-off); drafted by `software-architect`; reviewed by `security-expert` (BLOCK on the 2026-11-30 version, lifted by H-1 and H-2), `qa-engineer` and `netlify-engineer`.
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

So the build is still the only automated check that every change passes, whether it comes from a human push or an Approve commit. But it must not **execute** anything a proposal can edit.

## Decision

### 0. The principle: proposal-editable code never executes where the secrets are

| Where code runs | What's there | Proposal-editable code may run there? | v1 control |
|---|---|---|---|
| **Netlify build** | Probably every env var (Free plan, H-1) | **No** | `build` runs only parse-only steps and deny-listed code (decision 1) |
| **Netlify Functions** at request time | Every env var | **No** | `netlify/functions/**` is deny-listed, and every `src/` file in a function's runtime import closure is deny-listed (decision 7) |
| **Browser, public pages** | No secrets; client PII during the wizard | Yes, after the owner reads the diff | `booking_payment_flow` banner; the deny-listed guards in the build |
| **Browser, `/console`** | The owner's password, session cookie and CSRF token | Console code: **no**. The shared shell: yes in v1 (see Consequences) | `src/console/**` and `src/pages/console.ts` deny-listed; `console_surface` banner (decision 8). v1.1: a separate `console.html` entry |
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
| `vite build` (`vite.config.ts`, deny-listed, no plugins) | It transforms and bundles. It doesn't run app code | No |
| `guard:dist` (`tests/guards/dist-guards.mjs`, deny-listed) | It reads `dist/` as text | No |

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
- **v1.1:** a separate `console.html` entry that imports only deny-listed code and its own `console.css`. This needs `vite.config.ts` and `netlify.toml` changes, so it takes human commits (`frontend-engineer` + `netlify-engineer`).

## Consequences

- **+** No proposal-editable code runs in the build or in a function, so a fooled agent plus a missed diff line can't leak a secret. The deny-list control holds again (LLM06).
- **+** One gate for human pushes and Approve commits alike, with no new server, no PR flow and no new Netlify cost. It fits D-001, D-004, D-005 and D-006. The build is also faster and uses fewer credits than with Vitest.
- **+** A broken contract (renamed form field, wrong price, leaked secret pattern, SW built from the wrong file) still can't reach production, because those checks are guards.
- **−** **A behavior regression that only a Vitest test catches can now reach production.** The Actions alarm reports it minutes later, and the fix is rollback plus revert. The owner accepts this in exchange for H-1.
- **−** The gate runs *after* the commit. A failed Approve leaves a red commit on `main` and costs one build, but the site stays up.
- **−** Score, golden-hour and location changes are human commits in v1 (H-2). This is a product trade-off the owner accepts with this ADR.
- **−** GitHub Actions is a second place that runs code. It holds no secret and deploys nothing, so it is not a server under D-001. It runs within GitHub's free Actions allowance: unlimited minutes for a public repo, a monthly quota for a private one. *Unverified: confirm the quota for this repo's plan.*
- **Residual risks (for `security-expert` and the owner):**
  1. **The M-1 surface is bigger than the banner list.** `src/main.ts` statically imports every public page, `src/content/**`, `src/components/**` and `src/offline/register-sw.ts`. The top-level code of every module in the main bundle therefore runs on `/console`. The `console_surface` banner covers the files most likely to shape that page. Putting it on the whole main-bundle closure would put it on almost every proposal, and the owner would stop noticing it. The real fix is the v1.1 `console.html` entry, and I recommend scheduling it first in v1.1. Until then, human review of the diff is the control, and `CLAUDE_DAILY_TOKEN_BUDGET = 0` remains the owner's off switch.
  2. **Local test runs execute proposal code** on the owner's machine after a pull. The code was already reviewed at Approve, but keep production secrets out of local env and `.env` files.
  3. **Netlify's build cache** can keep tampered `node_modules` from a past incident. After any suspected bad deploy: roll back, revert, then **Clear cache and deploy**, and rotate secrets (runbook, Wave 5).
  4. **Env-var scopes on the Free plan** are unverified (H-1). This design doesn't depend on them. Docs that say "Functions scope only" need a caveat until `netlify-engineer` confirms (see `docs/api.md` §7).
  5. **Config files that Vite discovers on its own:** without an inline `css.postcss`, Vite searches for `postcss.config.*` from the project root, and `.env*` is deny-listed. The root isn't proposable (`WRITE_ALLOW` holds only `index.html` there), so this is closed today. As defense in depth, a human commit can set `css: { postcss: {} }` in `vite.config.ts` (optional).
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
| Separate `console.html` now | Needs `vite.config.ts`, `netlify.toml` and routing changes during a fix round. Deferred to v1.1 (decision 8) |
| No automated gate, review only | One missed line in a diff could ship a broken booking form or a leaked key straight to clients |

## Follow-ups (routed by the orchestrator)

- `frontend-engineer` (human commit, deny-listed file): `package.json` `build` = `npm run typecheck && npm run guard:src && vite build && npm run guard:dist`, and keep `test` = `vitest run`.
- `agent-console-engineer` (human commit, deny-listed files): `_lib/paths.ts` `WRITE_DENY` adds `src/lib/score.ts`, `src/lib/golden-hour.ts`, `src/lib/locations.ts` and `src/pages/console.ts`; `jobInstructions()` lists them; `proposalRiskFlags` adds `console_surface`; `contracts.ts` `ProposalBanner` adds `console_surface` and `CONTRACT_VERSION` becomes `"1.2.0"`.
- `qa-engineer` (`tests/guards/**`, deny-listed): keep `server-runtime-denied`; add the `.constructor` and string-literal tokens; add a self-check that guard files import only `node:*`, `typescript` and `./lib.mjs`; test that `console_surface` fires for the four path groups.
- `netlify-engineer`: write `docs/ci/test.yml` to decision 6 for the owner to commit; check env-var scopes on the Free plan in the UI; confirm Node ≥ 22.12, that devDependencies install, and that a failed build keeps the previous deploy.
- `security-expert`: confirm that H-1 and H-2 are closed against the committed `package.json` and `paths.ts`, and rule on residual risk 1.
- `meta-agent`: the `system-architecture` skill (module table: the four newly deny-listed files), the `netlify-config-deploy` skill (the `build` command, scopes caveat), and the `.claude/agents/agent-console-engineer.md` drift noted in the review.
- Owner: final sign-off on this ADR. v1.1 backlog: browser-side scoring (lifts H-2's deny) and `console.html` (closes M-1).

## Amendment log

- **2026-11-30:** proposed (build = typecheck → test:unit → guard:src → vite build → guard:dist).
- **2026-12-01, Wave 2 ruling 1:** `build` ran all Vitest tests. **Reversed** on 2026-12-01 (H-1).
- **2026-12-01, security fix round:** decisions 0, 1, 6, 7 and 8 rewritten or added per the orchestrator's rulings on H-1, H-2 and M-1. Status: accepted with amendments, pending the owner's final sign-off.
