// Worked example 4 (D-009 amendment A2, phase 1): supabase/migrations/0003_profile_display_name.sql on top of
// 0001_profiles.sql, run in an embedded Postgres (PGlite, WASM, in memory, no network) as "anon" and "authenticated".
// Reads the real migration files (not copies), so it tests the exact SQL the orchestrator applies after security-expert approves.
// (0002 is skipped: it only revokes execute on public.rls_auto_enable(), a function the real project shipped with and the
// stubs do not have; it does not touch profiles.)
// Proves: a user can set, change and clear (null) their OWN display_name and nothing else: not role, id or created_at, not
// another user's row, no insert or delete; anon gets nothing; the shape check (trimmed, 1-50 characters, no control or bidi
// controls) holds for synthetic names (long, emoji, RTL, "<script>"); the owner (dashboard role) can still set super_admin.
// Negative controls (so the tests bite): the policy dropped (0 rows), the check dropped (bad names stored), a table-level
// UPDATE grant plus the trigger dropped (escalation), RLS off (other rows change).
// NOT proven: Supabase's own role setup and locale (the stubs are modelled on the docs); PostgREST's PATCH mapping.
// Run: node knowledge/supabase-auth-engineer/examples/04-profile-display-name.mjs   (needs: npm install in knowledge/)
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";

const here = dirname(fileURLToPath(import.meta.url));
const migrations = join(here, "..", "..", "..", "supabase", "migrations");
const STUBS = readFileSync(join(here, "fixtures", "supabase-stubs.sql"), "utf8");
const M0001 = readFileSync(join(migrations, "0001_profiles.sql"), "utf8");
const M0003 = readFileSync(join(migrations, "0003_profile_display_name.sql"), "utf8");

const ALICE = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const BOB = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const OWNER = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

let count = 0;
const pass = (label) => console.log(`  ok   ${label}`) || count++;

async function freshDb() {
  const db = new PGlite();
  await db.exec(STUBS);
  await db.exec(M0001);
  await db.exec(M0003);
  await db.query(
    "insert into auth.users (id, email) values ($1, 'alice@example.com'), ($2, 'bob@example.com'), ($3, 'owner@example.com')",
    [ALICE, BOB, OWNER],
  );
  return db;
}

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

async function attempt(db, sql, params = []) {
  try {
    const r = await db.query(sql, params);
    return { ok: true, rows: r.rows };
  } catch (e) {
    return { ok: false, message: String(e?.message ?? e) };
  }
}

const row = async (db, id) => (await db.query("select id, role, display_name, created_at from public.profiles where id = $1", [id])).rows[0];
/** What PostgREST sends for PATCH /rest/v1/profiles?id=eq.<id>&select=display_name with {"display_name": ...}. */
const setName = (db, sub, id, name) =>
  as(db, "authenticated", sub, () => attempt(db, "update public.profiles set display_name = $2 where id = $1 returning display_name", [id, name]));

// ---------------------------------------------------------------- DB 1: the default configuration

const db1 = await freshDb();
{
  const before = await row(db1, ALICE);
  assert.equal(before.display_name, null);
  assert.equal(before.role, "user");
  pass("after 0003 every existing profile has display_name null and role user");

  let r = await setName(db1, ALICE, ALICE, "Alex Example");
  assert.equal(r.ok, true, r.message);
  assert.deepEqual(r.rows, [{ display_name: "Alex Example" }]);
  const mine = await as(db1, "authenticated", ALICE, () => attempt(db1, "select display_name from public.profiles where id = $1", [ALICE]));
  assert.deepEqual(mine.rows, [{ display_name: "Alex Example" }]);
  pass("a user sets their own display_name and reads it back");

  r = await setName(db1, ALICE, ALICE, "Alexandra");
  assert.deepEqual(r.rows, [{ display_name: "Alexandra" }]);
  r = await setName(db1, ALICE, ALICE, null);
  assert.deepEqual(r.rows, [{ display_name: null }]);
  pass("a user changes it, then clears it (null)");

  const after = await row(db1, ALICE);
  assert.equal(after.role, "user");
  assert.equal(after.id, ALICE);
  assert.equal(String(after.created_at), String(before.created_at));
  pass("role, id and created_at are unchanged by those updates");
}
{
  // Another user's row: RLS gives 0 rows, nothing changes.
  const r = await setName(db1, ALICE, BOB, "Not Bob");
  assert.equal(r.ok, true);
  assert.deepEqual(r.rows, []);
  assert.equal((await row(db1, BOB)).display_name, null);
  const all = await as(db1, "authenticated", ALICE, () => attempt(db1, "update public.profiles set display_name = 'Everyone' returning id"));
  assert.deepEqual(all.rows.map((x) => x.id), [ALICE]);
  assert.equal((await row(db1, BOB)).display_name, null);
  assert.equal((await row(db1, OWNER)).display_name, null);
  pass("another user's row: 0 rows; an update with no WHERE touches only the caller's own row");

  const theirs = await as(db1, "authenticated", ALICE, () => attempt(db1, "select display_name from public.profiles where id = $1", [BOB]));
  assert.deepEqual(theirs.rows, []);
  pass("a user still cannot read another user's display_name");

  const nosub = await as(db1, "authenticated", null, () => attempt(db1, "update public.profiles set display_name = 'Ghost' returning id"));
  assert.equal(nosub.ok, true);
  assert.deepEqual(nosub.rows, []);
  pass("a token with no sub (auth.uid() is null) updates nothing");
}
{
  // Every other column is refused by the column-level grant (layer 1), on the own row and on others.
  const cases = [
    ["role = 'super_admin'", ALICE],
    ["role = 'super_admin', display_name = 'Sneaky'", ALICE],
    ["id = gen_random_uuid()", ALICE],
    ["created_at = now() - interval '10 years'", ALICE],
    ["role = 'super_admin'", BOB],
  ];
  for (const [set, id] of cases) {
    const r = await as(db1, "authenticated", ALICE, () => attempt(db1, `update public.profiles set ${set} where id = $1 returning id`, [id]));
    assert.equal(r.ok, false, set);
    assert.match(r.message, /permission denied for table profiles/i, set);
  }
  assert.equal((await row(db1, ALICE)).role, "user");
  assert.equal((await row(db1, ALICE)).display_name, "Everyone");
  pass("updating role, id or created_at (alone or together with display_name): permission denied (column grant)");

  const ins = await as(db1, "authenticated", ALICE, () => attempt(db1, "insert into public.profiles (id, role) values (gen_random_uuid(), 'user')"));
  assert.match(ins.message ?? "", /permission denied for table profiles/i);
  const del = await as(db1, "authenticated", ALICE, () => attempt(db1, "delete from public.profiles where id = $1", [ALICE]));
  assert.match(del.message ?? "", /permission denied for table profiles/i);
  pass("insert and delete as authenticated: still permission denied");

  for (const sql of ["update public.profiles set display_name = 'Anon' returning id", "select display_name from public.profiles"]) {
    const r = await as(db1, "anon", null, () => attempt(db1, sql));
    assert.equal(r.ok, false, sql);
    assert.match(r.message, /permission denied/i, sql);
  }
  pass("anon: update and select both permission denied");

  const priv = (await db1.query(
    "select has_column_privilege('authenticated', 'public.profiles', 'display_name', 'UPDATE') as dn," +
      " has_column_privilege('authenticated', 'public.profiles', 'role', 'UPDATE') as role," +
      " has_column_privilege('authenticated', 'public.profiles', 'id', 'UPDATE') as id," +
      " has_column_privilege('authenticated', 'public.profiles', 'created_at', 'UPDATE') as created," +
      " has_table_privilege('authenticated', 'public.profiles', 'UPDATE') as tbl," +
      " has_column_privilege('anon', 'public.profiles', 'display_name', 'UPDATE') as anon_dn",
  )).rows[0];
  assert.deepEqual(priv, { dn: true, role: false, id: false, created: false, tbl: false, anon_dn: false });
  pass("privileges: authenticated has UPDATE on display_name only (no table-level UPDATE); anon has none");
}
{
  // The shape check. The same synthetic cases are in tests/unit/auth-profile.test.ts for the browser validator.
  await setName(db1, ALICE, ALICE, null);
  const ok = [
    "A",
    "x".repeat(50),
    "Zoë O'Brien-Núñez",
    "👩\u200d👩\u200d👧\u200d👦 Family", // ZWJ emoji sequence: 7 code points + 7
    "مريم", // RTL (Arabic)
    "דניאלה", // RTL (Hebrew)
    "<script>alert(1)</script>", // stored as text; the page renders it with textContent
    "Ana\u200fMaria", // a right-to-left mark is not a control character
    "Mi\u200cna", // ZWNJ (Persian names) is allowed
  ];
  for (const name of ok) {
    const r = await setName(db1, ALICE, ALICE, name);
    assert.equal(r.ok, true, `${JSON.stringify(name)}: ${r.message}`);
    assert.deepEqual(r.rows, [{ display_name: name }]);
  }
  pass(`the check accepts ${ok.length} good names (1 and 50 characters, accents, ZWJ emoji, Arabic, Hebrew, "<script>", RLM, ZWNJ)`);

  const bad = [
    ["", "empty"],
    [" ", "only a space"],
    [" Alex", "leading space"],
    ["Alex ", "trailing space"],
    ["x".repeat(51), "51 characters"],
    ["🙂".repeat(51), "51 emoji (4 bytes each)"],
    ["Alex\tExample", "tab"],
    ["Alex\nExample", "newline"],
    ["Alex\u007f", "DEL"],
    ["Alex\u0085Example", "C1 NEL"],
    ["Alex\u2028Example", "line separator"],
    ["Alex\u202eelpmaxE", "right-to-left override"],
    ["Alex\u2066Example\u2069", "bidi isolate"],
  ];
  for (const [name, label] of bad) {
    const r = await setName(db1, ALICE, ALICE, name);
    assert.equal(r.ok, false, label);
    assert.match(r.message, /profiles_display_name_shape/, label);
  }
  assert.equal((await row(db1, ALICE)).display_name, "Mi\u200cna");
  pass(`the check refuses ${bad.length} bad names (empty, spaces at either end, 51 characters, tab, newline, DEL, C1, U+2028, bidi override and isolate)`);

  const fifty = "🙂".repeat(50);
  const r50 = await setName(db1, ALICE, ALICE, fifty);
  assert.equal(r50.ok, true, r50.message);
  pass("50 emoji (200 bytes) pass: the limit counts characters, not bytes");
}
{
  // The owner (dashboard role) can still grant the role; a user's own name update never touches it.
  const set = await attempt(db1, "update public.profiles set role = 'super_admin' where id = $1 returning role", [OWNER]);
  assert.deepEqual(set.rows, [{ role: "super_admin" }]);
  const ownerName = await setName(db1, OWNER, OWNER, "Daniella");
  assert.deepEqual(ownerName.rows, [{ display_name: "Daniella" }]);
  assert.equal((await row(db1, OWNER)).role, "super_admin");
  const demote = await as(db1, "authenticated", OWNER, () => attempt(db1, "update public.profiles set role = 'user' where id = $1", [OWNER]));
  assert.match(demote.message ?? "", /permission denied/i);
  pass("the dashboard role sets super_admin; a super_admin may change their own name, but not their role");
}
await db1.close();

// ---------------------------------------------------------------- DB 2: the remaining layers, one at a time

const db2 = await freshDb();
{
  const escalate = () => as(db2, "authenticated", ALICE, () => attempt(db2, "update public.profiles set role = 'super_admin' where id = $1 returning id", [ALICE]));

  // Someone re-grants table-level UPDATE by mistake. The update policy now allows the own row, so RLS no longer stops it:
  // the trigger (layer 3) does.
  await db2.exec("grant update on table public.profiles to authenticated");
  let r = await escalate();
  assert.equal(r.ok, false);
  assert.match(r.message, /can only be changed from the Supabase dashboard/i);
  assert.equal((await row(db2, ALICE)).role, "user");
  pass("table-level UPDATE re-granted: the role-guard trigger refuses the own-row role change");

  const other = await as(db2, "authenticated", ALICE, () => attempt(db2, "update public.profiles set role = 'super_admin' where id = $1 returning id", [BOB]));
  assert.equal(other.ok, true);
  assert.deepEqual(other.rows, []);
  pass("table-level UPDATE re-granted: another user's row is still 0 rows (RLS)");

  // Negative control: grant AND trigger gone = escalation. With 0003, two layers guard the own row's role, not three.
  await db2.exec("drop trigger profiles_protect_role on public.profiles");
  r = await escalate();
  assert.equal(r.ok, true);
  assert.equal(r.rows.length, 1);
  assert.equal((await row(db2, ALICE)).role, "super_admin");
  pass("negative control: table-level UPDATE plus the trigger dropped DOES escalate (so the column grant and the trigger both matter)");
}
await db2.close();

const db3 = await freshDb();
{
  // Negative control for the policy: without it the grant alone changes nothing (RLS default deny).
  await db3.exec("drop policy profiles_update_own on public.profiles");
  const r = await setName(db3, ALICE, ALICE, "Alex");
  assert.equal(r.ok, true);
  assert.deepEqual(r.rows, []);
  pass("negative control: policy dropped, the own-row update changes 0 rows (the policy is what allows it)");
}
await db3.close();

const db4 = await freshDb();
{
  // Negative control for the check.
  await db4.exec("alter table public.profiles drop constraint profiles_display_name_shape");
  for (const name of ["", " Alex", "x".repeat(51), "Alex\u202eelpmaxE"]) {
    const r = await setName(db4, ALICE, ALICE, name);
    assert.equal(r.ok, true, JSON.stringify(name));
  }
  pass("negative control: check dropped, empty, untrimmed, 51-character and bidi-override names are stored");
}
await db4.close();

const db5 = await freshDb();
{
  // Negative control for RLS on update.
  await db5.exec("alter table public.profiles disable row level security");
  const r = await setName(db5, ALICE, BOB, "Not Bob");
  assert.equal(r.rows.length, 1);
  assert.equal((await row(db5, BOB)).display_name, "Not Bob");
  pass("negative control: RLS off, a user renames another user (so the own-row test bites)");
}
await db5.close();

const db6 = await freshDb();
{
  // Negative control for the explicit character list: with [[:cntrl:]] alone (the locale-dependent class), U+2028 and the
  // bidi override get through in this database's locale. So the second pattern in 0003 is not redundant.
  await db6.exec("alter table public.profiles drop constraint profiles_display_name_shape");
  await db6.exec(
    "alter table public.profiles add constraint cntrl_only check (display_name = btrim(display_name) and char_length(display_name) between 1 and 50 and display_name !~ '[[:cntrl:]]')",
  );
  assert.equal((await setName(db6, ALICE, ALICE, "Alex\tExample")).ok, false, "tab is still refused by [[:cntrl:]]");
  for (const name of ["Alex\u2028Example", "Alex\u202eelpmaxE", "Alex\u2066Example\u2069"]) {
    const r = await setName(db6, ALICE, ALICE, name);
    assert.equal(r.ok, true, JSON.stringify(name));
  }
  pass("negative control: [[:cntrl:]] alone lets U+2028, a bidi override and a bidi isolate through (the explicit list bites)");
}
await db6.close();

// ---------------------------------------------------------------- The file itself

{
  const sql = M0003.replace(/^\s*--.*$/gm, "");
  assert.match(sql, /grant update \(display_name\) on table public\.profiles to authenticated;/);
  assert.doesNotMatch(sql, /grant\s+(update|insert|delete|all)\s+on\s+table/i);
  assert.doesNotMatch(sql, /grant[^;]*\banon\b/i);
  assert.doesNotMatch(sql, /raw_(user|app)_meta_data|service_role|security definer/i);
  assert.doesNotMatch(sql, /protect_profile_role|drop trigger|drop policy|disable row level security/i);
  pass("0003 (outside comments) grants UPDATE on display_name only, nothing to anon, no metadata, no definer, and leaves the guard alone");
}

console.log(`\n${count} checks passed`);
