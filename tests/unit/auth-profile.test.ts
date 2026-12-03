// @vitest-environment happy-dom
// The profile name (owner request 2026-12-03; supabase/migrations/0003_profile_display_name.sql). Owner: supabase-auth-engineer (Jana).
// 1. checkDisplayName: the browser copy of the database check (the same synthetic cases as
//    knowledge/supabase-auth-engineer/examples/04-profile-display-name.mjs).
// 2. getProfile / updateDisplayName on the REAL supabase-js 2.119.0 client with a mocked fetch: the exact REST requests
//    (path, query, method, headers, body), the error mapping, and that nothing is stored, broadcast or logged.
// 3. /account and /account/profile with a mocked API: the greeting is text only (inside <bdi>), the prompt card, save,
//    remove, errors, no session. Synthetic names and tokens only. No network.
import { createClient } from "@supabase/supabase-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  signUp: vi.fn(),
  signIn: vi.fn(),
  signOut: vi.fn(),
  requestPasswordReset: vi.fn(),
  resendConfirmation: vi.fn(),
  verifyEmailLink: vi.fn(),
  setNewPassword: vi.fn(),
  currentUser: vi.fn(),
  getProfile: vi.fn(),
  updateDisplayName: vi.fn(),
}));
vi.mock("../../src/auth/api", async (orig) => ({ ...(await orig<typeof import("../../src/auth/api")>()), getAuthApi: () => api }));

import { checkDisplayName, createAuthApi, DISPLAY_NAME_MAX_LENGTH, PROFILE_TIMEOUT_MS } from "../../src/auth/api";
import { AUTH_CLIENT_OPTIONS } from "../../src/auth/client";
import { AUTH_COPY } from "../../src/auth/copy";
import { mountAuthPage } from "../../src/auth/pages/index";
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "../../src/content/supabase-config";
import { PRIVACY } from "../../src/content/policy";
import { isAuthRoute } from "../../src/pages/auth";

const USER_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const EMAIL = "client@example.com";
const PASSWORD = "correct horse battery";
const ACCESS = "synthetic-access-token";
const SESSION = { access_token: ACCESS, refresh_token: "synthetic-refresh", token_type: "bearer", expires_in: 600, user: { id: USER_ID, email: EMAIL, aud: "authenticated" } };

const NAMES_OK = ["A", "x".repeat(50), "Zoë O'Brien-Núñez", "👩\u200d👩\u200d👧\u200d👦 Family", "مريم", "דניאלה", "<script>alert(1)</script>", "Ana\u200fMaria", "Mi\u200cna", "🙂".repeat(50)];
const NAMES_BAD: Array<[string, "too_long" | "bad_character"]> = [
  ["x".repeat(51), "too_long"],
  ["🙂".repeat(51), "too_long"],
  ["Alex\tExample", "bad_character"],
  ["Alex\nExample", "bad_character"],
  ["Alex\u0000", "bad_character"],
  ["Alex\u007f", "bad_character"],
  ["Alex\u0085Example", "bad_character"],
  ["Alex\u2028Example", "bad_character"],
  ["Alex\u202eelpmaxE", "bad_character"],
  ["Alex\u2066Example\u2069", "bad_character"],
  ["Alex\ud800", "bad_character"], // a lone surrogate
];

let consoleSpies: ReturnType<typeof vi.spyOn>[] = [];
beforeEach(() => {
  consoleSpies = (["log", "info", "warn", "error", "debug"] as const).map((m) => vi.spyOn(console, m));
});
afterEach(() => {
  for (const s of consoleSpies) expect(s).not.toHaveBeenCalled();
  vi.restoreAllMocks();
});

// -------------------------------------------------------------------------------------------------------------- 1

describe("checkDisplayName (the database check, in the browser)", () => {
  it("accepts the same good names as example 04, unchanged", () => {
    for (const name of NAMES_OK) expect(checkDisplayName(name), JSON.stringify(name)).toEqual({ ok: true, value: name });
  });
  it("refuses the same bad names as example 04, with the reason", () => {
    for (const [name, reason] of NAMES_BAD) expect(checkDisplayName(name), JSON.stringify(name)).toEqual({ ok: false, reason });
  });
  it("trims every Unicode space, treats empty as 'no name', and composes to NFC", () => {
    expect(checkDisplayName("  Alex  ")).toEqual({ ok: true, value: "Alex" });
    expect(checkDisplayName(" 　Alex\ufeff")).toEqual({ ok: true, value: "Alex" });
    expect(checkDisplayName("\tAlex\n")).toEqual({ ok: true, value: "Alex" }); // trimmed away, so nothing is left to refuse
    for (const empty of ["", "   ", " ", "\n"]) expect(checkDisplayName(empty)).toEqual({ ok: true, value: null });
    expect(checkDisplayName("Zoë")).toEqual({ ok: true, value: "Zoë" });
    expect(DISPLAY_NAME_MAX_LENGTH).toBe(50);
  });
  it("whatever it accepts also passes the database's btrim rule (no leading or trailing ASCII space)", () => {
    for (const raw of [...NAMES_OK, " a ", " b ", " c"]) {
      const r = checkDisplayName(raw);
      if (r.ok && r.value !== null) {
        expect(r.value).toBe(r.value.replace(/^ +| +$/g, ""));
        expect([...r.value].length).toBeLessThanOrEqual(50);
      }
    }
  });
});

// -------------------------------------------------------------------------------------------------------------- 2

type Seen = { url: URL; method: string; headers: Headers; body: string | null };
type Reply = { status: number; body?: unknown; headers?: Record<string, string> } | "network" | "hang";

let clientCount = 0;
/** A real supabase-js client whose fetch answers the password grant, then whatever `rest` says for /rest/v1. */
function realClient(rest: (seen: Seen) => Reply) {
  const seen: Seen[] = [];
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
    const s: Seen = { url, method: (init?.method ?? "GET").toUpperCase(), headers: new Headers(init?.headers), body: typeof init?.body === "string" ? init.body : null };
    seen.push(s);
    if (url.pathname === "/auth/v1/token") {
      return Response.json({ ...SESSION, expires_at: Math.floor(Date.now() / 1000) + 600 });
    }
    if (url.pathname.startsWith("/rest/v1/")) {
      const r = rest(s);
      if (r === "network") throw new TypeError("Failed to fetch");
      if (r === "hang") {
        // Like fetch: an already-aborted signal rejects at once, a later abort rejects then.
        return new Promise<Response>((_, reject) => {
          const fail = (): void => reject(init?.signal?.reason ?? new DOMException("aborted", "AbortError"));
          if (init?.signal?.aborted) fail();
          else init?.signal?.addEventListener("abort", fail);
        });
      }
      return new Response(r.body === undefined ? "" : JSON.stringify(r.body), { status: r.status, headers: { "content-type": "application/json", ...r.headers } });
    }
    return Response.json({});
  });
  // A storageKey per client only so auth-js doesn't warn about several instances (persistSession is false: nothing is stored).
  clientCount += 1;
  const client = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: { ...AUTH_CLIENT_OPTIONS.auth, storageKey: `profile-test-${clientCount}` },
    global: { fetch: fetchMock },
  });
  return { client, api: createAuthApi(client), seen, rest: () => seen.filter((x) => x.url.pathname.startsWith("/rest/v1/")) };
}

async function signedIn(rest: (seen: Seen) => Reply) {
  const r = realClient(rest);
  expect(await r.api.signIn(EMAIL, PASSWORD)).toMatchObject({ ok: true });
  return r;
}

const pgError = (status: number, code: string) => ({ status, body: { code, message: "synthetic server message", details: null, hint: null } });

describe("getProfile (real supabase-js, mocked fetch)", () => {
  afterEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
  });

  it("GETs only display_name for the session's id, with the publishable key and the user's own token", async () => {
    const { api, rest, client } = await signedIn(() => ({ status: 200, body: [{ display_name: "Alex Example" }] }));
    expect(await api.getProfile()).toEqual({ ok: true, displayName: "Alex Example" });
    const [req] = rest();
    expect(rest()).toHaveLength(1);
    expect(req!.method).toBe("GET");
    expect(`${req!.url.origin}${req!.url.pathname}`).toBe(`${SUPABASE_URL}/rest/v1/profiles`);
    expect([...req!.url.searchParams.entries()]).toEqual([
      ["select", "display_name"],
      ["id", `eq.${USER_ID}`],
    ]);
    expect(req!.headers.get("apikey")).toBe(SUPABASE_PUBLISHABLE_KEY);
    expect(req!.headers.get("authorization")).toBe(`Bearer ${ACCESS}`);
    expect(req!.body).toBeNull();
    expect(window.localStorage.length + window.sessionStorage.length).toBe(0);
    await client.auth.stopAutoRefresh();
  });

  it("no row or a null name is 'no name'; an unexpected shape is unavailable", async () => {
    for (const [body, want] of [
      [[], { ok: true, displayName: null }],
      [[{ display_name: null }], { ok: true, displayName: null }],
      [[{ display_name: 42 }], { ok: false, code: "unavailable" }],
      [[{ display_name: "a" }, { display_name: "b" }], { ok: false, code: "unavailable" }],
      [{ display_name: "not an array" }, { ok: false, code: "unavailable" }],
      [[{ display_name: "Alex\u202e" }], { ok: true, displayName: null }], // fails our own check: never shown
    ] as const) {
      const { api, client } = await signedIn(() => ({ status: 200, body }));
      expect(await api.getProfile(), JSON.stringify(body)).toEqual(want);
      await client.auth.stopAutoRefresh();
    }
  });

  it("maps failures: offline and 5xx unavailable (no retry), 401 no_session, 429 rate_limited, missing column unavailable", async () => {
    const cases: Array<[Reply, string]> = [
      ["network", "unavailable"],
      [{ status: 503, body: { message: "synthetic" } }, "unavailable"],
      [{ status: 520, body: { message: "synthetic" } }, "unavailable"],
      [pgError(401, "PGRST303"), "no_session"],
      [pgError(429, ""), "rate_limited"],
      [pgError(400, "42703"), "unavailable"], // 0003 not applied yet: column does not exist
      [pgError(403, "42501"), "unavailable"],
    ];
    for (const [reply, code] of cases) {
      const { api, rest, client } = await signedIn(() => reply);
      expect(await api.getProfile(), JSON.stringify(reply)).toEqual({ ok: false, code });
      expect(rest(), "one request, no retries").toHaveLength(1);
      await client.auth.stopAutoRefresh();
    }
  });

  it("gives up after PROFILE_TIMEOUT_MS (the request carries a timeout signal; aborting it answers unavailable)", async () => {
    const { api, client } = await signedIn(() => "hang");
    const controller = new AbortController();
    const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(controller.signal);
    try {
      const pending = api.getProfile();
      await tick();
      expect(timeout).toHaveBeenCalledWith(PROFILE_TIMEOUT_MS);
      controller.abort(new DOMException("The operation timed out.", "TimeoutError"));
      expect(await pending).toEqual({ ok: false, code: "unavailable" });
    } finally {
      await client.auth.stopAutoRefresh();
    }
  });

  it("without a session: no_session and no request at all", async () => {
    const { api, rest } = realClient(() => ({ status: 200, body: [] }));
    expect(await api.getProfile()).toEqual({ ok: false, code: "no_session" });
    expect(rest()).toEqual([]);
  });
});

describe("updateDisplayName (real supabase-js, mocked fetch)", () => {
  it("PATCHes exactly { display_name } for the session's id and returns the saved name", async () => {
    const { api, rest, client } = await signedIn((s) => ({ status: 200, body: [{ display_name: JSON.parse(s.body ?? "{}").display_name }] }));
    expect(await api.updateDisplayName("  Alex Example ")).toEqual({ ok: true, displayName: "Alex Example" });
    const [req] = rest();
    expect(req!.method).toBe("PATCH");
    expect(`${req!.url.origin}${req!.url.pathname}`).toBe(`${SUPABASE_URL}/rest/v1/profiles`);
    expect([...req!.url.searchParams.entries()]).toEqual([
      ["id", `eq.${USER_ID}`],
      ["select", "display_name"],
    ]);
    expect(JSON.parse(req!.body ?? "")).toEqual({ display_name: "Alex Example" });
    expect(req!.body).not.toMatch(/role|"id"|created_at|email/);
    expect(req!.headers.get("authorization")).toBe(`Bearer ${ACCESS}`);
    expect(req!.headers.get("apikey")).toBe(SUPABASE_PUBLISHABLE_KEY);
    expect(req!.headers.get("prefer")).toContain("return=representation");
    await client.auth.stopAutoRefresh();
  });

  it("an empty value removes the name (null)", async () => {
    const { api, rest, client } = await signedIn(() => ({ status: 200, body: [{ display_name: null }] }));
    expect(await api.updateDisplayName("   ")).toEqual({ ok: true, displayName: null });
    expect(JSON.parse(rest()[0]!.body ?? "")).toEqual({ display_name: null });
    await client.auth.stopAutoRefresh();
  });

  it("sends the synthetic hard names unchanged (emoji, RTL, '<script>')", async () => {
    for (const name of ["👩\u200d👩\u200d👧\u200d👦 Family", "مريم", "<script>alert(1)</script>", "🙂".repeat(50)]) {
      const { api, rest, client } = await signedIn((s) => ({ status: 200, body: [{ display_name: JSON.parse(s.body ?? "{}").display_name }] }));
      expect(await api.updateDisplayName(name)).toEqual({ ok: true, displayName: name });
      expect(JSON.parse(rest()[0]!.body ?? "")).toEqual({ display_name: name });
      await client.auth.stopAutoRefresh();
    }
  });

  it("a name that breaks the rules is refused before any request", async () => {
    const { api, rest, client } = await signedIn(() => ({ status: 200, body: [] }));
    for (const [name] of NAMES_BAD) expect(await api.updateDisplayName(name)).toEqual({ ok: false, code: "invalid_name" });
    expect(await api.updateDisplayName(undefined as unknown as string)).toEqual({ ok: false, code: "invalid_name" });
    expect(rest()).toEqual([]);
    await client.auth.stopAutoRefresh();
  });

  it("maps failures: check violation invalid_name, 0 rows / 5xx / offline unavailable, 401 no_session, 429 rate_limited", async () => {
    const cases: Array<[Reply, string]> = [
      [pgError(400, "23514"), "invalid_name"],
      [pgError(400, "22001"), "invalid_name"],
      [{ status: 200, body: [] }, "unavailable"],
      [{ status: 503, body: {} }, "unavailable"],
      ["network", "unavailable"],
      [pgError(401, "PGRST301"), "no_session"],
      [pgError(429, ""), "rate_limited"],
      [pgError(403, "42501"), "unavailable"],
      [pgError(400, "PGRST204"), "unavailable"], // column not in the schema cache: 0003 not applied
    ];
    for (const [reply, code] of cases) {
      const { api, client } = await signedIn(() => reply);
      expect(await api.updateDisplayName("Alex"), JSON.stringify(reply)).toEqual({ ok: false, code });
      await client.auth.stopAutoRefresh();
    }
  });

  it("without a session: no_session and no request", async () => {
    const { api, rest } = realClient(() => ({ status: 200, body: [] }));
    expect(await api.updateDisplayName("Alex")).toEqual({ ok: false, code: "no_session" });
    expect(rest()).toEqual([]);
  });
});

// -------------------------------------------------------------------------------------------------------------- 3

const ORIGIN = "http://localhost:3000";
const navigate = vi.fn();
let root: HTMLElement;
let cleanup: (() => void) | undefined;

async function mount(path: string): Promise<void> {
  (window as unknown as { happyDOM: { setURL(u: string): void } }).happyDOM.setURL(`${ORIGIN}${path}`);
  const url = new URL(path, ORIGIN);
  const page = mountAuthPage(url.pathname, root, { navigate, query: url.searchParams, origin: ORIGIN, initial: true });
  cleanup = page.cleanup;
  await page.ready;
}
const tick = async (): Promise<void> => {
  for (let i = 0; i < 8; i++) await Promise.resolve();
};
const q = <T extends Element = HTMLElement>(sel: string): T => {
  const el = root.querySelector<T>(sel);
  if (!el) throw new Error(`missing ${sel}`);
  return el;
};
const link = (text: string): HTMLAnchorElement => {
  const a = [...root.querySelectorAll("a")].find((x) => x.textContent === text);
  if (!a) throw new Error(`no link ${text}`);
  return a;
};
const nameInput = (): HTMLInputElement => q<HTMLInputElement>('input[name="display_name"]');
const save = async (value: string): Promise<void> => {
  nameInput().value = value;
  q<HTMLFormElement>("form").dispatchEvent(new Event("submit", { cancelable: true, bubbles: true }));
  await tick();
};
const SIGNED_IN = { id: USER_ID, email: EMAIL };

describe("routes", () => {
  it("isAuthRoute answers /account/profile, not other /account sub-paths", () => {
    expect(isAuthRoute("/account/profile")).toBe(true);
    expect(isAuthRoute("/account")).toBe(true);
    for (const p of ["/account/other", "/account/profile/x", "/accountprofile"]) expect(isAuthRoute(p), p).toBe(false);
  });
});

describe("/account greeting", () => {
  beforeEach(() => {
    root = document.createElement("main");
    document.body.replaceChildren(root);
    navigate.mockReset();
    for (const fn of Object.values(api)) fn.mockReset();
    api.currentUser.mockResolvedValue(SIGNED_IN);
    Object.defineProperty(navigator, "onLine", { value: true, configurable: true });
  });
  afterEach(() => cleanup?.());

  it("says 'Hello, {name}' with the name as text inside <bdi>, and links to Edit your profile", async () => {
    api.getProfile.mockResolvedValue({ ok: true, displayName: "Alex Example" });
    await mount("/account");
    const h1 = q("h1");
    expect(h1.textContent).toBe("Hello, Alex Example");
    expect(h1.querySelector("bdi")?.textContent).toBe("Alex Example");
    expect(document.title).not.toContain("Alex"); // the name never goes into the tab title or history
    expect(document.title).toContain(AUTH_COPY.account.title);
    expect(root.querySelector('[aria-labelledby="account-name-prompt-title"]')).toBeNull();
    const edit = link(AUTH_COPY.account.profileLink);
    expect(edit.getAttribute("href")).toBe("/account/profile");
    expect(edit.hasAttribute("data-link")).toBe(true); // in-app: the memory session survives
    expect(root.textContent).toContain(AUTH_COPY.account.signedInAs.replace("{email}", EMAIL));
  });

  it("renders hostile, long, emoji and RTL names as text only", async () => {
    for (const name of ["<script>alert(1)</script>", '<img src=x onerror="alert(1)">', "x".repeat(50), "👩\u200d👩\u200d👧\u200d👦 Family", "مريم", "{email}"]) {
      api.getProfile.mockResolvedValue({ ok: true, displayName: name });
      await mount("/account");
      expect(q("h1").textContent, name).toBe(`Hello, ${name}`);
      expect(q("h1 bdi").textContent).toBe(name);
      expect(root.querySelector("script, img, [onerror]"), name).toBeNull();
      cleanup?.();
    }
  });

  it("without a name: 'Hello' and the card inviting the client to add one", async () => {
    api.getProfile.mockResolvedValue({ ok: true, displayName: null });
    await mount("/account");
    expect(q("h1").textContent).toBe(AUTH_COPY.account.greetingNoName);
    const card = q('section[aria-labelledby="account-name-prompt-title"]');
    expect(card.querySelector("h2")?.textContent).toBe(AUTH_COPY.account.namePromptTitle);
    expect(card.textContent).toContain(AUTH_COPY.account.namePrompt);
    const add = link(AUTH_COPY.account.namePromptLink);
    expect(add.getAttribute("href")).toBe("/account/profile");
    expect(add.hasAttribute("data-link")).toBe(true);
    expect([...root.querySelectorAll("a")].some((a) => a.textContent === AUTH_COPY.account.profileLink)).toBe(false);
    // Nothing forces the client there: no navigation on load.
    expect(navigate).not.toHaveBeenCalled();
  });

  it("when the profile can't be read: still 'Hello', no card, the plain link, and the rest of the page", async () => {
    for (const code of ["unavailable", "rate_limited", "no_session"]) {
      api.getProfile.mockResolvedValue({ ok: false, code });
      await mount("/account");
      expect(q("h1").textContent, code).toBe(AUTH_COPY.account.greetingNoName);
      expect(root.querySelector('[aria-labelledby="account-name-prompt-title"]'), code).toBeNull();
      expect(link(AUTH_COPY.account.profileLink).getAttribute("href")).toBe("/account/profile");
      expect(root.querySelector('a[href="/book"]')).not.toBeNull();
      expect([...root.querySelectorAll("button")].some((b) => b.textContent === AUTH_COPY.account.signOut)).toBe(true);
      expect(root.querySelector('[role="alert"]')).toBeNull();
      expect(navigate).not.toHaveBeenCalled();
      cleanup?.();
    }
  });

  it("does not read the profile without a session", async () => {
    api.currentUser.mockResolvedValue(null);
    await mount("/account");
    expect(api.getProfile).not.toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith("/login?next=%2Faccount", { replace: true });
  });
});

describe("/account/profile", () => {
  beforeEach(() => {
    root = document.createElement("main");
    document.body.replaceChildren(root);
    navigate.mockReset();
    for (const fn of Object.values(api)) fn.mockReset();
    api.currentUser.mockResolvedValue(SIGNED_IN);
    api.getProfile.mockResolvedValue({ ok: true, displayName: null });
    Object.defineProperty(navigator, "onLine", { value: true, configurable: true });
  });
  afterEach(() => cleanup?.());

  it("without a session goes to sign in with next=/account/profile", async () => {
    api.currentUser.mockResolvedValue(null);
    await mount("/account/profile");
    expect(navigate).toHaveBeenCalledWith("/login?next=%2Faccount%2Fprofile", { replace: true });
    expect(api.getProfile).not.toHaveBeenCalled();
    expect(root.textContent).toBe("");
  });

  it("shows 'Your profile' with one labelled, optional name field, Save and Cancel; empty when there is no name (no Google prefill)", async () => {
    await mount("/account/profile");
    expect(q("h1").textContent).toBe(AUTH_COPY.profile.title);
    const input = nameInput();
    expect(input.value).toBe("");
    expect(input.type).toBe("text");
    expect(input.getAttribute("autocomplete")).toBe("nickname");
    expect(input.hasAttribute("required")).toBe(false);
    expect(input.hasAttribute("maxlength")).toBe(false);
    expect(q(`label[for="${input.id}"]`).textContent).toBe(AUTH_COPY.profile.nameLabel);
    const hintId = input.getAttribute("aria-describedby")!;
    expect(q(`#${hintId}`).textContent).toBe(AUTH_COPY.profile.nameHint.replace("{maxLength}", "50"));
    expect(q<HTMLButtonElement>('button[type="submit"]').textContent).toBe(AUTH_COPY.profile.save);
    const cancel = link(AUTH_COPY.profile.cancel);
    expect(cancel.getAttribute("href")).toBe("/account");
    expect(cancel.hasAttribute("data-link")).toBe(true);
  });

  it("prefills the saved name and saves a new one, then goes to /account with 'Saved.'", async () => {
    api.getProfile.mockResolvedValue({ ok: true, displayName: "Alex" });
    api.updateDisplayName.mockResolvedValue({ ok: true, displayName: "Alexandra" });
    await mount("/account/profile");
    expect(nameInput().value).toBe("Alex");
    await save("  Alexandra ");
    expect(api.updateDisplayName).toHaveBeenCalledWith("  Alexandra ");
    expect(navigate).toHaveBeenCalledWith("/account");
    cleanup?.();
    // The next screen shows the flash once.
    api.getProfile.mockResolvedValue({ ok: true, displayName: "Alexandra" });
    navigate.mockReset();
    await mount("/account");
    expect(q('[role="status"].banner').textContent).toBe(AUTH_COPY.profile.saved);
    expect(q("h1").textContent).toBe("Hello, Alexandra");
  });

  it("an empty field removes the name", async () => {
    api.getProfile.mockResolvedValue({ ok: true, displayName: "Alex" });
    api.updateDisplayName.mockResolvedValue({ ok: true, displayName: null });
    await mount("/account/profile");
    await save("");
    expect(api.updateDisplayName).toHaveBeenCalledWith("");
    expect(navigate).toHaveBeenCalledWith("/account");
  });

  it("too long or a bad character: a field error and no call", async () => {
    await mount("/account/profile");
    await save("x".repeat(51));
    expect(api.updateDisplayName).not.toHaveBeenCalled();
    expect(nameInput().getAttribute("aria-invalid")).toBe("true");
    expect(root.textContent).toContain(AUTH_COPY.errors.nameTooLong.replace("{maxLength}", "50"));
    await save("Alex\u202eExample");
    expect(api.updateDisplayName).not.toHaveBeenCalled();
    expect(root.textContent).toContain(AUTH_COPY.errors.nameBadCharacter);
    expect(navigate).not.toHaveBeenCalled();
  });

  it("server answers: invalid_name on the field, unavailable and rate_limited as an alert, no_session to sign in", async () => {
    await mount("/account/profile");
    api.updateDisplayName.mockResolvedValueOnce({ ok: false, code: "invalid_name" });
    await save("Alex");
    expect(nameInput().getAttribute("aria-invalid")).toBe("true");
    expect(root.textContent).toContain(AUTH_COPY.errors.nameInvalid);

    api.updateDisplayName.mockResolvedValueOnce({ ok: false, code: "unavailable" });
    await save("Alex");
    expect(q('[role="alert"]').textContent).toContain(AUTH_COPY.profile.saveFailed);
    expect(nameInput().value).toBe("Alex"); // the typed name is kept for another try

    api.updateDisplayName.mockResolvedValueOnce({ ok: false, code: "rate_limited" });
    await save("Alex");
    expect(q('[role="alert"]').textContent).toContain(AUTH_COPY.errors.rateLimited);
    expect(navigate).not.toHaveBeenCalled();

    api.updateDisplayName.mockResolvedValueOnce({ ok: false, code: "no_session" });
    await save("Alex");
    expect(navigate).toHaveBeenCalledWith("/login?next=%2Faccount%2Fprofile", { replace: true });
  });

  it("if the name can't be loaded: an alert, Try again and Back, and NO form (an empty field could wipe the name)", async () => {
    api.getProfile.mockResolvedValueOnce({ ok: false, code: "unavailable" });
    await mount("/account/profile");
    expect(root.querySelector("form")).toBeNull();
    expect(q('[role="alert"]').textContent).toBe(AUTH_COPY.profile.loadFailed);
    expect(link(AUTH_COPY.profile.backToAccount).getAttribute("href")).toBe("/account");
    api.getProfile.mockResolvedValueOnce({ ok: true, displayName: "Alex" });
    [...root.querySelectorAll("button")].find((b) => b.textContent === AUTH_COPY.common.tryAgain)!.click();
    await tick();
    expect(nameInput().value).toBe("Alex");
  });

  it("a REST 401 while loading goes to sign in", async () => {
    api.getProfile.mockResolvedValueOnce({ ok: false, code: "no_session" });
    await mount("/account/profile");
    expect(navigate).toHaveBeenCalledWith("/login?next=%2Faccount%2Fprofile", { replace: true });
  });

  it("never writes HTML, inline styles or storage", async () => {
    const set = vi.spyOn(Storage.prototype, "setItem");
    api.getProfile.mockResolvedValue({ ok: true, displayName: "<b>bold</b>" });
    await mount("/account/profile");
    expect(nameInput().value).toBe("<b>bold</b>");
    expect(root.querySelector("b, [style], script, iframe")).toBeNull();
    expect(set).not.toHaveBeenCalled();
  });
});

describe("privacy notice", () => {
  it("'Your account' says we keep a name the client adds, and that it can be changed or removed", () => {
    const text = JSON.stringify(PRIVACY);
    expect(text).toContain("If you add a name on Your profile, we keep it with your account so we can greet you.");
    expect(text).toContain("You can change or remove it at any time on Your profile.");
    expect(text).toContain("we do not show Google's name or picture anywhere");
  });
});
