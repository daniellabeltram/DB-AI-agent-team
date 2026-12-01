---
name: web-app-security
description: Web security controls for PhotobookingTeam - console password gate with scrypt hash, signed HttpOnly SameSite=Strict session cookies, CSRF and Origin checks, CSP and security headers, rate limits and lockout, safe errors, and no secrets in the browser. Use when building or reviewing auth, headers, any /api/console route, or anything that could leak a secret.
user-invocable: false
---

# Web app security (S15)

Owner: `security-expert`. Shared by `software-architect`, `agent-console-engineer`, `qa-engineer` and `netlify-engineer`.

Source: `docs/04-agent-console-and-security.md` §5.3–5.6.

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
