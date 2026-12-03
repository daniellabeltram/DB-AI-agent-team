// @vitest-environment happy-dom
// /auth/callback end to end inside the lazy chunk: the real PKCE leg (src/auth/oauth.ts), the real memory-only supabase-js
// client and the real auth API, with Supabase's HTTP API mocked through a stubbed fetch. No network, no real project:
// the stub answers only the two calls the flow makes and fails the test on anything else. Synthetic data, fake tokens.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { getAuthApi } from "../../src/auth/api";
import { AUTH_COPY } from "../../src/auth/copy";
import { PKCE_MAX_AGE_MS, PKCE_STORAGE_KEY } from "../../src/auth/oauth";
import { mountAuthPage } from "../../src/auth/pages/index";
import { SUPABASE_URL } from "../../src/content/supabase-config";

const ORIGIN = "http://localhost:3000";
const CODE = "11111111-2222-4333-8444-555555555555";
const VERIFIER = "test-verifier-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const USER = { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", aud: "authenticated", role: "authenticated", email: "alex@example.com" };

const b64url = (o: unknown): string => Buffer.from(JSON.stringify(o)).toString("base64url");
/** An obviously fake, unsigned JWT: supabase-js only decodes it to read exp; the mocked /user call is what "checks" it. */
const fakeJwt = (): string => `${b64url({ alg: "ES256", typ: "JWT", kid: "test" })}.${b64url({ sub: USER.id, exp: Math.floor(Date.now() / 1000) + 600, role: "authenticated" })}.ZmFrZS1zaWduYXR1cmU`;
const REFRESH = "fake-refresh-token-0001";

interface Seen {
  url: string;
  method: string;
  body: unknown;
  storedAtCall: string | null;
}
let seen: Seen[] = [];
let tokenReply: () => Response;
let userReply: () => Response;
const json = (status: number, body: unknown): Response => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const fetchStub = vi.fn(async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  const method = init?.method ?? "GET";
  seen.push({ url, method, body: typeof init?.body === "string" ? JSON.parse(init.body) : null, storedAtCall: sessionStorage.getItem(PKCE_STORAGE_KEY) });
  if (method === "POST" && url === `${SUPABASE_URL}/auth/v1/token?grant_type=pkce`) return tokenReply();
  if (method === "GET" && url === `${SUPABASE_URL}/auth/v1/user`) return userReply();
  if (method === "POST" && url.startsWith(`${SUPABASE_URL}/auth/v1/logout`)) return new Response(null, { status: 204 });
  throw new Error(`unexpected request ${method} ${url}`);
});

const navigate = vi.fn();
let root: HTMLElement;
let cleanup: (() => void) | undefined;

async function mount(pathAndQuery: string): Promise<void> {
  (window as unknown as { happyDOM: { setURL(u: string): void } }).happyDOM.setURL(`${ORIGIN}${pathAndQuery}`);
  const url = new URL(pathAndQuery, ORIGIN);
  const page = mountAuthPage(url.pathname, root, { navigate, query: url.searchParams, origin: ORIGIN, initial: true });
  cleanup = page.cleanup;
  await page.ready;
}
const seed = (rec: Partial<{ verifier: string; createdAt: number; next: string | null }> = {}): void =>
  sessionStorage.setItem(PKCE_STORAGE_KEY, JSON.stringify({ verifier: VERIFIER, createdAt: Date.now(), next: null, ...rec }));

/** Every key in both storages, and whether any value holds a token. */
function storageDump(): { keys: string[]; tokenish: boolean } {
  const keys: string[] = [];
  let tokenish = false;
  for (const s of [sessionStorage, localStorage]) {
    for (let i = 0; i < s.length; i++) {
      const k = s.key(i) ?? "";
      keys.push(k);
      const v = s.getItem(k) ?? "";
      if (v.includes(REFRESH) || v.includes("eyJ") || v.includes(VERIFIER)) tokenish = true;
    }
  }
  return { keys, tokenish };
}

beforeAll(() => vi.stubGlobal("fetch", fetchStub));
afterAll(() => vi.unstubAllGlobals());
beforeEach(async () => {
  root = document.createElement("main");
  document.body.replaceChildren(root);
  navigate.mockReset();
  fetchStub.mockClear();
  seen = [];
  sessionStorage.clear();
  localStorage.clear();
  tokenReply = () => json(200, { access_token: fakeJwt(), refresh_token: REFRESH, token_type: "bearer", expires_in: 600, user: USER });
  userReply = () => json(200, USER);
  Object.defineProperty(navigator, "onLine", { value: true, configurable: true });
  await getAuthApi().signOut(); // the memory client is shared across tests: start signed out
  seen = [];
});
afterEach(() => cleanup?.());

const failurePanel = (): { title: string; alert: string; tryAgain: HTMLAnchorElement | null } => ({
  title: root.querySelector("h1")?.textContent ?? "",
  alert: root.querySelector('[role="alert"]')?.textContent ?? "",
  tryAgain: [...root.querySelectorAll<HTMLAnchorElement>("a")].find((a) => a.textContent === AUTH_COPY.common.tryAgain) ?? null,
});

describe("/auth/callback: success", () => {
  it("deletes the verifier before the exchange, holds the session in memory only, strips the query and goes to next", async () => {
    seed({ next: "/book?package=mini" });
    await mount(`/auth/callback?code=${CODE}`);

    const token = seen.find((s) => s.url.includes("/token?grant_type=pkce"));
    expect(token?.body).toEqual({ auth_code: CODE, code_verifier: VERIFIER });
    expect(token?.storedAtCall).toBeNull(); // gone before the request left
    expect(seen.some((s) => s.url.endsWith("/auth/v1/user"))).toBe(true); // setSession checked the token

    expect(navigate).toHaveBeenCalledWith("/book?package=mini", { replace: true });
    expect(location.search).toBe("");
    expect(location.hash).toBe("");
    expect(await getAuthApi().currentUser()).toEqual({ id: USER.id, email: USER.email });

    const dump = storageDump();
    expect(dump.keys.filter((k) => !k.startsWith("lswt-"))).toEqual([]); // auth-js's own lock probe removes its key itself
    expect(dump.tokenish).toBe(false);
  });

  it("goes to /account without a stored next", async () => {
    seed();
    await mount(`/auth/callback?code=${CODE}`);
    expect(navigate).toHaveBeenCalledWith("/account", { replace: true });
  });

  it("never follows a tampered stored next off-site", async () => {
    seed({ next: "//evil.example/steal" });
    await mount(`/auth/callback?code=${CODE}`);
    expect(navigate).toHaveBeenCalledWith("/account", { replace: true });
  });
});

describe("/auth/callback: failures show a panel with Try again, and leave nothing in storage", () => {
  const expectFailure = async (text: string, opts: { fetched?: boolean } = {}): Promise<void> => {
    const p = failurePanel();
    expect(p.title).toBe(AUTH_COPY.google.failedTitle);
    expect(p.alert).toBe(text);
    expect(p.tryAgain?.getAttribute("href")).toBe("/login");
    expect(navigate).not.toHaveBeenCalled();
    expect(location.search).toBe("");
    expect(location.hash).toBe("");
    expect(storageDump().keys.filter((k) => !k.startsWith("lswt-"))).toEqual([]);
    expect(await getAuthApi().currentUser()).toBeNull();
    if (!opts.fetched) expect(seen).toEqual([]);
  };

  it("no verifier in this tab (another tab or browser started it)", async () => {
    await mount(`/auth/callback?code=${CODE}`);
    await expectFailure(AUTH_COPY.google.expired);
  });

  it("a verifier older than 5 minutes", async () => {
    seed({ createdAt: Date.now() - PKCE_MAX_AGE_MS - 1000 });
    await mount(`/auth/callback?code=${CODE}`);
    await expectFailure(AUTH_COPY.google.expired);
  });

  it("cancelled on Google's screen; error_description is never shown", async () => {
    seed();
    await mount("/auth/callback?error=access_denied&error_code=access_denied&error_description=%3Cb%3EInjected%20text%3C%2Fb%3E");
    await expectFailure(AUTH_COPY.google.cancelled);
    expect(root.textContent).not.toContain("Injected");
  });

  it("sign-ups closed for a new Google account", async () => {
    seed();
    await mount("/auth/callback?error=access_denied&error_code=signup_disabled&error_description=Signups+not+allowed+for+this+instance");
    await expectFailure(AUTH_COPY.errors.signupsClosed);
  });

  it("an error that arrives only in the fragment", async () => {
    seed();
    await mount("/auth/callback#error=server_error&error_description=x");
    await expectFailure(AUTH_COPY.google.failed);
  });

  it("implicit-flow tokens in the fragment are refused and cleared, even with a code", async () => {
    seed();
    await mount(`/auth/callback?code=${CODE}#access_token=${fakeJwt()}&refresh_token=${REFRESH}&token_type=bearer`);
    await expectFailure(AUTH_COPY.google.failed);
  });

  it("no code at all (back button, typed URL)", async () => {
    seed();
    await mount("/auth/callback");
    await expectFailure(AUTH_COPY.google.failed);
  });

  it("the exchange is refused (used or expired code, wrong verifier)", async () => {
    seed();
    tokenReply = () => json(400, { code: 400, error_code: "flow_state_not_found", msg: "invalid flow state" });
    await mount(`/auth/callback?code=${CODE}`);
    await expectFailure(AUTH_COPY.google.failed, { fetched: true });
  });

  it("Supabase is down", async () => {
    seed();
    tokenReply = () => json(503, {});
    await mount(`/auth/callback?code=${CODE}`);
    await expectFailure(AUTH_COPY.errors.unavailable, { fetched: true });
  });

  it("the token is refused by GET /auth/v1/user (setSession fails): no session is kept", async () => {
    seed();
    userReply = () => json(401, { code: 401, error_code: "bad_jwt", msg: "invalid JWT" });
    await mount(`/auth/callback?code=${CODE}`);
    await expectFailure(AUTH_COPY.google.failed, { fetched: true });
  });
});
