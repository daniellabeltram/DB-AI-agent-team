# Threat model: Supabase Auth for the Agent Console (v2)

Author: Bastian (`security-expert`) · 2026-12-01 · **Planned (D-009, not built).** Nothing here is in the app yet. The v1 console password gate (`docs/04` §5.3, `netlify/functions/_lib/auth.ts`) stays the only gate in production until v2 passes QA and security and one human cutover commit switches over (R-29: no dual mode, 14-day soak).

Inputs: `docs/plans/supabase-auth-plan.md` §5–§7, `docs/plans/v2-auth-build-plan.md` §3 (V2-C1…C11), `docs/security-review-v1.md` (M-1, M-2, H-3), `docs/adr/008-build-as-gate.md`, `netlify/functions/_lib/{auth,csrf,paths}.ts`, the Wave A reports and the five Wave D reports (Jana, Bastian, Eero, Wren, Dawn). Sources are listed at the end. **Every Supabase behaviour marked "(verified)" was read in Supabase's own docs or in the source of `@supabase/auth-js` 2.120.0 or the Supabase Auth server, on 2026-12-01**, by me or by Jana in Wave D. Anything else is marked *Unverified*.

**Authority.** The owner's decision is **D-009 amendment A1 (Wave D)**, recorded at the end of D-009 in `docs/decisions.md` (commit `718939c`). Its bullets marked "*Superseded by A1*" (TOTP, no Google on the console, sign-ups off) are history. `docs/decisions.md` wins over this file if they ever differ (R-19).

**Rulings applied in this file.**
- Wave B2 (`supabase-auth-plan.md` §5): R-1 (no `SUPABASE_*` env vars), R-2 (`jose` verifier), R-4 (module names `_lib/auth-*.ts`), R-6 (10 min JWT, 8 h, 30 min idle), R-7 (no `/me`), R-10 (L-8), R-11, R-12 (role read, profiles SQL), R-18 (auth copy location). R-3, R-5, R-8, R-9, R-13, R-14 and R-15 are **superseded in part or whole** by Wave D (§7.2 of the plan).
- **Wave D (`supabase-auth-plan.md` §7): R-19…R-40.** The ones that change this file most: R-20 (two Netlify sites), R-21 (the auth-site invariant), R-22 (Site URL on the auth host, four redirect URLs), R-23 (memory-only sessions, our own PKCE leg), R-24 (Google-only console, no MFA anywhere), R-25 and R-26 (the console-password unlock and Approve), R-27 (codes), R-28 (env per site), R-30 (Blobs), R-31 (sign-ups on), R-33 (dashboard settings), R-34 (what is moot), R-35 (rate limits, W-8), R-40 (path policy).
- If anything here disagrees with a V2-C contract, **the contract wins** and this file is the one to fix.

**History.** Wave A and Wave B2 designed a same-origin console that signed in with email, password and TOTP. That design is **superseded**. Where an old finding or ruling is kept for its reasoning, it is marked *Superseded* or *Moot (R-34)*.

---

## 1. What we protect and from whom

| Asset | Why it matters | Where it lives (v2) |
|---|---|---|
| **The Approve action** | One Approve is a production deploy to `main` (D-004). It is the crown jewel | `POST https://<auth-host>/api/console/proposals/:id/approve` |
| The **console password** | The factor that neither Google nor Supabase can issue. It unlocks a console session and is typed on every Approve (R-25, R-26) | The owner's password manager; only its scrypt hash, as `CONSOLE_PASSWORD_HASH`, in the **auth site's** env (R-28) |
| The owner's **Google account** | The console's only sign-in (R-24) | Google. 2-Step Verification, passkey preferred (R-33) |
| The owner's Supabase **refresh token** | Long-lived: refresh tokens "never expire but can only be used once" (verified, sessions guide). On Free there is no time-box or inactivity timeout (verified, Pro only) | **Memory only**, in the `console.html` document on the auth site (R-23) |
| The owner's **access token** (JWT) | Bearer credential for every console route until it expires (10 min) | Memory; `Authorization` header |
| The **unlock record** | Binds an unlocked console to one Supabase `session_id` | Blobs `auth/unlock/<sha256(session_id)>`, auth site (R-30) |
| The **role** (`profiles.role = 'super_admin'`) | Decides who may use the console | Supabase Postgres, under RLS |
| **Client account data** (email, password hash, Google name and identity, sign-in times, Auth logs with IPs) | **Real now: sign-ups are on (R-31).** A new processor of client personal data | Supabase Auth only; emails also pass through the SMTP provider |
| **Booking data** | Client PII, unchanged | **Only** Netlify Forms (D-002). Never Supabase |
| The project's **secret key** (`sb_secret_…`) and the legacy `service_role` key | Bypass RLS, full data access (verified, API keys guide) | **Nowhere in our system.** Only the Supabase dashboard |

**Attackers.**
1. A **fooled agent or a malicious proposal** that the owner approves without spotting the harmful line. It can edit any allow-listed file, which after the cutover means code on the **main site** only (R-20, R-21).
2. An **internet attacker** with the public sites, the publishable key and the Supabase API.
3. A **registered client or a bot** with a real `authenticated` token (sign-ups on).
4. A **phisher** with look-alike pages, including a fake prompt on the main site.
5. Someone holding the owner's **unlocked phone or laptop**.
6. A **compromised dependency** (`@supabase/supabase-js`, LLM03).

## 2. Trust boundaries (planned: two origins, one Supabase project)

```
MAIN SITE  https://<main-host>   (existing site; proposal-editable code)
  index.html + main bundle + sw.js + manifest · Netlify Forms · /api/forecast
  NO Supabase client, NO Supabase host, NO sb_publishable_ in dist/, NO console secret in env (after the soak)
  /login /signup /account* /console*  ──301──▶ same path on <auth-host>   (main → auth only)
  /auth/*  → 404
  Footer: plain <a> to AUTH_ORIGIN + "/login" | "/signup" (from deny-listed site-origins.ts)

AUTH SITE  https://<auth-host>   (new site, same repo; ONLY deny-listed code: guard:dist per output)
  console.html  /console, /console/*, /console/callback   memory-only client, Google only, unlock, Approve
  auth.html     /login /signup /auth/* /account and EVERY other path (not-found state)   memory-only client
  never answers 3xx to another origin; no service worker, no manifest; COOP same-origin, no-referrer, no-store site-wide
  /api/console/*, console-unlock, console-lock, agent-job-background, console-reaper
  env: ANTHROPIC_API_KEY, GITHUB_TOKEN, CONSOLE_PASSWORD_HASH, SESSION_SECRET, JOB_INVOKE_SECRET, …   Blobs store "console"

ONE SUPABASE PROJECT  https://<project-ref>.supabase.co
  Site URL https://<auth-host>/auth/callback · allow-list: exactly four <auth-host> URLs · <main-host> nowhere
  Browser (auth site) ─ fetch: password sign-in, sign-up, verifyOtp, refresh, POST /auth/v1/token?grant_type=pkce
                      ─ navigate: /auth/v1/authorize → Google → /auth/v1/callback → <auth-host>/(console|auth)/callback?code=
  Functions (auth site) ─ JWKS (jose) · GET /auth/v1/user · GET /rest/v1/profiles?select=role as the user
Supabase dashboard (owner only, 2FA) ─ role changes, user deletion, settings
```

What crosses which boundary:
- **Main ↔ auth** are different origins. If `<auth-host>` is a subdomain of the main domain they are **same-site**: `Sec-Fetch-Site` is `same-site`, which guard step 1 refuses (V2-C1). Storage, `BroadcastChannel`, the service worker and window handles are per origin, so the browser itself now separates proposal-editable code from tokens. Tests still prove it (T-1).
- **One Supabase project means one token valid on both sites** (Eero, Wave D). Option D alone doesn't stop a session minted somewhere else from being console-grade. That is why the unlock exists (T-1 layer 3).
- **The auth site's catch-all.** Supabase treats any path on the Site URL's host as a valid redirect (F8), so every path on `<auth-host>` must be served by deny-listed code and must never redirect off-site (R-21, N-10).

## 3. Facts that shaped the rulings (all verified unless marked)

### 3.1 Earlier facts (Wave A and B2)

| # | Fact | Consequence now |
|---|---|---|
| F1 | supabase-js 2.120.0 defaults: `persistSession: true`, storage = `localStorage`, **`flowType: 'implicit'`**, `detectSessionInUrl: true` (`supabase-js/src/lib/constants.ts`, `auth-js/src/GoTrueClient.ts`) | Every default is overridden: memory-only, `detectSessionInUrl: false`, and our own PKCE leg (R-23) |
| F2 | With `persistSession: true` in a browser, auth-js opens a **`BroadcastChannel` named after the storage key** and posts `{ event, session }`, the full session including the refresh token, on sign-in and refresh (`GoTrueClient.ts` l. 537–562, 5237, 5257) | Neither auth-site entry uses `persistSession: true` (R-23). The guard forbids it in both closures (R-40) |
| F3 | With `persistSession: false`, auth-js uses memory storage and **ignores a custom `storage`** (l. 517–535). The PKCE verifier is then lost across the redirect | Google runs through **our own PKCE leg** in `src/auth/oauth.ts` (R-23, F20) |
| F4 | `auth.getClaims(jwt)` checks the signature and `exp` only, not `iss`, `aud`, `role` or `is_anonymous`; it falls back to `getUser()` for `HS*` or a missing or unknown `kid`. JWKS at `<SUPABASE_URL>/auth/v1/.well-known/jwks.json`, cached 10 min | R-2: the server uses `jose` with our own checks, never `getClaims` or supabase-js |
| F5 | `GET /auth/v1/user` returns 403 when the user was deleted or the `session_id` session no longer exists, i.e. after sign-out (`internal/api/auth.go` `maybeLoadUserOrSession`) | Step 4 on every POST (may narrow, R-35) |
| F6 | `amr` entries carry a `timestamp` = `mfa_amr_claims.updated_at`. Refreshing doesn't change them (`internal/models/amr.go`, `sessions.go`) | The 8 h absolute limit from the oldest `amr` works on Free. *Moot (R-34):* its use for a fresh TOTP step-up |
| F6b | `aal2` is set by any of `totp`, `mfa/phone`, `mfa/webauthn`, `mfa/recovery_code` (`amr.go` `IsAAL2Claim`) | *Moot (R-34):* `aal` is parsed but never authorized on (V2-C1 step 3) |
| F7 | With MFA enrolled, an aal1 session can't change email or password or manage factors (`user.go` l. 106, `mfa.go` l. 130, 1073) | *Moot (R-34):* no factor is enrolled, so this protection is gone. W-2 covers the gap |
| F8 | The Auth server accepts any `redirect_to` whose scheme, host and port match the **Site URL, whatever the path**, then the allow-list, then falls back to the Site URL (`internal/utilities/request.go` `GetReferrer`, `IsRedirectURLValid`). Non-wildcard allow-list entries match exactly, query included, against the URL without its fragment (l. 129–134) | The Site URL host must serve only deny-listed code: `https://<auth-host>/auth/callback` (R-22). R-21 makes "any path" safe |
| F9 | Secret keys bypass RLS. A secret key is refused from browsers by `User-Agent` (401), but curl works. The publishable key maps to `anon` or `authenticated` | We hold no secret key; admin actions only in the dashboard |
| F10 | New objects in `public` get grants for `anon` and `authenticated` by default; new functions are executable by `PUBLIC` (Securing your API) | T-2 controls; "Automatically expose new tables" off |
| F11 | Auth rate limits per IP: `/auth/v1/token` (password, refresh, PKCE) 150 per 5 min, burst 30; sign-up, `/recover`, `/resend`, `/otp`, `/user` 30 per 5 min; built-in SMTP 2 per hour, team only | Client passwords are bounded by Supabase, not by us. The console password is bounded by our lockout (T-7) |
| F12 | Free projects pause after 7 days of low activity, with a warning email about a week before; resume within 1 year (pausing guide) | T-12: now blocks the console **and** client sign-in |
| F13 | `signUp` hides an existing confirmed email **only when both "Confirm email" and "Confirm phone" are on**; otherwise `User already registered`. `resetPasswordForEmail` never reveals existence (JS reference `signUp`; passwords guide) | Both settings on (R-31, R-33) |
| F14 | TOTP MFA is free and on by default. Leaked-password protection is Pro and above | *Moot (R-34):* MFA is switched off (R-24). No leaked-password check on Free (T-7) |
| F15 | `signOut()` defaults to scope `global` (`logout.go`) | Sign-out ends every session; the console also calls `lock` first |
| F16 | HttpOnly-cookie storage is "limited support" for apps with client-side JS (sessions guide) | Option C stays rejected |
| F17 | `user_metadata` is user-editable and must never be used for authorization. The dashboard SQL editor runs as `postgres` (*assumed*, roles guide) | T-2 |

### 3.2 Wave D facts (read 2026-12-01; Auth server = https://github.com/supabase/auth master, auth-js = 2.120.0)

| # | Fact | Source | Consequence |
|---|---|---|---|
| F18 | **Every sign-in creates a new session**: password, OAuth (PKCE exchange) and email OTP each issue a new `session_id` with one `amr` entry (`password`, `oauth`, `otp`) dated now. Only an MFA verify adds a claim to an existing session | Auth server `internal/tokens/service.go` l. 873–942, `internal/api/token.go` l. 243, 288–362 (Jana) | The unlock is bound to `session_id`: a new sign-in anywhere is a new, **locked** session. The 8 h clock restarts at each sign-in |
| F19 | A request to `/authorize` **without `code_challenge` gets the implicit flow**; tokens arrive in the URL fragment. Nothing in the source switches the implicit flow off | `internal/api/pkce.go` `getFlowFromChallenge` l. 82–88 (Jana) | N-8. Same-origin code on the Site URL host could receive a full session in a fragment |
| F20 | `/authorize` passes **non-reserved query parameters through** to the provider. Reserved: `client_id`, `client_secret`, `redirect_uri`, `response_type`, `state`, `code_challenge`, `code_challenge_method`, `code_verifier`, `nonce`. `prompt` is not reserved | `internal/api/external.go` l. 71–90 (Jana) | An attacker can add `prompt=none` (N-8) |
| F21 | Google's `prompt` values are `none`, `consent` and `select_account`. `none`: "Don't display any authentication or consent screens". Without `prompt`, the user "will be prompted only the first time". There is no `login` value; `max_age` is *unverified* | https://developers.google.com/identity/protocols/oauth2/web-server (saved copy, Wave D) | A silent mint is plausible (*unverified end to end through Supabase*). A Google re-auth can't serve as a step-up (W-4) |
| F22 | The PKCE token endpoint is `POST /auth/v1/token?grant_type=pkce` with `{ auth_code, code_verifier }`. `exchangeCodeForSession` reads the verifier only from the client's own storage. `setSession` on a memory client notifies only in-tab subscribers; no channel exists | auth-js `GoTrueClient.ts` l. 1572–1584, 2018–2096, 2061–2066, 3614–3670; server `token.go` l. 288–362 (Jana, Bastian). Not in the public docs | Our own leg is possible; pin supabase-js exactly and re-test the leg on every bump (R-23) |
| F23 | No option in auth-js 2.120.0 disables the `BroadcastChannel` while `persistSession` is true (`types.ts` has none) | `GoTrueClient.ts` l. 537 (Jana) | Stock PKCE broadcasts; it is only the fallback, and safe only because R-21 leaves no other code on the auth origin |
| F24 | `POST /verify` always issues an `otp` amr, whatever the type, so a confirmation or recovery `token_hash` gives a fresh `otp` | `internal/api/verify.go` l. 285 (Jana) | N-9: an email step-up would be satisfied by any emailed link |
| F25 | The `reauthenticate` nonce is checked only in the password branch of `PUT /user`, only when the session is more than 24 h old; no claim records it | `internal/api/user.go` l. 151–165, `reauthenticate.go` | W-3 |
| F26 | With **no verified factor**, an aal1 session can set or change its password (no nonce if the session is under 24 h), enrol a factor, and change its email (with confirmations) | `user.go` l. 151–163, `mfa.go` enrol check | W-2 |
| F27 | `updateUser({ email })` for an address that has an account returns `email_exists` | `user.go` l. 134–138 | W-7 |
| F28 | The email send limit is **per project**, not per user or IP | https://supabase.com/docs/guides/auth/rate-limits | W-6 |
| F29 | The rate-limit docs list `/auth/v1/user` at 30 per 5 min per IP; the server attaches a limiter only to `PUT /user` | Rate-limits guide; `api.go` l. 293–294 (Jana) | W-8 (*unverified* which is true on the hosted project) |
| F30 | "Allow new users to sign up = off" blocks a first-time Google sign-in (`signup_disabled`). A Google sign-in for an address removes that user's other **unconfirmed** identities | `external.go` l. 366, ~l. 441 (Jana) | R-32's order; pre-account takeover is contained |
| F31 | CAPTCHA applies to sign-up, recover, resend, magic link, OTP, the password grant, web3, passkey and SSO; **not** to the PKCE, refresh or id_token grants, or to `/authorize` | https://supabase.com/docs/guides/auth/auth-captcha; Auth server CAPTCHA middleware l. 247–308 (Jana) | A CAPTCHA would sit on `auth.html` only, but it is a third-party script on the auth origin, against R-21 (T-7) |
| F32 | Free plan: **two free projects**; API and database logs kept 1 day (Pro 7); log drains Pro and above. Auth-log retention on Free is *unverified*. Optional `auth.audit_log_entries` records IPs for some events | https://supabase.com/docs/guides/platform/billing-on-supabase, `observability/logs` guide (Jana, Bastian) | The dev project uses the second slot, so a second production project (Eero's X2) is out. T-14 |
| F33 | Non-TOTP MFA (phone, WebAuthn and passkeys) is the paid Advanced MFA add-on | Supabase billing page (Jana) | Passkeys are not a Free step-up (R-26) |
| F34 | **A browser following a redirect whose `Location` has no fragment gives it the request's fragment.** The Fetch Standard's "location URL" algorithm, step 4: "If *location* is a URL whose fragment is null, then set *location*'s fragment to *requestFragment*", with the note that this follows HTTP's redirect model | WHATWG Fetch Standard, https://fetch.spec.whatwg.org/#concept-response-location-url (read from its official source, `fetch.bs` in https://github.com/whatwg/fetch, `main`, 2026-12-01). *RFC 9110 §10.2.2 itself is unverified: rfc-editor.org, httpwg.org and datatracker.ietf.org were not reachable from this session* | N-10: R-21's "no cross-origin redirect" stands |

---

## 4. Threats and controls

Each row: threat → planned control → residual. STRIDE letter in brackets. "N-x" and "W-x" mark findings of my reviews; "T-x" a threat the plan listed.

### T-1 A console-grade session outside the console [S, I, E]: three layers (R-20…R-26)

**The problem (W-1, N-8).** Without `aal2` (removed with TOTP, R-34), any session for the owner's Supabase user is a console credential unless something else stops it. Same-origin code can make one without her help: it sends the browser to `/auth/v1/authorize?provider=google&prompt=none&redirect_to=<any path on the Site URL host>` with no `code_challenge` (F8, F19, F20, F21). If Google answers silently, the full session, refresh token included, lands in the fragment of a page that code controls. A `persistSession: true` client would also broadcast every session it holds (F2). **Option D alone doesn't fix this**: one Supabase project means a token minted anywhere is valid everywhere.

**Layer 1: placement (R-20, R-21, R-22).**

| Vector | Control | Test (build) |
|---|---|---|
| Proposal-editable code on the origin that receives tokens | The auth site serves only output built from deny-listed sources and npm packages: no `index.html`, no main-bundle chunk, no service worker, no manifest (R-21 (1)) | `guard:src`: the closures of `src/console/main.ts` and `src/auth/main.ts` ⊆ `WRITE_DENY` ∪ npm packages. `guard:dist` per output: `dist-auth/` holds exactly `console.html`, `auth.html`, their hashed assets and the site's headers and redirects files (V2-C7) |
| A minted session sent to the main site (N-8) | Site URL = `https://<auth-host>/auth/callback`; the allow-list has exactly four `<auth-host>` URLs; **`<main-host>` appears nowhere in Supabase** (R-22). A `redirect_to` on the main host fails validation and falls back to the Site URL on the auth site | Dev project: an authorize request with `redirect_to=https://<main-host>/x` lands on `<auth-host>/auth/callback` (Tess) |
| Tokens arriving in a fragment on any auth-site path | Every unknown path gets `auth.html`, which **first** strips `#…` with `history.replaceState`, refuses fragment tokens and never calls `setSession` from the URL. A `code` on any path other than the two callbacks is stripped and ignored (V2-C5) | E2E: `<auth-host>/anything#access_token=SENTINEL` leaves no fragment, no storage write and no network call carrying the sentinel |
| **A fragment carried off the auth site by a redirect (N-10)** | **The auth site never answers with a 3xx to another origin, on any path** (R-21 (2)). Browsers copy the request fragment into a redirect target that has none (F34) | `curl -I` on a path list (root, unknown paths, trailing slashes, `/console`, `/console/`, `/auth`, `http://` and the `*.netlify.app` name): no `Location` on a host other than `<auth-host>`. Netlify's own redirects (HTTP → HTTPS, the `*.netlify.app` name or a domain alias → the primary domain) stay on the auth site as long as **`<auth-host>` is the auth site's primary domain**; Nell confirms (R-38) |
| A main-site page opening or framing the auth site | Different origin; COOP `same-origin` on the whole auth site severs any opener handle; `frame-ancestors 'none'`; both entries refuse to start unless `location.origin === AUTH_ORIGIN` and `window.opener === null` (R-21 (3)) | E2E: `window.open("https://<auth-host>/console")` from the main site gets a closed handle or the refusal state. *Unverified: browser COOP semantics (MDN not reachable); the test is the proof* |
| A main-site page reaching the console API | Guard step 1: `Sec-Fetch-Site: same-origin` and `Origin == URL` of the auth site. A main-site page is `same-site` at best and gets 403 `forbidden` before any token, lockout or Supabase work | Function test: `Sec-Fetch-Site: same-site` with a valid owner token → 403 `forbidden`, and the lockout counter is unchanged |
| Service worker | The auth site has none. The main site's `src/sw.ts` (deny-listed) is network-only for `/login`, `/signup`, `/account*`, `/console*` and `/auth/*`, and bypasses any GET carrying OAuth parameters (V2-C6, R-37) | Kit's SW routing tests |

**Layer 2: custody (R-23).**

| Vector | Control | Test (build) |
|---|---|---|
| Storage, cookies or `BroadcastChannel` on either entry | Both entries use `persistSession: false`, `autoRefreshToken: true`, `detectSessionInUrl: false`. Nothing in `localStorage`, IndexedDB or cookies, and no channel (F2, F3, F22) | Canary unit test on the pinned auth-js: the client's `broadcastChannel` field is `null` and `persistSession` is false (it reads a private field on purpose, so it fails loudly when auth-js changes). `guard:src` forbids `persistSession: true`, `BroadcastChannel`, `localStorage`, `indexedDB`, `document.cookie`, `cookieStore`, `postMessage`, `window.open` and `caches.` in both closures (R-40) |
| The PKCE verifier | Our own leg in `src/auth/oauth.ts`: S256 verifier from WebCrypto, kept in that tab's `sessionStorage` under `pb-pkce-console` or `pb-pkce-public` as `{ verifier, createdAt, next }`; read and **deleted before the exchange**; refused if missing or older than 5 min; `POST /auth/v1/token?grant_type=pkce`; `setSession` on the memory client; `replaceState` strips `code`. `sessionStorage` may appear only in `oauth.ts` (R-23, R-40) | E2E instrumentation (Playwright `addInitScript`, before any page script) wraps the `BroadcastChannel` constructor and `postMessage`, `Storage.prototype.setItem`, `IDBObjectStore.prototype.put/add`, the `document.cookie` setter, `window.postMessage` and `CacheStorage.put`. With `/authorize`, `/token` and `/user` route-mocked to return sentinel tokens, run Google sign-in, unlock, a clock-forwarded refresh, Approve, lock and sign-out on both entries. No recorded value contains a sentinel or a JWT-shaped string; the only key ever written is the entry's `pb-pkce-*` key, and it is gone after the callback; no `code` or `#` is left in `location` |
| A listener in another tab | Nothing is broadcast | A second page (on the main site, and another on the auth site) subscribes to every channel name the instrumentation saw, plus `sb-<ref>-auth-token` and `pb-auth-public`, and receives nothing |
| Fallback | Stock supabase-js PKCE (`storage: sessionStorage`, a per-entry `storageKey`) only if our leg fails the real-project check. Acceptable then because R-21 leaves only our code on the auth origin; it broadcasts within that origin (F23) and keeps the session across a reload in that tab | The isolation tests above, re-scoped |

**Layer 3: a factor Supabase and Google can't issue (R-25, R-26).**

| Vector | Control | Test (build) |
|---|---|---|
| Any owner session that was not unlocked: minted silently (N-8), stolen or phished elsewhere, or from an `auth.html` sign-in | Guard step 6 on every `read`, `write` and `approve` route: `auth/unlock/<sha256(session_id)>` exists (strong read), its `sub` matches, `unlockedAt` ≤ 8 h, `pwv` current, else 403 `unlock_required`. Every sign-in is a new session (F18), so it starts locked | Minted-session negative test: a fixture OAuth session for the `super_admin` gets 403 `unlock_required` on every console route; an unlock record for a different `session_id` doesn't count; a changed `CONSOLE_PASSWORD_HASH` or `SESSION_SECRET` voids every record (`pwv`) |
| A password-phished Supabase session | `/unlock` requires an `amr` entry with method `oauth`, otherwise 403 `password_failed` with no scrypt and no lockout count (R-25 (2)). A password identity can never unlock the console | Unit: `amr` `[{password}]` → 403 `password_failed`, no lockout write |
| A token of the unlocked session itself, used by someone else | Approve asks for the console password **every time** (R-26). Read and write routes stay usable with that token for ≤ 8 h, or until `lock` | Residual: see §8 item 7 |

**Damage limits if one layer fails:** a stolen unlocked token can chat, start jobs and reject for at most 8 h (or until sign-out calls `lock`) but can't Approve. A stolen locked token gets 403 `unlock_required` after the role read. Access tokens live ≤ 10 min, and every POST checks the session with Supabase (step 4).

*Superseded B2 design (history):* a same-origin `console.html` with `aal2` on every route and a single-use TOTP on Approve; `auth.html` sessions in `sessionStorage`, broadcast and accepted as "exposed" because they were `aal1`. The owner's Wave D choices (no TOTP, Google on the console) removed the `aal2` boundary, which is what W-1 found.

### T-2 Role escalation [E]

Unchanged (V2-C3, R-12). **With sign-ups on, strangers hold `authenticated` tokens, so every row here faces real adversaries.**

| Vector | Control |
|---|---|
| An `UPDATE` policy, or a table-level `UPDATE` grant left in place | No write policies; `revoke all on public.profiles from anon, authenticated`; then `grant select on public.profiles to authenticated` only. Revoking a column privilege leaves a table-level one in force, so revoke at table level |
| A trigger bypass | `before insert or update` trigger (`security invoker`) raises unless `current_user = 'postgres'` when `role` differs from `'user'` on insert or changes on update; `id` is immutable |
| `raw_user_meta_data` at sign-up (`{"role":"super_admin"}`) | `private.handle_new_user()` inserts the literal `'user'` and never reads either metadata column. It now runs for **every** client sign-up |
| Authorizing on `user_metadata` or the JWT `role` claim | Forbidden. The JWT `role` is the Postgres role (`authenticated`) |
| A `security definer` function that writes `profiles` | Only `handle_new_user()`, in the non-exposed `private` schema, `set search_path = ''`, execute revoked. Migration lint fails on any other |
| New objects auto-exposed (F10) | "Automatically expose new tables" off; Security Advisor clean **before sign-ups open** (R-31 launch gates) |
| Anonymous sign-ins | Off; the verifier rejects `is_anonymous === true` |
| A view over `profiles` | None; any future view must be `security_invoker` |

Proof: `knowledge/supabase-auth-engineer/examples/02-profiles-rls.mjs` with its negative controls. Tess's route × actor matrix adds a client (`user`) token on every console route, `/unlock` included: 403 `role_required`, and a snapshot test checks that the body is only the error envelope.

### T-3 Token forgery or confusion [S]

V2-C1 steps 2–3b are the contract; this is my review of it. Implementation: `netlify/functions/_lib/auth-supabase.ts` (R-4), `jose` pinned exactly plus our own checks. **No `getClaims` and no supabase-js on the server.**

- **Bearer shape (step 2, 401 `unauthorized`):** `Authorization: Bearer <jwt>` only; never a token from a query, body or cookie. One header, three base64url segments, ≤ 4 KB. Header `alg` must be `ES256` and `kid` present, checked **before any fetch**. Reject `none`, every `HS*` and RS256. Never call `getUser` as an `HS*` fallback.
- **JWKS:** fetched with `deps.fetch`, only from the host in `src/content/supabase-config.ts` (R-1); module cache ≤ 10 min; an unknown `kid` triggers at most one refetch per 60 s, then 401; 5 s timeout; unreachable or 5xx → 503 `auth_unavailable`.
- **Verify (step 3, 401 `unauthorized`):** `jwtVerify(token, createLocalJWKSet(jwks), { algorithms: ["ES256"], issuer: "<SUPABASE_URL>/auth/v1", audience: "authenticated", clockTolerance: 30, requiredClaims: ["exp","iat","sub","session_id"] })`, then `iat ≤ now + 30 s`, `role === "authenticated"`, `sub` and `session_id` UUIDs, `is_anonymous !== true` (N-6, adopted in V2-C1). `aal` may be parsed but is **never authorized on**.
- **8 h absolute (step 3b, 401 `session_expired`):** `now − min(amr[].timestamp) ≤ 8 h`; an `amr` that isn't a non-empty array of `{ method, timestamp }` fails here. Since every sign-in is a new session (F18), this is 8 h from the Google sign-in.
- **Order after verify (R-8 order, R-27 codes):** step 4 `GET /auth/v1/user` on every POST (401 `unauthorized`; may narrow to `unlock`, `approve` and job start after the W-8 check, R-35) → step 5 role read (403 `role_required`) → step 6 unlock (403 `unlock_required`) → handler. `unlock` and `lock` run steps 1–5 only. A 401 wins over a 403; every 401 carries `WWW-Authenticate: Bearer`. The role check runs before the unlock check and before any scrypt, so a client never reaches the password or the lockout.
- Owner step after the soak: disable the legacy `anon` and `service_role` keys, wait the JWT expiry plus 15 min, then revoke the legacy JWT secret (R-29).

### T-4 Open redirect in the callback or `next` [S, I]

- `next` accepts only a same-origin **relative path**, scoped per entry: `safeNext(raw, origin, entry)` in `src/auth/redirects.ts` (V2-C5, V2-C9). It must start with a single `/`, not `//` or `/\`, have no scheme, no `%2f`/`%5c`, no control characters, and `new URL(next, origin).origin` must equal `AUTH_ORIGIN`. The console's `next` stays under `/console`. `knowledge/supabase-auth-engineer/examples/03-redirects-and-pkce.mjs` is the test.
- `next` is carried in the PKCE record (`{ verifier, createdAt, next }`), not in the URL Supabase sees.
- **N-3 (F8), revised:** any path on the Site URL's host is a valid `redirect_to`. With the Site URL on `<auth-host>` and R-21 in force, every such path is deny-listed code that strips fragments and never redirects off-site. That is what makes "any path" safe, not the allow-list.
- Allow-list (R-22): exactly `https://<auth-host>/auth/callback`, `/auth/confirm`, `/auth/reset-password` and `/console/callback`. No wildcards, no Netlify preview pattern (D-004), `localhost` only in the dev project. Email templates use `{{ .RedirectTo }}`, never `{{ .SiteURL }}` plus a path; the code always passes `redirectTo` and `emailRedirectTo` built from `AUTH_ORIGIN`.

### T-5 OAuth login CSRF and PKCE [S]

- **Our own PKCE leg (R-23)** on both entries. Our code builds the authorize URL, so `code_challenge_method=s256` is always present: the unit test asserts it, and WebCrypto is required (no `plain` fallback; we're HTTPS-only).
- The code is valid 5 min and once (PKCE guide). The verifier lives only in the starting tab's `sessionStorage`, is deleted before the exchange and is refused after 5 min. Each entry has its own key, so a console-started code that lands on `auth.html` can't be exchanged there.
- **Login CSRF is harmless (Eero, Wave D).** A code from an attacker-started flow has no verifier in the owner's tab, so the exchange is refused. Even if an attacker managed a leg that landed on `/console/callback`, it could only sign the owner into **her own** console (in memory, still locked), or sign her into the attacker's `user` account, which gets the not-owner screen. On `/login`, a client signed into an attacker's account sees an empty account: accounts hold no client data today. Revisit when accounts gain a feature.
- Fragment tokens (the implicit flow, F19) are refused and cleared on every auth-site path (T-1 layer 1).

### T-6 Account enumeration [I]

- **Sign-ups are on (R-31), so this is live.** "Confirm email" **and** "Confirm phone" both on, or `signUp` returns `User already registered` (F13, R-33).
- Reset: `resetPasswordForEmail` never reveals existence; one message in the UI.
- Sign-in errors: one generic message for every failure.
- **W-7 (Low, accepted):** any signed-in client can test whether an email has an account with `updateUser({ email })`, which returns `email_exists` (F27). Bounded only by Supabase's per-IP limits. Accept; the UI maps it to a generic message.
- Console: a client, a missing profile row and a failed role read all get the **same** not-owner screen. The role check runs before any handler work.

### T-7 Brute force [S]

- **The console password** (R-25, R-26): guesses are possible only with a valid `super_admin` token (steps 1–5 run first) and an `oauth` `amr`. Unlock is rate limited to **5 per 60 s per IP**; unlock and Approve share the v1 IP lockout (**10 failures in 15 min lock that IP for 15 min**, key `auth/lockout/<HMAC(k_ip, ip)>`). Every failure is one generic 403 `password_failed`, never a 401. The password is new, at least 16 random characters from a password manager, and used nowhere else (R-28). scrypt N=2^17, r=8, p=1 (v1 `verifyPassword`).
- A main-site page can't reach `/unlock` (step 1, 403 `forbidden` before the lockout), so under D it can't trip her lockout. A lockout nuisance needs her token.
- **Client passwords:** Supabase's limits only (`/auth/v1/token` 150 per 5 min per IP, F11). Minimum length 12; no leaked-password check on Free (F14). A guessed client password opens only that client's empty account.
- **No CAPTCHA at launch (R-31).** It would cover sign-up, reset and the password grant on `auth.html`, not the console's Google leg (F31). But it is a third-party script on the auth origin, which breaks R-21 (1), and it costs WCAG 2.2 SC 3.3.8. **CAPTCHA later only with my ruling**, on any of these triggers: Supabase's email limit is hit, Auth logs show bursts of unconfirmed sign-ups, or a complaint arrives. Options then: Turnstile on `auth.html` only through a human CSP commit, or a sandboxed widget (*unverified*).
- *Superseded:* TOTP guessing (15 per minute per IP) as the control.

### T-8 Phishing [S]

- **A proposal that edits sign-in code** (pages, callbacks, the Supabase URL, the publishable key, the auth host): blocked by the deny-list (§6). The main site can't change what the auth site serves.
- **A fake console-password prompt on the main site (residual).** A proposal-editable page on `<main-host>` can still *draw* "Session expired, enter your console password". Controls:
  1. **D:** the real prompt exists only at `https://<auth-host>/console`, so the address bar differs.
  2. **A password manager entry saved for `<auth-host>`.** The owner fills the console password only by autofill. *Unverified: whether password managers match the exact host or the whole registrable domain* (plan §7.6, owner + Bastian at setup). If `<auth-host>` is a subdomain of the main domain and her manager matches by domain, it may offer the password on the main site too. At setup she sets the entry to match the exact host, if her manager offers that, and we test it once on both hosts. A `*.netlify.app` auth host is a different registrable domain (*unverified that `netlify.app` is on the Public Suffix List*).
  3. **The review rule** (`llm-agent-security`): no password prompt anywhere except `/console` on the auth site.
  4. **Habit (runbook):** type the console password only when the address bar shows `<auth-host>/console`. Any other request for it is phishing.
- A phished console password alone opens nothing: it also needs her Google session on the auth site, unlocked there. With her Google account **and** the password, an attacker has the console. That is why Google 2-Step Verification (passkey preferred) is an owner step (R-33).
- *Superseded:* "any request for an authenticator code outside `/console` is phishing" (no codes exist now).

### T-9 What the publishable key and a client account can do [I, E]

**Client accounts are real now (R-31).**
- Signed out (`anon`): Auth endpoints (sign-up, sign-in, reset, resend, OTP). `signUp` creates an `auth.users` row and, through the trigger, a `profiles` row with `user`, even before confirmation; each call can send email (W-6) and uses database space. **We grant `anon` nothing** in the Data API.
- Signed in (`authenticated`): read its own `profiles` row; change its own email (with confirmations), password and `user_metadata` (never read by us, F17); sign out. MFA enrolment is switched off in the dashboard (R-33; *unverified* that it can be). Console routes: one REST call (plus one Auth call on POST), then 403 `role_required` (R-35).
- Must stay off or empty: Storage buckets, Realtime publications, Edge Functions, any other table, view or function in an exposed schema (D-009). Before sign-ups open: Security Advisor clean, and the default-privileges query in the Securing your API guide returns no rows for `public`.

### T-10 A secret key reaching the build or `dist/` [I]

We hold none, so the risk is someone adding one. Controls: §6.3 secret patterns in `guard:src`, `guard:dist` (both outputs) and `guard:release`; the banned env names; no Supabase secret in Netlify at all, on either site. Supabase's browser block (F9) is a backstop, not a control. **Under D the main site's build holds no console secret after the soak** (R-28), which shrinks ADR-008's H-1 residual.

### T-11 Session lifetime and logout [S]

- **Free plan (R-33):** no time-box, no inactivity timeout, and refresh tokens never expire (F11-adjacent, sessions guide).
- Server limits: **8 h absolute** from the oldest `amr` (step 3b; one sign-in = one session, F18) and the **8 h unlock** (`unlockedAt`, step 6). JWT expiry 10 min (R-6).
- UI: **30 min idle** calls `lock`, then signs out. Memory-only sessions end with the tab or a reload, on both entries (owner §6.1).
- Sign-out: `lock`, then `signOut({ scope: "global" })`, falling back to `local` offline (F15, R-6).
- There is no server-side idle timeout. On GET routes a signed-out session stays usable until the access token expires (≤ 10 min), unless `lock` already deleted the unlock record. POST routes check the session every time (step 4, unless narrowed by R-35).
- Chat checks once before the stream (≤ 60 s). Jobs carry `actorId` only; the background function makes no Supabase call. Approve re-checks everything.

### T-12 Supabase or Google outage; a paused Free project [D]

- Functions fail closed: JWKS, `/auth/v1/user`, the role read or the unlock record unreachable, 5xx or timed out (5 s) → 503 `auth_unavailable`. Never a fallback to "allow". `upstream_error` stays GitHub and Claude only.
- **A paused Free project (F12)** now blocks **the console and client sign-in and sign-up**. Booking, the planner and the forecast on the main site are unaffected. The owner acts on Supabase's warning email; there is no keep-alive pinger (it would need an anon-readable database object, which needs a new decision). Whether Auth-only traffic counts as activity is *unverified* (Jana).
- **Google outage, or a lost Google account:** the console is closed (Google only, R-24). Break-glass: GitHub web edits by the owner, then a normal deploy; during the soak, an Instant rollback of the main site gives the v1 console back (R-29).
- **W-8 (R-35):** if `GET /auth/v1/user` counts toward Supabase's per-IP limit (F29), Netlify's shared egress IPs could produce 429s and then 503s. Build-time check on the dev project (Tess); if it counts, step 4 narrows to `unlock`, `approve` and job start, and I re-rule.

### T-13 Account deletion and data-subject requests [I]

- No secret key, so the app can't delete users. The owner deletes them in the Supabase dashboard; `on delete cascade` removes the `profiles` row.
- **Requests arrive by a `mailto:` link** on `/account` ("Email a deletion request", no personal data prefilled; Wren AX-7). **Never through Netlify Forms**: that would put account data into the booking store (D-002).
- Deleting an account doesn't delete that client's session requests in Netlify Forms unless they ask (R-36, Dawn).
- Retention: I recommend deleting accounts unused for **12 months**. Unconfirmed accounts may never be cleaned up automatically (*unverified*), so their handling is an owner decision and a launch gate (R-31, R-36).

### T-14 Logs [I]

- Ours: never log access or refresh tokens, `Authorization` headers, PKCE codes or verifiers, `token_hash`, **the console password or the unlock and Approve request bodies**, emails or Google names. Log `actorId` (the `sub` UUID) only where needed (audit), request ids and error codes. Supabase errors are mapped to our codes; their bodies are never echoed.
- Supabase's: Auth logs hold IPs and emails, viewable only in the dashboard. API and database logs are kept 1 day on Free (F32); **Auth-log retention on Free is unverified**. `auth.audit_log_entries`, if enabled, stores IPs in the database. The privacy notice says Supabase keeps its own sign-in logs with IPs (R-36).

### Findings

**Wave D findings (my report, ruled in plan §7):**

| ID | Sev. | Where | Problem | Ruled by · status |
|---|---|---|---|---|
| **W-1** | **Critical (design)** | Owner answers 4 + 5 (plan §6) against the superseded R-3 and the old V2-C1 step 6 (`aal2`, removed) | Without `aal2`, any owner session minted on a page that runs proposal-editable code is a console credential, and one can be minted silently (N-8) | R-20…R-26: placement, custody and the console-password unlock. **Closed by design; proven by the T-1 tests** |
| **W-2** | High | F26 | With no verified factor, an aal1 session can set or change the password, enrol a factor (which would invalidate her other sessions) and change the email (with confirmations) | R-33: MFA enrolment off, Secure email change on, manual identity linking off, security notification emails on (if Free has them, *unverified*). The console never accepts a `password` `amr` for unlock (R-25). **Contained** |
| **W-3** | Medium | `reauthenticate` as a step-up | The nonce gates only password updates; no claim records it (F25) | R-26: rejected |
| **W-4** | Medium | Google `prompt=login` / `max_age` as a step-up | `login` isn't a Google value; Supabase's JWT has no Google `auth_time`, so the server can't verify a re-auth (F21) | R-26: rejected |
| **W-5** | Medium | Stock supabase-js PKCE that survives a redirect | Needs `persistSession: true`, which stores and broadcasts the session (F2, F23) | R-23: our own leg; stock PKCE only as the fallback, acceptable on the auth origin alone |
| **W-6** | Medium (availability) | Sign-ups on | The email limit is per project (F28), so anyone can starve confirm and reset mails. The console needs no email | R-31: custom SMTP on its own subdomain, limit raised only as needed, CAPTCHA triggers (T-7). **Residual** |
| **W-7** | Low | F27 | `email_exists` lets a signed-in client test whether an address has an account | **Accepted** (T-6) |
| **W-8** | Low (*unverified*) | F29 | Shared egress IPs could hit the per-IP limit on `/auth/v1/user` → 503 | R-35: dev-project check; step 4 may narrow |
| **W-9** | Process | `docs/decisions.md` D-009 | The owner's answers contradicted the recorded decision | R-19: D-009 amendment A1 (Wave D), drafted by Eero, committed by a human before any build |

**New in Wave D (from merging the reports, R-34):**

| ID | Sev. | Problem | Fix · test |
|---|---|---|---|
| **N-8** | **High (design)** | **Silent mint through the implicit flow (Jana).** Code on the Site URL's host can navigate to `/auth/v1/authorize?provider=google&prompt=none&redirect_to=<any path>` with no `code_challenge` (F8, F19, F20, F21). If Google answers silently, the owner's full session arrives in that page's fragment, with no click | Site URL and every allow-listed URL on the auth host (R-22); only deny-listed code there, which strips fragments (R-21); the unlock (R-25). Dev-project check: does Supabase forward `prompt=none`, and does the mint complete (*unverified*, plan §7.6) |
| **N-9** | Medium (design) | **Any `otp` session would satisfy an email step-up.** `POST /verify` issues `otp` for confirm and recovery links too (F24), so any emailed link the owner opens would produce a step-up-grade session | The email step-up was rejected (R-26). Recorded so it isn't reintroduced |
| **N-10** | **High (design)** | **A fragment carried through a cross-origin redirect.** A 3xx whose `Location` has no fragment inherits the request's fragment (F34, verified for browsers in the WHATWG Fetch Standard; RFC 9110 §10.2.2 *unverified*). An implicit-flow `#access_token` landing on an auth-site path that redirected to the main site would hand the token to proposal-editable code | R-21 (2): the auth site never answers with a 3xx to another origin, on any path; `<auth-host>` is the auth site's primary domain; the `curl -I` test in T-1 |
| **N-11** (proposed, not ruled) | Low | If `<auth-host>` is a subdomain of the main domain, the two sites are same-site. Same-site pages can join one origin only if **both** set `document.domain`; deny-listed auth-site code never does, and modern browsers key agent clusters by origin by default (*unverified: MDN not reachable*) | Cheap backstop: add `document.domain` to the forbidden list in the isolation guard (V2-C7), and send `Origin-Agent-Cluster: ?1` on the auth site (V2-C6). Conrad pins or declines |

**Earlier findings, with their status after Wave D:**

| ID | Sev. | Problem (short) | Status |
|---|---|---|---|
| N-1 | High (design) | `persistSession: true` broadcasts the full session (F2) | **Stands**, closed by R-23 and its tests |
| N-2 | Medium | `getClaims` checks signature and `exp` only (F4) | **Stands**, closed by R-2 / T-3 |
| N-3 | Medium | Any path on the Site URL host is a valid redirect (F8) | **Stands**, revised in T-4: R-21 + R-22 |
| N-4 | Medium | A 5-minute TOTP window would authorize every Approve | **Moot (R-34):** no TOTP. The console password is typed on every Approve |
| N-5 | High | An MFA verify on a broadcasting page creates a fresh `aal2` session | **Moot (R-34):** MFA is off everywhere and no file calls `mfa.*` (R-24); no page broadcasts (R-23) |
| N-6 | Medium | `jose` skips future-`iat` and missing-`exp` checks unless told to | **Adopted** in V2-C1 step 3 (`requiredClaims`, `iat ≤ now + 30 s`) |
| N-7 | Low | Non-TOTP `aal2` methods and the step-up | **Moot (R-34)** |
| L-8 (v1) | Low | `auth/lockout/*` records are never purged (`_lib/jobs.ts:613`, `_lib/auth.ts:228-240`) | **Stands** as a separate v1 fix (R-10, owner question still open). **In v2 the lockout stays and the reaper purges expired records permanently** (R-30, V2-C8) |

---

## 5. Rulings (Planned (D-009, not built))

### Q1 · Token custody → **R-20, R-21, R-22, R-23**

Option D (two sites) **plus** memory-only sessions on both auth-site entries, with our own PKCE leg and stock PKCE as the fallback. The controls and tests are T-1 layers 1 and 2. Option C (cookies, a BFF) stays rejected: an ambient cookie lets any same-origin script use the session and brings CSRF back (F16). Option A (library defaults) leaves every T-1 vector open.

*Superseded (B2, R-3):* "B+", a same-origin `console.html` with email, password and TOTP, no Google, and `auth.html` sessions in `sessionStorage` accepted as exposed `aal1` sessions. My Wave A draft's PKCE helper is back as `src/auth/oauth.ts`.

### Q4 · Role escalation: **unchanged** (R-12, V2-C3)

1. Revoke at table level, then grant only `select` to `authenticated`; `anon` gets nothing.
2. A `security invoker` trigger guard that only `postgres` passes, for role changes, non-`user` inserts and `id` changes.
3. `private.handle_new_user()`: `security definer`, `set search_path = ''`, always `'user'`, `on conflict (id) do nothing`, execute revoked, never reads metadata.
4. Lint: no other `security definer` function names `profiles`; no write policy; RLS on; anonymous sign-ins off; "Automatically expose new tables" off; Security Advisor clean.

Each rule closes one T-2 vector and has its own test. Sign-ups on make them matter more.

### Q5 · What replaces the removed `aal2` check and the Approve step-up → **R-25, R-26**

- **Unlock (R-25):** `POST /api/console/unlock { password }` → guard 1–5 → `oauth` `amr` → strict body (≤ 1,024 chars) → lockout → scrypt → write `auth/unlock/<sha256(session_id)>` = `{ sub, unlockedAt, pwv }` → 204. Guard step 6 checks the record on every other console route (403 `unlock_required`). `POST /api/console/lock` deletes it.
- **Approve (R-26):** guard 1–6 → strict body `{ password }` → 404 → 409 → lockout → scrypt (403 `password_failed`, counted, no lock taken, no GitHub call) → 60 s lock → policy and content re-run → commit → audit with `actorId`. No step-up record: each Approve carries its own proof.
- Why the console password ranks first (my Wave D §2): it stops a stolen token and a phished Google or Supabase password, and it stops silent minting and session-riding. It doesn't stop a fake prompt (T-8). Rejected: a fresh password `amr`, a fresh Google re-auth (W-4), an email one-time code (N-9, W-6, and her inbox is likely the same Google account), the `reauthenticate` nonce (W-3), passkeys (F33), and no step-up at all.

*Superseded (B2, R-5):* `aal2` on every route and a fresh, single-use TOTP on Approve with a consumed Blobs record. The code names from that design are removed (R-27).

### Q6 · CSRF: **drop the CSRF token; keep the origin checks** (R-13 stands)

A bearer token from memory isn't ambient, so a cross-site page can't use it. Keep `Sec-Fetch-Site: same-origin` and `Origin ==` the **auth site's** URL on every console route (step 1: `Origin` required on POST, checked on GET when present; 403 `forbidden`). A main-site page is `same-site`, not `same-origin`, and fails. `checkSameOrigin` moves to `_lib/auth-guard.ts`; `_lib/csrf.ts`, `X-CSRF-Token`, `__Host-csrf` and the code `csrf_failed` retire. No cookie fallback, no dual mode, **no CORS headers** on `/api/console/*`.

### Q7 · CSP and network → **one CSP per site** (R-13 as amended, V2-C6)

- **Main site:** the v1 CSP unchanged; `connect-src 'self'` with **no** Supabase host.
- **Auth site** (one header, whole site): `default-src 'self'; connect-src 'self' https://<project-ref>.supabase.co; img-src 'self' data:; style-src 'self'; script-src 'self'; frame-ancestors 'none'; form-action 'self'; base-uri 'self'`. Never `*.supabase.co`, `https:`, `*` or a Google host: the OAuth hops are top-level navigations (*unverified against MDN/CSP3; Tess's CSP test proves it*).
- Auth site, every path: `Cross-Origin-Opener-Policy: same-origin`, `Referrer-Policy: no-referrer`, `Cache-Control: no-store` on HTML, `X-Robots-Tag: noindex`, HSTS.
- The CSP guard (`tests/guards/lib.mjs:637`) checks each site's `connect-src` exactly, in the same human commit as the config files.
- *Superseded:* "one site-wide CSP" with the Supabase host (B2).

### Q11 · Brute force → **R-31** (no CAPTCHA at launch) and **R-25** (the console-password lockout)

See T-7. Keep `config.rateLimit` on every function; unlock 5 per 60 s per IP; the v1 lockout on unlock and Approve; CAPTCHA only after abuse and my ruling. *Superseded:* "TOTP is the control".

### Q12 · Sessions: **server-enforced limits** (R-6 as amended)

See T-11: 10 min JWT; 8 h from the oldest `amr`; 8 h unlock; 30 min UI idle → `lock` + sign-out; `global` sign-out, `local` offline; `GET /auth/v1/user` on every POST. The Pro-only time-box and inactivity timeout are dropped (Free). Refresh-token reuse detection stays on.

### Q13 · Who registers → **R-31: sign-ups ON**

The owner chose sign-ups on. Required before they open (R-31's launch gates): custom SMTP set and its limit raised; the privacy notice published; `{privacyEmail}` and `{deletionDays}` answered; the owner is `super_admin` (R-32); Confirm email and Confirm phone on; the iPhone check recorded; unconfirmed-account handling chosen. Public links are plain absolute anchors to `AUTH_ORIGIN + "/login"` and `"/signup"` from `src/content/site-origins.ts`, in the footer of home, the planner and About only. The main site loads no Supabase code (R-21 (4)). *Superseded:* "sign-ups off at launch, no Log in or Sign up link" (R-14).

### Q15 · Proposal-editable code near credentials: **deny-list them** (§6)

The entries, `src/auth/**`, `src/console/**`, both constants files, `public/` shadows, nested Netlify config files and the auth site's config and scripts (R-40), plus the import-closure guard. Auth copy lives in `src/auth/copy.ts` (R-18).

---

## 6. For the v2 build plan: Planned (D-009, not built); don't edit `paths.ts` or `tests/guards/**` now

### 6.1 `WRITE_DENY` additions (`_lib/paths.ts`, matched on the lower-cased path; human commit; V2-C7, R-40)

```ts
/^src\/auth\//,                                   // memory clients, oauth.ts (PKCE leg), redirects.ts, auth pages, copy, CSS
/^src\/content\/supabase-config\.ts$/,            // project URL + publishable key; also in SERVER_RUNTIME_SOURCES
/^src\/content\/site-origins\.ts$/,               // MAIN_ORIGIN, AUTH_ORIGIN: a changed auth origin sends passwords elsewhere
/(^|\/)(console|auth)\.html?$/,                   // the isolated entries, wherever a copy appears
/^public\/(auth|login|signup|account)/,           // static files would shadow the routes (M-2 class)
/^supabase\//,                                    // migrations, policies, config, seed
/^src\/pages\/(login|signup|account|auth[^/]*)\.ts$/, // only if page loaders end up outside src/auth/**
/(^|\/)netlify\.toml$/,                           // nested copies too (the auth site's config)
/(^|\/)_(headers|redirects)$/,                    // nested copies too
// + the auth site's config directory and its ignore-build script, at the paths Nell names (R-38)
// + any second Vite config: its name must match the existing vite.config.* entry
```

Every entry gets accept and reject cases, with case variants, in `tests/functions/paths.test.ts` and `knowledge/security-expert/examples/01-path-policy.mjs`.

### 6.2 `READ_DENY`

Server auth modules are `_lib/auth-*.ts` (R-4): `auth-supabase.ts`, `auth-guard.ts`, **`auth-unlock.ts`** (replaces `auth-stepup.ts`), already covered by `_lib/auth*`. Backstop: `/^netlify\/functions\/_lib\/[^/]*(supabase|stepup|unlock)/`. They hold no secrets; the read-deny keeps an injected agent from mapping the gate. Browser auth code ships in `dist-auth/` anyway, so `src/auth/**` stays readable. If Nell's mechanism moves the console functions to another directory (R-38), the read-deny moves with them (Conrad re-pins V2-C7).

### 6.3 Guard patterns (`tests/guards/lib.mjs`; human commit, Tess)

| Addition | Value | Applies to |
|---|---|---|
| `SECRET_PATTERNS` | `/\bsb_secret_[A-Za-z0-9_-]{20,}/` | `guard:src`, `guard:dist` (both outputs), `guard:release` |
| `SECRET_PATTERNS` | A JWT-shaped literal whose decoded payload has `"role":"service_role"` or `"role":"anon"` fails; report every other JWT-shaped literal in `src/` and both outputs | all three |
| Bare-prefix grep | `sk-ant-|github_pat_|ghp_|sb_secret_` on `dist/` **and** `dist-auth/`. Not bare `service_role` (auth-js comments) | `guard:dist` |
| Banned env names | `SUPABASE_SECRET_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SERVICE_ROLE_KEY`, `SUPABASE_JWT_SECRET`, `VITE_SUPABASE_*` absent from `src/`, `netlify/`, `.env.example` and **every** `netlify.toml` | `guard:src` |
| Placement | `sb_publishable_` and the Supabase host only in `src/content/supabase-config.ts`, and only in `dist-auth/`. **`dist/` (main) has neither** | `guard:src`, `guard:dist` |
| Isolation | The closures of `src/console/main.ts` and `src/auth/main.ts` ⊆ `WRITE_DENY` ∪ npm packages; none of `persistSession: true`, `BroadcastChannel`, `localStorage`, `indexedDB`, `document.cookie`, `cookieStore`, `postMessage`, `window.open`, `caches.` (and `document.domain` if N-11 is pinned) inside them; `sessionStorage` only in `src/auth/oauth.ts`; no `mfa.` call, `listFactors` or `getAuthenticatorAssuranceLevel` anywhere in `src/`; the main bundle's links to the auth site come only from `site-origins.ts` | `guard:src` |
| Expected outputs | `dist/`: the v1 set, without `console.html` and `auth.html`. `dist-auth/`: exactly `console.html`, `auth.html`, their hashed assets and the site's headers and redirects files; no `index.html`, `sw.js` or `manifest.webmanifest` | `guard:dist` per output |
| Retired names (after cutover) | `__Host-session`, `x-csrf-token`, and the removed TOTP-era codes and keys (`step_up_required`, `mfa_required`, `auth/stepup`) absent from source. **`CONSOLE_PASSWORD_HASH` stays** (R-28) | `guard:src` |

### 6.4 Host pins (`RESTRICTED_HOSTS`)

- `"<project-ref>.supabase.co": ["src/content/supabase-config.ts"]` (R-1). Constants only, no imports, in `SERVER_RUNTIME_SOURCES`. The browser auth code and `_lib/auth-supabase.ts` import it. No `SUPABASE_*` env vars and no start-up comparison.
- **`"<auth-host>": ["src/content/site-origins.ts"]`** (R-40). Every other file, the main bundle included, imports `AUTH_ORIGIN`.
- Nothing added to `OPEN_HOSTS`: not `supabase.co`, `supabase.com`, `accounts.google.com` or `googleapis.com`. A look-alike (`<ref>.supabase.co.evil.test`, `<auth-host>.evil.test`) must fail.
- CSP guard per site: main `connect-src` = `'self'`; auth `connect-src` = `'self' https://<project-ref>.supabase.co`; both fail on `*.supabase.co`, `https:`, `*` or a Google host.

### 6.5 Env per site (R-28, V2-C4)

- **No new env vars** and no `SUPABASE_*` (R-1). No Supabase secret key, `service_role` key or JWT secret in Netlify, on either site, in any scope.
- **Auth site, permanently:** `ANTHROPIC_API_KEY`, `GITHUB_TOKEN`, `GITHUB_OWNER`/`REPO`/`BRANCH`, `JOB_INVOKE_SECRET`, `CLAUDE_DAILY_TOKEN_BUDGET`, **`CONSOLE_PASSWORD_HASH`** (the hash of the **new** console password, ≥ 16 random characters, used nowhere else) and **`SESSION_SECRET`** (derives exactly two keys with distinct labels: `k_ip` for the lockout and `k_pwv` for `pwv`; the cookie and CSRF keys retire). Functions scope, secret where v1 marks it so, **never team-shared**. A new fine-grained PAT and a new Anthropic key are recommended.
- **Main site:** only `OPEN_METEO_API_KEY` if one is bought. Its v1 console variables stay **only for the 14-day soak** (Instant rollback to the v1 console), then the owner deletes them and revokes the old PAT and key if new ones were made (R-29).
- Whether a Netlify site's build can see Functions-scoped variables on Free is still Nell's check (R-38 item 4). The auth site's build runs no proposal-editable code either way (V2-C11).

## 7. v1 controls S-1…S-8 under v2

| v1 | Fate | v2 |
|---|---|---|
| **S-1** secrets only in env, nothing in `VITE_*` | **Stays** | Plus: no Supabase secret anywhere; URL, publishable key and site origins in deny-listed constants files; console secrets on the auth site only (R-28) |
| **S-2** scrypt hash of the console password | **Stays, with a new job** | `CONSOLE_PASSWORD_HASH` is the **unlock and Approve factor** (R-25, R-26), permanent on the auth site, for a new password. `verifyPassword` and `timingSafeEqual` move to `_lib/auth-unlock.ts` |
| **S-3** `__Host-session` cookie, server-side session record, 30 min idle, 8 h absolute | **Goes** | Bearer JWT from memory; 10 min JWT; 8 h from `amr` (401 `session_expired`); the 8 h unlock record; 30 min idle in the UI. `auth/sessions/*` never exists on the auth site; the main site's v1 records are purged after the soak |
| **S-4** CSRF token, `Origin`, `Sec-Fetch-Site`, step-up password | **CSRF token goes; the rest stays** | `X-CSRF-Token`, `__Host-csrf` and `csrf_failed` retire (Q6). `Origin` and `Sec-Fetch-Site` stay (403 `forbidden`) in `_lib/auth-guard.ts`. The step-up password stays: typed on every Approve (403 `password_failed`) |
| **S-5** login rate limit and IP lockout; `rateLimit` everywhere | **Stays** | The v1 IP lockout guards unlock and Approve; unlock 5 per 60 s per IP; `config.rateLimit` on every function; the reaper purges expired lockout records (L-8 fixed for good, R-30). Client password limits are Supabase's |
| **S-6** budget counting | **Stays** | The auth site starts with a fresh daily counter |
| **S-7** Approve re-runs the path policy and content scan | **Stays** | Plus the §6.1 entries |
| **S-8** server-computed banners, generic errors, no PII in logs | **Stays** | Plus T-14: no tokens, codes, verifiers, passwords or emails in logs; `actorId` (UUID) in jobs, proposals and audit records, never an email |

## 8. Residual risks for the owner (after v2, if built as above)

1. **A fake console-password prompt on the main site** (T-8). The real one is only at `<auth-host>/console`. Fill the password from your password manager, set to match that exact address if it can; whether managers match the exact address or the whole domain is *unverified*.
2. **The console password is one knowledge factor after Google.** Guessing needs your Google session on the auth site and is limited to 5 tries a minute and 10 failures before a 15-minute lockout.
3. **Your Google account is the front door.** If it falls, an attacker gets your Supabase identity; the console password still stops them unless they have it too. If Google is down or your account is lost, the console stays closed (break-glass: GitHub web edits; during the soak, a rollback). Turn on Google 2-Step Verification, a passkey if possible.
4. **A stolen or minted session can still change account settings** (W-2): set a password, request an email change. Contained by the dashboard settings and the notification emails; recovery is in the dashboard.
5. **A paused Free project** blocks the console and client sign-in until you resume it. Booking keeps working.
6. **Open sign-ups:** anyone can drain the project-wide email quota (W-6), a signed-in client can test whether an email has an account (W-7), Supabase and your SMTP provider are new processors of client data, and deletions are manual.
7. **A token from your unlocked session** (from your own device, or a compromised dependency on the auth site) can chat, start jobs and reject for up to 8 h, but can't Approve.
8. **Isolation rests on tests and the browser's origin rules.** The PKCE verifier sits in `sessionStorage` for up to 5 minutes per sign-in; the token endpoint our leg uses was read in source, not in public docs, so supabase-js stays pinned and the leg is re-tested on every update.
9. **Up to 10 minutes after sign-out,** read-only routes may still accept the old token, unless sign-out already locked the session.
10. **W-8:** Supabase's per-IP limit on Netlify's shared addresses could cause short 503s (build-time check).
11. **N-10:** any future redirect from the auth site to another address would carry sign-in fragments with it. The rule "the auth site never redirects to another origin" must survive every later human commit to its config, and the `curl -I` test stays in the release checklist.
12. **Every diff is still read before Approve.** Nothing above replaces that.

## Sources

Read 2026-12-01. **supabase.com was not reachable from my session**, so the Supabase guides were read from their source files in the official `supabase/supabase` repository (`apps/docs/content/guides/…`) and from copies the orchestrator and Jana saved from supabase.com the same day:
- https://supabase.com/docs/guides/auth/sessions · https://supabase.com/docs/guides/auth/sessions/pkce-flow · https://supabase.com/docs/guides/auth/signout
- https://supabase.com/docs/guides/api/api-keys · https://supabase.com/docs/guides/security/rotate-leaked-api-keys
- https://supabase.com/docs/guides/auth/jwts · https://supabase.com/docs/guides/auth/jwt-fields · https://supabase.com/docs/guides/auth/signing-keys
- https://supabase.com/docs/guides/auth/auth-mfa · https://supabase.com/docs/guides/auth/auth-mfa/totp (history: the TOTP design)
- https://supabase.com/docs/guides/auth/rate-limits · https://supabase.com/docs/guides/auth/auth-smtp · https://supabase.com/docs/guides/auth/auth-email-templates · https://supabase.com/docs/guides/auth/redirect-urls · https://supabase.com/docs/guides/auth/auth-captcha
- https://supabase.com/docs/guides/auth/password-security · https://supabase.com/docs/guides/auth/passwords · https://supabase.com/docs/guides/auth/managing-user-data · https://supabase.com/docs/guides/auth/users
- https://supabase.com/docs/guides/database/postgres/row-level-security · https://supabase.com/docs/guides/database/postgres/column-level-security · https://supabase.com/docs/guides/database/postgres/roles · https://supabase.com/docs/guides/api/securing-your-api
- https://supabase.com/docs/guides/auth/social-login/auth-google · https://supabase.com/docs/guides/platform/free-project-pausing · https://supabase.com/docs/guides/platform/billing-on-supabase · https://supabase.com/docs/guides/telemetry/logs
- https://supabase.com/docs/reference/javascript/auth-signup · …/auth-signout · …/auth-getclaims · …/initializing

Code (official packages and repositories):
- `@supabase/auth-js` and `@supabase/supabase-js` 2.120.0 from https://registry.npmjs.org (`GoTrueClient.ts`, `lib/helpers.ts`, `lib/types.ts`, `lib/constants.ts`)
- Supabase Auth server, https://github.com/supabase/auth, master (`internal/api/{auth,user,mfa,logout,token,pkce,external,verify,reauthenticate,api}.go`, `internal/utilities/request.go`, `internal/models/{amr,sessions,factor,refresh_token}.go`, `internal/tokens/service.go`). *Unverified: that the hosted service runs exactly this code; the dev-project checks in plan §7.6 cover it*
- `jose` 6.2.19 from https://registry.npmjs.org, `dist/webapi/lib/jwt_claims_set.js` l. 71–101 (N-6)
- PostgreSQL GRANT reference from https://github.com/postgres/postgres (`doc/src/sgml/ref/grant.sgml`)
- WHATWG Fetch Standard, https://fetch.spec.whatwg.org/#concept-response-location-url, read from its source `fetch.bs` in https://github.com/whatwg/fetch (`main`) (F34)

Other: https://developers.google.com/identity/protocols/oauth2/web-server (saved copy, Wave D: `prompt` values) · https://genai.owasp.org/llm-top-10/ · the OWASP cheat sheets in `knowledge/security-expert/docs/`.

*Unverified (not reachable from this session):* RFC 9110 §10.2.2 (https://www.rfc-editor.org/rfc/rfc9110.html, https://httpwg.org/specs/rfc9110.html, https://datatracker.ietf.org/doc/html/rfc9110: the proxy refused all three) · https://developer.mozilla.org (COOP, `BroadcastChannel`, `document.domain`, CSP `connect-src`) · https://www.w3.org/TR/CSP3/ · Google's `max_age` · password-manager host matching · the Public Suffix List entry for `netlify.app`. Each point that depends on them says so and names the test that proves it.
