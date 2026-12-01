# Threat model: Supabase Auth for the Agent Console (v2)

Author: Bastian (`security-expert`) · 2026-12-01 · **Planned (D-009, not built).** Nothing here is in the app yet. The v1 console password gate (`docs/04` §5.3, `netlify/functions/_lib/auth.ts`) stays the live control until v2 passes QA and security and a human commit switches over (plan Q18).

Inputs: `docs/plans/supabase-auth-plan.md` §1–§2, `docs/security-review-v1.md` (M-1, M-2, H-3), `docs/adr/008-build-as-gate.md` (decisions 0, 8, 9; residual risk 1), `netlify/functions/_lib/{auth,csrf,paths}.ts`, and the Wave A reports from Nell (A4), Wren (A5), Dawn (A6), Kit (A8), Tess (A9) and Quinn's A7 points as relayed by the orchestrator. Sources are listed at the end. **Every Supabase behaviour below that is marked "(verified)" was read in Supabase's own docs or in the source of `@supabase/auth-js` 2.120.0 or the Supabase Auth server, on 2026-12-01.** Anything else is marked *Unverified*.

**Rulings in this file:** Q1 (with Eero), Q4, Q5, Q6, Q7, Q11, Q12, Q13 and Q15 in §5. The deny-list, secret patterns and host pins for the v2 build plan are in §6. Which v1 controls stay is in §7. New findings are in §4.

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
Owner's browser ── /console (console.html: deny-listed code only) ──┬─ fetch → https://<project-ref>.supabase.co/auth/v1  (sign-in, refresh, MFA)
                                                                     ├─ navigate → <ref>.supabase.co/auth/v1/authorize → Google → back to /console
                                                                     └─ fetch /api/console/* with Authorization: Bearer <access token>
Public pages (index.html: proposal-editable code) ── same origin as /console, NO token, NO Supabase client
Netlify Functions /api/console/* ── JWKS (cached ≤ 10 min) + GET /rest/v1/profiles as the user (publishable key + the user's JWT) [+ GET /auth/v1/user on Approve and job start]
Supabase dashboard (owner only, its own 2FA) ── role changes, user deletion, factor removal, settings
```

The new boundary that matters most is the first line versus the second: **public pages and the console share an origin**, so everything same-origin (storage, `BroadcastChannel`, window handles, the service worker) is a path from proposal-editable code to the owner's tokens unless §5 Q1's controls close it.

## 3. Facts that shaped the rulings (all verified unless marked)

| # | Fact | Consequence |
|---|---|---|
| F1 | supabase-js 2.120.0 defaults: `persistSession: true`, storage = `localStorage`, **`flowType: 'implicit'`**, `detectSessionInUrl: true` (`supabase-js/src/lib/constants.ts`, `auth-js/src/GoTrueClient.ts`) | We must set `flowType: "pkce"` explicitly, or tokens arrive in the URL fragment. The default storage is readable by every same-origin script |
| F2 | With `persistSession: true` in a browser, auth-js opens a **`BroadcastChannel` named after the storage key** and posts `{ event, session }`, the **full session including the refresh token**, on sign-in and refresh (`GoTrueClient.ts` ~l. 535–560 and l. 5257) | Any same-origin page can `new BroadcastChannel("<storageKey>")` and receive the owner's tokens. The key is predictable (default `sb-<ref>-auth-token`; any custom key ships in public JS). **Moving the session to "memory" storage while `persistSession` stays true does not close this** |
| F3 | With `persistSession: false`, auth-js uses memory storage and **ignores a custom `storage`** (`GoTrueClient.ts` l. 517–534). The PKCE code verifier then lives in memory and is lost across the OAuth redirect | "In-memory session + verifier in `sessionStorage`" (plan Q1 B) can't be configured with the `storage` option alone. The build needs a small deny-listed PKCE helper or another tested way (§5 Q1 control 3) |
| F4 | `auth.getClaims(jwt)` (auth-js 2.120.0) checks the **signature and `exp` only**. It does not check `iss`, `aud`, `role` or `is_anonymous`. For `HS*` or a missing `kid` it falls back to `getUser()` (a server call). The JWKS comes from `<SUPABASE_URL>/auth/v1/.well-known/jwks.json` and is cached 10 min in memory | Our verifier adds the claim checks itself (§5 Q2 note). The JWKS endpoint is also cached 10 min at Supabase's edge; "don't cache longer" (JWTs guide) |
| F5 | `GET /auth/v1/user` (`getUser`) returns 403 when the `sub` user was deleted, or when the `session_id` session no longer exists, i.e. **after sign-out** (`supabase/auth` `internal/api/auth.go` `maybeLoadUserOrSession`). Rows of time-boxed or idle sessions may remain (sessions guide) | `getUser` is a real revocation check for sign-out and user deletion, not for time limits. We enforce time limits ourselves from `amr` (F7) |
| F6 | `amr` entries carry a `timestamp` = `mfa_amr_claims.updated_at`, and a new TOTP verify **updates** the `totp` entry's timestamp (`internal/models/amr.go` `AddClaimToSession` `ON CONFLICT … DO UPDATE SET updated_at`; `sessions.go` `CalculateAALAndAMR`). Refreshing doesn't change them | The server can enforce an 8 h absolute session limit (oldest `amr` timestamp) and a fresh step-up (newest `totp` timestamp) on **any plan**, statelessly |
| F7 | With MFA enrolled, an **aal1 session can't** change email or password (`user.go` l. 106), enrol a new factor (`mfa.go` l. 130) or unenroll a verified one (`mfa.go` l. 1073). A successful TOTP verify invalidates the user's sessions below aal2 (`mfa.go` l. 732) | A stolen aal1 session (password-only, Google-only, or a password-recovery link) can't take over a TOTP-protected account or remove its second factor |
| F8 | The Auth server accepts any `redirect_to` whose **scheme, host and port match the Site URL, whatever the path**, then the allow-list, then falls back to the **Site URL** (`internal/utilities/request.go` `GetReferrer`, `IsRedirectURLValid`) | "Exact paths" in the redirect allow-list do **not** narrow redirects on our own origin. Proposal-editable code on our origin can always start its own OAuth flow back to itself. The controls are aal2 + PKCE + isolation, not redirect config (§4 N-3) |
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
| `localStorage` / `IndexedDB` / cookies | Session kept in memory only; nothing auth-related persisted except the PKCE verifier, for the seconds of the OAuth round trip, in `sessionStorage`, removed after the exchange | Instrument `Storage.prototype.setItem`, `IDBObjectStore.put` and the `document.cookie` setter during sign-in, refresh and sign-out; no value may contain the access or refresh token |
| **`BroadcastChannel` (N-1, F2)** | No auth client on any page may post session data on a `BroadcastChannel` | Wrap `BroadcastChannel.prototype.postMessage` before the client loads; assert zero posts carrying a token through sign-in, refresh and sign-out. Re-run on every supabase-js upgrade (pinned exactly) |
| Proposal-editable module loaded on `/console` (M-1) | `console.html` entry that imports only deny-listed code (ADR-008 v1.1 item becomes a **v2 prerequisite**) plus a guard that walks its import closure (like `server-runtime-denied`) | `guard:src` rule `console-entry-closure`; `guard:dist` rule that the Supabase host and `sb_publishable_` appear only in chunks reachable from `console.html` (and `auth.html` if built) |
| A public page opens `/console` with `window.open()` and scripts into it (Quinn's point) | `Cross-Origin-Opener-Policy: same-origin` on `/console`, `/console/*` and `/auth/*`. Public pages keep the default (`unsafe-none`); the COOP mismatch puts the console in a new browsing-context group and severs the handle. `frame-ancestors 'none'` already stops same-origin iframes. Console links to public pages use `rel="noopener"` | E2E: from a public page, `const w = window.open("/console")`; after load, `w.closed === true` (or access throws), and `window.opener === null` inside the console. *Unverified: browser COOP semantics (MDN and the HTML spec weren't reachable); the test is the proof.* **Residual:** a browser without COOP support, or a later human commit that gives public pages the same COOP value, reopens it |
| Service worker | `src/sw.ts` is deny-listed. Kit's A8 rules: bypass `/auth/*` and any same-origin GET carrying `code`, `token_hash`, `access_token`, `refresh_token`, `error`, `error_code` or `error_description`; cross-origin already bypassed | Kit's SW routing tests |
| Implicit-flow tokens in the URL fragment | `flowType: "pkce"` (F1); the code is removed from the address bar (`history.replaceState`) after the exchange | Unit: the client options; E2E: no `#access_token` ever, and no `code=` left in `location` after sign-in |

**Damage limits if one control fails:** a stolen token is only aal1 or aal2 for ≤ 8 h of console use (server-side absolute limit, Q12), the access token lives ≤ 10 min, and **Approve still needs a fresh, single-use TOTP** (Q5), which no token can produce.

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

Verifier rules for every `/api/console/*` request (Q2 is Jana's and Eero's; this is my review of it):

- `Authorization: Bearer <jwt>` only. Never a token from a query string, body or cookie. Exactly three base64url segments, ≤ 4 KB.
- Header `alg` must be **`ES256`** (the algorithm the owner picks when she turns on asymmetric signing keys; pin one). Reject `none`, every `HS*`, and anything else. **Never** call `getUser` as an `HS256` fallback once the legacy secret is revoked: an `HS*` token is a 401, so there is no downgrade path. `kid` must be in the cached JWKS; an unknown `kid` triggers **one** refetch per 10 min, then 401.
- Claims: `iss === "https://<project-ref>.supabase.co/auth/v1"` exactly (from the deny-listed config, cross-checked against `SUPABASE_URL`); `aud === "authenticated"`; `role === "authenticated"`; `is_anonymous !== true`; `sub` and `session_id` are UUIDs; `exp`, `nbf`, `iat` checked with ≤ 60 s skew. `getClaims` alone doesn't check these (F4), so either use `getClaims` and then these checks, or `jose.jwtVerify(jwt, jwks, { issuer, audience: "authenticated", algorithms: ["ES256"], clockTolerance: 60 })` plus the extra claims. Jana picks; Tess's A9 rejection list is the acceptance test.
- JWKS: fetched only from the pinned host, cached ≤ 10 min, **fail closed** (503 `auth_unavailable`, never "allow").
- Owner step: after the switch to asymmetric keys, revoke the legacy JWT secret (which also requires disabling the legacy `anon` and `service_role` keys, verified in the signing keys guide), waiting at least the JWT expiry plus 15 min.

### T-4 Open redirect in the callback or `next` [S, I]

- `next` accepts only a same-origin **relative path**: starts with a single `/`, not `//` or `/\`, no scheme, no `%2f`/`%5c` encodings, no control characters; parsed with `new URL(next, origin)` and the result's origin must equal ours. Plan §3.2 A1 example 03 is the test.
- Fixed `next` allow-list for the console flows: `/console` only. The owner's flows don't need a free-form `next` at all.
- **N-3 (F8):** Supabase accepts any path on the Site URL's host, so redirect-URL config can't stop proposal code on our origin from running its own OAuth flow back to itself. It can mint an **aal1** session for whoever is signed in to Google in that browser, possibly without a click (Google may skip the account chooser; *Unverified: developers.google.com not reachable*). Controls: aal2 on every console route makes it useless there; F7 makes it useless against the account itself. **Set the Site URL to a deny-listed landing page** (`https://<site>/auth/callback`, or `/console` if no public auth pages are built), never `/`: a redirect that falls back to the Site URL must not land a `code` on a page that runs proposal-editable code in the tab that holds the PKCE verifier.
- Additional redirect URLs: exact URLs, **no wildcards** in production, **no Netlify preview pattern** (D-004: no previews). Supabase's documented Netlify preview pattern `https://**--<site>.netlify.app/**` is not for us. `localhost` entries only on a separate dev project, never on production (*owner choice*).

### T-5 OAuth login CSRF and PKCE [S]

- PKCE with `S256`. auth-js silently falls back to `plain` when WebCrypto is missing (`helpers.ts` l. 301, 508); we're HTTPS-only, but the client test asserts `code_challenge_method=s256` on the authorize URL.
- The code is valid 5 min and once (PKCE guide). The verifier sits in the starting tab's `sessionStorage` only, so a code injected into another browser (classic login CSRF) can't be exchanged without that tab's verifier.
- Login CSRF into the *attacker's* account is pointless here: the attacker's account has role `user` and sees "This area is for the studio owner".

### T-6 Account enumeration [I]

- Reset: `resetPasswordForEmail` never reveals existence (F13); the UI shows one message (Wren's A5, Dawn's copy).
- Sign-up: only non-enumerating if **both "Confirm email" and "Confirm phone"** are on (F13). Owner dashboard step whenever sign-ups are on.
- Sign-in errors: one generic message for every failure.
- Console: a non-owner, a missing profile row and a failed role read all get the **same** screen (Wren). The server may distinguish 401/403 codes, but never returns console data (agents list, budget, jobs, proposals) to a non-owner: the role check runs before any handler work.

### T-7 Brute force now that sign-in bypasses our functions [S]

Covered in §5 Q11. Password guesses go to Supabase's `/auth/v1/token` (150 per 5 min per IP, F11). TOTP guesses: 15 per minute per IP, not customizable. Both need the attacker to beat **two** factors for anything console-side. Residual: a distributed attacker can try TOTP codes faster than one IP can; this only matters after the first factor fell.

### T-8 Phishing through a proposal [S]

A proposal that edits the login, callback or reset page, the Supabase URL or the publishable key could capture passwords or send them to another project (as `payment-links.ts` could redirect money). Controls: §6 deny-list (`src/auth/**`, `src/console/**`, the config file, the entries, `public/` shadows). **Residual (unchanged from v1):** a public page can still *show* a fake "session expired, enter your password and code" prompt. Owner habit (runbook at build time): **type the password and TOTP code only on `/console`**, never on a prompt that appears on a public page. A relayed TOTP code is valid ~30–60 s and, with single-use step-up, can authorize at most one Approve the owner didn't intend. That's why every diff is still read before Approve.

### T-9 What the publishable key can actually do [I, E]

Signed out (`anon`): call Auth endpoints (sign-in; sign-up only if enabled; reset; resend), and anything granted to `anon` in exposed schemas. **We grant `anon` nothing.** Signed in (`authenticated`): read its own `profiles` row; MFA calls on its own account; `updateUser` (blocked for email/password at aal1 when MFA is on, F7). Must stay off or empty: Storage buckets, Realtime publications, Edge Functions, any other table, view or function in an exposed schema (D-009 text). Owner check before launch: Security Advisor with no open findings; the default-privileges query in the Securing your API guide returns no rows for `public`.

### T-10 A secret key reaching the build or `dist/` [I]

We hold none, so the risk is someone adding one. Controls: §6 secret patterns in `guard:src` and `guard:dist`, the banned env names, the rule "no `SUPABASE_SECRET_KEY` or `SUPABASE_SERVICE_ROLE_KEY` in Netlify at all". Supabase's browser block (F9) is a backstop, not a control (an attacker uses curl).

### T-11 Session lifetime and logout [S]

Covered in §5 Q12.

### T-12 Supabase or Google outage; Free project paused (owner locked out) [D]

- Functions fail closed: no JWKS or no role read → 503 `auth_unavailable`. Never a fallback to "allow" and never to the v1 password after cutover.
- A paused Free project (F12) locks the owner out of the console until she resumes it in the dashboard. **The public site is unaffected** if public pages don't load Supabase (sign-ups off, §5 Q13). Break-glass is outside the console: GitHub web edits by the owner, then a normal deploy. Owner question Q2 (Pro removes pausing).
- Google outage: email + password + TOTP still works for the owner. Recommend the owner keeps a password on her account even if she usually uses Google.

### T-13 Account deletion and data-subject requests [I]

No secret key, so users can't be deleted from the app. The owner deletes users in the dashboard; `on delete cascade` removes the `profiles` row. Retention for inactive accounts is owner question Q10. Details in the `privacy-pii` skill.

### T-14 Logs [I]

Never log access or refresh tokens, `Authorization` headers, PKCE codes or verifiers, `token_hash`, emails or Google names. Log `actorId` (the `sub` UUID) only where needed (audit), request ids and error codes. Errors from Supabase are mapped to our codes; their bodies are never echoed (unchanged S-8 rule). Supabase's own Auth logs hold IPs and emails: that's the processor's log, viewable only in the dashboard.

### New findings from this review

| ID | Sev. | Where | Problem | Fix | Owner |
|---|---|---|---|---|---|
| **N-1** | **High (design)** | supabase-js `persistSession: true` in a browser (F2) | Full session, refresh token included, posted on a predictable same-origin `BroadcastChannel`. Defeats plan Q1 option B as literally drafted ("in-memory storage") | The Q1 controls in §5: no token on any `BroadcastChannel`, proven by a test; supabase-js pinned exactly and the test re-run on every upgrade | `supabase-auth-engineer` (Jana), `qa-engineer` |
| **N-2** | Medium (design) | `getClaims` (F4) | Checks signature and `exp` only; an implementation that trusts it alone accepts any project-signed token shape | The T-3 claim checks | Jana, Eero (ADR-009 contract) |
| **N-3** | Medium (design) | Auth server redirect validation (F8) | Any path on the Site URL's host is a valid `redirect_to`; the Site URL is the fallback | T-4: Site URL on a deny-listed landing page; aal2 everywhere; don't rely on path-level redirect config | Owner (dashboard), Eero |
| **N-4** | Medium (design) | Plan §2 Q5 lean ("`totp` ≤ 5 min old") | One fresh TOTP would authorize **every** Approve for 5 min, including one a same-origin script triggers with a stolen token (Quinn's point) | Single-use step-up (§5 Q5) | Quinn, Eero |
| **L-8** (v1) | Low | `netlify/functions/_lib/jobs.ts:613` (reaper), `_lib/auth.ts:228-240` | **`auth/lockout/<hmac(ip)>` records are never purged.** Only a later successful login from the same IP deletes one. Every IP that ever failed a login keeps a pseudonymous record forever, against the skill's "15 min lockout" retention and the "no full IPs" spirit (an HMAC of a 32-bit IPv4 space is reversible by anyone holding `SESSION_SECRET`) | Reaper also lists `auth/lockout/` and deletes records with `lockedUntil < now` and `now − firstFailureAt > LOCKOUT.windowMs`. Test with the fake store. Human commit (deny-listed). **At v2 cutover: delete every `auth/lockout/*` and `auth/sessions/*` record** | Quinn (human commit), Tess |

---

## 5. Rulings (Planned (D-009, not built))

### Q1 · Token custody: **B, hardened ("B+"). Not A. Not C. D is the fallback.**

**Recommendation.** The console holds the Supabase session **in memory only**, inside an isolated `console.html` that loads only deny-listed code, with these controls, every one required and tested (T-1 table):

1. `console.html` entry, import closure guard-checked; the ADR-008 v1.1 item becomes a **v2 prerequisite**. The owner signs in **only on `/console`** (password, Google and TOTP all on that page).
2. `flowType: "pkce"`; the code is exchanged on that same page and removed from the URL.
3. **No session data in any storage or on any `BroadcastChannel` (N-1).** Only the PKCE verifier touches `sessionStorage`, for the OAuth round trip, and is deleted after the exchange. Because of F2 and F3, `persistSession: true` with a memory adapter is **not** acceptable as is. Acceptable implementations, for Jana to choose and prove: `persistSession: false` for the session client plus a small deny-listed PKCE helper for the redirect leg (build the S256 challenge, keep the verifier in `sessionStorage`, exchange at `/auth/v1/token?grant_type=pkce`, then hand the tokens to the in-memory client), or another method that passes the storage and `BroadcastChannel` instrumentation tests.
4. COOP `same-origin` on `/console`, `/console/*`, `/auth/*`; `Referrer-Policy: no-referrer` there; `frame-ancestors 'none'` kept.
5. Defence in depth that bounds a failure: aal2 on every console route, 8 h absolute, 10 min JWTs, single-use fresh TOTP on Approve (Q5, Q12).

**Which threat it answers:** T-1. A reload or a closed tab signs the owner out on that device. That costs one sign-in plus TOTP, and it's the right trade for one owner.

**Why not C** (BFF with `__Host-` HttpOnly cookies): it keeps tokens out of JS, but the cookie is **ambient**, so any same-origin script can again *use* the console while the owner is logged in (the M-1 vector v1 accepted). That brings back CSRF, and it puts more token-handling code in functions; Supabase calls the cookie route "limited support" for apps with client-side JS (F16). Under B+ the bearer token isn't ambient, so a public page can neither carry it away nor use it. **Why not A:** every vector in T-1 is open. **D** (the console on its own origin: a second Netlify site or subdomain) removes the whole same-origin class, but it needs a second site, its own functions and env, and the owner's D-001/D-005 judgment. **Use D if the build can't make the T-1 tests pass**, rather than shipping B with a known hole.

This agrees with Eero's lean (plan §2 Q1). I disagree with one detail of the lean: "only the PKCE verifier in `sessionStorage`" isn't something supabase-js 2.120.0 can be configured to do (F3), and its default broadcast leaks the session (F2), so control 3 needs custom, tested code.

### Q4 · Role escalation: **the plan's lean, plus four corrections**

Keep (1)–(5) from the lean. Corrections:

1. **Revoke at table level, then grant only `select`:** `revoke all on table public.profiles from anon, authenticated;` then `grant select on table public.profiles to authenticated;`. A column-level revoke under a table-level grant does nothing (column-level security guide), and the default privileges also give `truncate`, `references` and `trigger` (F10), which `revoke all` removes. `anon` gets nothing.
2. **Trigger guard:** `before insert or update` on `public.profiles`, **`security invoker`**, so `current_user` is the caller. It raises when `new.role <> 'user'` on insert, or `new.role is distinct from old.role` or `new.id is distinct from old.id` on update, unless `current_user = 'postgres'` (the dashboard's role, F17). Covered on its own in the RLS example, apart from the privilege test.
3. **`handle_new_user()` in a non-exposed schema** (`private`), `security definer`, `set search_path = ''`, `insert into public.profiles (id, role) values (new.id, 'user') on conflict (id) do nothing`, `revoke execute on function … from public, anon, authenticated`. It must not reference either metadata column. Supabase's own example puts it in `public` and reads `raw_user_meta_data`; we deliberately don't copy that.
4. **Lint rule:** no other `security definer` function may name `profiles`; no `create policy … for (insert|update|delete|all)` on `profiles`; RLS enabled; anonymous sign-ins off; "Automatically expose new tables" off; Security Advisor clean.

**Reason:** every rule closes one of the T-2 vectors, and each gets its own test, so one mistake can't hide behind another.

### Q5 · Step-up on Approve: **(a) TOTP, made single-use. Fallback (b).**

- **aal2 on every console route.** TOTP is free on all plans (F14) and works the same for password and Google users.
- **Approve needs a fresh, unused TOTP verification.** The server takes the newest `amr` entry with `method === "totp"`: its `timestamp` must be within 300 s of now (and not more than 60 s in the future), and **greater than the last one consumed for this session**. It records the consumed value in Blobs, `auth/stepup/<sha256(session_id)>` = `{ usedTotpAt }`, with a conditional write (`onlyIfNew` / `onlyIfMatch`), **before** taking the 60 s approve lock. A lost race or a reused timestamp → 403 `step_up_required`. F6 shows a new verify moves the timestamp, so "verify once, approve once" works statelessly apart from that one record. No PII and no token in the record (a hash of the session id and a number); the reaper deletes records older than 8 h.
- **Order in Approve** (Quinn's question): same-origin → Bearer → verify → `getUser` → role → aal2 and 8 h → **step-up freshness and consume** → pending check → 60 s lock → policy re-run → commit. A failed commit (409 stale, 422) burns the step-up; the owner verifies again. That fails closed, which is right.
- **Recovery:** if the owner loses her authenticator, she removes the factor in the Supabase dashboard (her Supabase account must have its own 2FA). *Unverified: the exact dashboard path for removing a user's factor; Jana confirms it.* One factor is enough at launch (Wren's question), provided that path is confirmed and written in the runbook.
- **Why single-use (N-4):** a 5-minute window would let a stolen or same-origin-used token approve a second proposal the owner never saw.
- **Fallback (b)** only if the build can't prove the `amr` behaviour against a real project: keep the v1 scrypt step-up password (`CONSOLE_PASSWORD_HASH`, the lockout and `SESSION_SECRET` for `k_ip`) for Approve only.

Also: a password-recovery link gives an aal1 session (`amr` `recovery`). With TOTP enrolled, it **can't** change the password until TOTP is verified (F7, Wren's question). So a stolen reset email alone can't take over the owner's account.

### Q6 · CSRF: **drop the CSRF token; keep the origin checks.**

With `Authorization: Bearer` from memory, a cross-site page can't attach the token, and there's no ambient credential to ride. Keep `Sec-Fetch-Site: same-origin` and `Origin == URL` on every console route (already built in `_lib/csrf.ts` `checkSameOrigin`). Accept the token **only** from the `Authorization` header. Send **no CORS headers** from `/api/console/*`. Retire `X-CSRF-Token`, `__Host-csrf` and `csrfTokenFor`. If Q1 ever becomes C, keep the full v1 scheme.

### Q7 · CSP and network: **exact host in `connect-src`; nothing else widens.**

- `connect-src 'self' https://<project-ref>.supabase.co`. Never `*.supabase.co`, `https:` or a Google host. The OAuth hops are top-level navigations: auth-js calls `window.location.assign(url)` (`GoTrueClient.ts` l. 2606, verified), which `connect-src` doesn't govern (*Unverified against MDN/CSP3, not reachable; Nell's A4 says the same; Tess's E2E CSP helper proves it*). `form-action 'self'` is unaffected (no form posts). `img-src` unchanged: no Google avatars.
- **Preferred:** give the Supabase host only to `/console`, `/console/*` and `/auth/*`, and keep the public pages at `connect-src 'self'`, so public code can't even reach Supabase by `fetch`. *Unverified: how Netlify combines two matching `[[headers]]` blocks that both set `Content-Security-Policy` (docs.netlify.com not reachable). Two CSP headers would both be enforced and block Supabase on the console.* If Nell can't prove per-path CSP, a single site-wide policy with the exact host is acceptable.
- Add on `/console*` and `/auth/*`: `Cross-Origin-Opener-Policy: same-origin`, `Referrer-Policy: no-referrer`, `Cache-Control: no-store`, `X-Robots-Tag: noindex` (confirms Nell's A4 asks; also `no-store` and `noindex` on `/login`, `/signup`, `/account*` if built).
- Guards: §6 host pin. `tests/guards/lib.mjs:637` (exact `connect-src 'self'`) changes in the **same** human commit as `netlify.toml` (Tess's A9 note).

### Q11 · Brute force: **no CAPTCHA at launch; TOTP is the control.**

- Password guesses hit Supabase at up to 150 per 5 min per IP (F11), far looser than v1's 10-then-lock. That's acceptable **only because** a correct password gives aal1, which opens nothing in the console (aal2 required) and can't change the account (F7).
- Owner steps: minimum password length **12** (the guide says under 8 isn't recommended); a password-manager password; leaked-password protection only if she picks Pro (F14). Optionally lower "Token endpoint requests" in Auth → Rate Limits (it also counts refreshes; a one-owner app with 10 min JWTs needs few).
- No CAPTCHA (WCAG 2.2 SC 3.3.8; Wren agrees). Revisit with Turnstile or hCaptcha (supported, CAPTCHA guide) if the Auth logs show abuse or sign-ups open.
- Keep `config.rateLimit` on every console function.

### Q12 · Sessions: **server-enforced limits from the token itself.**

- JWT expiry **10 min** (dashboard). The guide recommends not going below 5 min; the longest request (chat) is 60 s, so 10 min covers it with room for clock skew.
- **8 h absolute, server-side:** `now − min(amr[].timestamp) ≤ 8 h`, else 401 `session_expired` (F6; works on Free).
- Idle: the console signs out after **30 min** without interaction (UI rule, as v1). With memory-only tokens a closed tab is already signed out on that device. Supabase's inactivity timeout and time-boxed sessions are Pro (sessions guide); if the owner picks Pro, set time-box 8 h and inactivity 30 min too.
- Logout: `signOut({ scope: "global" })` (the default, F15), stated explicitly in code.
- Revocation between token refreshes: `getUser` on Approve and job start (F5) catches sign-out and user deletion at once. Elsewhere, a revoked session lasts at most until the access token expires (≤ 10 min). Optional, for Jana to prove: the `profiles` select policy also requires a live row in `auth.sessions` for the JWT's `session_id`, through a `private` `security definer` helper; the sessions guide documents that check. Then every role read is also a sign-out check.
- Refresh-token reuse detection stays on (default).
- Chat (SSE): token checked once at the start; streams end within 60 s, inside the token lifetime. Jobs: role checked at start; the background function gets `actorId` only (no bearer in Blobs, Q14). A role revoked mid-job can't do harm: the job can only produce a proposal, and Approve re-checks everything.

### Q13 · PII and who registers: **sign-ups OFF at launch.**

Agrees with Dawn (A6) and Wren (A5). No client feature needs an account today. Every account adds a new processor's data (email, Google name and picture URL in Supabase), deletion work, SMTP cost, and attack surface (T-6, T-9). With sign-ups off: "Allow new users to sign up" off, anonymous sign-ins off, no "Sign up" link on public pages, and public pages load **no** Supabase code. *Unverified: whether "Allow new users to sign up = off" also blocks first-time Google sign-ins; Jana confirms. Until then, the owner creates her own account before turning it off.* The owner's account data is covered by the amended rule in the `privacy-pii` skill.

### Q15 · Proposal-editable code near credentials: **deny-list them (§6).**

Agreed with the lean, plus: the HTML entries themselves (`console.html`, `auth.html`), `public/` shadows of the new routes (the M-2 class), and an import-closure guard so a deny-listed entry can't import a proposable module. Also Quinn's naming point (§6).

---

## 6. For the v2 build plan: Planned (D-009, not built); don't edit `paths.ts` or `tests/guards/**` now

### 6.1 `WRITE_DENY` additions (`_lib/paths.ts`, matched on the lower-cased path; human commit)

```ts
/^src\/auth\//,                                   // Supabase client, PKCE helper, verifier helpers, auth pages' code, auth CSS
/^src\/content\/supabase-config\.ts$/,            // project URL + publishable key: a changed URL sends passwords to another project
/(^|\/)(console|auth)\.html?$/,                   // the isolated entries, wherever someone puts a copy (Quinn: explicit deny)
/^public\/(auth|login|signup|account)/,           // static files would shadow the SPA rewrites (M-2 class; /^public\/console/ exists)
/^supabase\//,                                    // migrations, policies, config.toml, seed, DB tests
/^src\/pages\/(login|signup|account|auth[^/]*)\.ts$/, // only if the build keeps page loaders outside src/auth/**
```

Root `console.html` and `supabase/**` aren't on `WRITE_ALLOW` anyway; the explicit entries document intent and survive a later widening of the allow-list. Every new entry gets accept and reject cases with case variants in `tests/functions/paths.test.ts` and `knowledge/security-expert/examples/01-path-policy.mjs` (Tess, A9).

### 6.2 `READ_DENY` (Quinn's naming point)

`READ_DENY` hides `netlify/functions/_lib/auth*` from agents. A v2 module named `_lib/supabase-auth.ts` (the plan's example name) would **not** match and would be readable. **Rule: name every server auth module `_lib/auth-*.ts`** (e.g. `_lib/auth-supabase.ts`, `_lib/auth-guard.ts`, `_lib/auth-stepup.ts`), and as a backstop add `/^netlify\/functions\/_lib\/[^/]*(supabase|stepup)/` to `READ_DENY`. These files hold no secrets; the read-deny is defence in depth (an injected agent gets no map of the gate). Browser auth code is public in `dist/` anyway, so `src/auth/**` stays readable.

### 6.3 Guard patterns (`tests/guards/lib.mjs`; human commit, Tess)

| Addition | Value | Applies to |
|---|---|---|
| `SECRET_PATTERNS` | `{ name: "Supabase secret key", re: /\bsb_secret_[A-Za-z0-9_-]{20,}/ }` | `guard:src`, `guard:dist`, `guard:release` |
| `SECRET_PATTERNS` | JWT shape: three base64url segments of ≥ 10 characters joined by dots. **Decode the middle segment**; fail if it parses as JSON with `"role":"service_role"` (legacy secret) **or** `"role":"anon"` (legacy anon key: we use the publishable key, so any JWT literal is a mistake). Report every other JWT-shaped literal in `src/` and `dist/` as well | all three |
| Bare-prefix grep | Add `sb_secret_` to the CI grep (`sk-ant-|github_pat_|ghp_|sb_secret_`) on `dist/`. **Not** bare `service_role`: auth-js has it in doc comments (`GoTrueAdminApi.js`), so a comment surviving minification would false-positive; the decoded-JWT check covers the real risk | `guard:dist` |
| Banned env names | `SUPABASE_SECRET_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SERVICE_ROLE_KEY`, `SUPABASE_JWT_SECRET` must not appear anywhere in `src/`, `netlify/`, `.env.example` or `netlify.toml`; and no `VITE_SUPABASE_*` (Q17 picks the config file) | `guard:src` |
| Publishable key placement | `sb_publishable_` may appear only in `src/content/supabase-config.ts`, and in `dist/` only in chunks reachable from `console.html` (and `auth.html` if built) | `guard:src`, `guard:dist` |
| Retired names (after cutover) | `CONSOLE_PASSWORD_HASH`, `__Host-session`, `x-csrf-token` absent from source (Tess's A9; Q18 "never half-on"). Skip `CONSOLE_PASSWORD_HASH` if Q5 falls back to (b) | `guard:src` |

### 6.4 Host pins (`RESTRICTED_HOSTS`)

- `"<project-ref>.supabase.co": ["src/content/supabase-config.ts"]`. Functions read `SUPABASE_URL` from env and compare it at start-up with the host pinned in deny-listed server code; a mismatch is a 500 `server_error`, never a silent use of the env value. If `_lib/auth-supabase.ts` must hold the literal, add it to the list.
- Nothing added to `OPEN_HOSTS`: not `supabase.co`, `supabase.com`, `accounts.google.com` or `googleapis.com`. A look-alike (`<ref>.supabase.co.evil.test`) must fail (Tess).
- CSP guard (`lib.mjs:637`): `connect-src` must equal `'self' https://<project-ref>.supabase.co` (per §5 Q7, on the console/auth paths, or site-wide).

### 6.5 Env (functions)

`SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`: not secret, Functions scope for consistency (Nell). **Never** set any Supabase secret key, legacy `service_role` key or JWT secret in Netlify. At cutover: retire `CONSOLE_PASSWORD_HASH`; retire `SESSION_SECRET` with Q5 (a) (nothing else derives from it once the lockout and CSRF keys go; the step-up record uses a plain SHA-256); keep both under fallback (b). Answers Nell's A4 question.

## 7. v1 controls S-1…S-8 under v2

| v1 | Fate | v2 |
|---|---|---|
| **S-1** secrets only in env, nothing in `VITE_*` | **Stays** | Plus: no Supabase secret anywhere; Supabase URL and publishable key in the deny-listed config file, not `VITE_*` |
| **S-2** scrypt hash of the console password | **Goes** with Q5 (a) | Passwords live in Supabase Auth. Stays for Approve only under fallback (b) |
| **S-3** `__Host-session` cookie, server-side record, 30 min idle, 8 h absolute | **Changes** | Bearer JWT from memory; 10 min JWT; 8 h absolute from `amr` (server); 30 min idle in the UI; global sign-out. Blobs `auth/sessions/*` retired and purged at cutover |
| **S-4** CSRF token, `Origin`, `Sec-Fetch-Site`, step-up password | **Changes** | CSRF token goes (Q6). `Origin` and `Sec-Fetch-Site` stay. Step-up becomes single-use fresh TOTP (Q5) |
| **S-5** login rate limit and IP lockout; `rateLimit` everywhere | **Changes** | Login limits move to Supabase (F11). `config.rateLimit` stays on every function. `auth/lockout/*` retired and purged at cutover (and fixed now, L-8) |
| **S-6** budget counting | **Stays** | Unchanged |
| **S-7** Approve re-runs the path policy and content scan | **Stays** | Plus the §6.1 entries |
| **S-8** server-computed banners, generic errors, no PII in logs | **Stays** | Plus T-14: no tokens, codes, verifiers or emails in logs; audit records carry `actorId` (UUID), never an email |

## 8. Residual risks for the owner (after v2, if built as above)

1. **Same-origin isolation is only as good as its tests.** If the `BroadcastChannel`, storage or COOP tests can't be made to pass, choose D (separate origin) instead of shipping.
2. **Phishing prompts on public pages** (T-8). Habit: password and code only on `/console`.
3. **A Free project pauses** after a quiet week and locks you out of the console until you resume it (T-12). The public site keeps working.
4. **Your Supabase and Google accounts become keys to the console.** Turn on 2FA for both, and for the Supabase organization.
5. **Distributed TOTP guessing** after a first factor falls (T-7). Use a strong unique password.
6. Every diff is still read before Approve. Nothing above replaces that.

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

*Unverified (not reachable from this session):* https://developers.google.com/identity (Google OAuth and silent re-authentication behaviour) · https://developer.mozilla.org (COOP, `BroadcastChannel`, CSP `connect-src` scope) · https://www.w3.org/TR/CSP3/ · https://docs.netlify.com (header merging per path). Each point that depends on them says so and names the build test that proves it.
