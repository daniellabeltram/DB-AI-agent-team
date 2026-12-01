---
name: supabase-auth
description: Planned (D-009, not built) Supabase Auth for PhotobookingTeam - the browser client and keys (publishable only), sign up, log in, log out, password reset, PKCE and redirect URLs, token storage, verifying the access token in Netlify Functions (getClaims versus getUser, JWKS, iss and aud checks), email confirmation, SMTP, rate limits, TOTP MFA and session limits. Use when writing or reviewing any code, config or docs that touch Supabase sign-in or token checks.
user-invocable: false
---

# Supabase Auth (S28)

**Planned (D-009, not built).** Nothing here is v1 behaviour. v1 runs the console password gate until v2 ships and the owner switches over.

Owner: `supabase-auth-engineer`. Shared by `security-expert`, `agent-console-engineer`, `frontend-engineer`, `qa-engineer` and `software-architect`.

Sources and read dates are in `knowledge/supabase-auth-engineer/docs/` (notes 01, 02, 03, 06). Official pages: https://supabase.com/docs/guides/auth · https://supabase.com/docs/guides/auth/signing-keys · https://supabase.com/docs/guides/auth/sessions/pkce-flow · https://supabase.com/docs/guides/auth/redirect-urls · https://supabase.com/docs/reference/javascript/auth-getclaims. Where a note says "Unverified", do not state it as fact.

## Keys (Planned)

| Key | Rule |
|---|---|
| Project URL + publishable key `sb_publishable_...` | The only Supabase values the browser and the functions hold. Not secret, but pinned in a deny-listed config file (plan Q17) |
| Secret key `sb_secret_...` and legacy `service_role` / `anon` JWTs | **Never** in code, env vars, docs, tests or prompts. It bypasses RLS. No function ever needs it, so admin actions (change a role, delete a user) are done by the owner in the Supabase dashboard |
| Google client secret, SMTP password | Live only in the Supabase dashboard |

## Browser client (Planned)

- `createClient(URL, PUBLISHABLE_KEY, { auth: { flowType: "pkce", ... } })`. Defaults are `flowType: implicit`, `persistSession: true` (tokens, **including the refresh token, in `localStorage`**), `autoRefreshToken: true`, `detectSessionInUrl: true`. Where tokens live is plan Q1: the owner signs in only on an isolated page that keeps them in memory (`persistSession: false` plus a memory `storage`), and the choice is ruled in ADR-009. Do not copy `localStorage` defaults into the console.
- `signUp`: with Confirm email on you get a user and **no session**. The error `User already registered` can leak that an account exists, so show one generic message ("If that works, check your email").
- `signInWithPassword`: the error does not say which part was wrong. Show one message.
- `signInWithOAuth({ provider: "google", options: { redirectTo } })` is a full-page redirect (see `google-oauth-signin`). Register `onAuthStateChange` first.
- `signOut({ scope: "local" })` on the Sign out button. The default scope is **`global`** (every device). Use `global` only for "sign out everywhere". An access token stays valid until it expires even after sign-out.
- `resetPasswordForEmail(email, { redirectTo: <site>/auth/reset-password })`, then on `PASSWORD_RECOVERY` call `updateUser({ password })`. Same response whether or not the account exists. A new password never goes in a URL.
- The `/auth/callback` page: exchange the code, strip the query with `history.replaceState`, go to a **same-origin relative** `next` only (never a full URL, `//`, `\` or an encoded form: `knowledge/supabase-auth-engineer/examples/03-redirects-and-pkce.mjs`).

## Redirect URLs (Planned)

Site URL = the production origin. Additional redirect URLs = three **exact** paths: `/auth/callback`, `/auth/confirm`, `/auth/reset-password`. No wildcards in production (Supabase itself recommends exact paths there). `localhost` only in a separate dev project. The PKCE code lives 5 minutes, works once, and must be exchanged in the browser that started the flow.

## Verifying the token in a function (Planned, plan Q2)

Order for every `/api/console/*` request: same-origin check, `Authorization: Bearer` present, **token verified**, **role read from `public.profiles`**, `aal` and step-up where needed, handler. Fail closed (JWKS unreachable gives 503, never "allow").

| Call | What it is | Use |
|---|---|---|
| `getSession()` | reads stored data, not verified on a server | never for authorization |
| `getClaims(jwt)` | local signature check against `/.well-known/jwks.json` (10 minute cache) and `exp`. Falls back to a `getUser` network call for HS256 or an unknown key. **Does not check `iss` or `aud`** (auth-js 2.120.0 source) | per request |
| `getUser(jwt)` | network call to the Auth server. A signed-out session or deleted user is refused (`session_not_found`, `user_not_found`; test once against the real project) | Approve and job start |

After the signature, check yourself: `alg` is `ES256` (never `none`, never `HS*`), `kid` is in the JWKS, `iss === https://<project-ref>.supabase.co/auth/v1`, `aud === "authenticated"`, `exp` in the future, `iat` not in the future, `sub` is a UUID. The reference code and its rejection cases (expired, wrong `iss`, wrong `aud`, `alg` none, HS256 with the public key, unknown `kid`, tampered payload, missing `Bearer`) are in `examples/01-verify-access-token.mjs` and `examples/fixtures/token-lib.mjs`.

- The JWT `role` claim is the **Postgres role** (`authenticated` for everyone). It is not the app role. The app role comes from `public.profiles` (see `supabase-rls-profiles`), read on every request with the user's own token.
- `user_metadata` is editable by the user. Never authorize on it. `app_metadata` needs the secret key to set, which we do not have, so we do not use it.
- Use asymmetric signing keys (ES256). Owner steps: migrate the JWT secret, rotate, **disable the legacy `anon` and `service_role` keys, then wait the token lifetime plus 15 minutes**, then revoke the legacy secret.

## Email, limits, MFA, sessions (Planned)

- Email confirmation on. Use the `token_hash` plus `verifyOtp` template style with a click on our own `/auth/confirm` page (email scanners can burn a plain link; it also works when the email opens in another browser). Turn off click tracking in the mail provider.
- The default Supabase sender only reaches addresses on the project's team, at a very low rate, best-effort. Client confirm and reset emails need **custom SMTP** (30 per hour until raised). The SMTP password stays in the dashboard.
- Sign-in goes straight from the browser to Supabase, so Netlify rate limits do not protect the password. Limits are in the dashboard (token bucket, 429). CAPTCHA is possible but costs WCAG 3.3.8, so none at launch. Leaked-password protection and session time-box or inactivity limits need the **Pro** plan.
- TOTP MFA is free and on by default. `enroll`, `challenge`, `verify`, `getAuthenticatorAssuranceLevel`. The JWT shows `aal2` and an `amr` entry `totp` with a timestamp. Enforce on the **server** by reading `aal` and `amr` from the verified claims (UI alone is not security). Recommended: `aal2` for every console request, and a TOTP no older than 5 minutes for Approve.
- JWT expiry: 5 minutes to 1 hour (default 1 h). Recommended 15 minutes. On Free the server enforces an 8 hour absolute limit from the oldest `amr` timestamp.
- Free projects pause after about 7 days of low activity (the owner could be locked out of the console). Choose the plan with the owner.

## Never

Authorize on `getSession()`, `user_metadata` or the JWT `role`. Store or log tokens, codes, emails or passwords. Show the raw Supabase error. Open a redirect to a URL that is not exact-listed. Put booking data in Supabase (D-002 stays: bookings only in Netlify Forms).
