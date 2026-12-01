-- Stand-ins for what a real Supabase project already has, so profiles.sql can run in a plain Postgres.
-- Modelled from the Supabase docs (api-keys, row-level-security, managing-user-data); NOT copied from a real project.
-- Planned (D-009, not built).

create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;

create schema auth;
grant usage on schema auth to anon, authenticated, service_role;
grant usage on schema public to anon, authenticated, service_role;

create table auth.users (
  id uuid primary key default gen_random_uuid(),
  email text unique,
  raw_user_meta_data jsonb not null default '{}'::jsonb, -- the user can edit this in real Supabase
  raw_app_meta_data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- auth.uid(): the "sub" of the request's JWT claims, or null. (Supabase's own definition reads the same setting.)
create function auth.uid() returns uuid
language sql stable
as $$
  select nullif(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub', '')::uuid
$$;
grant execute on function auth.uid() to anon, authenticated, service_role;

-- Worst case for the tests: new tables in public start with every privilege granted to the API roles
-- (the Supabase RLS guide says existing projects do this).
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
