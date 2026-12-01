---
name: netlify-config-deploy
description: netlify.toml, environment variables and secrets, Netlify Forms setup and email notifications, continuous deployment from main, rollbacks, and Free-plan credit limits for PhotobookingTeam. Use when changing build or deploy config, headers, env vars, form detection or notifications, or diagnosing a failed deploy.
user-invocable: false
---

# Netlify config, env vars, secrets and deploys (S7)

Owner: `netlify-engineer`. Shared by `software-architect`, `security-expert` and `agent-console-engineer`.

Sources: https://docs.netlify.com/build/configure-builds/file-based-configuration/ · https://docs.netlify.com/build/functions/environment-variables/ · https://docs.netlify.com/build/environment-variables/secrets-controller/ · https://docs.netlify.com/manage/forms/setup/

## netlify.toml essentials

```toml
[build]
  command = "npm run build"
  publish = "dist"
[functions]
  directory = "netlify/functions"
  node_bundler = "esbuild"
  included_files = [".claude/agents/*.md", ".claude/skills/*/SKILL.md"]   # Agent Console lists agents and skills from these
```

Plus security headers (CSP `connect-src 'self'` and `style-src 'self'`, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`), `Cache-Control: no-cache` for `/sw.js`, and `no-store` + `X-Robots-Tag: noindex` for `/console` and `/console/*`. The real file is `netlify.toml` (the starter is in `docs/03-architecture-netlify.md` §6). `netlify.toml` is **deny-listed** for Agent Console proposals; change it only in human-reviewed commits.

## The build is the gate (ADR-008, H-1)

`npm run build` = `typecheck && guard:src && vite build && guard:dist` (`package.json`; `docs/adr/008-build-as-gate.md`). **No tests run in the Netlify build**: Vitest executes code a console proposal can edit, and the Netlify build may see every env var. Tests (`npm test`, `npm run test:e2e`) run locally and in a secrets-free GitHub Actions alarm workflow (`docs/ci/test.yml`, which the owner commits). A check that must block a deploy goes in `tests/guards/` (parse-only, deny-listed). Don't set `NODE_ENV=production` in the build environment (npm would skip the devDependencies that `typescript` and `vite` need). A failed build keeps the previous deploy live.

## Environment variables

- Set them in the UI, CLI or API, **not** in `netlify.toml` (functions can't see those).
- Scope: **Functions**. Mark secrets with *Contains secret values* or `netlify env:set NAME value --secret`. **Caveat (H-1):** per-scope env vars may need a paid plan; on Free, every variable may also be visible to the build. The design doesn't depend on scoping, because the build runs no proposal-editable code (`docs/api.md` §7, ADR-008). `netlify-engineer` is confirming this in the UI, so don't promise scoping to the owner.
- **Changes apply only after a new deploy.**
- Variables: `ANTHROPIC_API_KEY`, `GITHUB_TOKEN`, `GITHUB_OWNER`, `GITHUB_REPO`, `GITHUB_BRANCH=main`, `CONSOLE_PASSWORD_HASH`, `SESSION_SECRET`, `JOB_INVOKE_SECRET`, `CLAUDE_DAILY_TOKEN_BUDGET`, optional `OPEN_METEO_API_KEY`.
- Never a `VITE_` secret. Free plan has no secret "smart detection", so CI greps `dist/` for `sk-ant-`, `github_pat_` and `ghp_`.

## Netlify Forms (D-002, D-003)

1. Turn on **form detection** (Forms → Enable form detection), then redeploy.
2. `index.html` has hidden blueprint forms `booking` and `questionnaire` with `data-netlify="true"` and `netlify-honeypot="bot-field"`, listing **every** field.
3. Forms → *Submission notifications* → *Add notification* → **Email notification** to the photographer.
4. Limits: 8 MB per request; uploads (unused) time out after 30 s.
5. Turn on 2FA on the Netlify account (it's the booking inbox). Delete old submissions on the agreed retention schedule.

## Deploys (D-004, D-005)

- Continuous deployment from `main`. Every push, including Agent Console Approve, is a **production deploy**.
- A failed build never replaces the live site. **Instant rollback** in the UI (Deploys → pick a deploy → Publish) is the undo, followed by a revert commit.
- Free plan: watch **credit usage** (builds, function calls, bandwidth). Batch changes into fewer approvals. No region or memory changes; no site password; background functions, Forms, Blobs and rate limiting are available.

## Diagnose a failed deploy

Read the deploy log → reproduce with `npm ci && npm run build` → check the Node version and that the functions bundle includes `.claude/agents` → check env var scopes → fix in a normal commit.

## Planned v2: Supabase Auth on Netlify (D-009, not built)

The v1 rules above stay in force until the cutover commit (Q18). Full detail: `docs/03-architecture-netlify.md` §2, §5 and §6, and `knowledge/netlify-engineer/docs/supabase-auth-netlify-side.md`.

- **New Functions env vars (names only, scope Functions, not secret):** `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`. Eero may replace them with an import from the deny-listed `src/content/supabase-config.ts` (Q17). Don't tick the secret flag on them.
- **Never in Netlify:** `sb_secret_…` or the legacy `service_role` key, in any scope.
- **Retire at cutover:** `CONSOLE_PASSWORD_HASH`. `SESSION_SECRET` only when its three derived keys (cookie, CSRF, IP lockout) are all gone. Delete variables only in or after the cutover deploy.
- **CSP:** add only `https://<project-ref>.supabase.co` to `connect-src`. No Google host: sign-in is a top-level navigation.
- **Rewrites (no `force`):** `/login`, `/signup`, `/account*`, `/auth/*` → `/index.html`, status 200.
- **Headers for `/auth/*`:** `no-store`, `noindex`, `Referrer-Policy: no-referrer` (Bastian to confirm).
- **Supabase dashboard (owner, not Netlify):** Site URL = production; redirect URLs = exact `/auth/callback`, `/auth/reset-password`, `/auth/confirm`; no preview or branch origins.
- **Unverified this session:** Supabase and Netlify docs could not be reached. Confirm the Supabase endpoints, JWKS path and secret-scan behaviour against the official docs before the build.
