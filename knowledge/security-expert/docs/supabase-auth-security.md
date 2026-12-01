# Supabase Auth: the security facts behind D-009 (Planned, not built)

**Planned (D-009, not built).** v1 still uses the console password gate. Use this note when reviewing the v2 auth design or any proposal near it. The owner's decision is **D-009 amendment A1 (Wave D)** in `docs/decisions.md`, which wins over this note. The rulings built on these facts are in `docs/threat-model-auth-v2.md` and `docs/plans/supabase-auth-plan.md` §5 (R-1…R-18) as amended by §7 (R-19…R-40); the pinned contracts are in `docs/plans/v2-auth-build-plan.md` §3 (V2-C1…C11). **Those contracts win** over any design hint here; this note records facts.

**The v2 shape in one paragraph (R-20…R-31).** Two Netlify sites from one repo: the main site (public PWA, proposable code, no Supabase at all) and the auth site (`console.html` and `auth.html`, only deny-listed code, every console function and secret). Supabase Free, sign-ups on. The console signs in with **Google only**, then the **console password** (v1 `CONSOLE_PASSWORD_HASH`) unlocks that `session_id`, and is typed again on every Approve. No TOTP or other MFA anywhere. Sessions live in memory only, on both auth-site entries; Google runs through our own PKCE leg.

Sources (read 2026-12-01). supabase.com was not reachable from my session, so the guides were read from their source files in the official `supabase/supabase` repo (`apps/docs/content/guides/…`) and from copies the orchestrator and Jana saved from supabase.com the same day:
- Sessions: https://supabase.com/docs/guides/auth/sessions · PKCE: https://supabase.com/docs/guides/auth/sessions/pkce-flow
- Keys: https://supabase.com/docs/guides/api/api-keys · Signing keys: https://supabase.com/docs/guides/auth/signing-keys · JWTs: https://supabase.com/docs/guides/auth/jwts · Claims: https://supabase.com/docs/guides/auth/jwt-fields
- MFA (history): https://supabase.com/docs/guides/auth/auth-mfa · https://supabase.com/docs/guides/auth/auth-mfa/totp
- Limits: https://supabase.com/docs/guides/auth/rate-limits · SMTP: https://supabase.com/docs/guides/auth/auth-smtp · Redirects: https://supabase.com/docs/guides/auth/redirect-urls · CAPTCHA: https://supabase.com/docs/guides/auth/auth-captcha
- Data: https://supabase.com/docs/guides/database/postgres/row-level-security · https://supabase.com/docs/guides/database/postgres/column-level-security · https://supabase.com/docs/guides/api/securing-your-api · https://supabase.com/docs/guides/auth/managing-user-data · https://supabase.com/docs/guides/database/postgres/roles
- Passwords: https://supabase.com/docs/guides/auth/password-security · https://supabase.com/docs/guides/auth/passwords · Plan: https://supabase.com/docs/guides/platform/free-project-pausing · https://supabase.com/docs/guides/platform/billing-on-supabase · Logs: https://supabase.com/docs/guides/telemetry/logs
- JS reference: https://supabase.com/docs/reference/javascript/auth-signup · …/auth-signout · …/auth-getclaims
- Google: https://developers.google.com/identity/protocols/oauth2/web-server (saved copy, Wave D)
- Browsers: WHATWG Fetch Standard, https://fetch.spec.whatwg.org/#concept-response-location-url, read from its source `fetch.bs` in https://github.com/whatwg/fetch (`main`)
- Code: `@supabase/auth-js` and `@supabase/supabase-js` 2.120.0 (https://registry.npmjs.org) · Supabase Auth server https://github.com/supabase/auth, master (`internal/api/{auth,user,mfa,logout,token,pkce,external,verify,reauthenticate,api}.go`, `internal/utilities/request.go`, `internal/models/{amr,sessions,factor,refresh_token}.go`, `internal/tokens/service.go`; Wave D items read by Jana and me) · `jose` 6.2.19 (https://registry.npmjs.org, `dist/webapi/lib/jwt_claims_set.js`)

## Keys and roles

| Key | Postgres role | Rule |
|---|---|---|
| Publishable `sb_publishable_…` | `anon` signed out, `authenticated` signed in | "Safe to expose online"; it reaches only what grants **and** RLS allow. It lives only in `src/content/supabase-config.ts` and ships only in `dist-auth/` |
| Secret `sb_secret_…`, legacy `service_role` (a JWT) | `service_role` (`BYPASSRLS`) | Never in a browser, source, env of ours (either site), docs or chat. Supabase refuses secret keys from browsers by `User-Agent` (401), but curl still works |
| Legacy `anon` (a JWT) | `anon` | Replaced by the publishable key. Revoking the legacy JWT secret requires disabling `anon` and `service_role` first |

New objects in `public` get grants for `anon` and `authenticated` by default, and new functions are executable by `PUBLIC`. Turn off "Automatically expose new tables" and revoke default privileges. A column-level revoke under a table-level grant changes nothing: revoke at table level.

## Tokens and sessions

- Access token: a JWT, default expiry 1 h, don't go below 5 min (we use 10 min). Refresh token: no expiry, single use (10 s reuse interval; reuse detection revokes the session). On Free there is no time-box or inactivity timeout (Pro only).
- Claims: `iss` = `https://<project-ref>.supabase.co/auth/v1`, `aud` `authenticated`, `role` (the **Postgres** role, not ours), `aal`, `amr` (`[{ method, timestamp }]`), `session_id`, `is_anonymous`, `user_metadata` (**user-editable: never authorize on it**).
- **Every sign-in creates a new session** (Wave D, Auth server `internal/tokens/service.go` l. 873–942, `token.go` l. 243, 288–362). Password, OAuth (the PKCE exchange) and email OTP each give a new `session_id` with one `amr` entry dated now: `password`, `oauth` or `otp`. Only an MFA verify adds a claim to an existing session. So the oldest `amr` timestamp is the sign-in time (the server's 8 h limit), and a session minted anywhere is new and therefore **not unlocked** (the unlock is bound to `session_id`).
- `amr` method strings (`internal/models/factor.go`): `password`, `oauth`, `otp`, `totp`, `recovery`, `magiclink`, `email/signup`. `POST /verify` always issues `otp`, whatever the type (`verify.go` l. 285), so a confirm or recovery link also yields a fresh `otp` (why an email step-up was rejected, N-9).
- The unlock requires an `amr` entry with method **`oauth`** (R-25), so a session from a phished Supabase password can never unlock the console. *Unverified on the hosted project: that the Google PKCE exchange gives `oauth` (plan §7.6, dev-project check).*
- `getClaims(jwt)` (auth-js 2.120.0) verifies the signature against the JWKS (`/auth/v1/.well-known/jwks.json`, cached 10 min in memory and 10 min at Supabase's edge) and checks `exp`. **It doesn't check `iss`, `aud`, `role` or `is_anonymous`.** For `HS*` or a missing `kid` it falls back to `getUser()`. **R-2:** our server uses `jose`, never `getClaims` or supabase-js.
- `getUser(jwt)` calls `GET /auth/v1/user`: 403 if the user was deleted or the `session_id` session is gone (signed out). The docs list `/auth/v1/user` at 30 per 5 min per IP, but the server source attaches a limiter only to `PUT /user` (`api.go` l. 293–294). Which applies to our GET from Netlify's shared IPs is *unverified* (W-8, R-35).
- `signOut()` defaults to scope `global` (all sessions).
- `aal` is still in the token, but **we never authorize on it** (V2-C1). *History:* `aal2` came from any of `totp`, `mfa/phone`, `mfa/webauthn`, `mfa/recovery_code` (`amr.go` `IsAAL2Claim`); the TOTP design that used it is superseded (R-34).

## Browser client defaults (supabase-js 2.120.0) and how v2 overrides them

1. `flowType: 'implicit'`: tokens in the URL fragment.
2. `persistSession: true` with `localStorage`: readable by every same-origin script.
3. With `persistSession: true`, a **`BroadcastChannel` named after the storage key** carries `{ event, session }`, refresh token included, to every same-origin tab (`GoTrueClient.ts` l. 537, 2083–2086, 5237, 5257). **No option turns the channel off** while `persistSession` is true (`types.ts` has none).
4. With `persistSession: false`, a custom `storage` is ignored (l. 517–535), so the PKCE verifier stays in memory and is lost across the OAuth redirect. `exchangeCodeForSession` reads the verifier only from the client's own storage (l. 1572–1584, 2018–2096).
5. `setSession()` on a memory client notifies only in-tab subscribers; no channel exists (l. 3614–3670).

**R-23** (how we use these facts): both auth-site entries use `persistSession: false`, `detectSessionInUrl: false`. Google runs through **our own PKCE leg** in `src/auth/oauth.ts`: an S256 verifier from WebCrypto in that tab's `sessionStorage` (`pb-pkce-console` / `pb-pkce-public`), read and deleted before the exchange, refused after 5 min; then `POST <url>/auth/v1/token?grant_type=pkce` with `{ auth_code, code_verifier }` (auth-js l. 2061–2066; server `token.go` l. 288–362; **seen in source only, not in the public docs**, so supabase-js is pinned exactly and the leg is re-tested on every bump); then `setSession` on the memory client; then `replaceState` strips `code`. Stock PKCE is the fallback; it broadcasts within the auth origin only.

PKCE falls back to `plain` without WebCrypto; our leg always sends `s256`. The auth code is valid 5 min, once.

## Redirects and silent minting

- The Auth server accepts any `redirect_to` on the **Site URL's host, any path**, then the allow-list (non-wildcard entries match exactly, query included, against the URL without its fragment; `request.go` l. 129–134), else falls back to the Site URL.
- A request to `/authorize` **without `code_challenge` gets the implicit flow** (`api/pkce.go` l. 82–88); nothing switches it off.
- `/authorize` **passes non-reserved query parameters through** to the provider (`api/external.go` l. 71–90). Reserved: `client_id`, `client_secret`, `redirect_uri`, `response_type`, `state`, `code_challenge`, `code_challenge_method`, `code_verifier`, `nonce`. `prompt` isn't reserved.
- Google's `prompt` values are `none`, `consent` and `select_account`; `none` shows no screens; without `prompt` the user "will be prompted only the first time". There is no `login` value; `max_age` is *unverified*.
- Together (**N-8**): code on the Site URL's host can get the owner's full session in a fragment, possibly with no click. *Unverified end to end through Supabase (dev-project check).*
- **A browser carries the request's fragment into a redirect whose `Location` has none** (WHATWG Fetch, "location URL" step 4). So a fragment token landing on a path that redirects to another origin follows it there (**N-10**). RFC 9110 §10.2.2 itself is *unverified* (rfc-editor.org, httpwg.org, datatracker.ietf.org not reachable).
- **R-21, R-22:** Site URL = `https://<auth-host>/auth/callback`; allow-list exactly `/auth/callback`, `/auth/confirm`, `/auth/reset-password`, `/console/callback` on `<auth-host>`; `<main-host>` nowhere in Supabase. Every auth-site path is deny-listed code that strips `#…` first, and the auth site never answers with a 3xx to another origin. Templates use `{{ .RedirectTo }}`, never `{{ .SiteURL }}` plus a path.

## Account actions without a second factor

With **no verified factor** (our case: MFA is off, R-24), an aal1 session can set or change its password (no nonce if the session is under 24 h; `user.go` l. 151–163), enrol a factor, and change its email (with confirmations) (W-2). R-33 contains it: MFA enrolment off (*unverified* that it can be switched off), Secure email change on, manual identity linking off, security notification emails on (*unverified* on Free). The `reauthenticate` nonce is checked only in the password branch of `PUT /user` and no claim records it (`user.go` l. 153–165), so it can't be a step-up (W-3). Non-TOTP MFA (phone, WebAuthn, passkeys) is the paid Advanced MFA add-on.

*History (moot, R-34):* with a verified TOTP factor, an aal1 session couldn't change email or password or manage factors, and a verify invalidated sessions below aal2.

## Limits and plan features

| Item | Value |
|---|---|
| Sign-in, refresh, PKCE grants (`/auth/v1/token`) | 150 per 5 min per IP, burst 30 (customizable) |
| Sign-ups, `/recover`, `/resend`, `/otp`, `/user` | 30 per 5 min per IP (customizable) |
| Emails sent | **Per project**, not per user or IP (W-6): anyone can starve confirm and reset mails |
| Built-in SMTP | 2 emails per hour, only to the project's team; not for production. Custom SMTP starts at 30 per hour |
| CAPTCHA (hCaptcha, Turnstile) | Covers sign-up, recover, resend, magic link, OTP, the password grant, web3, passkey and SSO; **not** PKCE, refresh or id_token grants, or `/authorize` (Auth server middleware l. 247–308) |
| Pro and above only | Time-boxed sessions, inactivity timeout, single session per user, leaked-password protection, log drains |
| Free projects | Paused after low activity over 7 days (warning email a week before); resume within 1 year. **Two free projects** (production + dev) |
| Logs on Free | API and database logs 1 day (Pro 7). Auth-log retention *unverified*. Optional `auth.audit_log_entries` stores IPs in the database |

## Enumeration and sign-up

- `resetPasswordForEmail` never reveals whether an account exists. `signUp` hides existing accounts only when **both** "Confirm email" and "Confirm phone" are on; otherwise it returns `User already registered`.
- `updateUser({ email })` returns `email_exists` for a taken address (`user.go` l. 134–138): a signed-in client can test addresses (W-7, accepted).
- "Allow new users to sign up = off" blocks a first-time Google sign-in (`signup_disabled`, `external.go` l. 366). A Google sign-in removes that address's other **unconfirmed** identities (~l. 441), which stops pre-account takeover.
- With sign-ups on, `signUp` creates an `auth.users` row and (through our trigger) a `profiles` row with `user` before confirmation.

## `jose` claim checks (the server verifier, R-2)

`jwtVerify` in `jose` 6.2.19 (`lib/jwt_claims_set.js` l. 71–101):
- It checks `nbf` and `exp` **only when they are present**.
- It rejects an `iat` in the future **only when `maxTokenAge` is set**.
- `requiredClaims` makes claims mandatory.

So V2-C1 pins `requiredClaims: ["exp", "iat", "sub", "session_id"]` and an `iat ≤ now + 30 s` check (N-6, adopted).

## Console password (v1 code, new job)

The v1 scrypt hash (N=2^17, r=8, p=1, 16-byte salt; `examples/02-password-and-session.mjs`) becomes the unlock and Approve factor (R-25, R-26): one generic 403 `password_failed`, the v1 IP lockout (10 failures in 15 min → 15 min), unlock 5 per 60 s per IP. `CONSOLE_PASSWORD_HASH` and `SESSION_SECRET` stay permanently, on the auth site only (R-28); `SESSION_SECRET` derives only `k_ip` and `k_pwv`. The password is new: at least 16 random characters, from a password manager, used nowhere else. Whether password managers match the exact host or the whole registrable domain is *unverified* (owner and me, at setup).

## Not verified here

Google's `max_age`; RFC 9110 (rfc-editor.org, httpwg.org, datatracker.ietf.org refused by the proxy); MDN (COOP, `BroadcastChannel`, `document.domain`, CSP `connect-src`); docs.netlify.com (two sites on Free: Nell's R-38 note). Each point that depends on them names the build test that proves it (threat model §4). Plan §7.6 lists the dev-project checks: the `oauth` `amr`, the PKCE token endpoint on the hosted project, `prompt=none` forwarding, MFA switch-off, the `/user` rate bucket, linking her Google sign-in while sign-ups are off.
