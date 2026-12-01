# Supabase Auth: the security facts behind D-009 (Planned, not built)

**Planned (D-009, not built).** v1 still uses the console password gate. Use this note when reviewing the v2 auth design or any proposal near it. The rulings built on these facts are in `docs/threat-model-auth-v2.md`, the orchestrator's rulings in `docs/plans/supabase-auth-plan.md` §5 (R-1…R-18) and the pinned contracts in `docs/plans/v2-auth-build-plan.md` §3 (V2-C1…C10). **Those contracts win** over any design hint here; this note records facts.

Sources (read 2026-12-01). supabase.com was not reachable from my session, so the guides were read from their source files in the official `supabase/supabase` repo (`apps/docs/content/guides/…`) and from copies the orchestrator saved from supabase.com the same day:
- Sessions: https://supabase.com/docs/guides/auth/sessions · PKCE: https://supabase.com/docs/guides/auth/sessions/pkce-flow
- Keys: https://supabase.com/docs/guides/api/api-keys · Signing keys: https://supabase.com/docs/guides/auth/signing-keys · JWTs: https://supabase.com/docs/guides/auth/jwts · Claims: https://supabase.com/docs/guides/auth/jwt-fields
- MFA: https://supabase.com/docs/guides/auth/auth-mfa · https://supabase.com/docs/guides/auth/auth-mfa/totp
- Limits: https://supabase.com/docs/guides/auth/rate-limits · SMTP: https://supabase.com/docs/guides/auth/auth-smtp · Redirects: https://supabase.com/docs/guides/auth/redirect-urls
- Data: https://supabase.com/docs/guides/database/postgres/row-level-security · https://supabase.com/docs/guides/database/postgres/column-level-security · https://supabase.com/docs/guides/api/securing-your-api · https://supabase.com/docs/guides/auth/managing-user-data · https://supabase.com/docs/guides/database/postgres/roles
- Passwords: https://supabase.com/docs/guides/auth/password-security · https://supabase.com/docs/guides/auth/passwords · Pausing: https://supabase.com/docs/guides/platform/free-project-pausing
- JS reference: https://supabase.com/docs/reference/javascript/auth-signup · …/auth-signout · …/auth-getclaims
- Code: `@supabase/auth-js` and `@supabase/supabase-js` 2.120.0 (https://registry.npmjs.org) · Supabase Auth server https://github.com/supabase/auth (`internal/api/{auth,user,mfa,logout}.go`, `internal/utilities/request.go`, `internal/models/{amr,sessions,factor}.go`, master; `factor.go` read 2026-12-01 in Wave B2) · `jose` 6.2.19 (https://registry.npmjs.org, `dist/webapi/lib/jwt_claims_set.js`)

## Keys and roles

| Key | Postgres role | Rule |
|---|---|---|
| Publishable `sb_publishable_…` | `anon` signed out, `authenticated` signed in | "Safe to expose online"; it reaches only what grants **and** RLS allow |
| Secret `sb_secret_…`, legacy `service_role` (a JWT) | `service_role` (`BYPASSRLS`) | Never in a browser, source, env of ours, docs or chat. Supabase refuses secret keys from browsers by `User-Agent` (401), but curl still works |
| Legacy `anon` (a JWT) | `anon` | Replaced by the publishable key. Revoking the legacy JWT secret requires disabling `anon` and `service_role` first |

New objects in `public` get grants for `anon` and `authenticated` by default, and new functions are executable by `PUBLIC`. Turn off "Automatically expose new tables" and revoke default privileges. A column-level revoke under a table-level grant changes nothing: revoke at table level.

## Tokens

- Access token: a JWT, default expiry 1 h, don't go below 5 min. Refresh token: no expiry, single use (10 s reuse interval; reuse detection revokes the session).
- Claims: `iss` = `https://<project-ref>.supabase.co/auth/v1`, `aud` `authenticated`, `role` (the **Postgres** role, not ours), `aal` (`aal1`/`aal2`), `amr` (`[{ method, timestamp }]`), `session_id`, `is_anonymous`, `user_metadata` (**user-editable: never authorize on it**).
- `amr` timestamps come from `mfa_amr_claims.updated_at`; a new TOTP verify updates the `totp` entry. So the server can check "session younger than 8 h" (oldest entry) and "TOTP verified in the last 5 min" (newest `totp`) on any plan.
- `aal2` is set by **any** of the `amr` methods `totp`, `mfa/phone`, `mfa/webauthn` or `mfa/recovery_code` (`internal/models/amr.go` `IsAAL2Claim`). The TOTP method string is `totp`; the source has no `mfa/totp` (`internal/models/factor.go`). So `aal2` alone doesn't prove a TOTP: the Approve step-up checks the method (R-5 accepts `totp` and, defensively, `mfa/totp`).
- `getClaims(jwt)` (auth-js 2.120.0) verifies the signature against the JWKS (`/auth/v1/.well-known/jwks.json`, cached 10 min in memory and 10 min at Supabase's edge) and checks `exp`. **It doesn't check `iss`, `aud`, `role` or `is_anonymous`.** For `HS*` or a missing `kid` it falls back to `getUser()`. **Ruling R-2:** our server uses `jose`, never `getClaims` or supabase-js.
- `getUser(jwt)` calls `GET /auth/v1/user`: 403 if the user was deleted or the `session_id` session is gone (signed out). Time-boxed or idle sessions may still have rows.
- `signOut()` defaults to scope `global` (all sessions).

## Browser client defaults (supabase-js 2.120.0): all three need overriding for the console

1. `flowType: 'implicit'`: tokens in the URL fragment. Set `"pkce"`.
2. `persistSession: true` with `localStorage`: readable by every same-origin script.
3. With `persistSession: true`, a **`BroadcastChannel` named after the storage key** carries `{ event, session }`, refresh token included, to every same-origin tab. With `persistSession: false`, a custom `storage` is ignored and the PKCE verifier stays in memory (lost across the OAuth redirect).

**Ruling R-3** (how we use these facts):
- The console signs in with email, password and TOTP only, with **no Google**, so it has no redirect leg. It uses `persistSession: false`, with no storage, no broadcast and no PKCE helper.
- The public `auth.html` pages use PKCE with `sessionStorage`. Their sessions are broadcast, so they must stay `aal1`: **no MFA challenge or verify ever runs outside `console.html`**.

PKCE falls back to `plain` without WebCrypto. The auth code is valid 5 min, once.

## Redirects

The Auth server accepts any `redirect_to` on the **Site URL's host, any path**, then the allow-list (wildcards allowed; "exact URL recommended in production"), else falls back to the Site URL. So path rules don't protect our own origin: put the Site URL on a deny-listed landing page and require `aal2`. **Ruling R-9:** Site URL = `https://<production-domain>/auth/callback` (served by deny-listed `auth.html`), allow-list exactly `/auth/callback`, `/auth/confirm`, `/auth/reset-password`.

## MFA and what aal1 can't do

TOTP is free and on for all projects. Codes last one 30 s interval, plus one interval of skew. With a verified factor, an `aal1` session can't change email or password, enrol a new factor or unenroll a verified one; a successful verify invalidates the user's sessions below `aal2`. A password-recovery session is `aal1`.

## Limits and plan features

| Item | Value |
|---|---|
| Sign-in, refresh, PKCE grants (`/auth/v1/token`) | 150 per 5 min per IP, burst 30 (customizable) |
| Sign-ups, `/recover`, `/resend`, `/otp`, `/user` | 30 per 5 min per IP (customizable) |
| MFA challenge and verify | 15 per minute per IP, burst 30 (**not** customizable) |
| Built-in SMTP | 2 emails per hour, only to the project's team; not for production. Custom SMTP starts at 30 per hour |
| Pro and above only | Time-boxed sessions, inactivity timeout, single session per user, leaked-password protection |
| Free projects | Paused after low activity over 7 days; resume from the dashboard within 1 year |

## Enumeration

`resetPasswordForEmail` never reveals whether an account exists. `signUp` hides existing accounts only when **both** "Confirm email" and "Confirm phone" are on; otherwise it returns `User already registered`.

## `jose` claim checks (the server verifier, R-2)

`jwtVerify` in `jose` 6.2.19 (`lib/jwt_claims_set.js` l. 71–101, read 2026-12-01):
- It checks `nbf` and `exp` **only when they are present**.
- It rejects an `iat` in the future **only when `maxTokenAge` is set**.
- `requiredClaims` makes claims mandatory.

So the pinned options (`algorithms`, `issuer`, `audience`, `clockTolerance`) aren't enough on their own. Add `requiredClaims: ["exp", "iat", "sub", "session_id"]` and an `iat ≤ now + tolerance` check (threat model N-6).

## Not verified here

Google's OAuth pages (developers.google.com), MDN (COOP, `BroadcastChannel`, CSP `connect-src`), and docs.netlify.com weren't reachable. Per-path CSP header merging no longer matters: R-13 picked one site-wide CSP. The threat model names a build test for each point that depends on them. Whether the hosted project offers recovery codes, phone or WebAuthn factors today is unverified; we enable only TOTP.
