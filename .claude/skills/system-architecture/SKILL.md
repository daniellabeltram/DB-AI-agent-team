---
name: system-architecture
description: The PhotobookingTeam system architecture and how to change it - static Vite front end, Netlify Functions, Netlify Forms for bookings, Blobs for console state, module boundaries, API contracts and decision records. Use when designing a feature, defining an /api contract, placing code, or recording an architecture decision.
user-invocable: false
---

# System architecture (S3)

Owner: `software-architect`. Shared by `orchestrator`, `security-expert`, `agent-console-engineer`, `netlify-engineer` and `supabase-auth-engineer`.

Full detail: `docs/03-architecture-netlify.md`, `docs/04-agent-console-and-security.md`, `docs/decisions.md`.

## Fixed decisions (don't reopen without the owner)

- D-001: PWA on Netlify, static front end + Netlify Functions, **no other servers**
- D-002: bookings in **Netlify Forms**; D-003: email notification, no calendar
- D-007: 20% deposit (amended 2026-12-03 from 30%; School Plays is a quote request with no deposit) through **Stripe Payment Links** (Stripe-hosted; no Stripe key and no card data in our app)
- D-004: Approve commits **straight to `main`**; D-005: **Netlify Free plan**; D-006: fine-grained token
- **D-009 with amendment A1 (Planned, not built).** Accepted by the owner 2026-12-01. A1 (Wave D) closes the open points. ADR-009 is "Accepted (planned, not built), amended by Wave D".
  - **Accounts and roles:** **Supabase Auth on the Free plan**, with one `public.profiles` table and `role` under RLS.
  - **Clients:** email + password or Continue with Google. Sign-ups are **on**.
  - **Two Netlify sites from this repo.** The console and the sign-in pages live on the **auth site** (`<auth-host>`), which serves only deny-listed code and holds every console secret.
  - **The console is super_admin-only.** It signs in with **Google only**, is unlocked with the **console password** (`CONSOLE_PASSWORD_HASH`), and asks for that password again on every Approve. **No TOTP or other MFA anywhere.** Sessions are memory-only on both entries.
  - **Config:** the URL and publishable key in `src/content/supabase-config.ts`, the two origins in `src/content/site-origins.ts`. No `SUPABASE_*` env vars.
  - **Amends** D-001 (Supabase is a managed service, not a server we run) and D-002 (Supabase holds account data only, never bookings).
  - **Where things are:** the design in `docs/adr/009-supabase-auth.md`; the rulings R-19…R-40 in `docs/plans/supabase-auth-plan.md` §7; the pinned contracts V2-C1…C11 in `docs/plans/v2-auth-build-plan.md` §3 (the contract wins).
  - **D-008 is reserved** for the owner's sign-off on ADR-008.
  - A1 is in `docs/decisions.md`; no build wave starts without the owner's go (R-19). Until v2 is cut over, the v1 console password gate below is the truth.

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

### Planned (D-009 + A1, not built): what v2 adds (two sites, one repo)

```
MAIN SITE <main-host> (existing; npm run build → dist/)
  index.html, main bundle (proposable), sw.js, manifest ─ never loads supabase-js; no Supabase host in dist/
     footer (home, planner, About): plain <a> "Sign in"/"Create account" → AUTH_ORIGIN/login, /signup
  POST / (Netlify Forms) · GET /api/forecast (public, no Supabase dependency)
  /login /signup /account* /console*  → 301 to the same path on <auth-host> (query kept) · /auth/* → 404
  Functions: forecast only · env after the soak: OPEN_METEO_API_KEY at most

AUTH SITE <auth-host> (new; npm run build:auth → dist-auth/; deny-listed code + npm packages ONLY;
           no SW, no manifest, Forms off; NEVER a 3xx to another origin)
  console.html  /console, /console/*, /console/callback ─ Google ONLY → unlock (console password) → app
  auth.html     /login /signup /auth/callback /auth/confirm /auth/reset-password /account, every other path
  both: createMemoryClient (persistSession:false: no storage, no BroadcastChannel), single-page apps,
        Google via our PKCE leg (src/auth/oauth.ts; verifier in tab sessionStorage ≤ 5 min),
        refuse unless location.origin === AUTH_ORIGIN and window.opener === null; NO MFA anywhere
     └─ fetch Authorization: Bearer <access token> → /api/console/* (same origin)
  Functions: every console-*.mts incl. unlock + lock, agent-job-background, console-reaper
  Env: every console secret, incl. CONSOLE_PASSWORD_HASH and SESSION_SECRET (permanent)
  Blobs (own console store): auth/unlock/*, auth/lockout/*, jobs, proposals, audit (actorId)
Browser ⇄ https://<project-ref>.supabase.co (Auth) · Google = top-level navigation only
Console functions → JWKS (jose, ES256, cache ≤ 10 min, ≤ 1 refetch / 60 s) · /auth/v1/user (POST routes)
                  · /rest/v1/profiles?select=role&id=eq.<sub> (every request, user's own token, RLS)
agent-job-background: JOB_INVOKE_SECRET + jobs/<id>.actorId (no token in Blobs, no Supabase call)
One push to main builds both sites (unless an ignore rule skips one; rules fail toward building)
```

- **Invariant A, two-site form (R-21):** credentials, auth codes and tokens exist only in documents that load deny-listed code only, on an origin that serves nothing else.
  1. The auth site serves only output built from deny-listed sources and npm packages.
  2. It never redirects to another origin. Unknown paths get `auth.html`, which strips `#…` first.
  3. Both entries refuse to start unless `location.origin === AUTH_ORIGIN` and `window.opener === null`.
  4. The main site has no Supabase code, host or key, and 301s the auth paths to the auth site (`/auth/*` → 404).

  **Why D alone isn't enough (W-1):** one Supabase project means one token valid everywhere, and a silent `prompt=none` mint is possible. That's why custody (memory-only) and the unlock are the second and third layers.
- **Guard order (contract 2.0.0, planned, V2-C1):**
  1. Same-origin with the **auth site's** URL (403 `forbidden`).
  2. Bearer shape, `alg` ES256 + `kid` (401 `unauthorized`).
  3. `jose` verify + post-checks (401 `unauthorized`); past 8 h → 401 `session_expired`.
  4. `/auth/v1/user` on POST (401 `unauthorized`). It may narrow to unlock, approve and job start after the W-8 check (R-35).
  5. Role read (403 `role_required`).
  6. **Unlock:** `auth/unlock/<sha256(session_id)>` exists (strong read), its `sub` matches, ≤ 8 h, current `pwv` (403 **`unlock_required`**).
  7. Handler.

  Further rules:
  - Supabase or the unlock record unavailable → 503 **`auth_unavailable`** (fail closed). `upstream_error` stays **GitHub and Claude only**.
  - Levels: `read`, `write`, `approve`, plus `unlock` (steps 1–5 only, for `unlock` and `lock`).
  - `aal` is never authorized on.
  - `login` and `logout` are removed, and there is **no `/me` route**. The console reads its state from `GET /api/console/agents`.
- **Unlock (V2-C2):** `POST /api/console/unlock { password }`.
  1. Guard 1–5.
  2. An `oauth` `amr` entry, else 403 `password_failed` (no scrypt, no count).
  3. Strict body.
  4. v1 IP lockout.
  5. scrypt against `CONSOLE_PASSWORD_HASH`.
  6. Write `{ sub, unlockedAt, pwv }`.
  7. 204.

  `pwv` = 16 hex of HMAC(`k_pwv` from `SESSION_SECRET`, `CONSOLE_PASSWORD_HASH`), so changing either var cancels every unlock. `POST /api/console/lock` (guard 1–5) deletes the record.
- **Approve (V2-C2):**
  1. Guard 1–6.
  2. Strict body `{ password }`.
  3. 404.
  4. 409.
  5. Lockout.
  6. scrypt. Wrong or locked → 403 **`password_failed`**: counted, no lock, no GitHub call.
  7. 60 s lock.
  8. Policy re-run.
  9. Commit.
  10. Audit with `actorId`.

  There is no step-up record.
- **Sessions:** JWT expiry 10 min; 8 h absolute (server, oldest `amr`); unlock ≤ 8 h; 30 min idle (console UI) → `lock`, then sign out `global` (`local` offline). Every sign-in creates a new session, so a reload means Google plus the unlock again.
- **Config:** two deny-listed constants files.
  - `src/content/supabase-config.ts`: the project URL and the **publishable** key, shared by browser and functions.
  - `src/content/site-origins.ts`: `MAIN_ORIGIN`, `AUTH_ORIGIN`.

  **No `SUPABASE_*` env vars.** Never a Supabase secret or `service_role` key anywhere. Every console env var lives on the auth site only, never team-shared. Admin actions (roles, deleting users) happen only in the Supabase dashboard.
- **Supabase URL configuration (R-22):**
  - Site URL = `https://<auth-host>/auth/callback`.
  - Exactly four redirect URLs, all on `<auth-host>`: `/auth/callback`, `/auth/confirm`, `/auth/reset-password`, `/console/callback`.
  - `<main-host>` appears nowhere in Supabase.
  - Email templates use `{{ .RedirectTo }}`, never `{{ .SiteURL }}` + a path.
- **CSP:** one per site. Main: the v1 CSP, no Supabase host. Auth: `connect-src 'self' https://<project-ref>.supabase.co`.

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

**Planned (D-009 + A1, not built): v2 module additions** (ADR-009 §5; all deny-listed once `paths.ts` changes in a human commit, V2-C7/R-40; `security-expert` owns the deny wording):

| Path | Owns | Rules |
|---|---|---|
| `console.html`, `auth.html` | The two entries, built **only** into the auth site's `dist-auth/` | Import closure ⊆ `WRITE_DENY` ∪ npm packages (`guard:src`), with no `persistSession: true`, `BroadcastChannel`, `localStorage`, `indexedDB`, `document.cookie`, `cookieStore`, `postMessage`, `window.open` or `caches.` inside it; own CSS only; `guard:dist` per output |
| `src/auth/**` | `client.ts` (`createMemoryClient(entry)`, memory-only), **`oauth.ts`** (our PKCE leg; the only `sessionStorage` user), `redirects.ts` (`safeNext(raw, origin, entry)`, the four R-22 URLs), **`copy.ts` (all auth copy, R-18)**, `main.ts`, `pages/**` (an SPA) | Never imported by the main bundle. No MFA calls anywhere |
| `src/console/**` | Console UI: Google sign-in, `view-callback.ts`, `view-unlock.ts`, the Approve password sheet, the not-owner view, idle → `lock` + sign out | No email/password form; no `view-mfa.ts` |
| `src/content/supabase-config.ts` | Project URL + publishable key | No imports; also in `SERVER_RUNTIME_SOURCES`; the only file naming the Supabase host |
| `src/content/site-origins.ts` | `MAIN_ORIGIN`, `AUTH_ORIGIN` | No imports; the only file naming `<auth-host>` (`RESTRICTED_HOSTS`); imported by the main bundle for links only |
| `netlify/functions/_lib/auth-supabase.ts` | `verifyAccessToken` (`jose`), `checkUserSession` (`/auth/v1/user`), `readRole` | No supabase-js on the server; fetch only through `deps.fetch` |
| `netlify/functions/_lib/auth-guard.ts` | `guardConsoleRequest(req, deps, { level })`, `level` `read` / `write` / `approve` / `unlock`, including `checkSameOrigin` | Replaces `_lib/csrf.ts` and the session parts of `_lib/auth.ts` |
| `netlify/functions/_lib/auth-unlock.ts` (**replaces `auth-stepup.ts`**) | `hasOauthAmr`, `verifyConsolePassword`, `checkLockout`, `recordFailure`, `passwordVersion`, `writeUnlock`, `hasValidUnlock`, `deleteUnlock` | scrypt and the lockout move here from `_lib/auth.ts`. Server auth modules are all `_lib/auth-*.ts` (covered by the `_lib/auth*` read-deny) |
| `netlify/functions/console-unlock.mts`, `console-lock.mts` | The two new routes | Thin; auth site only |
| `supabase/migrations/0001_profiles.sql` | `profiles` table, RLS, the role-guard trigger, `private.handle_new_user()` (definer, `search_path = ''`, always `'user'`) | Reviewed SQL the owner pastes into the Supabase SQL editor; no Supabase access token in our systems |
| The auth site's config and ignore scripts | Two-site build and deploy (paths named by Nell, R-38) | Deny-listed, like nested `netlify.toml`, `_headers`, `_redirects` and any second `vite.config.*` |
| `src/pages/console.ts` | v1 console loader | Deleted at cutover |

**Retired at cutover:**
- The files `console-login.mts`, `console-logout.mts`, `_lib/csrf.ts` and `_lib/auth.ts` (after scrypt and the lockout move to `auth-unlock.ts`).
- The `__Host-session` cookie and the CSRF token.
- On the main site after the **14-day soak**: every console env var and the `auth/*` keys of its v1 Blobs store.

**Not retired (A1, R-28):** `CONSOLE_PASSWORD_HASH` and `SESSION_SECRET` stay **permanently on the auth site**. `SESSION_SECRET` derives only `k_ip` and `k_pwv`.

**Auth-site Blobs:**
- New: `auth/unlock/<sha256(session_id)>` (`{ sub, unlockedAt, pwv }`, strong; deleted by `lock` and by the reaper after 8 h).
- Kept: `auth/lockout/<HMAC(k_ip, ip)>` (the reaper purges expired ones).
- **There is no `auth/stepup/*`.**
- `jobs/<id>`, `proposals/<id>` and `audit/*` gain `actorId` (a UUID, never an email).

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

- [ ] Fits D-001…D-007 (and D-009 with amendment A1 for v2 auth work; the V2-C1…C11 contracts win over prose)
- [ ] No secret or client PII reaches the browser bundle, Blobs or agent prompts; no account data (emails, Google names or photos, tokens, passwords) in logs, Blobs, the repo, tests or prompts
- [ ] Planned v2 auth work, Invariant A (two-site form):
  - Tokens and the console password exist only on the auth site, in documents that load deny-listed code only.
  - The auth site never answers a 3xx to another origin.
  - The main site loads no Supabase code and holds no console secret after the soak.
- [ ] Planned v2 auth work, custody: memory-only sessions on both entries (no storage, no `BroadcastChannel`; `sessionStorage` only in `src/auth/oauth.ts`), and no MFA call anywhere.
- [ ] Planned v2 auth work, the gate: guard step 6 is the unlock; Approve takes `{ password }`; error codes as V2-C1 (`unlock_required`, `password_failed`, `auth_unavailable` for Supabase, `upstream_error` only for GitHub and Claude; no `mfa_required` or `step_up_required`).
- [ ] Planned v2 auth work, config: no Supabase secret key and no `SUPABASE_*`/`VITE_SUPABASE_*` env var anywhere; server auth modules named `_lib/auth-*.ts`; the Supabase Site URL and redirect URLs only on `<auth-host>`.
- [ ] Two sites: each change names which site it deploys to. Every new config file or script for the auth site is deny-listed. Builds per push fit Free credits (R-38).
- [ ] Each step stays within the function time and size limits
- [ ] Shared logic lives in `src/lib`, not duplicated
- [ ] Contract documented and testable
