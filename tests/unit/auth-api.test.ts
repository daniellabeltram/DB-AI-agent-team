// @vitest-environment happy-dom
// src/auth/api.ts and src/auth/client.ts (D-009 amendment A2, contract P1 items 3 and 4). Owner: supabase-auth-engineer (Jana).
// No network: the API tests inject a mock client; the canary at the end runs the real supabase-js 2.119.0 client with a
// mocked fetch. Synthetic data only (client@example.com, made-up tokens).
import {
  AuthApiError,
  AuthRetryableFetchError,
  AuthSessionMissingError,
  AuthWeakPasswordError,
  createClient,
} from "@supabase/supabase-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createAuthApi, MIN_PASSWORD_LENGTH, type AuthClientLike } from "../../src/auth/api";
import { AUTH_CLIENT_OPTIONS } from "../../src/auth/client";
import {
  EMAIL_CONFIRM_URL,
  PASSWORD_RESET_URL,
  SUPABASE_PUBLISHABLE_KEY,
  SUPABASE_URL,
} from "../../src/content/supabase-config";

const EMAIL = "client@example.com";
const OTHER_EMAIL = "new.client@example.com";
const PASSWORD = "correct horse battery"; // 21 characters
const USER = { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", email: EMAIL, aud: "authenticated" };
const SESSION = { access_token: "synthetic-access", refresh_token: "synthetic-refresh", token_type: "bearer", expires_in: 600, user: USER };
const TOKEN_HASH = "0123456789abcdef0123456789abcdef0123456789abcdef01234567"; // 56 hex characters, like Supabase's
const CONFIRM_URL = "https://photobooking-beltram.netlify.app/auth/confirm";
const RESET_URL = "https://photobooking-beltram.netlify.app/auth/reset-password";

const apiError = (status: number, code: string | undefined, message = "synthetic server message") =>
  new AuthApiError(message, status, code);
const offline = () => new AuthRetryableFetchError("Failed to fetch", 0);

type Mocked = { [K in keyof AuthClientLike["auth"]]: ReturnType<typeof vi.fn> };

function mockClient(over: Partial<Mocked> = {}): { client: AuthClientLike; auth: Mocked } {
  const auth: Mocked = {
    signUp: vi.fn(async () => ({ data: { user: USER, session: null }, error: null })),
    signInWithPassword: vi.fn(async () => ({ data: { user: USER, session: SESSION }, error: null })),
    signOut: vi.fn(async () => ({ error: null })),
    resend: vi.fn(async () => ({ data: { user: null, session: null }, error: null })),
    resetPasswordForEmail: vi.fn(async () => ({ data: {}, error: null })),
    verifyOtp: vi.fn(async () => ({ data: { user: USER, session: SESSION }, error: null })),
    updateUser: vi.fn(async () => ({ data: { user: USER }, error: null })),
    getSession: vi.fn(async () => ({ data: { session: null }, error: null })),
    ...over,
  };
  return { client: { auth } as unknown as AuthClientLike, auth };
}

const answers = (error: unknown, data: unknown = { user: null, session: null }) => vi.fn(async () => ({ data, error }));

let consoleSpies: ReturnType<typeof vi.spyOn>[] = [];
beforeEach(() => {
  consoleSpies = (["log", "info", "warn", "error", "debug"] as const).map((m) => vi.spyOn(console, m));
});
afterEach(() => {
  // Nothing in api.ts logs: emails, passwords and tokens never reach a console.
  for (const s of consoleSpies) expect(s).not.toHaveBeenCalled();
  vi.restoreAllMocks();
});

describe("redirect URLs (P1 item 4, the dashboard allow-list)", () => {
  it("are exactly the two allow-listed URLs on the main site", () => {
    expect(EMAIL_CONFIRM_URL).toBe(CONFIRM_URL);
    expect(PASSWORD_RESET_URL).toBe(RESET_URL);
  });
});

describe("signUp", () => {
  it("sends exactly the email, password and emailRedirectTo (no user metadata) and answers check_email", async () => {
    const { client, auth } = mockClient();
    const r = await createAuthApi(client).signUp(`  ${EMAIL} `, PASSWORD);
    expect(r).toEqual({ ok: true, next: "check_email" });
    expect(auth.signUp).toHaveBeenCalledTimes(1);
    expect(auth.signUp).toHaveBeenCalledWith({ email: EMAIL, password: PASSWORD, options: { emailRedirectTo: CONFIRM_URL } });
  });

  it("gives the same answer for a new email and every response that depends on an existing account", async () => {
    const cases: Array<[string, Partial<Mocked>]> = [
      ["new address", {}],
      ["existing confirmed (obfuscated user, Confirm email and phone on)", { signUp: answers(null, { user: { ...USER, id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb" }, session: null }) }],
      ["existing (user_already_exists, autoconfirm on)", { signUp: answers(apiError(422, "user_already_exists", "User already registered")) }],
      ["existing (email_exists)", { signUp: answers(apiError(422, "email_exists")) }],
      ["per-user email cool-down", { signUp: answers(apiError(429, "over_email_send_rate_limit")) }],
      ["default sender refuses the address", { signUp: answers(apiError(400, "email_address_not_authorized")) }],
      ["sending the email failed", { signUp: answers(apiError(500, "unexpected_failure", "Error sending confirmation email")) }],
    ];
    for (const [i, [, over]] of cases.entries()) {
      const { client } = mockClient(over);
      const r = await createAuthApi(client).signUp(i === 0 ? OTHER_EMAIL : EMAIL, PASSWORD);
      expect(r).toEqual({ ok: true, next: "check_email" });
    }
  });

  it("refuses a malformed email and a short password before any call", async () => {
    const { client, auth } = mockClient();
    const api = createAuthApi(client);
    for (const bad of ["", "client", "client@", "@example.com", "client@example", "a b@example.com", `${"a".repeat(250)}@example.com`]) {
      expect(await api.signUp(bad, PASSWORD)).toEqual({ ok: false, code: "invalid_email" });
    }
    expect(MIN_PASSWORD_LENGTH).toBe(12);
    expect(await api.signUp(EMAIL, "a".repeat(11))).toEqual({ ok: false, code: "password_too_short" });
    // Characters, not UTF-16 units: 11 emoji are 22 units but still too short.
    expect(await api.signUp(EMAIL, "\u{1F642}".repeat(11))).toEqual({ ok: false, code: "password_too_short" });
    expect(auth.signUp).not.toHaveBeenCalled();
    expect(await api.signUp(EMAIL, "a".repeat(12))).toEqual({ ok: true, next: "check_email" });
  });

  it("maps the account-independent server answers to their codes", async () => {
    const cases: Array<[unknown, string]> = [
      [apiError(422, "signup_disabled", "Signups not allowed for this instance"), "signups_closed"],
      [new AuthWeakPasswordError("Password is known to be weak", 422, ["pwned"]), "password_rejected"],
      [apiError(400, "email_address_invalid"), "invalid_email"],
      [apiError(429, "over_request_rate_limit"), "rate_limited"],
      [offline(), "unavailable"],
      [new AuthRetryableFetchError("Service Unavailable", 503), "unavailable"],
    ];
    for (const [error, code] of cases) {
      const { client } = mockClient({ signUp: answers(error) });
      expect(await createAuthApi(client).signUp(EMAIL, PASSWORD)).toEqual({ ok: false, code });
    }
    const { client } = mockClient({ signUp: vi.fn(async () => { throw new TypeError("Failed to fetch"); }) });
    expect(await createAuthApi(client).signUp(EMAIL, PASSWORD)).toEqual({ ok: false, code: "unavailable" });
  });
});

describe("signIn", () => {
  it("signs in with exactly the email and password and returns the user", async () => {
    const { client, auth } = mockClient();
    expect(await createAuthApi(client).signIn(` ${EMAIL}`, PASSWORD)).toEqual({ ok: true, user: { id: USER.id, email: EMAIL } });
    expect(auth.signInWithPassword).toHaveBeenCalledWith({ email: EMAIL, password: PASSWORD });
  });

  it("answers bad_credentials for every credential failure, without the server's words", async () => {
    const failures = [
      apiError(400, "invalid_credentials", "Invalid login credentials"), // wrong password AND no such account (token.go)
      apiError(400, undefined, "Invalid login credentials"),
      apiError(400, "user_banned"),
      apiError(422, "validation_failed"),
      apiError(500, "unexpected_failure"),
    ];
    for (const error of failures) {
      const { client } = mockClient({ signInWithPassword: answers(error) });
      const r = await createAuthApi(client).signIn(EMAIL, PASSWORD);
      expect(r).toEqual({ ok: false, code: "bad_credentials" });
      expect(JSON.stringify(r)).not.toMatch(/Invalid login|synthetic server message/);
    }
    const noSession = mockClient({ signInWithPassword: answers(null, { user: USER, session: null }) });
    expect(await createAuthApi(noSession.client).signIn(EMAIL, PASSWORD)).toEqual({ ok: false, code: "bad_credentials" });
  });

  it("does not call Supabase for an empty field", async () => {
    const { client, auth } = mockClient();
    expect(await createAuthApi(client).signIn("  ", PASSWORD)).toEqual({ ok: false, code: "bad_credentials" });
    expect(await createAuthApi(client).signIn(EMAIL, "")).toEqual({ ok: false, code: "bad_credentials" });
    expect(auth.signInWithPassword).not.toHaveBeenCalled();
  });

  it("keeps email_not_confirmed (AL-3b), rate_limited and unavailable apart", async () => {
    const cases: Array<[unknown, string]> = [
      [apiError(400, "email_not_confirmed", "Email not confirmed"), "email_not_confirmed"],
      [apiError(429, "over_request_rate_limit"), "rate_limited"],
      [apiError(429, undefined), "rate_limited"],
      [offline(), "unavailable"],
      [new AuthRetryableFetchError("Gateway Timeout", 504), "unavailable"],
    ];
    for (const [error, code] of cases) {
      const { client } = mockClient({ signInWithPassword: answers(error) });
      expect(await createAuthApi(client).signIn(EMAIL, PASSWORD)).toEqual({ ok: false, code });
    }
  });
});

describe("signOut", () => {
  it("signs out with scope local only, once", async () => {
    const { client, auth } = mockClient();
    expect(await createAuthApi(client).signOut()).toEqual({ ok: true });
    expect(auth.signOut).toHaveBeenCalledTimes(1);
    expect(auth.signOut).toHaveBeenCalledWith({ scope: "local" });
  });

  it("is still signed out on this device when the revoke request fails offline", async () => {
    const { client } = mockClient({ signOut: vi.fn(async () => ({ error: offline() })) });
    expect(await createAuthApi(client).signOut()).toEqual({ ok: true });
  });

  it("reports unavailable if a session is somehow still there", async () => {
    const { client } = mockClient({
      signOut: vi.fn(async () => { throw new Error("subscriber threw"); }),
      getSession: vi.fn(async () => ({ data: { session: SESSION }, error: null })),
    });
    expect(await createAuthApi(client).signOut()).toEqual({ ok: false, code: "unavailable" });
  });
});

describe("resendConfirmation", () => {
  it("resends exactly type signup, the email and the confirm emailRedirectTo", async () => {
    const { client, auth } = mockClient();
    expect(await createAuthApi(client).resendConfirmation(` ${EMAIL} `)).toEqual({ ok: true, next: "check_email" });
    expect(auth.resend).toHaveBeenCalledTimes(1);
    expect(auth.resend).toHaveBeenCalledWith({ type: "signup", email: EMAIL, options: { emailRedirectTo: CONFIRM_URL } });
  });

  it("gives the same answer for an unknown, a confirmed and an unconfirmed address", async () => {
    const none = { data: { user: null, session: null } };
    const cases: Array<[string, Partial<Mocked>]> = [
      ["no such account (the server answers 200 {})", { resend: answers(null, none.data) }],
      ["already confirmed (200 {})", { resend: answers(null, none.data) }],
      ["unconfirmed, email sent", {}],
      ["sending failed for an existing account", { resend: answers(apiError(500, "unexpected_failure", "Error sending confirmation email")) }],
      ["per-user cool-down", { resend: answers(apiError(429, "over_email_send_rate_limit")) }],
      ["default sender refuses the address", { resend: answers(apiError(400, "email_address_not_authorized")) }],
      ["already exists wording", { resend: answers(apiError(422, "user_already_exists")) }],
    ];
    for (const [i, [, over]] of cases.entries()) {
      const { client } = mockClient(over);
      expect(await createAuthApi(client).resendConfirmation(i === 0 ? OTHER_EMAIL : EMAIL)).toEqual({ ok: true, next: "check_email" });
    }
  });

  it("maps input, rate limit and outage, and refuses a malformed email before any call", async () => {
    const { client, auth } = mockClient();
    for (const bad of ["", "client@", "client@example"]) {
      expect(await createAuthApi(client).resendConfirmation(bad)).toEqual({ ok: false, code: "invalid_email" });
    }
    expect(auth.resend).not.toHaveBeenCalled();
    const cases: Array<[unknown, string]> = [
      [apiError(400, "email_address_invalid"), "invalid_email"],
      [apiError(400, "validation_failed"), "invalid_email"],
      [apiError(429, "over_request_rate_limit"), "rate_limited"],
      [offline(), "unavailable"],
      [new AuthRetryableFetchError("Bad Gateway", 502), "unavailable"],
    ];
    for (const [error, code] of cases) {
      const m = mockClient({ resend: answers(error) });
      expect(await createAuthApi(m.client).resendConfirmation(EMAIL)).toEqual({ ok: false, code });
    }
    const thrown = mockClient({ resend: vi.fn(async () => { throw new TypeError("Failed to fetch"); }) });
    expect(await createAuthApi(thrown.client).resendConfirmation(EMAIL)).toEqual({ ok: false, code: "unavailable" });
  });
});

describe("requestPasswordReset", () => {
  it("sends exactly the email and the reset redirectTo", async () => {
    const { client, auth } = mockClient();
    expect(await createAuthApi(client).requestPasswordReset(EMAIL)).toEqual({ ok: true, next: "check_email" });
    expect(auth.resetPasswordForEmail).toHaveBeenCalledTimes(1);
    expect(auth.resetPasswordForEmail).toHaveBeenCalledWith(EMAIL, { redirectTo: RESET_URL });
  });

  it("gives the same answer whether or not the account exists", async () => {
    const cases: Array<[string, Partial<Mocked>]> = [
      ["no such account (the server answers 200 {})", { resetPasswordForEmail: answers(null, {}) }],
      ["existing account", { resetPasswordForEmail: answers(null, {}) }],
      ["sending failed for an existing account", { resetPasswordForEmail: answers(apiError(500, "unexpected_failure", "Error sending recovery email")) }],
      ["per-user cool-down", { resetPasswordForEmail: answers(apiError(429, "over_email_send_rate_limit")) }],
      ["default sender refuses the address", { resetPasswordForEmail: answers(apiError(400, "email_address_not_authorized")) }],
    ];
    for (const [, over] of cases) {
      const { client } = mockClient(over);
      expect(await createAuthApi(client).requestPasswordReset(OTHER_EMAIL)).toEqual({ ok: true, next: "check_email" });
    }
  });

  it("maps input, rate limit and outage", async () => {
    const { client, auth } = mockClient();
    expect(await createAuthApi(client).requestPasswordReset("client@")).toEqual({ ok: false, code: "invalid_email" });
    expect(auth.resetPasswordForEmail).not.toHaveBeenCalled();
    const cases: Array<[unknown, string]> = [
      [apiError(400, "email_address_invalid"), "invalid_email"],
      [apiError(429, "over_request_rate_limit"), "rate_limited"],
      [offline(), "unavailable"],
    ];
    for (const [error, code] of cases) {
      const m = mockClient({ resetPasswordForEmail: answers(error) });
      expect(await createAuthApi(m.client).requestPasswordReset(EMAIL)).toEqual({ ok: false, code });
    }
  });
});

describe("verifyEmailLink", () => {
  it("creating the API makes no call (verification runs only when a page calls it, on a tap)", () => {
    const { client, auth } = mockClient();
    createAuthApi(client);
    for (const fn of Object.values(auth)) expect(fn).not.toHaveBeenCalled();
  });

  it.each(["email", "recovery"] as const)("verifies type %s with exactly the given token_hash and nothing else", async (type) => {
    const { client, auth } = mockClient();
    expect(await createAuthApi(client).verifyEmailLink(TOKEN_HASH, type)).toEqual({ ok: true, user: { id: USER.id, email: EMAIL } });
    expect(auth.verifyOtp).toHaveBeenCalledTimes(1);
    expect(auth.verifyOtp).toHaveBeenCalledWith({ token_hash: TOKEN_HASH, type });
    expect(auth.getSession).not.toHaveBeenCalled();
  });

  it("accepts a pkce_ prefixed hash", async () => {
    const { client, auth } = mockClient();
    expect((await createAuthApi(client).verifyEmailLink(`pkce_${TOKEN_HASH}`, "email")).ok).toBe(true);
    expect(auth.verifyOtp).toHaveBeenCalledWith({ token_hash: `pkce_${TOKEN_HASH}`, type: "email" });
  });

  it("refuses a malformed hash or type without calling Supabase", async () => {
    const { client, auth } = mockClient();
    const api = createAuthApi(client);
    for (const bad of ["", "short", `${TOKEN_HASH}&type=recovery`, `${TOKEN_HASH} `, "a".repeat(513), "../../x", "%30%31%32%33%34%35%36%37"]) {
      expect(await api.verifyEmailLink(bad, "email")).toEqual({ ok: false, code: "link_invalid" });
    }
    expect(await api.verifyEmailLink(TOKEN_HASH, "magiclink" as never)).toEqual({ ok: false, code: "link_invalid" });
    expect(auth.verifyOtp).not.toHaveBeenCalled();
  });

  it("maps expired or used links, rate limits and outages", async () => {
    const cases: Array<[unknown, string]> = [
      [apiError(403, "otp_expired", "Email link is invalid or has expired"), "link_invalid"],
      [apiError(400, "validation_failed"), "link_invalid"],
      [apiError(429, "over_request_rate_limit"), "rate_limited"],
      [offline(), "unavailable"],
    ];
    for (const [error, code] of cases) {
      const { client } = mockClient({ verifyOtp: answers(error) });
      expect(await createAuthApi(client).verifyEmailLink(TOKEN_HASH, "email")).toEqual({ ok: false, code });
    }
    const noSession = mockClient({ verifyOtp: answers(null, { user: USER, session: null }) });
    expect(await createAuthApi(noSession.client).verifyEmailLink(TOKEN_HASH, "recovery")).toEqual({ ok: false, code: "link_invalid" });
  });
});

describe("setNewPassword", () => {
  it("updates exactly the password", async () => {
    const { client, auth } = mockClient();
    expect(await createAuthApi(client).setNewPassword(PASSWORD)).toEqual({ ok: true, user: { id: USER.id, email: EMAIL } });
    expect(auth.updateUser).toHaveBeenCalledWith({ password: PASSWORD });
  });

  it("refuses a short password before any call", async () => {
    const { client, auth } = mockClient();
    expect(await createAuthApi(client).setNewPassword("a".repeat(11))).toEqual({ ok: false, code: "password_too_short" });
    expect(auth.updateUser).not.toHaveBeenCalled();
  });

  it("maps a missing session, a rejected password, rate limits and outages", async () => {
    const cases: Array<[unknown, string]> = [
      [new AuthSessionMissingError(), "no_session"],
      [apiError(403, "session_not_found"), "no_session"],
      [apiError(401, undefined), "no_session"],
      [new AuthWeakPasswordError("Password is known to be weak", 422, ["pwned"]), "password_rejected"],
      [apiError(422, "same_password"), "password_rejected"],
      [apiError(429, "over_request_rate_limit"), "rate_limited"],
      [offline(), "unavailable"],
    ];
    for (const [error, code] of cases) {
      const { client } = mockClient({ updateUser: answers(error, { user: null }) });
      expect(await createAuthApi(client).setNewPassword(PASSWORD)).toEqual({ ok: false, code });
    }
  });
});

describe("currentUser", () => {
  it("returns the memory session's id and email, or null", async () => {
    const signedIn = mockClient({ getSession: vi.fn(async () => ({ data: { session: SESSION }, error: null })) });
    expect(await createAuthApi(signedIn.client).currentUser()).toEqual({ id: USER.id, email: EMAIL });
    expect(await createAuthApi(mockClient().client).currentUser()).toBeNull();
    const failing = mockClient({ getSession: vi.fn(async () => ({ data: { session: null }, error: offline() })) });
    expect(await createAuthApi(failing.client).currentUser()).toBeNull();
    const throwing = mockClient({ getSession: vi.fn(async () => { throw new Error("boom"); }) });
    expect(await createAuthApi(throwing.client).currentUser()).toBeNull();
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// Canary for the pinned library (P1 item 3): the real supabase-js 2.119.0 client, in a browser-like environment, with a
// mocked fetch. Proves the facts client.ts relies on, with negative controls so the test can fail.

describe("client.ts options against supabase-js 2.119.0 (memory only, no broadcast)", () => {
  it("pins the P1 options", () => {
    expect(AUTH_CLIENT_OPTIONS).toEqual({
      auth: { persistSession: false, autoRefreshToken: true, detectSessionInUrl: false, flowType: "pkce" },
    });
  });

  it("signs in without writing to localStorage or sessionStorage and without a BroadcastChannel", async () => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    const posted: unknown[] = [];
    const origPost = BroadcastChannel.prototype.postMessage;
    BroadcastChannel.prototype.postMessage = function (m: unknown) {
      posted.push(m);
    };
    const calls: string[] = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      calls.push(url);
      if (url.startsWith(`${SUPABASE_URL}/auth/v1/token?grant_type=password`)) {
        return new Response(JSON.stringify({ ...SESSION, expires_at: Math.floor(Date.now() / 1000) + 600 }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      return new Response(JSON.stringify({}), { status: 200, headers: { "content-type": "application/json" } });
    });
    try {
      const client = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, { ...AUTH_CLIENT_OPTIONS, global: { fetch: fetchMock } });
      expect((client.auth as unknown as { broadcastChannel: unknown }).broadcastChannel).toBeNull();
      const api = createAuthApi(client);
      expect(await api.signIn(EMAIL, PASSWORD)).toEqual({ ok: true, user: { id: USER.id, email: EMAIL } });
      expect(await api.currentUser()).toEqual({ id: USER.id, email: EMAIL });
      expect(window.localStorage.length).toBe(0);
      expect(window.sessionStorage.length).toBe(0);
      expect(posted).toEqual([]);
      expect(await api.signOut()).toEqual({ ok: true });
      expect(await api.currentUser()).toBeNull();
      expect(calls.every((u) => u.startsWith(`${SUPABASE_URL}/auth/v1/`))).toBe(true);
      const logout = calls.find((u) => u.includes("/logout"));
      expect(logout).toBe(`${SUPABASE_URL}/auth/v1/logout?scope=local`);
      await client.auth.stopAutoRefresh();

      // Negative control: the library default (persistSession true) does store the session and opens the channel.
      const persistent = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
        auth: { ...AUTH_CLIENT_OPTIONS.auth, persistSession: true, storageKey: "canary-negative-control" },
        global: { fetch: fetchMock },
      });
      const channel = (persistent.auth as unknown as { broadcastChannel: BroadcastChannel | null }).broadcastChannel;
      expect(channel).not.toBeNull();
      await createAuthApi(persistent).signIn(EMAIL, PASSWORD);
      expect(window.localStorage.length).toBeGreaterThan(0);
      expect(posted.length).toBeGreaterThan(0);
      await persistent.auth.stopAutoRefresh();
      channel?.close();
    } finally {
      BroadcastChannel.prototype.postMessage = origPost;
      window.localStorage.clear();
      window.sessionStorage.clear();
    }
  });
});
