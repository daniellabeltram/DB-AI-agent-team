---
name: netlify-config-deploy
description: netlify.toml, environment variables and secrets, Netlify Forms setup and email notifications, continuous deployment from main, rollbacks, and Free-plan credit limits for PhotobookingTeam. Use when changing build or deploy config, headers, env vars, form detection or notifications, or diagnosing a failed deploy.
user-invocable: false
---

# Netlify config, env vars, secrets and deploys (S7)

Owner: `netlify-engineer`. Shared by `software-architect`, `security-expert`, `agent-console-engineer` and `supabase-auth-engineer`.

Sources: https://docs.netlify.com/build/configure-builds/file-based-configuration/ · https://docs.netlify.com/build/functions/environment-variables/ · https://docs.netlify.com/build/environment-variables/secrets-controller/ · https://docs.netlify.com/manage/forms/setup/ · (two sites, read 2026-12-01: https://docs.netlify.com/build/configure-builds/monorepos/ · https://docs.netlify.com/build/configure-builds/ignore-builds/ · https://docs.netlify.com/manage/accounts-and-billing/billing/billing-for-credit-based-plans/how-credits-work/)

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
- Scope: **Functions**. Mark secrets with *Contains secret values* or `netlify env:set NAME value --secret`. **Verified (read 2026-12-01):** scopes are a **Pro and Enterprise** feature. On Free every variable applies to all scopes, so a variable is visible to the build as well as to functions. The design doesn't depend on scoping, because the build runs no proposal-editable code (`docs/api.md` §7, ADR-008). Don't promise scoping to the owner on Free.
- **Changes apply only after a new deploy.**
- Variables: `ANTHROPIC_API_KEY`, `GITHUB_TOKEN`, `GITHUB_OWNER`, `GITHUB_REPO`, `GITHUB_BRANCH=main`, `CONSOLE_PASSWORD_HASH`, `SESSION_SECRET`, `JOB_INVOKE_SECRET`, `CLAUDE_DAILY_TOKEN_BUDGET`, optional `OPEN_METEO_API_KEY`.
- Never a `VITE_` secret. Free plan has no secret "smart detection", so CI greps `dist/` for `sk-ant-`, `github_pat_` and `ghp_`.

## Netlify Forms (D-002, D-003)

1. Turn on **form detection** (Forms → Enable form detection), then redeploy. Detection is per site.
2. `index.html` has hidden blueprint forms `booking` and `questionnaire` with `data-netlify="true"` and `netlify-honeypot="bot-field"`, listing **every** field.
3. Forms → *Submission notifications* → *Add notification* → **Email notification** to the photographer.
4. Limits: 8 MB per request; uploads (unused) time out after 30 s.
5. Turn on 2FA on the Netlify account (it's the booking inbox). Delete old submissions on the agreed retention schedule.

## Deploys (D-004, D-005)

- Continuous deployment from `main`. Every push, including Agent Console Approve, is a **production deploy**.
- A failed build never replaces the live site. **Instant rollback** in the UI (Deploys → pick a deploy → Publish) is the undo, followed by a revert commit. A rollback is free; a later Git-triggered deploy overwrites it unless auto publishing is locked.
- Free plan: **300 credits a month, a hard limit.** A successful production deploy costs **15 credits**; failed deploys, rollbacks, previews and branch deploys cost 0. When the balance runs out, **every project pauses** (the booking site included). Watch the usage page, batch approvals, and keep the ignore rules in place. No region or memory changes; no site password; background functions, Forms, Blobs and rate limiting are available.

## Diagnose a failed deploy

Read the deploy log → reproduce with `npm ci && npm run build` → check the Node version and that the functions bundle includes `.claude/agents` → check env var scopes → fix in a normal commit.

## Planned (D-009, not built): two sites

Planned (D-009 amendment A1, not built). The v1 rules above stay in force until the single cutover commit (R-29). Full detail: `knowledge/netlify-engineer/docs/two-sites-one-repo.md` and `docs/03-architecture-netlify.md` §6. Pins: V2-C4, V2-C6 and V2-C11 in `docs/plans/v2-auth-build-plan.md` §3.

- **Two sites, one repo:** the main site (`<main-host>`) and the auth site (`<auth-host>`, `console.html` and `auth.html` only, every console function, the console secrets). Each site has its own `netlify.toml` in a package directory set in the UI (`/sites/main`, `/sites/auth`), and no root `netlify.toml`. Build `npm run build:auth` on the auth site.
- **Functions split by directory:** main `/netlify/functions` (`forecast` only); auth `/netlify/functions-auth`.
- **Ignore rules on both sites** (default ignores nothing when base is root). Scripts fail toward building, skip only when every changed path is on that site's other side, and never skip on `.claude/**` for the auth site.
- **Credits:** two sites on Free are viable but tight. Each push that builds both sites costs 30 credits, so about 9 pushes a month with no traffic. Set a planning cap (about 150 credits of deploys a month).
- **Env:** `CONSOLE_PASSWORD_HASH` and `SESSION_SECRET` stay **permanently on the auth site** (R-28). The main site holds no console variable. No team-shared variables on Free.
- **No new env vars (R-1, V2-C4).** The project URL and the **publishable** key live in the deny-listed `src/content/supabase-config.ts`, not in Netlify. Banned names in any scope (`src/`, `netlify/`, `.env.example`, `netlify.toml`): `SUPABASE_SECRET_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SERVICE_ROLE_KEY`, `SUPABASE_JWT_SECRET`, `VITE_SUPABASE_*`. Never a `sb_secret_…` key or the legacy `service_role` key, in any scope.
- **Retirement (R-28, R-29):** after the 14-day soak, delete every console variable from the **main** site, revoke old keys, purge `auth/*` from the main site's `console` store, then one cleanup commit. `CONSOLE_PASSWORD_HASH` and `SESSION_SECRET` are not retired. `JOB_INVOKE_SECRET` stays.
- **CSP (R-13 as amended, V2-C6): one policy per site.** The auth site adds only the exact host: `connect-src 'self' https://<project-ref>.supabase.co`. No `*.supabase.co` and no Google host. The main site has no Supabase host.
- **Redirects and headers:** main → auth 301s for `/login`, `/signup`, `/account*`, `/console*` (query strings are kept on 301); `/auth/*` → 404 on main. Auth site: `/console*` → `console.html`, `/*` → `auth.html`, status 200, no cross-origin redirect. Headers `Cache-Control: no-store`, `X-Robots-Tag: noindex`, `Cross-Origin-Opener-Policy: same-origin`, `Referrer-Policy: no-referrer` on the auth paths. Whether these beat the site-wide `/*` `Referrer-Policy` is still **unverified**: run `curl -I` on each path after the first deploy, and escalate to `security-expert` if the `/*` value wins.
- **Supabase dashboard (owner, not Netlify; R-22):** Site URL = `https://<auth-host>/auth/callback`. Redirect allow-list = exactly `/auth/callback`, `/auth/confirm`, `/auth/reset-password` and `/console/callback` on the auth host. `<main-host>` appears nowhere. No wildcards. `localhost` only in a separate dev project. No preview or branch origins (D-004).
- **Service worker (main site only, `src/sw.ts`, human-reviewed; V2-C6):** network-only for `/console*`, `/auth/*`, `/login`, `/signup` and `/account*`. Bypass any same-origin GET carrying `code`, `token_hash`, `access_token`, `refresh_token`, `error`, `error_code` or `error_description`. The auth site has no service worker.
- **Previews off on both sites** (D-004; they cost 0 credits, so this is for the decision, not the budget).
- **Free plan (D-005):** no Netlify feature changes. Supabase bills separately: Free projects pause after 7 days of low activity (plan §5.1), which locks the owner out of the console and client sign-in. A Netlify pause takes down both sites.
- **Still unverified:** whether a root `netlify.toml` reaches a site with its own package directory; whether a static import from outside the functions directory is bundled; HSTS on the second site; the `curl -I` header precedence above; whether form posts are rejected while paused; the Supabase endpoint paths (JWKS, `/auth/v1/user`, the `profiles` REST path). (Query strings pass through on 200, 301 and 302 redirects and rewrites: verified, redirects page.)
