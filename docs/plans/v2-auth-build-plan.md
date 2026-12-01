# PhotobookingTeam v2: Supabase Auth build plan (orchestrator)

Author: Conrad (orchestrator) · 2026-12-01 · Status: **Planned (D-009, not built). Don't dispatch until the owner accepts D-009 and answers the pre-build questions (§0).**

**Goal (one sentence):** replace the v1 console password gate with Supabase Auth. Email and password and Continue with Google on isolated public auth pages; a `profiles` table with a `role` column under RLS; a `super_admin`-only Agent Console on its own `console.html` (email + password + TOTP, tokens in memory only); every `/api/console/*` function verifies the token and reads the role on every request. Gated by `npm run build`, unit, function, RLS and E2E tests, and a security review.

**Inputs:**
- **The rulings:** `docs/plans/supabase-auth-plan.md` §5 (R-1…R-18). They win over the Wave A docs wherever B2 hasn't caught up yet.
- **The design:** `docs/adr/009-supabase-auth.md`, `docs/threat-model-auth-v2.md`, `docs/plans/v2-auth-acceptance-criteria.md`.
- **Jana's knowledge:** `knowledge/supabase-auth-engineer/`.

**Checked against `docs/decisions.md`:**

| Decision | Check |
|---|---|
| D-001 as amended by D-009 | Supabase is a managed service; we run no server and deploy no code there |
| D-002 as amended | Bookings stay in Forms; Supabase holds only `auth.users` and `profiles` |
| D-003 | ✓ |
| D-004 | Approve still commits to `main`; only who may Approve changes |
| D-005 | No new Netlify feature |
| D-006 | ✓ |
| D-007 | ✓ untouched |
| D-009 | The publishable key only, never the secret key |
| ADR-008 | The build stays the gate. New pins go in the deny-listed guards. Decision 8's `console.html` item becomes a prerequisite and is built here |

## How to run this plan

- Same as v1: the orchestrator is the main thread (`claude --agent orchestrator`), or a main session dispatches these prompts.
- Each wave runs in one message.
- Paste §2 (preamble) and §3 (contracts), or tell agents to read them.
- **Every code change in this plan is a human-reviewed commit in a dev session.** Almost every file here is deny-listed for console proposals (§3 V2-C7), so none of it can go through the Agent Console.
- Work on a branch. Nothing reaches `main` until the cutover (§7). One merge = one production deploy (D-005).

---

## 0. Before the build (owner)

1. **Accept D-009.**
2. **Answer the pre-build questions** in `supabase-auth-plan.md` §5.4: plan tier (2), sign-ups (3), step-up method (5), no Google on the console (7), re-sign-in on reload (8), the domain and region (10), the soak (11).
3. **Supabase dashboard setup** (from Jana's `docs/supabase-setup-checklist.md`, written in Wave 1): create the project, apply V2-C10, run the migration (V2-C3) in the SQL editor, sign up, confirm the email, set `role = 'super_admin'`, enrol TOTP.
   - Steps 3 and 4 of this list can run in parallel with Waves 0–3.
   - **They must be done before the cutover.**
4. **The v1 L-8 fix** (R-10) may ship before this build as its own small commit. Quinn writes the code, Tess the test, Bastian reviews.

## 1. Waves at a glance

| Wave | Parallel tasks (one message) | Why this order |
|---|---|---|
| **0** Scaffold | `frontend-engineer` (Piper) alone | `package.json`, the lockfile, `vite.config.ts` (3 entries), `console.html` and `auth.html` skeletons. Only one agent edits `package.json` |
| **1** Core | `supabase-auth-engineer` (Jana) ‖ `agent-console-engineer` part A (Quinn) ‖ `software-architect` (Eero) ‖ `qa-engineer` guards (Tess) ‖ `netlify-engineer` (Nell) ‖ `mobile-pwa-expert` (Kit) ‖ `ui-designer-apple-liquid-glass` (Sable) ‖ `photography-domain-expert` (Dawn) | Disjoint files (§4). Interfaces are pinned in V2-C9, so nobody waits |
| **2** Assemble | `frontend-engineer` (auth pages) ‖ `agent-console-engineer` part B (functions + console UI) ‖ `security-expert` (deny-list skill and example sync) ‖ `qa-engineer` (unit gaps) | Needs Wave 1's modules, styles and copy |
| **3** E2E | `qa-engineer` (Playwright + axe + isolation instrumentation) | Needs the pages. Failures go back to the owners |
| **4** Verify | `qa-engineer` (GO/NO-GO) ‖ `security-expert` (`docs/security-review-v2.md`) | Independent reviews of the same tree |
| **5** Docs | `security-expert` (runbook Part 1) ‖ `software-architect` (ADR-009 status, ADR-008 decision 0 row, `docs/api.md` final) ‖ `meta-agent` (move skills from "planned" to "built") ‖ orchestrator (`docs/README.md`, `CLAUDE.md` status) | After GO and APPROVE |
| **6** Cutover | Owner + main session (§7) | The owner's setup and smoke check are done |

## 2. Shared preamble (paste into every specialist prompt)

```
You are building PhotobookingTeam v2 (Supabase Auth, D-009) in /home/user/DB-AI-agent-team, on the branch the main session names (never main).
1. Read your knowledge/<your-agent-name>/ folder first. Then CLAUDE.md, docs/decisions.md (wins; D-009 must be there), docs/plans/v2-auth-build-plan.md §2–§4, and docs/plans/supabase-auth-plan.md §5 (rulings R-1…R-18).
2. Edit ONLY your files in §4 for this wave. Need a change elsewhere (including package.json) → "Needs from others".
3. No git. No deploys. No real Supabase, Google or Netlify calls; no Supabase MCP tools; no SQL against a real database. The owner does the dashboard steps.
4. The app holds only the Supabase URL and the publishable key, in src/content/supabase-config.ts (placeholders `https://<project-ref>.supabase.co`, `sb_publishable_EXAMPLE` until the owner's commit). Never a secret key, a service_role key or a JWT secret, anywhere. Never authorize on user_metadata.
5. Tests: no live network. Inject `fetch` (deps.fetch) for JWKS, /auth/v1/user and REST; generate ES256 keys per run (no key files); synthetic people only.
6. Invariant A: console.html and auth.html load ONLY deny-listed code (src/console/**, src/auth/**, src/content/supabase-config.ts, npm packages). No MFA challenge/verify outside console.html.
7. Keep `cd knowledge && npm run examples` and the app gate green. Name every deny-listed file you touch.
8. End with a Handoff Report (CLAUDE.md format) with real test numbers.
```

## 3. Contracts (pinned; changing one needs the orchestrator)

### V2-C1 Console guard and error codes (contract 2.0.0, major)

| Step | Check | Failure | Levels |
|---|---|---|---|
| 1 | `Sec-Fetch-Site: same-origin`; `Origin == URL` on POST (on GET only when present) | 403 `forbidden` | all |
| 2 | Exactly one `Authorization: Bearer`, ≤ 4 KB, three base64url segments; `alg` = ES256 and `kid` present (checked before any fetch) | 401 `unauthorized` | all |
| 3 | `jose` `jwtVerify` with the local JWKS (V2-C9), `algorithms: ["ES256"]`, `issuer` = `<SUPABASE_URL>/auth/v1`, `audience` = `authenticated`, `clockTolerance` 30 s, `requiredClaims: ["exp","iat","sub","session_id"]` (N-6: jose checks `exp` only when present and a future `iat` only with `maxTokenAge`). Then: `iat ≤ now + 30 s`, `role === "authenticated"`, `sub` and `session_id` are UUIDs, `is_anonymous !== true` | 401 `unauthorized` | all |
| 3b | 8 h absolute: now − the oldest `amr` timestamp ≤ 8 h. An `amr` that is not a non-empty array of `{method, timestamp}` fails here (Bastian B2 item 3) | 401 `session_expired` | all |
| 4 | `GET /auth/v1/user` (publishable `apikey` + the user's Bearer) → 200 with `id == sub` | 401 `unauthorized` | every POST (`write`, `approve`) |
| 5 | Role read (R-11): exactly one row, `super_admin` | 403 `role_required` | all |
| 6 | `aal === "aal2"` | 403 `mfa_required` | all |
| — | JWKS, Auth or REST unreachable, 5xx or timeout (5 s) | 503 `auth_unavailable` (fail closed) | all |

- Levels: `read` = GET agents, job poll, proposal view; `write` = chat, job start, cancel, reject; `approve`.
- A 401 wins over a 403. Every 401 has `WWW-Authenticate: Bearer`. The responses stay `no-store` and `noindex`, and every route keeps its `config.rateLimit`.
- **Removed:** `POST /api/console/login` and `/logout`; codes `csrf_failed` and `login_failed` (both kept under fallback (b)). **No `/me` route** (R-7).
- `upstream_error` keeps its v1 meaning (GitHub and Claude).
- Chat runs the guard once, before the stream starts.
- `agent-job-background` keeps `x-job-secret` and makes no Supabase calls. `console-reaper` is scheduled.

### V2-C2 Approve (R-5)

The order:
1. Guard 1–6.
2. Step-up freshness: the newest `amr` entry whose method is `totp` or `mfa/totp`. Its timestamp must be ≤ 300 s old and ≤ 60 s in the future. A `string[]` `amr` fails closed. Failure: 403 `step_up_required`.
3. The body is a strict `{}`.
4. The proposal exists (404).
5. It is pending (409).
6. **Consume the step-up:** Blobs `auth/stepup/<sha256(session_id + ":" + totpTimestamp)>` = `{ usedAt }`, written `onlyIfNew`. A conflict gives 403 `step_up_required`.
7. The 60 s lock.
8. The policy and content re-run on the stored files.
9. The commit.
10. The audit record `{ …, actorId }`.

A 409 stale or 422 after step 6 still spends the step-up. The console runs `mfa.challenge` + `mfa.verify` right before it sends Approve, then sends the new access token. **Fallback (b)** (only if the `amr` behaviour can't be proven on the real project): body `{ password }`, the v1 scrypt step-up and the lockout, as in `docs/api.md` 1.2.0.

### V2-C3 `profiles` SQL (`supabase/migrations/0001_profiles.sql`, R-12)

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
- **First super_admin** (owner only, in the SQL editor): `update public.profiles set role = 'super_admin' where id = (select id from auth.users where email = '<her email>');`

### V2-C4 Config and env (R-1)

- **`src/content/supabase-config.ts`** (deny-listed, constants only, no imports): `export const SUPABASE_URL = "https://<project-ref>.supabase.co"; export const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_EXAMPLE";`. The owner's real values arrive in one human commit.
- **No new env vars.**
- **Banned anywhere** in `src/`, `netlify/`, `.env.example` and `netlify.toml`: `SUPABASE_SECRET_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SERVICE_ROLE_KEY`, `SUPABASE_JWT_SECRET`, `VITE_SUPABASE_*`.
- **Retired after the 14-day soak (R-15):** `CONSOLE_PASSWORD_HASH`, `SESSION_SECRET` (both kept under fallback (b)).
- **Stays:** `JOB_INVOKE_SECRET`, and the other v1 env vars.

### V2-C5 Entries, routes, clients and redirect URLs (R-3, R-9, R-14)

| Entry | Routes | Client (`src/auth/client.ts`) |
|---|---|---|
| `console.html` | `/console`, `/console/*` | `createConsoleClient()`: `persistSession: false`, `autoRefreshToken: true`, `detectSessionInUrl: false`. Email + password + TOTP only, **no Google**. Refuses to start when `window.opener !== null`. 30 min idle sign-out wipes the client. Sign out: `global`, falling back to `local` offline |
| `auth.html` | `/login`, `/signup`, `/auth/callback`, `/auth/confirm`, `/auth/reset-password`, `/account` | `createPublicClient()`: `flowType: "pkce"`, `storage: sessionStorage`, `storageKey: "pb-auth-public"`, `persistSession: true`. Google via `signInWithOAuth({ provider: "google", options: { redirectTo: <origin>/auth/callback } })`. **Never `localStorage`. Never MFA calls** |
| `index.html` (main bundle) | everything else | **Never imports supabase-js or `src/auth/**`.** No Log in or Sign up link while sign-ups are off |

- **`next` parameter:** same-origin relative paths only, checked by `src/auth/redirects.ts`.
- **After the exchange:** `history.replaceState` strips `code` and `token_hash` from the URL.
- **Emails:** confirm and recovery emails use `token_hash` + `verifyOtp` on `/auth/confirm`.
- **Supabase URL configuration:** Site URL = `https://<domain>/auth/callback`; redirect allow-list = exactly `https://<domain>/auth/callback`, `/auth/confirm`, `/auth/reset-password`; no wildcards; `localhost` only in a separate dev project.
- **Google Cloud:** the authorized redirect URI = `https://<project-ref>.supabase.co/auth/v1/callback`. The Google client secret lives only in the Supabase dashboard.

### V2-C6 Netlify headers and rewrites (R-13)

- **CSP, site-wide** (one header):
  - `default-src 'self'; connect-src 'self' https://<project-ref>.supabase.co; img-src 'self' data:; style-src 'self'; script-src 'self'; frame-ancestors 'none'; form-action 'self'; base-uri 'self'`
  - no Google host
  - no `*.supabase.co`
- **Rewrites** (status 200, no `force`):
  - `/console*` → `/console.html`
  - `/login`, `/signup`, `/account*`, `/auth/*` → `/auth.html`
- **Headers** on `/console`, `/console/*`, `/login`, `/signup`, `/account*`, `/auth/*`:
  - `Cache-Control: no-store`
  - `X-Robots-Tag: noindex`
  - `Cross-Origin-Opener-Policy: same-origin`
  - `Referrer-Policy: no-referrer`
- **SW (`src/sw.ts`):**
  - Network-only for `/console*`, `/auth/*`, `/login`, `/signup`, `/account*`.
  - Bypass any same-origin GET carrying `code`, `token_hash`, `access_token`, `refresh_token`, `error`, `error_code` or `error_description`.
  - Never precache `console.html` or `auth.html` chunks.
  - Cross-origin is already bypassed.

### V2-C7 Path policy and guards (threat model §6, R-4)

- **`WRITE_DENY` additions** (lower-cased match):
  - `/^src\/auth\//`
  - `/^src\/content\/supabase-config\.ts$/`
  - `/(^|\/)(console|auth)\.html?$/`
  - `/^public\/(auth|login|signup|account)/`
  - `/^supabase\//`
  - `/^src\/pages\/(login|signup|account|auth[^/]*)\.ts$/`
- **`READ_DENY` addition:** `/^netlify\/functions\/_lib\/[^/]*(supabase|stepup)/`. Server auth modules are named `_lib/auth-*.ts`.
- **`SERVER_RUNTIME_SOURCES`:** gains `src/content/supabase-config.ts`.
- **`SECRET_PATTERNS`** (in `guard:src`, `guard:dist` and `guard:release`):
  - `/\bsb_secret_[A-Za-z0-9_-]{20,}/`
  - a JWT-shaped literal whose decoded payload has `"role":"service_role"` or `"role":"anon"` fails
  - `dist` grep adds `sb_secret_`
  - not a bare `service_role` (it appears in auth-js comments)
- **Placement rules:**
  - `sb_publishable_` appears only in `supabase-config.ts`, and in `dist/` only in chunks reachable from `console.html` or `auth.html`.
  - The host `<project-ref>.supabase.co` is in `RESTRICTED_HOSTS` → `["src/content/supabase-config.ts"]`. A look-alike host fails.
  - Nothing is added to `OPEN_HOSTS`.
- **CSP guard** (`lib.mjs:637`): `connect-src` must equal `'self' https://<project-ref>.supabase.co`. It fails on `*.supabase.co`, `https:`, `*` or any Google host.
- **Isolation rule:** a new `guard:src` rule, the import closure of `src/console/main.ts` and `src/auth/main.ts` ⊆ `WRITE_DENY` ∪ npm packages. `guard:dist` expected set gains `console.html` and `auth.html`. `confineToRepo` is kept.
- **Retired names after cutover:** `__Host-session`, `x-csrf-token` and (under (a)) `CONSOLE_PASSWORD_HASH` must be absent from source.

### V2-C8 Blobs (store `console`)

- **New:** `auth/stepup/<hex64>` = `{ usedAt }`; the reaper deletes records older than 15 min.
- **Changed:** `jobs/<id>.actorId`, `proposals/<id>.actorId` (who started the job), `audit/*.actorId` (who approved or rejected). Each is a UUID from `sub`, never an email, and optional so old records still read.
- **Retired:** `auth/sessions/*` and `auth/lockout/*` (lockout kept under (b)). The cutover release's reaper runs a one-off, paged purge of both; the next release removes the purge.

### V2-C9 Module interfaces

```ts
// netlify/functions/_lib/auth-supabase.ts (Jana) — imports jose, supabase-config.ts, ./errors.ts, ./blobs.ts (types)
export type Aal = "aal1" | "aal2";
export interface AmrEntry { method: string; timestamp: number }
export interface VerifiedClaims { sub: string; sessionId: string; aal: Aal; amr: AmrEntry[] | string[]; iat: number; exp: number }
export class AuthError extends Error { code: "unauthorized" | "session_expired" | "auth_unavailable" }
export function verifyAccessToken(authorizationHeader: string | null, deps: ConsoleDeps, now?: number): Promise<VerifiedClaims>; // steps 2, 3, 3b
export function checkUserSession(token: string, sub: string, deps: ConsoleDeps): Promise<void>;                               // step 4
export function readRole(token: string, sub: string, deps: ConsoleDeps): Promise<"user" | "super_admin" | null>;              // step 5
// JWKS: module-scoped cache ≤ 10 min, ≤ 1 refetch per 60 s for an unknown kid, 5 s timeout, fetched with deps.fetch.

// netlify/functions/_lib/auth-stepup.ts (Quinn)
export function freshTotpTimestamp(claims: VerifiedClaims, now: number): number | null;
export function consumeStepUp(sessionId: string, totpTimestamp: number, deps: ConsoleDeps): Promise<boolean>;

// netlify/functions/_lib/auth-guard.ts (Quinn) — replaces _lib/csrf.ts
export type GuardLevel = "read" | "write" | "approve";
export interface Actor { userId: string; sessionId: string; claims: VerifiedClaims }
export function guardConsoleRequest(req: Request, deps: ConsoleDeps, opts: { level: GuardLevel }): Promise<{ ok: true; actor: Actor } | { ok: false; response: Response }>;
// ConsoleDeps gains `fetch: typeof fetch` (Quinn, _lib/blobs.ts).

// src/auth/client.ts (Jana): createConsoleClient(), createPublicClient()   ·   src/auth/redirects.ts (Jana): safeNext(raw, origin): string, REDIRECT_PATHS
```

### V2-C10 Supabase dashboard settings (owner; in Jana's checklist)

- **Keys:**
  - The asymmetric ES256 signing key is active.
  - After the soak: legacy `anon` and `service_role` disabled, and the legacy JWT secret revoked.
- **Sessions:**
  - JWT expiry 600 s.
  - On Pro only: time-box 8 h, inactivity 30 min, leaked-password check on.
- **Sign-up and sign-in:**
  - Email confirmation on.
  - New sign-ups **off** at launch (R-14).
  - Anonymous sign-ins off.
  - Minimum password length 12.
  - TOTP on.
- **Database:** "Automatically expose new tables" off; Security Advisor clean.
- **URLs and email:**
  - URL configuration per V2-C5.
  - The Google provider uses the owner's Web client.
  - Email templates are `token_hash` style, with Dawn's wording.
  - Custom SMTP only if sign-ups go on.
- **Accounts:** 2FA on the Supabase organization and the owner's Google account.

## 4. Tasks and file ownership

### Wave 0: `frontend-engineer` (Piper)

- **Files** (all deny-listed):
  - `package.json` and `package-lock.json`: exact pins, each published ≥ 14 days earlier, checked with `npm view <pkg> time`: `@supabase/supabase-js` (record the version; Jana re-checks F7b–d against it), `jose`, devDependency `@electric-sql/pglite`.
  - `vite.config.ts`: inputs `index.html`, `console.html`, `auth.html`, all inside `confineToRepo`.
  - `console.html`, `auth.html`: skeletons that load `src/console/main.ts` and `src/auth/main.ts`, with their own CSS.
  - `tsconfig*.json`: include `src/auth`.
  - `vitest.config.ts`: include `tests/db/**`.
- **Accept:** `npm ci`, `npm run typecheck`, `guard:src` and `vite build` pass with the skeletons. `guard:dist` may fail **only** on the expected-file set (`console.html`, `auth.html`) until Tess's Wave 1 guard commit. `npm test` stays green.

### Wave 1 (parallel)

| Agent | Files it owns | Acceptance |
|---|---|---|
| **Jana** `supabase-auth-engineer` | `supabase/migrations/0001_profiles.sql`, `tests/db/profiles-rls.test.ts`, `src/content/supabase-config.ts`, `src/auth/client.ts`, `src/auth/redirects.ts`, `netlify/functions/_lib/auth-supabase.ts`, `tests/unit/auth-{client,redirects}.test.ts`, `tests/functions/auth-supabase.test.ts`, `docs/supabase-setup-checklist.md` (V2-C10 + the owner smoke check, §6) | V2-C3/C4/C5/C9. RLS suite: each layer tested on its own, the negative control, the metadata-escalation case, and `anon` sees nothing. Verifier: every reject case in §6. The JWKS-storm cap. `auth_unavailable` on outage. The client options exactly as V2-C5. Re-confirm the unverified facts in `supabase-auth-plan.md` §5.1 against the pinned version and the docs |
| **Quinn** `agent-console-engineer` part A | `_lib/auth-guard.ts`, `_lib/auth-stepup.ts`, `_lib/errors.ts`, `_lib/blobs.ts` (`fetch` in deps, `keys.stepUp`), `_lib/paths.ts` (V2-C7 lists), `tests/functions/{auth-guard,auth-stepup,paths}.test.ts`, `tests/functions/console-test-kit.ts` (ES256 minting, mock JWKS, REST and `/auth/v1/user`) | V2-C1, C2 (the `auth-stepup` part), C7, C8. Role before `aal`. A replayed step-up is refused. Deny cases with case variants |
| **Eero** `software-architect` | `src/lib/contracts.ts` (`CONTRACT_VERSION` 2.0.0: error codes, an empty `ApproveRequest`, no login types), `docs/api.md` 2.0.0 | Matches V2-C1/C2/C8; changelog entry |
| **Tess** `qa-engineer` | `tests/guards/**`, `tests/unit/guards.test.ts` | V2-C7 guard rules, each with a "bites" test (a fixture that must fail) |
| **Nell** `netlify-engineer` | `netlify.toml` | V2-C6 exactly; the CSP guard passes; `.env.example` unchanged (no new vars) |
| **Kit** `mobile-pwa-expert` | `src/sw.ts`, `tests/unit/sw-routing.test.ts`, `knowledge/mobile-pwa-expert/examples/02-sw-routing.mjs` | V2-C6 SW rules; the Cache Storage regex covers `auth`, `supabase`, `token_hash` and `code=` |
| **Sable** `ui-designer-apple-liquid-glass` | `src/auth/auth.css`, `src/console/console.css` (sign-in, TOTP enrolment, not-owner and step-up sheet classes only), `tests/unit/contrast.test.ts` | Solid, high-contrast auth cards (no glass behind credentials); the Google button to the saved branding page; 44 px targets |
| **Dawn** `photography-domain-expert` | `src/auth/copy.ts` (R-18; her A6 keys plus Kit's `auth.pwa.*`), privacy-notice additions in `src/content/copy.ts` | Grade 8; nothing that reveals whether an account exists; never "Booked"/"Confirmed"; "Studio sign-in"; console strings handed to Quinn in her report |

### Wave 2 (parallel)

| Agent | Files | Acceptance |
|---|---|---|
| **Piper** `frontend-engineer` | `src/auth/main.ts`, `src/auth/pages/**` (login, signup closed state, callback, confirm, reset, account), `src/main.ts` (drop the `/console` route), **delete** `src/pages/console.ts`, `tests/unit/auth-pages.test.ts` | Wren's AS/AL/AO/AR/AC/AF/AP/AX criteria; no `innerHTML` with dynamic data; no MFA calls; `next` through `safeNext`; `replaceState` after the exchange; offline states |
| **Quinn** part B | `console-{agents,chat,jobs,proposals,reaper}.mts`, **delete** `console-{login,logout}.mts`, `_lib/csrf.ts` and `_lib/auth.ts` (both kept under (b)), `_lib/{jobs,proposals}.ts` (`actorId`, step-up and `auth/` purge in the reaper), `src/console/**` except `console.css` (memory client, sign-in, `view-mfa.ts`, the step-up in `view-proposal.ts`, the not-owner view, idle sign-out, opener refusal, Bearer per call), retire `scripts/hash-password.mjs`, `tests/functions/{agents,chat,jobs,proposals,auth}.test.ts`, delete `tests/functions/login.test.ts`, `tests/unit/console-ui.test.ts` | V2-C1/C2/C8; the route × actor matrix (§6); Wren's AN and AM; no Google on the console |
| **Bastian** `security-expert` | `.claude/skills/llm-agent-security/SKILL.md` (the v2 deny block becomes enforced), `knowledge/security-expert/examples/01-path-policy.mjs` | The sync test (skill == `paths.ts`) passes |
| **Tess** | unit-test gaps in `tests/unit/` | Coverage of `src/auth/redirects.ts` and `_lib/auth-*.ts` at 100% lines and branches |

### Wave 3: `qa-engineer`

`tests/e2e/**`:
- `helpers.ts` injects the real CSP from `netlify.toml`, fails on any `securitypolicyviolation`, and aborts every unrouted Supabase or Google request.
- **Specs:**
  - sign up, closed and open
  - log in
  - the Google hand-off to a mocked `/authorize`: `S256` and the exact `redirect_to`
  - the callback states
  - reset
  - the non-owner `/console` state
  - the owner TOTP enrolment and the Approve step-up
  - open-redirect attempts
  - offline
  - the existing booking, deposit and offline specs, unchanged
- **Isolation instrumentation:**
  - on `/console`, no `access_token` or `refresh_token` in `localStorage` or `sessionStorage`
  - a `BroadcastChannel` listener on a public page receives nothing during console sign-in, refresh or MFA
  - `window.open('/console')` from a public page gives a console that refuses to start (opener) or is cut off (COOP)
  - no `code=` left in the URL
- **axe: 0 violations** on every new page and state, on iPhone 13 (Chromium) and Pixel 7.
- **Run:** `npm ci && npm run build && npm test && npm run test:e2e` and `cd knowledge && npm run examples`.

### Wave 4: verify (parallel)

- `qa-engineer`: the full DoD run with real numbers → **GO / NO-GO**.
- `security-expert`: `docs/security-review-v2.md` against the threat model T-1…T-14, V2-C1…C10, Invariant A and the guards → **APPROVE / APPROVE WITH NOTES / BLOCK**. **If the isolation tests fail, BLOCK and recommend option D** (R-3).

### Wave 5: docs

- **`docs/runbook.md` Part 1** (Bastian):
  - "Lock the console" now means demoting the role in the SQL editor, signing out all sessions or deleting the user, and removing a factor.
  - "Supabase paused or down" means `auth_unavailable`; resume the project.
  - A lost authenticator.
  - Rotating, then revoking, the signing key.
  - The soak cleanup.
- **Eero:** ADR-009 → Accepted (built); the ADR-008 decision 0 row; `docs/api.md` final.
- **Mira:** the skills and Jana's notes move from "planned" to "built", with the real versions.
- **Conrad:** `docs/README.md`, and the `CLAUDE.md` status line (a human commit).

## 5. Merge rules

- A report that uses a name, route, code, key or file not in §3 or §4 goes back to its author. The contract wins.
- Never two agents on one file in a wave. `package.json` changes go only through Piper.
- Any change to Invariant A, V2-C1 order or V2-C2 needs Bastian's ruling before it's merged.

## 6. Tests that must exist (Tess A9 + Quinn A7, condensed)

1. **Verifier.** Accepts a valid token. Rejects:
   - `alg: none`, HS256 signed with the public key, RS256, an unknown `kid` (at most one refetch per 60 s)
   - a tampered token, an expired one, `iat` in the future
   - a wrong `iss` (look-alike, `http`, a trailing slash) or a wrong `aud`
   - `role` = `anon` or `service_role`
   - a non-UUID `sub`, no `session_id`, `is_anonymous`
   - a duplicate, oversize or missing Bearer
   - past 8 h → `session_expired`; a malformed or `string[]` `amr` → `session_expired`
   - **Step-up (N-7):** an `amr` whose only second factor is `mfa/phone`, `mfa/webauthn` or `mfa/recovery_code` → 403 `step_up_required` on Approve (only TOTP counts, R-5)
   - a JWKS outage → 503 `auth_unavailable`
2. **Role reader.** One super_admin row passes; zero rows, a `user` row or several rows give 403; a REST 401 gives 401; a 5xx or timeout gives 503; only the user token and the publishable key are sent.
3. **Route matrix.** Every `/api/console/*` route × {no token, malformed, bad signature, expired, wrong `iss`, wrong `aud`, `user`, no row, super_admin aal1, super_admin aal2, Supabase down}. On every non-200 cell, zero calls to the handler, Claude, GitHub or Blobs writes. A completeness test fails if a `console-*.mts` route is missing from the matrix.
4. **Approve.**
   - 299 s passes; 301 s fails.
   - No `totp` entry, or a `string[]` `amr`, fails.
   - A replay is refused.
   - A stale step-up never takes the lock and makes no GitHub call.
   - The audit `actorId` is a UUID, with no `@` anywhere.
5. **Jobs.** A failed `getUser` creates no job. The background function makes zero Supabase calls. If the role is revoked mid-job, the proposal stays pending and that user's polls and Approve get 403.
6. **RLS (PGlite).** Every case in V2-C3, each layer tested on its own, with a negative control. The report states what PGlite doesn't model.
7. **Password reset for a TOTP user (R-3).** No MFA call runs on `auth.html`. The build picks and tests one way (an aal1 recovery that sends the user to `/console` to finish, or a dashboard reset), and Bastian rules on it in Wave 4.
8. **Guards and E2E.** As in V2-C7 and Wave 3.
9. **Manual and real-project checks** (owner and Tess, before cutover):
   - VoiceOver and TalkBack.
   - The installed iOS and Android Google return (Kit's checklist).
   - Real email delivery.
   - **The owner's smoke check on the real project:**
     - she reads her own row;
     - a role update is refused;
     - a read of another row is empty;
     - she signs in on `/console` from `netlify dev` with password + TOTP (no redirect URL is needed for that flow);
     - the `amr` timestamp moves on a re-verify.

## 7. Cutover (R-15)

1. **Preconditions:**
   - Wave 4 GO and APPROVE.
   - §0 owner steps done.
   - The §6 item 9 smoke check signed off.
   - The real `supabase-config.ts` values committed.
2. **One merge to `main`** (fast-forward, never force) switches every guard. There is no dual mode.
3. **The owner checks production:** sign in on `/console` (password + TOTP), chat, approve a trivial docs proposal; Google sign-in on `/login` if sign-ups are on.
4. **The 14-day soak:** keep `CONSOLE_PASSWORD_HASH` and `SESSION_SECRET` set, so an Instant rollback still gives a working v1 console. **A rollback also needs those env vars**, so don't delete them early.
5. **After the soak:**
   - The owner deletes both env vars, disables the legacy `anon` and `service_role` keys and revokes the legacy JWT secret.
   - Then one cleanup commit removes the reaper's one-off purge and the retired-name allowances.

## 8. Definition of done (for the build)

- [ ] V2-C1…C10 met; checked against D-001…D-009 and ADR-008
- [ ] `npm run build` green, including the new guard rules, each of which bites
- [ ] Unit, function and RLS tests pass with real counts
- [ ] E2E on iPhone 13 and Pixel 7 under the real CSP; axe 0; the isolation instrumentation passes
- [ ] `cd knowledge && npm run examples` all pass
- [ ] QA **GO** · security **APPROVE** (or WITH NOTES), with Invariant A proven or option D recommended
- [ ] Docs: `docs/api.md` 2.0.0, the runbook, ADR-009 accepted, the skills moved to "built", `docs/README.md`
- [ ] The owner's real-project smoke check signed off; the cutover done as in §7; the soak cleanup scheduled
- [ ] No secret key anywhere; `supabase-config.ts` holds only the URL and the publishable key
