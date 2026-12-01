---
name: web-app-security
description: Web security controls for PhotobookingTeam - console password gate with scrypt hash, signed HttpOnly SameSite=Strict session cookies, CSRF and Origin checks, CSP and security headers, rate limits and lockout, safe errors, and no secrets in the browser; plus the planned (D-009, not built) Supabase Auth gate - a second Netlify site for the console and sign-in pages, bearer tokens kept in memory, token and role checks per request, and the console-password unlock asked again on every Approve. Use when building or reviewing auth, headers, any /api/console route, or anything that could leak a secret.
user-invocable: false
---

# Web app security (S15)

Owner: `security-expert`. Shared by `software-architect`, `agent-console-engineer`, `qa-engineer`, `netlify-engineer`, `payments-stripe-expert` and `supabase-auth-engineer`.

Source: `docs/04-agent-console-and-security.md` §5.3–5.6 (v1) and §5.3a plus `docs/threat-model-auth-v2.md` (v2, planned, D-009).

## Console password gate

- One owner password. Only `CONSOLE_PASSWORD_HASH` is stored (`scrypt$N$r$p$salt$hash`, Node `crypto.scrypt`, a random 16-byte salt). Compare with `crypto.timingSafeEqual`.
- `POST /api/console/login`: `rateLimit` 5/60 s per IP, plus a lockout in Blobs (`auth/lockout/<hmac(ip)>`) for 15 min after 10 failures. The response is the same for every failure.
- Session cookie: `__Host-session=<sid>.<HMAC(SESSION_SECRET-derived key, sid)>`; `HttpOnly; Secure; SameSite=Strict; Path=/`. The session is a **server-side record** in Blobs (`auth/sessions/<sha256(sid)>`): 30 min idle, 8 h absolute, and logout deletes it (`netlify/functions/_lib/auth.ts`). Rotating `SESSION_SECRET` logs everyone out.
- **Every** `/api/console/*` function calls `requireSession(req)` first (401 otherwise). Hiding the page isn't security. On the Free plan there's no Netlify site password, so this gate is the only one (D-005).
- Login form allows paste and password managers (WCAG 2.2 SC 3.3.8). No CAPTCHA.

## CSRF

State-changing console calls (approve, reject, jobs, cancel, logout) need: `SameSite=Strict` cookie + an `X-CSRF-Token` header that matches a token tied to the session + an `Origin` header equal to the site URL. Otherwise 403.

## Headers (netlify.toml)

CSP (as in `netlify.toml`): `default-src 'self'; connect-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; frame-ancestors 'none'; form-action 'self'; base-uri 'self'`. **`style-src 'self'` has no `'unsafe-inline'`**: no `<style>` blocks, no `style="..."` attributes and no `element.setAttribute("style", …)` in shipped code. Style through classes in files under `src/styles/`, or set properties with the CSSOM (`el.style.setProperty(...)`, which CSP allows). Plus `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=(self)`, and `Cache-Control: no-store` on `/console/*`.

## Secrets

- They live only in Netlify env (Functions scope, marked secret): `ANTHROPIC_API_KEY`, `GITHUB_TOKEN`, `CONSOLE_PASSWORD_HASH`, `SESSION_SECRET`, `JOB_INVOKE_SECRET`, optional `OPEN_METEO_API_KEY`.
- **Stripe:** the app holds **no Stripe key** (Payment Links are public URLs, D-007). If a webhook is ever added, use a **restricted key** plus webhook signature verification, both in env only.
- Never `VITE_*`. CI: `! grep -rE "sk-ant-|github_pat_|ghp_" dist/`.
- Never echo upstream error bodies or headers. Log error codes and request ids only.

## Input handling

- Validate every body and query with Zod; reject unknown fields.
- Render model output and any user text with a sanitizer; never as raw HTML. Show diffs as escaped text.
- Netlify Forms bookings: client validation is for UX only. Treat every submission as untrusted data.

## Review checklist

- [ ] Auth on every console route; CSRF on every state change
- [ ] Rate limit and lockout present
- [ ] No secret reachable from the client bundle, logs or responses
- [ ] Headers present; the SW bypasses console routes
- [ ] Error responses are generic

## v2: Supabase Auth gate (Planned (D-009, not built))

**Everything in this section is planned.** The password gate above runs until one human cutover commit replaces it after QA and security sign-off. There is never a dual mode.
- Authority: **D-009 amendment A1 (Wave D)** in `docs/decisions.md`, which wins over this section.
- Rulings: `docs/plans/supabase-auth-plan.md` §5 (R-1…R-18) as amended by §7 (R-19…R-40; §7 wins).
- Pinned contracts: `docs/plans/v2-auth-build-plan.md` §3 (V2-C1…C11). **They win over this section.**
- Reasoning and sources: `docs/threat-model-auth-v2.md`.

- **Two sites, one repo (R-20, R-21):**
  - **Main site** `<main-host>`: public PWA, Forms, `/api/forecast`. No supabase-js, no Supabase host and no `sb_publishable_` in `dist/`. `/login`, `/signup`, `/account*`, `/console*` → 301 to the same path on `<auth-host>`; `/auth/*` → 404.
  - **Auth site** `<auth-host>`: only deny-listed code (`console.html`, `auth.html` and their assets); every `/api/console/*` function and every console secret. No service worker, no manifest. Unknown paths get `auth.html`, which strips `#…` first.
  - **The auth site never answers with a 3xx to another origin, on any path**: a redirect carries the request's fragment (threat model N-10). `<auth-host>` must be the auth site's primary domain.
  - Both entries refuse to start unless `location.origin === AUTH_ORIGIN` and `window.opener === null`.
- **Keys and origins (R-1, R-40):** the project URL and the **publishable** key only, in deny-listed `src/content/supabase-config.ts`; `MAIN_ORIGIN` and `AUTH_ORIGIN` in deny-listed `src/content/site-origins.ts`. Both constants only, no imports. Functions import `supabase-config.ts`. No `SUPABASE_*` or `VITE_SUPABASE_*` env vars. The Supabase host and `<auth-host>` may appear in no other file (`RESTRICTED_HOSTS`). Never a secret key (`sb_secret_…`), legacy `service_role` key or JWT secret, anywhere.
- **Console sign-in (R-24):** **Google only**, then the **console password** unlocks the session. **No TOTP or other MFA anywhere:** no `mfa.*`, `listFactors` or `getAuthenticatorAssuranceLevel` call in any file; MFA enrolment off in the dashboard.
- **Token custody (R-23):** both auth-site entries are **memory-only** (`persistSession: false`, `detectSessionInUrl: false`): no `localStorage`, IndexedDB, cookies or `BroadcastChannel`. A reload means signing in again.
  - Google runs through **our own PKCE leg** (`src/auth/oauth.ts`): S256 verifier in that tab's `sessionStorage` (`pb-pkce-console` / `pb-pkce-public`), deleted before the exchange, refused after 5 min; `POST /auth/v1/token?grant_type=pkce`; `setSession` on the memory client; `replaceState` strips `code`. Refuse and clear fragment tokens; never `setSession` from the URL.
  - Stock supabase-js PKCE is the fallback only if our leg fails the real-project check.
- **Guard order on every `/api/console/*` route (V2-C1, contract 2.0.0):**
  1. Same-origin: `Sec-Fetch-Site: same-origin`, `Origin ==` the auth site's URL (403 `forbidden`). A main-site page is `same-site` and fails.
  2. One `Authorization: Bearer`, ≤ 4 KB, `alg` ES256 and `kid` checked before any fetch (401 `unauthorized`).
  3. `jose` verify: ES256 only, known `kid`, exact `iss`, `aud` `authenticated`, `clockTolerance` 30 s, `requiredClaims` `exp`/`iat`/`sub`/`session_id`, `iat` not in the future; then `role` = `authenticated`, `sub` and `session_id` UUIDs, `is_anonymous` not true (401). `aal` is never authorized on.
  4. 8 h absolute from the oldest `amr` timestamp (401 `session_expired`).
  5. On every POST, `GET /auth/v1/user` (401). May narrow to unlock, Approve and job start after the W-8 check (R-35).
  6. Role from `profiles` with the user's token: exactly one `super_admin` row, else 403 `role_required`.
  7. **Unlock** (not on `unlock`/`lock`): Blobs `auth/unlock/<sha256(session_id)>` exists (strong read), `sub` matches, ≤ 8 h old, `pwv` current, else 403 `unlock_required`.
  8. Handler.

  Further rules for the guard:
  - No `getClaims` and no supabase-js on the server.
  - JWKS cached ≤ 10 min, at most one refetch per 60 s for an unknown `kid`.
  - Anything unavailable (JWKS, Auth, REST, the unlock record) gives 503 `auth_unavailable`: **fail closed**.
  - Every 401 carries `WWW-Authenticate: Bearer`. A wrong password is never a 401.
  - The JWT `role` claim is the Postgres role, not the app role. Never authorize on `user_metadata`.
- **Unlock (R-25, V2-C2):** `POST /api/console/unlock { password }` → guard 1–6 → an `amr` entry with method `oauth` (else 403 `password_failed`, no scrypt, no lockout count) → strict body (≤ 1,024 chars) → v1 IP lockout → scrypt against `CONSOLE_PASSWORD_HASH` with `timingSafeEqual` → write `{ sub, unlockedAt, pwv }` → 204. `pwv` = 16 hex of HMAC(`k_pwv` from `SESSION_SECRET`, `CONSOLE_PASSWORD_HASH`). Rate limit 5 per 60 s per IP. `POST /api/console/lock` (guard 1–6) deletes the record; the console calls it before sign-out and idle sign-out; the reaper deletes records older than 8 h.
- **Approve (R-26):** guard 1–7 → strict body `{ password }` → 404 → 409 → lockout → scrypt (403 `password_failed`: counted, no lock, no GitHub call) → 60 s lock → policy re-run → commit → audit `actorId`. Asked on **every** Approve; no step-up record.
- **Codes (R-27):** `forbidden`, `unauthorized`, `session_expired`, `role_required`, `unlock_required`, `password_failed`, `auth_unavailable` + the v1 codes. Removed: `mfa_required`, `step_up_required`, `csrf_failed`, `login_failed`, the `login`/`logout` routes. No `/me`.
- **CSRF:** token and `csrf_failed` retired. **Bearer only**: no cookie fallback, no CORS headers on console routes. `Sec-Fetch-Site` + `Origin` stay (in `_lib/auth-guard.ts`).
- **Headers (V2-C6, human commit): one CSP per site.**
  - Main: the v1 CSP unchanged (`connect-src 'self'`, no Supabase host).
  - Auth: v1 plus `connect-src 'self' https://<project-ref>.supabase.co` (exact host; never `*.supabase.co` or a Google host; OAuth is a top-level navigation). Every path: `Cross-Origin-Opener-Policy: same-origin`, `Referrer-Policy: no-referrer`, `Cache-Control: no-store` on HTML, `X-Robots-Tag: noindex`, HSTS.
- **Redirects (R-22):** Site URL = `https://<auth-host>/auth/callback`. Allow-list: exactly `/auth/callback`, `/auth/confirm`, `/auth/reset-password`, `/console/callback` on `<auth-host>`. `<main-host>` nowhere in Supabase; no wildcards or preview URLs. Email templates use `{{ .RedirectTo }}`; code passes `redirectTo`/`emailRedirectTo` from `AUTH_ORIGIN`.
- **Sessions (R-6 as amended):** JWT expiry 10 min; 8 h absolute and 8 h unlock on the server; 30 min idle → `lock` then sign out; `signOut({ scope: "global" })`, `local` when offline. Free has no time-box or inactivity timeout.
- **Brute force:** console password: lockout (10 failures/15 min → 15 min), unlock 5/60 s per IP, role and `oauth` checks before scrypt. Client passwords: Supabase's per-IP limits, minimum 12. `config.rateLimit` everywhere. **No CAPTCHA at launch**; adding one needs a security ruling (a third-party script on the auth site).
- **Env per site (R-28):** console variables on the auth site only, never team-shared. `CONSOLE_PASSWORD_HASH` (a new password, ≥ 16 random characters, used nowhere else) and `SESSION_SECRET` (derives only `k_ip` and `k_pwv`) **stay permanently**. Main-site copies only for the 14-day soak.
- **Secrets CI:** add `sb_secret_` to the grep of `dist/` **and** `dist-auth/`; guards also decode JWT-shaped literals and fail on `"role":"service_role"` or `"role":"anon"`.
- **Review checklist additions:**
  - [ ] No token in storage, cookies, logs or `BroadcastChannel`, on either entry; `sessionStorage` only in `src/auth/oauth.ts`.
  - [ ] Bearer only.
  - [ ] Claims checked, not just the signature (including `exp`/`iat` presence).
  - [ ] Role read per request; unlock checked per request (step 7).
  - [ ] The console password on every Approve; `oauth` `amr` required for unlock.
  - [ ] No MFA call anywhere.
  - [ ] The auth site serves only deny-listed code and never redirects to another origin.
  - [ ] Site URL and redirect URLs on `<auth-host>` only.
  - [ ] Functions get the Supabase URL only by importing `supabase-config.ts`; links to the auth site only from `site-origins.ts`.

*Superseded by Wave D (history):* one site, a console signing in with email, password and TOTP, `aal2` on every route, a single-use TOTP step-up, no Google on the console, one site-wide CSP, the Site URL on the production domain with three redirect URLs, `sessionStorage` sessions on `auth.html`, and `CONSOLE_PASSWORD_HASH`/`SESSION_SECRET` retiring after the soak.
