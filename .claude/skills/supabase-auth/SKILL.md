---
name: supabase-auth
description: Planned (D-009, not built) Supabase Auth for PhotobookingTeam - the two browser clients and the keys (publishable only, in src/content/supabase-config.ts), sign up, log in, log out, password reset, PKCE and redirect URLs, token storage, verifying the access token in Netlify Functions with jose plus our own checks (JWKS, iss and aud), the guard order and error codes, email confirmation, SMTP, rate limits, TOTP MFA and session limits. Use when writing or reviewing any code, config or docs that touch Supabase sign-in or token checks.
user-invocable: false
---

# Supabase Auth (S28)

**Planned (D-009, not built).** Nothing here is v1 behaviour. v1 runs the console password gate until v2 ships and the owner switches over.

Owner: `supabase-auth-engineer`. Shared by `security-expert`, `agent-console-engineer`, `frontend-engineer`, `qa-engineer` and `software-architect`.

Rulings R-1 to R-18 (`docs/plans/supabase-auth-plan.md` §5) override every older note. The pinned contracts are V2-C1 to V2-C10 in `docs/plans/v2-auth-build-plan.md` §3; if this skill and that plan disagree, the plan wins, so fix the skill.

Sources and read dates are in `knowledge/supabase-auth-engineer/docs/` (notes 01, 02, 03, 06). Official pages: https://supabase.com/docs/guides/auth · https://supabase.com/docs/guides/auth/signing-keys · https://supabase.com/docs/guides/auth/jwts · https://supabase.com/docs/guides/auth/sessions/pkce-flow · https://supabase.com/docs/guides/auth/redirect-urls · https://supabase.com/docs/guides/auth/auth-mfa/totp. Where a note says "Unverified", do not state it as fact.

## Keys and config (Planned, R-1)

| Value | Rule |
|---|---|
| Project URL + publishable key `sb_publishable_...` | The only Supabase values the app holds. They live in **one** deny-listed file, `src/content/supabase-config.ts` (constants only, no imports), imported by the browser auth code **and** the server auth module. **No `SUPABASE_*` env vars at all.** Placeholders until the owner's human commit: `https://<project-ref>.supabase.co`, `sb_publishable_EXAMPLE` |
| Secret key `sb_secret_...` and legacy `service_role` / `anon` JWTs | **Never** in code, env vars, docs, tests or prompts. It bypasses RLS. No function needs it, so admin actions (change a role, delete a user) are done by the owner in the Supabase dashboard |
| Google client secret, SMTP password | Live only in the Supabase dashboard |

Banned names anywhere in `src/`, `netlify/`, `.env.example` and `netlify.toml`: `SUPABASE_SECRET_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SERVICE_ROLE_KEY`, `SUPABASE_JWT_SECRET`, `VITE_SUPABASE_*`.

## Browser clients (Planned, R-3; contract V2-C5)

Two entries, two clients in `src/auth/client.ts`. The main bundle (`index.html`) never imports supabase-js or `src/auth/**`, and shows no Log in or Sign up link while sign-ups are off.

| Entry | Client | Options and rules |
|---|---|---|
| `console.html` (`/console*`) | `createConsoleClient()` | `persistSession: false` (memory only, nothing broadcast), `autoRefreshToken: true`, `detectSessionInUrl: false`. **Email + password + TOTP only. No Google.** Refuses to start when `window.opener` is set. 30 min idle sign-out wipes the client (a UI safeguard, not a server control) |
| `auth.html` (`/login`, `/signup`, `/auth/*`, `/account`) | `createPublicClient()` | `flowType: "pkce"`, `storage: sessionStorage`, `storageKey: "pb-auth-public"`, `persistSession: true`. Google lives here. **Never `localStorage`. Never an MFA call** |

Why (verified in auth-js 2.120.0 source): the default is `flowType: implicit` and `persistSession: true`, which keeps the refresh token in `localStorage`; and `persistSession: true` also posts the whole session, refresh token included, on a same-origin `BroadcastChannel`. With `persistSession: false` the PKCE code verifier is held in memory and is lost on a redirect, so the console cannot run a Google redirect. That is why Google is not on the console. Sessions made on `auth.html` are aal1 and treated as exposed; the console refuses aal1.

**No MFA challenge or verify ever runs outside `console.html`**, so an aal2 session never exists on a page that broadcasts. This covers a TOTP user's password reset too (V2 plan §6 item 7: the build picks and tests one way and Bastian rules).

- `signUp`: with Confirm email on you get a user and **no session**. The error `User already registered` can leak that an account exists, so show one generic message. Sign-ups are **off at launch** (R-14): `/signup` shows a closed state. Minimum password length 12. No CAPTCHA.
- `signInWithPassword`: the error does not say which part was wrong. Show one message.
- `signInWithOAuth({ provider: "google", options: { redirectTo } })` is a full-page redirect (see `google-oauth-signin`). Register `onAuthStateChange` first. `auth.html` only.
- **Sign out (R-6):** `signOut({ scope: "global" })`. The `global` scope while offline returns an error and keeps the user signed in, so fall back to `{ scope: "local" }` offline. An access token stays valid until it expires even after sign-out, which is why the JWT expiry is short.
- `resetPasswordForEmail(email, { redirectTo: <site>/auth/reset-password })`, then `updateUser({ password })`. Same response whether or not the account exists. A new password never goes in a URL.
- Confirm and recovery emails use the **`token_hash` + `verifyOtp`** style with a click on our own `/auth/confirm` page (email scanners can burn a plain link; it works in any browser context, which the installed PWA needs). Turn off click tracking in the mail provider.
- **Callback** (`/auth/callback`): exchange the code, strip `code` and `token_hash` with `history.replaceState`, then go to a **same-origin relative** `next` only, through `safeNext(raw, origin)` in `src/auth/redirects.ts` (never a full URL, `//`, `\` or an encoded form: `knowledge/supabase-auth-engineer/examples/03-redirects-and-pkce.mjs`).
- **Auth copy (R-18):** all auth wording lives in `src/auth/copy.ts` (console text in `src/console/**`), never in the proposable `src/content/copy.ts`, because `auth.html` and `console.html` may load only deny-listed code.

## Redirect URLs (Planned, R-9)

**Site URL = `https://<production-domain>/auth/callback`**, a page served by deny-listed `auth.html`, never `/`. The Auth server accepts any `redirect_to` path on the Site URL's host, so the fallback must land in reviewed code. Additional redirect URLs = exactly three paths: `/auth/callback`, `/auth/confirm`, `/auth/reset-password`. No wildcards, no preview URLs; `localhost` only in a separate dev project. The PKCE code lives 5 minutes, works once, and must be exchanged in the browser that started the flow.

## Verifying the token in a function (Planned, R-2, R-4, R-8, R-11; contract V2-C1 and V2-C9)

**The server uses `jose` (exact pin) wrapped in our own checks. No `getClaims` and no supabase-js in any function.** `getClaims` may be used only as a browser convenience for UI hints; it never authorizes anything. Reason: `getClaims` checks the signature and `exp` only (not `iss`, `aud`), and it quietly falls back to a `getUser` call for HS keys, a missing `kid` or an unknown `kid`.

Server modules, all named `netlify/functions/_lib/auth-*.ts` (so the existing `_lib/auth*` read-deny covers them): `auth-supabase.ts` (verifier, `GET /auth/v1/user`, role read), `auth-guard.ts` (`guardConsoleRequest(req, deps, { level })`, including `checkSameOrigin`), `auth-stepup.ts`. They read the URL and key from `src/content/supabase-config.ts` and make every call through the injected `deps.fetch`.

| Step | Check | Failure |
|---|---|---|
| 1 | `Sec-Fetch-Site: same-origin`; `Origin` equals the site URL on POST | 403 `forbidden` |
| 2 | exactly one `Authorization: Bearer`, at most 4 KB, three base64url segments, `alg` is `ES256` and `kid` is present (before any fetch) | 401 `unauthorized` |
| 3 | `jwtVerify(token, createLocalJWKSet(jwks), { algorithms: ["ES256"], issuer: "<url>/auth/v1", audience: "authenticated", clockTolerance: 30 })`, then `role === "authenticated"`, `sub` is a UUID, `session_id` present, `is_anonymous !== true` | 401 `unauthorized` |
| 3b | 8 h absolute: now minus the oldest `amr` timestamp is at most 8 h | 401 `session_expired` |
| 4 | on every POST route, `GET /auth/v1/user` with the publishable `apikey` and the user's Bearer returns 200 with `id == sub` | 401 `unauthorized` |
| 5 | role read (see `supabase-rls-profiles`): exactly one row, `super_admin` | 403 `role_required` |
| 6 | `aal === "aal2"` | 403 `mfa_required` |
| Approve only | fresh, single-use TOTP step-up (R-5) | 403 `step_up_required` |
| any | JWKS, Auth or REST unreachable, 5xx or 5 s timeout | 503 `auth_unavailable` (fail closed) |

- A 401 wins over a 403. Every 401 carries `WWW-Authenticate: Bearer`. Role comes before MFA, so a non-owner never learns that MFA exists. `csrf_failed` and `login_failed` are removed. `upstream_error` keeps its v1 meaning (GitHub and Claude).
- **No `/me` route (R-7).** The console reads `GET /api/console/agents`: 403 `role_required` shows the not-owner screen, 403 `mfa_required` shows enrol or verify (via `mfa.listFactors()`), 200 shows the app.
- **JWKS:** fetched with `deps.fetch`, cached module-wide for at most 10 min; an unknown `kid` triggers at most **one refetch per 60 s**; 5 s timeout. Do not cache longer (revocation).
- **Step-up (R-5):** the newest `amr` entry with method `totp` or `mfa/totp`, at most 300 s old and at most 60 s in the future (a `string[]` `amr` fails closed). Consumed once: Blobs `auth/stepup/<sha256(session_id + ":" + totpTimestamp)>` written `onlyIfNew`; a conflict is 403 `step_up_required`. The console runs `mfa.challenge` + `mfa.verify` right before it sends Approve. A failed commit still spends the step-up.
- The reference code and its rejection cases (expired, wrong `iss`, wrong `aud`, `alg` none, HS256 with the public key, unknown `kid`, tampered payload, missing `Bearer`) are in `examples/01-verify-access-token.mjs` and `examples/fixtures/token-lib.mjs`. The example uses WebCrypto so it runs offline with no dependency; the build uses `jose` and adds the post-checks (`role`, `session_id`, `is_anonymous`, the 8 h limit) that the example does not yet show.

| Call | What it is | Use |
|---|---|---|
| `getSession()` | reads stored data, not verified | never for authorization |
| `getClaims(jwt)` | local signature and `exp` check (auth-js 2.120.0 source) | browser convenience only; never on the server |
| `GET /auth/v1/user` | network call to the Auth server. A signed-out session gives 403 `session_not_found` and a deleted user `user_not_found` (Auth server source; test once on the real project) | every POST route, through `deps.fetch` |

- The JWT `role` claim is the **Postgres role** (`authenticated` for everyone). It is not the app role, which comes from `public.profiles`, read on every request.
- `user_metadata` is editable by the user. Never authorize on it. `app_metadata` needs the secret key to set, which we do not have, so we do not use it.
- Use asymmetric signing keys (ES256). Owner steps: migrate the JWT secret, rotate, **disable the legacy `anon` and `service_role` keys, then wait the token lifetime plus 15 minutes**, then revoke the legacy secret (after the 14-day soak, R-15).
- `agent-job-background` keeps `x-job-secret` and makes no Supabase calls. `forecast` stays public.

## Email, limits, MFA, sessions (Planned)

- Email confirmation on. The default Supabase sender reaches **only project team members, 2 emails per hour**, no SLA. Client confirm and reset emails need **custom SMTP** (30 per hour until raised), needed only when sign-ups go on. The SMTP password stays in the dashboard.
- Sign-in goes straight from the browser to Supabase, so Netlify rate limits do not protect the password. Limits are in the dashboard (token bucket, 429); the MFA verify limit is 15 per minute per IP. No CAPTCHA at launch (WCAG 3.3.8). Leaked-password protection and session time-box or inactivity limits need the **Pro** plan.
- TOTP MFA is free and on by default: `enroll`, `challenge`, `verify`, `listFactors`, `getAuthenticatorAssuranceLevel`. The JWT shows `aal2` and an `amr` entry `totp` with a timestamp; re-verifying moves that timestamp. Enforce on the **server** (UI alone is not security): `aal2` on every console request.
- **JWT expiry 10 minutes (600 s) (R-6)**, inside Supabase's 5 minute to 1 hour range (below 5 minutes is discouraged). The server enforces the **8 h absolute limit** from the oldest `amr` timestamp. On Pro, also set the time-box (8 h) and inactivity timeout (30 min) as defence in depth.
- Free projects pause after 7 days of low activity (the owner could be locked out of the console). Paid plans never pause. Choose the plan with the owner.
- Still *Unverified* (check at build time): the role the dashboard SQL editor runs as (`postgres` assumed); whether "Allow new users to sign up = off" also blocks a first Google sign-in; the dashboard path to remove a user's MFA factor; the regions offered.

## Never

Authorize on `getSession()`, `user_metadata` or the JWT `role`. Use `getClaims` or supabase-js in a function. Store or log tokens, codes, emails or passwords. Show the raw Supabase error. Open a redirect to a URL that is not exact-listed. Run an MFA call outside `console.html`. Put booking data in Supabase (D-002 stays: bookings only in Netlify Forms).
