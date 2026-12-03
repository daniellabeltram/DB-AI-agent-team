# PhotobookingTeam v2: Supabase Auth build plan (orchestrator)

Author: Conrad (orchestrator) · 2026-12-01 · Status: **Planned (D-009, not built). Rewritten for Wave D** (`docs/plans/supabase-auth-plan.md` §7, R-19…R-40). **Don't dispatch until:**
- D-009 amendment A1 is committed (R-19);
- Nell's two-site check has passed (R-38);
- the owner has answered §0.

**Goal (one sentence):** replace the v1 console password gate with Supabase Auth on a **second Netlify site**. The parts:
- **Clients** sign up and sign in with email and password or Continue with Google, on isolated auth pages.
- **The owner** signs in to a `super_admin`-only Agent Console with **Google only**, unlocks it with the **console password**, and types that password again on every Approve.
- **Roles:** a `profiles` table with a `role` column under RLS.
- **Every `/api/console/*` function** verifies the token, reads the role and checks the unlock on every request.
- **Isolation:** both auth entries live on their own origin, with memory-only sessions.
- **Gate:** `npm run build` (both outputs), unit, function, RLS and E2E tests, and a security review.

**Inputs:**
- **The rulings:** `docs/plans/supabase-auth-plan.md` §5 (R-1…R-18) as amended by **§7 (R-19…R-40; §7 wins; §7.2 lists what each earlier ruling became)**.
- **The design:** `docs/adr/009-supabase-auth.md`, `docs/threat-model-auth-v2.md`, `docs/plans/v2-auth-acceptance-criteria.md`, once the Wave D2 apply round has updated them (plan §7.7).
- **Jana's knowledge:** `knowledge/supabase-auth-engineer/`.
- **Nell's two-site note:** `knowledge/netlify-engineer/docs/two-sites-one-repo.md` (Wave D2, R-38).

**Checked against `docs/decisions.md`:**

| Decision | Check |
|---|---|
| D-001 as amended by D-009 | A second Netlify site is still a static front end plus Functions. Supabase is a managed service; we run no server and deploy no code there |
| D-002 as amended | Bookings stay in Forms. Supabase holds only `auth.users` and `profiles`. Accounts are never linked to bookings. Deletion requests go by email, never through a form |
| D-003 | ✓ |
| D-004 | Approve still commits straight to `main`, now from the auth site. Each push redeploys both sites (unless an ignore rule skips one) |
| **D-005** | **Two sites on Netlify Free.** Nell verifies this in R-38. If Free can't host the second site, that's an owner decision, and the build doesn't start |
| D-006 | One fine-grained PAT for this repo. A new one on the auth site is recommended (R-28) |
| D-007 | ✓ untouched |
| D-009 + amendment A1 | The publishable key only, never a secret key. Google-only console, console password unlock, sign-ups on, Free plan, option D |
| ADR-008 | The build stays the gate, with guards per output. Moving the console secrets off the main site shrinks residual H-1 |

## How to run this plan

- Same as v1: the orchestrator runs as the main thread (`claude --agent orchestrator`), or a main session dispatches these prompts.
- Each wave runs in one message.
- Paste §2 (preamble) and §3 (contracts), or tell agents to read them.
- **Every code change in this plan is a human-reviewed commit in a dev session.** Almost every file here is deny-listed for console proposals (V2-C7).
- Work on a branch. Nothing reaches `main` until the cutover (§7). One merge deploys both sites.

---

## 0. Before the build (owner)

1. **Accept D-009 amendment A1** (drafted by Eero in Wave D2; a human commit).
2. **Answer the open questions** in `supabase-auth-plan.md` §7.5. Before Wave 1: the domains and the region. Before sign-ups open: SMTP, the privacy email, deletion days, retention and unconfirmed accounts. Before the cutover: the new console password.
3. **Nell's two-site check (R-38)** has passed. If it fails, stop and re-rule.
4. **Supabase** (from Jana's `docs/supabase-setup-checklist.md`, written in Wave 1):
   - Create the production and dev projects (Free allows two).
   - Apply V2-C10 and run the migration (V2-C3) in the SQL editor.
   - Create her user and set `super_admin` (R-32). **Sign-ups stay off until cutover step 6.**
   - These can run in parallel with Waves 0–3, but **must be done before the cutover**.
5. **Netlify auth site:** created and linked by the owner from Nell's checklist (V2-C11), with its domain and env (R-28), before the cutover.
6. **The v1 L-8 fix** (R-10) may ship before this build as its own small commit.

## 1. Waves at a glance

| Wave | Parallel tasks (one message) | Why this order |
|---|---|---|
| **0** Scaffold | `frontend-engineer` (Piper) alone | `package.json`, the lockfile, the Vite config for **two outputs** (`dist/` main, `dist-auth/` auth), the `console.html` and `auth.html` skeletons, npm scripts `build` and `build:auth`. Only one agent edits `package.json` |
| **1** Core | `supabase-auth-engineer` (Jana) ‖ `agent-console-engineer` part A (Quinn) ‖ `software-architect` (Eero) ‖ `qa-engineer` guards (Tess) ‖ `netlify-engineer` (Nell) ‖ `mobile-pwa-expert` (Kit) ‖ `ui-designer-apple-liquid-glass` (Sable) ‖ `photography-domain-expert` (Dawn) | Disjoint files (§4). Interfaces are pinned in V2-C9, so nobody waits |
| **2** Assemble | `frontend-engineer` (auth pages, main-site links) ‖ `agent-console-engineer` part B (functions + console UI) ‖ `security-expert` (deny-list skill and example sync) ‖ `qa-engineer` (unit gaps) | Needs Wave 1's modules, styles and copy |
| **3** E2E | `qa-engineer` (Playwright on two origins + axe + isolation instrumentation) | Needs the pages. Failures go back to the owners |
| **4** Verify | `qa-engineer` (GO/NO-GO) ‖ `security-expert` (`docs/security-review-v2.md`) | Independent reviews of the same tree |
| **5** Docs | `security-expert` (runbook Part 1) ‖ `software-architect` (ADR-009 status, ADR-008 decision 0 row, `docs/api.md` final) ‖ `meta-agent` (skills from "planned" to "built") ‖ orchestrator (`docs/README.md`, `CLAUDE.md` status) | After GO and APPROVE |
| **6** Cutover | Owner + main session (§7) | The owner's setup and smoke checks are done |

## 2. Shared preamble (paste into every specialist prompt)

```
You are building PhotobookingTeam v2 (Supabase Auth, D-009 with amendment A1) in /home/user/DB-AI-agent-team, on the branch the main session names (never main).
1. Read your knowledge/<your-agent-name>/ folder first. Then read CLAUDE.md, docs/decisions.md (it wins; D-009 and its amendment A1 must be there), docs/plans/v2-auth-build-plan.md §2–§4, and docs/plans/supabase-auth-plan.md §7 (rulings R-19…R-40; §7.2 says which of R-1…R-18 still stand).
2. Two Netlify sites from this repo (V2-C11). The MAIN site (<main-host>) serves the public PWA, Netlify Forms and /api/forecast, and never loads supabase-js. The AUTH site (<auth-host>) serves console.html and auth.html ONLY, plus every /api/console/* function and every console secret. The auth site never redirects to another origin.
3. Edit ONLY your files in §4 for this wave. If you need a change elsewhere (including package.json), put it under "Needs from others".
4. No git. No deploys. No real Supabase, Google or Netlify calls; no Supabase MCP tools; no SQL against a real database. The owner does the dashboard steps.
5. The app holds only the Supabase URL and the publishable key, in src/content/supabase-config.ts, and the two site origins, in src/content/site-origins.ts. Use placeholders (https://<project-ref>.supabase.co, sb_publishable_EXAMPLE, https://<main-host>, https://<auth-host>) until the owner's commit. Never a secret key, a service_role key or a JWT secret, anywhere. Never authorize on user_metadata.
6. Sessions are memory-only on both auth-site entries (persistSession: false). No MFA calls anywhere. The console signs in with Google only, then unlocks with the console password; Approve asks for it again.
7. Tests: no live network. Inject fetch (deps.fetch) for JWKS, /auth/v1/user, /auth/v1/token and REST. Generate ES256 keys per run (no key files). Synthetic people only.
8. Invariant A, two-site form: console.html and auth.html load ONLY deny-listed code (src/console/**, src/auth/**, src/content/supabase-config.ts, src/content/site-origins.ts, npm packages).
9. Keep `cd knowledge && npm run examples` and the app gate green. Name every deny-listed file you touch.
10. End with a Handoff Report (CLAUDE.md format) with real test numbers.
```

## 3. Contracts (pinned; changing one needs the orchestrator)

### V2-C1 Console guard and error codes (contract 2.0.0, major; R-25, R-27)

| Step | Check | Failure | Levels |
|---|---|---|---|
| 1 | `Sec-Fetch-Site: same-origin`; `Origin == URL` (the **auth site's** primary URL) on POST, and on GET only when present. A page on `<main-host>` is `same-site`, not `same-origin`, so it fails | 403 `forbidden` | all |
| 2 | Exactly one `Authorization: Bearer`, ≤ 4 KB, three base64url segments; `alg` = ES256 and `kid` present (checked before any fetch) | 401 `unauthorized` | all |
| 3 | `jose` `jwtVerify` with the local JWKS (V2-C9): `algorithms: ["ES256"]`, `issuer` = `<SUPABASE_URL>/auth/v1`, `audience` = `authenticated`, `clockTolerance` 30 s, `requiredClaims: ["exp","iat","sub","session_id"]`. Then: `iat ≤ now + 30 s`, `role === "authenticated"`, `sub` and `session_id` are UUIDs, `is_anonymous !== true`. `aal` may be parsed but is **never authorized on** | 401 `unauthorized` | all |
| 3b | 8 h absolute: now − the oldest `amr` timestamp ≤ 8 h. An `amr` that isn't a non-empty array of `{method, timestamp}` fails here | 401 `session_expired` | all |
| 4 | `GET /auth/v1/user` (publishable `apikey` + the user's Bearer) → 200 with `id == sub`. May narrow to `unlock`, `approve` and job start after the W-8 check (R-35) | 401 `unauthorized` | every POST |
| 5 | Role read (R-11): exactly one row, `super_admin` | 403 `role_required` | all |
| 6 | **Unlock:** the Blobs record `auth/unlock/<sha256(session_id)>` exists (strong read), its `sub` matches, `unlockedAt` is ≤ 8 h old, and its `pwv` equals the current `pwv` (V2-C2) | 403 **`unlock_required`** | `read`, `write`, `approve` |
| — | JWKS, Auth or REST unreachable, 5xx or timeout (5 s), or the unlock record can't be read | 503 `auth_unavailable` (fail closed) | all |

- **Levels:**
  - `read` = GET agents, job poll, proposal list and view.
  - `write` = chat, job start, cancel, reject.
  - `approve` = Approve.
  - `unlock` = `POST /api/console/unlock` and `POST /api/console/lock` (steps 1–5 only).
- A 401 wins over a 403. Every 401 has `WWW-Authenticate: Bearer`. Responses stay `no-store` and `noindex`, and every route keeps its `config.rateLimit`. Unlock: 5 per 60 s per IP.
- **Codes:** `forbidden`, `unauthorized`, `session_expired`, `role_required`, `unlock_required`, `password_failed`, `auth_unavailable`, plus the v1 codes. `upstream_error` stays GitHub and Claude only.
- **Removed:** `POST /api/console/login` and `/logout`; the codes `csrf_failed`, `login_failed`, `mfa_required` and `step_up_required`. **No `/me` route** (R-7).
- **New routes:** `POST /api/console/unlock`, `POST /api/console/lock` (V2-C2).
- Chat runs the guard once, before the stream starts.
- `agent-job-background` keeps `x-job-secret` and makes no Supabase calls. `console-reaper` is scheduled. Both run on the auth site.
- **Console states from `GET /api/console/agents`:**
  - 401 → Google sign-in.
  - 401 `session_expired` → sign-in, with no refresh retry.
  - 403 `role_required` → the not-owner screen.
  - 403 `unlock_required` → the unlock screen.
  - 200 → the app.

### V2-C2 Unlock, lock and Approve (R-25, R-26)

**Unlock: `POST /api/console/unlock`**, body `{ password: string }` (≤ 1,024 chars; body ≤ 4 KB; `application/json`):
1. Guard 1–5, level `unlock`.
2. The token's `amr` has an entry with `method: "oauth"`. Otherwise 403 `password_failed`, with no scrypt and no lockout count.
3. A strict body.
4. The IP lockout (v1: 10 failures in 15 min lock that IP for 15 min; key `auth/lockout/<HMAC(k_ip, ip)>`). If locked: 403 `password_failed`.
5. scrypt against `CONSOLE_PASSWORD_HASH` (v1 `verifyPassword`, `timingSafeEqual`). If wrong: 403 `password_failed`, and the failure is counted.
6. Write `auth/unlock/<sha256(session_id)>` = `{ sub, unlockedAt, pwv }` (strong consistency).
7. Answer **204**, no body.

- `pwv` = the first 16 hex characters of `HMAC(k_pwv, CONSOLE_PASSWORD_HASH)`, where `k_pwv` is derived from `SESSION_SECRET` with the label `"pwv"`. Changing either env var cancels every unlock.

**Lock: `POST /api/console/lock`**, body `{}`:
1. Guard 1–5, level `unlock`.
2. Delete the record for this `session_id`.
3. Answer 204.

The console calls it before every sign-out and idle sign-out (best effort; the reaper deletes records older than 8 h).

**Approve: `POST /api/console/proposals/:id/approve`**, body `{ password: string }`:
1. Guard 1–6.
2. A strict body.
3. The proposal exists (404).
4. It is pending (409).
5. The lockout.
6. scrypt. A wrong password or a lockout gives 403 `password_failed`: the failure counts, no lock is taken and there is no GitHub call.
7. The 60 s lock.
8. The policy and content re-run on the stored files.
9. The commit.
10. The audit record `{ …, actorId }`.

The 200 response is unchanged from v1 (`{ status: "approved", commitSha, commitUrl }`). There is **no step-up record**: each Approve carries its own proof. The sheet always asks, and the field is always empty when it opens.

### V2-C3 `profiles` SQL (`supabase/migrations/0001_profiles.sql`, R-12): **unchanged**

- **Table:**
  - `public.profiles(id uuid primary key references auth.users(id) on delete cascade, role text not null default 'user' check (role in ('user','super_admin')), created_at timestamptz not null default now())`
  - `enable row level security`
- **Privileges:**
  - `revoke all on table public.profiles from anon, authenticated`
  - `grant select on table public.profiles to authenticated`
  - One policy only: `for select to authenticated using ((select auth.uid()) = id)`
- **Role guard:** a `security invoker` trigger function on `before insert or update`. It raises an error when `new.role <> 'user'` on insert, or when `role` or `id` changes on update, unless `current_user = 'postgres'`.
- **Sign-up trigger:**
  - `private.handle_new_user()`, `security definer`, `set search_path = ''`
  - `insert into public.profiles (id, role) values (new.id, 'user') on conflict (id) do nothing`
  - execute revoked from `public, anon, authenticated`
  - it never touches metadata
  - fired by `after insert on auth.users`
- **Lint rules:**
  - no other table in `public`
  - no `security definer` function names `profiles` except `handle_new_user`
  - no insert, update, delete or all policy on `profiles`
- **First super_admin** (owner only, in the SQL editor, R-32): `update public.profiles set role = 'super_admin' where id = (select id from auth.users where email = '<her email>');`
- With sign-ups on, the trigger runs for every client, so the "always `'user'`" and metadata-escalation tests carry more weight.
- **Amendment 2026-12-03 (owner request: profile name, `supabase/migrations/0003_profile_display_name.sql`):**
  - New column `display_name text null`, with a shape check: trimmed, 1–50 characters, no control, line-separator or bidi characters.
  - `revoke update on public.profiles from anon, authenticated`, then `grant update (display_name)` only to `authenticated`.
  - A second policy, `profiles_update_own`: `for update to authenticated using ((select auth.uid()) = id) with check ((select auth.uid()) = id)`. This replaces "one policy only".
  - Lint rule changed: no insert, delete or all policy on `profiles`, and the only update policy is `profiles_update_own`. No other column may get an update grant.
  - Role protection now rests on two layers that must both stay: the column-level grant (a `role` update gets "permission denied") and the role-guard trigger. Proven by `knowledge/supabase-auth-engineer/examples/04-profile-display-name.mjs`, including the negative controls.
  - The name is never copied from Google's `user_metadata`.

### V2-C4 Config and env (R-1, R-28)

**Constants files (deny-listed, constants only, no imports):**
- `src/content/supabase-config.ts`:
  ```ts
  export const SUPABASE_URL = "https://<project-ref>.supabase.co";
  export const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_EXAMPLE";
  ```
- `src/content/site-origins.ts`:
  ```ts
  export const MAIN_ORIGIN = "https://<main-host>";
  export const AUTH_ORIGIN = "https://<auth-host>";
  ```
  - Imported by the main bundle (links only), `src/auth/**` and `src/console/**`.
- The owner's real values arrive in one human commit.

**Env vars:**
- **No new env vars.** No `SUPABASE_*` vars.
- **Banned anywhere** in `src/`, `netlify/`, `.env.example` and every `netlify.toml`: `SUPABASE_SECRET_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SERVICE_ROLE_KEY`, `SUPABASE_JWT_SECRET`, `VITE_SUPABASE_*`.

**Which site holds which variable:**

| Variable | Main site | Auth site |
|---|---|---|
| `ANTHROPIC_API_KEY`, `GITHUB_TOKEN`, `GITHUB_OWNER`/`REPO`/`BRANCH`, `JOB_INVOKE_SECRET`, `CLAUDE_DAILY_TOKEN_BUDGET` | During the 14-day soak only (rollback), then deleted | ✓ (new PAT and API key recommended) |
| `CONSOLE_PASSWORD_HASH` | Soak only (the **v1** hash), then deleted | ✓ **permanent**: the hash of the **new** console password (≥ 16 random characters) |
| `SESSION_SECRET` | Soak only, then deleted | ✓ **permanent**: derives only `k_ip` and `k_pwv` |
| `OPEN_METEO_API_KEY` (optional) | ✓ | — |

- Every console variable: Functions scope, secret where v1 marks it so, set per site, **never a team-shared variable**.
- `scripts/hash-password.mjs` stays.

### V2-C5 Entries, routes, clients and redirect URLs (R-20…R-24)

| Site | Entry | Routes | Client and rules |
|---|---|---|---|
| auth | `console.html` | `/console`, `/console/*` (including `/console/callback`) | `createMemoryClient("console")`: `persistSession: false`, `autoRefreshToken: true`, `detectSessionInUrl: false`. **Continue with Google only**, through `startGoogleSignIn({ entry: "console" })` with `redirect_to = AUTH_ORIGIN + "/console/callback"`. It refuses to start unless `location.origin === AUTH_ORIGIN` and `window.opener === null`. 30 min idle → `lock`, then sign out. Sign out: `global`, falling back to `local` offline. A single-page app |
| auth | `auth.html` | `/login`, `/signup`, `/auth/callback`, `/auth/confirm`, `/auth/reset-password`, `/account`, **and every other path** (a not-found state) | `createMemoryClient("public")`, with the same options. Email + password, plus Google through `startGoogleSignIn({ entry: "public" })` with `redirect_to = AUTH_ORIGIN + "/auth/callback"`. Same origin and opener checks. A single-page app, so the session survives moving between its routes. On load, it strips any `#…` before anything else |
| main | `index.html` | everything else | **Never imports supabase-js, `src/auth/**` or `src/console/**`.** Plain anchors to `AUTH_ORIGIN + "/login"` and `"/signup"` (footer on home, planner and About; R-31) |

- **The PKCE leg (`src/auth/oauth.ts`, R-23):**
  - An S256 verifier from WebCrypto, kept in `sessionStorage` under `pb-pkce-console` or `pb-pkce-public` as `{ verifier, createdAt, next }`.
  - On the callback: read it and delete it **before** the exchange. Refuse it if it is missing or older than 5 min.
  - `POST <SUPABASE_URL>/auth/v1/token?grant_type=pkce` with `{ auth_code, code_verifier }`, then `setSession`, then `replaceState`.
  - Refuse and clear fragment tokens. Never call `setSession` from the URL.
  - A `code` on any other path is stripped and ignored.
- **`next` parameter:** same-origin relative paths only, scoped per entry (`safeNext(raw, origin, entry)` in `src/auth/redirects.ts`).
- **Emails:**
  - Confirm and recovery links carry `token_hash` + `type` to `/auth/confirm` and `/auth/reset-password`.
  - `verifyOtp` runs **on a tap**, never on page load.
  - Templates use `{{ .RedirectTo }}`, never `{{ .SiteURL }}` + a path.
  - The code always passes `emailRedirectTo` and `redirectTo`, built from `AUTH_ORIGIN`.
- **Supabase URL configuration (R-22):**
  - Site URL = `https://<auth-host>/auth/callback`.
  - Allow-list = exactly `https://<auth-host>/auth/callback`, `/auth/confirm`, `/auth/reset-password`, `/console/callback`.
  - No wildcards; `<main-host>` nowhere; `localhost` only in the dev project.
- **Google Cloud:** the authorized redirect URI = `https://<project-ref>.supabase.co/auth/v1/callback`. The Google client secret lives only in the Supabase dashboard.
- **No MFA anywhere:** no `mfa.*`, `listFactors` or `getAuthenticatorAssuranceLevel` call in any file.

### V2-C6 Headers, redirects and service worker, per site (R-13 as amended, R-21, R-37)

**Main site:**
- **CSP:** the v1 CSP, unchanged. `connect-src` has **no** Supabase host.
- **Redirects:**
  - `/login`, `/signup`, `/account`, `/account/*`, `/console`, `/console/*` → `https://<auth-host>/<same path>`, 301, with the query string kept.
  - `/auth/*` → 404.
- The v1 `/console` page route is gone.
- **Service worker (`src/sw.ts`):**
  - Navigations to `/login`, `/signup`, `/account*`, `/console*` and `/auth/*` are **network-only, with no app-shell fallback**.
  - Bypass any same-origin GET carrying `code`, `token_hash`, `access_token`, `refresh_token`, `error`, `error_code` or `error_description` (backstop).
  - Cross-origin requests are already bypassed.

**Auth site:**
- **CSP** (one header, the whole site): `default-src 'self'; connect-src 'self' https://<project-ref>.supabase.co; img-src 'self' data:; style-src 'self'; script-src 'self'; frame-ancestors 'none'; form-action 'self'; base-uri 'self'`.
  - No Google host; no `*.supabase.co`.
- **Headers on `/*`:**
  - `Cache-Control: no-store` on HTML (hashed assets may be cached; Nell pins it)
  - `X-Robots-Tag: noindex`
  - `Cross-Origin-Opener-Policy: same-origin`
  - `Referrer-Policy: no-referrer`
  - HSTS
- **Rewrites** (status 200, no `force`):
  - `/console`, `/console/*` → `/console.html`
  - `/*` → `/auth.html`
- **No 3xx to another origin, on any path.**
- No service worker, no manifest, Forms detection off.

### V2-C7 Path policy and guards (threat model §6, R-4, R-40)

- **`WRITE_DENY` additions** (lower-cased match):
  - `/^src\/auth\//`
  - `/^src\/content\/supabase-config\.ts$/`
  - `/^src\/content\/site-origins\.ts$/`
  - `/(^|\/)(console|auth)\.html?$/`
  - `/^public\/(auth|login|signup|account)/`
  - `/^supabase\//`
  - `/^src\/pages\/(login|signup|account|auth[^/]*)\.ts$/`
  - `/(^|\/)netlify\.toml$/` (nested copies too)
  - `/(^|\/)_(headers|redirects)$/`
  - the auth site's config directory and ignore script, at the paths Nell names (R-38)
  - a second Vite config, whose name must match the existing `vite.config.*` entry
- **`READ_DENY` addition:** `/^netlify\/functions\/_lib\/[^/]*(supabase|stepup|unlock)/`. Server auth modules are named `_lib/auth-*.ts`.
- **`SERVER_RUNTIME_SOURCES`:** gains `src/content/supabase-config.ts`.
- **`SECRET_PATTERNS`** (in `guard:src`, `guard:dist` and `guard:release`):
  - `/\bsb_secret_[A-Za-z0-9_-]{20,}/`
  - a JWT-shaped literal whose decoded payload has `"role":"service_role"` or `"role":"anon"` fails
  - not a bare `service_role` (it appears in auth-js comments)
- **Placement rules:**
  - `sb_publishable_` and the Supabase host appear only in `supabase-config.ts`, and in `dist-auth/` only. **`dist/` (main) has neither.**
  - `RESTRICTED_HOSTS`:
    - `<project-ref>.supabase.co` → `["src/content/supabase-config.ts"]`
    - `<auth-host>` → `["src/content/site-origins.ts"]`
  - A look-alike host fails. Nothing is added to `OPEN_HOSTS`.
- **CSP guard** (`lib.mjs:637`), per site:
  - main `connect-src` = `'self'` only;
  - auth `connect-src` = `'self' https://<project-ref>.supabase.co`;
  - both fail on `*.supabase.co`, `https:`, `*` or any Google host.
- **Isolation rules (`guard:src`):**
  - The import closure of `src/console/main.ts` and `src/auth/main.ts` is ⊆ `WRITE_DENY` ∪ npm packages.
  - Inside that closure none of these may appear: `persistSession: true`, `BroadcastChannel`, `localStorage`, `indexedDB`, `document.cookie`, `cookieStore`, `postMessage`, `window.open`, `caches.`.
  - `sessionStorage` may appear only in `src/auth/oauth.ts`.
  - No `mfa.` call, `listFactors` or `getAuthenticatorAssuranceLevel` anywhere in `src/`.
  - The main bundle's link targets to the auth site come only from `site-origins.ts`.
- **`guard:dist` per output:**
  - `dist/`: the v1 expected set, **without** `console.html` and `auth.html`.
  - `dist-auth/`: exactly `console.html`, `auth.html`, their hashed assets and the site's headers and redirects files. No `index.html`, `sw.js` or `manifest.webmanifest`.
  - `confineToRepo` is kept.
- **Retired names after cutover:** `__Host-session`, `x-csrf-token`, `step_up_required`, `mfa_required` and `auth/stepup` must be absent from source. **`CONSOLE_PASSWORD_HASH` stays.**

### V2-C8 Blobs (auth site, store `console`; R-30)

- **New:** `auth/unlock/<sha256(session_id)>` = `{ sub, unlockedAt, pwv }`.
  - Written and read with strong consistency.
  - Deleted by `lock`, and by the reaper after 8 h.
- **Kept:** `auth/lockout/<HMAC(k_ip, ip)>` (v1 format). The reaper deletes expired records (the L-8 fix, permanent).
- **Changed:** `jobs/<id>.actorId`, `proposals/<id>.actorId` (who started the job) and `audit/*.actorId` (who approved or rejected). Each is a UUID from `sub`, never an email, and optional so old records still read.
- **Gone:** `auth/stepup/*`. `auth/sessions/*` never exists on the auth site.
- **Main site's v1 store:** untouched during the soak, then `auth/*` is purged (§7). v1 jobs, proposals and audit records are not migrated.
- The auth site starts empty, with a fresh budget counter.

### V2-C9 Module interfaces

```ts
// netlify/functions/_lib/auth-supabase.ts (Jana) — imports jose, supabase-config.ts, ./errors.ts, ./blobs.ts (types)
export interface AmrEntry { method: string; timestamp: number }
export interface VerifiedClaims { sub: string; sessionId: string; aal: string; amr: AmrEntry[]; iat: number; exp: number }
export class AuthError extends Error { code: "unauthorized" | "session_expired" | "auth_unavailable" }
export function verifyAccessToken(authorizationHeader: string | null, deps: ConsoleDeps, now?: number): Promise<VerifiedClaims>; // steps 2, 3, 3b
export function checkUserSession(token: string, sub: string, deps: ConsoleDeps): Promise<void>;                               // step 4
export function readRole(token: string, sub: string, deps: ConsoleDeps): Promise<"user" | "super_admin" | null>;              // step 5
// JWKS: module-scoped cache ≤ 10 min, ≤ 1 refetch per 60 s for an unknown kid, 5 s timeout, fetched with deps.fetch.

// netlify/functions/_lib/auth-unlock.ts (Quinn) — scrypt and lockout move here from the v1 _lib/auth.ts
export function hasOauthAmr(claims: VerifiedClaims): boolean;
export function verifyConsolePassword(password: string, deps: ConsoleDeps): Promise<boolean>;     // v1 verifyPassword
export function checkLockout(req: Request, deps: ConsoleDeps): Promise<boolean>;                  // true = locked
export function recordFailure(req: Request, deps: ConsoleDeps): Promise<void>;
export function passwordVersion(deps: ConsoleDeps): string;                                       // pwv, 16 hex
export function writeUnlock(actor: Actor, deps: ConsoleDeps): Promise<void>;
export function hasValidUnlock(actor: Actor, deps: ConsoleDeps, now: number): Promise<boolean>;   // step 6
export function deleteUnlock(sessionId: string, deps: ConsoleDeps): Promise<void>;

// netlify/functions/_lib/auth-guard.ts (Quinn) — replaces _lib/csrf.ts
export type GuardLevel = "read" | "write" | "approve" | "unlock";
export interface Actor { userId: string; sessionId: string; claims: VerifiedClaims }
export function guardConsoleRequest(req: Request, deps: ConsoleDeps, opts: { level: GuardLevel }): Promise<{ ok: true; actor: Actor } | { ok: false; response: Response }>;
// ConsoleDeps gains `fetch: typeof fetch` (Quinn, _lib/blobs.ts).

// src/content/site-origins.ts (Jana): MAIN_ORIGIN, AUTH_ORIGIN
// src/auth/client.ts (Jana): createMemoryClient(entry: "console" | "public")
// src/auth/oauth.ts (Jana): startGoogleSignIn({ entry, next }): Promise<never>; finishOAuthCallback(url: URL, client, entry): Promise<{ next: string }>
// src/auth/redirects.ts (Jana): safeNext(raw, origin, entry): string; REDIRECT_PATHS (the four R-22 URLs)
```

### V2-C10 Supabase dashboard settings (owner; in Jana's checklist; R-33)

- **Plan:** Free.
  - Not available: time-box, inactivity timeout, leaked-password check, log drains.
  - A project pauses after 7 days of low activity. The console and client sign-in then answer `auth_unavailable`; booking is unaffected.
- **Keys:**
  - The asymmetric ES256 signing key is active.
  - After the soak: legacy `anon` and `service_role` disabled, and the legacy JWT secret revoked.
- **Sessions:** JWT expiry 600 s.
- **Sign-up and sign-in:**
  - Confirm email **and** Confirm phone on.
  - Sign-ups **on, after** the owner is `super_admin` and the R-31 launch gates pass (until then, off).
  - Anonymous sign-ins off.
  - Minimum password length 12.
  - **MFA enrolment and verification off** for every factor type (*unverified* that it can be switched off).
  - Secure email change on; manual identity linking off.
  - Security notification emails on, if Free offers them.
- **Database:** "Automatically expose new tables" off; Security Advisor clean.
- **URLs and email:**
  - URL configuration per V2-C5.
  - The Google provider uses the owner's Web client.
  - Email templates use `{{ .RedirectTo }}` + `token_hash`, with Dawn's wording.
  - **Custom SMTP** per R-31: click and open tracking off; the email rate limit raised only as needed.
- **CAPTCHA:** off (R-31).
- **Accounts:** 2FA on the Supabase organization, her Google account (2-Step Verification, passkey preferred), her email and the SMTP provider account.

### V2-C11 Two Netlify sites from one repo (new; R-20, R-21, R-28, R-38)

| | Main site | Auth site |
|---|---|---|
| Host | `<main-host>` (existing site) | `<auth-host>` (new site) |
| Repo and branch | this repo, `main` | this repo, `main` |
| Build | `npm run build` (as today per ADR-008 H-1: typecheck, `guard:src`, `vite build` → `dist/`, `guard:dist`; no tests in the Netlify build) | `npm run build:auth`: `guard:src`, `vite build` of the two entries → `dist-auth/`, `guard:dist` for `dist-auth/`. **No `npm test` and no proposal-editable script** |
| Serves | `index.html`, the main bundle, `sw.js`, the manifest, static assets | `console.html`, `auth.html` and their assets only |
| Functions | `forecast` only | every `console-*` function, `console-unlock`, `console-lock`, `agent-job-background`, `console-reaper`; `included_files` for `.claude/**` |
| Env | V2-C4 | V2-C4 |
| Blobs | v1 `console` store, frozen after the cutover; `auth/*` purged after the soak | its own `console` store (V2-C8) |
| Headers and redirects | V2-C6 main | V2-C6 auth |
| Forms | Netlify Forms (booking, questionnaire) | detection off |
| Service worker | yes | none |
| Ignore rule | skip only when every changed path is an auth-site-only input | skip only when every changed path is a main-site-only input. The `.claude/**` files are auth-site inputs |
| Deploy previews, branch deploys | off (D-004) | off |

**The mechanism is Nell's, from R-38:** where the auth site's config file lives, how functions are split, and the ignore rules. Ignore rules fail toward building. If her note moves files (for example a separate functions directory), I re-pin the paths in V2-C7, V2-C9 and §4 before Wave 1. Every config file and script the mechanism adds is deny-listed (V2-C7).

## 4. Tasks and file ownership

The function file paths below follow v1 (`netlify/functions/`). If Nell's mechanism moves them, I re-pin them before Wave 1.

### Wave 0: `frontend-engineer` (Piper)

- **Files** (all deny-listed):
  - `package.json` and `package-lock.json`: exact pins, each published ≥ 14 days earlier, checked with `npm view <pkg> time`: `@supabase/supabase-js` (record the version; Jana re-checks the PKCE leg and the broadcast canary against it), `jose`, and the devDependency `@electric-sql/pglite`. Scripts: `build` (main, as v1) and `build:auth` (V2-C11).
  - The Vite config: the main build has `index.html` only (no `console.html` or `auth.html`); the auth build has `console.html` and `auth.html` only, output `dist-auth/`. Both stay inside `confineToRepo`. A second config file must be named to match `vite.config.*`.
  - `console.html`, `auth.html`: skeletons that load `src/console/main.ts` and `src/auth/main.ts`, with their own CSS.
  - `tsconfig*.json`: include `src/auth`.
  - `vitest.config.ts`: include `tests/db/**`.
- **Accept:**
  - `npm ci`, `npm run typecheck` and `guard:src` pass.
  - Both builds pass.
  - `guard:dist` may fail **only** on the expected-file sets until Tess's Wave 1 guard commit.
  - `npm test` stays green.

### Wave 1 (parallel)

| Agent | Files it owns | Acceptance |
|---|---|---|
| **Jana** `supabase-auth-engineer` | `supabase/migrations/0001_profiles.sql`, `tests/db/profiles-rls.test.ts`, `src/content/supabase-config.ts`, `src/content/site-origins.ts`, `src/auth/client.ts`, `src/auth/oauth.ts`, `src/auth/redirects.ts`, `netlify/functions/_lib/auth-supabase.ts`, `tests/unit/auth-{client,oauth,redirects}.test.ts`, `tests/functions/auth-supabase.test.ts`, `docs/supabase-setup-checklist.md` (V2-C10, R-32's order, the owner smoke checks in §6 item 9) | V2-C3, C4, C5, C9. **RLS suite:** each layer tested on its own, the negative control, the metadata-escalation case, and `anon` sees nothing. **Verifier:** every reject case in §6. The JWKS-storm cap. `auth_unavailable` on outage. **PKCE leg:** the RFC 7636 vector; the verifier is deleted before the exchange; refusal when it is missing, stale or a fragment token arrives; the exact `/token?grant_type=pkce` body against the pinned auth-js source. **Canary:** for both memory clients, `broadcastChannel === null`. Re-confirm the `supabase-auth-plan.md` §7.6 facts against the pinned version and the docs |
| **Quinn** `agent-console-engineer` part A | `_lib/auth-guard.ts`, `_lib/auth-unlock.ts`, `_lib/errors.ts`, `_lib/blobs.ts` (`fetch` in deps, `keys.unlock`, strong reads), `_lib/paths.ts` (V2-C7 lists), `tests/functions/{auth-guard,auth-unlock,paths}.test.ts`, `tests/functions/console-test-kit.ts` (ES256 minting, mock JWKS, REST, `/auth/v1/user`; tokens with `oauth` and `password` `amr`) | V2-C1, C2 (the module part), C7, C8. Role before unlock. `pwv` rotation cancels unlocks. Deny cases with case variants |
| **Eero** `software-architect` | `src/lib/contracts.ts` (`CONTRACT_VERSION` 2.0.0: the error codes, `ApproveRequest = { password }`, `UnlockRequest = { password }`, no login types), `docs/api.md` 2.0.0 | Matches V2-C1, C2, C8; a changelog entry |
| **Tess** `qa-engineer` | `tests/guards/**`, `tests/unit/guards.test.ts` | The V2-C7 guard rules, both `dist` sets and both CSPs, each with a "bites" test (a fixture that must fail) |
| **Nell** `netlify-engineer` | `netlify.toml` (main), the auth site's config file(s) and ignore scripts at the R-38 paths, `.env.example` (comments on which site holds which var; no new names) | V2-C6 and V2-C11 exactly; both CSP guards pass |
| **Kit** `mobile-pwa-expert` | `src/sw.ts`, `tests/unit/sw-routing.test.ts`, `knowledge/mobile-pwa-expert/examples/02-sw-routing.mjs` | The V2-C6 main-site SW rules: no shell fallback for the auth paths; the bypass list |
| **Sable** `ui-designer-apple-liquid-glass` | `src/auth/auth.css`, `src/console/console.css` (sign-in with the Google button, the unlock screen, the Approve password sheet, the not-owner view), `tests/unit/contrast.test.ts` | Solid, high-contrast cards behind credentials; the Google button to the saved branding page; 44 px targets; no TOTP classes |
| **Dawn** `photography-domain-expert` | `src/auth/copy.ts` (R-18, R-39: auth and unlock/Approve "console password" strings), the footer labels and the privacy notice "Your account" section in `src/content/copy.ts` | Grade 8; nothing that reveals whether an account exists; never "Booked" or "Confirmed" about a session; no placeholder left where the owner has answered |

### Wave 2 (parallel)

| Agent | Files | Acceptance |
|---|---|---|
| **Piper** `frontend-engineer` | `src/auth/main.ts` (an SPA router for the `auth.html` routes), `src/auth/pages/**` (login, signup live + closed state, callback, confirm on tap, reset, account with the `mailto:` deletion request, not-found), `src/main.ts` and `src/components/**` (footer account links from `site-origins.ts`; drop the `/console` route), **delete** `src/pages/console.ts`, `tests/unit/auth-pages.test.ts` | Wren's criteria (after Wave D2). No `innerHTML` with dynamic data. No MFA calls. `next` goes through `safeNext`. `replaceState` after the exchange. The origin and opener refusal. Offline states |
| **Quinn** part B | `console-{agents,chat,jobs,proposals,reaper}.mts`, **new** `console-unlock.mts` and `console-lock.mts`, **delete** `console-{login,logout}.mts`, `_lib/csrf.ts` and `_lib/auth.ts` (after moving scrypt and the lockout into `auth-unlock.ts`), `_lib/{jobs,proposals}.ts` (`actorId`; the reaper purges unlock and expired lockout records), `src/console/**` except `console.css`, keep `scripts/hash-password.mjs`, `tests/functions/{agents,chat,jobs,proposals,unlock,lock}.test.ts`, delete `tests/functions/login.test.ts`, `tests/unit/console-ui.test.ts` | V2-C1, C2, C8 and the route × actor matrix (§6). The console UI: memory client, Google sign-in through `oauth.ts`, `view-callback.ts`, `view-unlock.ts`, the Approve sheet with the console password, the not-owner view, idle → `lock` + sign out, the origin and opener refusal, Bearer per call. **No email/password form and no MFA view on the console** |
| **Bastian** `security-expert` | `.claude/skills/llm-agent-security/SKILL.md` (the v2 deny block becomes enforced), `knowledge/security-expert/examples/01-path-policy.mjs` | The sync test (skill == `paths.ts`) passes |
| **Tess** | Unit-test gaps in `tests/unit/` | 100% lines and branches for `src/auth/redirects.ts`, `src/auth/oauth.ts` and `_lib/auth-*.ts` |

### Wave 3: `qa-engineer`

`tests/e2e/**`, on **two origins** (one local server per output, with the real headers and redirects of each site):
- `helpers.ts` injects each site's real CSP, fails on any `securitypolicyviolation`, and aborts every unrouted Supabase or Google request.
- **Specs:**
  - sign up (open, and the closed state)
  - sign in with email and password
  - the public Google hand-off to a mocked `/authorize` (`S256`, the exact `redirect_to`), then `/token`
  - the console Google hand-off (`redirect_to = /console/callback`), then unlock
  - the Approve sheet: wrong password, then right password; the lockout
  - callback refusals: no verifier, a stale verifier, fragment tokens, `code` on another path
  - confirm and reset on a tap
  - the not-owner console state with a plain client account
  - open-redirect attempts
  - offline
  - the existing booking, deposit and offline specs, unchanged
- **Two-site specs:**
  - main `/console`, `/login`, `/signup`, `/account` → 301 to the auth host, query kept; main `/auth/x` → 404
  - every auth-site path answers 200 or 404, **never a 3xx to another origin**
  - `https://<auth-host>/#access_token=x` → the fragment is stripped and nothing is sent anywhere
  - an entry served from the wrong origin refuses to start
  - the main `dist/` holds no Supabase host or `sb_publishable_`
- **Isolation instrumentation** (Bastian's custody proofs; `addInitScript`):
  - wrap the `BroadcastChannel` constructor and `postMessage`, `Storage.prototype.setItem`, IndexedDB `put`/`add`, the `document.cookie` setter, `window.postMessage` and Cache `put`;
  - run sign-in, unlock, a clock-forwarded refresh, Approve, lock and sign-out on **both** entries;
  - assert that no sentinel or JWT-shaped value is recorded, that the only storage keys ever written are `pb-pkce-*`, that they are gone after the callback, and that no `code`, `#` or token is left in `location`;
  - a second same-origin page on the auth site receives nothing.
- **Minted-session negative test:** a valid `super_admin` token with no unlock record (or with one for another `session_id`, or a stale `pwv`) gets 403 `unlock_required` on every route, and Approve refuses it.
- **axe: 0 violations** on every new page and state, on iPhone 13 (Chromium) and Pixel 7 (emulation).
- **Run:** `npm ci && npm run build && npm run build:auth && npm test && npm run test:e2e`, and `cd knowledge && npm run examples`.

### Wave 4: verify (parallel)

- `qa-engineer`: the full DoD run with real numbers → **GO / NO-GO**.
- `security-expert`: `docs/security-review-v2.md` against the threat model, V2-C1…C11, Invariant A (two-site form) and the guards → **APPROVE / APPROVE WITH NOTES / BLOCK**.

### Wave 5: docs

- **`docs/runbook.md` Part 1** (Bastian):
  - "Lock the console" now means: change `CONSOLE_PASSWORD_HASH` on the auth site and redeploy (this cancels every unlock), demote the role in the SQL editor, sign out all sessions or delete the user.
  - A lost console password: make a new hash with `scripts/hash-password.mjs`, set it, redeploy.
  - A lost Google account.
  - "Supabase paused or down" means `auth_unavailable`; resume the project (Dawn's pause note).
  - Rotating, then revoking, the signing key.
  - The soak cleanup on the main site.
- **Eero:** ADR-009 → Accepted (built); the ADR-008 decision 0 row; `docs/api.md` final.
- **Mira:** the skills and Jana's notes move from "planned" to "built", with the real versions.
- **Conrad:** `docs/README.md`, and the `CLAUDE.md` status line (a human commit).

## 5. Merge rules

- A report that uses a name, route, code, key, file or site not in §3 or §4 goes back to its author. The contract wins.
- Never two agents on one file in a wave. `package.json` changes go only through Piper.
- Any change to Invariant A (two-site form, R-21), the V2-C1 order, V2-C2 or V2-C11 needs Bastian's ruling before it's merged.

## 6. Tests that must exist

1. **Verifier.** Accepts a valid token. Rejects:
   - `alg: none`, HS256 signed with the public key, RS256, an unknown `kid` (at most one refetch per 60 s)
   - a tampered token, an expired one, `iat` in the future
   - a wrong `iss` (look-alike, `http`, a trailing slash) or a wrong `aud`
   - `role` = `anon` or `service_role`
   - a non-UUID `sub`, no `session_id`, `is_anonymous`
   - a duplicate, oversize or missing Bearer
   - past 8 h → `session_expired`; a malformed or `string[]` `amr` → `session_expired`
   - a JWKS outage → 503 `auth_unavailable`
2. **Role reader.** One super_admin row passes. Zero rows, a `user` row or several rows give 403. A REST 401 gives 401; a 5xx or timeout gives 503. Only the user token and the publishable key are sent.
3. **Route matrix.** Every `/api/console/*` route × {no token, malformed, bad signature, expired, wrong `iss`, wrong `aud`, client `user`, no row, super_admin **not unlocked**, super_admin unlocked, unlock for another `session_id`, unlock with a stale `pwv`, unlock older than 8 h, Supabase down, Blobs down}.
   - On every non-200 cell: zero calls to the handler, Claude, GitHub or Blobs writes.
   - A client `user` token gets 403 `role_required` on every route, `/unlock` included, and the body is only the error envelope (snapshot).
   - A completeness test fails if a `console-*.mts` route is missing from the matrix.
4. **Unlock.**
   - A `user` token never reaches scrypt or the lockout (spy: zero calls).
   - An `amr` without `oauth` → 403 `password_failed`, with no scrypt and no lockout count.
   - A wrong password → 403 `password_failed`, counted; 10 failures → locked for 15 min.
   - The right password → 204 and a record keyed by `sha256(session_id)`.
   - Changing `CONSOLE_PASSWORD_HASH` or `SESSION_SECRET` → every route gives `unlock_required`.
   - `lock` deletes the record.
   - The reaper deletes records older than 8 h and expired lockouts.
5. **Approve.**
   - 404 and 409 come before scrypt (spy).
   - A wrong password → 403 `password_failed`, with no lock and no GitHub call.
   - The right password → the commit.
   - The audit `actorId` is a UUID, with no `@` anywhere.
   - A replay of the same request without the password fails.
6. **Jobs.** A failed `getUser` creates no job. The background function makes zero Supabase calls. If the role is revoked mid-job, the proposal stays pending, and that user's polls and Approve get 403.
7. **RLS (PGlite).** Every case in V2-C3, each layer tested on its own, with a negative control. The report states what PGlite doesn't model.
8. **Custody, isolation and two sites.** Bastian's proofs 1–5, as in Wave 3, plus the canary unit tests (`broadcastChannel === null` for both memory clients) and the `guard:src` forbidden-API rule.
9. **Manual and real-project checks** (owner and Tess, before the cutover, on the **dev project**, `localhost` allow-listed there only):
   - VoiceOver on a real iPhone; TalkBack by emulation only.
   - Where the main app's Sign in link opens on the iPhone, and whether the Google return and Mail links land there (Kit).
   - Real email delivery through the custom SMTP.
   - **Owner smoke check:**
     - she reads her own row;
     - a role update is refused;
     - a read of another row is empty;
     - Google sign-in on `/console` gives `amr` method `oauth`;
     - our PKCE leg's exchange works;
     - unlock and Approve with the console password work.
   - **Fact checks (`supabase-auth-plan.md` §7.6):**
     - the `prompt=none` silent mint lands only on the auth host;
     - whether `GET /auth/v1/user` is rate limited per IP (W-8, R-35);
     - linking with sign-ups off (R-32);
     - `{{ .RedirectTo }}` on fallback;
     - the MFA-off toggle.

## 7. Cutover (R-29)

1. **Preconditions:**
   - D-009 amendment A1 committed.
   - Wave 4 GO and APPROVE.
   - The §0 owner steps done, including the auth site created with its domain and env.
   - The §6 item 9 checks signed off.
   - The real `supabase-config.ts` and `site-origins.ts` values committed.
   - Supabase: the owner is `super_admin`, and sign-ups are still off.
2. **One merge to `main`** (fast-forward, never force) deploys both sites. The main site loses its console and redirects the auth paths; the auth site goes live. There is no dual mode.
3. **The owner checks production:**
   - `<main-host>/console` → the auth host;
   - Google sign-in on `/console` (if her account doesn't link, R-32's fallback);
   - unlock, chat, and approve a trivial docs proposal with the console password;
   - a non-owner test account gets the not-owner screen.
4. **Sign-ups on**, only when R-31's launch gates pass: custom SMTP live, the privacy notice live, the owner's answers in. Then test client sign-up, the confirm email, and Google on `/login`.
5. **The 14-day soak:**
   - The main site keeps its v1 console env vars and its v1 Blobs store.
   - **Rollback** = an Instant rollback of the main site to the last v1 deploy, plus stopping the auth site from publishing (Nell's step). The v1 console then works again at `<main-host>/console`.
6. **After the soak:**
   - The owner deletes every console variable from the main site, revokes the old PAT and API key (if new ones were made), purges `auth/*` from the main site's store, disables the legacy `anon` and `service_role` keys, and revokes the legacy JWT secret.
   - Then one cleanup commit removes the retired-name allowances.

## 8. Definition of done (for the build)

- [ ] D-009 amendment A1 committed. V2-C1…C11 met; checked against D-001…D-009 (A1) and ADR-008
- [ ] Nell's two-site check (R-38) passed and recorded; D-005 holds with two sites
- [ ] `npm run build` and `npm run build:auth` green, including the new guard rules, each of which bites
- [ ] Unit, function and RLS tests pass with real counts
- [ ] E2E on two origins, iPhone 13 and Pixel 7 profiles, under each site's real CSP. axe 0. The isolation, minted-session and two-site specs pass
- [ ] `cd knowledge && npm run examples` all pass
- [ ] QA **GO** · security **APPROVE** (or WITH NOTES), with Invariant A (two-site form) proven
- [ ] Docs: `docs/api.md` 2.0.0, the runbook, ADR-009 accepted, the skills moved to "built", `docs/README.md`
- [ ] The owner's real-project checks signed off; the cutover done as in §7; sign-ups opened only after R-31's gates; the soak cleanup scheduled
- [ ] No secret key anywhere. `supabase-config.ts` holds only the URL and the publishable key; `site-origins.ts` holds only the two origins. The main site's `dist/` has no Supabase host or key
