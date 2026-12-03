---
name: supabase-rls-profiles
description: Planned (D-009, not built) the one Supabase table PhotobookingTeam owns - public.profiles with a role column (user or super_admin) under row level security - plus grants and column privileges, the role-guard trigger, the security definer sign-up trigger with an empty search_path, the first super_admin owner step, and reading the role with the user's own token. Use when writing, reviewing or testing the profiles SQL, RLS policies or role checks.
user-invocable: false
---

# Supabase RLS and the profiles table (S29)

**Planned (D-009, not built).** No SQL runs anywhere yet. The tested SQL is `knowledge/supabase-auth-engineer/examples/fixtures/profiles.sql`; `examples/02-profiles-rls.mjs` runs it in an embedded Postgres and proves the rules below, except that the execute revoke on `private.handle_new_user()` has no test of its own yet and the dashboard role name is a stub. Rulings R-11 and R-12 (`docs/plans/supabase-auth-plan.md` §5; both stand after Wave D, §7.2), R-32 (§7, the first `super_admin` order) and contract V2-C3 (`docs/plans/v2-auth-build-plan.md` §3; **unchanged** by Wave D; the build copies the SQL to `supabase/migrations/0001_profiles.sql`) override older notes. **The SQL is unchanged, but with client sign-ups on (D-009 amendment A1) the sign-up trigger runs for every client, so the "always `'user'`" rule and the metadata-escalation tests in example 02 carry more weight.** The console is Google only: the profiles role is the only app role, and there is no MFA.

Owner: `supabase-auth-engineer`. Shared by `security-expert`, `qa-engineer` and `software-architect`.

Sources and read dates: `knowledge/supabase-auth-engineer/docs/04-rls-profiles-roles.md`. Official pages: https://supabase.com/docs/guides/database/postgres/row-level-security · https://supabase.com/docs/guides/auth/managing-user-data · https://www.postgresql.org/docs/current/sql-createpolicy.html · https://www.postgresql.org/docs/current/sql-grant.html · https://www.postgresql.org/docs/current/sql-createfunction.html.

## The table (Planned)

```
public.profiles
  id         uuid primary key references auth.users (id) on delete cascade
  role       text not null default 'user' check (role in ('user','super_admin'))
  created_at timestamptz not null default now()
```

No email, Google name or photo is copied into it. **Phase 1 addition, written but not applied (2026-12-03):** `display_name text null` (typed by the client on `/account/profile`, never copied from Google or `user_metadata`; trimmed, 1 to 50 characters, no control or bidi controls), with `grant update (display_name)` to `authenticated` and one update policy `profiles_update_own` (own row, `using` and `with check`). Migration `supabase/migrations/0003_profile_display_name.sql`, proven by `examples/04-profile-display-name.mjs`. Once applied, rule 2's "no update policy" no longer holds: the role is then protected by the column grant and the trigger (both required), and other rows by RLS. See note 04's addendum. Supabase holds account data only. Bookings and questionnaires stay in Netlify Forms (D-002).

## Four rules (Planned)

1. **Grants first, policies second.** Postgres checks the table grant, then RLS. On existing projects new `public` tables start with every privilege for `anon`, `authenticated` and `service_role`, and a policy never takes a grant back. So always `revoke all on public.profiles from anon, authenticated;` and then `grant select ... to authenticated`.
2. **One policy:** `for select to authenticated using ((select auth.uid()) = id)`. Always write `to <role>` (no `to` means `public`, which includes `anon`). Wrap `auth.uid()` in `(select ...)`. No insert, update or delete policy. Never add `or auth.uid() is null`.
3. **A role guard trigger** (`before insert or update`, `security invoker`, `set search_path = ''`) that raises unless `current_user = 'postgres'` when the role or id changes or a non-`user` row is inserted. Unverified: that the dashboard SQL editor runs as `postgres`. If it does not, the owner's first update fails loudly and the allowed role name is adjusted.
4. **The sign-up trigger (R-12)** is `private.handle_new_user()`, in a `private` schema the Data API does not expose (`create schema private;`). It is `security definer`, `set search_path = ''`, qualifies every name (`public.profiles`), and does `insert into public.profiles (id, role) values (new.id, 'user') on conflict (id) do nothing`: **always `'user'`, never reads `raw_user_meta_data`** (the user edits that field). Revoke execute from `public`, `anon` and `authenticated` (Postgres grants it to PUBLIC by default). The trigger on `auth.users` calls `private.handle_new_user()`. A missing schema qualifier makes every sign-up fail with `Database error saving new user`. Lint rule: no `security definer` function in `public` that touches `profiles`.

Three independent layers stop role escalation: the revoked privilege (error), RLS with no update policy (0 rows), and the trigger (error). Example 02 tests each alone by switching the others off, and has negative controls: RLS off shows other users' rows, the trigger dropped lets a user become `super_admin`, and a naive sign-up trigger that trusts the metadata hands out `super_admin`.

Column privileges: `grant update (col)` is separate from a table-level grant, and revoking one column does **not** undo a table-level grant (revoke the table-level one first). Supabase recommends RLS plus a roles table over column privileges, which is why roles live in `profiles` that the API can only read.

## Reading the role (Planned, R-11, R-2)

On every `/api/console/*` request on the auth site, after the token is verified (`readRole` in `_lib/auth-supabase.ts`; guard step 5, which runs before the console-password unlock, so a client account never reaches the password or the lockout): `GET <url>/rest/v1/profiles?select=role&id=eq.<sub>` with `apikey: <publishable key>` and `Authorization: Bearer <the user's access token>`, through the injected `deps.fetch`. **No supabase-js in functions.** `sub` is UUID-checked before it goes into the URL. RLS also limits the read to the caller's own row. **Exactly one row with `super_admin` passes.** Zero rows, several rows or a `user` row give 403 `role_required`; a REST 401 gives 401 `unauthorized`; a 5xx or a timeout gives 503 `auth_unavailable` (fail closed). Do not trust the JWT `role` claim (it is `authenticated` for everyone) or `user_metadata`. **No Custom Access Token hook, and no JS-side role cache**: a role change (including removal) must take effect on the next request, and the role-revoked test only works with a per-request read. Only the user's token and the publishable key are sent.

## First super_admin, the owner step (Planned)

Order (R-32, Planned): sign-ups stay **off** until the owner is `super_admin` and the R-31 launch gates pass.

1. With sign-ups off, she creates her user in the Supabase dashboard (Add user, auto-confirmed) with her Google address. The sign-up trigger gives it role `user`.
2. In the dashboard **SQL editor** she runs:

```
update public.profiles set role = 'super_admin'
where id = (select id from auth.users where email = '<her email>');
```

3. At the cutover she signs in with **Google** on `/console` (the console has no email and password form), which links to that user. *Unverified:* that this linking works while sign-ups are off (plan §7.6, dev-project check). If it does not, she opens sign-ups for that minute, signs in, sets the role, then continues.
4. Only then do sign-ups go on.

An earlier unconfirmed password identity for her address is removed by her Google sign-in (Auth server source, `external.go` around l.441), and could never unlock the console anyway, because the unlock requires an `oauth` `amr` entry (R-25). "Allow new users to sign up = off" blocks a first-time Google sign-in (`signup_disabled`), which is why step 1 comes first.

The statement is the only way to grant the role, and also how she removes it (set it back to `user`). The app has no secret key and users cannot change roles. A person must run it. An agent never does. Granting the role is not enough to use the console: she also needs the console password (`CONSOLE_PASSWORD_HASH`) to unlock it.

## What sign-ups on means for the table (Planned; Wave D, plan §7, Jana's report §3)

- **No session:** a caller with the publishable key can call the Auth endpoints. `signUp` and `/otp` (with `create_user` true) create `auth.users` rows, and our trigger inserts a `profiles` row with role `user` even before confirmation. That counts against the 500 MB Free database limit, and each call can send email. The Data API gives such a caller nothing: `anon` has no grants on `profiles`, `private` is not exposed, and execute is revoked.
- **Confirmed clients** can read their own `profiles` row; update their own email, password and `user_metadata` (we never read it); and sign out. Console routes answer 403 `role_required`. Anonymous sign-ins would get the `authenticated` role (`auth-anonymous`), so keep them off; the verifier also rejects `is_anonymous`.
- *Unverified:* whether unconfirmed users are ever cleaned up automatically. Treat it as an owner retention task (12 months inactive is recommended).

## Never

Put a secret key or `service_role` anywhere in the app. Expose the `auth` schema. Authorize on `user_metadata`. Create a table in `public` without RLS and explicit grants. Add further tables, Edge Functions, Storage or Realtime without a new decision (D-009).
