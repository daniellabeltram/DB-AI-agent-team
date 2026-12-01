# JWT signing keys, JWKS and claims

**Planned (D-009, not built).** Answers plan Q2 (verifying the token in a function with only the publishable key).

## Sources (all accessed 2026-12-01)

- https://supabase.com/docs/guides/auth/signing-keys (saved copy)
- https://supabase.com/docs/guides/auth/jwts (saved copy)
- https://supabase.com/docs/guides/auth/sessions (saved copy)
- JWT claims reference: https://github.com/supabase/supabase/blob/master/apps/docs/content/guides/auth/jwt-fields.mdx (official docs source, read as raw text; supabase.com itself was not reachable)
- Auth server code: https://github.com/supabase/auth, `internal/api/auth.go` and `internal/api/api.go` (read as raw text)
- Library: `@supabase/auth-js` 2.120.0 `getClaims` (see note 02)

## Signing keys (signing-keys page)

- Asymmetric: **ES256** (P-256) is preferred; RS256 (RSA 2048) is supported; EdDSA is "coming soon". HS256 (shared secret) is "not recommended for production". The legacy JWT secret is "no longer recommended".
- JWKS endpoint: `GET https://<project-ref>.supabase.co/auth/v1/.well-known/jwks.json`. Public keys only. It returns **no keys** if the project is not using asymmetric keys (jwts page).
- Caching: Supabase edge servers cache the endpoint for **10 minutes**; client libraries may cache another 10 minutes; the multi-level cache clears every 20 minutes. The jwts page says to wait at least 20 minutes after creating a standby key or revoking a key, and **not to cache JWKS longer in your own app** (it makes revocation hard). Supabase's own services (Auth, Data API, Storage, Realtime) do not use that cache, so revocation is immediate for them.
- Rotation: create a key (standby), rotate (new tokens signed with the new key; both trusted), revoke the old one. Old unexpired tokens stay valid until then. State changes are throttled for about 5 minutes. Rotate at least yearly.
- Migrating from the legacy secret: "Migrate JWT secret" creates a standby asymmetric key; update your verification code (use `getClaims`); rotate; **disable `anon` and `service_role` keys before revoking the legacy secret** (they are JWTs signed with it); wait at least the access-token lifetime plus 15 minutes (1 h 15 min at the default) before revoking. The legacy secret cannot be deleted from the dashboard. The page names no plan requirement. *Unverified: whether signing-key management needs a paid plan; check in the dashboard.*

## How to verify (jwts page, signing-keys page, library source)

- Prefer `supabase.auth.getClaims()` or a high-quality JWT library. "Avoid implementing signature algorithms yourself." We still implement the checks around it (example 01 uses WebCrypto only so it runs offline; the build can use `getClaims` plus our own claim checks).
- `getClaims()` is only for tokens issued by Supabase Auth.
- For an HS256 project the page recommends verifying with `GET /auth/v1/user` (HTTP 200 = valid), and "strongly recommends against" verifying with the shared secret.
- **What `getClaims` does not check** (2.120.0 source): `iss`, `aud`, `nbf`, `sub`. Only the signature and `exp`. We check the rest.

## Claims in a user access token (jwt-fields source)

| Claim | Value or meaning |
|---|---|
| `iss` | `https://<project-ref>.supabase.co/auth/v1` (anon and service tokens use `"supabase"`) |
| `aud` | `"authenticated"` for signed-in user tokens, `"anon"` for anonymous ones. The page says the type is a string or an array of strings; we accept only the exact string `"authenticated"` |
| `exp`, `iat` | Unix seconds. Required |
| `sub` | the user id (UUID) |
| `role` | the **Postgres role** used for RLS: `authenticated`, `anon`, `service_role`. **It is not our app role** |
| `aal` | `aal1` (conventional sign-in) or `aal2` (a second factor was verified) |
| `amr` | optional array, most recent first: `[{ "method": "totp", "timestamp": 1666086056 }, { "method": "password", "timestamp": ... }]`. Methods include `password`, `oauth`, `otp`, `totp` |
| `session_id` | the session this token belongs to |
| `email`, `phone`, `is_anonymous` | present on user tokens |
| `app_metadata` | not editable by the user |
| `user_metadata` | **editable by the user**. Never authorize on it |

A Custom Access Token hook can add claims; the required claims (`iss`, `aud`, `exp`, `iat`, `sub`, `role`, `aal`, `session_id`, `email`, `phone`, `is_anonymous`) cannot be removed.

## Token lifetime and revocation (sessions page)

- Access token (JWT): 5 minutes to 1 hour; **default 1 hour**; above 1 hour is discouraged, below 5 minutes should generally be avoided. (Plan Q12 lean of 10 to 15 minutes is inside the range.)
- Refresh token: never expires, single use, rotated; reuse beyond a 10 second interval ends the whole session.
- Signing out removes the session row, but "this does not revoke the JWT and it will still be valid until it expires". The `session_id` claim lets you check that a session row still exists, "recommended only for the most sensitive actions".
- Time-boxed sessions, inactivity timeout and single session per user: **Pro plan and up**.

## Q2 answer: `getClaims` vs `getUser` for our functions

**Facts**

- `getClaims` is a local signature check (fast, no Auth call per request) but it cannot see a signed-out session or a deleted user until the token expires.
- `getUser(jwt)` calls `GET /user`. In the Auth server code (`api.go`), that route uses `requireAuthenticationAllowOAuthClient`, and `auth.go` (`maybeLoadUserOrSession`) returns **403 `session_not_found`** ("Session from session_id claim in JWT does not exist") when the session row is gone, and `user_not_found` when the user is gone, and `user_banned` for banned users. So `getUser` **does** catch a signed-out or deleted-user token. *Unverified: that the middleware that loads the session runs on this exact route (I read both files but did not trace the call chain). Test against the real project once.* The official sessions page says the same in other words: check `session_id` against `auth.sessions`.
- Neither the server code read nor the library checks `aud` or `iss` for you.
- *Unverified:* whether `GET /user` is rate limited per IP. The route list in `api.go` shows a limiter on `PUT /user` and none on `GET /user`.

**Recommendation (agrees with the plan lean, with one addition)**

1. Turn on asymmetric signing keys (owner step), migrate, then revoke the legacy secret as described above.
2. Every `/api/console/*` request: `getClaims` (or the local verifier), then **our own checks** of `iss`, `aud === "authenticated"`, `exp`, an allowed `alg` (ES256 only), a known `kid`, a UUID `sub`. Never trust `role`, `user_metadata` or `getSession()`.
3. Then read the app role from `public.profiles` with the user's own token (note 04). No row or any error is 403.
4. Add `getUser(jwt)` on Approve and job start (rare, sensitive), so a signed-out session cannot approve.
5. Fail closed: if the JWKS cannot be fetched, answer 503, never "allow".
6. Cold start cost: one JWKS fetch per function instance (the cache is in memory).
