// Worked example 2 (D-009 amendment A2, phase 1): the profiles migration that ships, supabase/migrations/0001_profiles.sql,
// run in an embedded Postgres (PGlite, WASM, in memory, no network) as the roles "anon" and "authenticated".
// Reading the real migration (not a copy) means this example tests the exact SQL the orchestrator applies after
// security-expert approves it.
// Proves: own row only; no insert/update/delete; the three escalation layers one at a time; sign-up ignores
// raw_user_meta_data; nobody but the owner can execute private.handle_new_user(); the owner (dashboard role "postgres")
// can set super_admin; "no profile row" reads back as no rows.
// Negative controls (so we know the tests bite): RLS off, the trigger dropped, a naive sign-up trigger, and execute re-granted.
// What it does NOT prove: Supabase's own role setup. The roles, auth.uid() and default grants in fixtures/supabase-stubs.sql
// are modelled on the docs. The first real apply on the project is the owner-side check.
// Run: node knowledge/supabase-auth-engineer/examples/02-profiles-rls.mjs   (needs: npm install in knowledge/)
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";

const here = dirname(fileURLToPath(import.meta.url));
const STUBS = readFileSync(join(here, "fixtures", "supabase-stubs.sql"), "utf8");
const MIGRATION = join(here, "..", "..", "..", "supabase", "migrations", "0001_profiles.sql");
const PROFILES = readFileSync(MIGRATION, "utf8");

const ALICE = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const BOB = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const OWNER = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

let count = 0;
const pass = (label) => console.log(`  ok   ${label}`) || count++;

async function freshDb() {
  const db = new PGlite();
  await db.exec(STUBS);
  await db.exec(PROFILES);
  await db.query(
    "insert into auth.users (id, email) values ($1, 'alice@example.com'), ($2, 'bob@example.com'), ($3, 'owner@example.com')",
    [ALICE, BOB, OWNER],
  );
  return db;
}

/** Run fn as an API role. `sub` is the user id in the JWT claims (null = a token with no sub, or the anon key). */
async function as(db, role, sub, fn) {
  assert.ok(["anon", "authenticated"].includes(role));
  await db.exec(`set role ${role}`);
  await db.query("select set_config('request.jwt.claims', $1, false)", [sub ? JSON.stringify({ sub, role }) : ""]);
  try {
    return await fn();
  } finally {
    await db.exec("reset role");
    await db.query("select set_config('request.jwt.claims', '', false)");
  }
}

/** Never throws: returns { ok, rows } or { ok: false, message }. */
async function attempt(db, sql, params = []) {
  try {
    const r = await db.query(sql, params);
    return { ok: true, rows: r.rows };
  } catch (e) {
    return { ok: false, message: String(e?.message ?? e) };
  }
}

const roleOf = async (db, id) => (await db.query("select role from public.profiles where id = $1", [id])).rows[0]?.role;
const ownRowOnly = (rows) => rows.length === 1 && rows[0].id === ALICE;

// ---------------------------------------------------------------- DB 1: the default configuration

const db1 = await freshDb();
{
  assert.equal((await db1.query("select current_user as u")).rows[0].u, "postgres");
  assert.equal(await as(db1, "authenticated", ALICE, async () => (await db1.query("select current_user as u")).rows[0].u), "authenticated");
  pass("the session can switch between the dashboard role (postgres) and the API roles");

  const all = (await db1.query("select id, role from public.profiles")).rows;
  assert.equal(all.length, 3, "the sign-up trigger made one profile per user");
  assert.ok(all.every((r) => r.role === "user"));
  pass("sign-up trigger: 3 users, 3 profiles, all role user");
}
{
  // Reads.
  const mine = await as(db1, "authenticated", ALICE, () => attempt(db1, "select id, role from public.profiles"));
  assert.equal(mine.ok, true);
  assert.equal(ownRowOnly(mine.rows), true);
  pass("a user selects only their own row");

  const theirs = await as(db1, "authenticated", ALICE, () => attempt(db1, "select id from public.profiles where id = $1", [BOB]));
  assert.deepEqual(theirs.rows, []);
  pass("a user cannot read another user's row, even by id");

  const nosub = await as(db1, "authenticated", null, () => attempt(db1, "select id from public.profiles"));
  assert.deepEqual(nosub.rows, []);
  pass("a token with no sub (auth.uid() is null) reads nothing");

  const anon = await as(db1, "anon", null, () => attempt(db1, "select id from public.profiles"));
  assert.equal(anon.ok, false);
  assert.match(anon.message, /permission denied/i);
  pass("anon is refused outright (permission denied, no grant)");

  // The role read the server will do, with the user's own token.
  const roleRead = await as(db1, "authenticated", ALICE, () => attempt(db1, "select role from public.profiles where id = $1", [ALICE]));
  assert.deepEqual(roleRead.rows, [{ role: "user" }]);
  pass("the role read returns the caller's own role");
}
{
  // Writes through the API roles: layer 1 (privileges) is what answers first.
  const upd = await as(db1, "authenticated", ALICE, () => attempt(db1, "update public.profiles set role = 'super_admin' where id = $1 returning id", [ALICE]));
  assert.equal(upd.ok, false);
  assert.match(upd.message, /permission denied for table profiles/i);
  const updOther = await as(db1, "authenticated", ALICE, () => attempt(db1, "update public.profiles set role = 'super_admin' where id = $1 returning id", [BOB]));
  assert.equal(updOther.ok, false);
  assert.match(updOther.message, /permission denied for table profiles/i);
  pass("update role (own row, other row): permission denied (layer 1, the revoked privilege)");

  const ins = await as(db1, "authenticated", ALICE, () => attempt(db1, "insert into public.profiles (id, role) values (gen_random_uuid(), 'super_admin')"));
  assert.equal(ins.ok, false);
  assert.match(ins.message, /permission denied for table profiles/i);
  const del = await as(db1, "authenticated", ALICE, () => attempt(db1, "delete from public.profiles where id = $1 returning id", [ALICE]));
  assert.equal(del.ok, false);
  assert.match(del.message, /permission denied for table profiles/i);
  const anonUpd = await as(db1, "anon", null, () => attempt(db1, "update public.profiles set role = 'super_admin' returning id"));
  assert.equal(anonUpd.ok, false);
  pass("insert and delete as authenticated, and update as anon: permission denied");

  assert.equal(await roleOf(db1, ALICE), "user");
  assert.equal((await db1.query("select count(*)::int as n from public.profiles")).rows[0].n, 3);
  pass("nothing changed underneath");
}
{
  // The owner step: the dashboard role may set super_admin, and it is the only way.
  const set = await attempt(db1, "update public.profiles set role = 'super_admin' where id = (select id from auth.users where email = 'owner@example.com') returning id, role");
  assert.equal(set.ok, true);
  assert.deepEqual(set.rows, [{ id: OWNER, role: "super_admin" }]);
  const ownerRead = await as(db1, "authenticated", OWNER, () => attempt(db1, "select role from public.profiles where id = $1", [OWNER]));
  assert.deepEqual(ownerRead.rows, [{ role: "super_admin" }]);
  const aliceSeesOwner = await as(db1, "authenticated", ALICE, () => attempt(db1, "select id from public.profiles where id = $1", [OWNER]));
  assert.deepEqual(aliceSeesOwner.rows, []);
  pass("the dashboard role can set super_admin; the owner reads it; others still can't see that row");

  // No profile row: the server must answer 403, so the read must come back empty.
  await db1.query("delete from public.profiles where id = $1", [BOB]);
  const noRow = await as(db1, "authenticated", BOB, () => attempt(db1, "select role from public.profiles where id = $1", [BOB]));
  assert.deepEqual(noRow.rows, []);
  pass("a user with no profile row reads back no rows (the gate answers 403)");

  // Deleting an auth user removes the profile (on delete cascade).
  await db1.query("delete from auth.users where id = $1", [ALICE]);
  assert.equal(await roleOf(db1, ALICE), undefined);
  pass("deleting the auth user deletes the profile (cascade)");
}
{
  // The sign-up trigger function can't be called by the API roles: execute is revoked from PUBLIC, anon and authenticated.
  for (const role of ["anon", "authenticated"]) {
    const can = (await db1.query("select has_function_privilege($1, 'private.handle_new_user()', 'execute') as ok", [role])).rows[0].ok;
    assert.equal(can, false, `${role} must not be able to execute private.handle_new_user()`);
  }
  const call = await as(db1, "authenticated", OWNER, () => attempt(db1, "select private.handle_new_user()"));
  assert.equal(call.ok, false);
  assert.match(call.message, /permission denied/i);
  pass("anon and authenticated cannot execute private.handle_new_user() (execute revoked; the call is refused)");
}
await db1.close();

// ---------------------------------------------------------------- DB 2: the three layers, one at a time

const db2 = await freshDb();
{
  const escalate = () => as(db2, "authenticated", ALICE, () => attempt(db2, "update public.profiles set role = 'super_admin' where id = $1 returning id", [ALICE]));

  // Layer 1 alone is on: privileges.
  let r = await escalate();
  assert.equal(r.ok, false);
  assert.match(r.message, /permission denied for table profiles/i);
  pass("layer 1 (privileges): the update is refused");

  // Someone re-grants UPDATE by mistake. Layer 2 (RLS with no update policy) still stops it: 0 rows.
  await db2.exec("grant update on table public.profiles to authenticated");
  r = await escalate();
  assert.equal(r.ok, true);
  assert.deepEqual(r.rows, []);
  assert.equal(await roleOf(db2, ALICE), "user");
  pass("layer 2 (RLS, no update policy): with UPDATE re-granted, 0 rows change");

  // Someone also adds an update policy. Layer 3 (the trigger) still stops it.
  await db2.exec("create policy tmp_update_own on public.profiles for update to authenticated using ((select auth.uid()) = id) with check ((select auth.uid()) = id)");
  r = await escalate();
  assert.equal(r.ok, false);
  assert.match(r.message, /can only be changed from the Supabase dashboard/i);
  assert.equal(await roleOf(db2, ALICE), "user");
  pass("layer 3 (trigger): with the grant AND a policy, the trigger raises");

  // Same for a self-made profile with a bad role, once insert is wrongly granted too.
  await db2.exec("grant insert on table public.profiles to authenticated");
  await db2.exec("create policy tmp_insert_own on public.profiles for insert to authenticated with check ((select auth.uid()) = id)");
  await db2.query("delete from public.profiles where id = $1", [ALICE]);
  const ins = await as(db2, "authenticated", ALICE, () => attempt(db2, "insert into public.profiles (id, role) values ($1, 'super_admin') returning id", [ALICE]));
  assert.equal(ins.ok, false);
  assert.match(ins.message, /must start as user/i);
  pass("layer 3 also refuses a self-inserted super_admin row");

  // Negative control: without the trigger the same misconfiguration is an escalation.
  await db2.exec("drop trigger profiles_protect_role on public.profiles");
  await db2.query("insert into public.profiles (id, role) values ($1, 'user')", [ALICE]);
  r = await escalate();
  assert.equal(r.ok, true);
  assert.equal(r.rows.length, 1);
  assert.equal(await roleOf(db2, ALICE), "super_admin");
  pass("negative control: trigger dropped plus grant plus policy, and the user DOES become super_admin (the test bites)");
}
await db2.close();

// ---------------------------------------------------------------- DB 3 and 4: sign-up ignores user metadata

const db3 = await freshDb();
{
  await db3.query(
    "insert into auth.users (id, email, raw_user_meta_data, raw_app_meta_data) values ($1, 'mallory@example.com', $2::jsonb, $2::jsonb)",
    ["dddddddd-dddd-4ddd-8ddd-dddddddddddd", JSON.stringify({ role: "super_admin", is_admin: true })],
  );
  assert.equal(await roleOf(db3, "dddddddd-dddd-4ddd-8ddd-dddddddddddd"), "user");
  pass('sign-up with raw_user_meta_data {"role":"super_admin"} still gets role user');
}
await db3.close();

const db4 = await freshDb();
{
  // Negative control: a sign-up trigger that trusts the metadata. (Runs as the owner, so the role guard can't help.)
  await db4.exec(`
    create or replace function private.handle_new_user() returns trigger language plpgsql security definer set search_path = '' as $$
    begin
      insert into public.profiles (id, role) values (new.id, coalesce(new.raw_user_meta_data ->> 'role', 'user'));
      return new;
    end;
    $$;
  `);
  await db4.query("insert into auth.users (id, email, raw_user_meta_data) values ($1, 'mallory@example.com', $2::jsonb)", [
    "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
    JSON.stringify({ role: "super_admin" }),
  ]);
  assert.equal(await roleOf(db4, "dddddddd-dddd-4ddd-8ddd-dddddddddddd"), "super_admin");
  pass("negative control: a naive sign-up trigger that reads the metadata DOES hand out super_admin (the test bites)");
}
await db4.close();

// ---------------------------------------------------------------- DB 5: negative control for the read test

const db5 = await freshDb();
{
  await db5.exec("alter table public.profiles disable row level security");
  const leaked = await as(db5, "authenticated", ALICE, () => attempt(db5, "select id, role from public.profiles"));
  assert.equal(leaked.ok, true);
  assert.equal(ownRowOnly(leaked.rows), false, "with RLS off the 'own row only' check must fail");
  assert.equal(leaked.rows.length, 3);
  pass("negative control: with RLS disabled the user sees all 3 rows, so the own-row-only check really bites");
}
await db5.close();

// ---------------------------------------------------------------- DB 6: negative control for the execute revoke

const db6 = await freshDb();
{
  await db6.exec("grant execute on function private.handle_new_user() to authenticated");
  const can = (await db6.query("select has_function_privilege('authenticated', 'private.handle_new_user()', 'execute') as ok")).rows[0].ok;
  assert.equal(can, true);
  pass("negative control: with execute re-granted, the privilege check reports true (the revoke test bites)");
}
await db6.close();

// ---------------------------------------------------------------- The file itself

{
  assert.doesNotMatch(PROFILES, /^(?!\s*--).*raw_(user|app)_meta_data/im);
  assert.doesNotMatch(PROFILES, /^(?!\s*--).*\bservice_role\b/im);
  pass("the migration's SQL (outside comments) never reads user or app metadata and never names service_role");
}

console.log(`\n${count} checks passed`);
