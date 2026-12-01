---
name: system-architecture
description: The PhotobookingTeam system architecture and how to change it - static Vite front end, Netlify Functions, Netlify Forms for bookings, Blobs for console state, module boundaries, API contracts and decision records. Use when designing a feature, defining an /api contract, placing code, or recording an architecture decision.
user-invocable: false
---

# System architecture (S3)

Owner: `software-architect`. Shared by `orchestrator`, `security-expert`, `agent-console-engineer` and `netlify-engineer`.

Full detail: `docs/03-architecture-netlify.md`, `docs/04-agent-console-and-security.md`, `docs/decisions.md`.

## Fixed decisions (don't reopen without the owner)

- D-001: PWA on Netlify, static front end + Netlify Functions, **no other servers**
- D-002: bookings in **Netlify Forms**; D-003: email notification, no calendar
- D-007: 30% deposit through **Stripe Payment Links** (Stripe-hosted; no Stripe key and no card data in our app)
- D-004: Approve commits **straight to `main`**; D-005: **Netlify Free plan**; D-006: fine-grained token
- **D-009 (planned, not built; the owner hasn't accepted it yet):** accounts and roles with **Supabase Auth** (email + password, Continue with Google), one `public.profiles` table with `role` under RLS, a **super_admin-only** Agent Console. It amends D-001 (Supabase is a managed service, not a server we run) and D-002 (Supabase holds account data only, never bookings). Design: `docs/adr/009-supabase-auth.md`. **D-008 is reserved** for the owner's sign-off on ADR-008. Until v2 is cut over, the v1 console password gate below is the truth

## System map (v1, as built)

```
Browser/PWA ─ static pages (dist/) ─ sw.js
   ├─ POST /  (Netlify Forms: booking, questionnaire) → email notification
   ├─ → buy.stripe.com Payment Link (?client_reference_id&prefilled_email) → redirect /booking/deposit-received
   ├─ GET  /api/forecast            → Open-Meteo proxy + golden hour + score
   └─ /console → /api/console/*     → login, agents, chat (stream ≤60 s),
                                      jobs (background ≤15 min), proposals, approve
Functions → Open-Meteo | Claude API | GitHub REST (fine-grained PAT) | Blobs (console state)
Push to main → Netlify build → production deploy
```

### Planned (D-009, not built): what v2 adds

```
index.html (main bundle, proposable) ─ never imports supabase-js; only <a href="/login">
console.html  /console, /console/*  ─ deny-listed code only; Supabase session in MEMORY
              (persistSession:false: no storage, no BroadcastChannel); password + TOTP, no Google
   └─ fetch Authorization: Bearer <access token> → /api/console/*
auth.html     /login /signup /auth/callback /auth/confirm /auth/reset-password /account
              ─ deny-listed code only; sessionStorage; Google via PKCE redirect; aal1 only
Browser ⇄ https://<project-ref>.supabase.co (Auth) · Google = top-level navigation only
Console functions → Supabase JWKS (jose, ES256, cache ≤ 10 min) · /auth/v1/user (POST routes)
                  · /rest/v1/profiles?select=role (every request, user's own token, RLS)
agent-job-background: JOB_INVOKE_SECRET + jobs/<id>.actorId (no token in Blobs)
/api/forecast and Netlify Forms: public, no Supabase dependency
```

- **Invariant A:** credentials, auth codes and tokens exist only in documents that load deny-listed code only (`console.html`, `auth.html`).
- **Guard order (contract 2.0.0, planned):** same-origin (403 `forbidden`) → Bearer present → token verified (401 `unauthorized`) → `/auth/v1/user` on POST (401) → role read (403 `role_required`) → `aal2` (403 `step_up_required`) → fresh TOTP on Approve (403 `step_up_required`) → handler. Supabase unreachable → 503 `upstream_error` (fail closed). New `GET /api/console/me` → `{ userId, role, aal }`; `login`/`logout` routes removed.
- **Config:** project URL and **publishable** key only, in deny-listed `src/content/supabase-config.ts` (shared by browser and functions). Never a Supabase secret or `service_role` key anywhere. Admin actions (roles, deleting users) only in the Supabase dashboard.

## Module boundaries

| Path | Owns | Rules |
|---|---|---|
| `src/lib/` | Pure shared logic: `golden-hour.ts`, `score.ts`, `locations.ts`, `booking-schema.ts`, `pricing.ts`, `contracts.ts` | No DOM, no `fetch`, no env. Imported by the browser **and** functions. 100% unit-tested. **`golden-hour.ts`, `score.ts` and `locations.ts` are deny-listed for console proposals** (H-2): `forecast.mts` runs them next to the secrets, so score tuning is a human commit |
| `src/pages/`, `src/components/` | UI | Talks only to `/api/*` and `POST /` (Forms). Proposable, **except `src/pages/console.ts`** (the console loader, deny-listed, M-1). Changes to `src/main.ts`, `src/components/**`, `src/styles/**` and `index.html` get the `console_surface` banner |
| `src/console/**` | Agent Console UI | Deny-listed. Imports only from itself or other deny-listed files (`import type` for proposable ones) |
| `src/sw.ts`, `public/sw.js` | Service worker | Human-reviewed only (both deny-listed for console proposals) |
| `src/content/payment-links.ts` | Stripe Payment Link URLs | Deny-listed: a changed link could redirect client money |
| `netlify/functions/*.mts` | HTTP endpoints | Thin: auth → validate → call `_lib` → respond |
| `netlify/functions/_lib/` | auth, paths allow-list, github, claude, blobs, budget, jobs, proposals | Security-critical; deny-listed for console proposals |
| `tests/guards/**` | Build guard scripts (`guard:src`, `guard:dist`) | Deny-listed: parse-only, independent copies of the contracts (ADR-008) |
| `docs/decisions.md` | Owner decisions | Deny-listed: no agent rewrites them |
| `.claude/agents`, `.claude/skills` | Agent team | Bundled into functions with `included_files`; proposals get the `agent_team` banner |

Source of truth for every deny entry: `netlify/functions/_lib/paths.ts` (`WRITE_DENY`); full list in the `llm-agent-security` skill.

**Planned (D-009, not built): v2 module additions** (ADR-009 §5; all deny-listed once `paths.ts` changes in a human commit; `security-expert` owns the deny wording):

| Path | Owns | Rules |
|---|---|---|
| `console.html`, `auth.html` | The two isolated entries | Import closure ⊆ `WRITE_DENY` (checked by `guard:src`); own CSS only; added to the `guard:dist` expected set |
| `src/auth/**` | Browser Supabase clients (console: memory; public: `sessionStorage`, PKCE), the `next` validator, the six auth pages | Never imported by the main bundle |
| `src/content/supabase-config.ts` | Project URL + publishable key | No imports; also in `SERVER_RUNTIME_SOURCES` |
| `netlify/functions/_lib/supabase-auth.ts`, `_lib/console-guard.ts`, `console-me.mts` | Token verification (`jose`), role read, the guard | Replace `_lib/csrf.ts` and the session parts of `_lib/auth.ts`; no supabase-js on the server |
| `supabase/migrations/**` | `profiles` table, RLS, triggers | Reviewed SQL the owner pastes into the Supabase SQL editor; no Supabase access token in our systems |
| `src/pages/console.ts` | v1 console loader | Retired by `console.html` |

Retired at cutover: `console-login.mts`, `console-logout.mts`, Blobs `auth/sessions/*` (and `auth/lockout/*` if TOTP is the step-up); env `CONSOLE_PASSWORD_HASH` and `SESSION_SECRET` after a 14-day soak. `jobs/<id>` and `audit/*` gain `actorId` (UUID, never an email).

## API contract rules

- JSON in, JSON out; errors are `{ error: { code, message } }` with correct status codes (400/401/403/404/409/422/429/500).
- Every endpoint declares `config.path`, `config.method` and `config.rateLimit`.
- Version contracts in `docs/api.md`. Changing a field means updating the browser, the function and the tests in one proposal.
- The forecast response is `{ location, date, sun: { sunrise, sunset, goldenStart, goldenEnd, blueEnd, azimuthSunset }, hourly: [...], score: { value, label, reasons[] }, confidence, attribution }`.

## Limits to design within

Sync function 60 s; buffered 6 MB; stream 20 MB (assume the 60 s limit); background 15 min with a 256 KB payload and automatic retries; scheduled 30 s; memory fixed at 1024 MB and region `cmh` on Free.

## Decision records

Write new ones as `docs/adr/NNN-title.md` (Context, Decision, Consequences, Alternatives). Owner decisions go in `docs/decisions.md`. Only the owner adds those; the architect drafts them.

## Review checklist for any design

- [ ] Fits D-001…D-007 (and, once accepted, D-009)
- [ ] No secret or client PII reaches the browser bundle, Blobs or agent prompts; no account data (emails, Google names or photos, tokens) in logs, Blobs, the repo, tests or prompts
- [ ] Planned v2 auth work: no token or credential in a document that loads proposable code (Invariant A); no Supabase secret key anywhere
- [ ] Each step stays within the function time and size limits
- [ ] Shared logic lives in `src/lib`, not duplicated
- [ ] Contract documented and testable
