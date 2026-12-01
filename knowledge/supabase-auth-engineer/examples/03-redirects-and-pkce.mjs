// Worked example 3 (Planned, D-009 amendment A1, not built): PKCE S256, the exact four-URL redirect allow-list of the auth site (R-22),
// a safe `next`, and the console gate decision table (token, role, then the console-password unlock, R-25). Offline, no dependencies.
// The host auth.example stands in for https://<auth-host> (a placeholder cannot be parsed as a URL).
// The allow-list and next rules are OUR policy. Supabase's own matcher (globs, trailing slashes, queries) is not modelled here:
// test the real project before relying on it (knowledge/supabase-auth-engineer/docs/06-...).
// Run: node knowledge/supabase-auth-engineer/examples/03-redirects-and-pkce.mjs
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import {
  makeSigningKey, claimsFor, signToken, tamper, bearer, mockJwksFetch, createVerifier,
} from "./fixtures/token-lib.mjs";

let count = 0;
const pass = (label) => console.log(`  ok   ${label}`) || count++;

// ---------------------------------------------------------------- 1. PKCE S256 (RFC 7636)

const s256 = (verifier) => createHash("sha256").update(verifier, "ascii").digest("base64url");
// RFC 7636 appendix B test vector.
assert.equal(s256("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"), "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
pass("S256 code challenge matches the RFC 7636 test vector");

const VERIFIER_RE = /^[A-Za-z0-9\-._~]{43,128}$/;
const fresh = randomBytes(32).toString("base64url");
assert.match(fresh, VERIFIER_RE);
assert.equal(fresh.length, 43);
assert.notEqual(fresh, randomBytes(32).toString("base64url"));
assert.match(s256(fresh), /^[A-Za-z0-9_-]{43}$/);
pass("a fresh 32-byte verifier is 43 unreserved characters and its challenge is 43 base64url characters");

// ---------------------------------------------------------------- 2. exact redirect allow-list

const SITE = "https://auth.example"; // the auth site (R-22). The main site's host appears in no allow-list entry.
// The four R-22 redirect URLs (the Site URL is the first one). Nothing on the main host is ever listed.
const REDIRECT_PATHS = ["/auth/callback", "/auth/confirm", "/auth/reset-password", "/console/callback"];
const ALLOWED = REDIRECT_PATHS.map((p) => `${SITE}${p}`);

/** Problems with the allow-list itself (what the owner pastes into the Supabase dashboard). */
function lintAllowList(list) {
  const problems = [];
  for (const entry of list) {
    if (/[*?[\]\\]/.test(entry)) problems.push(`wildcard or escape in ${entry}`);
    let u;
    try { u = new URL(entry); } catch { problems.push(`not a URL: ${entry}`); continue; }
    if (u.protocol !== "https:") problems.push(`not https: ${entry}`);
    if (u.search || u.hash || u.username || u.password) problems.push(`query, hash or userinfo in ${entry}`);
    if (u.pathname.endsWith("/")) problems.push(`trailing slash in ${entry}`);
    if (`${u.origin}${u.pathname}` !== entry) problems.push(`not canonical: ${entry}`);
  }
  return problems;
}

/** Exact match on the canonical form: scheme, host and path. No query, no hash, no userinfo, no wildcard. */
function isAllowedRedirect(candidate, allowed = ALLOWED) {
  if (typeof candidate !== "string") return false;
  let u;
  try { u = new URL(candidate); } catch { return false; }
  if (u.protocol !== "https:" || u.username || u.password || u.search || u.hash) return false;
  const canonical = `${u.origin}${u.pathname}`;
  return candidate === canonical && allowed.includes(canonical);
}

assert.deepEqual(lintAllowList(ALLOWED), []);
assert.ok(lintAllowList([`${SITE}/**`]).length > 0);
assert.ok(lintAllowList([`${SITE}/auth/callback/`]).length > 0);
assert.ok(lintAllowList([`http://${"auth.example"}/auth/callback`]).length > 0);
pass("the allow-list lint accepts exact https paths and flags wildcards, trailing slashes and http");

for (const ok of ALLOWED) assert.equal(isAllowedRedirect(ok), true, ok);
const badRedirects = [
  "http://auth.example/auth/callback", // scheme
  "https://auth.example/auth/callback/", // trailing slash
  "https://auth.example/auth/callback?next=/x", // query
  "https://auth.example/auth/callback#x", // hash
  "https://auth.example/auth/callbackx", // longer last segment
  "https://auth.example/auth/callback/extra", // longer path
  "https://auth.example/auth/../auth/callback", // dot segments (not canonical)
  "https://AUTH.example/auth/callback", // not canonical host case
  "https://auth.example:443/auth/callback", // explicit port
  "https://auth.example:8443/auth/callback", // other port
  "https://auth.example.evil.example/auth/callback", // suffix host
  "https://evil.example/auth/callback", // other host
  "https://main.example/console/callback", // the main site's host is never in the allow-list (R-22)
  "https://main.example/auth/callback", // same, for the sign-in callback
  "https://auth.example/Console/callback", // path case differs
  "https://auth.example/console/callback/", // trailing slash on the console callback
  "https://auth.example/console", // a console path that is not the callback
  "https://evil.example/https://auth.example/auth/callback", // allowed URL inside the path
  "https://auth.example@evil.example/auth/callback", // userinfo trick
  "https://auth.example/auth/%63allback", // percent-encoded letter
  "https://auth.example/auth/callback%00", // NUL
  "//auth.example/auth/callback", // scheme-relative
  "/auth/callback", // relative
  "javascript:alert(1)",
  "",
  null,
  undefined,
];
for (const bad of badRedirects) assert.equal(isAllowedRedirect(bad), false, String(bad));
pass(`the exact-match check rejects ${badRedirects.length} near-misses and accepts the ${ALLOWED.length} listed R-22 URLs`);

// ---------------------------------------------------------------- 3. `next` is a same-origin relative path or "/"

const UNSAFE_CHARS = /[\u0000- \u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069\ufeff]/;
// No "//" anywhere: a real `next` never needs one, and it removes every "/.//evil" style parser trick.
const shapeOk = (s) => s.startsWith("/") && !s.includes("//") && !s.includes("\\") && !UNSAFE_CHARS.test(s);

/** Returns a same-origin path (with its query and hash) or the fallback. Never throws. */
function safeNext(raw, fallback = "/") {
  if (typeof raw !== "string" || raw.length === 0 || raw.length > 512) return fallback;
  // Look at every percent-decoded layer: "/%252Fevil" decodes to "/%2Fevil" and then to "//evil".
  let s = raw;
  let settled = false;
  for (let i = 0; i <= 3; i++) {
    if (!shapeOk(s)) return fallback;
    let decoded;
    try { decoded = decodeURIComponent(s); } catch { return fallback; }
    if (decoded === s) { settled = true; break; }
    s = decoded;
  }
  if (!settled) return fallback; // still changing after 3 decodes
  let u;
  try { u = new URL(raw, SITE); } catch { return fallback; }
  if (u.origin !== SITE) return fallback;
  const out = `${u.pathname}${u.search}${u.hash}`;
  return shapeOk(out) ? out : fallback; // "/.//evil" normalises to "//evil": refuse
}

const goodNext = ["/", "/console", "/account?tab=security", "/console/agents#top", "/booking/deposit-received"];
for (const g of goodNext) assert.equal(safeNext(g), g, g);

const badNext = [
  "//evil.example", "///evil.example", "https://evil.example/x", "http:evil.example", "javascript:alert(1)",
  "/\\evil.example", "\\\\evil.example", "/%5Cevil.example", "/%2Fevil.example", "%2F%2Fevil.example",
  "/%252Fevil.example", "/%25252Fevil.example", "/\t/evil.example", "/\n/evil.example", " //evil.example",
  "/ /evil", "/.//evil.example", "/a/../..//evil.example", "/\u202eevil", "/\u200b/evil", "evil.example",
  "", "/%", "/%E0%A4%A", undefined, null, 5, {}, "/" + "a".repeat(600),
];
for (const b of badNext) assert.equal(safeNext(b), "/", `next=${JSON.stringify(b)}`);
pass(`next: ${goodNext.length} same-origin paths kept, ${badNext.length} open-redirect and encoding tricks sent to "/"`);

// ---------------------------------------------------------------- 4. the console gate decision table (token, role, then the unlock)

const T0 = 1_800_000_000;
const EIGHT_HOURS = 8 * 3600;
const SESSION = "00000000-0000-4000-8000-000000000001"; // the session_id that claimsFor() puts in every token
const PWV = "0123456789abcdef"; // stand-in for the current password version (first 16 hex of the HMAC, R-25)
const USER = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const ADMIN = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const NOROW = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const CASE = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
// The stand-in for: select role from public.profiles where id = <sub>, run with the user's own token (RLS: own row only).
const profiles = new Map([[USER, { role: "user" }], [ADMIN, { role: "super_admin" }], [CASE, { role: "SUPER_ADMIN" }]]);

const key = await makeSigningKey("key-a");
const { fetchImpl } = mockJwksFetch(() => [key]);
const verify = createVerifier({ fetchImpl, now: () => T0 });

/** The stand-in for the Blobs record auth/unlock/<sha256(session_id)> = { sub, unlockedAt, pwv } (strong read). */
const unlockFor = (sub, unlockedAt = T0 - 60, pwv = PWV) => ({ sub, unlockedAt, pwv });
const unlocked = new Map([[SESSION, unlockFor(ADMIN)]]); // the owner has unlocked this session
const readUnlock = async (sessionId) => unlocked.get(sessionId);

/**
 * Guard order (planned contract V2-C1): token verified, then the role read (step 5), then the console-password unlock (step 6).
 * Fail closed. The role check runs first, so a client account never reaches the unlock lookup, let alone the password.
 */
async function gate({ authorization, verifyToken = verify, readRole, readUnlockRecord = readUnlock, pwv = PWV }) {
  const v = await verifyToken(authorization);
  if (!v.ok) return v.reason === "jwks_unavailable" ? { status: 503, code: "auth_unavailable" } : { status: 401, code: "unauthorized" };
  let row;
  try { row = await readRole(v.claims.sub); } catch { return { status: 503, code: "auth_unavailable" }; }
  if (!row || row.role !== "super_admin") return { status: 403, code: "role_required" }; // exact match, never trust the JWT role
  let rec;
  try { rec = await readUnlockRecord(v.claims.session_id); } catch { return { status: 503, code: "auth_unavailable" }; }
  const valid = rec && rec.sub === v.claims.sub && rec.unlockedAt <= T0 && T0 - rec.unlockedAt <= EIGHT_HOURS && rec.pwv === pwv;
  if (!valid) return { status: 403, code: "unlock_required" };
  return { status: 200, userId: v.claims.sub };
}

const readRole = async (sub) => profiles.get(sub);
const tokenFor = async (sub, extra = {}, now = T0) => bearer(await signToken({ key, payload: claimsFor({ sub, now, extra }) }));
const none = async () => undefined; // no unlock record for any session

// [label, Authorization header, expected status, expected code, gate overrides]
const table = [
  ["no Authorization header", undefined, 401, "unauthorized"],
  ["a garbage token", "Bearer abc.def.ghi", 401, "unauthorized"],
  ["a bad token (admin's token with the sub changed, old signature)", bearer(tamper((await tokenFor(ADMIN)).slice("Bearer ".length), { sub: USER })), 401, "unauthorized"],
  ["an expired token", await tokenFor(ADMIN, {}, T0 - 7200), 401, "unauthorized"],
  ["a valid token, profile role user", await tokenFor(USER), 403, "role_required"],
  ["a valid token, profile role super_admin, no unlock record", await tokenFor(ADMIN), 403, "unlock_required", { readUnlockRecord: none }],
  ["a valid token, profile role super_admin, unlocked", await tokenFor(ADMIN), 200, undefined],
  ["a valid token, profile role super_admin, unlock record belongs to another sub", await tokenFor(ADMIN), 403, "unlock_required", { readUnlockRecord: async () => unlockFor(USER) }],
  ["a valid token, profile role super_admin, unlock older than 8 h", await tokenFor(ADMIN), 403, "unlock_required", { readUnlockRecord: async () => unlockFor(ADMIN, T0 - EIGHT_HOURS - 1) }],
  ["a valid token, profile role super_admin, the console password changed since the unlock (pwv differs)", await tokenFor(ADMIN), 403, "unlock_required", { readUnlockRecord: async () => unlockFor(ADMIN, T0 - 60, "fedcba9876543210") }],
  ["a valid token, profile role super_admin, unlock record is for a different session_id", await tokenFor(ADMIN, { session_id: "00000000-0000-4000-8000-000000000002" }), 403, "unlock_required"],
  ["a valid token, profile role user, even with an unlock record for that sub", await tokenFor(USER), 403, "role_required", { readUnlockRecord: async () => unlockFor(USER) }],
  ["a valid token, no profile row", await tokenFor(NOROW), 403, "role_required"],
  ["a valid token, user_metadata.role=super_admin but profile role user", await tokenFor(USER, { user_metadata: { role: "super_admin" } }), 403, "role_required"],
  ["a valid token, JWT role claim forged to super_admin but profile role user", await tokenFor(USER, { role: "super_admin" }), 403, "role_required"],
  ["a valid token, profile role in the wrong case", await tokenFor(CASE), 403, "role_required"],
];
for (const [label, authorization, want, code, overrides = {}] of table) {
  const got = await gate({ authorization, readRole, ...overrides });
  assert.equal(got.status, want, `${label}: got ${got.status}`);
  if (code) assert.equal(got.code, code, `${label}: got code ${got.code}`);
  pass(`${String(want).padEnd(3)} ${label}`);
}

// A client account never reaches the unlock lookup (so it never learns that a console password exists).
{
  let lookups = 0;
  const r = await gate({ authorization: await tokenFor(USER), readRole, readUnlockRecord: async () => { lookups++; return unlockFor(USER); } });
  assert.equal(r.code, "role_required");
  assert.equal(lookups, 0);
  pass("a role=user token is refused before the unlock record is read (lookups: 0)");
}

// Infrastructure failures fail closed with 503, not 401 and never 200.
{
  const down = mockJwksFetch(() => [], { status: 503 });
  const r1 = await gate({ authorization: await tokenFor(ADMIN), verifyToken: createVerifier({ fetchImpl: down.fetchImpl, now: () => T0 }), readRole });
  assert.equal(r1.status, 503);
  const r2 = await gate({ authorization: await tokenFor(ADMIN), readRole: async () => { throw new Error("rest unavailable"); } });
  assert.equal(r2.status, 503);
  const r3 = await gate({ authorization: await tokenFor(ADMIN), readRole, readUnlockRecord: async () => { throw new Error("blobs unavailable"); } });
  assert.equal(r3.status, 503);
  assert.equal(r3.code, "auth_unavailable");
  pass("503 when the JWKS, the profiles read or the unlock record is unavailable (fail closed)");
}

console.log(`\n${count} checks passed`);
