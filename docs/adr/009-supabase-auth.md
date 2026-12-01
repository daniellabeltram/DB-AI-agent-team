# ADR-009: Accounts and roles with Supabase Auth; a super_admin-only Agent Console on its own site

- **Status:** **Accepted (owner 2026-12-01; planned, not built), amended by Wave D (plan §7).** Drafted 2026-12-01 in Wave A of `docs/plans/supabase-auth-plan.md`, aligned with R-1…R-18 in Wave B2, and rewritten in Wave D2 for the owner's answers (plan §6, §6.1) and the rulings R-19…R-40 (plan §7). The decision record is D-009 with **amendment A1** in `docs/decisions.md`. A1 must be committed before any build wave starts (R-19). This ADR becomes **Accepted (built)** after the cutover (v2 build plan Wave 5). Until then, **the v1 console password gate is the truth** (`docs/api.md` 1.2.0, `netlify/functions/_lib/auth.ts`).
- **Deciders:** the owner. Drafted by `software-architect` (Eero). Rulings by the orchestrator (Conrad: Wave B1, Wave D) after `security-expert` (Bastian), `supabase-auth-engineer` (Jana), `agent-console-engineer` (Quinn), `netlify-engineer` (Nell), `mobile-pwa-expert` (Kit), `qa-engineer` (Tess), `ux-designer-apple-hig` (Wren) and `photography-domain-expert` (Dawn).
- **Precedence:** `docs/decisions.md` (D-009 + A1) wins over everything. If this ADR and a pinned contract (`docs/plans/v2-auth-build-plan.md` §3, V2-C1…C11) disagree, **the contract wins**, and this ADR gets fixed.
- **Amends:** D-001 and D-002 (§1). **It reopens none of D-003…D-007.** D-004 holds: Approve still commits to `main`, now from the auth site. D-005 holds with two sites on Free, **subject to Nell's two-site check (R-38)**. If Free can't host the second site, the owner decides, and the build doesn't start. ADR-008 changes: the decision 0 console row and residual risks 1 and 4 (its "Related" line).
- **Why D-009 and ADR-009:** D-008 is reserved for the owner's sign-off on ADR-008 ("build is the gate"). The repo pairs D-NNN with ADR-NNN, so this goal takes D-009. A gap is harmless; two different things sharing "008" is not (plan §1.2).
- **Facts:** F1…F33, with source URLs, read dates and status, are in `knowledge/software-architect/docs/supabase-auth-architecture-facts.md`. F26–F33 are the Wave D facts. Still **unverified**, each with a check before the cutover (plan §7.6): every Netlify two-site item (R-38); F9 (regions); F23 (the SQL editor's role); F28's end-to-end silent mint; F32 (a 3xx carries the fragment); F33 on the hosted project (our PKCE leg's token call); whether MFA can be switched off; linking Google to a dashboard-created user while sign-ups are off (R-32); W-8 (whether `/auth/v1/user` counts toward a per-IP limit); where the installed iPhone app opens the cross-origin Sign in link (Kit).

## Context

- **The request.** The owner asked for accounts: email and password, **Continue with Google**, and a `profiles` table with a `role` column under RLS. Only a `super_admin` may use the Agent Console, and **every console function checks it on every request**.
- **v1 today.** One owner password (`CONSOLE_PASSWORD_HASH`, scrypt). A server-side session in Blobs behind an `HttpOnly` `__Host-session` cookie. A CSRF token, an IP lockout, and a password step-up on Approve (`_lib/auth.ts`, `_lib/csrf.ts`, `docs/api.md` §4).
- **Decisions in play.** D-001 says "no other servers". D-002 says "no separate database for now". Supabase is a managed service that holds a table, so both need a scoped amendment. D-005 (Netlify Free): 60 s sync, 20 MB stream, 15 min background (256 KB payload, retried), 30 s scheduled, 1024 MB, region `cmh` (`knowledge/software-architect/docs/netlify-platform-constraints.md`, read 2026-11-30).
- **ADR-008.**
  - Decision 0: proposal-editable code never runs where the secrets are.
  - Residual risk 1 (M-1, accepted for v1): every module in the main bundle runs on `/console`.
  - Residual risk 4 (H-1): on Free, the build may see every env var.
- **Token custody is the central question.**
  - supabase-js keeps the session, refresh token included, in `localStorage` by default (F7b).
  - With `persistSession: true` it also posts the whole session on a same-origin `BroadcastChannel`, whatever storage is chosen (F7c).
  - A stolen refresh token is a long-lived session that works from the attacker's own machine.
- **Wave D: the owner's answers (plan §6, §6.1).**
  - Supabase **Free**; client sign-ups **on**; **no TOTP**.
  - The console signs in with **Google only**.
  - The console and the sign-in pages move to **their own address** (option D, a second Netlify site).
  - The **console password** unlocks the console after Google sign-in and is typed again on every Approve.
  - Sessions are memory-only.
- **What Wave D found (W-1).** The Wave B design relied on `aal2`. That was the one thing a same-origin attacker couldn't produce. Without it, any owner session minted on a page that runs proposal-editable code is a console credential, and code can mint one silently:
  - Supabase accepts any `redirect_to` path on the Site URL's host (F22).
  - It falls back to the implicit flow when there is no `code_challenge` (F27).
  - It passes `prompt=none` through to Google (F28, F29).

  §2 is the answer.

## Decision (all of it: Planned (D-009, not built))

### 1. Scope: what Supabase is allowed to be

| Rule | Text |
|---|---|
| **Amends D-001** | "No other servers" means **no servers we run or deploy code to.** Supabase (hosted) is a managed identity provider, like Stripe, Claude, GitHub and Open-Meteo. Allowed: Supabase Auth plus **one** table, `public.profiles`, and the two trigger functions in V2-C3. **Not** allowed without a new decision: Edge Functions, Storage, Realtime, further tables or further database functions. A second Netlify site is still a static front end plus Functions, so it fits D-001 |
| **Amends D-002** | Booking and questionnaire data stay **only** in Netlify Forms and never go to Supabase. Supabase holds **account data only** (`auth.users` + `public.profiles`). Accounts are never linked to bookings. The team rule: *"Booking data never leaves Netlify Forms. Account data lives only in Supabase Auth. Neither goes into logs, Blobs, the repo, tests or prompts."* It covers clients and the owner alike |
| **Keys (R-1)** | The browser and the functions use **only** the project URL and the **publishable** key (`sb_publishable_…`; it reaches only what RLS allows, F10), both in `src/content/supabase-config.ts`. The secret key (`sb_secret_…`, `BYPASSRLS`) and the legacy `service_role` key are **never** in code, env vars, docs, tests or prompts. So functions act **only as the signed-in user, through RLS**. Role changes, user deletion, user listing and identity unlinking happen only in the Supabase dashboard |
| **Plan (A1)** | Supabase **Free**. The project pauses after 7 days of low activity (F15). Then the console and client sign-in fail with `auth_unavailable`, and booking is unaffected. Free allows two projects (F31): production and a separate dev project |
| **Public stays public** | `/api/forecast` and Netlify Forms (`POST /`) need no account and run on the main site, which has no Supabase dependency |

### 2. Placement and token custody: two sites, memory-only sessions, and an unlock

#### 2.1 Why option D alone isn't enough: three layers

One Supabase project issues one kind of token, and that token is valid at the console API wherever it was minted. A second origin isolates the console **document**, but it can't make a token minted on the main site worthless. The design therefore stacks three layers:

1. **Placement (R-20…R-22).** The Site URL host is the auth site, which serves only deny-listed code. So every silent or implicit-flow landing (F22, F27) happens in reviewed code, never in proposable code.
2. **Custody (R-23).** Both auth-site entries keep the session in memory only. Nothing is stored or broadcast, so no other document, even one on the same origin, can pick it up.
3. **A factor neither Supabase nor Google can issue (R-25, R-26).** The console password unlocks a session, bound to its `session_id`, and is asked for again on every Approve. This layer also covers a token stolen or phished anywhere else, and a silent Google mint (N-8).

#### 2.2 Two Netlify sites from one repo (R-20, V2-C11)

| | Main site `<main-host>` (existing) | Auth site `<auth-host>` (new) |
|---|---|---|
| Serves | `index.html`, the main bundle, `sw.js`, the manifest, static assets | `console.html` (`/console`, `/console/*`) and `auth.html` (`/login`, `/signup`, `/auth/*`, `/account`, and every other path as a not-found state), with their own assets only |
| Functions | `forecast` | every `/api/console/*` function (including `unlock` and `lock`), `agent-job-background`, `console-reaper` |
| Secrets | none after the soak (at most `OPEN_METEO_API_KEY`) | every console variable (R-28) |
| Blobs | v1 `console` store, frozen at cutover | its own `console` store (V2-C8) |
| Supabase | none: no supabase-js, no host, no key in `dist/` | `connect-src` to the exact Supabase host |
| Forms, SW, manifest | yes | none; Forms detection off; not installable |
| Build | `npm run build` (ADR-008 decision 1) → `dist/` | `npm run build:auth` → `dist-auth/`: deny-listed scripts only (guards and `vite build` of the two entries) |

Both sites deploy from `main`, so one push builds both, unless an ignore rule skips one. Ignore rules fail toward building. Nell names the mechanism (config path, functions split, ignore scripts) in R-38. Every file that mechanism adds is deny-listed (R-40).

#### 2.3 Invariant A, two-site form (R-21)

**Credentials, auth codes and tokens exist only in documents that load deny-listed code only, on an origin that serves nothing else.**

1. The auth site serves **only** output built from deny-listed sources and npm packages: no `index.html`, no main-bundle chunk, no service worker, no manifest.
2. **The auth site never answers with a redirect to another origin, on any path.** Unknown paths get `auth.html`, which first strips any `#…` with `history.replaceState`, then shows a not-found state. Reason (N-10): a 3xx whose `Location` has no fragment inherits the request's fragment (F32, *unverified*). So an implicit-flow `#access_token` landing on the auth host would otherwise ride a redirect onto the main site.
3. Both entries refuse to start unless `location.origin === AUTH_ORIGIN` and `window.opener === null`.
4. The main site never loads supabase-js, has no Supabase host and no `sb_publishable_` in `dist/`, and serves no auth page. Its `/login`, `/signup`, `/account*` and `/console*` answer **301** to the same path on the auth host (main → auth only, query kept), and `/auth/*` answers 404.

#### 2.4 Entries and clients (R-23, R-24, V2-C5)

| Entry | Routes | Client | Sign-in |
|---|---|---|---|
| `console.html` | `/console`, `/console/*` (including `/console/callback`) | `createMemoryClient("console")`: `persistSession: false`, `autoRefreshToken: true`, `detectSessionInUrl: false` | **Continue with Google only.** No email and password form, no TOTP. Then the unlock screen (§4) |
| `auth.html` | `/login`, `/signup`, `/auth/callback`, `/auth/confirm`, `/auth/reset-password`, `/account`, every other path | `createMemoryClient("public")`, same options | Email and password, plus Continue with Google. Confirm and reset use `token_hash` + `verifyOtp` **on a tap**, never on page load |

- Both entries are **single-page apps**, so a session survives navigation inside one entry.
- A reload, a new tab, or moving between `auth.html` and `console.html` means signing in again (owner §6.1: memory-only is OK for now).
- **No `localStorage`, IndexedDB, cookies or `BroadcastChannel` anywhere.** `sessionStorage` is used only by `src/auth/oauth.ts`, for the PKCE verifier.
- **No MFA anywhere (R-24):** no file calls `mfa.*`, `listFactors` or `getAuthenticatorAssuranceLevel`, and MFA enrolment and verification are switched off in the dashboard. If Supabase can't switch them off (*unverified*), the console ignores `aal`, and the unlock still gates.

#### 2.5 Our own PKCE leg (R-23)

A memory-only client loses the library's PKCE verifier on the redirect (F7d). A client that survives the redirect needs `persistSession: true`, which stores the session and broadcasts it (F7c). So Google runs through `src/auth/oauth.ts` (deny-listed, shared by both entries):

1. Generate an S256 verifier with WebCrypto. Keep `{ verifier, createdAt, next }` in that tab's `sessionStorage` under a per-entry key (`pb-pkce-console`, `pb-pkce-public`).
2. Navigate to `<SUPABASE_URL>/auth/v1/authorize?provider=google&redirect_to=<exact>&code_challenge=<c>&code_challenge_method=s256`. `redirect_to` is `AUTH_ORIGIN + "/console/callback"` or `AUTH_ORIGIN + "/auth/callback"`.
3. On the callback, read the verifier and **delete it before the exchange**. Refuse it if it is missing or older than 5 minutes.
4. `POST <SUPABASE_URL>/auth/v1/token?grant_type=pkce` with `{ auth_code, code_verifier }` (F33).
5. `setSession` on the memory client. That notifies in-tab listeners only; nothing is broadcast.
6. `history.replaceState` strips `code`. `next` goes through `safeNext(raw, origin, entry)` (same-origin relative paths, scoped per entry).

Further rules for the leg:
- Fragment tokens (`#access_token`) are refused and cleared, and `setSession` is never called from the URL.
- A `code` on any other path is stripped and ignored.
- `error` and `error_description` are shown as generic copy only.
- The token call is verified only in auth-js 2.120.0 and the Auth server source, not in the public docs. So supabase-js is pinned exactly, and the leg is re-tested on every version bump.
- **Fallback:** stock supabase-js PKCE (`flowType: "pkce"`, `storage: sessionStorage`, a per-entry `storageKey`), used only if our leg fails the real-project check. Then it is acceptable, because R-21 leaves only our code on that origin. The owner is told that a session would then survive a reload in that tab.

#### 2.6 Hardening on the auth site (all deny-listed code or config; V2-C6)

- **CSP** for the whole auth site: v1 plus `connect-src 'self' https://<project-ref>.supabase.co` (exact host; no Google host, because OAuth is a top-level navigation; never `*.supabase.co`). The main site keeps the v1 CSP with **no** Supabase host. One CSP per site (R-13 as amended).
- **On every auth-site path:**
  - `Cross-Origin-Opener-Policy: same-origin`
  - `Referrer-Policy: no-referrer`
  - `Cache-Control: no-store` on HTML
  - `X-Robots-Tag: noindex`
  - HSTS
  - `frame-ancestors 'none'`
- **Rewrites** (200, no `force`): `/console*` → `/console.html`; `/*` → `/auth.html`. `/console/callback` needs no new rule.
- **Console idle and sign-out:**
  - 30 min idle → `POST /api/console/lock`, then sign out (a UI safeguard).
  - Sign out uses `signOut({ scope: "global" })`, falling back to `local` offline (F4).
- **Main-site service worker (`src/sw.ts`, human commit):**
  - Navigations to `/login`, `/signup`, `/account*`, `/console*` and `/auth/*` are network-only, with no app-shell fallback, so the 301 or 404 happens.
  - The OAuth-parameter bypass stays as a backstop.
- **`guard:src`:** the import closure of both entries is ⊆ `WRITE_DENY` ∪ npm packages. Inside it, none of these may appear: `persistSession: true`, `BroadcastChannel`, `localStorage`, `indexedDB`, `document.cookie`, `cookieStore`, `postMessage`, `window.open`, `caches.`. `sessionStorage` may appear only in `oauth.ts`.
- **`guard:dist` runs per output, each with its own expected set** (R-40, V2-C7).

#### 2.7 What this answers, and what's left

**Answered:**
- A fooled agent plus a missed diff line puts code on a public page that **reads, listens for, or mints** the owner's session.
  - The main bundle has no Supabase client.
  - The auth origin runs no proposable code.
  - A token minted silently onto the auth host lands in reviewed code, which strips it.
  - A token that leaks anyway is useless without the unlock.

**Left, and what covers it:**

| Remaining threat | Control |
|---|---|
| A fake "console password" prompt on a main-site page (phishing) | Separate origin: the address bar and a password manager scoped to the auth host tell them apart. Whether a manager scopes to the exact host is *unverified* (owner + Bastian at setup). Owner habit: type the console password only on `<auth-host>/console`. The `console_surface` banner stays |
| A minted or stolen Supabase session for the owner (N-8, Google compromise) | 403 `unlock_required` everywhere. The unlock needs the console password **and** an `oauth` `amr`. Google 2-Step Verification (passkey preferred) |
| A minted session changes her Supabase password, email or identities (W-2) | Dashboard settings (V2-C10): MFA off, Secure email change on, manual linking off, notification emails on. Recovery in the dashboard. The console password is separate from Supabase |
| Login CSRF: an attacker's code lands on `/console/callback` | It can only sign her into her own console (still locked) or into the attacker's `user` account (the not-owner screen). Harmless |
| The isolation can't be proven in the build | `guard:src` rules, the canary unit test (`broadcastChannel === null`), and Tess's E2E isolation instrumentation on two origins. Bastian BLOCKs if they fail |
| A brute-forced console password | ≥ 16 random characters; unlock 5/60 s per IP; lockout after 10 failures for 15 min. A malicious page in her browser can trip her own lockout (a 15 min nuisance) |

### 3. Server-side token verification (R-2) and role read (R-11)

- **`jose`, wrapped in our own checks; no `getClaims` and no supabase-js on the server.** Supabase shows `jose` with the JWKS for server verification (F2c, F19). `netlify/functions/_lib/auth-supabase.ts` uses `jose` (exact pin, human commit to `package.json`).
  - **The call:** `jwtVerify(token, createLocalJWKSet(jwks), { algorithms: ["ES256"], issuer: "<SUPABASE_URL>/auth/v1", audience: "authenticated", clockTolerance: 30, requiredClaims: ["exp","iat","sub","session_id"] })`.
  - **The JWKS** (`<SUPABASE_URL>/auth/v1/.well-known/jwks.json`) is fetched with the injected `deps.fetch` (5 s timeout) and cached module-wide for **at most 10 minutes** (F2). An unknown `kid` triggers **at most one refetch per 60 s**.
  - **Pre-checks, before any fetch:** exactly one `Authorization: Bearer` header, ≤ 4 KB, three base64url segments, `alg` = `ES256` and `kid` present.
  - **Post-checks:**
    - `iat ≤ now + 30 s`;
    - `role === "authenticated"`;
    - `sub` and `session_id` are UUIDs;
    - `is_anonymous !== true`;
    - the 8 h absolute limit from the oldest `amr` timestamp.

    `aal` may be parsed but is **never authorized on**.
  - **Why not `getClaims`:** it checks only the signature and `exp`, and it silently calls the Auth server for HS keys or an unknown `kid` (F1, F20).
- **`getUser` on every POST (R-2), with one conditional narrowing (R-35).** Every POST route (`write`, `approve`, `unlock`) calls `GET <SUPABASE_URL>/auth/v1/user` with the publishable `apikey` and the user's Bearer, and requires 200 with `id == sub`. This catches signed-out sessions and deleted users (F5), which a local check can't see (F4). GET routes rely on the 10 min JWT expiry.
  - **W-8 build-time check:** does `GET /auth/v1/user` count toward Supabase's per-IP limit when it is called from Netlify's shared egress IPs?
  - **If it does,** step 4 narrows to `unlock`, `approve` and job start (the original Q2 lean), and Bastian re-rules.
  - With sign-ups on, a client token that reaches a console route costs one REST call (plus one Auth call on POST), then stops at 403 `role_required`.
- **Role read on every request (R-11).**
  - **The call:** `GET <SUPABASE_URL>/rest/v1/profiles?select=role&id=eq.<sub>` with the publishable `apikey` and the user's Bearer, through `deps.fetch` (F12). `sub` is UUID-checked first.
  - **Result:** exactly one `super_admin` row passes. Zero rows, several rows or any other role give 403 `role_required`. A REST 401 gives 401. An error or timeout gives 503 `auth_unavailable`.
  - **Not used:** no Custom Access Token hook (F8) and no JS role cache. The JWT `role` claim is the Postgres role, never the app role (F3).
- **Signing keys (owner, F2, F2b):**
  - Create an ES256 key, wait ≥ 20 minutes, then rotate to it.
  - After the soak: disable the legacy `anon` and `service_role` keys, wait the token lifetime plus 15 minutes, then revoke the legacy JWT secret.
- **Region:** US East, near Netlify's `cmh`, if offered (F9, *unverified*; owner question §7.5 item 7).

### 4. Contract 2.0.0, planned (console API; V2-C1, V2-C2, V2-C8)

A **major** version: routes are added and removed, and the auth model changes. `docs/api.md` and `src/lib/contracts.ts` move to 2.0.0 in build Wave 1 (Eero), not now.

**Guard order on every `/api/console/*` route** (`_lib/auth-guard.ts`, `guardConsoleRequest(req, deps, { level })`):

| Step | Check | Failure | Levels |
|---|---|---|---|
| 1 | **Same origin:** `Sec-Fetch-Site: same-origin`; `Origin == URL` (the **auth site's** primary URL) on POST, and on GET when present. A page on `<main-host>` is `same-site`, not `same-origin`, so it fails | 403 `forbidden` | all |
| 2 | **Bearer shape** (§3 pre-checks) | 401 `unauthorized` | all |
| 3 | **Token verified locally** (§3) + post-checks | 401 `unauthorized` | all |
| 3b | **8 h absolute** from the oldest `amr`; a malformed `amr` fails here | 401 `session_expired` | all |
| 4 | **`GET /auth/v1/user`** → 200, `id == sub` (may narrow, R-35) | 401 `unauthorized` | every POST |
| 5 | **Role read:** exactly one `super_admin` row | 403 `role_required` | all |
| 6 | **Unlock:** `auth/unlock/<sha256(session_id)>` exists (strong read), its `sub` matches, `unlockedAt` ≤ 8 h old, its `pwv` is current | 403 `unlock_required` | `read`, `write`, `approve` |
| — | JWKS, Auth or REST unreachable, 5xx or 5 s timeout, or the unlock record can't be read | 503 `auth_unavailable` (fail closed) | all |
| → | Handler (validation, budget, rate limits, business logic as in v1) | as v1 | |

- **Levels:**
  - `read` = GET agents, job poll, proposal list and view;
  - `write` = chat, job start, cancel, reject;
  - `approve` = Approve;
  - `unlock` = `POST /api/console/unlock` and `/lock` (steps 1–5 only).
- **Order rules (R-8):**
  - A 401 wins over a 403.
  - Every 401 carries `WWW-Authenticate: Bearer`.
  - The role check (5) runs before the unlock and before any scrypt, so a `user` account never reaches the password or the lockout.
- Chat runs the guard once, before the stream. Responses stay `no-store` and `noindex`. Every route keeps its `config.rateLimit`; unlock gets 5/60 s per IP.

**Routes:**

| Change | Route | Contract |
|---|---|---|
| Removed | `POST /api/console/login`, `POST /api/console/logout` | Sign-in goes from `console.html` straight to Supabase (Google); sign-out is `signOut` from the browser after `lock` |
| **New** | `POST /api/console/unlock` | Body `{ password }`, see below. 204 |
| **New** | `POST /api/console/lock` | Body `{}`; guard 1–5; deletes the record for this `session_id`. 204 |
| Changed | `POST /api/console/proposals/:id/approve` | Body `{ password }` (strict). The 200 response is unchanged from v1 |
| Unchanged shape | agents, chat, jobs, job poll, cancel, proposal view, reject | Only the auth header and the error codes change |
| Still none (R-7) | no `/me`, no callback route | The console reads its state from `GET /api/console/agents`: 401 → Google sign-in; 401 `session_expired` → sign-in, no refresh retry; 403 `role_required` → the not-owner screen; 403 `unlock_required` → the unlock screen; 200 → the app. `/console/callback` is browser-only |

**Unlock (R-25):**
1. Guard steps 1–5.
2. The token's `amr` has an entry with `method: "oauth"`. Otherwise 403 `password_failed`, with no scrypt and no lockout count. A password-phished Supabase session can never be unlocked.
3. A strict body: `password` ≤ 1,024 characters.
4. The v1 IP lockout: 10 failures in 15 min lock that IP for 15 min; the key is `auth/lockout/<HMAC(k_ip, ip)>`.
5. scrypt against `CONSOLE_PASSWORD_HASH` with `timingSafeEqual`. A wrong password or a lockout gives 403 `password_failed`, and a wrong password counts.
6. Write `auth/unlock/<sha256(session_id)>` = `{ sub, unlockedAt, pwv }` with strong consistency.
7. Answer 204.

- **`pwv`** = the first 16 hex characters of `HMAC(k_pwv, CONSOLE_PASSWORD_HASH)`. `k_pwv` is derived from `SESSION_SECRET` with the label `"pwv"`, so changing either env var cancels every unlock.
- **Every sign-in creates a new session** (F26), so an unlock never carries over to another session, and a minted session starts locked.

**Approve (R-26):**
1. Guard 1–6.
2. Strict body `{ password }`.
3. 404.
4. 409.
5. The lockout.
6. scrypt.
7. The 60 s lock.
8. The policy and content re-run.
9. The commit.
10. The audit record `{ …, actorId }`.

- A wrong password or a lockout gives 403 `password_failed`. It counts toward the lockout, takes no lock and makes no GitHub call.
- 404 and 409 come before scrypt, so a stale proposal doesn't burn a lockout attempt. The caller is already an unlocked `super_admin`, so this order leaks nothing.
- **There is no step-up record:** each Approve carries its own proof, and `auth/stepup/*` goes away. The sheet always asks, and its field is empty when it opens.

**Error codes (R-27):**

| Code | Status | Meaning |
|---|---|---|
| `forbidden` | 403 | Not same-origin (unchanged) |
| `unauthorized` | 401 | Missing, malformed, unverifiable or revoked token |
| `session_expired` | 401 | Past the 8 h absolute limit; the UI signs in again and doesn't retry a refresh |
| `role_required` | 403 | Not exactly one `super_admin` row |
| `unlock_required` | 403 | No valid unlock for this session (missing, another `sub`, older than 8 h, or a stale `pwv`) |
| `password_failed` | 403 | Wrong console password, a locked-out IP, or an unlock attempt without an `oauth` `amr`. Never 401, because 401 means "your token is bad" |
| `auth_unavailable` | 503 | JWKS, Auth, REST or the unlock record unreachable (Supabase down or paused) |
| `upstream_error` | as v1 | **GitHub and Claude only** |

- **Removed:** `mfa_required`, `step_up_required`, `csrf_failed`, `login_failed`.
- **Unchanged:** the other v1 codes (`invalid_request`, `payload_too_large`, `unsupported_media_type`, `conflict`, `stale`, `unprocessable`, `budget_exhausted`, `rate_limited`).

**CSRF (R-13):** a cross-site page can't attach a Bearer token, so the CSRF token and its cookie go. Step 1 stays as defence in depth. Bearer only: no cookie fallback, no dual mode, no CORS headers on console routes.

**Jobs and the background function:**
- **Job start.** `POST /api/console/jobs` runs the full `write` guard; a failed `getUser` creates no job. It then writes `jobs/<id>` with **`actorId`** (the `sub` UUID).
- **The background function** still gets `{ jobId }` only and checks `x-job-secret` (`JOB_INVOKE_SECRET`). It makes **zero Supabase calls**. No bearer token is ever stored in Blobs.
- **A role revoked or an unlock ended mid-job** lets that job run to its end. It can only produce a proposal, which stays pending, and that user's polls and Approve get 403.
- `console-reaper` needs no user.

**Blobs (auth site, store `console`; R-30, V2-C8):**

| Key | Change |
|---|---|
| `auth/unlock/<sha256(session_id)>` | **New:** `{ sub, unlockedAt, pwv }`, strong reads and writes. Deleted by `lock`, and by the reaper after 8 h |
| `auth/lockout/<HMAC(k_ip, ip)>` | **Kept** (v1 format). The reaper deletes expired records, so the L-8 fix is permanent in v2 |
| `auth/stepup/*` | **Gone** (never created) |
| `auth/sessions/*` | Never exists on the auth site |
| `jobs/<id>`, `proposals/<id>` | Gain optional `actorId` (who started the job) |
| `audit/<iso-ts>-<id>` | Gains optional `actorId` (who approved or rejected) |

- `actorId` is always a UUID from `sub`, **never an email**, and optional, so old records still read.
- The auth site starts with an empty store and a fresh budget counter.
- The main site's v1 store is untouched during the soak; then `auth/*` is purged. v1 jobs, proposals and audit records are not migrated.
- **Never in Blobs:** tokens, passwords, emails, Google names or photos.

**Configuration (R-1, R-28, V2-C4):**
- **Two deny-listed constants files** (constants only, no imports):
  - `src/content/supabase-config.ts`: `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY`. Placeholders `https://<project-ref>.supabase.co`, `sb_publishable_EXAMPLE`. It is in `SERVER_RUNTIME_SOURCES`.
  - `src/content/site-origins.ts`: `MAIN_ORIGIN`, `AUTH_ORIGIN`. Placeholders `https://<main-host>`, `https://<auth-host>`. Imported by the main bundle (links only), `src/auth/**` and `src/console/**`.
  - The owner's real values arrive in one human commit.
- **No new env vars.** Banned anywhere: `SUPABASE_SECRET_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SERVICE_ROLE_KEY`, `SUPABASE_JWT_SECRET`, `VITE_SUPABASE_*`.
- **Per site (R-28):**
  - Every console variable lives **on the auth site only**, in Functions scope, secret where v1 marks it so, never team-shared: `ANTHROPIC_API_KEY`, `GITHUB_TOKEN`, `GITHUB_OWNER`/`REPO`/`BRANCH`, `CONSOLE_PASSWORD_HASH`, `SESSION_SECRET`, `JOB_INVOKE_SECRET`, `CLAUDE_DAILY_TOKEN_BUDGET`.
  - **`CONSOLE_PASSWORD_HASH` and `SESSION_SECRET` stay permanently.** `SESSION_SECRET` derives exactly two keys, `k_ip` and `k_pwv`; the cookie and CSRF keys retire.
  - The console password is **new**: ≥ 16 random characters, used nowhere else.
  - A new PAT and a new Anthropic key for the auth site are recommended.
  - The main site keeps only `OPEN_METEO_API_KEY` (if bought), plus the v1 console variables during the soak.
- **Never in Netlify:** any Supabase secret, the Google client secret, SMTP credentials (all in the Supabase dashboard only).

**Browser routes (auth site; V2-C5):**

| Route | Document | Notes |
|---|---|---|
| `/login`, `/signup` | `auth.html` | Email + password; Continue with Google; non-enumerating messages. `/signup` is live (R-31), with a generic closed state if the owner turns sign-ups off |
| `/auth/callback` | `auth.html` | Our PKCE leg; also the **Site URL** |
| `/auth/confirm`, `/auth/reset-password` | `auth.html` | `token_hash` + `verifyOtp` on a tap |
| `/account` | `auth.html` | Sign out; deletion by a `mailto:` request (never a Netlify form) |
| any other path | `auth.html` | Strip `#…`, then not found. Never a 3xx to another origin |
| `/console`, `/console/*` | `console.html` | Google sign-in, unlock, the app |
| `/console/callback` | `console.html` | Our PKCE leg for the console |

- **Auth copy (R-18, R-39):** in deny-listed `src/auth/copy.ts` (console text in `src/console/**`). The unlock and Approve copy says "your console password".
- **Public links (R-31):**
  - Plain absolute anchors to `AUTH_ORIGIN + "/login"` and `"/signup"`, labelled "Sign in" and "Create account".
  - They sit in a footer `nav` on home, the planner and About, and not in the booking wizard or Deposit received.
  - The footer labels live in proposable `src/content/copy.ts`; the origin comes from `site-origins.ts`.
- **Supabase URL configuration (R-22):**
  - Site URL = `https://<auth-host>/auth/callback`.
  - The redirect allow-list is exactly `https://<auth-host>/auth/callback`, `/auth/confirm`, `/auth/reset-password`, `/console/callback`.
  - `<main-host>` appears nowhere in Supabase. No wildcards; `localhost` only in the dev project.
  - The code always passes `redirectTo` and `emailRedirectTo` built from `AUTH_ORIGIN`.
  - Email templates use `{{ .RedirectTo }}` + `token_hash` + `type`, never `{{ .SiteURL }}` plus a path.
- **Google Cloud:** the authorized redirect URI is `https://<project-ref>.supabase.co/auth/v1/callback`. The client secret lives only in the Supabase dashboard.

### 5. Module boundaries

| Path | Owns | Rules | Proposable? |
|---|---|---|---|
| `src/content/supabase-config.ts` | Project URL, publishable key | Constants only; browser and functions; in `SERVER_RUNTIME_SOURCES` | **No** |
| `src/content/site-origins.ts` (**new**) | `MAIN_ORIGIN`, `AUTH_ORIGIN` | Constants only; the only file that may name `<auth-host>` (`RESTRICTED_HOSTS`) | **No** |
| `src/auth/client.ts` | `createMemoryClient(entry)` (replaces `createConsoleClient`/`createPublicClient`) | `persistSession: false` for both entries | **No** |
| `src/auth/oauth.ts` (**new**) | `startGoogleSignIn({ entry, next })`, `finishOAuthCallback(url, client, entry)` | The only file that may use `sessionStorage` | **No** |
| `src/auth/redirects.ts` | `safeNext(raw, origin, entry)`, `REDIRECT_PATHS` (the four R-22 URLs) | 100% tested | **No** |
| `src/auth/copy.ts`, `main.ts`, `pages/**`, `auth.css` | Public auth pages (an SPA) and their copy | `textContent` only for untrusted text; no MFA calls | **No** |
| `src/console/**` | Console UI: Google sign-in, **`view-callback.ts`** (new), **`view-unlock.ts`** (new), the Approve password sheet, the not-owner view, idle → `lock` + sign out, the origin and opener refusal, Bearer per call. **`view-mfa.ts` is removed** (never built) | May import `src/auth/**`; no email/password form | **No** |
| `console.html`, `auth.html` | The two auth-site entries | Import closure ⊆ `WRITE_DENY` ∪ npm packages; own CSS; built only into `dist-auth/` | **No** |
| `src/pages/console.ts` | v1 lazy loader | **Deleted** at cutover | – |
| `netlify/functions/_lib/auth-supabase.ts` | `verifyAccessToken`, `checkUserSession`, `readRole`, the JWKS cache | `jose` + `deps.fetch`; no supabase-js | **No** |
| `netlify/functions/_lib/auth-guard.ts` | `guardConsoleRequest` and the §4 order, incl. `checkSameOrigin` | Replaces `_lib/csrf.ts` and the session parts of `_lib/auth.ts` | **No** |
| `netlify/functions/_lib/auth-unlock.ts` (**replaces `auth-stepup.ts`**) | `hasOauthAmr`, `verifyConsolePassword`, `checkLockout`, `recordFailure`, `passwordVersion`, `writeUnlock`, `hasValidUnlock`, `deleteUnlock` | scrypt and the lockout move here from v1 `_lib/auth.ts` | **No** |
| `netlify/functions/console-unlock.mts`, `console-lock.mts` (**new**) | The two routes | Thin: guard → validate → `_lib` → respond | **No** |
| `netlify/functions/_lib/auth.ts`, `_lib/csrf.ts`, `console-login.mts`, `console-logout.mts` | v1 gate | **Deleted** at cutover (after moving scrypt and the lockout) | **No** |
| `supabase/migrations/0001_profiles.sql` | V2-C3, unchanged | The owner pastes reviewed SQL into the SQL editor | **No** |
| `src/main.ts`, `src/pages/**`, `src/components/**` (main site) | Booking site; footer links | Never import supabase-js, `src/auth/**` or `src/console/**` | Yes, as v1 (`console_surface` banner) |

**Path policy (V2-C7, R-40; Bastian owns the wording; enforced only when `_lib/paths.ts` changes in a human commit):**
- **`WRITE_DENY` gains:**
  - `src/auth/**`, `src/content/supabase-config.ts`, `src/content/site-origins.ts`;
  - `(console|auth).html` anywhere;
  - `public/(auth|login|signup|account)*`, `supabase/**`, the auth page modules;
  - nested `netlify.toml`, `_headers` and `_redirects`;
  - the auth site's config directory and ignore script (Nell names them in R-38);
  - any second Vite config (named `vite.config.*`).
- **`READ_DENY`** gains `_lib/*(supabase|stepup|unlock)*`. Server modules are named `_lib/auth-*.ts`.
- **`RESTRICTED_HOSTS`:** the Supabase host → `supabase-config.ts` only; `<auth-host>` → `site-origins.ts` only.
- **`SECRET_PATTERNS`** gain `sb_secret_` and JWT literals with `"role":"service_role"` or `"anon"`.
- **CSP guard, per site:** main `connect-src 'self'` only; auth `'self'` plus the exact Supabase host.

### 6. Limits check (D-005)

| Path | Added work | Limit | Fits? |
|---|---|---|---|
| Every console GET | Local verify (+ a JWKS fetch on a cold instance, ≤ 1 refetch / 60 s) + one role read + one strong Blobs read (unlock) | 60 s | Yes: small calls with 5 s timeouts |
| Every console POST | + one `/auth/v1/user` call | 60 s | Yes |
| Unlock | Guard 1–5 + lockout read + **one scrypt** + one Blobs write | 60 s | Yes: the same scrypt cost v1 pays on every login today |
| Approve | Guard 1–6 + lockout + **one scrypt**, before the GitHub reads and writes | 60 s | Yes: v1 already runs scrypt on its Approve step-up |
| Chat (SSE) | Guard once before streaming | 60 s, 20 MB | Yes; the Claude abort at 50 s is unchanged |
| `agent-job-background` | None | 15 min, 256 KB | Unchanged |
| `console-reaper` | Delete unlock records older than 8 h and expired lockout records, paged | 30 s | Yes, as today |
| Invocations | − `login`, − `logout`; + `unlock` (once per session), + `lock` | Free credits | About the same |
| **Builds** | **Two builds per push** to `main` (both sites), unless an ignore rule skips one; each Approve can cost two builds | Free credits | Within D-005 **only if R-38 confirms** a second site and its builds fit Free. Batching proposals matters more |

No new Netlify feature beyond a second site. Supabase has its own plan (Free).

### 7. Cutover (R-29)

1. **Build v2 off `main`** on a branch in a dev session. Nothing reaches production until step 4.
2. **Before the merge:**
   - The auth site exists, with its domain and env (R-28; Nell's checklist, V2-C11).
   - Supabase is set up per §8, and the owner is `super_admin` with sign-ups still **off** (R-32).
   - The real values of `supabase-config.ts` and `site-origins.ts` are committed.
   - The owner's real-project checks are signed off (build plan §6 item 9), including: Google sign-in on `/console` gives `amr` `oauth`; our PKCE leg's exchange works; unlock and Approve with the console password work.
3. `qa-engineer` GO and `security-expert` APPROVE on the v2 branch, with Invariant A (two-site form) proven.
4. **One merge to `main`** (fast-forward, never force) deploys both sites. The main site loses its console and redirects the auth paths; the auth site goes live. **No dual mode:** after the merge, no console code runs on the main site.
5. **The owner checks production:**
   - `<main-host>/console` → the auth host;
   - Google sign-in, unlock, chat, and Approve of a trivial docs proposal;
   - a non-owner test account gets the not-owner screen.
6. **Sign-ups on**, only after R-31's launch gates pass.
7. **14-day soak.** The main site keeps its v1 console env vars and its v1 Blobs store. Rollback = an Instant rollback of the **main site** to the last v1 deploy, plus stopping the auth site from publishing (Nell's step). The v1 console then works again at `<main-host>/console`.
8. **After the soak:**
   - Delete every console variable from the main site.
   - Revoke the old PAT and API key, if new ones were made.
   - Purge `auth/*` from the main site's store.
   - Disable the legacy `anon` and `service_role` keys, wait, then revoke the legacy JWT secret.
   - One cleanup commit removes the retired-name allowances.

   From then on, a rollback past the cutover gives a console that fails closed, never an open one.

### 8. Owner steps (dashboards; none of them puts a secret in our systems; R-32, R-33, V2-C10)

1. **Supabase projects:** production and dev on **Free** (two projects allowed, F31), in US East if offered (F9).
2. **Signing keys:** ES256, wait ≥ 20 minutes, rotate (F2, F2b).
3. **API keys:** copy only the project URL and the publishable key into `supabase-config.ts` through a human commit.
4. **Database:**
   - "Automatically expose new tables" off.
   - Run `0001_profiles.sql` once in the SQL editor.
   - Security Advisor clean.
5. **URL configuration (R-22):** Site URL `https://<auth-host>/auth/callback`; the four exact redirect URLs. `localhost` only in the dev project.
6. **Sessions:** JWT expiry **600 s**. The time-box, inactivity timeout and leaked-password check are Pro-only, so they are not used.
7. **Sign-up and sign-in:**
   - Confirm email **and** Confirm phone on.
   - Minimum password length 12.
   - Anonymous sign-ins off.
   - **MFA enrolment and verification off** for every factor type (*unverified* that it can be).
   - Secure email change on.
   - Manual identity linking off.
   - Security notification emails on, if Free offers them.
   - CAPTCHA off.
8. **Email:**
   - Custom SMTP **before sign-ups open** (R-31): a transactional provider on its own subdomain with SPF, DKIM and DMARC.
   - A send-only credential, kept only in the dashboard.
   - Click and open tracking off.
   - Never her personal Gmail or Workspace SMTP.
   - Templates use `{{ .RedirectTo }}` + `token_hash`, with Dawn's wording.
9. **Google provider:** a Web client; the authorized redirect URI is `https://<project-ref>.supabase.co/auth/v1/callback`. The client ID and secret go only into the Supabase dashboard.
10. **First super_admin (R-32):**
    1. With sign-ups **off**, add her user in the dashboard (auto-confirmed) with her Google address. The trigger gives it `user`.
    2. In the SQL editor: `update public.profiles set role = 'super_admin' where id = (select id from auth.users where email = 'owner@example.com');` with her real address. This is the only way to grant or remove the role.
    3. At the cutover, she signs in with Google on `/console`, which links to that user. If linking fails while sign-ups are off (*unverified*), she opens sign-ups for that minute only.
    4. Only then do sign-ups go on.
11. **Netlify auth site** (Nell's checklist): created from this repo, with its domain, its env (R-28), Forms detection off, and deploy previews and branch deploys off.
12. **2FA:**
    - The Supabase organization and the Netlify account.
    - Her Google account: 2-Step Verification, passkey preferred. It is now the console's first factor.
    - Her email account and the SMTP provider account.
13. **The console password:** a new one, ≥ 16 random characters from a password manager, used nowhere else. Hash it with `scripts/hash-password.mjs` and set it on the auth site.
14. **After the soak:** §7 step 8.

## Consequences

- **+** The owner gets accounts, Google sign-in and roles with **no server of ours and no secret key anywhere**: the only Supabase values we hold are public by design (F10), in one reviewed file.
- **+** Role changes take effect on the **next request**. Admin actions stay in the dashboard, behind the owner's own 2FA.
- **+** Invariant A, two-site form, **closes ADR-008 residual risk 1 for the console and the sign-in pages**. No proposable code runs on the origin where tokens and the console password exist. Sessions are never stored or broadcast.
- **+** A Supabase session alone, whether minted, stolen or phished, can't use the console: the unlock needs the console password and binds to one `session_id`. Every Approve proves the password again.
- **+** After the soak, the main site holds **no console secret**, so ADR-008's residual H-1 (the build may see every variable) shrinks to the forecast key on the main site. The auth site's build runs only deny-listed scripts.
- **+** The booking site doesn't depend on Supabase. An outage or a paused project stops only the console and client sign-in, and the runbook can tell it apart (`auth_unavailable` vs `upstream_error`).
- **−** **Lock-out risks for the owner:**
  - a Supabase outage or a paused Free project (F15);
  - a lost Google account;
  - a forgotten console password (reset by a new hash and a redeploy);
  - a mistaken role edit.

  Break-glass: during the soak, Instant rollback to v1. After it, fix in the dashboards. GitHub web edits always work.
- **−** **The console password is a single knowledge factor** on top of Google, and a fake prompt on a main-site page could phish it. The separate origin and a host-scoped password manager reduce this, and the owner's habit does the rest.
- **−** **A second Netlify site:**
  - two builds per push, unless ignored, against Free credits;
  - a second domain, env and Blobs store;
  - deny-listed config and ignore scripts;
  - `guard:dist` per output.

  All of it depends on R-38.
- **−** **Memory-only sessions:** a reload means signing in again, on the console (Google, then the unlock) and for clients (owner §6.1: OK for now; revisit when accounts gain a client feature).
- **−** **Our own PKCE leg** is new deny-listed security code that rests on a token call seen only in source (F33). It is pinned and re-tested on every supabase-js bump; stock PKCE is the fallback.
- **−** **Sign-ups on** from day one:
  - Supabase is a processor for every client account, with privacy-notice, deletion (by hand, in the dashboard) and retention duties;
  - custom SMTP is needed first;
  - the per-project email limit can be drained (W-6);
  - bot accounts can't get past `role_required`, but each of their console requests costs REST calls.
- **−** On Free, there are no Supabase time-box or inactivity limits, and refresh tokens don't expire. The server's 8 h limit, the 8 h unlock and the 30 min UI idle sign-out compensate. There is no server-side idle timeout.
- **−** A revoked session can still read console GET routes until its JWT expires (at most 10 minutes), if it was unlocked.
- **−** A role revoked during a job doesn't stop that job; it stops its Approve.
- **−** The SQL in the repo and the SQL in the project can drift. The migration file is the source of truth, and the owner's smoke check covers the live project.
- **−** Contract 2.0.0 is a major bump: the browser, the functions, the tests and the guards' pinned copies change together in the cutover commit.

## Alternatives considered

| Option | Why not |
|---|---|
| Keep only the v1 password gate | Doesn't give the owner accounts, Google sign-in or roles |
| **TOTP for the console (the Wave B design, R-3/R-5)** | The owner declined TOTP (§6 answer 4). Without `aal2`, the same-origin design breaks (W-1) |
| **Same-origin B+ without TOTP** (`console.html` and `auth.html` on the main site) | Any proposable page can mint an owner session silently (F22, F27, F28) or listen for one. The owner chose option D |
| **D alone** (a second origin, but persisted sessions and no unlock) | One project = one token valid everywhere. A minted or broadcast session is still a console credential. The unlock is the third layer |
| **X2:** a second Supabase project for the console | Uses the second free project slot, which the dev project needs (F31). Two hosts, two configs, more pausing |
| **X3:** keep persisted sessions and rely on owner habit | One slip leaks a console credential. It breaks Invariant A |
| Site URL on an unserved subdomain, console on the main origin | DNS and dashboard behaviour *unverified*, a subdomain-takeover risk, and the console document still shares an origin with proposable code |
| **S0:** no step-up on Approve | A stolen, unlocked session could approve. Every Approve is a production deploy |
| **S1:** a fresh re-sign-in `amr` (≤ 300 s, single-use) | With Google, the re-sign-in can be minted silently (F28, F29), and the JWT has no Google `auth_time`. With a password, a phished password gives unlimited step-ups |
| **S2:** a separate approve password (v1 fallback (b)) | **Chosen in extended form:** the console password unlocks each session *and* is typed on every Approve (R-25, R-26) |
| **S3 / passkeys** (WebAuthn as a console factor) | Non-TOTP MFA is Supabase's paid Advanced MFA add-on, not on Free. It is also MFA, which the owner declined |
| **Email one-time code on every Approve** | Her inbox is probably the same Google account, so it adds nothing against a Google compromise. The project-wide email quota can be drained (W-6). Any `otp` session from a confirm or reset would satisfy it (N-9). Slow |
| **Google re-auth** (`prompt=login`, `max_age`) | `login` isn't a Google `prompt` value (F29), `max_age` is unverified, the JWT has no Google `auth_time`, and the caller controls the authorize URL (W-4) |
| `reauthenticate()` nonce | It gates only a password change in `PUT /user`; no claim records it, so our functions can't see it (W-3) |
| **Stock supabase-js PKCE** | Needs `persistSession: true` to survive the redirect, which stores and broadcasts the session, against the owner's memory-only choice. **Kept as the fallback** if our leg fails the real-project check (acceptable on the auth origin under R-21) |
| **P2:** a one-shot "leg client" with a random `storageKey` | Relies on library internals (the broadcast channel name, verifier keys) |
| `persistSession: true` with a custom memory `storage` adapter | Still broadcasts the whole session (F7c, N-1) |
| `localStorage` (the default) | Any same-origin script reads a long-lived refresh token |
| Backend-for-frontend with `HttpOnly` cookies | Several new security-critical functions, passwords through our functions, CSRF and session riding stay |
| Console email + password sign-in | A phished Supabase password would mint console-capable sessions. Google-only plus the `oauth` check at unlock removes that path (R-24, R-25) |
| CAPTCHA at launch | A third-party script on the auth origin breaks "only our code there" (R-21), plus WCAG 3.3.8 cost. Later, only with a Bastian ruling (R-31) |
| One site-wide CSP with the Supabase host | The main site never talks to Supabase, so it keeps the v1 CSP. One CSP per site (R-13 as amended) |
| `getClaims` on the server | Checks only signature and `exp`; silently calls the Auth server (F1, F20) |
| `jose` `createRemoteJWKSet` | Its own fetch: tests can't inject the JWKS, and the refetch cap isn't ours |
| Hand-written ES256 verification | Supabase advises a vetted library (F2c) |
| Supabase secret key in a function | A build-visible secret that bypasses RLS (F10) |
| Custom Access Token hook, or a JS role cache | A role change would wait for the next token (F8) or the cache |
| A `GET /api/console/me` route | `GET /api/console/agents` already tells every state apart (R-7) |
| Store the user's bearer token with the job | A credential at rest in Blobs; the Approve re-check is enough |
| `SUPABASE_*` / `VITE_SUPABASE_*` env vars | Invisible in the repo, unpinnable by the guards (R-1) |
| Site URL = an origin's `/` | Any path on that host is a valid redirect (F22), so the fallback must land in reviewed code |
| `handle_new_user()` in `public` | Exposed through the Data API; it lives in `private` (R-12) |
| Supabase Edge Functions; Supabase CLI migrations from CI | Code on another platform (against amended D-001); a Supabase access token in CI |

## Follow-ups (routed by the orchestrator; build waves in `docs/plans/v2-auth-build-plan.md` §4, after A1 is committed and R-38 passes)

- **Owner:** commit D-009 amendment A1 (human commit; `docs/decisions.md` is deny-listed). Answer plan §7.5.
- `netlify-engineer` (R-38, before Wave 1): verify the two-site items in plan §7.4. Wave 1: the main `netlify.toml`, the auth site's config and ignore scripts.
- `frontend-engineer` (Wave 0, 2): pins, the two-output Vite config, the entries, the auth SPA, the footer links, deleting `src/pages/console.ts`.
- `supabase-auth-engineer` (Wave 1): `0001_profiles.sql` and its RLS tests, both constants files, `client.ts`, `oauth.ts`, `redirects.ts`, `_lib/auth-supabase.ts`, the setup checklist, and re-checking §7.6 facts against the pinned version.
- `agent-console-engineer` (Wave 1 part A, Wave 2 part B): `_lib/auth-guard.ts`, `_lib/auth-unlock.ts`, `errors.ts`, `blobs.ts`, `paths.ts`; then the handlers, `console-unlock.mts`, `console-lock.mts`, `actorId`, the reaper and the console UI; delete the v1 routes and modules.
- `software-architect` (Wave 1): `src/lib/contracts.ts` and `docs/api.md` 2.0.0. (Wave 5): this ADR's status, ADR-008's decision 0 row, `docs/api.md` final.
- `mobile-pwa-expert` (Wave 1): `src/sw.ts` per V2-C6 (main site).
- `ui-designer-apple-liquid-glass`, `photography-domain-expert` (Wave 1): `auth.css`, `console.css`, `src/auth/copy.ts`, the footer labels and the privacy section.
- `qa-engineer` (Waves 1, 3, 4): the V2-C7 guards per output with "bites" tests, the route × actor matrix, two-origin E2E with the isolation instrumentation, GO / NO-GO.
- `security-expert` (Waves 2, 4, 5): the enforced deny block, `docs/security-review-v2.md`, the runbook.

### ADR-008 changes

ADR-008's "Related: ADR-009 / D-009" line was rewritten in Wave D2 (2026-12-01). The console row now names the console-password unlock, the two-site placement, `guard:dist` per output and the smaller residual H-1. ADR-008's status didn't change. The pinned guard list is V2-C7.

## Sources

**Read 2026-12-01: official pages,** from saved copies (supabase.com did not resolve from these sessions):
- https://supabase.com/docs/reference/javascript/auth-getclaims
- https://supabase.com/docs/guides/auth/signing-keys
- https://supabase.com/docs/guides/auth/jwts
- https://supabase.com/docs/guides/auth/sessions
- https://supabase.com/docs/reference/javascript/auth-signout
- https://supabase.com/docs/reference/javascript/initializing
- https://supabase.com/docs/guides/api/api-keys
- https://supabase.com/docs/guides/auth/redirect-urls
- https://supabase.com/docs/guides/database/postgres/custom-claims-and-role-based-access-control-rbac
- https://supabase.com/docs/guides/auth/auth-smtp
- https://supabase.com/docs/guides/auth/rate-limits
- https://supabase.com/docs/guides/platform/billing-on-supabase
- https://supabase.com/docs/guides/platform/free-project-pausing
- https://supabase.com/docs/guides/auth/auth-mfa/totp
- https://supabase.com/docs/guides/auth/password-security
- https://supabase.com/docs/guides/auth/auth-email-templates
- https://supabase.com/docs/reference/javascript/auth-signup
- https://developers.google.com/identity/protocols/oauth2/web-server

**Docs source on GitHub:** https://github.com/supabase/supabase/blob/master/apps/docs/content/guides/auth/jwt-fields.mdx

**Wave D (2026-12-01), as read by Bastian:** https://supabase.com/docs/guides/auth/auth-captcha · https://supabase.com/docs/guides/auth/auth-mfa (*not in the saved set I could open*).

**Library and server source, not docs (read 2026-12-01):**
- `@supabase/auth-js` 2.120.0: `src/GoTrueClient.ts`, `src/lib/helpers.ts`, `src/lib/error-codes.ts`.
- The Supabase Auth server, https://github.com/supabase/auth: `internal/api/` (`pkce.go`, `external.go`, `token.go`, `verify.go`, `user.go`) and `internal/tokens/service.go`. These were read by Jana and Bastian in Wave D (plan §7). *Unverified:* that the hosted service runs this exact code.

***Unverified:*** https://supabase.com/docs/guides/platform/regions is not reachable from this session. RFC 9110 §10.2.2 is too: rfc-editor.org, httpwg.org and datatracker.ietf.org are not reachable from this session.

**Netlify limits:** https://docs.netlify.com/build/functions/configuration/ · https://docs.netlify.com/build/functions/background-functions/ (read 2026-11-30; `knowledge/software-architect/docs/netlify-platform-constraints.md`). Two-site facts: Nell's `knowledge/netlify-engineer/docs/two-sites-one-repo.md` (Wave D2, R-38).
