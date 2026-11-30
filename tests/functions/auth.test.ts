// Unit tests for netlify/functions/_lib/{auth,csrf,blobs,budget,errors}.ts. No network, no real Blobs.
import { describe, expect, it, vi } from "vitest";
import { createHmac } from "node:crypto";
import {
  createSession, csrfTokenFor, hashPassword, ipHmac, isLockedOut, LOCKOUT, recordLoginFailure, requireSession,
  SESSION_ABSOLUTE_MS, SESSION_IDLE_MS, sha256Hex, verifyPassword, clearLoginFailures,
} from "../../netlify/functions/_lib/auth";
import { createMemoryStore, keys, updateJSON, type ConsoleDeps, type ConsoleStore } from "../../netlify/functions/_lib/blobs";
import { checkSameOrigin, guardConsoleRequest } from "../../netlify/functions/_lib/csrf";
import { budgetDay, checkBudget, getBudgetStatus, recordUsage, usageTokens } from "../../netlify/functions/_lib/budget";
import { CONSOLE_RESPONSE_HEADERS, empty, json, jsonError, logEvent, toErrorResponse } from "../../netlify/functions/_lib/errors";

const SITE = "https://console.example.test";
const SECRET = "test-session-secret-0123456789abcdefghijklmnop"; // synthetic, test-only
const T0 = Date.parse("2026-12-01T15:00:00Z");

function makeDeps(env: Record<string, string> = {}, start = T0) {
  let now = start;
  const store = createMemoryStore();
  const deps: ConsoleDeps = {
    store,
    env: (n) => ({ SESSION_SECRET: SECRET, URL: SITE, ...env })[n],
    now: () => now,
  };
  return { deps, store, advance: (ms: number) => (now += ms), setNow: (t: number) => (now = t) };
}

function sessionCookieFrom(setCookies: string[]): string {
  const c = setCookies.find((s) => s.startsWith("__Host-session="));
  if (!c) throw new Error("no session cookie");
  return c.split(";")[0]!;
}

function req(opts: { method?: string; cookie?: string; headers?: Record<string, string> } = {}) {
  const method = opts.method ?? "GET";
  const headers: Record<string, string> = { "sec-fetch-site": "same-origin", ...opts.headers };
  if (method !== "GET" && !("origin" in headers)) headers.origin = SITE;
  if (opts.cookie) headers.cookie = opts.cookie;
  return new Request(`${SITE}/api/console/agents`, { method, headers });
}

describe("password hashing (S-2)", () => {
  it("uses scrypt N=2^17 r=8 p=1 with a 16-byte salt and verifies in constant time", async () => {
    const stored = await hashPassword("synthetic passphrase one");
    const [alg, n, r, p, salt, hash] = stored.split("$");
    expect([alg, n, r, p]).toEqual(["scrypt", "131072", "8", "1"]);
    expect(Buffer.from(salt!, "base64url")).toHaveLength(16);
    expect(Buffer.from(hash!, "base64url")).toHaveLength(32);
    expect(await verifyPassword("synthetic passphrase one", stored)).toBe(true);
    expect(await verifyPassword("synthetic passphrase on", stored)).toBe(false);
    expect(await verifyPassword("", stored)).toBe(false);
    expect(await verifyPassword("x".repeat(1025), stored)).toBe(false);
  });

  it("normalizes with NFKC (composed and decomposed forms match)", async () => {
    const stored = await hashPassword("café-synthetic-pw");
    expect(await verifyPassword("café-synthetic-pw", stored)).toBe(true);
  });

  it("fails closed on malformed, missing or weaker-than-policy hashes", async () => {
    expect(await verifyPassword("pw", undefined)).toBe(false);
    expect(await verifyPassword("pw", "")).toBe(false);
    expect(await verifyPassword("pw", "bcrypt$x")).toBe(false);
    expect(await verifyPassword("pw", "scrypt$131072$8$1$short$short")).toBe(false);
    const salt = Buffer.alloc(16, 1).toString("base64url"), hash = Buffer.alloc(32, 2).toString("base64url");
    expect(await verifyPassword("pw", `scrypt$16384$8$1$${salt}$${hash}`)).toBe(false); // N too low
    expect(await verifyPassword("pw", `scrypt$131072$4$1$${salt}$${hash}`)).toBe(false); // r too low
    expect(await verifyPassword("pw", `scrypt$${2 ** 22}$8$1$${salt}$${hash}`)).toBe(false); // N absurd
    expect(await verifyPassword("pw", `scrypt$131071$8$1$${salt}$${hash}`)).toBe(false); // not a power of 2
  });
});

describe("sessions (S-3)", () => {
  it("creates a server-side record keyed by sha256(sid); the raw sid is never stored", async () => {
    const { deps, store } = makeDeps();
    const { session, setCookies } = await createSession(deps);
    const cookie = sessionCookieFrom(setCookies);
    const sid = cookie.slice("__Host-session=".length).split(".")[0]!;
    expect(store.data.has(`auth/sessions/${sha256Hex(sid)}`)).toBe(true);
    for (const [k, v] of store.data) expect(k + v.json).not.toContain(sid);
    expect(session.expiresAt - session.createdAt).toBe(SESSION_ABSOLUTE_MS);
    const attrs = setCookies.find((s) => s.startsWith("__Host-session="))!;
    for (const a of ["Path=/", "Secure", "HttpOnly", "SameSite=Strict", "Max-Age=28800"]) expect(attrs).toContain(a);
    expect(attrs).not.toMatch(/Domain=/i);
    const csrf = setCookies.find((s) => s.startsWith("__Host-csrf="))!;
    expect(csrf).toContain(`__Host-csrf=${session.csrfToken};`);
    expect(csrf).not.toContain("HttpOnly");
  });

  it("accepts a valid cookie and rejects missing, tampered, forged and rotated-secret cookies", async () => {
    const { deps } = makeDeps();
    const { setCookies } = await createSession(deps);
    const cookie = sessionCookieFrom(setCookies);
    expect((await requireSession(req({ cookie }), deps)).ok).toBe(true);

    expect((await requireSession(req(), deps)).ok).toBe(false);
    const tampered = cookie.slice(0, -2) + (cookie.endsWith("AA") ? "BB" : "AA");
    const t = await requireSession(req({ cookie: tampered }), deps);
    expect(t.ok).toBe(false);
    if (!t.ok) {
      expect(t.response.status).toBe(401);
      expect(t.response.headers.getSetCookie().some((c) => c.includes("Max-Age=0"))).toBe(true);
    }
    // Correct MAC for a sid that has no server record (e.g. after logout or a forged sid).
    const sid = "A".repeat(43);
    const key = createHmac("sha256", SECRET).update("photobookingteam-console/session-cookie-v1").digest();
    const mac = createHmac("sha256", key).update(sid).digest("base64url");
    expect((await requireSession(req({ cookie: `__Host-session=${sid}.${mac}` }), deps)).ok).toBe(false);
    // Rotating SESSION_SECRET logs everyone out.
    const rotated: ConsoleDeps = { ...deps, env: (n) => (n === "SESSION_SECRET" ? SECRET + "-rotated" : deps.env(n)) };
    expect((await requireSession(req({ cookie }), rotated)).ok).toBe(false);
    // Garbage cookie values
    for (const bad of ["__Host-session=", "__Host-session=.", "__Host-session=abc", "__Host-session=a.b.c"]) {
      expect((await requireSession(req({ cookie: bad }), deps)).ok).toBe(false);
    }
  });

  it("expires after 30 min idle and deletes the record", async () => {
    const { deps, store, advance } = makeDeps();
    const { session, setCookies } = await createSession(deps);
    const cookie = sessionCookieFrom(setCookies);
    advance(SESSION_IDLE_MS - 1000);
    expect((await requireSession(req({ cookie }), deps)).ok).toBe(true); // touches lastSeenAt
    advance(SESSION_IDLE_MS - 1000);
    expect((await requireSession(req({ cookie }), deps)).ok).toBe(true);
    advance(SESSION_IDLE_MS + 1000);
    expect((await requireSession(req({ cookie }), deps)).ok).toBe(false);
    expect(store.data.has(keys.session(session.sidHash))).toBe(false);
  });

  it("expires after 8 h absolute even with steady activity", async () => {
    const { deps, advance } = makeDeps();
    const { setCookies } = await createSession(deps);
    const cookie = sessionCookieFrom(setCookies);
    for (let elapsed = 0; elapsed < SESSION_ABSOLUTE_MS - 20 * 60e3; elapsed += 20 * 60e3) {
      expect((await requireSession(req({ cookie }), deps)).ok).toBe(true);
      advance(20 * 60e3);
    }
    advance(20 * 60e3);
    expect((await requireSession(req({ cookie }), deps)).ok).toBe(false);
  });

  it("refuses to run without a strong SESSION_SECRET", async () => {
    const { deps } = makeDeps({ SESSION_SECRET: "short" });
    await expect(createSession(deps)).rejects.toMatchObject({ status: 500, code: "server_error" });
  });
});

describe("same-origin and CSRF (S-4)", () => {
  it("requires Sec-Fetch-Site: same-origin on every method", () => {
    const { deps } = makeDeps();
    expect(checkSameOrigin(req(), deps)).toBeNull();
    for (const v of [undefined, "cross-site", "same-site", "none"]) {
      const headers: Record<string, string> = v ? { "sec-fetch-site": v } : {};
      const r = new Request(`${SITE}/api/console/agents`, { headers });
      expect(checkSameOrigin(r, deps)?.status).toBe(403);
    }
  });

  it("requires Origin == URL on POST, and a matching Origin on GET when present", () => {
    const { deps } = makeDeps();
    expect(checkSameOrigin(req({ method: "POST" }), deps)).toBeNull();
    expect(checkSameOrigin(req({ method: "POST", headers: { origin: "https://evil.example" } }), deps)?.status).toBe(403);
    expect(checkSameOrigin(req({ method: "POST", headers: { origin: "null" } }), deps)?.status).toBe(403);
    const noOrigin = new Request(`${SITE}/x`, { method: "POST", headers: { "sec-fetch-site": "same-origin" } });
    expect(checkSameOrigin(noOrigin, deps)?.status).toBe(403);
    expect(checkSameOrigin(req({ headers: { origin: "https://evil.example" } }), deps)?.status).toBe(403);
    expect(checkSameOrigin(req({ method: "POST", headers: { origin: `${SITE}:443` } }), deps)?.status).toBe(403);
  });

  it("fails closed (500) when URL is missing or not https", () => {
    expect(checkSameOrigin(req(), makeDeps({ URL: "" }).deps)?.status).toBe(500);
    expect(checkSameOrigin(req(), makeDeps({ URL: "http://console.example.test" }).deps)?.status).toBe(500);
    expect(checkSameOrigin(req(), makeDeps({ URL: "not a url" }).deps)?.status).toBe(500);
  });

  it("needs X-CSRF-Token bound to the session on state-changing requests", async () => {
    const { deps } = makeDeps();
    const a = await createSession(deps);
    const b = await createSession(deps);
    const cookie = sessionCookieFrom(a.setCookies);
    expect(a.session.csrfToken).not.toBe(b.session.csrfToken);
    expect(csrfTokenFor(a.session.sid, deps)).toBe(a.session.csrfToken);

    const noToken = await guardConsoleRequest(req({ method: "POST", cookie }), deps);
    expect(!noToken.ok && noToken.response.status).toBe(403);
    const otherToken = await guardConsoleRequest(req({ method: "POST", cookie, headers: { "x-csrf-token": b.session.csrfToken } }), deps);
    expect(!otherToken.ok && otherToken.response.status).toBe(403);
    const good = await guardConsoleRequest(req({ method: "POST", cookie, headers: { "x-csrf-token": a.session.csrfToken } }), deps);
    expect(good.ok).toBe(true);
    // GET doesn't need the token, but still needs the session.
    expect((await guardConsoleRequest(req({ cookie }), deps)).ok).toBe(true);
    const anon = await guardConsoleRequest(req(), deps);
    expect(!anon.ok && anon.response.status).toBe(401);
  });
});

describe("login lockout (S-5)", () => {
  it("keys the lockout by an HMAC of the IP, never the IP itself", () => {
    const { deps } = makeDeps();
    const k = ipHmac("203.0.113.7", deps);
    expect(k).toMatch(/^[a-f0-9]{64}$/);
    expect(k).not.toBe(sha256Hex("203.0.113.7"));
    expect(ipHmac("203.0.113.8", deps)).not.toBe(k);
    expect(keys.lockout(k)).toBe(`auth/lockout/${k}`);
  });

  it("locks after 10 failures within 15 min, for 15 min", async () => {
    const { deps, advance } = makeDeps();
    const k = ipHmac("203.0.113.7", deps);
    for (let i = 1; i < LOCKOUT.maxFailures; i++) await recordLoginFailure(k, deps);
    expect(await isLockedOut(k, deps)).toBe(false);
    await recordLoginFailure(k, deps);
    expect(await isLockedOut(k, deps)).toBe(true);
    advance(LOCKOUT.lockMs + 1);
    expect(await isLockedOut(k, deps)).toBe(false);
  });

  it("starts a new window when failures are spread out, and clears on success", async () => {
    const { deps, advance } = makeDeps();
    const k = ipHmac("203.0.113.9", deps);
    for (let i = 0; i < 9; i++) await recordLoginFailure(k, deps);
    advance(LOCKOUT.windowMs + 1);
    const rec = await recordLoginFailure(k, deps);
    expect(rec.failures).toBe(1);
    await clearLoginFailures(k, deps);
    expect(await isLockedOut(k, deps)).toBe(false);
  });
});

describe("blobs helpers", () => {
  it("memory store honours onlyIfNew and onlyIfMatch like Netlify Blobs", async () => {
    const s = createMemoryStore();
    const a = await s.setJSON("jobs/x", { n: 1 }, { onlyIfNew: true });
    expect(a.modified).toBe(true);
    expect((await s.setJSON("jobs/x", { n: 2 }, { onlyIfNew: true })).modified).toBe(false);
    expect((await s.setJSON("jobs/x", { n: 3 }, { onlyIfMatch: '"stale"' })).modified).toBe(false);
    expect((await s.setJSON("jobs/x", { n: 4 }, { onlyIfMatch: a.etag! })).modified).toBe(true);
    expect((await s.getJSON<{ n: number }>("jobs/x"))?.value.n).toBe(4);
    await s.setJSON("jobs/x/events/000002", {});
    await s.setJSON("jobs/x/events/000001", {});
    expect(await s.list("jobs/x/events/")).toEqual(["jobs/x/events/000001", "jobs/x/events/000002"]);
  });

  it("key builders reject ids that could escape their prefix", () => {
    expect(keys.jobEvent("abc_1", 7)).toBe("jobs/abc_1/events/000007");
    expect(keys.budget("2026-12-01")).toBe("budget/2026-12-01");
    expect(keys.audit("2026-12-01T15:00:00.000Z", "p1")).toBe("audit/2026-12-01T15:00:00.000Z-p1");
    for (const bad of ["../x", "a/b", "", "a b", "x".repeat(129)]) expect(() => keys.job(bad)).toThrow();
    expect(() => keys.session("not-hex")).toThrow();
    expect(() => keys.jobEvent("a", -1)).toThrow();
    expect(() => keys.budget("2026-12-1")).toThrow();
  });

  it("updateJSON retries a lost race and fails closed under constant contention", async () => {
    const s = createMemoryStore();
    await updateJSON<number>(s, "budget/2026-12-01", (c) => (c ?? 0) + 1);
    let raced = false;
    const racy: ConsoleStore = {
      ...s,
      async setJSON(key, value, options) {
        if (!raced) { raced = true; await s.setJSON(key, 100); } // someone else writes first
        return s.setJSON(key, value, options);
      },
    };
    expect(await updateJSON<number>(racy, "budget/2026-12-01", (c) => (c ?? 0) + 1)).toBe(101);
    const never: ConsoleStore = { ...s, setJSON: async () => ({ modified: false }) };
    await expect(updateJSON<number>(never, "budget/2026-12-01", (c) => (c ?? 0) + 1)).rejects.toThrow(/contention/);
  });
});

describe("daily token budget (S-6)", () => {
  const usage = { input_tokens: 100, output_tokens: 50, cache_read_input_tokens: 1000, cache_creation_input_tokens: 200 };

  it("counts input + output + cache_read + cache_creation", () => {
    expect(usageTokens(usage)).toBe(1350);
    expect(usageTokens({ input_tokens: 5, output_tokens: null })).toBe(5);
    expect(usageTokens(null)).toBe(0);
    expect(usageTokens({ input_tokens: -5, output_tokens: Number.NaN })).toBe(0);
  });

  it("defaults to 0, which refuses every call with 429", async () => {
    for (const v of [undefined, "", "abc", "-5", "1e6", " "]) {
      const { deps } = makeDeps(v === undefined ? {} : { CLAUDE_DAILY_TOKEN_BUDGET: v });
      const res = await checkBudget(deps);
      expect(res?.status).toBe(429);
      expect(await res!.json()).toEqual({ error: { code: "budget_exhausted", message: expect.stringContaining("Daily AI budget") } });
    }
  });

  it("accumulates per Florida day and refuses once used >= limit", async () => {
    const { deps, setNow } = makeDeps({ CLAUDE_DAILY_TOKEN_BUDGET: "2700" });
    expect(await checkBudget(deps)).toBeNull();
    await recordUsage(deps, usage);
    expect(await checkBudget(deps)).toBeNull();
    const rec = await recordUsage(deps, usage);
    expect(rec).toEqual({ inputTokens: 200, outputTokens: 100, cacheReadTokens: 2000, cacheCreationTokens: 400, calls: 2 });
    expect((await checkBudget(deps))?.status).toBe(429);
    expect(await getBudgetStatus(deps)).toMatchObject({ day: "2026-12-01", limit: 2700, used: 2700, remaining: 0, exhausted: true });
    setNow(Date.parse("2026-12-02T05:30:00Z")); // 00:30 in Florida: a new day
    expect(await checkBudget(deps)).toBeNull();
  });

  it("uses the America/New_York date, including across DST", () => {
    expect(budgetDay(Date.parse("2026-12-01T04:59:00Z"))).toBe("2026-11-30");
    expect(budgetDay(Date.parse("2026-12-01T05:00:00Z"))).toBe("2026-12-01");
    expect(budgetDay(Date.parse("2026-07-01T03:59:00Z"))).toBe("2026-06-30");
    expect(budgetDay(Date.parse("2026-07-01T04:00:00Z"))).toBe("2026-07-01");
  });
});

describe("responses and logs", () => {
  it("every console response carries no-store, noindex, nosniff and a referrer policy", () => {
    for (const res of [json({ a: 1 }), jsonError(400, "invalid_request", "x"), empty(204), json({}, { headers: { "cache-control": "public" } })]) {
      for (const [k, v] of Object.entries(CONSOLE_RESPONSE_HEADERS)) expect(res.headers.get(k)).toBe(v);
    }
  });

  it("turns unknown errors into a generic 500 and logs only the error kind", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const res = toErrorResponse(new TypeError("secret detail test@example.com"), "unit");
    expect(res.status).toBe(500);
    expect(JSON.stringify(await res.json())).not.toContain("secret detail");
    expect(log.mock.calls.flat().join(" ")).not.toContain("test@example.com");
    logEvent("x", { field: "line1\nline2\u0000" });
    expect(log.mock.calls.at(-1)?.[0]).toBe('{"event":"x","field":"line1?line2?"}');
    log.mockRestore();
  });
});
