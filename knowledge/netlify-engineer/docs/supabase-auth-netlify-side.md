# Supabase Auth: the Netlify side (planned v2, D-009, not built)

Status: **Planned (D-009, not built).** The v1 console password gate stays live until the single cutover commit (R-15; V2 build plan §7). Written 2026-12-01 for Wave A (task A4) and updated in Wave B2 to apply the rulings in `docs/plans/supabase-auth-plan.md` §5 (R-1, R-9, R-13, R-15) and the pinned contracts V2-C4 and V2-C6 in `docs/plans/v2-auth-build-plan.md` §3.

## Sources and what was verified

| Source | Status this session |
|---|---|
| https://docs.netlify.com/build/functions/environment-variables/ (scopes, values apply at deploy) | Read 2026-11-30 (see `env-vars-and-secrets.md`). **Not re-read 2026-12-01:** `docs.netlify.com` did not resolve from the session (DNS error) |
| https://docs.netlify.com/build/environment-variables/secrets-controller/ (secret scanning) | Read 2026-11-30. Only relevant to marked values; no Supabase value is set in Netlify under R-1, so the question is moot for v2 |
| https://docs.netlify.com/manage/routing/headers/ (headers apply only to static files; functions set their own) | Read 2026-11-30 (see `headers.md`). **Not re-read 2026-12-01.** Whether a more specific header block overrides the site-wide `/*` value of the same name: **unverified** |
| https://docs.netlify.com/manage/routing/redirects/ (SPA fallback, `force`, query strings on rewrites, pretty URLs) | Read 2026-11-30 as used by the v1 `netlify.toml`. Query-string pass-through on rewrites and the pretty-URL behaviour for `/console` and `/login`: **unverified** |
| Supabase: redirect URLs, Site URL, API keys, JWT signing keys, SMTP, plan limits | Conrad's saved official pages (plan §5.1, read 2026-12-01; the folder is not in this checkout). `supabase.com` was not reachable from this task. Endpoint paths (JWKS, `/auth/v1/user`, `profiles` REST) come from plan §2 Q2 and need a build-time check |
| CSP `connect-src` and `form-action` scope | Our analysis (see `headers.md`). Check against https://www.w3.org/TR/CSP3/ when reachable |

## Rulings that bind this side (plan §5, B1)

- **R-1:** no `SUPABASE_*` env vars. The project URL and the publishable key live in the deny-listed `src/content/supabase-config.ts`.
- **R-9:** Site URL `https://<production-domain>/auth/callback`; the redirect allow-list is exactly three URLs; no previews; `localhost` only in a separate dev project.
- **R-13:** one site-wide CSP; COOP, `no-referrer`, `no-store` and `noindex` on the console and auth paths.
- **R-15:** `CONSOLE_PASSWORD_HASH` and `SESSION_SECRET` are retired after the 14-day soak.

## Answers for the plan (Netlify parts)

**Q7 · CSP.** The planned policy is the v1 `/*` policy with one change: `connect-src 'self' https://<project-ref>.supabase.co` (the exact host, never `*.supabase.co`). No Google host is needed, because Google sign-in is a top-level navigation (Supabase `/authorize` → Google → Supabase callback → `/auth/callback`). `connect-src` doesn't govern navigations, and `form-action` doesn't govern `fetch`. `img-src` stays unchanged (no avatars). Our analysis, not a quoted doc.

**Q8 · Rewrites and callback (Netlify side).** V2-C6 rewrites, status 200, no `force`: `/console*` → `/console.html`; `/login`, `/signup`, `/account*` and `/auth/*` → `/auth.html`. `/auth/callback`, `/auth/confirm` and `/auth/reset-password` are paths that `auth.html` handles. The code exchange, the `next` check and `history.replaceState` happen in app code (`src/auth/**`), not in Netlify config. The Supabase allow-list holds the three exact URLs (R-9).

**Q10 · Auth emails.** Netlify doesn't touch this. Supabase sends the auth emails from its own sender or a custom SMTP set in the Supabase dashboard. Netlify Forms notifications (D-003) are a separate channel and are unaffected. Not a Netlify concern beyond the cost question for the owner (plan §5.4 Q4).

**Q17 · Browser URL and key (Netlify part).** Ruled by R-1: the URL and the publishable key come from the deny-listed `src/content/supabase-config.ts`. No Netlify variable, no `VITE_` variable. Because no Supabase value is set in Netlify, the secret flag question does not arise.

## Env var rules for v2

| Name | Scope | Secret flag | Notes |
|---|---|---|---|
| `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` | none | — | **Not created** (R-1). The values come from `src/content/supabase-config.ts` |
| `CONSOLE_PASSWORD_HASH` | Functions | on | Kept during the soak; deleted in the post-soak cleanup, 14 days after cutover (R-15). Kept under fallback (b) |
| `SESSION_SECRET` | Functions | on | Same timing as above. Under the chosen design nothing derives keys from it (R-8). Kept under fallback (b) |
| `JOB_INVOKE_SECRET` | Functions | on | **Stays** (background invocation, Q14) |
| `ANTHROPIC_API_KEY`, `GITHUB_*`, `CLAUDE_DAILY_TOKEN_BUDGET`, `OPEN_METEO_API_KEY` | unchanged | unchanged | |

Banned in any scope (V2-C4), in `src/`, `netlify/`, `.env.example` and `netlify.toml`: `SUPABASE_SECRET_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SERVICE_ROLE_KEY`, `SUPABASE_JWT_SECRET`, `VITE_SUPABASE_*`. Never a `sb_secret_…` key or the legacy `service_role` key, in any scope. Values apply only at deploy time. The v2 build adds no variables, so nothing needs setting before the cutover deploy.

## Redirect and header snippets (planned, deny-listed `netlify.toml`)

Rewrites (V2-C6, no `force`, status 200):

```toml
[[redirects]]
  from = "/console*"
  to = "/console.html"
  status = 200
[[redirects]]
  from = "/login"
  to = "/auth.html"
  status = 200
[[redirects]]
  from = "/signup"
  to = "/auth.html"
  status = 200
[[redirects]]
  from = "/account*"
  to = "/auth.html"
  status = 200
[[redirects]]
  from = "/auth/*"
  to = "/auth.html"
  status = 200
```

Headers (V2-C6): on `/console`, `/console/*`, `/login`, `/signup`, `/account*` and `/auth/*`, one block per path, with the same values:

```toml
[[headers]]
  for = "/auth/*"
  [headers.values]
    Cache-Control = "no-store"
    X-Robots-Tag = "noindex"
    Cross-Origin-Opener-Policy = "same-origin"
    Referrer-Policy = "no-referrer"
```

The callback URL carries `code` or `token_hash`, so the referrer must never carry it. Whether these per-path values beat the site-wide `/*` `Referrer-Policy` (`strict-origin-when-cross-origin`) is **unverified**. If the `/*` value wins, stop and escalate to `security-expert`.

## Supabase dashboard values the owner sets (no Netlify change; R-9)

- Site URL: `https://<production-domain>/auth/callback`
- Redirect allow-list (exact): `https://<production-domain>/auth/callback`, `https://<production-domain>/auth/confirm`, `https://<production-domain>/auth/reset-password`
- No wildcards. No preview or branch origins (D-004). `localhost` only in a separate dev Supabase project.

## Deploy-day checks (unverified items; run on the first deploy)

1. `curl -I` on `/console`, `/console/x`, `/login`, `/signup`, `/account/x` and `/auth/callback`. Confirm the four headers, including `Referrer-Policy: no-referrer`, on each.
2. Request `/auth/callback?code=test`. Confirm `auth.html` receives the query string (the rewrite keeps it).
3. Confirm `/console` and `/login` (no trailing segment) get the same headers as the rewritten target.
4. Confirm the CSP header shows `connect-src 'self' https://<project-ref>.supabase.co` and no wildcard.

## Free-plan impact (D-005)

- No new Netlify feature. Nothing paid is needed.
- Each `/api/console/*` request adds a cached JWKS lookup, a `/auth/v1/user` call on POST routes and one role read. Function run time grows by about one round trip. Not measured.
- The Supabase client library grows the app shell, which the service worker precaches. Measure before and after.
- Supabase has its own plan and bill. Free projects pause after 7 days of low activity (plan §5.1), which locks the owner out of the console until the project is resumed. The tier is an owner decision (plan §5.4 Q2).

## Common mistakes

- Creating `SUPABASE_URL` or `SUPABASE_PUBLISHABLE_KEY` in Netlify (R-1). The values belong in `src/content/supabase-config.ts`.
- Using `*.supabase.co` in the CSP. Use the exact project host.
- Adding a Google host to `connect-src`. It isn't needed for a navigation.
- Setting any `VITE_SUPABASE_*` variable, or any `sb_secret_` or `service_role` value anywhere.
- Adding a wildcard or a preview origin to the Supabase redirect list.
- Deleting `CONSOLE_PASSWORD_HASH` or `SESSION_SECRET` before the 14-day soak ends (a rollback needs them).
- Trusting the `/*` `Referrer-Policy` for the auth paths without the `curl -I` check.
