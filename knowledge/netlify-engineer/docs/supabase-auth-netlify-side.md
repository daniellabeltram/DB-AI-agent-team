# Supabase Auth: the Netlify side (planned v2, D-009, not built)

Status: **Planned (D-009, not built).** The v1 console password gate stays live until the single cutover commit (R-29; V2 build plan §7). Written 2026-12-01 for Wave A (A4), updated in Wave B2, and rewritten in Wave D2 for option D (two Netlify sites, plan §7, rulings R-20…R-40). The two-site mechanism and its sources are in `knowledge/netlify-engineer/docs/two-sites-one-repo.md`.

## Sources and what was verified

| Source | Status on 2026-12-01 |
|---|---|
| https://docs.netlify.com/build/functions/environment-variables/ (scopes, values apply at deploy, netlify.toml not available to functions, `URL`) | **Verified** (Wave D2 read, saved Markdown copy) |
| https://docs.netlify.com/build/environment-variables/overview/ (site vs shared variables, scopes Pro only) | **Verified** |
| https://docs.netlify.com/build/configure-builds/monorepos/ (package directory, config lookup order, root config applies to all sites) | **Verified** |
| https://docs.netlify.com/build/configure-builds/ignore-builds/ (exit 0 skips, exit 1 builds) | **Verified** |
| https://docs.netlify.com/manage/routing/redirects/redirect-options/ (query strings pass through on 200, 301 and 302) | **Verified** |
| https://docs.netlify.com/build/configure-builds/file-based-configuration/ (redirects and headers are global; `included_files` relative to base) | **Verified** |
| https://docs.netlify.com/manage/forms/setup/ (form detection per site) | **Verified** |
| https://docs.netlify.com/manage/accounts-and-billing/billing/billing-for-credit-based-plans/how-credits-work/ (300 credits, hard limit, pause of all projects, 15 per production deploy) | **Verified** |
| CSP `connect-src` and `form-action` scope | Our analysis (`headers.md`). Check against https://www.w3.org/TR/CSP3/ when reachable (*Unverified this session*) |
| Header precedence (a specific `[[headers]]` block vs the site-wide `/*` value of the same name) | **Unverified:** not in the 2026-12-01 pages. Test with `curl -I` after the first deploy |
| Supabase: redirect URLs, Site URL, keys, SMTP, plan limits | Plan §5.1 and the Supabase pages in Wave D (`docs/plans/supabase-auth-plan.md` §7). Not re-read in Wave D2 |
| Supabase endpoint paths (JWKS, `/auth/v1/user`, the `profiles` REST path) | *Unverified:* build-time check (plan §7.6) |

## Rulings that bind this side (plan §7)

- **R-1:** no `SUPABASE_*` env vars. The project URL and the publishable key live in the deny-listed `src/content/supabase-config.ts`.
- **R-20:** two Netlify sites from the same repo. The **main site** (`<main-host>`) serves the PWA, Forms and `/api/forecast`. The **auth site** (`<auth-host>`) serves `console.html`, `auth.html` and every console function and console secret.
- **R-21:** the auth site serves only deny-listed output. It never redirects to another origin, and unknown paths get `auth.html`. The main site has no Supabase host, and `/login`, `/signup`, `/account*` and `/console*` answer 301 to the auth host, while `/auth/*` answers 404.
- **R-22 (supersedes R-9's host and list):** Site URL = `https://<auth-host>/auth/callback`. The redirect allow-list is exactly `https://<auth-host>/auth/callback`, `/auth/confirm`, `/auth/reset-password` and `/console/callback`. `<main-host>` appears nowhere in Supabase.
- **R-28 (supersedes R-15's env retirement):** `CONSOLE_PASSWORD_HASH` and `SESSION_SECRET` stay **permanently, on the auth site only**. Every console variable is set on the auth site only, never team-shared.
- **R-29:** cutover, soak and rollback with two sites. The main site keeps its v1 console variables and its v1 `console` store during the 14-day soak. After the soak, delete the console variables from the **main** site.

## Answers for the plan (Netlify parts)

**Q7 · CSP (per site, R-13 as amended).** The auth site's one policy is the v1 `/*` policy with one change: `connect-src 'self' https://<project-ref>.supabase.co` (the exact host, never `*.supabase.co`). No Google host is needed, because Google sign-in is a top-level navigation. `connect-src` doesn't govern navigations, and `form-action` doesn't govern `fetch`. The main site keeps the v1 CSP with no Supabase host. (Our analysis, not a quoted doc.)

**Q8 · Rewrites and callback (Netlify side).** Auth site, in this order (specific first; status 200; no `force`): `/console` and `/console/*` → `/console.html` (this covers `/console/callback`, R-22); `/*` → `/auth.html`, which handles `/login`, `/signup`, `/account`, `/auth/callback`, `/auth/confirm`, `/auth/reset-password` and any unknown path (not-found state, R-21). The main site has no rewrite to `auth.html`. The code exchange, the `next` check and `history.replaceState` happen in app code (`src/auth/**`), not in Netlify config. The query string passes through on rewrites and on the main site's 301s (redirect-options, "Query parameters": 200, 301 and 302). Whether a function route still wins over the `/*` rewrite is *unverified* — test `/api/console/*` on the auth site after the first deploy.

**Q10 · Auth emails.** Netlify doesn't send them. Supabase sends auth emails from its own sender, or from a custom SMTP set in the Supabase dashboard (R-31). Netlify Forms notifications (D-003) are a separate channel and are unaffected.

**Q17 · Browser URL and key (Netlify part).** Ruled by R-1: the URL and the publishable key come from the deny-listed `src/content/supabase-config.ts`. No Netlify variable and no `VITE_` variable. Because no Supabase value is set in Netlify, the secret flag question does not arise.

## Env var rules for v2 (per site, R-28)

| Name | Main site | Auth site | Notes |
|---|---|---|---|
| `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` | — | — | **Not created** (R-1). Values come from `src/content/supabase-config.ts` |
| `CONSOLE_PASSWORD_HASH` | **none** (removed after the soak) | Functions, secret. **Permanent** | Unlocks the console and checks every Approve (R-25, R-26). Changing it cancels every unlock (`pwv`) |
| `SESSION_SECRET` | **none** (removed after the soak) | Functions, secret. **Permanent** | Derives the lockout key `k_ip` and the `pwv` key (R-28). The cookie and CSRF keys retire |
| `JOB_INVOKE_SECRET` | none | Functions, secret | Stays (background invocation) |
| `ANTHROPIC_API_KEY`, `GITHUB_TOKEN`, `GITHUB_OWNER/REPO/BRANCH`, `CLAUDE_DAILY_TOKEN_BUDGET` | none | Functions (as v1) | Console variables, auth site only. New key and PAT recommended (R-28) |
| `OPEN_METEO_API_KEY` | optional | none | Only what `/api/forecast` needs |

**Verified facts behind this table (read 2026-12-01):**
- Scopes are Pro/Enterprise only. On Free, every variable applies to builds and functions (env-functions; env-overview).
- Shared (team) variables are Pro only, so each site holds its own copies (credits-plans table).
- Variables in `netlify.toml` are not available to functions (env-functions).
- Values apply at deploy time (env-functions).
- `URL` is available to functions and equals the site's main address (its custom domain if set) (env-functions). The Origin check does not need it: it uses `AUTH_ORIGIN` from `src/content/site-origins.ts`.

Banned in any scope (V2-C4), in `src/`, `netlify/`, `.env.example` and `netlify.toml`: `SUPABASE_SECRET_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SERVICE_ROLE_KEY`, `SUPABASE_JWT_SECRET`, `VITE_SUPABASE_*`. Never a `sb_secret_…` key or the legacy `service_role` key, in any scope. The v2 build adds no variables, so nothing needs setting before the cutover deploy.

## Redirect and header snippets (planned, deny-listed config files)

**Main site** (`sites/main/netlify.toml` after the cutover; the root file until then, see `two-sites-one-repo.md` item 2):

```toml
[[redirects]]
  from = "/login"
  to = "https://<auth-host>/login"
  status = 301
[[redirects]]
  from = "/signup"
  to = "https://<auth-host>/signup"
  status = 301
[[redirects]]
  from = "/account"
  to = "https://<auth-host>/account"
  status = 301
[[redirects]]
  from = "/account/*"
  to = "https://<auth-host>/account/:splat"
  status = 301
[[redirects]]
  from = "/console"
  to = "https://<auth-host>/console"
  status = 301
[[redirects]]
  from = "/console/*"
  to = "https://<auth-host>/console/:splat"
  status = 301
```

Query strings pass through on 301 (redirect-options). *Unverified:* the `/auth/*` answer on the main site (V2-C6 says 404). Use a status-404 rule that the docs confirm, or let the main site's own not-found page answer. Check with `curl -I`. Whether `:splat` in a full-URL `to` is substituted as shown is also *unverified* for this exact case (the docs show `:placeholder` and `*` forms; check with `curl -I` on `/console/x` after the first deploy).

**Auth site** (`sites/auth/netlify.toml`):

```toml
[build]
  command = "npm run build:auth"
  publish = "dist-auth"

[functions]
  directory = "/netlify/functions-auth"
  node_bundler = "esbuild"
  included_files = ["/.claude/agents/*.md", "/.claude/skills/*/SKILL.md"]

[[redirects]]
  from = "/console*"
  to = "/console.html"
  status = 200
[[redirects]]
  from = "/*"
  to = "/auth.html"
  status = 200

[[headers]]
  for = "/*"
  [headers.values]
    Content-Security-Policy = "default-src 'self'; connect-src 'self' https://<project-ref>.supabase.co; img-src 'self' data:; style-src 'self'; script-src 'self'; frame-ancestors 'none'; form-action 'self'; base-uri 'self'"
    Cache-Control = "no-store"
    X-Robots-Tag = "noindex"
    Cross-Origin-Opener-Policy = "same-origin"
    Referrer-Policy = "no-referrer"
```

Notes:
- Headers and redirects are global to the file (file-config). The auth site has no service worker, no manifest, and detection off in Forms.
- Hashed assets may be cached. Nell pins that when the build exists (V2-C6).
- Whether these values beat any site-wide default is *unverified*. Run `curl -I` on each path after the first deploy. If a value is overridden, stop and escalate to `security-expert`.
- The callback URL carries `code` or `token_hash`, so `Referrer-Policy: no-referrer` must hold on `/console/callback` and the `/auth/*` paths.

## Supabase dashboard values the owner sets (no Netlify change; R-22)

- Site URL: `https://<auth-host>/auth/callback`
- Redirect allow-list (exact): `https://<auth-host>/auth/callback`, `https://<auth-host>/auth/confirm`, `https://<auth-host>/auth/reset-password`, `https://<auth-host>/console/callback`
- `<main-host>` appears nowhere. No wildcards. No preview or branch origins (D-004). `localhost` only in a separate dev Supabase project.
- Email templates build links from `{{ .RedirectTo }}` and `token_hash`, not from `{{ .SiteURL }}` plus a path (R-22).

## Deploy-day checks (run on the first deploy)

1. `curl -I` on `/console`, `/console/x`, `/console/callback`, `/login`, `/signup`, `/account/x` and `/auth/callback` on the auth host. Confirm the four headers, including `Referrer-Policy: no-referrer`, on each.
2. `curl -I` on `/auth/callback?code=test` on the auth host. Confirm `auth.html` receives the query string (the rewrite keeps it).
3. On the main host, `curl -I` on `/login`, `/console/x` and `/auth/x`: expect a 301 to the auth host (keeping the path and query string) and a 404.
4. On the auth host, `curl -I` on `/api/console/agents` without a token: expect the function's 401, not `auth.html`.
5. Confirm the auth site's CSP shows the exact Supabase host and no wildcard, and the main site's CSP has no Supabase host.
6. Confirm that no `data-netlify` attribute and no `/sw.js` appears in the auth site's output (Tess's `guard:dist`).

## Free-plan impact (D-005)

- No Netlify feature beyond the Free plan is needed. Two sites are within the 500-project limit. The 300-credit monthly allowance is shared by both sites, and a push that builds both costs 30 credits (`two-sites-one-repo.md`, "Credit budget"). Run the budget check before the cutover.
- Running out of credits pauses **every** project, including the booking site (credits-how).
- Each `/api/console/*` request adds a cached JWKS lookup, a `/auth/v1/user` call on POST routes and one role read. Function run time grows by about one round trip. Not measured.
- The Supabase client library grows the auth bundle, not the main app shell (the main site has no Supabase client). Measure before and after.
- Supabase has its own plan and bill. Free projects pause after 7 days of low activity (plan §5.1), which locks out both the console and client sign-in (booking still works). The tier is an owner decision (plan §5.4 Q2).

## Common mistakes

- Creating `SUPABASE_URL` or `SUPABASE_PUBLISHABLE_KEY` in Netlify (R-1). The values belong in `src/content/supabase-config.ts`.
- Putting any console variable on the main site, or making one team-shared (R-28).
- Deleting `CONSOLE_PASSWORD_HASH` or `SESSION_SECRET` from the auth site. They are permanent (R-28). Deleting them also cancels every unlock.
- Using `*.supabase.co` in the CSP. Use the exact project host.
- Adding a Google host to `connect-src`. It isn't needed for a navigation.
- Setting any `VITE_SUPABASE_*` variable, or any `sb_secret_` or `service_role` value anywhere.
- Adding a wildcard or a preview origin to the Supabase redirect list, or putting `<main-host>` on it.
- Leaving a root `netlify.toml` in place without checking whether it reaches the auth site (monorepos says root settings apply to all sites).
- Trusting any header value without the `curl -I` check.
