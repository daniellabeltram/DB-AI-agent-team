---
name: supabase-rls-profiles
description: Planned (D-009, not built) the one Supabase table PhotobookingTeam owns - public.profiles with a role column (user or super_admin) under row level security - plus grants and column privileges, the role-guard trigger, the security definer sign-up trigger with an empty search_path, the first super_admin owner step, and reading the role with the user's own token. Use when writing, reviewing or testing the profiles SQL, RLS policies or role checks.
user-invocable: false
---

# Supabase RLS and the profiles table (S29)

**Planned (D-009, not built).** No SQL runs anywhere yet. The tested SQL is `knowledge/supabase-auth-engineer/examples/fixtures/profiles.sql`; `examples/02-profiles-rls.mjs` runs it in an embedded Postgres and proves the rules below, except that the execute revoke on `private.handle_new_user()` has no test of its own yet and the dashboard role name is a stub. Rulings R-11 and R-12 (`docs/plans/supabase-auth-plan.md` §5) and contract V2-C3 (`docs/plans/v2-auth-build-plan.md` §3; the build copies the SQL to `supabase/migrations/0001_profiles.sql`) override older notes.

Owner: `supabase-auth-engineer`. Shared by `security-expert`, `qa-engineer` and `software-architect`.

Sources and read dates: `knowledge/supabase-auth-engineer/docs/04-rls-profiles-roles.md`. Official pages: https://supabase.com/docs/guides/database/postgres/row-level-security · https://supabase.com/docs/guides/auth/managing-user-data · https://www.postgresql.org/docs/current/sql-createpolicy.html · https://www.postgresql.org/docs/current/sql-grant.html · https://www.postgresql.org/docs/current/sql-createfunction.html.

## The table (Planned)

```
public.profiles
  id         uuid primary key references auth.users (id) on delete cascade
  role       text not null default 'user' check (role in ('user','super_admin'))
  created_at timestamptz not null default now()
```

No email, Google name or photo is copied into it. Supabase holds account data only. Bookings and questionnaires stay in Netlify Forms (D-002).

## Four rules (Planned)

1. **Grants first, policies second.** Postgres checks the table grant, then RLS. On existing projects new `public` tables start with every privilege for `anon`, `authenticated` and `service_role`, and a policy never takes a grant back. So always `revoke all on public.profiles from anon, authenticated;` and then `grant select ... to authenticated`.
2. **One policy:** `for select to authenticated using ((select auth.uid()) = id)`. Always write `to <role>` (no `to` means `public`, which includes `anon`). Wrap `auth.uid()` in `(select ...)`. No insert, update or delete policy. Never add `or auth.uid() is null`.
3. **A role guard trigger** (`before insert or update`, `security invoker`, `set search_path = ''`) that raises unless `current_user = 'postgres'` when the role or id changes or a non-`user` row is inserted. Unverified: that the dashboard SQL editor runs as `postgres`. If it does not, the owner's first update fails loudly and the allowed role name is adjusted.
4. **The sign-up trigger (R-12)** is `private.handle_new_user()`, in a `private` schema the Data API does not expose (`create schema private;`). It is `security definer`, `set search_path = ''`, qualifies every name (`public.profiles`), and does `insert into public.profiles (id, role) values (new.id, 'user') on conflict (id) do nothing`: **always `'user'`, never reads `raw_user_meta_data`** (the user edits that field). Revoke execute from `public`, `anon` and `authenticated` (Postgres grants it to PUBLIC by default). The trigger on `auth.users` calls `private.handle_new_user()`. A missing schema qualifier makes every sign-up fail with `Database error saving new user`. Lint rule: no `security definer` function in `public` that touches `profiles`.

Three independent layers stop role escalation: the revoked privilege (error), RLS with no update policy (0 rows), and the trigger (error). Example 02 tests each alone by switching the others off, and has negative controls: RLS off shows other users' rows, the trigger dropped lets a user become `super_admin`, and a naive sign-up trigger that trusts the metadata hands out `super_admin`.

Column privileges: `grant update (col)` is separate from a table-level grant, and revoking one column does **not** undo a table-level grant (revoke the table-level one first). Supabase recommends RLS plus a roles table over column privileges, which is why roles live in `profiles` that the API can only read.

## Reading the role (Planned, R-11, R-2)

On every `/api/console/*` request, after the token is verified (`readRole` in `_lib/auth-supabase.ts`): `GET <url>/rest/v1/profiles?select=role&id=eq.<sub>` with `apikey: <publishable key>` and `Authorization: Bearer <the user's access token>`, through the injected `deps.fetch`. **No supabase-js in functions.** `sub` is UUID-checked before it goes into the URL. RLS also limits the read to the caller's own row. **Exactly one row with `super_admin` passes.** Zero rows, several rows or a `user` row give 403 `role_required`; a REST 401 gives 401 `unauthorized`; a 5xx or a timeout gives 503 `auth_unavailable` (fail closed). Do not trust the JWT `role` claim (it is `authenticated` for everyone) or `user_metadata`. **No Custom Access Token hook, and no JS-side role cache**: a role change (including removal) must take effect on the next request, and the role-revoked test only works with a per-request read. Only the user's token and the publishable key are sent.

## First super_admin, the owner step (Planned)

The owner's account must exist and be confirmed first. Sign-ups are **off at launch** (R-14), so how her account is created (sign-ups on for a moment, or added in the dashboard) is *Unverified* and goes into the build's owner checklist (`docs/supabase-setup-checklist.md`). She signs in on `/console` with email, password and TOTP (no Google there, R-3), so if she first signed up with Google she sets a password once. Then, in the Supabase dashboard **SQL editor**:

```
update public.profiles set role = 'super_admin'
where id = (select id from auth.users where email = '<her email>');
```

This is the only way to grant the role, and also how she removes it (set it back to `user`). The app has no secret key and users cannot change roles. A person must run it. An agent never does.

## Never

Put a secret key or `service_role` anywhere in the app. Expose the `auth` schema. Authorize on `user_metadata`. Create a table in `public` without RLS and explicit grants. Add further tables, Edge Functions, Storage or Realtime without a new decision (D-009).
