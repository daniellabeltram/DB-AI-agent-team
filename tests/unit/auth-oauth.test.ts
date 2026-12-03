// Continue with Google: our own PKCE leg (src/auth/oauth.ts; D-009 A2 phase 1, R-23 adapted). Owner: supabase-auth-engineer (Jana).
// Every dependency is injected: an in-memory "sessionStorage", a fake clock, a mocked Supabase fetch and a setSession spy.
// No network, no real project. Synthetic values only (placeholder host, fake key, obviously fake tokens).
import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import {
  createGoogleSignIn, DEFAULT_AFTER_SIGN_IN, OAUTH_CALLBACK_URL, PKCE_MAX_AGE_MS, PKCE_STORAGE_KEY, s256, type OAuthDeps,
} from "../../src/auth/oauth";

const SB = "https://project-ref.supabase.co";
const KEY = "sb_publishable_EXAMPLE";
const ORIGIN = "https://main.example";
const CALLBACK = `${ORIGIN}/auth/callback`;
const T0 = 1_800_000_000_000;
const CODE = "11111111-2222-4333-8444-555555555555";
const TOKENS = { access_token: "fake-access-token-for-tests", refresh_token: "fake-refresh-token-for-tests" };

class MemoryStorage {
  readonly map = new Map<string, string>();
  getItem(k: string): string | null {
    return this.map.has(k) ? (this.map.get(k) as string) : null;
  }
  setItem(k: string, v: string): void {
    this.map.set(k, String(v));
  }
  removeItem(k: string): void {
    this.map.delete(k);
  }
}

type FetchFn = OAuthDeps["fetch"];
const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

function setup(over: Partial<OAuthDeps> & { clock?: { t: number } } = {}) {
  const storage = new MemoryStorage();
  const clock = over.clock ?? { t: T0 };
  const assign = vi.fn<(url: string) => void>();
  const setSession = vi.fn<OAuthDeps["setSession"]>(async () => "held");
  const fetchMock = vi.fn<FetchFn>(async () => json(200, { ...TOKENS, token_type: "bearer", expires_in: 600, user: { id: "u" } }));
  const deps: OAuthDeps = {
    storage: () => storage,
    crypto: globalThis.crypto,
    fetch: fetchMock,
    now: () => clock.t,
    assign,
    setSession,
    supabaseUrl: SB,
    publishableKey: KEY,
    callbackUrl: CALLBACK,
    origin: ORIGIN,
    ...over,
  };
  return { leg: createGoogleSignIn(deps), storage, clock, assign, setSession, fetchMock: (over.fetch as typeof fetchMock | undefined) ?? fetchMock };
}

const seed = (storage: MemoryStorage, rec: Record<string, unknown>): void =>
  storage.setItem(PKCE_STORAGE_KEY, JSON.stringify({ verifier: "v".repeat(43), createdAt: T0, next: null, ...rec }));
const q = (s: string): URLSearchParams => new URLSearchParams(s);
const okQuery = (): URLSearchParams => q(`code=${CODE}`);

describe("PKCE S256", () => {
  it("matches the RFC 7636 appendix B test vector", async () => {
    expect(await s256("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk", globalThis.crypto.subtle)).toBe("E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
  });
  it("the real callback URL is the main site's /auth/callback, built from the deny-listed origin", () => {
    expect(OAUTH_CALLBACK_URL).toBe("https://photobooking-beltram.netlify.app/auth/callback");
  });
});

describe("start()", () => {
  it("stores { verifier, createdAt, next } under pb-pkce-public only, then navigates to /authorize with exactly four parameters", async () => {
    const { leg, storage, assign } = setup();
    expect(await leg.start({ next: "/book?package=mini" })).toEqual({ ok: true });

    expect([...storage.map.keys()]).toEqual([PKCE_STORAGE_KEY]);
    const rec = JSON.parse(storage.getItem(PKCE_STORAGE_KEY) as string) as { verifier: string; createdAt: number; next: string };
    expect(Object.keys(rec).sort()).toEqual(["createdAt", "next", "verifier"]);
    expect(rec.verifier).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(rec.createdAt).toBe(T0);
    expect(rec.next).toBe("/book?package=mini");

    expect(assign).toHaveBeenCalledTimes(1);
    const url = new URL(assign.mock.calls[0]?.[0] as string);
    expect(`${url.origin}${url.pathname}`).toBe(`${SB}/auth/v1/authorize`);
    expect([...url.searchParams.keys()]).toEqual(["provider", "redirect_to", "code_challenge", "code_challenge_method"]);
    expect(url.searchParams.get("provider")).toBe("google");
    expect(url.searchParams.get("redirect_to")).toBe(CALLBACK);
    expect(url.searchParams.get("code_challenge_method")).toBe("s256");
    const expected = createHash("sha256").update(rec.verifier, "ascii").digest("base64url");
    expect(url.searchParams.get("code_challenge")).toBe(expected);
    for (const banned of ["prompt", "access_type", "login_hint", "scopes", "queryParams", "skip_http_redirect"]) expect(url.searchParams.has(banned), banned).toBe(false);
    expect(url.hash).toBe("");
  });

  it("uses a new verifier every time", async () => {
    const { leg, storage } = setup();
    await leg.start({ next: null });
    const a = storage.getItem(PKCE_STORAGE_KEY);
    await leg.start({ next: null });
    expect(storage.getItem(PKCE_STORAGE_KEY)).not.toBe(a);
  });

  it("stores next only when it is a safe same-origin path", async () => {
    for (const [given, stored] of [
      [null, null], ["/account", "/account"], ["//evil.example", null], ["https://evil.example/x", null], ["/console", null], ["/\\evil", null], ["/.//evil.example", null],
    ] as const) {
      const { leg, storage } = setup();
      await leg.start({ next: given });
      expect((JSON.parse(storage.getItem(PKCE_STORAGE_KEY) as string) as { next: unknown }).next, String(given)).toBe(stored);
    }
  });

  it("refuses (and does not navigate) when storage throws, silently drops the value, or WebCrypto is missing", async () => {
    const throwing = setup({ storage: () => { throw new Error("blocked"); } });
    expect(await throwing.leg.start({ next: null })).toEqual({ ok: false, code: "unavailable" });
    expect(throwing.assign).not.toHaveBeenCalled();

    const dropping = new MemoryStorage();
    dropping.setItem = () => undefined;
    const silent = setup({ storage: () => dropping });
    expect(await silent.leg.start({ next: null })).toEqual({ ok: false, code: "unavailable" });
    expect(silent.assign).not.toHaveBeenCalled();

    const noSubtle = setup({ crypto: { getRandomValues: globalThis.crypto.getRandomValues.bind(globalThis.crypto), subtle: undefined as unknown as SubtleCrypto } });
    expect(await noSubtle.leg.start({ next: null })).toEqual({ ok: false, code: "unavailable" });
    expect(noSubtle.assign).not.toHaveBeenCalled();
    expect(noSubtle.storage.map.size).toBe(0);
  });
});

describe("finish(): the exchange", () => {
  it("deletes the verifier BEFORE the exchange, posts { auth_code, code_verifier } to /token?grant_type=pkce, then setSession", async () => {
    const storage = new MemoryStorage();
    let storedDuringFetch: string | null = "not-checked";
    const fetchMock = vi.fn<FetchFn>(async () => {
      storedDuringFetch = storage.getItem(PKCE_STORAGE_KEY);
      return json(200, { ...TOKENS, token_type: "bearer", expires_in: 600 });
    });
    const t = setup({ storage: () => storage, fetch: fetchMock });
    await t.leg.start({ next: "/book" });
    const verifier = (JSON.parse(storage.getItem(PKCE_STORAGE_KEY) as string) as { verifier: string }).verifier;

    const result = await t.leg.finish({ query: okQuery(), fragment: "" });
    expect(result).toEqual({ ok: true, next: "/book" });
    expect(storedDuringFetch).toBeNull();
    expect(storage.map.size).toBe(0);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`${SB}/auth/v1/token?grant_type=pkce`);
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body as string)).toEqual({ auth_code: CODE, code_verifier: verifier });
    const headers = init.headers as Record<string, string>;
    expect(headers["apikey"]).toBe(KEY);
    expect(init.credentials).toBe("omit");
    expect(init.redirect).toBe("error");
    expect(t.setSession).toHaveBeenCalledWith(TOKENS);
  });

  it("goes to /account when no next was stored", async () => {
    const t = setup();
    seed(t.storage, {});
    expect(await t.leg.finish({ query: okQuery(), fragment: "" })).toEqual({ ok: true, next: DEFAULT_AFTER_SIGN_IN });
  });

  it("re-checks a stored next: a tampered record cannot send anyone off-site or to the console", async () => {
    for (const [stored, want] of [
      ["//evil.example", "/account"], ["https://evil.example/", "/account"], ["/console/agents", "/account"], ["/%2F/evil.example", "/%2F/evil.example"],
      ["/\\evil.example", "/account"], ["/book?package=mini", "/book?package=mini"],
    ] as const) {
      const t = setup();
      seed(t.storage, { next: stored });
      const r = await t.leg.finish({ query: okQuery(), fragment: "" });
      expect(r, stored).toEqual({ ok: true, next: want });
      if (r.ok) expect(new URL(r.next, ORIGIN).origin).toBe(ORIGIN);
    }
  });

  it("a second callback with the same code is refused without a request (the verifier is gone)", async () => {
    const t = setup();
    seed(t.storage, {});
    expect((await t.leg.finish({ query: okQuery(), fragment: "" })).ok).toBe(true);
    expect(await t.leg.finish({ query: okQuery(), fragment: "" })).toEqual({ ok: false, code: "expired" });
    expect(t.fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("finish(): refusals leave nothing behind and make no request", () => {
  const refused = async (
    label: string,
    arrange: (t: ReturnType<typeof setup>) => void,
    query: URLSearchParams,
    fragment: string,
    code: string,
  ): Promise<void> => {
    const t = setup();
    arrange(t);
    expect(await t.leg.finish({ query, fragment }), label).toEqual({ ok: false, code });
    expect(t.storage.map.size, `${label}: storage`).toBe(0);
    expect(t.fetchMock, `${label}: fetch`).not.toHaveBeenCalled();
    expect(t.setSession, `${label}: setSession`).not.toHaveBeenCalled();
  };

  it("missing verifier", () => refused("missing", () => undefined, okQuery(), "", "expired"));
  it("verifier older than 5 minutes", () => refused("old", (t) => { seed(t.storage, {}); t.clock.t = T0 + PKCE_MAX_AGE_MS + 1; }, okQuery(), "", "expired"));
  it("verifier from the future (beyond 60 s of clock skew)", () => refused("future", (t) => seed(t.storage, { createdAt: T0 + 61_000 }), okQuery(), "", "expired"));
  it("unreadable record", () => refused("garbage", (t) => t.storage.setItem(PKCE_STORAGE_KEY, "{not json"), okQuery(), "", "expired"));
  it("record with a malformed verifier", () => refused("short", (t) => seed(t.storage, { verifier: "abc" }), okQuery(), "", "expired"));
  it("record with a non-number createdAt", () => refused("createdAt", (t) => seed(t.storage, { createdAt: "now" }), okQuery(), "", "expired"));
  it("no code", () => refused("nocode", (t) => seed(t.storage, {}), q(""), "", "failed"));
  it("a malformed code", () => refused("badcode", (t) => seed(t.storage, {}), q("code=a%20b"), "", "failed"));
  it("two codes", () => refused("twocodes", (t) => seed(t.storage, {}), q(`code=${CODE}&code=${CODE}`), "", "failed"));
  it("cancelled on Google's screen", () => refused("cancel", (t) => seed(t.storage, {}), q("error=access_denied&error_description=The+user+denied"), "", "cancelled"));
  it("sign-ups closed", () => refused("signup", (t) => seed(t.storage, {}), q("error=access_denied&error_code=signup_disabled&error_description=Signups+not+allowed"), "", "signups_closed"));
  it("any other error return, even with a code beside it", () => refused("server", (t) => seed(t.storage, {}), q(`code=${CODE}&error=server_error&error_description=%3Cscript%3E`), "", "failed"));
  it("an error in the fragment only", () => refused("fragerr", (t) => seed(t.storage, {}), q(""), "#error=access_denied&error_code=bad_oauth_state", "cancelled"));
  it("implicit-flow tokens in the fragment, even with a valid code and verifier", () =>
    refused("fragtok", (t) => seed(t.storage, {}), okQuery(), "#access_token=x&refresh_token=y&token_type=bearer", "failed"));
  it("a provider token in the fragment", () => refused("provider", (t) => seed(t.storage, {}), okQuery(), "#provider_token=x", "failed"));
});

describe("finish(): exchange failures", () => {
  const cases: Array<[string, FetchFn, string]> = [
    ["400 (used, expired or foreign code; wrong verifier)", async () => json(400, { error_code: "flow_state_not_found", msg: "x" }), "failed"],
    ["403", async () => json(403, { error_code: "bad_code_verifier" }), "failed"],
    ["429", async () => json(429, { error_code: "over_request_rate_limit" }), "rate_limited"],
    ["503", async () => json(503, {}), "unavailable"],
    ["network error", async () => { throw new TypeError("Failed to fetch"); }, "unavailable"],
    ["200 without a refresh token", async () => json(200, { access_token: "a" }), "failed"],
    ["200 with an empty access token", async () => json(200, { access_token: "", refresh_token: "r" }), "failed"],
    ["200 that is not JSON", async () => new Response("<html>", { status: 200 }), "failed"],
  ];
  for (const [label, fetchImpl, code] of cases) {
    it(`${label} -> ${code}, nothing stored, no session`, async () => {
      const t = setup({ fetch: vi.fn(fetchImpl) });
      seed(t.storage, {});
      expect(await t.leg.finish({ query: okQuery(), fragment: "" })).toEqual({ ok: false, code });
      expect(t.storage.map.size).toBe(0);
      expect(t.setSession).not.toHaveBeenCalled();
    });
  }

  it("setSession refused -> failed; setSession unreachable or throwing -> unavailable", async () => {
    for (const [impl, code] of [
      [async () => "refused" as const, "failed"],
      [async () => "unavailable" as const, "unavailable"],
      [async () => { throw new Error("x"); }, "unavailable"],
    ] as const) {
      const t = setup({ setSession: vi.fn(impl) });
      seed(t.storage, {});
      expect(await t.leg.finish({ query: okQuery(), fragment: "" })).toEqual({ ok: false, code });
      expect(t.storage.map.size).toBe(0);
    }
  });
});

describe("abandon()", () => {
  it("removes a pending verifier and never throws, even when storage is blocked", async () => {
    const t = setup();
    await t.leg.start({ next: null });
    t.leg.abandon();
    expect(t.storage.map.size).toBe(0);
    expect(() => setup({ storage: () => { throw new Error("blocked"); } }).leg.abandon()).not.toThrow();
  });
});
