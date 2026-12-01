# supabase-js auth API (what we call, and what it really does)

**Planned (D-009, not built).**

Updated in Wave B2 for the rulings in `docs/plans/supabase-auth-plan.md` §5, and in Wave D2 (2026-12-01) for §7 (R-19 to R-40). Where this note and a ruling differ, the ruling wins. In short: supabase-js is **browser only** (R-2) and only on the auth site; **both** entries use a memory-only client (`persistSession: false`), and Google runs through **our own PKCE leg**, not `signInWithOAuth` (R-23, R-24); there is no MFA call anywhere; sign out is `global` with a `local` fallback (R-6).

## Sources (all accessed 2026-12-01)

- https://supabase.com/docs/reference/javascript/initializing (saved copy)
- https://supabase.com/docs/reference/javascript/auth-signup (saved copy)
- https://supabase.com/docs/reference/javascript/auth-signinwithpassword (saved copy)
- https://supabase.com/docs/reference/javascript/auth-signinwithoauth (saved copy)
- https://supabase.com/docs/reference/javascript/auth-signout (saved copy)
- https://supabase.com/docs/reference/javascript/auth-resetpasswordforemail (saved copy)
- https://supabase.com/docs/reference/javascript/auth-getclaims (saved copy)
- Package source, `@supabase/auth-js` **2.120.0**, `src/GoTrueClient.ts` and `src/lib/constants.ts` (the npm package, unpacked in the session scratchpad). It is the official source of the library. The `getClaims` method is at about lines 6649 to 6860.
- Wave D (read 2026-12-01 by Jana; line numbers in this note refer to these reads): the same `@supabase/auth-js` 2.120.0 package (`GoTrueClient.ts`, `helpers.ts`, `types.ts`) and the Supabase Auth server source (raw `supabase/auth` master: `internal/api/token.go`, `pkce.go`, `external.go`, `verify.go`, `reauthenticate.go`, `user.go`, `logout.go`; `internal/tokens/service.go`). *Unverified: that hosted Supabase runs exactly this server code (the commit SHA could not be fetched).*
- Official repo files read as raw text: https://github.com/supabase/supabase-js (`packages/core/auth-js/src/lib/types.ts` for the client options; `packages/core/supabase-js/src/SupabaseClient.ts`).
- *Not read:* the reference pages for `getUser`, `getSession`, `updateUser`, `onAuthStateChange` and `exchangeCodeForSession`. Their behaviour below comes from the 2.120.0 source comments, which is why it is marked "source".

## createClient (for the browser)

`createClient(url, publishableKey, options)`. Auth options (types.ts doc comments):

| Option | Meaning | Default (source, 2.120.0) |
|---|---|---|
| `flowType` | `"pkce"` or `"implicit"` | **`implicit`**. We must set `"pkce"` |
| `persistSession` | save the session in storage; `false` keeps it in memory only | `true` |
| `autoRefreshToken` | refresh before expiry | `true` |
| `detectSessionInUrl` | auto-exchange the code in the URL after redirect | `true` |
| `storage` | your own storage object instead of `localStorage` | `localStorage` in browsers |
| `storageKey` | key name | `sb-<project-ref>-auth-token` (SupabaseClient.ts) |

- By default the session, including the **refresh token**, is in `localStorage`. Any script on the same origin can read it (plan Q1).
- **Ruling R-3 (custody part superseded by R-23, Wave D):** `persistSession: true` posts the full session, refresh token included, on a same-origin `BroadcastChannel`, and a custom `storage` adapter does not help (with `persistSession: true` the session is still broadcast). **Now both auth-site entries use `persistSession: false`, `autoRefreshToken: true`, `detectSessionInUrl: false`** (R-23), so nothing is stored or broadcast, and Google runs through our own PKCE leg (below). The earlier `createPublicClient()` with `persistSession: true` and `sessionStorage` is **retired**; it is the stock-PKCE *fallback* only if our leg fails the real-project check.
- **Wave D facts, read in `@supabase/auth-js` 2.120.0 `src/GoTrueClient.ts` and `src/lib/*` (2026-12-01, Jana's report §2):**
  - **No option disables the BroadcastChannel.** It is created when `isBrowser() && globalThis.BroadcastChannel && persistSession && storageKey` (l.537-562); `types.ts` has no `multiTab` or broadcast option. Only hacks avoid it (an empty `storageKey`, or removing `globalThis.BroadcastChannel` while constructing): rejected.
  - **With `persistSession: false`, a custom `storage` is ignored** (l.517-535), so the stock PKCE verifier lives in the client's private memory and is lost on the redirect. The verifier is stored as `${storageKey}-code-verifier` plus flow slots (`helpers.ts` l.338-420, 494-509).
  - **`exchangeCodeForSession` cannot take our verifier.** Its signature is `(authCode, options?: { flowId })`; it reads the verifier from the client's own storage (l.1572-1584, l.2018-2096).
  - **`setSession({ access_token, refresh_token })`** calls `getUser`, saves to memory and notifies; with `persistSession: false` nothing is broadcast (l.3614-3670). Our leg posts `{ auth_code, code_verifier }` itself to `POST <url>/auth/v1/token?grant_type=pkce` (server `token.go` l.288-362) and then calls `setSession`. The endpoint and body are verified in source, **not** in the public docs, so pin supabase-js exactly and re-test the leg on every bump. The authorize URL parameters match `_getUrlForProvider` (l.5756-5799).
  - **`signInWithPassword` while already signed in creates a new session**, with a new `session_id`, `aal1` and `amr` `[{password, now}]`; `signInWithOtp` + `verifyOtp` gives `[{otp, now}]`; the PKCE exchange gives `[{oauth, now}]`. **`reauthenticate()` + `updateUser({ nonce, password })` changes nothing on the session** and cannot serve as a step-up (see note 06). *Unverified on the hosted project: that the exchange gives method `oauth`.*
  - supabase-js is still pinned exactly, and re-confirmed at build time. *Unverified: whether `sessionStorage` is copied into a tab opened with `noopener` (Tess E2E).*
- `global.headers` are merged over the defaults (SupabaseClient.ts), so a header set there wins. The "per-request client with the user's token" pattern (old plan Q3) is **not used** (R-2, R-11): functions have no supabase-js and read the role with a plain `fetch`, so the open question about how `fetchWithAuth` treats a custom `Authorization` header no longer matters.
- The `accessToken` option replaces `supabase.auth` with a proxy that throws on any use. It is for third-party auth, not for us.

## Sign up, sign in, out (reference pages)

- `signUp({ email, password, options: { emailRedirectTo } })`: with **Confirm email on**, a `user` is returned and `session` is `null`. `emailRedirectTo` must be in the redirect allow list. PKCE works for email sign-ups (not when auto-confirm is on).
  - Existing confirmed user: with both Confirm email and Confirm phone enabled, an **obfuscated fake user** is returned. If either is disabled, the error `User already registered` is returned, which **leaks account existence**. Our client must show one generic message either way.
- `signInWithPassword({ email, password })`: the error does not tell "no such account" from "wrong password" from "social sign-in only". Log the whole error object but never show it.
- `signInWithOAuth({ provider: "google", options: { redirectTo } })` (reference page): redirects the browser to the provider; `redirectTo` must be allow-listed; defaults to the Site URL. **We do not call it** (R-23): our own leg builds the same `/auth/v1/authorize` URL itself. It stays documented here because it is the fallback.
- `signOut({ scope })`: **default is `global`** (every device). **Our rule (R-6): sign out with `{ scope: "global" }`, and fall back to `{ scope: "local" }` when the call fails because the browser is offline.** `global` while offline returns an error and keeps the user signed in, which is why the fallback exists. **"There is no way to revoke a user's access token jwt until it expires."** Keep expiry short (10 minutes, R-6).
  - `local`: clears the session first, fires `SIGNED_OUT`, then best-effort revokes the refresh token. `global`: the server invalidates all sessions first. `others`: other sessions only, no event.
- `resetPasswordForEmail(email, { redirectTo })`: only sends the link. The `PASSWORD_RECOVERY` event fires when the link is used. Then `updateUser({ password })`. It does not reveal whether the account exists (passwords page).
- `updateUser`: needs a signed-in user. *(source)* A password change may require a nonce when the session is older than 24 hours and "Secure password change" is on.

## Who is this? Four calls that are not the same

| Call | What it does | Use it for |
|---|---|---|
| `getSession()` | Reads the stored session (and may refresh). **Source comment: the user object "must not be trusted"** when storage is cookies or request headers | Never for authorization on a server |
| `getUser(jwt?)` | **Network call** to the Auth server (`GET /user`) | It also fails for a signed-out session (note 03). On the server we make the same call as a plain `fetch` to `GET /auth/v1/user` on **every POST route** (R-2), not through supabase-js |
| `getClaims(jwt?, { allowExpired, jwks })` | Verifies the signature **locally** against the JWKS (asymmetric keys) and returns `{ claims, header, signature }` | **A browser convenience only (UI hints). Never on the server (R-2):** functions verify with `jose` plus our own checks (note 03) |
| `onAuthStateChange(cb)` | Events: `INITIAL_SESSION`, `SIGNED_IN`, `SIGNED_OUT`, `TOKEN_REFRESHED`, `USER_UPDATED`, `PASSWORD_RECOVERY`, `MFA_CHALLENGE_VERIFIED` | UI state only |

### getClaims, exactly (auth-js 2.120.0 source)

1. Decode the JWT. Unless `allowExpired`, check `exp` only (`validateExp`). **There is no check of `iss`, `aud`, `nbf`, `iat` or `sub` format.** The app must check them.
2. If `alg` is missing, starts with `HS`, there is no `kid`, or WebCrypto is missing: it calls **`getUser(token)`** (a server call) and, if that succeeds, returns the **unverified decoded payload** as claims. So for HS256 or an unknown `alg`, the security rests on the Auth server, not on a local signature.
3. Otherwise `fetchJwk(kid)`: use the `jwks` option, else the in-memory cache (**`JWKS_TTL` = 10 minutes**), else fetch `/.well-known/jwks.json`. If the key is not found it returns `null`, and step 2's `getUser` fallback runs.
4. Import the JWK, `crypto.subtle.verify`. A bad signature gives an `AuthInvalidJwtError`.
5. The cache lives in memory. In a serverless function a cold start fetches the JWKS again (the reference page says Supabase edge-caches it).

**Consequence:** `getClaims` alone does not prove "this token was issued for this project for the `authenticated` audience", and it silently falls back to a `getUser` call for HS keys, a missing `kid` and an unknown `kid`. That is why **R-2 keeps it out of functions**: the server uses `jose` `jwtVerify` with `issuer`, `audience` and `algorithms: ["ES256"]` plus our own pre- and post-checks (note 03). Example 01 shows the same checks with WebCrypto (so it runs offline with no dependency) and the rejections.

## Our rules (Planned)

- Both auth-site clients are memory-only; Google goes through our own PKCE leg in `src/auth/oauth.ts` (R-23). Sign out with `scope: "global"`, falling back to `local` offline (R-6); the console also calls `POST /api/console/lock` first. No `mfa.*`, `listFactors` or `getAuthenticatorAssuranceLevel` call anywhere (R-24).
- Never put authorization on `getSession()`, `user_metadata` or the JWT `role` claim (it is `authenticated` for every user).
- Every response to the user is generic for sign-up and reset (no account enumeration).
