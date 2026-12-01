# Supabase Auth: the Netlify side (planned v2, D-009, not built)

Status: **Planned (D-009, not built).** The v1 console password gate stays live until the cutover commit (plan §2 Q18). Written 2026-12-01 for plan `docs/plans/supabase-auth-plan.md` Wave A, Nell's task A4.

## Sources and what was verified

| Source | Status this session |
|---|---|
| https://docs.netlify.com/build/functions/environment-variables/ (scopes, values apply at deploy) | Read 2026-11-30 (see `env-vars-and-secrets.md`). **Not re-read 2026-12-01:** `docs.netlify.com` did not resolve from this session |
| https://docs.netlify.com/build/environment-variables/secrets-controller/ (secret scanning) | Read 2026-11-30. The rule that a *marked* secret found in build output can fail the build is **unverified** (not in the earlier note) |
| https://docs.netlify.com/manage/routing/headers/ (headers apply only to static files; functions set their own) | Read 2026-11-30 (see `headers.md`) |
| https://docs.netlify.com/manage/routing/redirects/ (SPA fallback, `force`) | Read 2026-11-30 as used by the v1 `netlify.toml` (fallbacks in place). Re-check the rule for multiple header blocks on the same key: **unverified** |
| https://supabase.com/docs/guides/auth/redirect-urls (Site URL, redirect allow-list, wildcards) | **Unverified:** `supabase.com` did not resolve from this session. Plan §2 Q8 lean only |
| https://supabase.com/docs/guides/api/api-keys (`sb_publishable_` and `sb_secret_`, legacy `service_role`) | **Unverified:** same reason. Plan §1.3 and Q15 lean only |
| CSP `connect-src`, `form-action` scope | Our analysis (see `headers.md`). Check against https://www.w3.org/TR/CSP3/ when reachable |

Re-run this check in a session where both hosts resolve before the build starts.

## Answers for the plan (Netlify parts)

**Q7 · CSP.** Add exactly `https://<project-ref>.supabase.co` to `connect-src`. The planned `/*` policy is otherwise unchanged. No Google host is needed: Google sign-in is a top-level navigation (Supabase `/authorize` → Google → Supabase callback → `/auth/callback`). `connect-src` doesn't govern navigations, and `form-action` doesn't govern `fetch`. `img-src` stays unchanged (no avatars). Our analysis, not a quoted doc.

**Q8 · Redirects and callback (Netlify side).** `/auth/callback` is a real route in the SPA, so it needs the `/auth/*` rewrite to `/index.html` (status 200, no `force`). The exchange of the `code` for a session, and the check that `next` is a same-origin relative path, happen in app code (Piper or Kit), not in Netlify config. The Supabase allow-list holds exact paths only: `/auth/callback`, `/auth/reset-password`, `/auth/confirm`, on the production origin.

**Q10 · Auth emails.** Netlify doesn't touch this. Supabase sends the auth emails (from its own sender or a custom SMTP set in the Supabase dashboard). Netlify Forms notifications (D-003) are a separate channel and unaffected. Not a Netlify concern beyond the cost question for the owner.

**Q17 · Browser URL and key (Netlify part).** The publishable key is designed to be public, so it is not a secret. Keep both Supabase variables **non-secret**. Marking them secret could trip the build's secret scan, because the key appears in `dist/` through the committed browser config (unverified; confirm on the first build). Functions need `SUPABASE_URL` for JWKS and REST. The cleaner option is to import the URL from the deny-listed `src/content/supabase-config.ts` and drop the env var, so there is one source of truth (Eero's call).

## Env var rules for v2

| Name | Scope | Secret flag | Notes |
|---|---|---|---|
| `SUPABASE_URL` | Functions | off | Exact project URL. Or import from `src/content/supabase-config.ts` |
| `SUPABASE_PUBLISHABLE_KEY` | Functions | off | `sb_publishable_…` only |
| `CONSOLE_PASSWORD_HASH` | Functions | on | Retire at cutover |
| `SESSION_SECRET` | Functions | on | Retire only when `k_cookie`, `k_csrf` and `k_ip` are all unused (see `netlify/functions/_lib/auth.ts`) |
| `JOB_INVOKE_SECRET` | Functions | on | **Stays** (background invocation, plan Q14) |
| `ANTHROPIC_API_KEY`, `GITHUB_*`, `CLAUDE_DAILY_TOKEN_BUDGET`, `OPEN_METEO_API_KEY` | unchanged | unchanged | |

Rules: **no `sb_secret_…` and no legacy `service_role` key in Netlify, in any scope.** No `VITE_` prefix for any Supabase value. Values apply only at deploy time, so add the new ones before the deploy that reads them. Keep the retired ones until v2 is accepted, because a rollback to a v1 deploy still reads them.

## Redirect and header snippets (planned, deny-listed `netlify.toml`)

- Rewrites (no `force`): `/login`, `/signup`, `/account*`, `/auth/*` → `/index.html`, status 200.
- Headers for `/auth/*`: `Cache-Control = "no-store"`, `X-Robots-Tag = "noindex"`, `Referrer-Policy = "no-referrer"` (the callback query carries `code` or `token_hash`). Verify with `curl -I` after the first deploy, since header merging across blocks is unverified.
- The same `no-store` and `noindex` pair is proposed for `/login`, `/signup`, `/account*`.

## Supabase dashboard values the owner sets (no Netlify change)

- Site URL: `https://<production-domain>`
- Redirect URLs (exact): `https://<production-domain>/auth/callback`, `https://<production-domain>/auth/reset-password`, `https://<production-domain>/auth/confirm`
- Previews and branch deploys: **none added** (D-004 has no preview step for Approve). Sign-in is tested on production only. `localhost` is an owner decision (plan Q8).

## Free-plan impact (D-005)

- No new Netlify feature. Nothing paid is needed.
- Each `/api/console/*` request adds one cached JWKS lookup and one REST read to Supabase. Function run time grows by about one round trip. Not measured.
- The Supabase client library grows the app shell, which the service worker precaches. Measure before and after.
- Supabase has its own plan and bill. The tier is an open owner question (plan §4).

## Common mistakes

- Using `*.supabase.co` in the CSP. Use the exact project host.
- Adding Google hosts to `connect-src`. Not needed for a navigation.
- Setting `VITE_SUPABASE_*` for the key, or marking the publishable key as secret.
- Deleting `CONSOLE_PASSWORD_HASH` or `SESSION_SECRET` before a rollback path is no longer needed.
- Adding preview origins to the Supabase allow-list by wildcard.
