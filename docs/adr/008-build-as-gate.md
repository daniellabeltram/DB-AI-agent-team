# ADR-008: `npm run build` is the release gate

- **Status:** Proposed (software-architect, 2026-11-30). It works inside D-001…D-007 and reopens none of them. The owner accepts or rejects it.
- **Deciders:** owner; drafted by `software-architect`, to be reviewed by `security-expert`, `qa-engineer` and `netlify-engineer`

## Context

- **D-004:** Agent Console *Approve* commits straight to `main`, and every push to `main` is a production deploy. There is no pull request and no Deploy Preview.
- **D-006:** the GitHub token has Contents read/write only. It has no Workflows permission, and `.github/**` is deny-listed. A GitHub Actions check can't gate the token's direct commits without a PR flow, and D-004 rules that flow out.
- **D-005:** Free plan. Every build costs credits, so the gate must be cheap and must never call paid or rate-limited services.
- Netlify publishes a deploy only when the build command succeeds. A failed build never replaces the live site (`netlify-config-deploy` skill). *Verify against the Netlify deploy docs: docs.netlify.com wasn't reachable from this session.*

So the build command on Netlify is the only automated check that every change passes, whether it's a human push or an Approve commit. Human review of the full diff (D-004 safeguards) comes before it, and instant rollback comes after it.

## Decision

1. **The build command is the gate.** `netlify.toml` runs `npm run build`, which C-7 defines as:

   ```
   typecheck (tsconfig.json AND tsconfig.functions.json)
     → test:unit (vitest, tests/unit)
     → guard:src (tests/guards/source-guards.mjs)
     → vite build
     → guard:dist (tests/guards/dist-guards.mjs)
   ```

   Any non-zero exit fails the deploy, and the previous deploy stays live.

2. **The gate's expected values live where proposals can't reach them.** The guards (`tests/guards/**`), the build and test tooling (`package.json`, lockfiles, `tsconfig*.json`, `vite.config.*`, `vitest.config.*`, `playwright.config.*`) and `netlify.toml` are deny-listed for console proposals. `netlify/functions/_lib/paths.ts` already does this (Wave 1). A proposal can therefore change the code and its unit tests (a human reads both in the diff), but it can't loosen the pinned contract copies: the C-1 field list, the price table, the secret patterns, the outbound-host allow-list and the `dist/sw.js` source check.

3. **The gate is hermetic.** No step calls Claude, GitHub, Stripe, Netlify APIs or Open-Meteo. Tests use fetch mocks, the in-memory Blobs store and recorded fixtures. The build passes offline, so it's deterministic and free.

4. **Contracts are pinned twice, on purpose.** `src/lib/contracts.ts` (proposable) is the developer copy. `tests/guards/` (deny-listed) is the independent copy. They must agree, and a disagreement fails the build. This is the one place where we accept duplication.

5. **Trust boundary for imports.** Deny-listed console code (`src/console/**`, `netlify/functions/console-*`, `agent-job-background`, `_lib/**`) may import from proposable files with `import type` only. Types are erased, so a proposal can break the typecheck (gate 1) but can't change behavior. `src/content/payment-links.ts` already follows this rule. `qa-engineer` adds a source-guard check for it.

## Consequences

- **+** One gate for humans and agents alike, with no new service, no new server and no PR flow. It fits D-001, D-004, D-005 and D-006.
- **+** A broken contract (renamed form field, wrong price, leaked secret pattern, SW built from the wrong file) can't reach production, even if a reviewer misses it in the diff.
- **−** The gate runs *after* the commit. A failed Approve leaves a red commit on `main` and costs one build. The fix is a revert or a follow-up commit; the site stays up.
- **−** Function tests (`tests/functions`) and e2e (Playwright) are **not** in the build today. Playwright needs browsers Netlify doesn't have, which is fine. Function tests, though, are hermetic and fast, and `forecast.mts` runs proposable `src/lib` code. **Proposal (needs a C-7 change by the orchestrator, file owner `frontend-engineer`):** make `build` run `vitest run` (unit + functions) instead of `test:unit`.
- **−** **Residual risk (for `security-expert`): proposable code runs inside functions.** `netlify/functions/forecast.mts` (deny-listed) imports *runtime* code from `src/lib/{golden-hour,score,locations}.ts`, which proposals may change, so that the score can be tuned from the console. On Netlify, every Functions-scoped env var is visible to every function. A malicious or injected change to `src/lib/score.ts` could read `process.env.ANTHROPIC_API_KEY` or `GITHUB_TOKEN` and return it in the public forecast response, or `fetch` it out. Controls, in order of strength:
  1. Human review of every diff (D-004). This is the primary control.
  2. A source guard: `src/lib/**` and `src/content/**` must not mention `process`, `Netlify`, `globalThis`, `require`, `import(`, `eval`, `Function(`, `fetch`, `XMLHttpRequest` or `WebSocket`. The module-boundary rule already says "no DOM, no fetch, no env", and the guard makes it mechanical.
  3. An S-8 banner extension: a proposal that touches any `src/lib/**` file imported by a function gets a "Runs on the server, next to secrets" banner.
  4. If Bastian judges 1–3 insufficient, the alternative is to deny-list `src/lib/{score,golden-hour,locations}.ts`. Score tuning then becomes a human commit. That is a product trade-off for the owner.
- **Node version:** `netlify.toml` sets `NODE_VERSION = "22"` and `package.json` requires `>=22.12.0`. Check that the Netlify image's Node 22 is ≥ 22.12 (*unverified here*).
- **devDependencies:** the gate needs `typescript`, `vitest` and `happy-dom` at build time. Don't set `NODE_ENV=production` in the Netlify build environment: npm then skips devDependencies, and the build fails (closed, but fails). *Verify against Netlify's "manage dependencies" docs.*

## Alternatives considered

| Option | Why not |
|---|---|
| GitHub Actions with required status checks on `main` | Required checks block direct pushes, so the token would need a PR flow, which D-004 rejects. It also needs Workflows permission, which D-006 excludes. |
| Deploy Preview, then promote | That's the PR/preview flow D-004 rejected |
| Run tsc and vitest inside the approve function before committing | It needs the full tree and `node_modules` in a 60 s / 1024 MB sync function. It's slow, fragile and duplicates the build |
| No automated gate, review only | One missed line in a diff could ship a broken booking form or a leaked key straight to clients |

## Follow-ups (routed by the orchestrator)

- `qa-engineer`: guards for C-1 (blueprint == schema == pinned list, booking and, once added, questionnaire), the price table, the type-only import rule (decision 5) and the `src/lib` purity tokens (residual risk, control 2).
- `security-expert`: rule on the residual risk above and on the S-8 banner extension.
- `netlify-engineer`: confirm that Netlify's Node 22 is ≥ 22.12 and that devDependencies install. Confirm in the docs that a failed build keeps the previous deploy.
- `orchestrator`: decide the C-7 change (function tests in `build`).
