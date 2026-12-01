# ADR-009: Accounts and roles with Supabase Auth; a super_admin-only Agent Console

- **Status:** **Proposed. Planned (D-009, not built).** Drafted 2026-12-01 (Wave A of `docs/plans/supabase-auth-plan.md`). It becomes Accepted when the owner accepts **D-009** in `docs/decisions.md` (Wave B2). Until v2 is built, verified and cut over, **the v1 console password gate is the truth** (`docs/api.md` 1.2.0, `netlify/functions/_lib/auth.ts`).
- **Deciders:** owner; drafted by `software-architect` (Eero). Rulings to reconcile in Wave B1 (orchestrator): Q1 with `security-expert` (Bastian); Q2 and Q3 with `supabase-auth-engineer`; Q14 and Q18 with `agent-console-engineer` (Quinn); Q17 with `netlify-engineer` (Nell, who recommends the same file-based answer).
- **Amends:** D-001 and D-002 (below). **Reopens none of D-003…D-007.** It changes ADR-008's decision 0 console row and residual risk 1 (amendment text in Follow-ups; ADR-008 itself is edited in Wave B2).
- **Why D-009 and ADR-009:** `docs/decisions.md` stops at D-007, and no "D-008" exists anywhere. The repo pairs D-NNN with ADR-NNN, and **ADR-008** ("build is the gate") is still waiting for the owner's final sign-off. **D-008 is reserved** for that sign-off, so this goal takes **D-009**. A gap is harmless; two different things sharing "008" is not (plan §1.2).
- **Facts:** tagged F1…F13 and listed, with source URLs, read dates and status, in `knowledge/software-architect/docs/supabase-auth-architecture-facts.md`. Most were read on 2026-12-01 from official Supabase pages and the published `@supabase/auth-js` 2.120.0 source. F3b, F6, F9 and F11 are **unverified** (*not reachable from this session*); `supabase-auth-engineer` confirms them before the build.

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
| **Amends D-001** | "No other servers" means **no servers we run or deploy code to.** Supabase (hosted) is a managed identity provider, like Stripe, Claude, GitHub and Open-Meteo are managed services. Allowed: Supabase Auth plus **one** table, `public.profiles`. **Not** allowed without a new decision: Supabase Edge Functions, Storage, Realtime, further tables, or database functions beyond the two triggers in §5. |
| **Amends D-002** | Booking and questionnaire data stay **only** in Netlify Forms and never go to Supabase. Supabase holds **account data only** (`auth.users` + `public.profiles`). Team rule: *"Booking data never leaves Netlify Forms. Account data lives only in Supabase Auth. Neither goes into logs, Blobs, the repo, tests or prompts."* It covers clients and the owner alike. |
| **Keys** | The browser and the functions use **only** the project URL and the **publishable** key (`sb_publishable_…`; it reaches only what RLS allows, F10). The secret key (`sb_secret_…`, `BYPASSRLS`) and the legacy `service_role` key are **never** in code, env vars, docs, tests or prompts. Consequence: functions can act **only as the signed-in user, through RLS**. Role changes, user deletion and user listing happen only in the Supabase dashboard. |
| **Public stays public** | `/api/forecast` and Netlify Forms (`POST /`) need no account. **Supabase down ⇒ the console and the auth pages are down; the booking site is not affected.** |

### 2. Token custody (Q1): ruling **B, hardened**, with **C** as the fallback

**Invariant A: credentials, auth codes and tokens exist only in documents that load deny-listed code only.** The main bundle (`index.html`, proposable) never imports supabase-js or `src/auth/**` and never holds a token. Its only auth feature is a plain link to `/login`.

| Document | Serves | Loads | Session handling |
|---|---|---|---|
| `console.html` (new entry; was ADR-008's v1.1 item, now a **v2 prerequisite**) | `/console`, `/console/*`: the owner's sign-in (**email + password + TOTP**), TOTP enrolment and challenge, the console app | `src/console/**`, `src/auth/**`, `src/content/supabase-config.ts`, its own `console.css`. Nothing proposable, not even `src/styles/**` | **`persistSession: false`**: an in-memory store and **no `BroadcastChannel`** (F7b, F7c). A reload means signing in again. **No Google on the console:** a memory-only client loses the PKCE verifier on the redirect (F7d), and any persisted client would broadcast the session |
| `auth.html` (new entry) | `/login`, `/signup`, `/auth/callback`, `/auth/confirm`, `/auth/reset-password`, `/account` | `src/auth/**`, `src/content/supabase-config.ts`, its own `auth.css` | `persistSession: true` with `sessionStorage` (tab-scoped) and its own `storageKey`, because Google's PKCE redirect needs the verifier to survive (F7d). **Never `localStorage` on any page.** These sessions are broadcast to same-origin pages (F7c), so they are treated as exposed: they are `aal1` and the console refuses them (§4 step 6) |

Hardening on `console.html` (all in deny-listed code or config):

- **Refuse to run when `window.opener` is set.** A same-origin page that opened the console with `window.open` would hold a reference into it and could inject script. The console then shows "Open the console from the address bar" and does nothing else. (A `noopener` open gives the opener no reference, so that case is safe.)
- `frame-ancestors 'none'` and `X-Frame-Options: DENY` stay (already in `netlify.toml`), so no page can frame it.
- `Cache-Control: no-store` stays on `/console*`, which also keeps the page out of the back/forward cache in most browsers.
- The service worker must not answer navigations to `/console*`, `/login`, `/signup`, `/auth/*` or `/account` (network only, never the app shell), and must never touch cross-origin Supabase or Google requests (`mobile-pwa-expert`, Q16; `src/sw.ts` is a human commit). The isolated entries' chunks are not precached.
- `guard:dist`'s strict expected set (ADR-008 decision 9) stays strict, gaining only `console.html` and `auth.html`. That is also what stops a proposal from adding a root-scoped service worker that could read the console's requests.
- **Sign out** on the console: `signOut()` (default scope `global`, which revokes the refresh tokens of every session), falling back to `{ scope: "local" }` when the server call fails (F4). The exact scope is Q12's ruling.

**Which threat this answers:** a fooled agent plus a missed diff line puts code on a public page that **reads, or listens for, the super_admin session and exfiltrates it** (LLM06 through M-1). Under B there is nothing to take: the main bundle has no token; the console's session lives only in the memory of a document no proposable code runs in, it is never broadcast, and no page can script or frame that document.

**What it does not answer, and what covers that:**

| Remaining threat | Control |
|---|---|
| A public page shows a fake sign-in or TOTP prompt (phishing) | Owner habit: type credentials and TOTP codes **only** on `/console` (runbook at build time); auth routes can't be shadowed (`public/` denies, §5); the `console_surface` banner stays |
| An `aal1` session from `auth.html`, read from `sessionStorage` or received on the broadcast channel | The console requires `aal2` (§4 step 6), so it is useless there. **Open (F6):** if Supabase lets an `aal1` session enrol an extra factor while one is verified, an `aal1` token becomes an `aal2` path. `supabase-auth-engineer` confirms; whatever the answer, **the owner signs in only on `/console`** |
| UX cost: a console reload asks for the password and a TOTP code again; no Google button on the console | Accepted. The console is used occasionally (v1 had a 30 min idle timeout). An owner who signed up with Google sets a password once through `/auth/reset-password` (owner question in the report) |

**Why not the others:** (A) `localStorage` is the threat itself. (C) a backend-for-frontend keeps tokens in `HttpOnly` cookies, but we would write and secure four or five new functions (password proxy, OAuth start, callback, refresh, logout), passwords would pass through our functions again, CSRF stays, and a same-origin page can still ride the cookie (the v1 residual). It is the **fallback if Bastian rules B too weak**, or if the owner must use Google on the console. (D) a second origin (second Netlify site or subdomain) is the strongest isolation, but it's a second site to build, configure and pay credits for, for a one-person console. Rejected for now.

### 3. Server-side token verification (Q2) and role read (Q3)

- **A vetted library, not hand-written crypto and not `getClaims`.** Supabase advises against implementing the JWT algorithms yourself and shows `jose` for JWKS verification (F2c). `netlify/functions/_lib/supabase-auth.ts` uses **`jose`** (exact pin, human commit to `package.json`) with the algorithm list pinned to `["ES256"]`, the issuer and audience pinned, and a remote JWKS from `<SUPABASE_URL>/auth/v1/.well-known/jwks.json` cached for **at most 10 minutes**, refetched when a `kid` is unknown (F2), 5 s timeout. **Why not `getClaims`:** with a symmetric key it silently calls the Auth server instead (F1), which hides the algorithm policy we want to pin, and it would add supabase-js to the deny-listed server closure. The functions need **no supabase-js at all**.
- **Owner steps (F2, F2b):** create an **ES256** signing key, wait at least 20 minutes so every cache has it, then rotate to it; after the cutover, disable the legacy `anon` and `service_role` API keys and **revoke the legacy JWT secret** (revocation requires disabling those keys first).
- **Server check on state changes.** Every POST console route also calls `GET <SUPABASE_URL>/auth/v1/user` with `apikey` and the user's token. The Auth server answers 403 `session_not_found` for a signed-out session and 403 `user_not_found` for a deleted user (F5), which a local check can't see (an access token can't be revoked before `exp`, F4). GET routes use local verification only; their exposure to a revoked session is bounded by the JWT expiry (keep it short, Q12).
- **Role read on every request (Q3), no Custom Access Token hook.** `GET <SUPABASE_URL>/rest/v1/profiles?select=role&id=eq.<sub>` with `apikey: <publishable key>` and the user's `Authorization: Bearer` token (F12). RLS returns only the caller's own row. Exactly one row with `role = 'super_admin'` passes; zero rows or any other role is 403; a network error or 5xx is 503 (**fail closed**). **Why no hook:** it is more SQL with its own grants, and it runs only when a token is issued, so a role change would wait for the next refresh (F8). A table read takes effect on the next request. The JWT `role` claim is the **Postgres** role (`authenticated`), **never** the app role (F3).
- **Region:** the Supabase project in **East US (Ohio), `us-east-2`**, next to Netlify's `cmh` functions (F9, unverified; owner question 8). Supabase's own docs say to run Auth-server checks from the project's region (F2c page).

### 4. Contract 2.0.0, planned (console API)

A **major** version: routes are removed and the auth model changes. `docs/api.md` is updated at build time, not now.

**Guard order on every `/api/console/*` route** (`_lib/console-guard.ts`, keeping the name `guardConsoleRequest(req, deps, { level })` so each handler changes one line):

| Step | Check | Failure | Levels |
|---|---|---|---|
| 1 | **Same origin:** `Sec-Fetch-Site: same-origin`; `Origin` == `URL` on POST (on GET only when present). Unchanged from v1 | 403 `forbidden` | all |
| 2 | **Bearer present:** exactly one `Authorization: Bearer <jwt>` header, ≤ 4 KB, three base64url segments | 401 `unauthorized` | all |
| 3 | **Token verified locally:** `alg` == `ES256` and a known `kid`; signature; `iss` == `<SUPABASE_URL>/auth/v1`; `aud` == `authenticated`; `exp` > now, `iat` ≤ now + 30 s; `sub` is a UUID; `session_id` present; session age within the Q12 limit (lean: 8 h absolute, from the claims). (`aud` and `session_id`: F3b, unverified) | 401 `unauthorized`; 503 `upstream_error` if the JWKS can't be fetched | all |
| 4 | **Server check:** `GET /auth/v1/user` returns 200 and its `id` == `sub` | 401 `unauthorized` on any 4xx; 503 `upstream_error` on network error or 5xx | `write`, `approve` |
| 5 | **Role read** through RLS (§3) | 403 `role_required` (no row, or not `super_admin`); 503 `upstream_error` | all except `me` |
| 6 | **MFA:** `aal` == `aal2` | 403 `step_up_required` | all except `me` |
| 7 | **Fresh step-up:** `amr` has a `totp` entry no more than 300 s old (Q5 lean (a); F6, unverified) | 403 `step_up_required` | `approve` |
| → | Handler (validation, budget, rate limits, business logic as in v1) | as v1 | |

- Steps 4 and 5 may run in parallel; a 401 wins over a 403. Role (5) is checked **before** MFA (6), so someone who isn't the owner never learns that MFA exists. Every 401 carries `WWW-Authenticate: Bearer`.
- Levels: `read` = GET routes (agents, job poll, proposal view); `write` = chat, job start, cancel, reject; `approve` = approve; `me` = `GET /api/console/me`.
- **Chat (SSE):** the guard runs once, before the stream starts. The platform caps the stream at 60 s, so a token that expires mid-stream is accepted for at most that long.
- Every response stays `Cache-Control: no-store`, `X-Robots-Tag: noindex`, and every route keeps its `config.rateLimit`.

**Routes:**

| Change | Route | Contract |
|---|---|---|
| Removed | `POST /api/console/login` | Sign-in goes from `console.html` straight to Supabase |
| Removed | `POST /api/console/logout` | `signOut()` from `console.html` (§2) |
| **New** | `GET /api/console/me` | 200 `{ userId, role, aal }` for any valid token (`role` is `"user"` or `"super_admin"`, `aal` is `"aal1"` or `"aal2"`). It reveals only the caller's own row, which RLS already lets them read. The console uses it to choose between "not the owner", "enrol TOTP", "enter your code" and the app. Rate limit 30/60 s |
| Changed | `POST /api/console/proposals/:id/approve` | Under Q5 (a): body `{}` (strict empty object, still `application/json`); the proof is the fresh `totp` entry in the token. The console runs a TOTP challenge and verify just before sending. Under Q5 (b): body `{ password }` as in v1, and the IP lockout stays |
| Unchanged shape | agents, chat, jobs, job poll, cancel, proposal view, reject | Only the auth header and the error codes change |

**Approve order (2.0.0):** guard steps 1–7 → proposal state → the 60 s approve lock → the path policy and content scan re-run on the stored files → the GitHub commit. The step-up moves out of the handler into the guard; everything after it is unchanged from `docs/api.md` §4.2.1.

**Error codes:** added `role_required`, `step_up_required`; removed `login_failed` (unless Q5 (b)) and `csrf_failed`; `unauthorized`, `forbidden`, `upstream_error` and the rest unchanged. `ConsoleErrorCode` in `contracts.ts` follows.

**CSRF (Q6, Bastian rules):** a cross-site page can't attach a Bearer token, so the CSRF token and the `__Host-csrf` cookie go. Step 1 stays as defence in depth. If Q1 falls back to C (cookies), the full v1 CSRF scheme stays.

**Jobs and the background function (Q14):**

- `POST /api/console/jobs` runs the full `write` guard, then writes `jobs/<id>` with a new field **`actorId`** (the `sub` UUID). The background function still gets `{ jobId }` only and still checks `x-job-secret` (`JOB_INVOKE_SECRET`). **No bearer token is ever stored in Blobs** or passed to the background function.
- The background function can't re-check the role: it has no user token, and without a secret key it can't read anyone's profile. So a role revoked mid-job lets that job run to its end (15 min, at most 3 continuations), but **a job can only produce a proposal**. Approve re-runs the full guard, including role and step-up. Cancel works as in v1.
- `console-reaper` (scheduled) has no user and needs none. `/api/forecast` stays public (owner question 6).

**Blobs (C-4 key list in 2.0.0):**

| Key | Change |
|---|---|
| `auth/sessions/<sha256(sid)>` | **Retired** at cutover. The reaper deletes what's left after the soak (§7) |
| `auth/lockout/<hmac(ip)>` | **Retired** under Q5 (a). Kept under Q5 (b), for the Approve password only |
| `jobs/<id>` | Gains `actorId` (UUID) |
| `audit/<iso-ts>-<id>` | Gains `actorId` (UUID). **Never an email** |
| everything else | Unchanged |

Never in Blobs: tokens, emails, Google names or photos.

**Configuration and env (Q17): ruling: one deny-listed file, no new env vars.**

- `src/content/supabase-config.ts` (deny-listed, no imports, like `payment-links.ts`) exports `SUPABASE_URL` (`https://<project-ref>.supabase.co`) and `SUPABASE_PUBLISHABLE_KEY` (`sb_publishable_EXAMPLE` until the owner's human commit). The browser auth code **and** `_lib/supabase-auth.ts` import it, so it joins `SERVER_RUNTIME_SOURCES` (already ⊆ `WRITE_DENY`). `guard:src` pins its host.
- **Why not env vars** (against the plan's lean; Nell recommends the same file): two copies of one value (a file for the browser, env for the functions) plus a guard to compare them, versus one reviewed file. A changed URL sends passwords to another project, exactly like a changed Payment Link, so it belongs in a reviewed, deny-listed file. Neither value is secret (F10).
- **Fallback, if Wave B1 keeps env:** functions read `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` (Functions scope, **not** marked secret), and a deny-listed guard fails the build when they differ from the file.
- **Never set in Netlify:** any Supabase secret or `service_role` key, the Google client secret (it lives only in the Supabase dashboard), SMTP credentials (Supabase dashboard).
- **Retired after the soak (§7):** `CONSOLE_PASSWORD_HASH` and `SESSION_SECRET`, under Q5 (a). Nothing else derives from `SESSION_SECRET` (it keys the session cookie, the CSRF token and the IP HMAC, all retired). Under Q5 (b) both stay. **Unchanged:** `ANTHROPIC_API_KEY`, `GITHUB_TOKEN`, `GITHUB_OWNER`, `GITHUB_REPO`, `GITHUB_BRANCH`, `JOB_INVOKE_SECRET`, `CLAUDE_DAILY_TOKEN_BUDGET`, `OPEN_METEO_API_KEY`, Netlify's `URL`.
- **CSP (Q7, Nell and Bastian):** one site-wide policy that adds only the exact host `https://<project-ref>.supabase.co` to `connect-src`, as Nell proposes. Simpler than per-path policies, and a path that matches two rules setting a CSP would get the intersection. Invariant A, not the CSP, keeps the main bundle away from Supabase.

**Browser routes:**

| Route | Document | Module (all deny-listed) | Notes |
|---|---|---|---|
| `/login`, `/signup` | `auth.html` | `src/auth/pages/**` | Email + password; Continue with Google; non-enumerating messages (Q9) |
| `/auth/callback` | `auth.html` | `src/auth/pages/**` | PKCE code exchange; then only a same-origin **relative** `next` (no `//`, no scheme, no backslash, decoded first); `history.replaceState` removes `code` from the URL |
| `/auth/confirm` | `auth.html` | `src/auth/pages/**` | Email confirmation link |
| `/auth/reset-password` | `auth.html` | `src/auth/pages/**` | Also the owner's reset page (and how a Google-only owner sets a console password); she then signs in on `/console` |
| `/account` | `auth.html` | `src/auth/pages/**` | Own account: sign out, how to ask for deletion. Email shown from the session, never stored by us |
| `/console`, `/console/*` | `console.html` | `src/console/**`, `src/auth/**` | Owner sign-in (password + TOTP), the app. No OAuth callback here |

Supabase redirect URLs (owner step): Site URL = production; additional URLs = **exact paths** `<site>/auth/callback`, `<site>/auth/confirm`, `<site>/auth/reset-password`. Wildcards exist but Supabase recommends exact paths in production (F13). This matches Nell's list. Nell owns the rewrites and headers for these routes (Q8).

### 5. Module boundaries

| Path | Owns | Rules | Proposable? |
|---|---|---|---|
| `src/content/supabase-config.ts` | Project URL, publishable key | No imports; constants only; imported by browser and functions | **No** (deny) |
| `src/auth/**` | Browser: `client.ts` (two factories: console `persistSession: false`; public `sessionStorage` + own `storageKey` + `flowType: "pkce"`), `redirects.ts` (the `next` validator and the redirect allow-list), `pages/**` (the six public auth pages), `auth.css` | Imports only itself, `@supabase/supabase-js` (exact pin), `supabase-config.ts`, and `import type` from anything. Untrusted text only through `textContent` | **No** (deny) |
| `src/console/**` | Console UI, now with sign-in, TOTP, the Bearer header in `api.ts`, `onUnauthorized` → sign in again, the `window.opener` refusal | As v1, plus may import `src/auth/**` | **No** (deny, unchanged) |
| `console.html`, `auth.html` (repo root) | The two isolated entries | Load only deny-listed modules and their own CSS. `guard:src` checks each entry's import closure ⊆ `WRITE_DENY` (like `server-runtime-denied`) | **No** (root isn't allow-listed; listed in the deny anyway) |
| `src/pages/console.ts` | v1 lazy loader | **Retired** with `console.html` | – |
| `netlify/functions/_lib/supabase-auth.ts` | JWKS verification (`jose`), the `/auth/v1/user` check, the role read | `jose` + `fetch` (injected through `ConsoleDeps`, which gains `fetch` for tests); imports `supabase-config.ts`. No supabase-js on the server | **No** (deny) |
| `netlify/functions/_lib/console-guard.ts` | `guardConsoleRequest(req, deps, { level })` and the step order of §4 | Replaces `_lib/csrf.ts` and the session parts of `_lib/auth.ts` (scrypt stays only under Q5 (b)) | **No** (deny) |
| `netlify/functions/console-me.mts` | `GET /api/console/me` | Thin: guard (`me`) → respond | **No** (deny) |
| `supabase/migrations/<timestamp>_profiles.sql` | The `profiles` table, RLS, policies, revokes, the role-guard trigger and the sign-up trigger (owned by `supabase-auth-engineer`; rules per Q4) | Reviewed SQL. The owner pastes it into the Supabase SQL editor; no CLI link and no access token in our systems | **No** (deny; also outside `WRITE_ALLOW`) |
| `src/main.ts`, `src/pages/**` (public) | Booking site | Never import supabase-js or `src/auth/**`. Only a plain `<a href="/login">` | Yes, as v1 |

**Deny-list additions** (Bastian owns the wording; enforcement only when `_lib/paths.ts` changes in a human commit): `^src/auth/`, `^src/content/supabase-config\.ts$`, `^supabase/`, `^console\.html$`, `^auth\.html$`, and `^public/(login|signup|auth|account)` (a static file there would shadow the rewrite, the M-2 pattern). `^src/console/` and `^public/console` already exist.

### 6. Limits check (D-005)

| Path | Added work | Limit | Fits? |
|---|---|---|---|
| Every console GET | Local verify (+ a JWKS fetch on a cold instance or an unknown `kid`) + one role read | 60 s | Yes: small calls to a same-region service, 5 s timeouts |
| Every console POST | + one `/auth/v1/user` call (parallel with the role read) | 60 s | Yes |
| Chat (SSE) | Guard once before streaming | 60 s, 20 MB | Yes; the Claude abort at 50 s is unchanged |
| Approve | Guard (up to 3 Supabase calls) before the GitHub reads and writes | 60 s | Yes |
| `agent-job-background` | None (no token, no Supabase call) | 15 min, 256 KB | Unchanged |
| `console-reaper` | One-time cleanup of `auth/` keys after the soak | 30 s | Paged, as today |
| Invocations | `console-login` and `console-logout` gone; `console-me` once per console load | Free credits | About the same |

No new Netlify feature. Supabase has its own plan and bill (owner question 2).

### 7. Cutover (Q18)

1. **Build v2 off `main`** in a dev session. Nothing touches production until step 4.
2. **Owner steps** (§8) are done, and the owner has proved, against the real project from `netlify dev`, that she can sign in on the console, enrol TOTP, and that `GET /api/console/me` returns `{ role: "super_admin", aal: "aal2" }`. Otherwise the cutover would lock her out.
3. `qa-engineer` GO and `security-expert` APPROVE on the v2 branch.
4. **One human commit** (fast-forward to `main`) turns the new gate on **and** removes the v1 gate in the same deploy: `console-login.mts` and `console-logout.mts` deleted, `guardConsoleRequest` switched, `console.html` and `auth.html` live with their rewrites and headers, `paths.ts` denies added, guards updated. **Never both gates half-on.**
5. **Soak (14 days):** keep `CONSOLE_PASSWORD_HASH` and `SESSION_SECRET` in Netlify, so **Instant rollback** to the last v1 deploy gives a working v1 console if v2 breaks (rollback restores code, not env).
6. **After the soak:** delete those two env vars (Q5 (a)); disable the legacy Supabase keys and revoke the legacy JWT secret (§3); let the reaper delete `auth/sessions/*` and `auth/lockout/*`; update the runbook. From then on, rolling back past the cutover gives a console that fails closed (500), never an open one.

### 8. Owner steps (dashboard; none of them puts a secret in our systems)

1. **Create the Supabase project** (plan tier: owner question 2), region **East US (Ohio)** if offered (F9).
2. **JWT signing keys:** create an **ES256** key, wait at least 20 minutes, rotate to it (F2, F2b).
3. **API keys:** copy only the **project URL** and the **publishable key** into `src/content/supabase-config.ts` through a human commit. Never copy the secret key anywhere.
4. **Run the migration** `supabase/migrations/<timestamp>_profiles.sql` in the SQL editor, once, and any later migration the same way.
5. **URL configuration:** Site URL = the production URL; redirect URLs = the three exact paths in §4. A `localhost` entry only while doing step 13, then removed (Q8).
6. **Google provider:** a Google Cloud OAuth client (Web), consent screen (app name, support email), authorized redirect URI `https://<project-ref>.supabase.co/auth/v1/callback`. Paste the client ID and secret **only** into the Supabase dashboard (owner question 7).
7. **Custom SMTP** before any client sign-up (Q10; owner question 4). Its credentials stay in the Supabase dashboard.
8. **Email confirmation on**; password rules per Q9; JWT expiry per Q12 (lean 10–15 min; F4: access tokens can't be revoked before they expire).
9. **First super_admin:** sign up with **email and password** (the console has no Google button; if she already signed up with Google, set a password through `/auth/reset-password`), confirm the email, then in the **SQL editor**: `update public.profiles set role = 'super_admin' where id = (select id from auth.users where email = 'owner@example.com');` with her real address. This is the **only** way to grant or remove the role.
10. **Sign-ups:** turn "Allow new users to sign up" **off** after step 9 if the launch is owner-only (Q13; owner question 3).
11. **Enrol TOTP** on `/console` at the first sign-in (the only console action allowed at `aal1`, and it happens between the browser and Supabase).
12. **Keep 2FA on** the Supabase and Google Cloud accounts, like the Netlify account.
13. **Pre-cutover check** (§7 step 2).
14. **After the soak:** delete `CONSOLE_PASSWORD_HASH` and `SESSION_SECRET` from Netlify; in Supabase, disable the legacy `anon` and `service_role` keys, then revoke the legacy JWT secret (§7 step 6).

## Consequences

- **+** The owner gets accounts, Google sign-in and roles with **no server of ours and no secret key anywhere**: the only Supabase values we hold are public by design (F10).
- **+** Role changes take effect on the **next request** (a table read, not a claim). Admin actions stay in the dashboard, behind the owner's own 2FA.
- **+** Invariant A closes ADR-008's residual risk 1 for the console: no proposable code runs where a credential or token exists, and the console's session is never stored or broadcast.
- **+** The booking site doesn't depend on Supabase. An outage or a paused project stops only the console and the auth pages.
- **−** **The owner can be locked out of the console** by a Supabase outage, a paused Free project, a lost TOTP device or a mistaken role edit. Break-glass: during the soak, Instant rollback to v1; after it, fix in the dashboard (un-pause, reset MFA, re-run the role SQL). The runbook gets this at build time.
- **−** A console reload means signing in and entering a TOTP code again, and the console has **no Google sign-in** (memory-only custody, F7b–F7d).
- **−** Two new isolated entries (`console.html`, `auth.html`): `vite.config.ts`, `netlify.toml` and `guard:dist` changes, all human commits.
- **−** Sign-in no longer passes through our functions, so our IP lockout and `config.rateLimit` no longer protect the password. Supabase's own limits do (Q11, Bastian).
- **−** A revoked session can still read console GET routes until its JWT expires (F4). Keep the expiry short (Q12).
- **−** A role revoked during a job doesn't stop that job; it stops its Approve.
- **−** Supabase is a **new processor** of personal data (emails; Google names and photos if Google is used). Privacy notice, deletion requests (dashboard only) and retention change (Bastian, Dawn; owner questions 3 and 10).
- **−** The SQL in the repo and the SQL in the project can drift, because the owner applies it by hand. The migration file is the source of truth; `supabase-auth-engineer`'s RLS example proves the file, not the live project.
- **−** Contract 2.0.0 is a major bump: browser, functions, tests and the guards' pinned copies change together in the cutover commit.

## Alternatives considered

| Option | Why not |
|---|---|
| Keep only the v1 password gate | Doesn't give the owner accounts, Google sign-in or roles |
| Q1 (A) default `localStorage` | Any same-origin proposable script reads a long-lived super_admin refresh token |
| Q1 (B) with `persistSession: true` and a memory `storage` object | The client would still post the whole session on a `BroadcastChannel` that any same-origin page can join (F7c) |
| Q1 (C) backend-for-frontend with `HttpOnly` cookies | Four or five new security-critical functions, passwords through our functions, CSRF stays, session riding stays. **Fallback** if B is ruled too weak or Google is required on the console |
| Q1 (D) console on its own origin | Strongest, but a second site to build, configure and pay credits for. Revisit only if B and C fail |
| Google on the console through Google's own sign-in script (ID token, no redirect) | Loads third-party code into the console document, against Invariant A |
| Auth pages inside the main bundle | Proposable code would share the page where passwords and auth codes are typed (the M-1 class). Deny-listing the page module alone doesn't help, because every module in the bundle shares its DOM |
| `getClaims` on the server | Silently calls the Auth server for symmetric keys (F1), hiding the algorithm policy, and adds supabase-js to the deny-listed closure |
| Hand-written ES256 verification with `node:crypto` | Supabase advises a vetted library (F2c); `jose` is the one its docs show |
| Supabase secret key in a function (admin API) | A secret the build may see (ADR-008 H-1) that bypasses RLS entirely (F10); admin work stays in the dashboard |
| Custom Access Token hook for the role | More SQL and grants; a role change waits for the next token (F8). A per-request table read is simpler and immediate |
| Store the user's bearer token with the job, so the background function can re-check the role | A credential at rest in Blobs. The Approve re-check is enough, because a job can only propose |
| `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` as env vars only | Invisible in the repo, the guards can't pin them, and the browser needs a second copy anyway. Kept as the fallback (§4) |
| `VITE_SUPABASE_*` variables | Same problem, and it trains the team to put things in `VITE_*` |
| Supabase Edge Functions for the checks | Code we deploy to another platform (against amended D-001), for no gain |
| Supabase CLI migrations from CI | Needs a Supabase access token in CI, a new secret. The owner pastes reviewed SQL instead |

## Follow-ups (routed by the orchestrator; all at build time, after the owner accepts D-009)

- **ADR-008 amendment (Wave B2, Eero):** see "ADR-008 changes" below.
- `supabase-auth-engineer`: confirm F3b, F6, F9, F11 with read dates; `supabase/migrations/*_profiles.sql` per Q4; `_lib/supabase-auth.ts`; `src/auth/client.ts` and `redirects.ts`; the token-verifier, RLS and redirect tests; re-check F7b–F7d against the exact supabase-js version pinned at build time.
- `agent-console-engineer` (Quinn): `_lib/console-guard.ts`, `console-me.mts`, handler changes, `actorId` on jobs and audit, retire `console-login`/`console-logout`/`csrf.ts`, `contracts.ts` 2.0.0, `paths.ts` denies and `SERVER_RUNTIME_SOURCES`, the console UI (password + TOTP sign-in, Bearer, opener refusal).
- `frontend-engineer` (Piper): `console.html` and `auth.html` entries in `vite.config.ts` (inside `confineToRepo`), `src/auth/pages/**` with Wren's flows and Dawn's copy, the `/login` link on public pages, exact pins of `@supabase/supabase-js` and `jose` in `package.json`.
- `netlify-engineer` (Nell): rewrites and headers for the new routes and documents (the `/console*` rewrite now targets `console.html`), the CSP `connect-src` host, Supabase URL configuration values.
- `mobile-pwa-expert` (Kit): `src/sw.ts` network-only for the auth and console navigations; no cross-origin handling; isolated chunks not precached.
- `qa-engineer` (Tess): `guard:src` (isolated-entry closure ⊆ `WRITE_DENY`; `supabase-config.ts` host pin; `sb_secret_` and `service_role` patterns), `guard:dist` (expected set + the same patterns), the route × token matrix tests, and a test that the console client is created with `persistSession: false`.
- `security-expert` (Bastian): rule on B vs C, Q5, Q6, Q11–Q13, Q15; final deny-list wording.
- `software-architect` (Eero): `docs/api.md` 2.0.0 and the `system-architecture` skill's built state, at the cutover.

### ADR-008 changes (exact text for Wave B2)

1. Amendment log, new line: *"**Related: ADR-009 / D-009 (planned, not built).** When v2 ships, decision 0's 'Browser, `/console`' row becomes: What's there = 'The owner's Supabase session (memory only, never broadcast) and TOTP codes'; Proposal-editable code may run there? = '**No**'; v1 control = '`console.html` loads only deny-listed code (ADR-009 Invariant A); `auth.html` likewise for `/login`, `/signup`, `/auth/*`, `/account`'. Residual risk 1 is **closed for the console** at that point; the `console_surface` banner stays for phishing on public pages. Decision 8's v1.1 item (`console.html`) becomes a v2 prerequisite. The guards gain: `console.html` and `auth.html` in the `guard:dist` expected set; a `guard:src` rule that each isolated entry's import closure ⊆ `WRITE_DENY`; the pinned Supabase host (from `src/content/supabase-config.ts`) in the outbound-host allow-list; the secret patterns `sb_secret_` and a JWT whose payload has `role` = `service_role`, in both `guard:src` and `guard:dist`. Status unchanged."*
2. No other edit to ADR-008; its status stays "pending the owner's final sign-off".

## Sources

Read 2026-12-01 (official pages, saved copies; supabase.com itself didn't resolve from this session): https://supabase.com/docs/reference/javascript/auth-getclaims · https://supabase.com/docs/guides/auth/signing-keys · https://supabase.com/docs/guides/auth/jwts · https://supabase.com/docs/reference/javascript/auth-signout · https://supabase.com/docs/reference/javascript/initializing · https://supabase.com/docs/guides/api/api-keys · https://supabase.com/docs/guides/auth/redirect-urls · https://supabase.com/docs/guides/database/postgres/custom-claims-and-role-based-access-control-rbac

Read 2026-12-01 (library source, not docs): `@supabase/auth-js` 2.120.0, `src/GoTrueClient.ts`, `src/lib/helpers.ts`, `src/lib/error-codes.ts`, https://www.npmjs.com/package/@supabase/auth-js

*Unverified: not reachable from this session:* https://supabase.com/docs/guides/auth/jwt-fields · https://supabase.com/docs/guides/auth/auth-mfa · https://supabase.com/docs/guides/auth/auth-mfa/totp · https://supabase.com/docs/guides/platform/regions · https://supabase.com/docs/guides/auth/sessions · https://supabase.com/pricing

Netlify limits: https://docs.netlify.com/build/functions/configuration/ · https://docs.netlify.com/build/functions/background-functions/ (read 2026-11-30, `knowledge/software-architect/docs/netlify-platform-constraints.md`).
