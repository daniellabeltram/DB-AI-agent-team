# v2 phase 1: client accounts on the main site (build brief, orchestrator)

**Owner request 2026-12-02:** "I want registration and login capability". The owner's answers to the three follow-up questions:
- **Placement:** client sign-up and sign-in go on the main site (`https://photobooking-beltram.netlify.app`) now. The Agent Console **stays on the v1 console password**, and the sign-in pages move to the auth site later, when the console switches to v2 (D-009 amendment A2).
- **Google:** email and password first; Continue with Google comes next, once the owner has set up a Google Cloud OAuth client.
- **Email:** email confirmation stays **on**. Until a custom SMTP service is connected, only the owner's own (team) address can receive the emails, so sign-ups are tested with that address.

Supabase project: `https://kzlsrvoofsfgesfwfbky.supabase.co` (us-east-2, Free). Publishable key: `sb_publishable_beMC75nRU2N6W9bqSBbjJQ_23OBuLPB`. A publishable key is public by design; it goes in the app. **Never** use the secret key or the `service_role` key, in any file.

## Why this is safe before the auth site exists

Plan §7 moved all sign-in to a separate site because, under v2, a Supabase session opens the **console**. In phase 1 the console **does not trust Supabase at all**: it keeps the v1 password gate, and no `/api/console/*` function reads a Supabase token. So a stolen client session can reach only that client's own `profiles` row (RLS). Invariant A applies from the moment the console starts trusting Supabase, which is the v2 cutover. At that point the sign-in pages move to the auth site (R-20).

## Contract P1 (pinned; changing it needs the orchestrator)

1. **Config:** `src/content/supabase-config.ts` (deny-listed) exports `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` as constants. There are no env vars and no `VITE_*`.
2. **Library:** `@supabase/supabase-js` pinned exactly at **2.119.0** (published 2026-11-04, so more than 14 days old). Jana re-checks the auth-js facts in plan §7 against this version.
3. **Client** (`src/auth/client.ts`, deny-listed):
   - `createClient(URL, KEY, { auth: { persistSession: false, autoRefreshToken: true, detectSessionInUrl: false, flowType: "pkce" } })`. Memory only: nothing goes to `localStorage` or `sessionStorage`, and nothing is broadcast. A reload signs the client out (the owner accepted this, §6.1).
   - It is loaded only by the auth pages, as a **lazy chunk**, so the main bundle and the service worker precache never contain supabase-js.
4. **Auth API** (`src/auth/api.ts`, deny-listed). Every function returns `{ ok: true, ... } | { ok: false, code }`, and **one generic code** covers the cases that would reveal whether an account exists:
   - `signUp(email, password)`: `emailRedirectTo` = `https://photobooking-beltram.netlify.app/auth/confirm`. The result is always "check your email".
   - `signIn(email, password)`: `signInWithPassword`. Any failure returns `bad_credentials`, except `email_not_confirmed` (see AL-3b) and `rate_limited`.
   - `signOut()`: `signOut({ scope: "local" })`.
   - `requestPasswordReset(email)`: `resetPasswordForEmail` with `redirectTo` = `.../auth/reset-password`. The result is always "if an account exists, we sent a link".
   - `verifyEmailLink(tokenHash, type)`: `verifyOtp({ token_hash, type })`. It is called **only when the user taps the button** (AC-10), never on page load.
   - `setNewPassword(password)`: `updateUser({ password })`, using the recovery session from `verifyEmailLink(..., "recovery")`.
   - `currentUser()`: the memory session's `user.email` and id, or `null`.
5. **Pages** (`src/auth/pages/*.ts`, deny-listed). All text comes from `src/auth/copy.ts` (deny-listed). Routes:
   - `/login`: email, password, "Forgot your password?", "Create account".
   - `/signup`: email, password (minimum 12), "You don't need an account to request a session".
   - `/auth/confirm`: "Confirm my email" button, then verify.
   - `/auth/reset-password`: request a link, or, when the link has `token_hash`, set a new password after a tap.
   - `/account`: shows the email, "Book a session" (primary), "Sign out", the mailto deletion request and a privacy link.
   - Follow Wren's criteria (`docs/plans/v2-auth-acceptance-criteria.md`) for AS, AL (public only), AC, AR, AX, AF and AO, minus anything about Google, the console or the auth site.
6. **Email templates** use `token_hash` links that point at **our** pages:
   - Confirm: `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email`
   - Reset: `{{ .SiteURL }}/auth/reset-password?token_hash={{ .TokenHash }}&type=recovery`
7. **Public links:** plain anchors in the footer of home, the planner and About: "Sign in" → `/login`, "Create account" → `/signup` (R-31 labels). They are not on the wizard and not on Deposit received. Booking never needs an account.
8. **Database** (`supabase/migrations/0001_profiles.sql`, deny-listed): exactly V2-C3, as tested in Jana's example 02:
   - `public.profiles (id uuid pk references auth.users on delete cascade, role text not null default 'user' check (role in ('user','super_admin')), created_at)`;
   - RLS on;
   - `revoke all` from `anon` and `authenticated`, then `grant select` to `authenticated`;
   - one select policy for the user's own row;
   - a role-guard trigger that lets only `postgres` change `role`;
   - `private.handle_new_user()`: security definer, `search_path = ''`, inserts `'user'`, `on conflict do nothing`, execute revoked.

   **The orchestrator applies it** through the Supabase connection, only after Bastian approves the SQL.

   **Amendment 2026-12-03 (owner request):** `0003_profile_display_name.sql` adds an optional `display_name` that each user may set on their own row only (column-level update grant plus `profiles_update_own`). `/account` greets "Hello, {name}" and `/account/profile` edits it. See the V2-C3 amendment in `docs/plans/v2-auth-build-plan.md`.
9. **CSP and routes** (`netlify.toml`): `connect-src 'self' https://kzlsrvoofsfgesfwfbky.supabase.co`, the exact host only. SPA rewrites (status 200, no force) for `/login`, `/signup`, `/account` and `/auth/*`. Those paths get `Cache-Control: no-store`, `X-Robots-Tag: noindex` and `Referrer-Policy: no-referrer`. Nothing else in the CSP changes.
10. **Service worker** (`src/sw.ts`): the network handles `/login`, `/signup`, `/account` and `/auth/*` directly, with no caching. So does any same-origin URL that carries `token_hash`, `code`, `access_token`, `refresh_token` or `error_description`. Supabase calls are cross-origin and are already bypassed.
11. **Guards** (`tests/guards/**`):
    - The Supabase host may appear only in `supabase-config.ts` and `netlify.toml`.
    - `sb_publishable_` may appear only in `supabase-config.ts` and in dist chunks reached from the auth pages.
    - `sb_secret_[A-Za-z0-9_-]{20,}` and a decoded `service_role` JWT fail anywhere.
    - The banned env names (`SUPABASE_SECRET_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SERVICE_ROLE_KEY`, `SUPABASE_JWT_SECRET`, `VITE_SUPABASE_*`) fail anywhere.
    - The CSP rule allows exactly the one Supabase host.
    - The main entry chunk must not contain supabase-js.
12. **Deny list** (`netlify/functions/_lib/paths.ts`): add `src/auth/**`, `src/content/supabase-config.ts`, `supabase/**`, and Bastian's approved `^scripts/`. Add tests for each, including case variants.
13. **Privacy:** add an "Your account" section to `PRIVACY` (Dawn's Wave D draft, `{privacyEmail}` and the other blanks left as visible TODO(owner) placeholders). Accounts are labelled "you don't need one to book".

## Owner steps (Supabase dashboard; no tool can do these)

Authentication → URL configuration:
- Site URL: `https://photobooking-beltram.netlify.app`
- Redirect URLs: `.../auth/confirm` and `.../auth/reset-password`

Authentication → providers and sign-in settings:
- Email confirmation **on**; minimum password length 12; anonymous sign-ins **off**; MFA off.
- The two email templates as in item 6.

Then send a test sign-up with **your own** address. Before you invite clients, connect a custom SMTP service.

## Definition of done

- `npm run build` is green, including the new guards; `npm test` and `npm run test:e2e` are green (Supabase host route-mocked, never called).
- Jana's PGlite RLS example passes against the exact migration file.
- Bastian: APPROVE or APPROVE WITH NOTES. The migration is applied only after his approval.
- Tess: GO.
- The owner has done the dashboard steps and a real sign-up with her own email works.
