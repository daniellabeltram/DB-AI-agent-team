---
name: netlify-config-deploy
description: netlify.toml, environment variables and secrets, Netlify Forms setup and email notifications, continuous deployment from main, rollbacks, and Free-plan credit limits for PhotobookingTeam. Use when changing build or deploy config, headers, env vars, form detection or notifications, or diagnosing a failed deploy.
user-invocable: false
---

# Netlify config, env vars, secrets and deploys (S7)

Owner: `netlify-engineer`. Shared by `software-architect`, `security-expert`, `agent-console-engineer` and `supabase-auth-engineer`.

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

Planned (D-009, not built). The v1 rules above stay in force until the single cutover commit (R-15; V2 build plan §7). Full detail: `docs/03-architecture-netlify.md` §2, §5 and §6, and `knowledge/netlify-engineer/docs/supabase-auth-netlify-side.md`. Rulings: `docs/plans/supabase-auth-plan.md` §5 (R-1, R-9, R-13, R-15); pinned contracts V2-C4 and V2-C6 in `docs/plans/v2-auth-build-plan.md` §3.

- **No new env vars (R-1, V2-C4).** The project URL and the **publishable** key live in the deny-listed `src/content/supabase-config.ts`, not in Netlify. Banned names in any scope (`src/`, `netlify/`, `.env.example`, `netlify.toml`): `SUPABASE_SECRET_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SERVICE_ROLE_KEY`, `SUPABASE_JWT_SECRET`, `VITE_SUPABASE_*`. Never a `sb_secret_…` key or the legacy `service_role` key, in any scope.
- **Retire after the 14-day soak (R-15).** `CONSOLE_PASSWORD_HASH` and `SESSION_SECRET` stay set during the soak, so an Instant rollback still gives a working v1 console. Delete them in the post-soak cleanup. Under fallback (b) they stay. `JOB_INVOKE_SECRET` stays.
- **CSP (R-13, V2-C6): one site-wide policy, no per-path CSP.** Add only the exact host: `connect-src 'self' https://<project-ref>.supabase.co`. No `*.supabase.co` and no Google host. Google sign-in is a top-level navigation on `auth.html`.
- **Rewrites (V2-C6, no `force`, status 200):** `/console*` → `/console.html`; `/login`, `/signup`, `/account*`, `/auth/*` → `/auth.html`.
- **Headers (V2-C6)** on `/console`, `/console/*`, `/login`, `/signup`, `/account*`, `/auth/*`: `Cache-Control: no-store`, `X-Robots-Tag: noindex`, `Cross-Origin-Opener-Policy: same-origin`, `Referrer-Policy: no-referrer`. Whether these win over the site-wide `/*` `Referrer-Policy` is **unverified** (docs.netlify.com was unreachable on 2026-12-01). Run `curl -I` on each path after the first deploy. If the `/*` value wins, stop and escalate to `security-expert`; don't patch it silently.
- **Supabase dashboard (owner, not Netlify; R-9):** Site URL = `https://<production-domain>/auth/callback`. Redirect allow-list = exactly `/auth/callback`, `/auth/confirm` and `/auth/reset-password` on the production domain. No wildcards. `localhost` only in a separate dev project. No preview or branch origins (D-004).
- **Service worker (`src/sw.ts`, human-reviewed; V2-C6):** network-only for `/console*`, `/auth/*`, `/login`, `/signup` and `/account*`. Bypass any same-origin GET carrying `code`, `token_hash`, `access_token`, `refresh_token`, `error`, `error_code` or `error_description`.
- **Free plan (D-005):** no Netlify feature changes. Supabase bills separately: Free projects pause after 7 days of low activity (plan §5.1), which locks the owner out of the console until the project is resumed.
- **Still to check before the build (unverified this session):** the Supabase endpoint paths (JWKS, `/auth/v1/user`, the `profiles` REST path); whether a rewrite keeps the callback's query string (`code`, `token_hash`); whether Netlify serves `/console` and `/login` from the `.html` files directly, and whether the header rules still match there.
