---
name: supabase-rls-profiles
description: Planned (D-009, not built) the one Supabase table PhotobookingTeam owns - public.profiles with a role column (user or super_admin) under row level security - plus grants and column privileges, the role-guard trigger, the security definer sign-up trigger with an empty search_path, the first super_admin owner step, and reading the role with the user's own token. Use when writing, reviewing or testing the profiles SQL, RLS policies or role checks.
user-invocable: false
---

# Supabase RLS and the profiles table (S29)

**Planned (D-009, not built).** No SQL runs anywhere yet. The tested SQL is `knowledge/supabase-auth-engineer/examples/fixtures/profiles.sql`; `examples/02-profiles-rls.mjs` runs it in an embedded Postgres and proves every rule below.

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
3. **A role guard trigger** (`before insert or update`, invoker rights, `set search_path = ''`) that raises unless `current_user = 'postgres'` when the role or id changes or a non-`user` row is inserted. Unverified: that the dashboard SQL editor runs as `postgres`. If it does not, the owner's first update fails loudly and the allowed role name is adjusted.
4. **The sign-up trigger** `handle_new_user()` is `security definer`, `set search_path = ''`, qualifies every name (`public.profiles`), **always inserts `'user'` and never reads `raw_user_meta_data`** (the user edits that field). Revoke execute from `public`, `anon` and `authenticated` (Postgres grants it to PUBLIC by default). A missing schema qualifier makes every sign-up fail with `Database error saving new user`.

Three independent layers stop role escalation: the revoked privilege (error), RLS with no update policy (0 rows), and the trigger (error). Example 02 tests each alone by switching the others off, and has negative controls: RLS off shows other users' rows, the trigger dropped lets a user become `super_admin`, and a naive sign-up trigger that trusts the metadata hands out `super_admin`.

Column privileges: `grant update (col)` is separate from a table-level grant, and revoking one column does **not** undo a table-level grant (revoke the table-level one first). Supabase recommends RLS plus a roles table over column privileges, which is why roles live in `profiles` that the API can only read.

## Reading the role (Planned, plan Q3)

On every `/api/console/*` request, after the token is verified: select `role` from `profiles` where `id` = the verified `sub`, **using the user's own access token** with the publishable key. RLS also limits it to their own row. No row, any error, or anything but `super_admin` is **403**. Do not trust the JWT `role` claim (it is `authenticated` for everyone) or `user_metadata`. A custom access token hook can add an `app_role` claim as a UI hint only: a role change would not reach the token until the next refresh. Unverified: that supabase-js sends a custom global `Authorization` header on `.from()` calls, so cover this with a mocked-REST test, or use a plain `fetch` to `/rest/v1/profiles`.

## First super_admin, the owner step (Planned)

The owner signs up in the app and confirms her email. Then, in the Supabase dashboard **SQL editor**:

```
update public.profiles set role = 'super_admin'
where id = (select id from auth.users where email = '<her email>');
```

This is the only way to grant the role, and also how she removes it (set it back to `user`). The app has no secret key and users cannot change roles. A person must run it. An agent never does.

## Never

Put a secret key or `service_role` anywhere in the app. Expose the `auth` schema. Authorize on `user_metadata`. Create a table in `public` without RLS and explicit grants. Add further tables, Edge Functions, Storage or Realtime without a new decision (D-009).
