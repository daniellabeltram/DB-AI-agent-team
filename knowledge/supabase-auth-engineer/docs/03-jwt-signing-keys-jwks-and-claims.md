# JWT signing keys, JWKS and claims

**Planned (D-009, not built).** Answers plan Q2 (verifying the token in a function with only the publishable key). Updated in Wave B2: ruling **R-2** replaces the `getClaims` lean below with `jose` plus our own checks (see "Q2 answer"). Pinned contract: V2-C1 and V2-C9 in `docs/plans/v2-auth-build-plan.md` §3. Updated in Wave D2 (2026-12-01): there is no TOTP or `aal2` any more; guard step 6 is the console-password unlock (R-25, V2-C1), and `aal` is parsed at most and **never authorized on**.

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
- Migrating from the legacy secret: "Migrate JWT secret" creates a standby asymmetric key; update your verification code (the page says use `getClaims`; we use `jose`, R-2); rotate; **disable `anon` and `service_role` keys before revoking the legacy secret** (they are JWTs signed with it); wait at least the access-token lifetime plus 15 minutes (1 h 15 min at the default) before revoking. The legacy secret cannot be deleted from the dashboard. The page names no plan requirement. *Unverified: whether signing-key management needs a paid plan; check in the dashboard.*

## How to verify (jwts page, signing-keys page, library source)

- The page prefers `supabase.auth.getClaims()` or a high-quality JWT library, and (as recorded in plan §5.1) shows **`jose`** with the JWKS for server-side verification. "Avoid implementing signature algorithms yourself." **Ruling R-2: functions use `jose` (exact pin), not `getClaims` and not supabase-js.** We implement the checks around it (example 01 uses WebCrypto only so it runs offline with no dependency; the build uses `jose`).
- `getClaims()` is only for tokens issued by Supabase Auth, and for us only a browser convenience.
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
| `aal` | `aal1` (conventional sign-in) or `aal2` (a second factor was verified). We have no MFA, so every token is `aal1`; we never authorize on it |
| `amr` | optional array, most recent first: `[{ "method": "oauth", "timestamp": 1666086056 }]`. Methods (Auth server `models/factor.go`, Wave D): `password`, `oauth`, `otp`, `totp`, `recovery`, `magiclink`, `email/signup`. **Every sign-in creates a new session with an `amr` holding only that method**, so the oldest `amr` timestamp is the sign-in time (used for the 8 h limit) and the unlock requires an `oauth` entry (R-25). `POST /verify` always issues `otp`, whatever the type (`verify.go` l.285). Only MFA verify adds a claim to an existing session (`token.go` l.377+), and we have none |
| `session_id` | the session this token belongs to |
| `email`, `phone`, `is_anonymous` | present on user tokens |
| `app_metadata` | not editable by the user |
| `user_metadata` | **editable by the user**. Never authorize on it |

A Custom Access Token hook can add claims; the required claims (`iss`, `aud`, `exp`, `iat`, `sub`, `role`, `aal`, `session_id`, `email`, `phone`, `is_anonymous`) cannot be removed.

## Token lifetime and revocation (sessions page)

- Access token (JWT): 5 minutes to 1 hour; **default 1 hour**; above 1 hour is discouraged, below 5 minutes should generally be avoided. **Ruling R-6: we set 10 minutes (600 s)**, inside the range. Nothing in the docs ties 15 minutes to the Free plan.
- Refresh token: never expires, single use, rotated; reuse beyond a 10 second interval ends the whole session.
- Signing out removes the session row, but "this does not revoke the JWT and it will still be valid until it expires". The `session_id` claim lets you check that a session row still exists, "recommended only for the most sensitive actions".
- Time-boxed sessions, inactivity timeout and single session per user: **Pro plan and up**.

## Q2 answer: `getClaims` vs `getUser` for our functions

**Facts**

- `getClaims` is a local signature check (fast, no Auth call per request) but it cannot see a signed-out session or a deleted user until the token expires.
- `getUser(jwt)` calls `GET /user`. In the Auth server code (`api.go`), that route uses `requireAuthenticationAllowOAuthClient`, and `auth.go` (`maybeLoadUserOrSession`) returns **403 `session_not_found`** ("Session from session_id claim in JWT does not exist") when the session row is gone, and `user_not_found` when the user is gone, and `user_banned` for banned users. So `getUser` **does** catch a signed-out or deleted-user token. *Unverified: that the middleware that loads the session runs on this exact route (I read both files but did not trace the call chain). Test against the real project once.* The official sessions page says the same in other words: check `session_id` against `auth.sessions`.
- Neither the server code read nor the library checks `aud` or `iss` for you.
- *Unverified:* whether `GET /user` is rate limited per IP. The route list in `api.go` shows a limiter on `PUT /user` and none on `GET /user` (l.293-294), but the docs rate-limit table lists `/auth/v1/user`. It matters because our functions call it from Netlify's shared egress IPs: check on the dev project (W-8); if it counts, step 4 narrows to unlock, approve and job start (R-35).

**Ruling R-2 (replaces the earlier `getClaims` lean; the older text said `getClaims` per request and `getUser` only on Approve and job start)**

1. Turn on asymmetric signing keys (owner step), migrate, then revoke the legacy secret as described above (after the 14-day soak, R-15).
2. **Pre-checks, before any fetch:** exactly one `Authorization: Bearer`, at most 4 KB, three base64url segments, header `alg` is `ES256` and `kid` is present.
3. **`jose` (exact pin):** `jwtVerify(token, createLocalJWKSet(jwks), { algorithms: ["ES256"], issuer: "<url>/auth/v1", audience: "authenticated", clockTolerance: 30 })`. The JWKS is fetched with the injected `deps.fetch`, cached module-wide for at most 10 minutes, with at most **one refetch per 60 s** for an unknown `kid` and a 5 s timeout.
4. **Post-checks:** `role === "authenticated"`, `sub` is a UUID, `session_id` is present, `is_anonymous !== true`, and the **8 h absolute limit** from the oldest `amr` timestamp (401 `session_expired`). Never trust `role` as the app role, `user_metadata` or `getSession()`.
5. **`GET /auth/v1/user`** (publishable `apikey` + the user's Bearer, through `deps.fetch`) on **every POST route**, so a signed-out session or a deleted user is refused (401 `unauthorized`). It was "Approve and job start only" before.
6. Then read the app role from `public.profiles` with the user's own token through a plain `fetch` (note 04, R-11): exactly one `super_admin` row passes, otherwise 403 `role_required`. Then (step 6, R-25) the console-password unlock record `auth/unlock/<sha256(session_id)>` (403 `unlock_required`); the earlier `aal2` / `mfa_required` check is **gone** (Wave D). The role check runs before the unlock, so a client account never reaches the password.
7. Fail closed: if the JWKS, the Auth server or REST is unreachable, a 5xx or a timeout, answer 503 `auth_unavailable`, never "allow".
8. Cold start cost: one JWKS fetch per function instance (the cache is in memory).

Why `jose` and not `getClaims`: `getClaims` checks the signature and `exp` only and falls back to a server call for several cases (note 02); `jose` is the library Supabase's own page shows, the wrapper adds the checks `getClaims` skips, and an injected fetch keeps every case testable offline.
