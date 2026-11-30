// POST /api/console/login and /logout, called with real Request objects (S-2…S-5).
import { beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { hashPassword, LOCKOUT, verifyPassword } from "../../netlify/functions/_lib/auth";
import { createMemoryStore, type ConsoleDeps } from "../../netlify/functions/_lib/blobs";
import { CONSOLE_RESPONSE_HEADERS } from "../../netlify/functions/_lib/errors";
import { config as loginConfig, handleLogin } from "../../netlify/functions/console-login.mts";
import { config as logoutConfig, handleLogout } from "../../netlify/functions/console-logout.mts";

const SITE = "https://console.example.test";
const SECRET = "test-session-secret-0123456789abcdefghijklmnop"; // synthetic
const PASSWORD = "synthetic owner passphrase 42"; // synthetic
const IP = "203.0.113.10"; // TEST-NET-3
let HASH = "";

beforeAll(async () => {
  HASH = await hashPassword(PASSWORD);
});

function setup(env: Record<string, string | undefined> = {}) {
  let now = Date.parse("2026-12-01T15:00:00Z");
  const store = createMemoryStore();
  const deps: ConsoleDeps = {
    store,
    env: (n) => ({ SESSION_SECRET: SECRET, URL: SITE, CONSOLE_PASSWORD_HASH: HASH, ...env })[n],
    now: () => now,
  };
  return { deps, store, advance: (ms: number) => (now += ms) };
}

function loginReq(body: unknown, headers: Record<string, string> = {}) {
  return new Request(`${SITE}/api/console/login`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: SITE, "sec-fetch-site": "same-origin", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

function logoutReq(headers: Record<string, string> = {}) {
  return new Request(`${SITE}/api/console/logout`, {
    method: "POST",
    headers: { origin: SITE, "sec-fetch-site": "same-origin", ...headers },
  });
}

const cookieFrom = (res: Response, name: string) =>
  res.headers.getSetCookie().find((c) => c.startsWith(`${name}=`))?.split(";")[0] ?? "";

describe("scripts/hash-password.mjs", () => {
  it("prints one scrypt line that auth.ts verifies, from stdin, and refuses short passwords", async () => {
    const script = fileURLToPath(new URL("../../scripts/hash-password.mjs", import.meta.url));
    const out = execFileSync(process.execPath, [script], { input: `${PASSWORD}\n`, encoding: "utf8" });
    expect(out).toMatch(/^scrypt\$131072\$8\$1\$[A-Za-z0-9_-]{22}\$[A-Za-z0-9_-]{43}\n$/);
    expect(await verifyPassword(PASSWORD, out.trim())).toBe(true);
    expect(() => execFileSync(process.execPath, [script], { input: "short", stdio: "pipe" })).toThrow();
  }, 20_000);
});

describe("POST /api/console/login", () => {
  it("declares its path, method and a 5/60 s per-IP rate limit", () => {
    expect(loginConfig).toMatchObject({
      path: "/api/console/login",
      method: ["POST"],
      rateLimit: { windowLimit: 5, windowSize: 60, aggregateBy: ["ip", "domain"] },
    });
  });

  it("logs in with the right password: session cookie, CSRF token, no-store headers", async () => {
    const { deps, store } = setup();
    const res = await handleLogin(loginReq({ password: PASSWORD }), IP, deps);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { csrfToken: string };
    expect(body).toEqual({ csrfToken: expect.any(String), expiresAt: "2026-12-01T23:00:00.000Z", idleTimeoutSeconds: 1800 });
    expect(cookieFrom(res, "__Host-session")).toMatch(/^__Host-session=[A-Za-z0-9_-]{43}\.[A-Za-z0-9_-]{43}$/);
    expect(cookieFrom(res, "__Host-csrf")).toBe(`__Host-csrf=${body.csrfToken}`);
    for (const [k, v] of Object.entries(CONSOLE_RESPONSE_HEADERS)) expect(res.headers.get(k)).toBe(v);
    expect([...store.data.keys()].filter((k) => k.startsWith("auth/sessions/"))).toHaveLength(1);
    expect(JSON.stringify([...store.data])).not.toContain(IP);
  }, 20_000);

  it("gives the same 401 body for a wrong password and counts it under HMAC(ip)", async () => {
    const { deps, store } = setup();
    const res = await handleLogin(loginReq({ password: "wrong synthetic password" }), IP, deps);
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: { code: "login_failed", message: expect.any(String) } });
    expect(res.headers.getSetCookie()).toEqual([]);
    const lockKeys = [...store.data.keys()].filter((k) => k.startsWith("auth/lockout/"));
    expect(lockKeys).toHaveLength(1);
    expect(lockKeys[0]).toMatch(/^auth\/lockout\/[a-f0-9]{64}$/);
    expect(JSON.stringify([...store.data])).not.toContain(IP);
  }, 20_000);

  it("locks the IP after 10 failures: even the right password gets the identical 401, for 15 min", async () => {
    const { deps, advance } = setup();
    const bodies: string[] = [];
    for (let i = 0; i < LOCKOUT.maxFailures; i++) {
      bodies.push(await (await handleLogin(loginReq({ password: `wrong-${i}-synthetic` }), IP, deps)).text());
    }
    const locked = await handleLogin(loginReq({ password: PASSWORD }), IP, deps);
    expect(locked.status).toBe(401);
    expect(await locked.text()).toBe(bodies[0]);
    expect(new Set(bodies).size).toBe(1);
    // Another IP is unaffected.
    expect((await handleLogin(loginReq({ password: PASSWORD }), "203.0.113.11", deps)).status).toBe(200);
    advance(LOCKOUT.lockMs + 1000);
    expect((await handleLogin(loginReq({ password: PASSWORD }), IP, deps)).status).toBe(200);
  }, 60_000);

  it("refuses cross-site and header-less requests before checking the password", async () => {
    const { deps, store } = setup();
    const crossSite: Record<string, string>[] = [
      { origin: "https://evil.example" },
      { "sec-fetch-site": "cross-site" },
      { "sec-fetch-site": "same-site" },
    ];
    for (const headers of crossSite) {
      const res = await handleLogin(loginReq({ password: PASSWORD }, headers), IP, deps);
      expect(res.status).toBe(403);
    }
    const noOrigin = new Request(`${SITE}/api/console/login`, {
      method: "POST", headers: { "content-type": "application/json", "sec-fetch-site": "same-origin" }, body: "{}",
    });
    expect((await handleLogin(noOrigin, IP, deps)).status).toBe(403);
    // No failure was counted, so the password was never checked.
    expect([...store.data.keys()]).toEqual([]);
  });

  it("validates the body: JSON only, password only, size-capped", async () => {
    const { deps } = setup();
    expect((await handleLogin(loginReq("password=x", { "content-type": "application/x-www-form-urlencoded" }), IP, deps)).status).toBe(415);
    expect((await handleLogin(loginReq("{not json"), IP, deps)).status).toBe(400);
    expect((await handleLogin(loginReq({}), IP, deps)).status).toBe(400);
    expect((await handleLogin(loginReq({ password: "" }), IP, deps)).status).toBe(400);
    expect((await handleLogin(loginReq({ password: PASSWORD, admin: true }), IP, deps)).status).toBe(400);
    expect((await handleLogin(loginReq({ password: 123 }), IP, deps)).status).toBe(400);
    expect((await handleLogin(loginReq({ password: "x".repeat(5000) }), IP, deps)).status).toBe(413);
    const get = new Request(`${SITE}/api/console/login`, { headers: { "sec-fetch-site": "same-origin" } });
    expect((await handleLogin(get, IP, deps)).status).toBe(405);
  });

  it("fails closed with a generic 500 when env is incomplete, without leaking which", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    for (const env of [{ CONSOLE_PASSWORD_HASH: undefined }, { SESSION_SECRET: undefined }, { SESSION_SECRET: "short" }]) {
      const { deps } = setup(env);
      const res = await handleLogin(loginReq({ password: PASSWORD }), IP, deps);
      expect(res.status).toBe(500);
      const text = await res.text();
      expect(text).not.toMatch(/SESSION_SECRET|CONSOLE_PASSWORD_HASH/);
    }
    vi.restoreAllMocks();
  });

  it("never matches a weak hash in env (fail closed)", async () => {
    const weak = `scrypt$16384$8$1$${Buffer.alloc(16, 1).toString("base64url")}$${Buffer.alloc(32, 2).toString("base64url")}`;
    const { deps } = setup({ CONSOLE_PASSWORD_HASH: weak });
    expect((await handleLogin(loginReq({ password: PASSWORD }), IP, deps)).status).toBe(401);
  });
});

describe("POST /api/console/logout", () => {
  async function loggedIn() {
    const s = setup();
    const res = await handleLogin(loginReq({ password: PASSWORD }), IP, s.deps);
    const { csrfToken } = (await res.json()) as { csrfToken: string };
    return { ...s, cookie: cookieFrom(res, "__Host-session"), csrfToken };
  }

  it("declares its path, method and rate limit", () => {
    expect(logoutConfig).toMatchObject({ path: "/api/console/logout", method: ["POST"], rateLimit: { windowSize: 60 } });
  });

  it("needs a session (401) and the CSRF token (403)", async () => {
    const { deps, cookie, csrfToken } = await loggedIn();
    expect((await handleLogout(logoutReq(), deps)).status).toBe(401);
    expect((await handleLogout(logoutReq({ cookie, "x-csrf-token": csrfToken, "sec-fetch-site": "cross-site" }), deps)).status).toBe(403);
    expect((await handleLogout(logoutReq({ cookie }), deps)).status).toBe(403);
    expect((await handleLogout(logoutReq({ cookie, "x-csrf-token": "forged" }), deps)).status).toBe(403);
    expect((await handleLogout(logoutReq({ cookie, "x-csrf-token": csrfToken, origin: "https://evil.example" }), deps)).status).toBe(403);
  }, 20_000);

  it("deletes the server-side record, clears both cookies, and the old cookie stops working", async () => {
    const { deps, store, cookie, csrfToken } = await loggedIn();
    const res = await handleLogout(logoutReq({ cookie, "x-csrf-token": csrfToken }), deps);
    expect(res.status).toBe(204);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const cleared = res.headers.getSetCookie();
    expect(cleared.some((c) => c.startsWith("__Host-session=;") && c.includes("Max-Age=0"))).toBe(true);
    expect(cleared.some((c) => c.startsWith("__Host-csrf=;") && c.includes("Max-Age=0"))).toBe(true);
    expect([...store.data.keys()].filter((k) => k.startsWith("auth/sessions/"))).toEqual([]);
    expect((await handleLogout(logoutReq({ cookie, "x-csrf-token": csrfToken }), deps)).status).toBe(401);
  }, 20_000);
});
