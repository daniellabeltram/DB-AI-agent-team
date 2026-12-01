# supabase-js auth API (what we call, and what it really does)

**Planned (D-009, not built).**

## Sources (all accessed 2026-12-01)

- https://supabase.com/docs/reference/javascript/initializing (saved copy)
- https://supabase.com/docs/reference/javascript/auth-signup (saved copy)
- https://supabase.com/docs/reference/javascript/auth-signinwithpassword (saved copy)
- https://supabase.com/docs/reference/javascript/auth-signinwithoauth (saved copy)
- https://supabase.com/docs/reference/javascript/auth-signout (saved copy)
- https://supabase.com/docs/reference/javascript/auth-resetpasswordforemail (saved copy)
- https://supabase.com/docs/reference/javascript/auth-getclaims (saved copy)
- Package source, `@supabase/auth-js` **2.120.0**, `src/GoTrueClient.ts` and `src/lib/constants.ts` (the npm package, unpacked in the session scratchpad). It is the official source of the library. The `getClaims` method is at about lines 6649 to 6860.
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
- `persistSession: false` plus a custom `storage` is how to keep tokens in memory (plan Q1 option B). *Unverified: the exact shape a custom `storage` object needs; read `SupportedStorage` in types.ts before building.*
- `global.headers` are merged over the defaults (SupabaseClient.ts), so a header set there wins. *Unverified:* how `fetchWithAuth` treats a custom global `Authorization` header (the file `lib/fetch` was not read). **Prove it with a test before relying on the "per-request client with the user's token" pattern (plan Q3).**
- The `accessToken` option replaces `supabase.auth` with a proxy that throws on any use. It is for third-party auth, not for us.

## Sign up, sign in, out (reference pages)

- `signUp({ email, password, options: { emailRedirectTo } })`: with **Confirm email on**, a `user` is returned and `session` is `null`. `emailRedirectTo` must be in the redirect allow list. PKCE works for email sign-ups (not when auto-confirm is on).
  - Existing confirmed user: with both Confirm email and Confirm phone enabled, an **obfuscated fake user** is returned. If either is disabled, the error `User already registered` is returned, which **leaks account existence**. Our client must show one generic message either way.
- `signInWithPassword({ email, password })`: the error does not tell "no such account" from "wrong password" from "social sign-in only". Log the whole error object but never show it.
- `signInWithOAuth({ provider: "google", options: { redirectTo } })`: redirects the browser to the provider; `redirectTo` must be allow-listed; defaults to the Site URL. Register `onAuthStateChange` **before** calling it (provider tokens are emitted once).
- `signOut({ scope })`: **default is `global`** (every device). Use `{ scope: "local" }` for a normal Sign out button. `global` while offline returns an error and keeps the user signed in; fall back to `local`. **"There is no way to revoke a user's access token jwt until it expires."** Keep expiry short.
  - `local`: clears the session first, fires `SIGNED_OUT`, then best-effort revokes the refresh token. `global`: the server invalidates all sessions first. `others`: other sessions only, no event.
- `resetPasswordForEmail(email, { redirectTo })`: only sends the link. The `PASSWORD_RECOVERY` event fires when the link is used. Then `updateUser({ password })`. It does not reveal whether the account exists (passwords page).
- `updateUser`: needs a signed-in user. *(source)* A password change may require a nonce when the session is older than 24 hours and "Secure password change" is on.

## Who is this? Four calls that are not the same

| Call | What it does | Use it for |
|---|---|---|
| `getSession()` | Reads the stored session (and may refresh). **Source comment: the user object "must not be trusted"** when storage is cookies or request headers | Never for authorization on a server |
| `getUser(jwt?)` | **Network call** to the Auth server (`GET /user`) | Sensitive actions: it also fails for a signed-out session (note 03) |
| `getClaims(jwt?, { allowExpired, jwks })` | Verifies the signature **locally** against the JWKS (asymmetric keys) and returns `{ claims, header, signature }` | Fast per-request checks |
| `onAuthStateChange(cb)` | Events: `INITIAL_SESSION`, `SIGNED_IN`, `SIGNED_OUT`, `TOKEN_REFRESHED`, `USER_UPDATED`, `PASSWORD_RECOVERY`, `MFA_CHALLENGE_VERIFIED` | UI state only |

### getClaims, exactly (auth-js 2.120.0 source)

1. Decode the JWT. Unless `allowExpired`, check `exp` only (`validateExp`). **There is no check of `iss`, `aud`, `nbf`, `iat` or `sub` format.** The app must check them.
2. If `alg` is missing, starts with `HS`, there is no `kid`, or WebCrypto is missing: it calls **`getUser(token)`** (a server call) and, if that succeeds, returns the **unverified decoded payload** as claims. So for HS256 or an unknown `alg`, the security rests on the Auth server, not on a local signature.
3. Otherwise `fetchJwk(kid)`: use the `jwks` option, else the in-memory cache (**`JWKS_TTL` = 10 minutes**), else fetch `/.well-known/jwks.json`. If the key is not found it returns `null`, and step 2's `getUser` fallback runs.
4. Import the JWK, `crypto.subtle.verify`. A bad signature gives an `AuthInvalidJwtError`.
5. The cache lives in memory. In a serverless function a cold start fetches the JWKS again (the reference page says Supabase edge-caches it).

**Consequence:** `getClaims` alone does not prove "this token was issued for this project for the `authenticated` audience". After it, check `iss === https://<project-ref>.supabase.co/auth/v1`, `aud === "authenticated"`, `sub` is a UUID, and the `alg` is the one you expect. Example 01 does all of this and shows the rejections.

## Our rules (Planned)

- Use `flowType: "pkce"`. Sign out with `scope: "local"` on the button; call `global` only for "sign out everywhere" and after a password change.
- Never put authorization on `getSession()`, `user_metadata` or the JWT `role` claim (it is `authenticated` for every user).
- Every response to the user is generic for sign-up and reset (no account enumeration).
