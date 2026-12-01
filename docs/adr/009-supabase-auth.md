# ADR-009: Accounts and roles with Supabase Auth; a super_admin-only Agent Console

- **Status:** **Proposed. Planned (D-009, not built).** Drafted 2026-12-01 (Wave A of `docs/plans/supabase-auth-plan.md`); aligned with the Wave B1 rulings (R-1…R-18, plan §5) and the pinned contracts V2-C1…C10 (`docs/plans/v2-auth-build-plan.md` §3) in Wave B2. D-009 is recorded in `docs/decisions.md` ("Accepted (owner request 2026-12-01); open: …; Not built"). This ADR becomes **Accepted (planned, not built)** when the owner confirms D-009 (plan §5.4, owner question 1), and **Accepted (built)** after the cutover (v2 build plan Wave 5). Until v2 is built, verified and cut over, **the v1 console password gate is the truth** (`docs/api.md` 1.2.0, `netlify/functions/_lib/auth.ts`).
- **Deciders:** owner; drafted by `software-architect` (Eero); rulings by the orchestrator (Conrad, Wave B1) after `security-expert` (Bastian), `supabase-auth-engineer` (Jana), `agent-console-engineer` (Quinn), `netlify-engineer` (Nell), `mobile-pwa-expert` (Kit), `qa-engineer` (Tess), `ux-designer-apple-hig` (Wren) and `photography-domain-expert` (Dawn).
- **Precedence:** if this ADR and the build plan's §3 contracts ever disagree, **the contract wins** and this ADR gets fixed.
- **Amends:** D-001 and D-002 (below). **Reopens none of D-003…D-007.** It changes ADR-008's decision 0 console row and residual risk 1 (cross-reference line added to ADR-008's amendment log in Wave B2).
- **Why D-009 and ADR-009:** `docs/decisions.md` stopped at D-007, and no "D-008" exists anywhere. The repo pairs D-NNN with ADR-NNN, and **ADR-008** ("build is the gate") is still waiting for the owner's final sign-off. **D-008 is reserved** for that sign-off, so this goal takes **D-009**. A gap is harmless; two different things sharing "008" is not (plan §1.2).
- **Facts:** tagged F1…F22 with source URLs, read dates and status in `knowledge/software-architect/docs/supabase-auth-architecture-facts.md`. F14–F22 are the facts plan §5.1 verified. Still **unverified** (each gets a build-time check, v2 build plan §6): F9 (regions), F23 (the SQL editor's role), F24 (whether "sign-ups off" also blocks a first Google sign-in), F25 (the dashboard path for removing a factor), the open half of F6, and installed-PWA OAuth return (Kit).

## Context

- The owner asked for accounts: email and password, **Continue with Google**, a `profiles` table with a `role` column under RLS, and an Agent Console that only a `super_admin` may use, checked by **every console function on every request**.
- v1 has one owner password (`CONSOLE_PASSWORD_HASH`, scrypt), a server-side session in Blobs behind an `HttpOnly` `__Host-session` cookie, a CSRF token, an IP lockout and a password step-up on Approve (`_lib/auth.ts`, `_lib/csrf.ts`, `docs/api.md` §4).
- **D-001** says "no other servers"; **D-002** says "no separate database for now". Supabase is a managed service that holds a table, so both need a scoped amendment.
- **D-005** (Netlify Free): 60 s sync, 20 MB stream, 15 min background (256 KB payload, retried), 30 s scheduled, 1024 MB, region `cmh` (Ohio) (`knowledge/software-architect/docs/netlify-platform-constraints.md`, read 2026-11-30).
- **ADR-008 decision 0:** proposal-editable code never runs where the secrets are. **Residual risk 1 (M-1, accepted for v1):** every module in the main bundle runs on `/console`, so proposal-editable browser code shares a page with the owner's credentials. v1 survives this because the session cookie is `HttpOnly` and Approve needs a step-up password.
- **What Supabase changes about M-1.** supabase-js keeps the session, refresh token included, in `localStorage` by default (F7b), where any same-origin script can read it. Worse, a client with `persistSession: true` **posts the whole session on a `BroadcastChannel`** named after its storage key, so any same-origin page that listens receives it on every sign-in and refresh, whatever storage is chosen (F7c). A stolen refresh token is a **long-lived session usable from the attacker's own machine**, worse than v1's riding of a live cookie. Token custody (Q1) is the central question, and ADR-008's v1.1 `console.html` item becomes a **v2 prerequisite**.

## Decision (all of it: Planned (D-009, not built))

### 1. Scope: what Supabase is allowed to be

| Rule | Text |
|---|---|
| **Amends D-001** | "No other servers" means **no servers we run or deploy code to.** Supabase (hosted) is a managed identity provider, like Stripe, Claude, GitHub and Open-Meteo are managed services. Allowed: Supabase Auth plus **one** table, `public.profiles`, and the two trigger functions in V2-C3. **Not** allowed without a new decision: Supabase Edge Functions, Storage, Realtime, further tables, or further database functions. |
| **Amends D-002** | Booking and questionnaire data stay **only** in Netlify Forms and never go to Supabase. Supabase holds **account data only** (`auth.users` + `public.profiles`). Team rule: *"Booking data never leaves Netlify Forms. Account data lives only in Supabase Auth. Neither goes into logs, Blobs, the repo, tests or prompts."* It covers clients and the owner alike. |
| **Keys** | The browser and the functions use **only** the project URL and the **publishable** key (`sb_publishable_…`; it reaches only what RLS allows, F10), both in `src/content/supabase-config.ts` (§4, R-1). The secret key (`sb_secret_…`, `BYPASSRLS`) and the legacy `service_role` key are **never** in code, env vars, docs, tests or prompts. Consequence: functions can act **only as the signed-in user, through RLS**. Role changes, user deletion, user listing and MFA-factor removal happen only in the Supabase dashboard. |
| **Public stays public** | `/api/forecast` and Netlify Forms (`POST /`) need no account. **Supabase down or paused ⇒ the console and the auth pages are down; the booking site is not affected.** |

### 2. Token custody (Q1, R-3): **B+, an isolated memory-only console**; **D** is the fallback

**Invariant A: credentials, auth codes and tokens exist only in documents that load deny-listed code only.** The main bundle (`index.html`, proposable) never imports supabase-js or `src/auth/**` and never holds a token. While sign-ups are off it has **no Log in or Sign up link** (R-14); if the owner turns them on, at most a plain `<a href="/login">`.

| Document | Serves | Loads | Session handling |
|---|---|---|---|
| `console.html` (new entry; was ADR-008's v1.1 item, now a **v2 prerequisite**) | `/console`, `/console/*`: the owner's sign-in (**email + password + TOTP**), TOTP enrolment and challenge, the console app | `src/console/**`, `src/auth/**`, `src/content/supabase-config.ts`, npm packages, its own `console.css`. Nothing proposable, not even `src/styles/**` | `createConsoleClient()`: **`persistSession: false`** (an in-memory store and **no `BroadcastChannel`**, F7b, F7c), `autoRefreshToken: true`, `detectSessionInUrl: false`. A reload means signing in again. **No Google on the console:** a memory-only client loses the PKCE verifier on the redirect (F7d), and any persisted client would broadcast the session |
| `auth.html` (new entry) | `/login`, `/signup`, `/auth/callback`, `/auth/confirm`, `/auth/reset-password`, `/account` | `src/auth/**`, `src/content/supabase-config.ts`, npm packages, its own `auth.css` | `createPublicClient()`: `flowType: "pkce"`, `storage: sessionStorage`, `storageKey: "pb-auth-public"`, `persistSession: true`, because Google's PKCE redirect needs the verifier to survive (F7d). **Never `localStorage` on any page.** These sessions are broadcast to same-origin pages (F7c), so they are treated as exposed: they are `aal1`, and the console refuses them (§4 step 6) |

**The no-MFA-outside-console rule (R-3).** **No MFA challenge or verify ever runs outside `console.html`.** So an `aal2` session, or a fresh `totp` `amr` entry, never exists on a page that broadcasts its session. This also covers a TOTP user's password reset on `/auth/reset-password`: it stays `aal1`, and the owner finishes on `/console`. The build picks and tests one reset path (an `aal1` recovery that sends her to `/console`, or a reset in the dashboard), and Bastian rules on it in Wave 4 (v2 build plan §6 item 7).

Hardening on `console.html` (all in deny-listed code or config):

- **Refuse to run when `window.opener !== null`.** A same-origin page that opened the console with `window.open` would hold a reference into it and could inject script. The console then shows "Open the console from the address bar" and does nothing else.
- **Headers (V2-C6, R-13)** on `/console`, `/console/*`, `/login`, `/signup`, `/account*`, `/auth/*`: `Cross-Origin-Opener-Policy: same-origin`, `Referrer-Policy: no-referrer`, `Cache-Control: no-store`, `X-Robots-Tag: noindex`. `frame-ancestors 'none'` and `X-Frame-Options: DENY` stay, so no page can frame it.
- **30 min idle sign-out** in the console UI wipes the memory client (R-6; a UX safeguard, not a server control).
- **Sign out:** `signOut({ scope: "global" })` (revokes the refresh tokens of every session), falling back to `{ scope: "local" }` when offline or when the server call fails (F4, R-6).
- The service worker is network-only for `/console*`, `/auth/*`, `/login`, `/signup`, `/account*`; bypasses any same-origin GET carrying `code`, `token_hash`, `access_token`, `refresh_token`, `error`, `error_code` or `error_description`; never precaches the `console.html` or `auth.html` chunks; and never touches cross-origin requests (V2-C6, Kit; `src/sw.ts` is a human commit).
- `guard:dist`'s strict expected set (ADR-008 decision 9) stays strict, gaining only `console.html` and `auth.html`. That is also what stops a proposal from adding a root-scoped service worker that could read the console's requests.

**Which threat this answers:** a fooled agent plus a missed diff line puts code on a public page that **reads, or listens for, the super_admin session and exfiltrates it** (LLM06 through M-1). Under B+ there is nothing to take: the main bundle has no token; the console's session lives only in the memory of a document no proposable code runs in, it is never broadcast, and no page can script, open-and-script or frame that document.

**What it does not answer, and what covers that:**

| Remaining threat | Control |
|---|---|
| A public page shows a fake sign-in or TOTP prompt (phishing) | Owner habit: type credentials and TOTP codes **only** on `/console` (runbook at build time); auth routes can't be shadowed (`public/` denies, §5); the `console_surface` banner stays |
| An `aal1` session from `auth.html`, read from `sessionStorage` or received on the broadcast channel | The console requires `aal2` (§4 step 6), and no MFA call runs on `auth.html` (R-3). **Open (F6):** whether Supabase lets an `aal1` session enrol an extra factor while one is verified. Whatever the answer, **the owner signs in only on `/console`** |
| UX cost: a console reload asks for the password and a TOTP code again; no Google button on the console | Accepted (owner question 8). An owner who signed up with Google sets a password once (owner question 7) |
| The isolation can't be proven in the build (T-1 instrumentation fails) | **Option D** (the console on its own origin) is the fallback; Bastian BLOCKs and recommends it (owner question 12) |

**Why not the others:** (A) `localStorage` is the threat itself. B with `persistSession: true` plus a custom memory storage adapter still broadcasts the session (F7c, Bastian N-1), so it is rejected. (C) a backend-for-frontend keeps tokens in `HttpOnly` cookies, but we would write and secure four or five new functions, passwords would pass through our functions again, CSRF stays, and a same-origin page can still ride the cookie (the v1 residual). **Not used** (R-3). (D) a second origin (second Netlify site or subdomain) is the strongest isolation, but it's a second site to build, configure and pay credits for: **the fallback** only if the isolation tests fail.

### 3. Server-side token verification (Q2, R-2) and role read (Q3, R-11)

- **`jose`, wrapped in our own checks; no `getClaims` and no supabase-js on the server.** Supabase shows `jose` with the JWKS for server verification (F2c, F19). `netlify/functions/_lib/auth-supabase.ts` (§5) uses `jose` (exact pin, human commit to `package.json`):
  - `jwtVerify(token, createLocalJWKSet(jwks), { algorithms: ["ES256"], issuer: "<SUPABASE_URL>/auth/v1", audience: "authenticated", clockTolerance: 30 })`.
  - The JWKS (`<SUPABASE_URL>/auth/v1/.well-known/jwks.json`) is fetched with the **injected `deps.fetch`** (5 s timeout) and cached module-wide for **at most 10 minutes** (F2). An unknown `kid` triggers **at most one refetch per 60 s** (the fetch-storm cap). `createLocalJWKSet` over our own fetch, not `createRemoteJWKSet`, so tests inject the JWKS and the cap is ours.
  - **Pre-checks, before any fetch:** exactly one `Authorization: Bearer` header, ≤ 4 KB, three base64url segments, header `alg` = `ES256` and `kid` present.
  - **Post-checks:** `role === "authenticated"`, `sub` is a UUID, `session_id` present, `is_anonymous !== true`, and the 8 h absolute limit from the oldest `amr` timestamp (R-6).
  - **Why not `getClaims`:** it checks only the signature and `exp`, not `iss` or `aud`, and silently falls back to a `getUser` network call for HS keys or an unknown `kid` (F1, F20), which hides the algorithm policy. It would also add supabase-js to the deny-listed server closure.
- **`getUser` on every POST (R-2).** Every POST console route (`write` and `approve` levels) also calls `GET <SUPABASE_URL>/auth/v1/user` with the publishable `apikey` and the user's Bearer, through `deps.fetch`, and requires 200 with `id == sub`. The Auth server answers 403 `session_not_found` for a signed-out session and 403 `user_not_found` for a deleted user (F5), which a local check can't see (an access token can't be revoked before `exp`, F4). GET routes use local verification only; their exposure to a revoked session is bounded by the 10 min JWT expiry (R-6).
- **Role read on every request (R-11), no Custom Access Token hook, no JS-side role cache.** `GET <SUPABASE_URL>/rest/v1/profiles?select=role&id=eq.<sub>` with `apikey: <publishable key>` and the user's `Authorization: Bearer` token, through `deps.fetch` (F12). `sub` is UUID-checked before it goes into the URL. RLS returns only the caller's own row. **Exactly one row with `role = 'super_admin'`** passes; zero rows, several rows or any other role is 403 `role_required`; a REST 401 is 401; a network error, 5xx or timeout is 503 `auth_unavailable` (**fail closed**). **Why no hook:** more SQL with its own grants, and it runs only when a token is issued, so a role change would wait for the next refresh (F8). A table read takes effect on the next request. The JWT `role` claim is the **Postgres** role (`authenticated`), **never** the app role (F3).
- **Owner steps (F2, F2b):** create an **ES256** signing key, wait at least 20 minutes so every cache has it, then rotate to it. After the soak (§7), disable the legacy `anon` and `service_role` API keys, wait at least the access-token lifetime plus 15 minutes, then **revoke the legacy JWT secret** (revocation requires disabling those keys first).
- **Region:** a Supabase project in US East, close to Netlify's `cmh` functions (F9, **unverified** which regions are offered; owner question 10).

### 4. Contract 2.0.0, planned (console API; V2-C1, V2-C2)

A **major** version: routes are removed and the auth model changes. `docs/api.md` and `src/lib/contracts.ts` move to 2.0.0 in build Wave 1 (Eero), not now.

**Guard order on every `/api/console/*` route** (`_lib/auth-guard.ts`, `guardConsoleRequest(req, deps, { level })`, so each handler changes one line):

| Step | Check | Failure | Levels |
|---|---|---|---|
| 1 | **Same origin:** `Sec-Fetch-Site: same-origin`; `Origin == URL` on POST (on GET only when present). Unchanged from v1 (`checkSameOrigin` moves from `csrf.ts`) | 403 `forbidden` | all |
| 2 | **Bearer shape:** exactly one `Authorization: Bearer`, ≤ 4 KB, three base64url segments; `alg` = ES256 and `kid` present (checked before any fetch) | 401 `unauthorized` | all |
| 3 | **Token verified locally** (`jose` per §3) + post-checks: `role === "authenticated"`, `sub` a UUID, `session_id` present, `is_anonymous !== true` | 401 `unauthorized` | all |
| 3b | **8 h absolute:** now − the oldest `amr` timestamp ≤ 8 h | 401 `session_expired` | all |
| 4 | **Server check:** `GET /auth/v1/user` → 200 with `id == sub` | 401 `unauthorized` | every POST (`write`, `approve`) |
| 5 | **Role read** (§3): exactly one row, `super_admin` | 403 `role_required` | all |
| 6 | **MFA:** `aal === "aal2"` | 403 `mfa_required` | all |
| — | JWKS, Auth or REST unreachable, 5xx or timeout (5 s) | 503 `auth_unavailable` (fail closed) | all |
| → | Handler (validation, budget, rate limits, business logic as in v1). Approve adds the step-up (below) | as v1 | |

- **Levels:** `read` = GET agents, job poll, proposal view; `write` = chat, job start, cancel, reject; `approve` = approve. There is no other level (R-7).
- A 401 wins over a 403. Role (5) is checked **before** MFA (6), so someone who isn't the owner never learns that MFA exists. Every 401 carries `WWW-Authenticate: Bearer`.
- **Chat (SSE):** the guard runs once, before the stream starts. The platform caps the stream at 60 s, so a token that expires mid-stream is accepted for at most that long.
- Every response stays `Cache-Control: no-store`, `X-Robots-Tag: noindex`, and every route keeps its `config.rateLimit`.

**Routes:**

| Change | Route | Contract |
|---|---|---|
| Removed | `POST /api/console/login` | Sign-in goes from `console.html` straight to Supabase |
| Removed | `POST /api/console/logout` | `signOut({ scope: "global" })` from `console.html` (§2) |
| **No new route** (R-7) | — | The console tells the states apart from `GET /api/console/agents`: 403 `role_required` → the not-owner screen; 403 `mfa_required` → `mfa.listFactors()`, then enrol or verify; 200 → the app; 401 `session_expired` → sign in again, no refresh retry |
| Changed | `POST /api/console/proposals/:id/approve` | Under (a): body is a strict `{}` (still `application/json`); the proof is the fresh `totp` entry in the token. Under fallback (b): body `{ password }` as in `docs/api.md` 1.2.0 |
| Unchanged shape | agents, chat, jobs, job poll, cancel, proposal view, reject | Only the auth header and the error codes change |

**Approve (V2-C2, R-5):**

1. Guard steps 1–6.
2. **Step-up freshness:** the newest `amr` entry whose method is `totp` or `mfa/totp`; its timestamp ≤ 300 s old and ≤ 60 s in the future. A `string[]` `amr` fails closed. Failure: 403 `step_up_required`.
3. The body is a strict `{}`.
4. The proposal exists (404).
5. It is pending (409).
6. **Consume the step-up (single use):** Blobs `auth/stepup/<sha256(session_id + ":" + totpTimestamp)>` = `{ usedAt }`, written `onlyIfNew`. A conflict (a replay of the same verification) gives 403 `step_up_required`.
7. The 60 s approve lock.
8. The path policy and content scan re-run on the stored files.
9. The GitHub commit.
10. The audit record `{ …, actorId }`.

A 409 stale or 422 after step 6 still spends the step-up. The order doesn't burn the code on a 404 or a not-pending proposal, and it still consumes before the lock and before GitHub. The console runs `mfa.challenge` + `mfa.verify` right before it sends Approve, then sends the new access token (re-verifying moves the `amr` `totp` timestamp, F21). **Fallback (b)**, only if the `amr` behaviour can't be proven on the real project: the v1 scrypt step-up password and the lockout, as in `docs/api.md` 1.2.0.

**Error codes (R-8):**

| Code | Status | Meaning |
|---|---|---|
| `forbidden` | 403 | Not same-origin (unchanged) |
| `unauthorized` | 401 | Missing, malformed, unverifiable or revoked token |
| `session_expired` | 401 | Past the 8 h absolute limit; the UI signs in again and doesn't retry a refresh |
| `role_required` | 403 | Not exactly one `super_admin` row |
| `mfa_required` | 403 | The session is `aal1` |
| `step_up_required` | 403 | Approve without a fresh, unused TOTP verification |
| `auth_unavailable` | 503 | JWKS, Auth or REST unreachable, 5xx or timeout (Supabase down or paused) |
| `upstream_error` | as v1 | **GitHub and Claude only** (unchanged v1 meaning) |

Removed: `csrf_failed` and `login_failed` (both kept under fallback (b)). Everything else is unchanged. `ConsoleErrorCode` in `contracts.ts` follows.

**CSRF (Q6, R-13):** a cross-site page can't attach a Bearer token, so the CSRF token and the `__Host-csrf` cookie go. Step 1 stays as defence in depth. Bearer only: no cookie fallback, no dual mode, no CORS headers on console routes.

**Jobs and the background function (Q14, R-15):**

- `POST /api/console/jobs` runs the full `write` guard (including `getUser`; a failed `getUser` creates no job), then writes `jobs/<id>` with **`actorId`** (the `sub` UUID). The background function still gets `{ jobId }` only and still checks `x-job-secret` (`JOB_INVOKE_SECRET`). It makes **zero Supabase calls**. **No bearer token is ever stored in Blobs** or passed to the background function.
- The background function can't re-check the role: it has no user token, and without a secret key it can't read anyone's profile. So a role revoked mid-job lets that job run to its end (15 min, at most 3 continuations), but **a job can only produce a proposal**, which stays pending; that user's polls and Approve get 403. Any `super_admin` may view and cancel jobs.
- `console-reaper` (scheduled) has no user and needs none. `/api/forecast` stays public (owner question 6).

**Blobs (V2-C8, store `console`):**

| Key | Change |
|---|---|
| `auth/stepup/<hex64>` | **New:** `{ usedAt }`, the consumed step-up (`onlyIfNew`). The reaper deletes records older than 15 min |
| `auth/sessions/<sha256(sid)>` | **Retired** at cutover |
| `auth/lockout/<hmac(ip)>` | **Retired** under (a); kept under (b) for the Approve password only |
| `jobs/<id>`, `proposals/<id>` | Gain optional `actorId` (who started the job) |
| `audit/<iso-ts>-<id>` | Gains optional `actorId` (who approved or rejected) |
| everything else | Unchanged |

`actorId` is always a UUID from `sub`, **never an email**, and optional so old records still read. The cutover release's reaper runs a one-off, paged purge of `auth/sessions/*` and `auth/lockout/*`; the next release removes the purge. Never in Blobs: tokens, emails, Google names or photos.

**Configuration (Q17, R-1, V2-C4): one deny-listed file, no env vars.**

- `src/content/supabase-config.ts` (deny-listed, constants only, no imports, like `payment-links.ts`) exports `SUPABASE_URL` (`https://<project-ref>.supabase.co`) and `SUPABASE_PUBLISHABLE_KEY` (`sb_publishable_EXAMPLE` until the owner's human commit). The browser auth code **and** `_lib/auth-supabase.ts` import it, so it joins `SERVER_RUNTIME_SOURCES` (already ⊆ `WRITE_DENY`). `guard:src` pins its host.
- **No new env vars.** One reviewed source of truth; a changed URL would send passwords to another project, exactly like a changed Payment Link. Neither value is secret (F10), so env buys nothing.
- **Banned anywhere** in `src/`, `netlify/`, `.env.example` and `netlify.toml`: `SUPABASE_SECRET_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SERVICE_ROLE_KEY`, `SUPABASE_JWT_SECRET`, `VITE_SUPABASE_*`.
- **Never set in Netlify:** any Supabase secret or `service_role` key, the Google client secret, SMTP credentials (both live only in the Supabase dashboard).
- **Retired after the 14-day soak (R-15):** `CONSOLE_PASSWORD_HASH` and `SESSION_SECRET` (both kept under fallback (b)). Nothing else derives from `SESSION_SECRET` (it keys the session cookie, the CSRF token and the IP HMAC). **Unchanged:** `ANTHROPIC_API_KEY`, `GITHUB_TOKEN`, `GITHUB_OWNER`, `GITHUB_REPO`, `GITHUB_BRANCH`, `JOB_INVOKE_SECRET`, `CLAUDE_DAILY_TOKEN_BUDGET`, `OPEN_METEO_API_KEY`, Netlify's `URL`.
- **CSP (R-13, V2-C6):** one site-wide policy, v1 plus the exact host: `default-src 'self'; connect-src 'self' https://<project-ref>.supabase.co; img-src 'self' data:; style-src 'self'; script-src 'self'; frame-ancestors 'none'; form-action 'self'; base-uri 'self'`. No Google host (OAuth is a top-level navigation), never `*.supabase.co`. No per-path CSP: two CSP headers would intersect, and `guard:dist` already keeps the publishable key and host to the isolated chunks. Invariant A, not the CSP, keeps the main bundle away from Supabase.

**Browser routes (V2-C5):**

| Route | Document | Module (all deny-listed) | Notes |
|---|---|---|---|
| `/login`, `/signup` | `auth.html` | `src/auth/pages/**` | Email + password; Continue with Google; non-enumerating messages. `/signup` shows a closed state while sign-ups are off (R-14) |
| `/auth/callback` | `auth.html` | `src/auth/pages/**` | PKCE code exchange; `history.replaceState` strips `code`; then only a same-origin **relative** `next` (`safeNext` in `src/auth/redirects.ts`). Also the **Site URL** (R-9) |
| `/auth/confirm` | `auth.html` | `src/auth/pages/**` | Confirm and recovery links: `token_hash` + `verifyOtp` on a click on our own page (scanner-safe, works in any browser context) |
| `/auth/reset-password` | `auth.html` | `src/auth/pages/**` | New password; stays `aal1` (no MFA call here, R-3); the owner then signs in on `/console` |
| `/account` | `auth.html` | `src/auth/pages/**` | Own account: sign out, how to ask for deletion. Email shown from the session, never stored by us |
| `/console`, `/console/*` | `console.html` | `src/console/**`, `src/auth/**` | Owner sign-in (password + TOTP), the app. No OAuth callback here |

- **Auth copy (R-18)** lives in deny-listed **`src/auth/copy.ts`** (console text in `src/console/**`), never in proposable `src/content/copy.ts`, because `auth.html` and `console.html` may load only deny-listed code.
- **Supabase URL configuration (R-9, owner step):** **Site URL = `https://<production-domain>/auth/callback`**, a page served by deny-listed `auth.html`, never `/`: the Auth server accepts any `redirect_to` path on the Site URL's host (F22), so its fallback must land in reviewed code. Redirect allow-list = exactly `https://<production-domain>/auth/callback`, `/auth/confirm`, `/auth/reset-password`. No wildcards, no preview URLs; `localhost` only in a separate dev project (F13).
- **Google Cloud:** the authorized redirect URI is `https://<project-ref>.supabase.co/auth/v1/callback`. The Google client secret lives only in the Supabase dashboard.

### 5. Module boundaries

| Path | Owns | Rules | Proposable? |
|---|---|---|---|
| `src/content/supabase-config.ts` | Project URL, publishable key | No imports; constants only; imported by browser and functions; in `SERVER_RUNTIME_SOURCES` | **No** (deny) |
| `src/auth/**` | Browser: `client.ts` (`createConsoleClient()`, `createPublicClient()`, per §2), `redirects.ts` (`safeNext(raw, origin)`, `REDIRECT_PATHS`), `copy.ts` (R-18), `main.ts`, `pages/**` (the six public auth pages), `auth.css` | Imports only itself, `@supabase/supabase-js` (exact pin), `supabase-config.ts`, and `import type` from anything. Untrusted text only through `textContent`. No MFA calls in public pages | **No** (deny) |
| `src/console/**` | Console UI, now with sign-in, TOTP enrolment and challenge, the Bearer header per call, the not-owner view, the step-up before Approve, idle sign-out, the `window.opener` refusal | As v1, plus may import `src/auth/**` | **No** (deny, unchanged) |
| `console.html`, `auth.html` (repo root) | The two isolated entries | Import closure ⊆ `WRITE_DENY` ∪ npm packages (`guard:src`); own CSS only; in the `guard:dist` expected set | **No** (deny) |
| `src/pages/console.ts` | v1 lazy loader | **Deleted** with `console.html` | – |
| `netlify/functions/_lib/auth-supabase.ts` (R-4) | `verifyAccessToken` (steps 2, 3, 3b), `checkUserSession` (step 4), `readRole` (step 5); the JWKS cache | `jose` + the injected `deps.fetch`; imports `supabase-config.ts`. No supabase-js on the server | **No** (deny) |
| `netlify/functions/_lib/auth-guard.ts` (R-4) | `guardConsoleRequest(req, deps, { level })` and the step order of §4, including `checkSameOrigin` | Replaces `_lib/csrf.ts` and the session parts of `_lib/auth.ts` | **No** (deny) |
| `netlify/functions/_lib/auth-stepup.ts` (R-4) | `freshTotpTimestamp(claims, now)`, `consumeStepUp(sessionId, totpTimestamp, deps)` | Blobs `auth/stepup/*` with `onlyIfNew` | **No** (deny) |
| `netlify/functions/_lib/auth.ts`, `_lib/csrf.ts` | v1 session, scrypt, CSRF | **Deleted** at cutover (`auth.ts` kept only under fallback (b)) | **No** (deny) |
| `netlify/functions/console-login.mts`, `console-logout.mts` | v1 routes | **Deleted** at cutover | – |
| `supabase/migrations/0001_profiles.sql` (V2-C3, R-12) | `public.profiles`, RLS, the one select policy, revokes and grants, the role-guard trigger (`security invoker`, passes only `current_user = 'postgres'`), `private.handle_new_user()` (`security definer`, `set search_path = ''`, `insert … values (new.id, 'user') on conflict (id) do nothing`, execute revoked from `public, anon, authenticated`, never touches metadata) | Reviewed SQL the owner pastes into the Supabase SQL editor; no CLI link and no Supabase access token in our systems. Lint: no other `public` table; no other definer function names `profiles`; no insert, update, delete or all policy | **No** (deny) |
| `src/main.ts`, `src/pages/**` (public) | Booking site | Never import supabase-js or `src/auth/**`. No Log in or Sign up link while sign-ups are off | Yes, as v1 |

**Path policy (V2-C7, R-4; Bastian owns the wording; enforced only when `_lib/paths.ts` changes in a human commit):**

- `WRITE_DENY` gains `/^src\/auth\//`, `/^src\/content\/supabase-config\.ts$/`, `/(^|\/)(console|auth)\.html?$/`, `/^public\/(auth|login|signup|account)/`, `/^supabase\//`, `/^src\/pages\/(login|signup|account|auth[^/]*)\.ts$/` (lower-cased match). A static file in `public/` would shadow a rewrite, the M-2 pattern.
- `READ_DENY` gains the backstop `/^netlify\/functions\/_lib\/[^/]*(supabase|stepup)/`; the server modules are named `_lib/auth-*.ts`, so the existing `_lib/auth*` read-deny already covers them.
- `SERVER_RUNTIME_SOURCES` gains `src/content/supabase-config.ts`.
- Secret patterns, the restricted host, the CSP guard and the isolation rule are in V2-C7 (`qa-engineer`).

### 6. Limits check (D-005)

| Path | Added work | Limit | Fits? |
|---|---|---|---|
| Every console GET | Local verify (+ a JWKS fetch on a cold instance, or at most one refetch per 60 s for an unknown `kid`) + one role read | 60 s | Yes: small calls with 5 s timeouts |
| Every console POST | + one `/auth/v1/user` call | 60 s | Yes |
| Chat (SSE) | Guard once before streaming | 60 s, 20 MB | Yes; the Claude abort at 50 s is unchanged |
| Approve | Guard (up to 3 Supabase calls) + one Blobs `onlyIfNew` write, before the GitHub reads and writes | 60 s | Yes |
| `agent-job-background` | None (no token, no Supabase call) | 15 min, 256 KB | Unchanged |
| `console-reaper` | Delete `auth/stepup/*` older than 15 min; the one-off `auth/` purge in the cutover release | 30 s | Paged, as today |
| Invocations | `console-login` and `console-logout` gone; no new route | Free credits | About the same or fewer |

No new Netlify feature. Supabase has its own plan and bill (owner question 2).

### 7. Cutover (Q18, R-15)

1. **Build v2 off `main`** on a branch in a dev session. Nothing touches production until step 4.
2. **Owner steps** (§8) are done, and the owner's smoke check on the real project is signed off (v2 build plan §6 item 9): she reads her own row; a role update is refused; a read of another row is empty; she signs in on `/console` from `netlify dev` with password + TOTP, and `GET /api/console/agents` returns 200; the `amr` timestamp moves on a re-verify. Otherwise the cutover could lock her out.
3. `qa-engineer` GO and `security-expert` APPROVE on the v2 branch, with Invariant A proven or option D recommended.
4. **One human commit** (fast-forward merge to `main`, never force) turns the new gate on **and** removes the v1 gate in the same deploy: `console-login.mts`, `console-logout.mts`, `_lib/csrf.ts` and `_lib/auth.ts` deleted, `guardConsoleRequest` switched, `console.html` and `auth.html` live with their rewrites and headers, `paths.ts` denies added, guards updated. **No dual mode.**
5. **14-day soak:** keep `CONSOLE_PASSWORD_HASH` and `SESSION_SECRET` set in Netlify, so **Instant rollback** to the last v1 deploy gives a working v1 console if v2 breaks (rollback restores code, not env). The owner can shorten the soak (owner question 11).
6. **After the soak:** the owner deletes those two env vars, disables the legacy Supabase keys and revokes the legacy JWT secret (§3); one cleanup commit removes the reaper's one-off purge and the retired-name allowances; the runbook is updated. From then on, rolling back past the cutover gives a console that fails closed, never an open one.

### 8. Owner steps (dashboard; none of them puts a secret in our systems; V2-C10)

1. **Create the Supabase project** (plan tier: owner question 2), in a US East region if offered (F9, unverified).
2. **JWT signing keys:** create an **ES256** key, wait at least 20 minutes, rotate to it (F2, F2b).
3. **API keys:** copy only the **project URL** and the **publishable key** into `src/content/supabase-config.ts` through a human commit. Never copy the secret key anywhere.
4. **Database:** "Automatically expose new tables" off. Run `supabase/migrations/0001_profiles.sql` in the SQL editor, once, and any later migration the same way. Security Advisor clean.
5. **URL configuration (R-9):** Site URL = `https://<production-domain>/auth/callback`; redirect URLs = the three exact paths in §4. No `localhost` in production (use a separate dev project).
6. **Sessions (R-6):** JWT expiry **600 s**. On Pro only: time-box 8 h, inactivity timeout 30 min, leaked-password check on (F16, F18).
7. **Sign-up and sign-in:** email confirmation on; anonymous sign-ins off; minimum password length 12; TOTP on (the default, F17).
8. **Email templates:** `token_hash` style pointing at `/auth/confirm`, with Dawn's wording. **Custom SMTP only if sign-ups go on** (the default sender reaches only the project's team, F14; owner question 4). Its credentials stay in the Supabase dashboard.
9. **Google provider:** a Google Cloud OAuth client (Web), consent screen (app name, support email), authorized redirect URI `https://<project-ref>.supabase.co/auth/v1/callback`. Paste the client ID and secret **only** into the Supabase dashboard (owner question 9).
10. **First super_admin:** sign up with **email and password** (the console has no Google button; if she already signed up with Google, set a password once), confirm the email, then in the **SQL editor**: `update public.profiles set role = 'super_admin' where id = (select id from auth.users where email = 'owner@example.com');` with her real address. This is the **only** way to grant or remove the role.
11. **Sign-ups off (R-14):** turn "Allow new users to sign up" **off** after step 10 (the owner's choice; owner question 3). Whether that also blocks a first Google sign-in is unverified (F24): test it.
12. **Enrol TOTP** on `/console` at the first sign-in (the only console action allowed at `aal1`; it happens between the browser and Supabase).
13. **Keep 2FA on** the Supabase organization and the owner's Google account, like the Netlify account.
14. **Pre-cutover smoke check** (§7 step 2).
15. **After the soak:** delete `CONSOLE_PASSWORD_HASH` and `SESSION_SECRET` from Netlify; in Supabase, disable the legacy `anon` and `service_role` keys, wait the token lifetime plus 15 minutes, then revoke the legacy JWT secret (§7 step 6).

## Consequences

- **+** The owner gets accounts, Google sign-in and roles with **no server of ours and no secret key anywhere**: the only Supabase values we hold are public by design (F10), in one reviewed file.
- **+** Role changes take effect on the **next request** (a table read, not a claim). Admin actions stay in the dashboard, behind the owner's own 2FA.
- **+** Invariant A closes ADR-008's residual risk 1 for the console: no proposable code runs where a credential or token exists, and the console's session is never stored or broadcast.
- **+** One verified TOTP allows at most one Approve (a single conditional create).
- **+** The booking site doesn't depend on Supabase. An outage or a paused project stops only the console and the auth pages, and the runbook can tell it apart (`auth_unavailable` vs `upstream_error`).
- **−** **The owner can be locked out of the console** by a Supabase outage, a paused Free project (after 7 days of low activity, F15), a lost TOTP device or a mistaken role edit. Break-glass: during the soak, Instant rollback to v1; after it, fix in the dashboard (resume the project, remove the factor, re-run the role SQL). The runbook gets this at build time.
- **−** A console reload means signing in and entering a TOTP code again, 30 minutes idle signs out, and the console has **no Google sign-in** (memory-only custody, F7b–F7d).
- **−** Two new isolated entries (`console.html`, `auth.html`): `vite.config.ts`, `netlify.toml` and `guard:dist` changes, all human commits. Auth copy lives in deny-listed `src/auth/copy.ts`, so wording changes are human commits too.
- **−** Sign-in no longer passes through our functions, so our IP lockout and `config.rateLimit` no longer protect the password. Supabase's own limits do (Q11), with TOTP as the control for the console.
- **−** A revoked session can still read console GET routes until its JWT expires (at most 10 minutes, F4).
- **−** A role revoked during a job doesn't stop that job; it stops its Approve.
- **−** Supabase is a **new processor** of personal data (emails; Google names and photos if Google is used). Privacy notice, deletion requests (dashboard only) and retention change (Bastian, Dawn; owner questions 3 and 13).
- **−** The SQL in the repo and the SQL in the project can drift, because the owner applies it by hand. The migration file is the source of truth; the RLS tests prove the file, not the live project; the owner's smoke check covers the live project.
- **−** Contract 2.0.0 is a major bump: browser, functions, tests and the guards' pinned copies change together in the cutover commit.

## Alternatives considered

| Option | Why not |
|---|---|
| Keep only the v1 password gate | Doesn't give the owner accounts, Google sign-in or roles |
| Q1 (A) default `localStorage` | Any same-origin proposable script reads a long-lived super_admin refresh token |
| Q1 (B) with `persistSession: true` and a custom memory `storage` adapter | The client still posts the whole session on a `BroadcastChannel` that any same-origin page can join (F7c, N-1) |
| Q1 (C) backend-for-frontend with `HttpOnly` cookies | Four or five new security-critical functions, passwords through our functions, CSRF stays, session riding stays. Not used (R-3) |
| Q1 (D) console on its own origin | Strongest, but a second site to build, configure and pay credits for. **Fallback** only if the isolation tests fail |
| Google on the console (redirect, or Google's own sign-in script) | The redirect needs a persisted PKCE verifier (F7d), so a broadcasting client; the script loads third-party code into the console document, against Invariant A |
| MFA challenge or verify on `auth.html` (for example during a password reset) | Would create a broadcast `aal2` session with a fresh `totp` entry (R-3) |
| Auth pages inside the main bundle | Proposable code would share the page where passwords and auth codes are typed (the M-1 class). Deny-listing the page module alone doesn't help, because every module in the bundle shares its DOM |
| `getClaims` on the server | Checks only signature and `exp`, silently calls the Auth server for HS keys or an unknown `kid` (F1, F20), and adds supabase-js to the deny-listed closure |
| `jose` `createRemoteJWKSet` | Uses its own fetch, so tests can't inject the JWKS and the refetch cap isn't ours. `createLocalJWKSet` over `deps.fetch` instead (R-2) |
| Hand-written ES256 verification with `node:crypto` | Supabase advises a vetted library (F2c) |
| Supabase secret key in a function (admin API) | A secret the build may see (ADR-008 H-1) that bypasses RLS entirely (F10); admin work stays in the dashboard |
| Custom Access Token hook for the role, or a JS-side role cache | More SQL and grants; a role change waits for the next token (F8) or the cache. A per-request table read is simpler and immediate (R-11) |
| A `GET /api/console/me` route | One more route and an exception level in the guard; `GET /api/console/agents` already tells the states apart (R-7) |
| `getUser` only on Approve and job start | Cancel, reject and chat are state changes too; every POST checks the session (R-2) |
| Store the user's bearer token with the job, so the background function can re-check the role | A credential at rest in Blobs. The Approve re-check is enough, because a job can only propose |
| `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` env vars (alone or as a second copy) | Invisible in the repo, the guards can't pin them, and two copies need a match check. One deny-listed file (R-1) |
| `VITE_SUPABASE_*` variables | Same problem, and it trains the team to put things in `VITE_*`. Banned by name (V2-C4) |
| Site URL = the production origin `/` | The Auth server accepts any `redirect_to` path on that host (F22), so the fallback would land on proposable code. Site URL = `/auth/callback` (R-9) |
| A per-path CSP for the isolated entries | Two CSP headers intersect; little gain over `guard:dist` keeping the host to the isolated chunks (R-13) |
| `handle_new_user()` in `public` | Exposed through the Data API's schema; it moves to `private` (R-12) |
| Supabase Edge Functions for the checks | Code we deploy to another platform (against amended D-001), for no gain |
| Supabase CLI migrations from CI | Needs a Supabase access token in CI, a new secret. The owner pastes reviewed SQL instead |

## Follow-ups (routed by the orchestrator; build waves in `docs/plans/v2-auth-build-plan.md` §4, after the owner accepts D-009)

- **ADR-008:** the cross-reference line is in its amendment log (Wave B2, 2026-12-01). Its decision 0 console row is rewritten at build Wave 5, after the cutover.
- `frontend-engineer` (Wave 0, 2): exact pins of `@supabase/supabase-js`, `jose` and `@electric-sql/pglite`; `vite.config.ts` three entries inside `confineToRepo`; the `console.html` and `auth.html` skeletons; `src/auth/main.ts` and `pages/**`; delete `src/pages/console.ts`.
- `supabase-auth-engineer` (Wave 1): `0001_profiles.sql` and the RLS tests; `supabase-config.ts`; `src/auth/client.ts` and `redirects.ts`; `_lib/auth-supabase.ts`; the setup checklist; re-check F6, F7b–F7d, F9, F23–F25 against the pinned version and the docs.
- `agent-console-engineer` (Wave 1 part A, Wave 2 part B): `_lib/auth-guard.ts`, `_lib/auth-stepup.ts`, `errors.ts`, `blobs.ts` (`fetch` in deps, `keys.stepUp`), `paths.ts` (V2-C7); then the handlers, `actorId`, the reaper, the console UI; delete the v1 routes and modules.
- `software-architect` (Wave 1): `src/lib/contracts.ts` and `docs/api.md` 2.0.0 per V2-C1, C2, C8. (Wave 5): this ADR's status, the ADR-008 decision 0 row, `docs/api.md` final, the `system-architecture` skill's built state.
- `netlify-engineer` (Wave 1): `netlify.toml` per V2-C6; `.env.example` unchanged.
- `mobile-pwa-expert` (Wave 1): `src/sw.ts` per V2-C6.
- `ui-designer-apple-liquid-glass` and `photography-domain-expert` (Wave 1): `auth.css`, the console sign-in classes; `src/auth/copy.ts`.
- `qa-engineer` (Wave 1, 3, 4): the V2-C7 guards with "bites" tests; the route × actor matrix; E2E with the isolation instrumentation; GO / NO-GO.
- `security-expert` (Wave 2, 4, 5): the enforced deny block; `docs/security-review-v2.md`; the runbook.

### ADR-008 changes (applied in Wave B2, 2026-12-01)

The "Related: ADR-009 / D-009 (planned, not built)" line was added verbatim to ADR-008's amendment log. Its status was not changed. The guard details it lists are summarised there; the pinned list is V2-C7 (which also adds the `"role":"anon"` JWT pattern and puts the Supabase host in `RESTRICTED_HOSTS`, limited to `supabase-config.ts`).

## Sources

Read 2026-12-01 (official pages, saved copies supplied by the orchestrator; supabase.com itself didn't resolve from this session): https://supabase.com/docs/reference/javascript/auth-getclaims · https://supabase.com/docs/guides/auth/signing-keys · https://supabase.com/docs/guides/auth/jwts · https://supabase.com/docs/guides/auth/sessions · https://supabase.com/docs/reference/javascript/auth-signout · https://supabase.com/docs/reference/javascript/initializing · https://supabase.com/docs/guides/api/api-keys · https://supabase.com/docs/guides/auth/redirect-urls · https://supabase.com/docs/guides/database/postgres/custom-claims-and-role-based-access-control-rbac

Read 2026-12-01 through the orchestrator's verified facts (plan §5.1) and `knowledge/supabase-auth-engineer/docs/` (official docs sources): https://supabase.com/docs/guides/auth/auth-smtp · https://supabase.com/docs/guides/auth/rate-limits · the saved page `billing-free-plan-pausing` (plan §5.1; *its exact URL was not in my set*) · https://supabase.com/docs/guides/auth/auth-mfa/totp · https://supabase.com/docs/guides/auth/password-security · https://github.com/supabase/supabase/blob/master/apps/docs/content/guides/auth/jwt-fields.mdx

Read 2026-12-01 (library and server source, not docs): `@supabase/auth-js` 2.120.0, `src/GoTrueClient.ts`, `src/lib/helpers.ts`, `src/lib/error-codes.ts` (https://www.npmjs.com/package/@supabase/auth-js); Supabase Auth server, https://github.com/supabase/auth (`internal/api/`)

*Unverified: not reachable from this session:* https://supabase.com/docs/guides/platform/regions · https://supabase.com/pricing

Netlify limits: https://docs.netlify.com/build/functions/configuration/ · https://docs.netlify.com/build/functions/background-functions/ (read 2026-11-30, `knowledge/software-architect/docs/netlify-platform-constraints.md`).
