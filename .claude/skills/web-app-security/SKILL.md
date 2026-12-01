---
name: web-app-security
description: Web security controls for PhotobookingTeam - console password gate with scrypt hash, signed HttpOnly SameSite=Strict session cookies, CSRF and Origin checks, CSP and security headers, rate limits and lockout, safe errors, and no secrets in the browser; plus the planned (D-009, not built) Supabase Auth gate - bearer tokens kept in memory, token and role checks per request, aal2 and single-use TOTP step-up. Use when building or reviewing auth, headers, any /api/console route, or anything that could leak a secret.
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

**Everything in this section is planned.** The password gate above runs until a human cutover commit replaces it after QA and security sign-off. There is never a dual mode.
- Rulings: `docs/plans/supabase-auth-plan.md` §5 (R-1…R-18).
- Pinned contracts: `docs/plans/v2-auth-build-plan.md` §3 (V2-C1…C10). **They win over this section.**
- Reasoning and sources: `docs/threat-model-auth-v2.md`.

- **Keys (R-1):** only the project URL and the **publishable** key, in the deny-listed `src/content/supabase-config.ts` (constants, no imports, in `SERVER_RUNTIME_SOURCES`).
  - **Functions import `supabase-config.ts`**, like the browser auth code does.
  - No `SUPABASE_*` or `VITE_SUPABASE_*` env vars, and no start-up comparison. The host may appear in no other file (`RESTRICTED_HOSTS`).
  - Never a secret key (`sb_secret_…`), legacy `service_role` key or JWT secret, anywhere.
- **Token custody (R-3):** the owner signs in only on `/console` (isolated `console.html`, deny-listed code only) with **email, password and TOTP. No Google on the console**, so there's no redirect leg and no PKCE helper.
  - Console client: `persistSession: false`, so the session is **in memory only**. No `localStorage`, `sessionStorage`, cookies or IndexedDB, and **no session on any `BroadcastChannel`** (supabase-js posts the whole session there when `persistSession` is on).
  - The console refuses to start when `window.opener` is set.
  - **No MFA challenge or verify outside `console.html`.** An MFA verify on a broadcasting page would create an `aal2` session carrying a fresh `totp` timestamp that same-origin code could use. That includes a TOTP user's password reset.
  - Public `auth.html` pages (Google, sign-up, reset): `flowType: "pkce"` (the default is implicit), `sessionStorage`, no MFA calls. Their `aal1` sessions are treated as exposed.
  - Option D (a separate console origin) is the fallback if the isolation tests fail.
- **Guard order on every `/api/console/*` route (R-8, V2-C1):**
  1. Same-origin: `Sec-Fetch-Site`, `Origin == URL` (403 `forbidden`).
  2. One `Authorization: Bearer`, ≤ 4 KB, `alg` ES256 and `kid` checked before any fetch (401 `unauthorized`).
  3. `jose` verify: ES256 only, known `kid`, exact `iss`, `aud` `authenticated`, `clockTolerance` 30 s; then `role` = `authenticated`, `sub` a UUID, `session_id` present, `is_anonymous` not true (401). Also require `exp` and `iat`, and refuse a future `iat`: `jose` skips both checks unless told to (threat model N-6).
  4. 8 h absolute from the oldest `amr` timestamp (401 `session_expired`).
  5. On every POST, `GET /auth/v1/user` (401). This catches sign-out and deleted users.
  6. Role from `profiles` with the user's token: exactly one `super_admin` row, else 403 `role_required`.
  7. `aal2` (403 `mfa_required`).
  8. Handler.

  Further rules for the guard:
  - No `getClaims` and no supabase-js on the server.
  - JWKS cached ≤ 10 min, at most one refetch per 60 s for an unknown `kid`.
  - Anything unavailable gives 503 `auth_unavailable`: **fail closed**.
  - Every 401 carries `WWW-Authenticate: Bearer`.
  - The JWT `role` claim is the Postgres role, not the app role. Never authorize on `user_metadata`.
- **Approve step-up (R-5, V2-C2):** a fresh, **single-use** TOTP.
  - **Fresh:** the newest `amr` entry with method `totp` or `mfa/totp`, ≤ 300 s old and ≤ 60 s in the future. A `string[]` `amr` fails closed. `aal2` from `mfa/phone`, `mfa/webauthn` or `mfa/recovery_code` doesn't count.
  - **Order:** guard → freshness → body `{}` → 404 → 409 → **consume** → 60 s lock → policy re-run → commit → audit `actorId`.
  - **Consume:** Blobs `auth/stepup/<sha256(session_id + ":" + totpTimestamp)>` = `{ usedAt }` with `onlyIfNew`. A conflict gives 403 `step_up_required`. A failed commit still spends it. The reaper deletes records after 15 min.
- **CSRF:** token and `csrf_failed` retired. `Sec-Fetch-Site` + `Origin` stay (in `_lib/auth-guard.ts`). No cookie fallback, no CORS headers on console routes.
- **Headers (netlify.toml, human commit; R-13):**
  - **One site-wide CSP**, v1 plus `connect-src 'self' https://<project-ref>.supabase.co` (exact host; never `*.supabase.co` or a Google host; OAuth is a top-level navigation). No per-path CSP.
  - On `/console`, `/console/*`, `/auth/*`, `/login`, `/signup`, `/account*`: `Cross-Origin-Opener-Policy: same-origin`, `Referrer-Policy: no-referrer`, `Cache-Control: no-store`, `X-Robots-Tag: noindex`.
- **Redirects (R-9):** Site URL = `https://<production-domain>/auth/callback` (deny-listed `auth.html`, never `/`). Allow-list: exactly `/auth/callback`, `/auth/confirm`, `/auth/reset-password`; no wildcards or preview URLs.
- **Sessions (R-6):** JWT expiry 10 min; 8 h absolute on the server; 30 min idle sign-out in the UI; logout `signOut({ scope: "global" })`, `local` when offline.
- **Brute force:** Supabase's per-IP limits guard sign-in; TOTP (`aal2`) is the control; keep `config.rateLimit` everywhere; no CAPTCHA at launch.
- **Secrets CI:** add `sb_secret_` to the `dist/` grep; guards also decode JWT-shaped literals and fail on `"role":"service_role"` or `"role":"anon"`.
- **Review checklist additions:**
  - [ ] No token in storage, cookies, logs or `BroadcastChannel`.
  - [ ] Bearer only.
  - [ ] Claims checked, not just the signature (including `exp`/`iat` presence).
  - [ ] Role read per request.
  - [ ] aal2 + fresh single-use TOTP on Approve.
  - [ ] No MFA call outside `src/console/**`.
  - [ ] Site URL and redirect URLs land on deny-listed pages only.
  - [ ] Functions get the Supabase URL only by importing `supabase-config.ts`.
