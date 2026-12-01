# Threat model: Supabase Auth for the Agent Console (v2)

Author: Bastian (`security-expert`) · 2026-12-01 · **Planned (D-009, not built).** Nothing here is in the app yet. The v1 console password gate (`docs/04` §5.3, `netlify/functions/_lib/auth.ts`) stays the live control until v2 passes QA and security and a human cutover commit switches over (R-15: no dual mode, 14-day soak).

Inputs: `docs/plans/supabase-auth-plan.md` §1–§2, `docs/security-review-v1.md` (M-1, M-2, H-3), `docs/adr/008-build-as-gate.md` (decisions 0, 8, 9; residual risk 1), `netlify/functions/_lib/{auth,csrf,paths}.ts`, and the Wave A reports from Nell (A4), Wren (A5), Dawn (A6), Kit (A8), Tess (A9) and Quinn's A7 points as relayed by the orchestrator. Sources are listed at the end. **Every Supabase behaviour below that is marked "(verified)" was read in Supabase's own docs or in the source of `@supabase/auth-js` 2.120.0 or the Supabase Auth server, on 2026-12-01.** Anything else is marked *Unverified*.

**Rulings in this file:** Q1 (with Eero), Q4, Q5, Q6, Q7, Q11, Q12, Q13 and Q15 in §5. The deny-list, secret patterns and host pins for the v2 build plan are in §6. Which v1 controls stay is in §7. New findings are in §4.

**Wave B2 update (2026-12-01).** This file now follows the orchestrator's rulings in `docs/plans/supabase-auth-plan.md` §5 (R-1…R-18) and the pinned contracts in `docs/plans/v2-auth-build-plan.md` §3 (V2-C1…C10). If anything here still disagrees with them, **the contracts win** and this file is the one to fix. The B2 changes:
- R-3: the console has no Google sign-in and no PKCE helper, and no MFA call runs outside `console.html`.
- R-1: no `SUPABASE_*` env vars.
- R-4: module names.
- R-5: the step-up key and the Approve order.
- R-8: the error codes.
- R-9: the Site URL.
- R-13: one site-wide CSP.
- §4 adds new findings N-5 to N-7.

---

## 1. What we protect and from whom

| Asset | Why it matters | Where it lives (v2) |
|---|---|---|
| **The Approve action** | One Approve is a production deploy to `main` (D-004). It is the crown jewel | `POST /api/console/proposals/:id/approve` |
| The owner's Supabase **refresh token** | Long-lived. Supabase refresh tokens "never expire but can only be used once" (verified, sessions guide). On Free, sessions last until sign-out (time-box and inactivity limits are Pro features, verified) | Browser memory on `/console` only (§5 Q1) |
| The owner's **access token** (JWT) | Bearer credential for every console route until it expires | Browser memory; `Authorization` header |
| The **role** (`profiles.role = 'super_admin'`) | Decides who may use the console | Supabase Postgres, under RLS |
| The owner's **password and TOTP secret** | First and second factor | Typed only on `/console`; the TOTP seed lives in Supabase and her authenticator app |
| **Account data** (email, Google name and picture URL, sign-in times) | New personal data under D-009 | Supabase Auth (`auth.users`, `auth.identities`) only |
| **Booking data** | Unchanged: client PII | **Only** Netlify Forms (D-002). Never Supabase |
| The project's **secret key** (`sb_secret_…`) and the legacy `service_role` key | Bypass RLS, full data access (verified, API keys guide) | **Nowhere in our system.** Only the Supabase dashboard |

**Attackers.** (1) A **fooled agent or a malicious proposal** that the owner approves without spotting the harmful line: it can edit any allow-listed file, including public pages on the same origin as the console (the M-1 class). (2) An **internet attacker** with the public site, the publishable key and the Supabase API. (3) A **phisher** with look-alike pages. (4) Someone holding the owner's **unlocked phone or laptop**. (5) A **compromised dependency** (`@supabase/supabase-js` itself, LLM03).

## 2. Trust boundaries (planned)

```
Owner's browser ── /console (console.html: deny-listed code only; session in MEMORY) ──┬─ fetch → https://<project-ref>.supabase.co/auth/v1
                                                                                        │    (email + password sign-in, refresh, MFA enrol/challenge/verify; NO Google, NO redirect)
                                                                                        └─ fetch /api/console/* with Authorization: Bearer <access token>
Public auth pages /login /signup /auth/* /account (auth.html: deny-listed code only; sessionStorage, PKCE)
                 ──┬─ fetch → <ref>.supabase.co/auth/v1   (sign-in, sign-up, reset, verifyOtp; NO MFA calls → aal1 only)
                   └─ navigate → <ref>.supabase.co/auth/v1/authorize → Google → <ref>.supabase.co/auth/v1/callback → /auth/callback
Public pages (index.html: proposal-editable code) ── same origin as both, NO token, NO Supabase client, no Log in / Sign up link
Netlify Functions /api/console/* ── JWKS (jose, cached ≤ 10 min) + GET /rest/v1/profiles?select=role as the user (publishable key + the user's JWT)
                                    [+ GET /auth/v1/user on every POST route]
Supabase dashboard (owner only, its own 2FA) ── role changes, user deletion, factor removal, settings
```

The new boundary that matters most is `/console` versus everything else: **public pages, the public auth pages and the console share an origin**, so everything same-origin (storage, `BroadcastChannel`, window handles, the service worker) is a path from proposal-editable code to the owner's tokens unless §5 Q1's controls close it. The `auth.html` sessions **are** reachable from same-origin code (sessionStorage, and supabase-js broadcasts them, F2). That is accepted only because they are `aal1`, which the console refuses (R-3).

## 3. Facts that shaped the rulings (all verified unless marked)

| # | Fact | Consequence |
|---|---|---|
| F1 | supabase-js 2.120.0 defaults: `persistSession: true`, storage = `localStorage`, **`flowType: 'implicit'`**, `detectSessionInUrl: true` (`supabase-js/src/lib/constants.ts`, `auth-js/src/GoTrueClient.ts`) | We must set `flowType: "pkce"` explicitly, or tokens arrive in the URL fragment. The default storage is readable by every same-origin script |
| F2 | With `persistSession: true` in a browser, auth-js opens a **`BroadcastChannel` named after the storage key** and posts `{ event, session }`, the **full session including the refresh token**, on sign-in and refresh (`GoTrueClient.ts` ~l. 535–560 and l. 5257) | Any same-origin page can `new BroadcastChannel("<storageKey>")` and receive the owner's tokens. The key is predictable (default `sb-<ref>-auth-token`; any custom key ships in public JS). **Moving the session to "memory" storage while `persistSession` stays true does not close this** |
| F3 | With `persistSession: false`, auth-js uses memory storage and **ignores a custom `storage`** (`GoTrueClient.ts` l. 517–534). The PKCE code verifier then lives in memory and is lost across the OAuth redirect | "In-memory session + verifier in `sessionStorage`" (plan Q1 B) can't be configured with the `storage` option alone. **Resolved by R-3:** the console has no redirect leg (email + password + TOTP, no Google), so it uses `persistSession: false` and needs no PKCE verifier and no PKCE helper. PKCE runs only on `auth.html` |
| F4 | `auth.getClaims(jwt)` (auth-js 2.120.0) checks the **signature and `exp` only**. It does not check `iss`, `aud`, `role` or `is_anonymous`. For `HS*` or a missing `kid` it falls back to `getUser()` (a server call). The JWKS comes from `<SUPABASE_URL>/auth/v1/.well-known/jwks.json` and is cached 10 min in memory | Our verifier adds the claim checks itself. **R-2:** the server uses `jose` with our own checks, never `getClaims` and never supabase-js. The JWKS endpoint is also cached 10 min at Supabase's edge; "don't cache longer" (JWTs guide) |
| F5 | `GET /auth/v1/user` (`getUser`) returns 403 when the `sub` user was deleted, or when the `session_id` session no longer exists, i.e. **after sign-out** (`supabase/auth` `internal/api/auth.go` `maybeLoadUserOrSession`). Rows of time-boxed or idle sessions may remain (sessions guide) | `getUser` is a real revocation check for sign-out and user deletion, not for time limits, so it runs on every POST route (R-2). We enforce time limits ourselves from `amr` (F6) |
| F6 | `amr` entries carry a `timestamp` = `mfa_amr_claims.updated_at`, and a new TOTP verify **updates** the `totp` entry's timestamp (`internal/models/amr.go` `AddClaimToSession` `ON CONFLICT … DO UPDATE SET updated_at`; `sessions.go` `CalculateAALAndAMR`). Refreshing doesn't change them | The server can enforce an 8 h absolute session limit (oldest `amr` timestamp) and a fresh step-up (newest `totp` timestamp) on **any plan**, statelessly |
| F6b | `aal2` is set by **any** of the methods `totp`, `mfa/phone`, `mfa/webauthn` or `mfa/recovery_code` (`internal/models/amr.go` `IsAAL2Claim`, master, read 2026-12-01). The method string for TOTP is `totp` (`factor.go` `String()`). No `mfa/totp` value exists in that source | `aal2` alone doesn't prove a TOTP. The Approve step-up must look at the method, not the level: only `totp` (and the defensive alias `mfa/totp`, R-5) counts. *Unverified: whether the hosted project offers recovery codes, phone or WebAuthn factors today; we enable only TOTP (V2-C10)* |
| F7 | With MFA enrolled, an **aal1 session can't** change email or password (`user.go` l. 106), enrol a new factor (`mfa.go` l. 130) or unenroll a verified one (`mfa.go` l. 1073). A successful TOTP verify invalidates the user's sessions below aal2 (`mfa.go` l. 732) | A stolen aal1 session (password-only, Google-only, or a password-recovery link) can't take over a TOTP-protected account or remove its second factor |
| F8 | The Auth server accepts any `redirect_to` whose **scheme, host and port match the Site URL, whatever the path**, then the allow-list, then falls back to the **Site URL** (`internal/utilities/request.go` `GetReferrer`, `IsRedirectURLValid`) | "Exact paths" in the redirect allow-list do **not** narrow redirects on our own origin. Proposal-editable code on our origin can always start its own OAuth flow back to itself. The controls are aal2 + PKCE + isolation, not redirect config (§4 N-3). R-9: the Site URL is `https://<production-domain>/auth/callback`, so the fallback lands in deny-listed code |
| F9 | Secret keys bypass RLS (`service_role` has `BYPASSRLS`). A secret key "doesn't work in a browser": Supabase matches the `User-Agent` and returns 401. The publishable key maps to `anon` (signed out) or `authenticated` (signed in) | We hold no secret key at all, so admin actions (role grant, user deletion, factor removal) happen only in the dashboard |
| F10 | On existing projects, **new objects in `public` get grants for `anon` and `authenticated` by default**, and new functions are executable by `PUBLIC`. The dashboard has "Automatically expose new tables" to turn the table grants off (Securing your API) | A forgotten table or `security definer` function in `public` is reachable with the publishable key. §5 Q4 control 7 |
| F11 | Auth rate limits (per IP, token bucket): sign-in, password and refresh grants on `/auth/v1/token` **150 per 5 min, burst 30**; sign-ups and `/recover` 30 per 5 min; MFA challenge and verify **15 per minute, burst 30, not customizable**; built-in SMTP **2 emails per hour**, only to the project's team members (rate-limit table, `packages/shared-data/config.ts`, SMTP guide) | Our function `rateLimit` no longer guards the password. Brute force is bounded by Supabase's limits and made pointless by aal2 (§5 Q11) |
| F12 | Free projects **pause** after low activity over 7 days (warning email about a week before); restore from the dashboard within 1 year. Paid projects don't pause (pausing guide) | Owner lockout of the console (§4 T-12); owner question Q2 |
| F13 | `signUp` for an existing confirmed email returns an obfuscated user **only when both "Confirm email" and "Confirm phone" are enabled** (even with the phone provider off); otherwise it returns `User already registered`. `resetPasswordForEmail` never reveals whether the account exists (JS reference `signUp`; passwords guide) | A dashboard setting the owner must set if sign-ups are ever on (§4 T-6) |
| F14 | TOTP MFA "is free to use and is enabled on all Supabase projects by default"; codes are valid for one 30 s interval with one interval of skew (TOTP guide). Leaked-password protection is **Pro and above** (password security guide) | Q5 (a) works on Free. Q11 password hygiene can't rely on HIBP on Free |
| F15 | `signOut()` defaults to scope `global`: all the user's sessions are invalidated on the server (JS reference `signOut`; `logout.go`) | Logout ends stolen refresh tokens too |
| F16 | Supabase says HttpOnly-cookie storage is possible "only for apps that use the traditional server-only web app approach"; the JS libraries give "only limited support" (sessions guide) | Weighs against plan Q1 option C |
| F17 | `user_metadata` / `raw_user_meta_data` is editable by the signed-in user and must never be used in RLS or authorization (managing user data guide; RLS guide). The dashboard's SQL runs as `postgres` (roles guide) | §5 Q4 |

---

## 4. Threats and controls

Each row: threat → planned control → residual. STRIDE letter in brackets. "N-x" marks a new finding of this review; "T-x" a threat the plan listed.

### T-1 Stolen access or refresh token through same-origin code [S, I, E]

The M-1 residual gets **worse** under D-009: in v1 the session cookie was `HttpOnly`, so same-origin script could *use* the session while the owner was logged in but never *carry it away*. With supabase-js defaults (F1, F2), any proposal-editable script on any public page reads `localStorage` or listens on the `BroadcastChannel` and sends the **refresh token** off-site by top-level navigation (CSP doesn't restrict navigation). On Free the session never times out (F12-adjacent, sessions guide), so the thief keeps the console until the owner signs out globally.

Vectors and controls (all required, §5 Q1):

| Vector | Control | Test (build) |
|---|---|---|
| `localStorage` / `IndexedDB` / cookies / `sessionStorage` on `/console` | Console client `persistSession: false` (V2-C5): the session is kept in memory only and **nothing** auth-related is persisted. There is no OAuth round trip on the console, so there is no PKCE verifier either (R-3) | Instrument `Storage.prototype.setItem`, `IDBObjectStore.put` and the `document.cookie` setter during console sign-in, MFA, refresh and sign-out; no value may contain the access or refresh token |
| **`BroadcastChannel` (N-1, F2)** | The console client never posts session data on a `BroadcastChannel` (`persistSession: false`). The `auth.html` client does broadcast (it needs `persistSession: true` for the PKCE leg); those sessions are `aal1` and treated as exposed | Wrap `BroadcastChannel.prototype.postMessage` before the client loads; assert zero posts carrying a token through console sign-in, MFA verify, refresh and sign-out. A listener on a public page receives nothing during any of them. Re-run on every supabase-js upgrade (pinned exactly) |
| **An `aal2` session on a broadcasting page (N-5)** | **No MFA challenge or verify ever runs outside `console.html`** (R-3). V2-C5 goes further: `auth.html` makes no MFA call at all. The reason: an MFA verify on `auth.html`, for example to finish a TOTP user's password reset, would produce an `aal2` session with a **fresh `totp` timestamp** on a page whose client broadcasts it. Same-origin code would then hold a token that passes the console's `aal2` check **and** the Approve step-up freshness check | Unit and guard: no `mfa.` call in the closure of `src/auth/main.ts`. E2E: the `BroadcastChannel` listener above also runs on `/login` and `/auth/reset-password` and never sees `aal2`. The reset path for a TOTP user is ruled in Wave 4 (V2 plan §6 item 7) |
| Proposal-editable module loaded on `/console` (M-1) | `console.html` entry that imports only deny-listed code (ADR-008 v1.1 item becomes a **v2 prerequisite**) plus a guard that walks its import closure (like `server-runtime-denied`). The same rule covers `auth.html` | `guard:src` isolation rule (V2-C7): the closure of `src/console/main.ts` and `src/auth/main.ts` ⊆ `WRITE_DENY` ∪ npm packages; `guard:dist` rule that the Supabase host and `sb_publishable_` appear only in chunks reachable from `console.html` or `auth.html` |
| A public page opens `/console` with `window.open()` and scripts into it (Quinn's point) | (1) The console **refuses to start when `window.opener !== null`** (R-3, V2-C5). (2) `Cross-Origin-Opener-Policy: same-origin` on `/console`, `/console/*`, `/auth/*`, `/login`, `/signup` and `/account*` (R-13, V2-C6). Public pages keep the default (`unsafe-none`); the COOP mismatch puts the console in a new browsing-context group and severs the handle. `frame-ancestors 'none'` already stops same-origin iframes. Console links to public pages use `rel="noopener"` | E2E: from a public page, `const w = window.open("/console")`; after load, `w.closed === true` (or access throws), and the console shows its refusal state if it ever sees an opener. *Unverified: browser COOP semantics (MDN and the HTML spec weren't reachable); the test is the proof.* **Residual:** a browser without COOP support, or a later human commit that gives public pages the same COOP value, reopens it. The opener refusal still holds then |
| Service worker | `src/sw.ts` is deny-listed. V2-C6 rules: network-only for `/console*`, `/auth/*`, `/login`, `/signup`, `/account*`; bypass any same-origin GET carrying `code`, `token_hash`, `access_token`, `refresh_token`, `error`, `error_code` or `error_description`; never precache `console.html` or `auth.html` chunks; cross-origin already bypassed | Kit's SW routing tests |
| Implicit-flow tokens in the URL fragment (`auth.html`) | `flowType: "pkce"` on the public client (F1); the code and `token_hash` are removed from the address bar (`history.replaceState`) after the exchange. The console has no URL-borne credential (`detectSessionInUrl: false`) | Unit: the client options exactly as V2-C5; E2E: no `#access_token` ever, and no `code=` left in `location` after sign-in |

**Damage limits if one control fails:** a stolen console token is usable for ≤ 8 h of console use (server-side absolute limit, Q12), the access token lives ≤ 10 min, and **Approve still needs a fresh, single-use TOTP** (Q5), which no token can produce. A stolen `auth.html` session is `aal1`, which every console route refuses (403 `mfa_required`).

### T-2 Role escalation [E]

| Vector | Control (§5 Q4) |
|---|---|
| An `UPDATE` policy, or a table-level `UPDATE` grant left in place | No write policies; `revoke all on public.profiles from anon, authenticated`; then `grant select on public.profiles to authenticated` only. Revoking a *column* privilege leaves a table-level one in force (column-level security guide), so revoke at table level |
| A trigger bypass | `before insert or update` trigger (`security invoker`) raises unless `current_user = 'postgres'` when `role` differs from `'user'` on insert or changes on update; `id` is immutable |
| `raw_user_meta_data` at sign-up (`{"role":"super_admin"}`) | `handle_new_user()` inserts the literal `'user'` and never reads `raw_user_meta_data` or `raw_app_meta_data` |
| Authorizing on `user_metadata` or the JWT `role` claim | Forbidden. The JWT `role` is the Postgres role (`authenticated`), not the app role (F17, JWT fields) |
| A `security definer` function that writes `profiles` | It would run as `postgres` and pass the trigger. Only `handle_new_user()` may be `security definer` and touch `profiles`; it lives in a non-exposed schema (`private`), `set search_path = ''`, `revoke execute … from public, anon, authenticated`. Migration lint fails on any other `security definer` function that names `profiles` |
| New objects auto-exposed (F10) | Owner turns off "Automatically expose new tables"; migrations revoke default privileges in `public`; Security Advisor clean before launch |
| Anonymous sign-ins (role `authenticated`, `is_anonymous: true`) | Off in the dashboard; the verifier rejects `is_anonymous === true` |
| A view over `profiles` | None planned; any future view must be `security_invoker` (RLS guide: views bypass RLS by default) |

Proof: Mira's/Jana's `knowledge/supabase-auth-engineer/examples/02-profiles-rls.mjs` with a negative control (plan §3.2 A1 step 5).

### T-3 Token forgery or confusion [S]

Verifier rules for every `/api/console/*` request (R-2 and V2-C1 steps 2–3b are the contract; this is my review of it). The implementation is `netlify/functions/_lib/auth-supabase.ts` (R-4): `jose`, pinned exactly, plus our own checks. **No `getClaims` and no supabase-js on the server.**

- **Bearer shape (step 2, 401 `unauthorized`):** `Authorization: Bearer <jwt>` only. Never a token from a query string, body or cookie. Exactly one header, three base64url segments, ≤ 4 KB. The header `alg` must be **`ES256`** and `kid` present, checked **before any fetch**. Reject `none`, every `HS*`, RS256 and anything else. **Never** call `getUser` as an `HS256` fallback: an `HS*` token is a 401, so there is no downgrade path.
- **JWKS:** fetched with the injected `deps.fetch`, only from the host in `src/content/supabase-config.ts` (R-1), into a module-wide cache for ≤ 10 min. An unknown `kid` triggers **at most one refetch per 60 s** (R-2), then 401. Timeout 5 s. Unreachable or 5xx: **fail closed**, 503 `auth_unavailable` (R-8), never "allow".
- **Verify (step 3, 401 `unauthorized`):** `jwtVerify(token, createLocalJWKSet(jwks), { algorithms: ["ES256"], issuer: "<SUPABASE_URL>/auth/v1", audience: "authenticated", clockTolerance: 30 })`, with `SUPABASE_URL` imported from the config file. Then `role === "authenticated"`, `sub` a UUID, `session_id` present, `is_anonymous !== true`.
- **N-6 (new, verified in `jose` 6.2.19 `lib/jwt_claims_set.js` l. 88–101):** `jose` rejects an `iat` in the future **only when `maxTokenAge` is set**, and checks `exp` only **when it is present**. V2-C1 as pinned sets neither, but V2 plan §6 item 1 expects "`iat` in the future" to be rejected. Required, so the test can pass: pass `requiredClaims: ["exp", "iat", "sub", "session_id"]` and add the post-check `iat ≤ now + 30 s` (or set `maxTokenAge` to the JWT expiry plus the tolerance). I also recommend checking that `session_id` is a UUID (it goes into the step-up hash, so this is consistency, not injection). Asked of the orchestrator to pin in V2-C1.
- **8 h absolute (step 3b, 401 `session_expired`):** `now − min(amr[].timestamp) ≤ 8 h`. An `amr` that isn't a non-empty array of `{ method, timestamp }` fails closed here too (401), not only at the step-up.
- **Order after verify (R-8, V2-C1):** `GET /auth/v1/user` on every POST route (401 `unauthorized`) → role read (403 `role_required`) → `aal2` (403 `mfa_required`) → handler. A 401 wins over a 403; every 401 carries `WWW-Authenticate: Bearer`.
- Owner step: after the switch to asymmetric keys, revoke the legacy JWT secret (which also requires disabling the legacy `anon` and `service_role` keys, verified in the signing keys guide), waiting at least the JWT expiry plus 15 min. Per R-15 this happens after the 14-day soak.

### T-4 Open redirect in the callback or `next` [S, I]

- `next` accepts only a same-origin **relative path**: starts with a single `/`, not `//` or `/\`, no scheme, no `%2f`/`%5c` encodings, no control characters; parsed with `new URL(next, origin)` and the result's origin must equal ours. Plan §3.2 A1 example 03 is the test.
- The console has no redirect flow at all (R-3), so no `next` reaches it. `next` is checked by `src/auth/redirects.ts` `safeNext(raw, origin)` (V2-C9) on the public auth pages only.
- **N-3 (F8):** Supabase accepts any path on the Site URL's host, so redirect-URL config can't stop proposal code on our origin from running its own OAuth flow back to itself. It can mint an **aal1** session for whoever is signed in to Google in that browser, possibly without a click (Google may skip the account chooser; *Unverified: developers.google.com not reachable*). Controls: aal2 on every console route makes it useless there; F7 makes it useless against the account itself. **R-9: the Site URL is `https://<production-domain>/auth/callback`**, a page served by deny-listed `auth.html`, never `/`. A redirect that falls back to the Site URL must not land a `code` on a page that runs proposal-editable code in the tab that holds the PKCE verifier.
- Redirect allow-list (R-9, V2-C5): exactly `https://<production-domain>/auth/callback`, `/auth/confirm` and `/auth/reset-password`. **No wildcards**, **no Netlify preview pattern** (D-004: no previews; Supabase's documented `https://**--<site>.netlify.app/**` pattern is not for us). `localhost` only in a separate dev project, never on production.

### T-5 OAuth login CSRF and PKCE [S]

- Scope: the public `auth.html` pages only (Google and emailed links). The console has no OAuth flow (R-3).
- PKCE with `S256`. auth-js silently falls back to `plain` when WebCrypto is missing (`helpers.ts` l. 301, 508); we're HTTPS-only, but the client test asserts `code_challenge_method=s256` on the authorize URL.
- The code is valid 5 min and once (PKCE guide). The verifier sits in the starting tab's `sessionStorage` (`storageKey: "pb-auth-public"`, V2-C5), so a code injected into another browser (classic login CSRF) can't be exchanged without that tab's verifier.
- Login CSRF into the *attacker's* account is pointless here: the attacker's account has role `user` and sees "This area is for the studio owner".

### T-6 Account enumeration [I]

- Reset: `resetPasswordForEmail` never reveals existence (F13); the UI shows one message (Wren's A5, Dawn's copy).
- Sign-up: only non-enumerating if **both "Confirm email" and "Confirm phone"** are on (F13). Owner dashboard step whenever sign-ups are on.
- Sign-in errors: one generic message for every failure.
- Console: a non-owner, a missing profile row and a failed role read all get the **same** screen (Wren). The server may distinguish 401/403 codes, but never returns console data (agents list, budget, jobs, proposals) to a non-owner: the role check runs before any handler work.

### T-7 Brute force now that sign-in bypasses our functions [S]

Covered in §5 Q11. Password guesses go to Supabase's `/auth/v1/token` (150 per 5 min per IP, F11). TOTP guesses: 15 per minute per IP, not customizable. Both need the attacker to beat **two** factors for anything console-side. Residual: a distributed attacker can try TOTP codes faster than one IP can; this only matters after the first factor fell.

### T-8 Phishing through a proposal [S]

A proposal that edits the login, callback or reset page, the Supabase URL or the publishable key could capture passwords or send them to another project (as `payment-links.ts` could redirect money). Controls: §6 deny-list (`src/auth/**`, `src/console/**`, the config file, the entries, `public/` shadows). **Residual (unchanged from v1):** a public page can still *show* a fake "session expired, enter your password and code" prompt. Owner habit (runbook at build time): **type the password and TOTP code only on `/console`**, never on a prompt that appears on a public page. Because no MFA call runs outside `console.html` (R-3), **any request for an authenticator code anywhere except `/console` is phishing**, with no exceptions; the runbook says it in those words. A relayed TOTP code is valid ~30–60 s and, with single-use step-up, can authorize at most one Approve the owner didn't intend. That's why every diff is still read before Approve.

### T-9 What the publishable key can actually do [I, E]

Signed out (`anon`): call Auth endpoints (sign-in; sign-up only if enabled; reset; resend), and anything granted to `anon` in exposed schemas. **We grant `anon` nothing.** Signed in (`authenticated`): read its own `profiles` row; MFA calls on its own account; `updateUser` (blocked for email/password at aal1 when MFA is on, F7). Must stay off or empty: Storage buckets, Realtime publications, Edge Functions, any other table, view or function in an exposed schema (D-009 text). Owner check before launch: Security Advisor with no open findings; the default-privileges query in the Securing your API guide returns no rows for `public`.

### T-10 A secret key reaching the build or `dist/` [I]

We hold none, so the risk is someone adding one. Controls: §6 secret patterns in `guard:src` and `guard:dist`, the banned env names, the rule "no `SUPABASE_SECRET_KEY` or `SUPABASE_SERVICE_ROLE_KEY` in Netlify at all". Supabase's browser block (F9) is a backstop, not a control (an attacker uses curl).

### T-11 Session lifetime and logout [S]

Covered in §5 Q12.

### T-12 Supabase or Google outage; Free project paused (owner locked out) [D]

- Functions fail closed: JWKS, `/auth/v1/user` or the role read unreachable, 5xx or timed out (5 s) → 503 `auth_unavailable` (R-8). Never a fallback to "allow" and never to the v1 password after cutover. `upstream_error` keeps its v1 meaning (GitHub and Claude), so the runbook can tell "Supabase is down or paused" from GitHub trouble.
- A paused Free project (F12) locks the owner out of the console until she resumes it in the dashboard. **The public site is unaffected** if public pages don't load Supabase (sign-ups off, §5 Q13). Break-glass is outside the console: GitHub web edits by the owner, then a normal deploy. Owner question Q2 (Pro removes pausing).
- Google outage: no effect on the console, which signs in with email + password + TOTP only (R-3). If the owner's account was created with Google, she sets a password once (owner question 7 in plan §5.4).

### T-13 Account deletion and data-subject requests [I]

No secret key, so users can't be deleted from the app. The owner deletes users in the dashboard; `on delete cascade` removes the `profiles` row. Retention for inactive accounts is owner question Q10. Details in the `privacy-pii` skill.

### T-14 Logs [I]

Never log access or refresh tokens, `Authorization` headers, PKCE codes or verifiers, `token_hash`, emails or Google names. Log `actorId` (the `sub` UUID) only where needed (audit), request ids and error codes. Errors from Supabase are mapped to our codes; their bodies are never echoed (unchanged S-8 rule). Supabase's own Auth logs hold IPs and emails: that's the processor's log, viewable only in the dashboard.

### New findings from this review

| ID | Sev. | Where | Problem | Fix | Owner |
|---|---|---|---|---|---|
| **N-1** | **High (design)** | supabase-js `persistSession: true` in a browser (F2) | Full session, refresh token included, posted on a predictable same-origin `BroadcastChannel`. Defeats plan Q1 option B as literally drafted ("in-memory storage") | The Q1 controls in §5: no token on any `BroadcastChannel`, proven by a test; supabase-js pinned exactly and the test re-run on every upgrade | `supabase-auth-engineer` (Jana), `qa-engineer` |
| **N-2** | Medium (design) | `getClaims` (F4) | Checks signature and `exp` only; an implementation that trusts it alone accepts any project-signed token shape | The T-3 claim checks | Jana, Eero (ADR-009 contract) |
| **N-3** | Medium (design) | Auth server redirect validation (F8) | Any path on the Site URL's host is a valid `redirect_to`; the Site URL is the fallback | T-4: Site URL `https://<production-domain>/auth/callback` (R-9); aal2 everywhere; don't rely on path-level redirect config | Owner (dashboard), Eero |
| **N-4** | Medium (design) | Plan §2 Q5 lean ("`totp` ≤ 5 min old") | One fresh TOTP would authorize **every** Approve for 5 min, including one a same-origin script triggers with a stolen token (Quinn's point) | Single-use step-up (§5 Q5, R-5) | Quinn, Eero |
| **N-5** | High (design) | Found by the orchestrator while merging (R-3) | An MFA verify on `auth.html` (for example finishing a TOTP user's password reset) would create an `aal2` session with a fresh `totp` timestamp on a page whose client broadcasts it (F2). Same-origin code could then pass the console gate **and** the step-up freshness check | No MFA challenge or verify ever outside `console.html` (R-3); a guard and E2E proof (T-1 table). The reset path for a TOTP user is ruled in Wave 4 | Jana, Piper, Tess; Bastian rules |
| **N-6** | Medium (contract) | V2-C1 step 3 (`jose` options) | `jose` 6.2.19 skips the future-`iat` check without `maxTokenAge` and skips `exp` when it's absent, so the pinned options don't produce the rejection V2 plan §6 item 1 tests for | `requiredClaims: ["exp","iat","sub","session_id"]` plus `iat ≤ now + 30 s` (T-3) | Conrad (pin in V2-C1), Jana |
| **N-7** | Low (contract) | V2-C2 step 2, V2 plan §6 item 4 | `aal2` also comes from `mfa/phone`, `mfa/webauthn` and `mfa/recovery_code` (F6b). R-5 already counts only `totp`/`mfa/totp`, but no test proves the others are refused for the step-up | Add test cases: an `amr` whose only second factor is `mfa/recovery_code`, `mfa/phone` or `mfa/webauthn` → 403 `step_up_required`. Note that `mfa/totp` isn't emitted by the current server; accepting it is harmless | Quinn, Tess |
| **L-8** (v1) | Low | `netlify/functions/_lib/jobs.ts:613` (reaper), `_lib/auth.ts:228-240` | **`auth/lockout/<hmac(ip)>` records are never purged.** Only a later successful login from the same IP deletes one. Every IP that ever failed a login keeps a pseudonymous record forever, against the skill's "15 min lockout" retention and the "no full IPs" spirit (an HMAC of a 32-bit IPv4 space is reversible by anyone holding `SESSION_SECRET`) | Reaper also lists `auth/lockout/` and deletes records with `lockedUntil < now` and `now − firstFailureAt > LOCKOUT.windowMs`. Test with the fake store. Human commit (deny-listed). **R-10: a separate v1 fix, not part of the D-009 docs change and not waiting for v2** (owner question 15). **At v2 cutover: the reaper purges every `auth/lockout/*` and `auth/sessions/*` record** (V2-C8) | Quinn (human commit), Tess, Bastian re-review |

---

## 5. Rulings (Planned (D-009, not built))

### Q1 · Token custody: **B, hardened ("B+"), as ruled in R-3. Not A. Not C. D is the fallback.**

**Recommendation (final, R-3).** The console holds the Supabase session **in memory only**, inside an isolated `console.html` that loads only deny-listed code, with these controls, every one required and tested (T-1 table):

1. `console.html` entry, import closure guard-checked; the ADR-008 v1.1 item becomes a **v2 prerequisite**. The owner signs in **only on `/console`**, with **email, password and TOTP**. **No Google sign-in on the console** (R-3), so there's no redirect leg and no URL-borne credential (`detectSessionInUrl: false`).
2. **No session data in any storage or on any `BroadcastChannel` (N-1).** The console client uses `persistSession: false` (V2-C5): memory only, so supabase-js opens no `BroadcastChannel`. Without a redirect leg there's no PKCE verifier, so **no PKCE helper** is needed and no auth value touches `sessionStorage` on the console. `persistSession: true` with a custom memory adapter (Quinn's adapter) is **rejected**: the session would still be broadcast (F2).
3. **The console refuses to start when `window.opener !== null`** (R-3). The 30 min idle sign-out wipes the memory client. Sign-out uses `signOut({ scope: "global" })`, falling back to `local` offline (R-6).
4. **No MFA challenge or verify ever runs outside `console.html`** (R-3, N-5). Reason: an MFA verify on a page whose client broadcasts its session (`auth.html`, F2) would create an `aal2` session carrying a fresh `totp` timestamp, which same-origin code could read and use for the console gate and the Approve step-up. V2-C5 makes it stricter: `auth.html` makes no MFA call at all. This also covers a TOTP user's password reset (V2 plan §6 item 7).
5. COOP `same-origin`, `Referrer-Policy: no-referrer`, `Cache-Control: no-store` and `X-Robots-Tag: noindex` on `/console`, `/console/*`, `/auth/*`, `/login`, `/signup` and `/account*` (R-13, V2-C6); `frame-ancestors 'none'` kept.
6. Defence in depth that bounds a failure: aal2 on every console route, 8 h absolute, 10 min JWTs, `getUser` on every POST, single-use fresh TOTP on Approve (Q5, Q12).

**The public auth pages** (`auth.html`: `/login`, `/signup`, `/auth/*`, `/account`) keep Google and email links. They use `flowType: "pkce"`, `sessionStorage`, `storageKey: "pb-auth-public"` and `persistSession: true`, so their session **is** broadcast and readable by same-origin code. We accept that only because those sessions are `aal1`, which the console refuses (403 `mfa_required`). Treat every `auth.html` session as exposed.

**Which threat it answers:** T-1. A reload or a closed tab signs the owner out on that device. That costs one sign-in plus TOTP, and it's the right trade for one owner (owner question 8 in plan §5.4).

**Why not C** (BFF with `__Host-` HttpOnly cookies): it keeps tokens out of JS, but the cookie is **ambient**, so any same-origin script can again *use* the console while the owner is logged in (the M-1 vector v1 accepted). That brings back CSRF, and it puts more token-handling code in functions; Supabase calls the cookie route "limited support" for apps with client-side JS (F16). Under B+ the bearer token isn't ambient, so a public page can neither carry it away nor use it. **Why not A:** every vector in T-1 is open. **D** (the console on its own origin: a second Netlify site or subdomain) removes the whole same-origin class, but it needs a second site, its own functions and env, and the owner's D-001/D-005 judgment. **D stays the fallback (R-3): use it if the build can't make the T-1 isolation tests pass**, rather than shipping B with a known hole. In Wave 4 a failed isolation test is a **BLOCK** with D recommended (owner question 12).

My Wave A draft kept Google on the console and needed a custom PKCE helper, because supabase-js 2.120.0 can't hold the session in memory and the verifier in `sessionStorage` at once (F3). R-3 removes that need by removing the redirect leg from the console. That means less deny-listed crypto code, and I agree with it.

### Q4 · Role escalation: **the plan's lean, plus four corrections**

Keep (1)–(5) from the lean. Corrections:

1. **Revoke at table level, then grant only `select`:** `revoke all on table public.profiles from anon, authenticated;` then `grant select on table public.profiles to authenticated;`. A column-level revoke under a table-level grant does nothing (column-level security guide), and the default privileges also give `truncate`, `references` and `trigger` (F10), which `revoke all` removes. `anon` gets nothing.
2. **Trigger guard:** `before insert or update` on `public.profiles`, **`security invoker`**, so `current_user` is the caller. It raises when `new.role <> 'user'` on insert, or `new.role is distinct from old.role` or `new.id is distinct from old.id` on update, unless `current_user = 'postgres'` (the dashboard's role, F17). Covered on its own in the RLS example, apart from the privilege test.
3. **`handle_new_user()` in a non-exposed schema** (`private`), `security definer`, `set search_path = ''`, `insert into public.profiles (id, role) values (new.id, 'user') on conflict (id) do nothing`, `revoke execute on function … from public, anon, authenticated`. It must not reference either metadata column. Supabase's own example puts it in `public` and reads `raw_user_meta_data`; we deliberately don't copy that.
4. **Lint rule:** no other `security definer` function may name `profiles`; no `create policy … for (insert|update|delete|all)` on `profiles`; RLS enabled; anonymous sign-ins off; "Automatically expose new tables" off; Security Advisor clean.

**Reason:** every rule closes one of the T-2 vectors, and each gets its own test, so one mistake can't hide behind another.

### Q5 · Step-up on Approve: **(a) TOTP, made single-use. Fallback (b).**

- **aal2 on every console route** (403 `mfa_required`, R-8). TOTP is free on all plans (F14). The owner enrols and verifies it only on `/console` (R-3).
- **Approve needs a fresh, unused TOTP verification (R-5, V2-C2).** The server takes the newest `amr` entry whose method is `totp` or `mfa/totp`. Its `timestamp` must be ≤ 300 s old and ≤ 60 s in the future. An `amr` given as a `string[]` (no timestamps) **fails closed**. Only TOTP counts: `aal2` from `mfa/phone`, `mfa/webauthn` or `mfa/recovery_code` (F6b) doesn't satisfy the step-up (N-7). Any failure gives 403 `step_up_required`.
- **The single-use record (R-5, V2-C8):** Blobs `auth/stepup/<sha256(session_id + ":" + totpTimestamp)>` = `{ usedAt }`, written with **`onlyIfNew`**. A conflict gives 403 `step_up_required`. One verification hashes to one key, so "one verification ⇒ at most one Approve" is a single conditional create with no read-modify-write. A replay of the same verification hits the same key and is refused. F6 shows a new verify moves the timestamp, so the next Approve gets a new key. The record holds no PII and no token. **The reaper deletes records older than 15 min.** That's safe because any timestamp that old already fails the 300 s freshness check.
- **Order in Approve (R-5, V2-C2; Quinn's order):**
  1. guard 1–6 (same-origin → Bearer → verify + 8 h → `getUser` → role → `aal2`)
  2. **step-up freshness check**
  3. body strict `{}`
  4. proposal exists (404)
  5. pending (409)
  6. **consume the step-up** (`onlyIfNew`)
  7. 60 s lock
  8. policy and content re-run
  9. commit
  10. audit with `actorId`

  A 404 or a non-pending proposal doesn't burn the code. The step-up is still consumed **before** the lock and before any GitHub call, which is what I required. A failed commit after step 6 (409 stale, 422) still spends the step-up; the owner verifies again. That fails closed, which is right. Just before sending Approve, the console runs `mfa.challenge` + `mfa.verify` and sends the new access token.
- **Recovery:** if the owner loses her authenticator, she removes the factor in the Supabase dashboard (her Supabase account must have its own 2FA). *Unverified: the exact dashboard path for removing a user's factor; Jana confirms it.* One factor is enough at launch (Wren's question), provided that path is confirmed and written in the runbook.
- **Why single-use (N-4):** a 5-minute window would let a stolen or same-origin-used token approve a second proposal the owner never saw.
- **Fallback (b)** only if the build can't prove the `amr` behaviour against a real project: keep the v1 scrypt step-up password (`CONSOLE_PASSWORD_HASH`, the lockout and `SESSION_SECRET` for `k_ip`) for Approve only, with the codes `login_failed` and the lockout kept (V2-C2).

Also: a password-recovery link gives an aal1 session (`amr` `recovery`). With TOTP enrolled, it **can't** change the password until TOTP is verified (F7, Wren's question). So a stolen reset email alone can't take over the owner's account. Because no MFA call may run on `auth.html` (Q1 control 4), a TOTP user can't finish a reset there. The build picks and tests one path (an aal1 recovery that sends her to `/console` to verify, or a dashboard reset), and I rule on it in Wave 4 (V2 plan §6 item 7).

### Q6 · CSRF: **drop the CSRF token; keep the origin checks.**

With `Authorization: Bearer` from memory, a cross-site page can't attach the token, and there's no ambient credential to ride. Keep `Sec-Fetch-Site: same-origin` and `Origin == URL` on every console route (V2-C1 step 1: `Origin` required on POST, checked on GET when present; 403 `forbidden`). `checkSameOrigin` moves from `_lib/csrf.ts` into `_lib/auth-guard.ts` (R-4), and `csrf.ts` is deleted at cutover. Accept the token **only** from the `Authorization` header: no cookie fallback, no dual mode (R-13). Send **no CORS headers** from `/api/console/*`. Retire `X-CSRF-Token`, `__Host-csrf`, `csrfTokenFor` and the code `csrf_failed` (R-8). V2-C1 keeps the code name under fallback (b). I see no use for it there, because (b) keeps only the step-up password and not the CSRF token, but keeping the name is harmless. If Q1 ever becomes C, keep the full v1 scheme.

### Q7 · CSP and network: **one site-wide CSP with the exact host (R-13); nothing else widens.**

- **One site-wide CSP** (V2-C6): `default-src 'self'; connect-src 'self' https://<project-ref>.supabase.co; img-src 'self' data:; style-src 'self'; script-src 'self'; frame-ancestors 'none'; form-action 'self'; base-uri 'self'`. Never `*.supabase.co`, `https:`, `*` or a Google host. The OAuth hops are top-level navigations: auth-js calls `window.location.assign(url)` (`GoTrueClient.ts` l. 2606, verified), which `connect-src` doesn't govern (*Unverified against MDN/CSP3, not reachable; Nell's A4 says the same; Tess's E2E CSP helper proves it*). `form-action 'self'` is unaffected (no form posts). `img-src` unchanged: no Google avatars.
- **No per-path CSP** (R-13). My Wave A draft preferred giving the Supabase host only to the console and auth paths. I withdraw that: two matching CSP headers would both be enforced (they intersect) and could block Supabase on the console, and the gain is small. Public code could only `fetch` an endpoint it can already reach by top-level navigation, and `guard:dist` keeps the host and `sb_publishable_` inside the isolated chunks (V2-C7). One policy is also the easiest to guard.
- On `/console`, `/console/*`, `/auth/*`, `/login`, `/signup` and `/account*`: `Cross-Origin-Opener-Policy: same-origin`, `Referrer-Policy: no-referrer`, `Cache-Control: no-store`, `X-Robots-Tag: noindex` (R-13, V2-C6).
- Guards: §6 host pin. `tests/guards/lib.mjs:637` (exact `connect-src 'self'`) changes in the **same** human commit as `netlify.toml` (Tess's A9 note), to exactly `'self' https://<project-ref>.supabase.co`.

### Q11 · Brute force: **no CAPTCHA at launch; TOTP is the control.**

- Password guesses hit Supabase at up to 150 per 5 min per IP (F11), far looser than v1's 10-then-lock. That's acceptable **only because** a correct password gives aal1, which opens nothing in the console (aal2 required) and can't change the account (F7).
- Owner steps: minimum password length **12** (the guide says under 8 isn't recommended); a password-manager password; leaked-password protection only if she picks Pro (F14). Optionally lower "Token endpoint requests" in Auth → Rate Limits (it also counts refreshes; a one-owner app with 10 min JWTs needs few).
- No CAPTCHA (WCAG 2.2 SC 3.3.8; Wren agrees). Revisit with Turnstile or hCaptcha (supported, CAPTCHA guide) if the Auth logs show abuse or sign-ups open.
- Keep `config.rateLimit` on every console function.

### Q12 · Sessions: **server-enforced limits from the token itself.**

- JWT expiry **10 min** (dashboard). The guide recommends not going below 5 min; the longest request (chat) is 60 s, so 10 min covers it with room for clock skew.
- **8 h absolute, server-side:** `now − min(amr[].timestamp) ≤ 8 h`, else 401 `session_expired` (F6; works on Free).
- Idle: the console signs out after **30 min** without interaction (UI rule, as v1). With memory-only tokens a closed tab is already signed out on that device. Supabase's inactivity timeout and time-boxed sessions are Pro (sessions guide); if the owner picks Pro, set time-box 8 h and inactivity 30 min too.
- Logout: `signOut({ scope: "global" })` (the default, F15), stated explicitly in code, falling back to `local` when offline (R-6). On Pro, also set the time-box (8 h) and inactivity timeout (30 min) as defence in depth.
- Revocation between token refreshes: `GET /auth/v1/user` on **every POST route** (R-2, V2-C1 step 4; F5) catches sign-out and user deletion at once for chat, job start, cancel, reject and Approve. On GET routes a revoked session lasts at most until the access token expires (≤ 10 min). My Wave A idea of a session-liveness check inside the `profiles` select policy isn't adopted: V2-C3 pins exactly one plain policy, and checking every POST already covers the routes that act.
- Refresh-token reuse detection stays on (default).
- Chat (SSE): token checked once at the start; streams end within 60 s, inside the token lifetime. Jobs: role checked at start; the background function gets `actorId` only (no bearer in Blobs, Q14). A role revoked mid-job can't do harm: the job can only produce a proposal, and Approve re-checks everything.

### Q13 · PII and who registers: **sign-ups OFF at launch.**

Agrees with Dawn (A6) and Wren (A5). No client feature needs an account today. Every account adds a new processor's data (email, Google name and picture URL in Supabase), deletion work, SMTP cost, and attack surface (T-6, T-9). With sign-ups off (R-14): "Allow new users to sign up" off, anonymous sign-ins off, `/signup` shows a closed state, **no Log in or Sign up link on the public site**, and public pages (`index.html`) load **no** Supabase code. The owner still decides (plan §5.4 question 3); the build supports both. *Unverified: whether "Allow new users to sign up = off" also blocks first-time Google sign-ins; Jana confirms. Until then, the owner creates her own account before turning it off.* The owner's account data is covered by the amended rule in the `privacy-pii` skill.

### Q15 · Proposal-editable code near credentials: **deny-list them (§6).**

Agreed with the lean, plus: the HTML entries themselves (`console.html`, `auth.html`), `public/` shadows of the new routes (the M-2 class), and an import-closure guard so a deny-listed entry can't import a proposable module. Also Quinn's naming point, ruled in R-4 (§6.2). Auth copy lives in deny-listed `src/auth/copy.ts`, not in proposable `src/content/copy.ts` (R-18).

---

## 6. For the v2 build plan: Planned (D-009, not built); don't edit `paths.ts` or `tests/guards/**` now

### 6.1 `WRITE_DENY` additions (`_lib/paths.ts`, matched on the lower-cased path; human commit)

```ts
/^src\/auth\//,                                   // Supabase clients, the `next` validator, auth pages' code, auth copy (R-18), auth CSS
/^src\/content\/supabase-config\.ts$/,            // project URL + publishable key: a changed URL sends passwords to another project
/(^|\/)(console|auth)\.html?$/,                   // the isolated entries, wherever someone puts a copy (Quinn: explicit deny)
/^public\/(auth|login|signup|account)/,           // static files would shadow the SPA rewrites (M-2 class; /^public\/console/ exists)
/^supabase\//,                                    // migrations, policies, config.toml, seed, DB tests
/^src\/pages\/(login|signup|account|auth[^/]*)\.ts$/, // only if the build keeps page loaders outside src/auth/**
```

This list is identical to V2-C7. Root `console.html` and `supabase/**` aren't on `WRITE_ALLOW` anyway; the explicit entries document intent and survive a later widening of the allow-list. `src/content/supabase-config.ts` also joins `SERVER_RUNTIME_SOURCES` (R-1), which is already ⊆ `WRITE_DENY`. Every new entry gets accept and reject cases with case variants in `tests/functions/paths.test.ts` and `knowledge/security-expert/examples/01-path-policy.mjs` (Tess, A9).

### 6.2 `READ_DENY` (Quinn's naming point)

`READ_DENY` hides `netlify/functions/_lib/auth*` from agents. A v2 module named `_lib/supabase-auth.ts` (Eero's Wave A name) would **not** match and would be readable. **R-4: every server auth module is `_lib/auth-*.ts`:** `_lib/auth-supabase.ts` (verifier, `/auth/v1/user`, role read), `_lib/auth-guard.ts` (`guardConsoleRequest`, including `checkSameOrigin` moved from `csrf.ts`) and `_lib/auth-stepup.ts`. The names `_lib/supabase-auth.ts` and `_lib/console-guard.ts` are not used. As a backstop, `READ_DENY` gains `/^netlify\/functions\/_lib\/[^/]*(supabase|stepup)/`. At cutover `_lib/auth.ts` and `_lib/csrf.ts` are deleted (`auth.ts` stays only under fallback (b)). These files hold no secrets; the read-deny is defence in depth (an injected agent gets no map of the gate). Browser auth code is public in `dist/` anyway, so `src/auth/**` stays readable.

### 6.3 Guard patterns (`tests/guards/lib.mjs`; human commit, Tess)

| Addition | Value | Applies to |
|---|---|---|
| `SECRET_PATTERNS` | `{ name: "Supabase secret key", re: /\bsb_secret_[A-Za-z0-9_-]{20,}/ }` | `guard:src`, `guard:dist`, `guard:release` |
| `SECRET_PATTERNS` | JWT shape: three base64url segments of ≥ 10 characters joined by dots. **Decode the middle segment**; fail if it parses as JSON with `"role":"service_role"` (legacy secret) **or** `"role":"anon"` (legacy anon key: we use the publishable key, so any JWT literal is a mistake). Report every other JWT-shaped literal in `src/` and `dist/` as well | all three |
| Bare-prefix grep | Add `sb_secret_` to the CI grep (`sk-ant-|github_pat_|ghp_|sb_secret_`) on `dist/`. **Not** bare `service_role`: auth-js has it in doc comments (`GoTrueAdminApi.js`), so a comment surviving minification would false-positive; the decoded-JWT check covers the real risk | `guard:dist` |
| Banned env names | `SUPABASE_SECRET_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SERVICE_ROLE_KEY`, `SUPABASE_JWT_SECRET` must not appear anywhere in `src/`, `netlify/`, `.env.example` or `netlify.toml`; and no `VITE_SUPABASE_*` (R-1: the config file, no env vars) | `guard:src` |
| Publishable key placement | `sb_publishable_` may appear only in `src/content/supabase-config.ts`, and in `dist/` only in chunks reachable from `console.html` or `auth.html` | `guard:src`, `guard:dist` |
| Retired names (after cutover) | `CONSOLE_PASSWORD_HASH`, `__Host-session`, `x-csrf-token` absent from source (Tess's A9; R-15 "no dual mode"). Skip `CONSOLE_PASSWORD_HASH` if Q5 falls back to (b) | `guard:src` |

### 6.4 Host pins (`RESTRICTED_HOSTS`)

- `"<project-ref>.supabase.co": ["src/content/supabase-config.ts"]`, and that is the **only** place the host may appear (R-1, V2-C7). `src/content/supabase-config.ts` is constants only, with no imports, and it **joins `SERVER_RUNTIME_SOURCES`**. The browser auth code and `_lib/auth-supabase.ts` both **import** it, so no other file holds the literal. There are no `SUPABASE_*` env vars and **no start-up comparison**: there's nothing to compare against.
- Nothing added to `OPEN_HOSTS`: not `supabase.co`, `supabase.com`, `accounts.google.com` or `googleapis.com`. A look-alike (`<ref>.supabase.co.evil.test`) must fail (Tess).
- CSP guard (`lib.mjs:637`): the single site-wide `connect-src` must equal `'self' https://<project-ref>.supabase.co` (R-13). It fails on `*.supabase.co`, `https:`, `*` or any Google host.

### 6.5 Env (functions)

**No new env vars (R-1, V2-C4).** No `SUPABASE_URL`, no `SUPABASE_PUBLISHABLE_KEY` and no `VITE_SUPABASE_*`. The URL and the publishable key come only from `src/content/supabase-config.ts`. **Never** set any Supabase secret key, legacy `service_role` key or JWT secret in Netlify, in any scope (the banned names in §6.3). `JOB_INVOKE_SECRET` and the other v1 variables stay. `CONSOLE_PASSWORD_HASH` and `SESSION_SECRET` **stay set for the 14-day soak** after cutover, so an Instant rollback still gives a working v1 console. After the soak the owner deletes both (R-15). Under fallback (b) both stay. Nothing in v2 derives from `SESSION_SECRET`: the step-up record uses a plain SHA-256. This answers Nell's A4 question.

## 7. v1 controls S-1…S-8 under v2

| v1 | Fate | v2 |
|---|---|---|
| **S-1** secrets only in env, nothing in `VITE_*` | **Stays** | Plus: no Supabase secret anywhere; Supabase URL and publishable key in the deny-listed config file, not `VITE_*` |
| **S-2** scrypt hash of the console password | **Goes** with Q5 (a) | Passwords live in Supabase Auth. Stays for Approve only under fallback (b). `CONSOLE_PASSWORD_HASH` stays set through the 14-day soak (R-15) |
| **S-3** `__Host-session` cookie, server-side record, 30 min idle, 8 h absolute | **Changes** | Bearer JWT from memory; 10 min JWT; 8 h absolute from `amr` (server, 401 `session_expired`); 30 min idle in the UI; global sign-out (local when offline). Blobs `auth/sessions/*` retired and purged at cutover |
| **S-4** CSRF token, `Origin`, `Sec-Fetch-Site`, step-up password | **Changes** | CSRF token and `csrf_failed` go (Q6, R-8). `Origin` and `Sec-Fetch-Site` stay (403 `forbidden`), now in `_lib/auth-guard.ts`. Step-up becomes single-use fresh TOTP (Q5, 403 `step_up_required`) |
| **S-5** login rate limit and IP lockout; `rateLimit` everywhere | **Changes** | Login limits move to Supabase (F11). `config.rateLimit` stays on every function. `auth/lockout/*` retired and purged at cutover; the v1 purge gap is fixed separately now (L-8, R-10) |
| **S-6** budget counting | **Stays** | Unchanged |
| **S-7** Approve re-runs the path policy and content scan | **Stays** | Plus the §6.1 entries |
| **S-8** server-computed banners, generic errors, no PII in logs | **Stays** | Plus T-14: no tokens, codes, verifiers or emails in logs; audit records carry `actorId` (UUID), never an email |

## 8. Residual risks for the owner (after v2, if built as above)

1. **Same-origin isolation is only as good as its tests.** If the `BroadcastChannel`, storage, opener or COOP tests can't be made to pass, choose D (separate origin) instead of shipping.
2. **Phishing prompts on public pages** (T-8). Habit: password and code only on `/console`. A request for your authenticator code anywhere else is always fake.
3. **Sessions from the public sign-in pages are readable by same-origin code** (they're broadcast). They open nothing in the console (`aal1`), which is why no MFA step may ever be added to those pages.
4. **A Free project pauses** after a quiet week and locks you out of the console until you resume it (T-12). The public site keeps working.
5. **Your Supabase account is the master key to the console**: roles, factors and users are changed there. Turn on 2FA for it and for the Supabase organization. Your Google account can't open the console (Google sign-in gives `aal1` only), but turn on 2FA there too.
6. **Distributed TOTP guessing** after a first factor falls (T-7). Use a strong unique password.
7. Every diff is still read before Approve. Nothing above replaces that.

## Sources (read 2026-12-01)

Supabase docs. **supabase.com was not reachable from my session**, so I read the page sources in the official `supabase/supabase` repository (`apps/docs/content/guides/…`, which generates these pages, via raw.githubusercontent.com) plus copies of the pages the orchestrator saved from supabase.com the same day:
- https://supabase.com/docs/guides/auth/sessions · https://supabase.com/docs/guides/auth/sessions/pkce-flow · https://supabase.com/docs/guides/auth/signout
- https://supabase.com/docs/guides/api/api-keys (source: `guides/getting-started/api-keys.mdx`) · https://supabase.com/docs/guides/security/rotate-leaked-api-keys
- https://supabase.com/docs/guides/auth/jwts · https://supabase.com/docs/guides/auth/jwt-fields · https://supabase.com/docs/guides/auth/signing-keys
- https://supabase.com/docs/guides/auth/auth-mfa · https://supabase.com/docs/guides/auth/auth-mfa/totp
- https://supabase.com/docs/guides/auth/rate-limits (with `apps/docs/content/_partials/auth_rate_limits.mdx` and the values in `packages/shared-data/config.ts`)
- https://supabase.com/docs/guides/auth/auth-smtp · https://supabase.com/docs/guides/auth/auth-email-templates · https://supabase.com/docs/guides/auth/redirect-urls · https://supabase.com/docs/guides/auth/auth-captcha
- https://supabase.com/docs/guides/auth/password-security · https://supabase.com/docs/guides/auth/passwords · https://supabase.com/docs/guides/auth/managing-user-data · https://supabase.com/docs/guides/auth/users
- https://supabase.com/docs/guides/database/postgres/row-level-security · https://supabase.com/docs/guides/database/postgres/column-level-security · https://supabase.com/docs/guides/database/postgres/roles · https://supabase.com/docs/guides/api/securing-your-api · https://supabase.com/docs/guides/api/custom-claims-and-role-based-access-control-rbac
- https://supabase.com/docs/guides/auth/social-sign-in/auth-google · https://supabase.com/docs/guides/platform/free-project-pausing
- https://supabase.com/docs/reference/javascript/auth-signup · …/auth-signout · …/auth-getclaims · …/initializing

Code (official packages and repositories):
- `@supabase/auth-js` 2.120.0 and `@supabase/supabase-js` 2.120.0 from https://registry.npmjs.org (`GoTrueClient.ts`, `lib/helpers.ts`, `lib/constants.ts`, `supabase-js/src/lib/constants.ts`, `SupabaseClient.ts`)
- Supabase Auth server, https://github.com/supabase/auth (`internal/api/auth.go`, `user.go`, `mfa.go`, `logout.go`, `internal/utilities/request.go`, `internal/models/amr.go`, `sessions.go`), master branch
- PostgreSQL GRANT reference from the official mirror https://github.com/postgres/postgres (`doc/src/sgml/ref/grant.sgml`); postgresql.org itself was not reachable
- Wave B2 (read 2026-12-01): Supabase Auth server `internal/models/amr.go` (`IsAAL2Claim`) and `internal/models/factor.go` (`AuthenticationMethod.String()`), https://github.com/supabase/auth, master (F6b) · `jose` 6.2.19 from https://registry.npmjs.org, `dist/webapi/lib/jwt_claims_set.js` l. 71–101 (N-6)

*Unverified (not reachable from this session):* https://developers.google.com/identity (Google OAuth and silent re-authentication behaviour) · https://developer.mozilla.org (COOP, `BroadcastChannel`, CSP `connect-src` scope) · https://www.w3.org/TR/CSP3/ · https://docs.netlify.com (header merging per path). Each point that depends on them says so and names the build test that proves it.
