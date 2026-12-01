---
name: web-app-security
description: Web security controls for PhotobookingTeam - console password gate with scrypt hash, signed HttpOnly SameSite=Strict session cookies, CSRF and Origin checks, CSP and security headers, rate limits and lockout, safe errors, and no secrets in the browser; plus the planned (D-009, not built) Supabase Auth gate - bearer tokens kept in memory, token and role checks per request, aal2 and single-use TOTP step-up. Use when building or reviewing auth, headers, any /api/console route, or anything that could leak a secret.
user-invocable: false
---

# Web app security (S15)

Owner: `security-expert`. Shared by `software-architect`, `agent-console-engineer`, `qa-engineer` and `netlify-engineer`.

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

**Everything in this section is planned. The password gate above is what runs until a human cutover commit replaces it after QA and security sign-off; never both half-on.** Full reasoning and sources: `docs/threat-model-auth-v2.md`; contract: `docs/adr/009-supabase-auth.md`.

- **Keys:** only the project URL and the **publishable** key, in the deny-listed `src/content/supabase-config.ts` (functions read `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` from env and refuse to run if the host differs from the pinned one). Never a secret key (`sb_secret_…`), legacy `service_role` key or JWT secret, anywhere.
- **Token custody:** the owner signs in only on `/console` (isolated `console.html`, deny-listed code only). Session **in memory only**: no `localStorage`, cookies or IndexedDB, and **no session on any `BroadcastChannel`** (supabase-js posts the whole session there when `persistSession` is on). `flowType: "pkce"` set explicitly (the default is implicit). Only the PKCE verifier touches `sessionStorage`, then it's deleted.
- **Guard order on every `/api/console/*` route:** same-origin (`Sec-Fetch-Site`, `Origin == URL`) → `Authorization: Bearer` only → verify (ES256 only, known `kid`, `iss` exact, `aud` and `role` = `authenticated`, `is_anonymous` not true, `exp`/`nbf` ±60 s) → role from `profiles` with the user's token (`super_admin`, else 403; no row = 403) → `aal2` and 8 h absolute (oldest `amr` timestamp) → handler. `getClaims` checks signature and `exp` only, so add the claim checks. JWKS cached ≤ 10 min; anything unavailable → 503, **fail closed**.
- **`getUser`** on Approve and job start (catches sign-out and deleted users). The JWT `role` claim is the Postgres role, not the app role. Never authorize on `user_metadata`.
- **Approve step-up:** fresh, **single-use** TOTP (newest `amr` `totp` ≤ 300 s old and newer than the last consumed, recorded in Blobs `auth/stepup/<sha256(session_id)>` by conditional write) before the 60 s lock.
- **CSRF:** token retired; keep `Sec-Fetch-Site` + `Origin`; no CORS headers on console routes.
- **Headers (netlify.toml, human commit):** `connect-src 'self' https://<project-ref>.supabase.co` (exact host; never `*.supabase.co` or a Google host; OAuth is a top-level navigation). On `/console*` and `/auth/*`: `Cross-Origin-Opener-Policy: same-origin`, `Referrer-Policy: no-referrer`, `Cache-Control: no-store`, `X-Robots-Tag: noindex`.
- **Sessions:** JWT expiry 10 min; 8 h absolute on the server; 30 min idle sign-out in the UI; logout `signOut({ scope: "global" })`.
- **Brute force:** Supabase's per-IP limits guard sign-in; TOTP (`aal2`) is the control; keep `config.rateLimit` everywhere; no CAPTCHA at launch.
- **Secrets CI:** add `sb_secret_` to the `dist/` grep; guards also decode JWT-shaped literals and fail on `"role":"service_role"` or `"role":"anon"`.
- **Review checklist additions:** no token in storage, cookies, logs or `BroadcastChannel`; Bearer only; claims checked, not just the signature; role read per request; aal2 + fresh single-use TOTP on Approve; Site URL and redirect URLs land on deny-listed pages only.
