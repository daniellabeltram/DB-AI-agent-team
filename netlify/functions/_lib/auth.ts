// Console password gate, server-side sessions and the login lockout (S-2, S-3, S-5; web-app-security skill).
//
// Password:  CONSOLE_PASSWORD_HASH = "scrypt$N$r$p$<salt b64url>$<hash b64url>" (scripts/hash-password.mjs),
//            scrypt N=2^17, r=8, p=1, 32-byte key, raised maxmem, constant-time compare.
// Session:   cookie  __Host-session=<sid>.<HMAC(k_cookie, sid)>  (HttpOnly; Secure; SameSite=Strict; Path=/)
//            record  auth/sessions/<sha256(sid)> = { createdAt, lastSeenAt, expiresAt }
//            30 min idle, 8 h absolute; logout deletes the record. The raw sid is never stored.
// Lockout:   auth/lockout/<HMAC(k_ip, ip)>: 10 failures within 15 min lock that IP for 15 min.
// Keys:      k_cookie, k_csrf and k_ip are derived from SESSION_SECRET with distinct labels (C-6).
import { createHash, createHmac, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { keys, updateJSON, type ConsoleDeps } from "./blobs.ts";
import { HttpError, jsonError, logEvent } from "./errors.ts";

// ---------------------------------------------------------------- password (S-2)

export const SCRYPT = { N: 2 ** 17, r: 8, p: 1, keyLen: 32, saltLen: 16 } as const;
/** N=2^17, r=8 needs 128 MiB; Node's default maxmem (32 MiB) would throw. */
const SCRYPT_MAXMEM = 256 * 1024 * 1024;
export const MAX_PASSWORD_LENGTH = 1024;

function scryptAsync(password: string, salt: Buffer, keyLen: number, N: number, r: number, p: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, keyLen, { N, r, p, maxmem: SCRYPT_MAXMEM }, (err, key) => (err ? reject(err) : resolve(key)));
  });
}

/** Same algorithm as scripts/hash-password.mjs (a test proves they agree). */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SCRYPT.saltLen);
  const hash = await scryptAsync(password.normalize("NFKC"), salt, SCRYPT.keyLen, SCRYPT.N, SCRYPT.r, SCRYPT.p);
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt.toString("base64url")}$${hash.toString("base64url")}`;
}

/**
 * Constant-time check against a stored hash. A malformed or weaker-than-policy hash never matches
 * (fail closed), and absurd parameters are refused so a bad env value can't exhaust memory.
 */
export async function verifyPassword(password: string, stored: string | undefined): Promise<boolean> {
  if (typeof password !== "string" || password.length === 0 || password.length > MAX_PASSWORD_LENGTH) return false;
  const parts = (stored ?? "").trim().split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") return false;
  const [, nStr, rStr, pStr, saltB64, hashB64] = parts as [string, string, string, string, string, string];
  const N = Number(nStr), r = Number(rStr), p = Number(pStr);
  if (!Number.isInteger(N) || !Number.isInteger(r) || !Number.isInteger(p)) return false;
  if (N < SCRYPT.N || N > 2 ** 20 || (N & (N - 1)) !== 0 || r < SCRYPT.r || r > 16 || p < 1 || p > 4) return false;
  const salt = Buffer.from(saltB64, "base64url");
  const want = Buffer.from(hashB64, "base64url");
  if (salt.length < SCRYPT.saltLen || want.length < SCRYPT.keyLen || want.length > 64) return false;
  const got = await scryptAsync(password.normalize("NFKC"), salt, want.length, N, r, p);
  return timingSafeEqual(got, want);
}

// ---------------------------------------------------------------- keys derived from SESSION_SECRET

export function getSessionSecret(deps: ConsoleDeps): string {
  const secret = deps.env("SESSION_SECRET");
  if (!secret || secret.length < 32) {
    logEvent("config_error", { missing: "SESSION_SECRET" });
    throw new HttpError(500, "server_error", "Something went wrong. Please try again.");
  }
  return secret;
}

export function deriveKey(secret: string, label: string): Buffer {
  return createHmac("sha256", secret).update(`photobookingteam-console/${label}`).digest();
}

const hmacHex = (key: Buffer, data: string) => createHmac("sha256", key).update(data).digest("hex");
const hmacB64 = (key: Buffer, data: string) => createHmac("sha256", key).update(data).digest("base64url");
export const sha256Hex = (data: string) => createHash("sha256").update(data).digest("hex");

function safeEqualStr(a: string, b: string): boolean {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** HMAC of the client IP (C-4 `auth/lockout/<hmac(ip)>`); full IPs are never stored. */
export function ipHmac(ip: string, deps: ConsoleDeps): string {
  return hmacHex(deriveKey(getSessionSecret(deps), "ip-hmac-v1"), ip || "unknown");
}

/** CSRF token bound to the session id (S-4). Not stored; recomputed on each request. */
export function csrfTokenFor(sid: string, deps: ConsoleDeps): string {
  return hmacB64(deriveKey(getSessionSecret(deps), "csrf-v1"), sid);
}

export function csrfTokenMatches(given: string | null, session: Session): boolean {
  return typeof given === "string" && given.length > 0 && given.length <= 128 && safeEqualStr(given, session.csrfToken);
}

// ---------------------------------------------------------------- sessions (S-3)

export const SESSION_COOKIE = "__Host-session";
export const CSRF_COOKIE = "__Host-csrf";
export const SESSION_IDLE_MS = 30 * 60 * 1000;
export const SESSION_ABSOLUTE_MS = 8 * 60 * 60 * 1000;
/** Don't rewrite lastSeenAt more often than this (saves Blobs writes). */
const TOUCH_EVERY_MS = 60 * 1000;

export interface SessionRecord {
  createdAt: number;
  lastSeenAt: number;
  expiresAt: number;
}

export interface Session extends SessionRecord {
  /** Raw session id: server memory only, never stored or logged. */
  sid: string;
  sidHash: string;
  csrfToken: string;
}

export type SessionResult = { ok: true; session: Session } | { ok: false; response: Response };

function cookieMac(sid: string, deps: ConsoleDeps): string {
  return hmacB64(deriveKey(getSessionSecret(deps), "session-cookie-v1"), sid);
}

export function readCookie(req: Request, name: string): string | null {
  const header = req.headers.get("cookie");
  if (!header) return null;
  for (const part of header.split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return null;
}

function sessionCookies(sid: string, csrfToken: string, maxAgeSec: number, deps: ConsoleDeps): string[] {
  return [
    `${SESSION_COOKIE}=${sid}.${cookieMac(sid, deps)}; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=${maxAgeSec}`,
    // Readable by the console page so it can send X-CSRF-Token after a reload. The server checks the header
    // against HMAC(sid), not against this cookie.
    `${CSRF_COOKIE}=${csrfToken}; Path=/; Secure; SameSite=Strict; Max-Age=${maxAgeSec}`,
  ];
}

/** Set-Cookie values that delete both console cookies. */
export function clearedSessionCookies(): string[] {
  return [
    `${SESSION_COOKIE}=; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=0`,
    `${CSRF_COOKIE}=; Path=/; Secure; SameSite=Strict; Max-Age=0`,
  ];
}

export function withCookies(headers: Headers, cookies: string[]): Headers {
  for (const c of cookies) headers.append("set-cookie", c);
  return headers;
}

export interface NewSession {
  session: Session;
  setCookies: string[];
}

export async function createSession(deps: ConsoleDeps): Promise<NewSession> {
  const now = deps.now();
  const sid = randomBytes(32).toString("base64url");
  const sidHash = sha256Hex(sid);
  const record: SessionRecord = { createdAt: now, lastSeenAt: now, expiresAt: now + SESSION_ABSOLUTE_MS };
  const res = await deps.store.setJSON(keys.session(sidHash), record, { onlyIfNew: true });
  if (!res.modified) throw new Error("session id collision");
  const csrfToken = csrfTokenFor(sid, deps);
  return {
    session: { ...record, sid, sidHash, csrfToken },
    setCookies: sessionCookies(sid, csrfToken, SESSION_ABSOLUTE_MS / 1000, deps),
  };
}

function unauthorized(clearCookies: boolean): Response {
  const res = jsonError(401, "unauthorized", "Please sign in.");
  if (clearCookies) withCookies(res.headers, clearedSessionCookies());
  return res;
}

/**
 * Every /api/console/* route calls this (directly or through `guardConsoleRequest`). Verifies the cookie
 * MAC, loads the server-side record, enforces idle and absolute timeouts and refreshes lastSeenAt.
 */
export async function requireSession(req: Request, deps: ConsoleDeps): Promise<SessionResult> {
  const raw = readCookie(req, SESSION_COOKIE);
  if (!raw) return { ok: false, response: unauthorized(false) };
  const dot = raw.indexOf(".");
  const sid = dot > 0 ? raw.slice(0, dot) : "";
  const mac = dot > 0 ? raw.slice(dot + 1) : "";
  if (!/^[A-Za-z0-9_-]{43}$/.test(sid) || !safeEqualStr(mac, cookieMac(sid, deps))) {
    return { ok: false, response: unauthorized(true) };
  }
  const sidHash = sha256Hex(sid);
  const key = keys.session(sidHash);
  const hit = await deps.store.getJSON<SessionRecord>(key);
  if (!hit) return { ok: false, response: unauthorized(true) };
  const rec = hit.value;
  const now = deps.now();
  if (now >= rec.expiresAt || now >= rec.createdAt + SESSION_ABSOLUTE_MS || now - rec.lastSeenAt > SESSION_IDLE_MS) {
    await deps.store.delete(key);
    return { ok: false, response: unauthorized(true) };
  }
  let lastSeenAt = rec.lastSeenAt;
  if (now - rec.lastSeenAt >= TOUCH_EVERY_MS) {
    lastSeenAt = now;
    // A lost race only means another request touched it first.
    await deps.store.setJSON(key, { ...rec, lastSeenAt }, hit.etag ? { onlyIfMatch: hit.etag } : {});
  }
  return { ok: true, session: { ...rec, lastSeenAt, sid, sidHash, csrfToken: csrfTokenFor(sid, deps) } };
}

export async function destroySession(session: Session, deps: ConsoleDeps): Promise<void> {
  await deps.store.delete(keys.session(session.sidHash));
}

// ---------------------------------------------------------------- login lockout (S-5)

export const LOCKOUT = { maxFailures: 10, windowMs: 15 * 60 * 1000, lockMs: 15 * 60 * 1000 } as const;

export interface LockoutRecord {
  failures: number;
  firstFailureAt: number;
  lockedUntil: number;
}

export async function isLockedOut(ipKey: string, deps: ConsoleDeps): Promise<boolean> {
  const hit = await deps.store.getJSON<LockoutRecord>(keys.lockout(ipKey));
  return !!hit && hit.value.lockedUntil > deps.now();
}

export async function recordLoginFailure(ipKey: string, deps: ConsoleDeps): Promise<LockoutRecord> {
  const now = deps.now();
  return updateJSON<LockoutRecord>(deps.store, keys.lockout(ipKey), (cur) => {
    const fresh = !cur || now - cur.firstFailureAt > LOCKOUT.windowMs;
    const failures = fresh ? 1 : cur.failures + 1;
    const firstFailureAt = fresh ? now : cur.firstFailureAt;
    const lockedUntil = failures >= LOCKOUT.maxFailures ? now + LOCKOUT.lockMs : cur?.lockedUntil ?? 0;
    return { failures, firstFailureAt, lockedUntil };
  });
}

/**
 * True when the reaper may delete a lockout record because it no longer affects any login outcome:
 * its lock has ended (same test as isLockedOut) AND its failure window has passed (same test as the
 * "fresh" check in recordLoginFailure, which would restart the count from it anyway). A live lockedUntil
 * always wins, even on a malformed record. A record without a usable firstFailureAt never starts a fresh
 * window (it would count up forever), so once it isn't locked it is deleted to heal it.
 */
export function isSpentLockout(r: unknown, now: number): boolean {
  if (!r || typeof r !== "object") return true;
  const { lockedUntil, firstFailureAt } = r as Partial<Record<keyof LockoutRecord, unknown>>;
  if ((lockedUntil as number) > now) return false;
  if (typeof firstFailureAt !== "number" || !Number.isFinite(firstFailureAt)) return true;
  return now - firstFailureAt > LOCKOUT.windowMs;
}

export async function clearLoginFailures(ipKey: string, deps: ConsoleDeps): Promise<void> {
  await deps.store.delete(keys.lockout(ipKey));
}
