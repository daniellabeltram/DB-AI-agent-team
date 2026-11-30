// Worked example 2: console password hash (OWASP scrypt N=2^17, r=8, p=1) and a signed
// __Host- session cookie (OWASP Session Management: Secure, HttpOnly, SameSite=Strict, Path=/, no Domain).
// Run: node knowledge/security-expert/examples/02-password-and-session.mjs
import assert from "node:assert/strict";
import { scryptSync, randomBytes, timingSafeEqual, createHmac } from "node:crypto";

const N = 2 ** 17, r = 8, p = 1, KEYLEN = 32;
const MAXMEM = 256 * 1024 * 1024; // N=2^17,r=8 needs ~128 MiB; Node's default maxmem (32 MiB) would throw

export function hashPassword(pw) {
  const salt = randomBytes(16);
  const hash = scryptSync(pw.normalize("NFKC"), salt, KEYLEN, { N, r, p, maxmem: MAXMEM });
  return `scrypt$${N}$${r}$${p}$${salt.toString("base64url")}$${hash.toString("base64url")}`; // → CONSOLE_PASSWORD_HASH
}
export function verifyPassword(pw, stored) {
  const [alg, n, rr, pp, salt, hash] = stored.split("$");
  if (alg !== "scrypt") return false;
  const want = Buffer.from(hash, "base64url");
  const got = scryptSync(pw.normalize("NFKC"), Buffer.from(salt, "base64url"), want.length,
    { N: +n, r: +rr, p: +pp, maxmem: MAXMEM });
  return timingSafeEqual(got, want);
}

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
export function signSession(secret, now = Date.now()) {
  // 128-bit random session id (OWASP: at least 64 bits of entropy); 8 h absolute timeout
  const payload = b64({ sid: randomBytes(16).toString("base64url"), iat: now, exp: now + 8 * 3600e3 });
  const mac = createHmac("sha256", secret).update(payload).digest("base64url");
  return `__Host-session=${payload}.${mac}; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=${8 * 3600}`;
}
export function readSession(secret, cookieHeader, now = Date.now()) {
  const m = /(?:^|;\s*)__Host-session=([^;]+)/.exec(cookieHeader ?? "");
  if (!m) return null;
  const [payload, mac] = m[1].split(".");
  const want = createHmac("sha256", secret).update(payload ?? "").digest();
  const got = Buffer.from(mac ?? "", "base64url");
  if (got.length !== want.length || !timingSafeEqual(got, want)) return null;
  const s = JSON.parse(Buffer.from(payload, "base64url"));
  return s.exp > now ? s : null;
}

const t0 = Date.now();
const stored = hashPassword("correct horse battery staple");
console.log("Stored hash (goes in CONSOLE_PASSWORD_HASH):", stored.slice(0, 32) + "…", `(${Date.now() - t0} ms)`);
assert.ok(verifyPassword("correct horse battery staple", stored));
assert.ok(!verifyPassword("correct horse battery stapl", stored));

const SECRET = randomBytes(32);
const setCookie = signSession(SECRET);
console.log("Set-Cookie attributes:", setCookie.split("; ").slice(1).join("; "));
for (const attr of ["Secure", "HttpOnly", "SameSite=Strict", "Path=/"]) assert.ok(setCookie.includes(attr), attr);
assert.ok(!/Domain=/i.test(setCookie), "__Host- cookies must not set Domain");
const cookie = setCookie.split(";")[0];
assert.ok(readSession(SECRET, cookie));
assert.equal(readSession(SECRET, cookie.slice(0, -2) + "xx"), null, "tampered MAC");
assert.equal(readSession(randomBytes(32), cookie), null, "rotated SESSION_SECRET logs everyone out");
assert.equal(readSession(SECRET, cookie, Date.now() + 9 * 3600e3), null, "expired");
console.log("Password hashing and session cookie checks passed.");
