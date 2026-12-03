-- profiles.display_name: the name a client types on /account/profile so the account page can say "Hello, <name>".
-- Owner request 2026-12-03; design by the orchestrator (D-009 amendment A2, phase 1). Owner: supabase-auth-engineer (Jana).
--
-- DENY-LISTED (supabase/**): changes only through a human-reviewed commit, and security-expert approves the SQL before
-- anyone runs it. The orchestrator applies it once, after that approval, AFTER 0001 and 0002. Nothing in the app runs SQL.
-- Proven offline by knowledge/supabase-auth-engineer/examples/04-profile-display-name.mjs, which runs 0001 and THIS file
-- in an embedded Postgres (PGlite) as the anon and authenticated roles.
--
-- What it adds, and nothing else:
--   1. A nullable display_name column with a shape check (the browser checks the same rules first, src/auth/api.ts).
--   2. UPDATE on that ONE column for authenticated (a column-level grant). Role, id and created_at stay unwritable.
--   3. An update policy limited to the caller's own row.
-- The name is typed by the user. It is never copied from Google or from raw_user_meta_data (the user controls that field
-- and Google writes its own name there), and nothing authorizes on it. Supabase still holds account data only (D-002).
--
-- What changes for the escalation layers of 0001: an authenticated user can now update their OWN row, so layer 2 (RLS with
-- no update policy) no longer stops an own-row role change on its own. The role stays protected by layer 1 (UPDATE is
-- granted on display_name only, so "set role = ..." is "permission denied") and layer 3 (the role-guard trigger, which
-- raises unless current_user is the dashboard role). Other users' rows are still 0 rows under RLS. Example 04 tests each.

begin;

alter table public.profiles
  add column display_name text null;

-- Trimmed, 1 to 50 characters (char_length counts characters, not bytes), no control characters. NULL means "no name".
-- [[:cntrl:]] depends on the database locale for characters above 127, so the second pattern lists C0, DEL, C1, the line
-- and paragraph separators, and the bidi embedding, override and isolate controls explicitly (locale-independent).
alter table public.profiles
  add constraint profiles_display_name_shape check (
    display_name = btrim(display_name)
    and char_length(btrim(display_name)) between 1 and 50
    and display_name !~ '[[:cntrl:]]'
    and display_name !~ '[\u0001-\u001f\u007f-\u009f\u2028\u2029\u202a-\u202e\u2066-\u2069]'
  );

-- Grants first, policies second. 0001 revoked every table-level privilege; revoke table-level UPDATE again so this file
-- holds on its own (a column-level revoke would NOT undo a table-level grant), then grant the one column.
revoke update on table public.profiles from anon, authenticated;
grant update (display_name) on table public.profiles to authenticated;

-- Own row only. UPDATE also needs the existing select policy (profiles_select_own), which limits reads to the same row.
create policy profiles_update_own
  on public.profiles
  for update
  to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

commit;
