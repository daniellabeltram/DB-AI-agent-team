# RLS, the profiles table and role escalation

**Planned (D-009, not built).** Answers plan Q3 (reading the role through RLS) and Q4 (preventing role escalation). The SQL is in `examples/fixtures/profiles.sql` and is proven by `examples/02-profiles-rls.mjs`. Updated in Wave B2: rulings **R-11** (the role read) and **R-12** (the profiles SQL) are applied below. Pinned contract: V2-C3 in `docs/plans/v2-auth-build-plan.md` §3. **Wave D2 (2026-12-01): the SQL and R-11, R-12 are unchanged.** With client sign-ups on (D-009 amendment A1) the sign-up trigger runs for every client, so the "always `'user'`, never read the metadata" rule and example 02's escalation tests matter more. The first `super_admin` follows R-32's order (a dashboard-created user, the role update, then her Google sign-in on `/console`; sign-ups stay off until then). Anonymous callers with the publishable key can still create `auth.users` and `profiles` rows through the Auth endpoints (Jana's Wave D report §3), but get nothing from the Data API. Role check precedes the console-password unlock, so a client account never reaches the password.

## Sources (all accessed 2026-12-01)

- https://supabase.com/docs/guides/database/postgres/row-level-security (saved copy)
- https://supabase.com/docs/guides/auth/managing-user-data (saved copy)
- https://supabase.com/docs/guides/database/postgres/custom-claims-and-role-based-access-control-rbac (saved copy)
- https://supabase.com/docs/guides/database/postgres/column-level-security (official docs source read as raw text at https://github.com/supabase/supabase/blob/master/apps/docs/content/guides/database/postgres/column-level-security.mdx)
- https://supabase.com/docs/guides/auth/auth-hooks/custom-access-token-hook (official docs source, raw text)
- PostgreSQL docs, read as the official source files at https://github.com/postgres/postgres (`doc/src/sgml/ref/create_policy.sgml`, `grant.sgml`, `create_function.sgml`). postgresql.org itself was not reachable. The pages are https://www.postgresql.org/docs/current/sql-createpolicy.html, sql-grant.html and sql-createfunction.html.

## Facts

**RLS (Supabase guide, create_policy.sgml)**

- With RLS enabled and no policy, access is denied ("a default deny policy is assumed").
- `using` filters existing rows; `with check` checks new row values. For UPDATE both apply; if only `using` is given it serves both. UPDATE also needs a matching SELECT policy.
- Policies are permissive by default and OR together; `as restrictive` policies AND.
- Always write `to authenticated` (no `to` clause means `public`, which includes `anon`).
- `auth.uid()` is null for any request whose JWT has no `sub` (all `anon` requests). Write it as `(select auth.uid())` so it is evaluated once per statement. Never add `or auth.uid() is null`.
- `service_role` has `BYPASSRLS`. Policies never apply to it.
- **Grants come first, policies second.** "Adding policies doesn't remove existing grants. Revoke them separately." On existing projects a new `public` table starts with every privilege granted to `anon`, `authenticated` and `service_role`. A missing grant gives a permission error; a policy that matches nothing gives an empty result.

**Column privileges (column-level-security page, grant.sgml)**

- `grant update (col) on table t to role` grants one column. A table-level grant and a column-level grant are separate: revoking at column level does **not** remove a table-level grant. Revoke the table-level privilege first.
- The page recommends RLS plus a separate roles table over column privileges for most apps. A reason for us to keep roles in their own small table (`profiles`) that the API can only read.

**The profiles pattern (managing-user-data page)**

- The `auth` schema is not exposed; make your own table in `public` with `id uuid references auth.users on delete cascade`.
- The sign-up trigger function is `security definer set search_path = ''`, so every name inside must be schema-qualified, or sign-up fails with `Database error saving new user`.
- **`raw_user_meta_data` (`user_metadata`) is editable by the user and unvalidated. Do not use it in RLS or authorization.** `app_metadata` cannot be changed by the user (it is set with the secret key, which we do not have).
- Deleting a user does not sign them out; their JWT works until it expires.

**SECURITY DEFINER safety (create_function.sgml)**

- Set `search_path` on the function so it excludes schemas untrusted users can write to; put `pg_temp` last if you list schemas. We use the empty path and qualify every name.
- "execute privilege is granted to PUBLIC for newly created functions": revoke it, then grant selectively. We revoke it from `public`, `anon` and `authenticated` on `private.handle_new_user()`. (R-12 moves the function into a `private` schema, which the Data API does not expose, so it can never be called as an RPC. *Unverified on a real Supabase project: that a new schema grants nothing to `anon` and `authenticated`. In plain Postgres it does not; the fixture does not rely on a grant either way. Check on the dev project.*)

**Custom Access Token hook (hook page)**

- Runs before a token is issued (listed `authentication_method` values include `token_refresh`, so it also runs on refresh). Adds claims. Needs `grant execute ... to supabase_auth_admin` and a revoke from `authenticated`, `anon` and `public`. *Unverified: the hook's plan requirement (the page names none); that a changed role reaches the token on the next refresh (an inference).* The page's own RBAC example stores roles in a table and copies them into the JWT.

## Q3 answer: reading the role with the user's own token

**Ruling R-11:** read it **from the database on every request**, with a plain `fetch` through the injected `deps.fetch` (no supabase-js in functions, R-2): `GET <url>/rest/v1/profiles?select=role&id=eq.<sub>` with `apikey: <publishable key>` and `Authorization: Bearer <user access token>`. `sub` comes from the verified claims and is UUID-checked before it goes into the URL. RLS also filters to the caller's own row, so a wrong id returns nothing. **Exactly one row with `super_admin` passes.** Zero rows, several rows or a `user` row give 403 `role_required`; a REST 401 gives 401; a 5xx or a timeout gives 503 `auth_unavailable`. Do **not** put the role in the JWT as the only source: a role change (including removal) would wait for the next token refresh, up to the token lifetime. **No Custom Access Token hook, and no JS-side role cache** (the role-revoked test only works with a per-request read).

The older "fresh supabase-js client per request with a custom `Authorization` header" pattern, and its open question about how supabase-js treats that header, are dropped. The build puts the plain `fetch` under a mocked-REST test (only the user token and the publishable key are sent).

Region: choose a Supabase region close to Netlify functions in `cmh` (Ohio). The docs list "East US (Ohio)" `us-east-2` and "East US (North Virginia)" `us-east-1` (via a web-search summary; the regions page renders its list with a component, so confirm in the project creation form).

## Q4 answer: preventing role escalation (defence in depth, three layers, each tested separately)

1. **Privileges.** `revoke all on public.profiles from anon, authenticated;` then `grant select ... to authenticated`. Without INSERT, UPDATE or DELETE grants, the API roles get `permission denied`.
2. **RLS.** Enabled, one `select` policy `to authenticated using ((select auth.uid()) = id)`. No insert, update or delete policy. If someone later re-grants UPDATE by mistake, an update still changes 0 rows (default deny).
3. **A BEFORE INSERT OR UPDATE trigger** (`protect_profile_role`, `security invoker`, `set search_path = ''`) that raises unless `current_user = 'postgres'`, when the role changes, an id changes, or an insert uses a role other than `user`. If someone later adds an update policy and the grant, the trigger still stops it. *Unverified: that the dashboard SQL editor and Table editor run as `postgres`.* If not, the owner's first `update ... set role = 'super_admin'` fails loudly (safe failure); adjust the allowed role name then.

Plus: (4) **(R-12)** the sign-up trigger is `private.handle_new_user()` in a `private` schema, `security definer`, `set search_path = ''`, `insert into public.profiles (id, role) values (new.id, 'user') on conflict (id) do nothing`, execute revoked from `public`, `anon` and `authenticated`, and it **never reads `raw_user_meta_data`** (example 02 shows a naive version escalating and ours not; it does not yet test the execute revoke on its own); (5) never authorize on `user_metadata`; (6) the first `super_admin` is granted by the owner in the dashboard SQL editor.

Not covered by these layers: a leaked secret key (`service_role` bypasses RLS and could change the table through the API only if the trigger allowed it; the `current_user = 'postgres'` rule means even `service_role` is stopped, but a leaked secret key can still do other damage, so it must never exist in our app).

## Addendum 2026-12-03: `display_name` (migration 0003, written, NOT applied)

Owner request: clients may add a name so `/account` says "Hello, <name>". `supabase/migrations/0003_profile_display_name.sql` adds `display_name text null` with a check (equals `btrim`, 1 to 50 characters by `char_length`, no `[[:cntrl:]]`, plus an explicit locale-independent list: C0, DEL, C1, U+2028/2029, bidi embedding/override/isolate U+202A-202E and U+2066-2069), `grant update (display_name)` to `authenticated` (a column-level grant; table-level UPDATE stays revoked), and a policy `profiles_update_own for update to authenticated using/with check ((select auth.uid()) = id)`. Not copied from Google or `user_metadata`; never authorizes anything. `examples/04-profile-display-name.mjs` runs 0001 + 0003 in PGlite (23 checks, 5 negative controls).

**What it changes about Q4:** an authenticated user can now update their own row, so "RLS with no update policy" no longer stops an own-row role change by itself. The role is still guarded by two layers: the column grant (`set role` is "permission denied") and the role-guard trigger. Example 04 shows that a table-level UPDATE grant plus a dropped trigger would escalate, so both must stay. Other users' rows remain 0 rows under RLS.

Facts verified in PGlite only (Postgres, read 2026-12-03): PG regex `\uXXXX` escapes work inside a bracket expression; `[[:cntrl:]]` caught U+0085 but **not** U+2028 or U+202E in that locale (so the explicit list is needed). *Unverified:* the hosted project's locale and how its `[[:cntrl:]]` classifies non-ASCII (the explicit list makes the check independent of it); that PostgREST maps the supabase-js `update().eq().select()` to `PATCH /rest/v1/profiles?id=eq.<id>&select=display_name` exactly as the unit test's mocked fetch shows (the request shape is verified against supabase-js 2.119.0, the server side is not).
