---
name: supabase-auth
description: Planned (D-009 amendment A1, not built) Supabase Auth for PhotobookingTeam on two Netlify sites - the memory-only browser clients and the keys (publishable only, in src/content/supabase-config.ts), sign up, log in, log out, password reset, our own PKCE leg, the Site URL and the four redirect URLs, verifying the access token in Netlify Functions with jose plus our own checks (JWKS, iss and aud), the guard order and error codes, email confirmation, custom SMTP, rate limits, no MFA and the Free-plan limits. Use when writing or reviewing any code, config or docs that touch Supabase sign-in or token checks.
user-invocable: false
---

# Supabase Auth (S28)

**Planned (D-009, not built).** Nothing here is v1 behaviour. v1 runs the console password gate until v2 ships and the owner switches over.

Owner: `supabase-auth-engineer`. Shared by `security-expert`, `agent-console-engineer`, `frontend-engineer`, `qa-engineer` and `software-architect`.

Rulings R-1 to R-18 (`docs/plans/supabase-auth-plan.md` §5) and the Wave D rulings R-19 to R-40 (§7, which wins where §7.2 says so) override every older note. The pinned contracts are V2-C1 to V2-C11 in `docs/plans/v2-auth-build-plan.md` §3; if this skill and that plan disagree, the plan wins, so fix the skill. The owner's answers (§6, §6.1): Supabase Free, client sign-ups on, no TOTP or other MFA, console sign-in with Google only, the console and the sign-in pages on their own Netlify site, memory-only sessions. D-009 amendment A1 is in `docs/decisions.md` and wins over the bullets marked "Superseded by A1".

Sources and read dates are in `knowledge/supabase-auth-engineer/docs/` (notes 01, 02, 03, 06). Official pages: https://supabase.com/docs/guides/auth · https://supabase.com/docs/guides/auth/signing-keys · https://supabase.com/docs/guides/auth/jwts · https://supabase.com/docs/guides/auth/sessions/pkce-flow · https://supabase.com/docs/guides/auth/redirect-urls · https://supabase.com/docs/guides/auth/auth-smtp · https://supabase.com/docs/guides/auth/rate-limits. Where a note says "Unverified", do not state it as fact. The Wave D facts about the token endpoint, the implicit flow and the sign-in sessions come from auth-js 2.120.0 and the Supabase Auth server source (note 06), not from the public docs.

## Two sites (Planned, R-20 to R-22)

| | Main site `<main-host>` | Auth site `<auth-host>` |
|---|---|---|
| Serves | `index.html`, the PWA, Netlify Forms, `/api/forecast` | `console.html` and `auth.html` only, every `/api/console/*` function and every console secret |
| Supabase | **Nothing**: no supabase-js, no Supabase host, no `sb_publishable_` in `dist/`, no auth page. `/login`, `/signup`, `/account*`, `/console*` answer 301 to the same path on `<auth-host>`; `/auth/*` answers 404 | Both entries |

Invariant A, two-site form (R-21): the auth site serves only output built from deny-listed sources and npm packages; it never answers with a redirect to another origin on any path (an implicit-flow `#` fragment would follow a cross-origin 3xx; RFC 9110 section 10.2.2, *unverified: not reachable from this session*); both entries refuse to start unless `location.origin === AUTH_ORIGIN` and `window.opener === null`. Why: the Auth server accepts any `redirect_to` path on the Site URL's host, so that host must serve no proposal-editable code.

## Keys and config (Planned, R-1)

| Value | Rule |
|---|---|
| Project URL + publishable key `sb_publishable_...` | The only Supabase values the app holds. They live in **one** deny-listed file, `src/content/supabase-config.ts` (constants only, no imports), imported by the browser auth code **and** the server auth module. **No `SUPABASE_*` env vars at all.** Placeholders until the owner's human commit: `https://<project-ref>.supabase.co`, `sb_publishable_EXAMPLE` |
| Secret key `sb_secret_...` and legacy `service_role` / `anon` JWTs | **Never** in code, env vars, docs, tests or prompts. It bypasses RLS. No function needs it, so admin actions (change a role, delete a user) are done by the owner in the Supabase dashboard |
| Google client secret, SMTP password | Live only in the Supabase dashboard |

Banned names anywhere in `src/`, `netlify/`, `.env.example` and `netlify.toml`: `SUPABASE_SECRET_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SERVICE_ROLE_KEY`, `SUPABASE_JWT_SECRET`, `VITE_SUPABASE_*`.

## Browser clients (Planned, R-23, R-24; contract V2-C5)

Two entries on the **auth site**, one factory in `src/auth/client.ts`: `createMemoryClient("console" | "public")`. The main bundle (`index.html`) never imports supabase-js, `src/auth/**` or `src/console/**`. It holds only plain anchors to `AUTH_ORIGIN + "/login"` and `"/signup"` (labels "Sign in" and "Create account", in a footer `nav` on home, the planner and About; not on the booking wizard or Deposit received), imported from `src/content/site-origins.ts`.

| Entry | Client | Options and rules |
|---|---|---|
| `console.html` (`/console`, `/console/*`, including `/console/callback`) | `createMemoryClient("console")` | `persistSession: false`, `autoRefreshToken: true`, `detectSessionInUrl: false`. **Continue with Google only** (no email or password form, no MFA). Refuses to start unless `location.origin === AUTH_ORIGIN` and `window.opener === null`. 30 min idle: call `lock`, then sign out. A single-page app |
| `auth.html` (`/login`, `/signup`, `/auth/*`, `/account`, every other path) | `createMemoryClient("public")` | The same options. Email and password, plus Google. A single-page app, so the session survives moving between its routes. A reload, a new tab or moving to the console means signing in again (owner answer, §6.1). On load it strips any `#...` first |

Nothing is written to `localStorage`, IndexedDB or cookies, and there is no `BroadcastChannel`. **No `mfa.*`, `listFactors` or `getAuthenticatorAssuranceLevel` call in any file**; `aal` is parsed at most and never authorized on.

Why (verified in auth-js 2.120.0 source, note 06): `persistSession: true` keeps the refresh token in storage and posts the whole session on a same-origin `BroadcastChannel` (`GoTrueClient.ts` l.537-562); **no option turns the channel off** (created when `isBrowser() && globalThis.BroadcastChannel && persistSession && storageKey`). With `persistSession: false` a custom `storage` is ignored, so the stock client loses the PKCE verifier on the redirect, and `exchangeCodeForSession(authCode, { flowId })` cannot take a verifier we hold ourselves. Hence **our own PKCE leg** (R-23).

**Our own PKCE leg (`src/auth/oauth.ts`, shared by both entries):**
1. Generate an S256 verifier with WebCrypto; keep `{ verifier, createdAt, next }` in that tab's `sessionStorage` under `pb-pkce-console` or `pb-pkce-public`. `sessionStorage` may appear only in this file (guard).
2. Navigate to `<url>/auth/v1/authorize?provider=google&redirect_to=<exact>&code_challenge=<c>&code_challenge_method=s256`. Do not add `prompt`, `access_type` or other parameters.
3. On the callback, read the verifier and **delete it before the exchange**; refuse it if missing or older than 5 min.
4. `POST <url>/auth/v1/token?grant_type=pkce` with `{ auth_code, code_verifier }`, then `setSession({ access_token, refresh_token })` on the memory client (it calls `getUser`, saves to memory and broadcasts nothing; l.3614-3670), then `replaceState` to strip `code`.
5. Refuse and clear fragment tokens; never call `setSession` from the URL; a `code` on any other path is stripped and ignored. Handle `error` and `error_description`.

The token endpoint and body are verified in auth-js 2.120.0 and the Auth server source (`token.go` l.288-362), **not** in the public docs, so supabase-js is pinned exactly and the leg is re-tested on every bump. Stock PKCE (`storage: sessionStorage`, a per-entry `storageKey`, `persistSession: true`) is the fallback only if the leg fails the real-project check; the owner is then told a session survives a reload in that tab. Unverified until the dev-project check: that `POST /auth/v1/token?grant_type=pkce` works on the hosted project, and that the exchange gives `amr` method `oauth`.

- `signUp`: with Confirm email **and** Confirm phone on, you get a user and **no session**, and a repeat sign-up returns an obfuscated fake user; with either off the error `User already registered` leaks that an account exists (`js-auth-signup`). Always show one generic message. **Sign-ups are on** (R-31, after the launch gates). Minimum password length 12. Anonymous sign-ins off (the verifier also rejects `is_anonymous`). No CAPTCHA at launch.
- `signInWithPassword` (public entry only): the error does not say which part was wrong. Show one message.
- Google: our own leg above, not `signInWithOAuth` (see `google-oauth-signin`).
- **Sign out (R-6):** `signOut({ scope: "global" })`. The `global` scope while offline returns an error and keeps the user signed in, so fall back to `{ scope: "local" }` offline. An access token stays valid until it expires even after sign-out, which is why the JWT expiry is short.
- `resetPasswordForEmail(email, { redirectTo: AUTH_ORIGIN + "/auth/reset-password" })`, then `updateUser({ password })`. Same response whether or not the account exists. A new password never goes in a URL. The code always passes `redirectTo` and `emailRedirectTo` explicitly, built from `AUTH_ORIGIN`.
- Confirm and recovery emails use the **`token_hash` + `verifyOtp`** style, and `verifyOtp` runs **on a tap** on our own `/auth/confirm` or `/auth/reset-password` page, never on page load (email scanners burn one-time links; it works in any browser context). Turn off click and open tracking in the mail provider.
- **Callbacks:** `/auth/callback` (clients) and `/console/callback` (console) run the PKCE leg's exchange, strip `code` and `token_hash` with `history.replaceState`, then go to a **same-origin relative** `next` only, through `safeNext(raw, origin, entry)` in `src/auth/redirects.ts` (never a full URL, `//`, `\` or an encoded form: `knowledge/supabase-auth-engineer/examples/03-redirects-and-pkce.mjs`).
- **Auth copy (R-18):** all auth wording lives in `src/auth/copy.ts` (console text in `src/console/**`), never in the proposable `src/content/copy.ts`, because `auth.html` and `console.html` may load only deny-listed code.

## Redirect URLs (Planned, R-9's pattern, R-22's host and list)

**Site URL = `https://<auth-host>/auth/callback`**, a page served by deny-listed `auth.html`, never `/`. The redirect allow-list is exactly four URLs: `https://<auth-host>/auth/callback`, `/auth/confirm`, `/auth/reset-password` and `/console/callback`. **`<main-host>` appears nowhere in Supabase.** No wildcards, no preview URLs; `localhost` only in a separate dev project. `console.html` serves `/console/callback` through the existing `/console*` rewrite.

Verified in the Auth server source (note 06): any path on the Site URL's host is a valid `redirect_to` (`IsRedirectURLValid`); a request without `code_challenge` gets the **implicit flow**, with tokens in the URL fragment (`api/pkce.go` l.82-88), and nothing in the server turns it off; the allow-list is matched exactly, query string included, against the URL without its fragment (`request.go` l.129-134). So the Site URL host must serve only deny-listed code (R-21), and our code always sends a `code_challenge`. The PKCE code lives 5 minutes, works once, and must be exchanged in the tab that started the flow.

Email templates build links from `{{ .RedirectTo }}`, `token_hash` and `type`, **never** from `{{ .SiteURL }}` plus a path, because the Site URL has a path. *Unverified:* what `{{ .RedirectTo }}` holds when a redirect falls back to the Site URL (dev-project check).

## Verifying the token in a function (Planned, R-2, R-4, R-8 order, R-25 to R-27, R-11; contract V2-C1 and V2-C9)

**The server uses `jose` (exact pin) wrapped in our own checks. No `getClaims` and no supabase-js in any function.** `getClaims` may be used only as a browser convenience for UI hints; it never authorizes anything. Reason: `getClaims` checks the signature and `exp` only (not `iss`, `aud`), and it quietly falls back to a `getUser` call for HS keys, a missing `kid` or an unknown `kid`.

Server modules, all named `netlify/functions/_lib/auth-*.ts` (so the existing `_lib/auth*` read-deny covers them): `auth-supabase.ts` (verifier, `GET /auth/v1/user`, role read), `auth-guard.ts` and `auth-unlock.ts` (`guardConsoleRequest(req, deps, { level })`, `checkSameOrigin`, the unlock record, scrypt and the lockout; both belong to `agent-console-engineer`, and `auth-unlock.ts` replaces the earlier `auth-stepup.ts`). They read the URL and key from `src/content/supabase-config.ts` and make every call through the injected `deps.fetch`.

| Step | Check | Failure |
|---|---|---|
| 1 | `Sec-Fetch-Site: same-origin`; `Origin` equals the **auth site's** URL on POST (a page on `<main-host>` is `same-site`, so it fails) | 403 `forbidden` |
| 2 | exactly one `Authorization: Bearer`, at most 4 KB, three base64url segments, `alg` is `ES256` and `kid` is present (before any fetch) | 401 `unauthorized` |
| 3 | `jwtVerify(token, createLocalJWKSet(jwks), { algorithms: ["ES256"], issuer: "<url>/auth/v1", audience: "authenticated", clockTolerance: 30 })`, then `role === "authenticated"`, `sub` is a UUID, `session_id` present, `is_anonymous !== true` | 401 `unauthorized` |
| 3b | 8 h absolute: now minus the oldest `amr` timestamp is at most 8 h | 401 `session_expired` |
| 4 | on every POST route, `GET /auth/v1/user` with the publishable `apikey` and the user's Bearer returns 200 with `id == sub` | 401 `unauthorized` |
| 5 | role read (see `supabase-rls-profiles`): exactly one row, `super_admin` | 403 `role_required` |
| 6 | the console unlock: the Blobs record `auth/unlock/<sha256(session_id)>` exists (strong read), its `sub` matches, `unlockedAt` is at most 8 h old and `pwv` is current. Levels `read`, `write`, `approve` | 403 `unlock_required` |
| Approve | strict body `{ password }`, then the lockout and scrypt against `CONSOLE_PASSWORD_HASH`, after the 404 and 409 checks (R-26). No step-up record | 403 `password_failed` |
| any | JWKS, Auth or REST unreachable, 5xx or 5 s timeout, or the unlock record unreadable | 503 `auth_unavailable` (fail closed) |

- **`POST /api/console/unlock`** `{ password }` runs guard 1 to 5, then requires an `amr` entry with method `oauth` (else 403 `password_failed`, no scrypt, no lockout count), then the lockout, scrypt, and writes the record (204). **`POST /api/console/lock`** deletes it. Both are `agent-console-engineer`'s (R-25).
- Console codes (R-27): `forbidden`, `unauthorized`, `session_expired`, `role_required`, `unlock_required`, `password_failed`, `auth_unavailable`, plus the v1 codes. **Removed:** `mfa_required`, `step_up_required`, `csrf_failed`, `login_failed`. A wrong password is never a 401. `upstream_error` keeps its v1 meaning (GitHub and Claude). Contract version 2.0.0.
- A 401 wins over a 403. Every 401 carries `WWW-Authenticate: Bearer`. The role check (step 5) runs before the `amr` check and before scrypt, so a client account never reaches the password or the lockout.
- **Why the unlock exists:** `aal2` was the one thing a same-origin attacker could not mint. Without TOTP, any owner session minted on a page that runs proposal-editable code would be a console credential (threat W-1). Three layers answer it: placement (the auth site), custody (memory-only) and the unlock, a factor Supabase and Google cannot issue.
- **No `/me` route (R-7).** The console reads `GET /api/console/agents`: 401 shows the Google sign-in, 401 `session_expired` the sign-in with no refresh retry, 403 `role_required` the not-owner screen, 403 `unlock_required` the unlock screen, 200 the app.
- **JWKS:** fetched with `deps.fetch`, cached module-wide for at most 10 min; an unknown `kid` triggers at most **one refetch per 60 s**; 5 s timeout. Do not cache longer (revocation).
- **Sessions and step-ups, verified in the Auth server source and auth-js 2.120.0 (note 06):** every sign-in (`signInWithPassword`, the PKCE exchange, `verifyOtp`) creates a **new session** with a new `session_id` and an `amr` of only that method; none refreshes a timestamp on an existing session (`internal/tokens/service.go` l.873-942). Only MFA verify adds a claim to an existing session, and we have no MFA. `POST /verify` always issues method `otp`. **`reauthenticate()` cannot serve as a step-up**: `GET /reauthenticate` only emails a nonce, which `PUT /user` checks only when changing the password with "Secure password change" on, and `updateUser` returns no new token (`GoTrueClient.ts` l.3426-3485). Rejected step-ups (R-26): an email one-time code, a fresh password or Google sign-in, passkeys (a paid add-on), and none. Method strings: `password`, `oauth`, `otp`, `totp`, `recovery`, `magiclink`, `email/signup`.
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

## Email, SMTP, limits, no MFA, Free plan (Planned; sources in note 06, read 2026-12-01)

- **Custom SMTP is required before sign-ups open** (R-31). The default sender reaches only team addresses ("Email address not authorized"), sends 2 per hour and has no SLA (`auth-smtp`). Custom SMTP needs host, port, user, password and a From address, plus SPF, DKIM and DMARC; it starts at 30 messages per hour, adjustable on the Rate Limits page. A transactional provider on its own sending subdomain, a send-only credential kept only in the dashboard, click and open tracking off. *Unverified:* any plan restriction on custom SMTP, and provider cost.
- **Confirm email and Confirm phone both on**, or `signUp` reveals that an account exists. Unconfirmed users cannot sign in. "Allow new users to sign up = off" **does block a first-time Google sign-in** (`signup_disabled`, `external.go` l.366), which resolves an earlier unknown. A Google sign-in for an unconfirmed address removes that user's other unconfirmed identities (stops pre-account takeover).
- **Rate limits** (`auth-rate-limits`, per IP unless noted): signup, recover, resend, magiclink, otp, user: 30 per 5 min; signup confirmation, password reset and OTP: 60 s per user; verify: 30 per 5 min; token (password, refresh, PKCE grants): 150 per 5 min; MFA challenge and verify: 15 per min; anonymous sign-ins: 30 per hour. OTP default expiry 1 h (it also governs confirmation and recovery links, so don't shorten it much). The 30-per-hour email budget is project-wide, so abuse can block client confirmations (closed failure, still a denial of service). The page states no per-plan difference. *Unverified:* whether `GET /auth/v1/user` is rate limited (docs table lists it; the server source attaches a limiter only to `PUT /user`, `api.go` l.293-294). It matters because our functions call it from Netlify's shared IPs (W-8, R-35): test it on the dev project.
- **CAPTCHA** (hCaptcha or Turnstile) applies to signup, recover, resend, magiclink, otp, the password grant, web3, passkey and SSO, **not** to the PKCE, refresh or id_token grants or `/authorize` (middleware l.247-308). Turning it on would force a third-party widget onto `console.html` (password sign-in needs a token) or onto the auth origin, breaking "only our code there". **No CAPTCHA at launch**; later only with a security ruling.
- **No MFA, and no TOTP step-up.** MFA enrolment and verification are switched off in the dashboard for every factor type (*unverified:* that it can be switched off; if not, the console ignores `aal` and the unlock still gates). Passkeys and other non-TOTP MFA are the paid "Advanced MFA" add-on, not on Free.
- **JWT expiry 10 minutes (600 s) (R-6)**, inside Supabase's 5 minute to 1 hour range (below 5 minutes is discouraged). The server enforces the **8 h absolute limit** from the oldest `amr` timestamp; the console unlock also lasts at most 8 h. Time-box, inactivity timeout, single session, leaked-password check and log drains are **Pro and above**, so they are unavailable on Free and dropped from the plan.
- **Free plan:** projects pause after 7 days of low "user database activity" (warning email about a week before; restorable within 1 year). With sign-ups on, a pause also blocks client sign-in and sign-up, and the console answers 503 `auth_unavailable`; booking is unaffected. *Unverified:* whether Auth traffic counts as activity. Quotas: 2 free projects (one dev plus production), 500 MB database, 5 GB egress, 50,000 MAU (a Google sign-in counts once per cycle). **API and database logs keep 1 day on Free** (7 on Pro); *unverified* that Auth logs follow the same. Unconfirmed users' cleanup is *unverified* (an owner retention task).
- Still *Unverified* (checks in plan §7.6): the role the dashboard SQL editor runs as (`postgres` assumed); linking her Google sign-in to a dashboard-created user while sign-ups are off (R-32); that hosted Supabase runs the Auth source we read; regions offered.

## Never

Authorize on `getSession()`, `user_metadata` or the JWT `role`. Use `getClaims` or supabase-js in a function. Store or log tokens, codes, emails or passwords. Show the raw Supabase error. Open a redirect to a URL that is not exact-listed. Make any MFA call. Persist or broadcast a session (`persistSession: true`, `localStorage`, `BroadcastChannel`). Put a CAPTCHA or any third-party script on the auth site without a security ruling. Put booking data in Supabase (D-002 stays: bookings only in Netlify Forms).
