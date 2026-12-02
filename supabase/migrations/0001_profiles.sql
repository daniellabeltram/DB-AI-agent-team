-- profiles: one row per Supabase Auth user, holding the app role. Contract V2-C3 (unchanged) and P1 item 8
-- (docs/plans/v2-phase1-client-accounts.md); D-009 amendment A2 (phase 1, client accounts). Owner: supabase-auth-engineer (Jana).
--
-- DENY-LISTED (supabase/**): changes only through a human-reviewed commit, and security-expert approves the SQL before
-- anyone runs it. The orchestrator applies it once, after that approval. Nothing in the app runs SQL.
-- Proven offline by knowledge/supabase-auth-engineer/examples/02-profiles-rls.mjs, which runs THIS file in an embedded
-- Postgres (PGlite) as the anon and authenticated roles.
--
-- Supabase holds account data only. No email, name or photo is copied here, and bookings never come here (D-002).
-- Rules: users read only their own row; nobody but the dashboard role writes; roles never come from user metadata.
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  role text not null default 'user' check (role in ('user', 'super_admin')),
  created_at timestamptz not null default now()
);

-- Layer 2: row level security on, one select policy, no insert/update/delete policy.
alter table public.profiles enable row level security;

-- Layer 1: privileges. A policy never removes a grant, so take everything away, then give back read-only.
revoke all on table public.profiles from anon, authenticated;
grant select on table public.profiles to authenticated;

create policy profiles_select_own
  on public.profiles
  for select
  to authenticated
  using ((select auth.uid()) = id);

-- Layer 3: a trigger that refuses role and id changes (and non-"user" inserts) from anyone but the dashboard role.
-- Invoker rights on purpose, so current_user is the caller. 'postgres' is the role the Supabase dashboard SQL editor runs as (unverified).
create function public.protect_profile_role()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user <> 'postgres' then
    if tg_op = 'INSERT' and new.role <> 'user' then
      raise exception 'new profiles must start as user' using errcode = '42501';
    end if;
    if tg_op = 'UPDATE' and (new.role is distinct from old.role or new.id is distinct from old.id) then
      raise exception 'profiles.role can only be changed from the Supabase dashboard' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

create trigger profiles_protect_role
  before insert or update on public.profiles
  for each row execute function public.protect_profile_role();

-- The sign-up trigger (R-12): it lives in the "private" schema, which the Data API does not expose, so it can never be
-- called as an RPC. In plain Postgres a new schema grants nothing to anon or authenticated, so no extra grant is
-- written here (unverified on a real Supabase project: check it on the dev project).
-- security definer, empty search_path (every name is schema-qualified), always 'user',
-- "on conflict (id) do nothing" so a repeated insert never fails a sign-up, and it never reads raw_user_meta_data
-- (the user controls that field).
create schema private;

create function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, role) values (new.id, 'user')
  on conflict (id) do nothing;
  return new;
end;
$$;

revoke execute on function private.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- Owner step (the only way to make a super_admin; run it in the Supabase dashboard SQL editor, never from the app):
--   update public.profiles set role = 'super_admin'
--   where id = (select id from auth.users where email = 'owner@example.com');

-- Hygiene (Bastian, phase-1 review): trigger functions cannot be called directly, but revoke anyway.
revoke execute on function public.protect_profile_role() from public, anon, authenticated;
