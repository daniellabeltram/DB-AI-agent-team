// Phase 1 client accounts (docs/plans/v2-phase1-client-accounts.md): /login, /signup, /account, /auth/confirm, /auth/reset-password.
//
// No live network. The one Supabase project host is route-mocked with a small stateful fake of the Auth REST API; every other
// non-local request is aborted and recorded, and any Supabase request the fake does not know fails the test (see the `sb`
// fixture). The real CSP from netlify.toml is applied by ./helpers (connect-src names that one host), so a blocked call or an
// inline style fails the test. Only synthetic people and obviously fake tokens are used.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { expect, type BrowserContext, type Page } from "@playwright/test";
import { AUTH_COPY } from "../../src/auth/copy";
import { AUTH_REDIRECT_ORIGIN, SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "../../src/content/supabase-config";
import { addDays, expectNoAxeViolations, floridaToday, mockForecast, test as base } from "./helpers";

const ORIGIN = "http://localhost:4173";
const CONFIRM_URL = "https://photobooking-beltram.netlify.app/auth/confirm";
const RESET_URL = "https://photobooking-beltram.netlify.app/auth/reset-password";

const ACCESS = "tess-access-token-0001";
const REFRESH = "tess-refresh-token-0002";
// Continue with Google. setSession() decodes the access token, so it must be JWT-shaped with a future exp; it is unsigned and
// obviously fake (nothing here verifies a signature).
const b64u = (o: unknown): string => Buffer.from(JSON.stringify(o)).toString("base64url");
const GOOGLE_ACCESS = `${b64u({ alg: "none", typ: "JWT" })}.${b64u({ sub: "00000000-0000-4000-8000-000000000002", role: "authenticated", exp: Math.floor(Date.now() / 1000) + 3600 })}.${Buffer.from("tess-unsigned-signature-0000000").toString("base64url")}`;
const GOOGLE_REFRESH = "tess-google-refresh-0003";
const GOOGLE_EMAIL = "google.client@example.com";
const AUTH_CODE = "11111111-2222-4333-8444-555555555555";
const VERIFIER = "tess-verifier-".padEnd(43, "x"); // 43 characters, the RFC 7636 shape
const CALLBACK_URL = `${AUTH_REDIRECT_ORIGIN}/auth/callback`;
const PKCE_KEY = "pb-pkce-public";

const HASH_OK = "0123456789abcdef0123456789abcdef";
const HASH_RESET = "fedcba9876543210fedcba9876543210";
const HASH_EXPIRED = "expiredexpiredexpired000000000000";

const EMAIL = "new.client+shoot@example.com";
const KNOWN = "known.client@example.com";
const PASSWORD = "correct horse battery 42";
const NEW_PASSWORD = "a brand new passphrase 99";
const LONG_EMAIL = "a.very.long.synthetic.address.for.layout.testing@a-long-subdomain.example.org";

/* --------------------------------- Supabase fake -------------------------------- */

interface Call {
  method: string;
  path: string;
  query: URLSearchParams;
  body: Record<string, unknown>;
  headers: Record<string, string>;
}
interface Reply {
  status: number;
  json?: unknown;
}
interface UserRec {
  password: string;
  confirmed: boolean;
}
interface Sb {
  calls: Call[];
  /** Supabase requests the fake has no answer for. Any entry fails the test. */
  unrouted: string[];
  /** Requests to any other non-local host (aborted). Any entry fails the test. */
  external: string[];
  users: Map<string, UserRec>;
  /** "obfuscated": 200 fake user (confirmation on); "exists": 422 user_already_exists (the other dashboard setting). */
  signupForExisting: "obfuscated" | "exists";
  /** The signed-in user's public.profiles.display_name (one row, reset for every test). */
  profileName: string | null;
  /** true: every /rest/v1/profiles call answers 503 (Supabase down, or 0003 not applied yet). */
  profilesDown: boolean;
  /** Calls whose path ends with `suffix`. */
  to(suffix: string): Call[];
}

const apiError = (status: number, code: string, msg: string): Reply => ({ status, json: { code: status, error_code: code, msg } });
const userJson = (email: string) => ({
  id: "00000000-0000-4000-8000-000000000001",
  aud: "authenticated",
  role: "authenticated",
  email,
  email_confirmed_at: "2026-12-02T12:00:00Z",
  phone: "",
  app_metadata: { provider: "email", providers: ["email"] },
  user_metadata: {},
  identities: [],
  created_at: "2026-12-02T12:00:00Z",
  updated_at: "2026-12-02T12:00:00Z",
});
const sessionJson = (email: string) => ({
  access_token: ACCESS,
  token_type: "bearer",
  expires_in: 3600,
  expires_at: Math.floor(Date.now() / 1000) + 3600,
  refresh_token: REFRESH,
  user: userJson(email),
});

/** The email a link belongs to (the fake does not decode hashes: one synthetic user per flow). */
function reply(sb: Sb, c: Call): Reply | null {
  const email = typeof c.body["email"] === "string" ? c.body["email"].trim().toLowerCase() : "";
  switch (`${c.method} ${c.path}`) {
    case "POST /auth/v1/signup": {
      if (sb.users.has(email) && sb.signupForExisting === "exists") return apiError(422, "user_already_exists", "User already registered");
      if (!sb.users.has(email)) sb.users.set(email, { password: String(c.body["password"] ?? ""), confirmed: false });
      return { status: 200, json: { ...userJson(email), email_confirmed_at: undefined, confirmation_sent_at: "2026-12-02T12:00:00Z" } };
    }
    case "POST /auth/v1/token": {
      if (c.query.get("grant_type") === "pkce") {
        if (c.body["auth_code"] !== AUTH_CODE || c.body["code_verifier"] !== VERIFIER) return apiError(400, "validation_failed", "bad code");
        return { status: 200, json: { ...sessionJson(GOOGLE_EMAIL), access_token: GOOGLE_ACCESS, refresh_token: GOOGLE_REFRESH } };
      }
      if (c.query.get("grant_type") !== "password") return null;
      const u = sb.users.get(email);
      if (!u || u.password !== c.body["password"]) return apiError(400, "invalid_credentials", "Invalid login credentials");
      if (!u.confirmed) return apiError(400, "email_not_confirmed", "Email not confirmed");
      return { status: 200, json: sessionJson(email) };
    }
    case "POST /auth/v1/resend":
    case "POST /auth/v1/recover":
      return { status: 200, json: {} };
    case "POST /auth/v1/verify": {
      const hash = c.body["token_hash"];
      if (hash === HASH_EXPIRED) return apiError(403, "otp_expired", "Email link is invalid or has expired");
      if (typeof hash !== "string") return apiError(400, "validation_failed", "bad");
      return { status: 200, json: sessionJson(hash === HASH_RESET ? KNOWN : EMAIL) };
    }
    case "GET /auth/v1/user":
      if (c.headers["authorization"] !== `Bearer ${GOOGLE_ACCESS}`) return apiError(401, "bad_jwt", "bad token");
      return { status: 200, json: userJson(GOOGLE_EMAIL) };
    case "PUT /auth/v1/user":
      if (c.headers["authorization"] !== `Bearer ${ACCESS}`) return apiError(401, "no_authorization", "This endpoint requires a Bearer token");
      return { status: 200, json: userJson(KNOWN) };
    case "POST /auth/v1/logout":
      return { status: 204 };
    // Profile name (supabase/migrations/0003_profile_display_name.sql): the signed-in user's own row, read and written
    // with the session's access token. No name until a test sets one.
    case "GET /rest/v1/profiles":
      if (sb.profilesDown) return { status: 503, json: { message: "down" } };
      if (c.query.get("select") !== "display_name" || !/^eq\.[0-9a-f-]{36}$/.test(c.query.get("id") ?? "")) return null;
      if (![`Bearer ${ACCESS}`, `Bearer ${GOOGLE_ACCESS}`].includes(c.headers["authorization"] ?? "")) return { status: 401, json: { code: "PGRST301", message: "JWT invalid" } };
      return { status: 200, json: [{ display_name: sb.profileName }] };
    case "PATCH /rest/v1/profiles": {
      if (sb.profilesDown) return { status: 503, json: { message: "down" } };
      if (c.headers["authorization"] !== `Bearer ${ACCESS}`) return { status: 401, json: { code: "PGRST301", message: "JWT invalid" } };
      if (Object.keys(c.body).join(",") !== "display_name") return { status: 403, json: { code: "42501", message: "permission denied" } };
      sb.profileName = c.body["display_name"] as string | null;
      return { status: 200, json: [{ display_name: sb.profileName }] };
    }
    default:
      return null;
  }
}

const CORS = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*", "cache-control": "no-store" };

async function mockSupabase(context: BrowserContext): Promise<Sb> {
  const sb: Sb = {
    calls: [],
    unrouted: [],
    external: [],
    users: new Map([[KNOWN, { password: PASSWORD, confirmed: true }]]),
    signupForExisting: "obfuscated",
    profileName: null,
    profilesDown: false,
    to: (suffix) => sb.calls.filter((c) => c.path.endsWith(suffix)),
  };
  // Registered first, so it runs last: anything that is neither local nor the one Supabase host is refused and recorded.
  await context.route(
    (url) => url.origin !== ORIGIN && url.origin !== SUPABASE_URL && url.protocol.startsWith("http"),
    (route) => {
      sb.external.push(`${route.request().method()} ${route.request().url()}`);
      return route.abort("blockedbyclient");
    },
  );
  await context.route(`${SUPABASE_URL}/**`, async (route) => {
    const req = route.request();
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: CORS });
    const url = new URL(req.url());
    let body: Record<string, unknown> = {};
    try {
      body = req.postData() ? (JSON.parse(req.postData() ?? "{}") as Record<string, unknown>) : {};
    } catch {
      body = {};
    }
    const call: Call = { method: req.method(), path: url.pathname, query: url.searchParams, body, headers: req.headers() };
    sb.calls.push(call);
    const r = reply(sb, call);
    if (!r) {
      sb.unrouted.push(`${call.method} ${call.path}${url.search}`);
      return route.fulfill({ status: 500, headers: CORS, json: { msg: "unrouted in test" } });
    }
    return r.json === undefined ? route.fulfill({ status: r.status, headers: CORS }) : route.fulfill({ status: r.status, headers: CORS, json: r.json });
  });
  return sb;
}

/** Every test gets the fake, and fails at the end if it was asked something it does not know or anything left the machine. */
const test = base.extend<{ sb: Sb }>({
  // auto: even a test that never names `sb` gets the mock, so no test can reach the real network.
  sb: [
    async ({ context }, use) => {
      const sb = await mockSupabase(context);
      await use(sb);
      expect(sb.unrouted, "Supabase requests with no mock").toEqual([]);
      expect(sb.external, "requests to hosts other than the app and the one Supabase project").toEqual([]);
    },
    { auto: true },
  ],
});
test.use({ serviceWorkers: "block" });
/** Like helpers.known, but built on this file's `test` so the Supabase mock stays on when E2E_RUN_FIXME=1 runs them for real. */
const known: typeof test.fixme = process.env["E2E_RUN_FIXME"] ? (test as unknown as typeof test.fixme) : test.fixme;

/* ----------------------------------- helpers ---------------------------------- */

const h1 = (page: Page, name: string | RegExp) => page.getByRole("heading", { level: 1, name });
const emailBox = (page: Page) => page.getByRole("textbox", { name: /^Email/ });
const pw = (page: Page, label = "Password") => page.getByLabel(label, { exact: true });

async function signIn(page: Page, email = KNOWN, password = PASSWORD): Promise<void> {
  await emailBox(page).fill(email);
  await pw(page).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
}

/** Full load of /login, then the form: the memory session lives only until the next full load. */
async function openLogin(page: Page, query = ""): Promise<void> {
  await page.goto(`/login${query}`);
  await expect(h1(page, "Sign in")).toBeVisible();
}

async function signedInAtAccount(page: Page): Promise<void> {
  await openLogin(page);
  await signIn(page);
  await expect(h1(page, /^Hello\b/)).toBeVisible();
}

const tooLongText = (): string => AUTH_COPY.errors.nameTooLong.replace("{maxLength}", "50");

/** Signed in, then client-side to /account/profile through the "Add your name" card (the memory session survives only that way). */
async function openProfile(page: Page): Promise<void> {
  await signedInAtAccount(page);
  await page.getByRole("link", { name: AUTH_COPY.account.namePromptLink }).click();
  await expect(h1(page, AUTH_COPY.profile.title)).toBeVisible();
  expect(new URL(page.url()).pathname).toBe("/account/profile");
}

/** The fake's profile calls, in order, as "METHOD /path". */
const profileCalls = (sb: Sb) => sb.calls.filter((c) => c.path === "/rest/v1/profiles");

/** What the page shows, with the typed email replaced, so two screens can be compared. */
async function screenText(page: Page, email: string): Promise<string> {
  return (await page.locator("main").innerText()).split(email).join("{email}");
}

async function text200(page: Page): Promise<void> {
  await page.evaluate(() => {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync("html { font-size: 200% !important; }");
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  });
}

async function overflow(page: Page): Promise<string | null> {
  return page.evaluate(() => {
    const w = document.documentElement.clientWidth;
    const sw = document.documentElement.scrollWidth;
    if (sw <= w) return null;
    const wide = [...document.querySelectorAll<HTMLElement>("body *")]
      .filter((el) => el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 0 && getComputedStyle(el).overflowX === "visible")
      .slice(0, 4)
      .map((el) => `${el.tagName.toLowerCase()}.${String(el.className).split(" ")[0]} sw=${el.scrollWidth} cw=${el.clientWidth}`);
    return `scrollWidth ${sw} > clientWidth ${w}; wide: ${wide.join(", ")}`;
  });
}

/** Everything the page could keep a token in: Web Storage (keys and values), cookies, IndexedDB database names. */
async function storageDump(page: Page): Promise<string> {
  return page.evaluate(async () => {
    const out: string[] = [];
    for (const [name, s] of [["local", localStorage], ["session", sessionStorage]] as const) {
      for (let i = 0; i < s.length; i++) {
        const k = s.key(i) ?? "";
        out.push(`${name}:${k}=${s.getItem(k) ?? ""}`);
      }
    }
    out.push(`cookie:${document.cookie}`);
    const dbs = typeof indexedDB.databases === "function" ? await indexedDB.databases() : [];
    for (const d of dbs) out.push(`idb:${d.name ?? ""}`);
    return out.join("\n");
  });
}

/* ------------------------------------ sign-up ---------------------------------- */

test.describe("sign-up", () => {
  async function signUp(page: Page, email: string): Promise<void> {
    await page.goto("/signup");
    await expect(h1(page, "Create your account")).toBeVisible();
    await emailBox(page).fill(email);
    await pw(page).fill(PASSWORD);
    await page.getByRole("button", { name: "Create account", exact: true }).click();
    await expect(h1(page, "Check your email")).toBeFocused();
  }

  for (const style of ["obfuscated", "exists"] as const) {
    test(`'check your email' is identical for a new and an existing address (server answers ${style})`, async ({ page, sb }) => {
      sb.signupForExisting = style;
      await signUp(page, EMAIL);
      const fresh = await screenText(page, EMAIL);
      await signUp(page, KNOWN); // an account that already exists
      const existing = await screenText(page, KNOWN);
      expect(existing).toBe(fresh);
      expect(fresh).toContain("If this email can be used, we sent a link");
      expect(fresh).not.toMatch(/\bexists\b|registered|already (?:have|has|registered)\b.*(?:this|that) email/i); // "you may already have an account" is generic copy shown to every address
      // The email link goes to our /auth/confirm, with a PKCE challenge, and no metadata is sent.
      const first = sb.to("/signup")[0];
      expect(first?.query.get("redirect_to")).toBe(CONFIRM_URL);
      expect(first?.body["code_challenge_method"]).toBe("s256");
      expect(first?.headers["apikey"]).toBe(SUPABASE_PUBLISHABLE_KEY);
      expect(sb.calls.every((c) => c.path.startsWith("/auth/v1/"))).toBe(true);
    });
  }

  test("a short or empty field is refused on the page: summary with focus, no request", async ({ page, sb }) => {
    await page.goto("/signup");
    await page.getByRole("button", { name: "Create account", exact: true }).click();
    const summary = page.getByRole("group").filter({ hasText: "Please fix" });
    await expect(summary).toBeFocused();
    await emailBox(page).fill("not-an-email");
    await pw(page).fill("short");
    await page.getByRole("button", { name: "Create account", exact: true }).click();
    await expect(summary).toContainText("Your password needs at least 12 characters.");
    await expect(emailBox(page)).toHaveAttribute("aria-invalid", "true");
    expect(sb.calls).toEqual([]);
  });

  test("Use a different email returns to the form with the email kept out of the URL", async ({ page }) => {
    await page.goto("/signup");
    await emailBox(page).fill(EMAIL);
    await pw(page).fill(PASSWORD);
    await page.getByRole("button", { name: "Create account", exact: true }).click();
    await expect(h1(page, "Check your email")).toBeVisible();
    expect(page.url()).toBe(`${ORIGIN}/signup`);
    await page.getByRole("link", { name: "Use a different email" }).click();
    await expect(h1(page, "Create your account")).toBeVisible();
  });
});

/* ----------------------------------- sign-in ----------------------------------- */

test.describe("sign-in", () => {
  test("success goes to /account and shows the email; the password never leaves the one request", async ({ page, sb }) => {
    await openLogin(page);
    await signIn(page);
    await expect(h1(page, /^Hello\b/)).toBeVisible();
    expect(new URL(page.url()).pathname + new URL(page.url()).search).toBe("/account");
    await expect(page.locator("main")).toContainText(`Signed in as ${KNOWN}`);
    await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Book a session" })).toHaveAttribute("href", "/book");
    // No role, id or console link on the account page (AX-2).
    await expect(page.locator("main")).not.toContainText(/super_admin|console|00000000-0000/i);
    await expect(page.locator("a[href^='/console']")).toHaveCount(0);
    const grant = sb.to("/token");
    expect(grant).toHaveLength(1);
    expect(grant[0]?.query.get("grant_type")).toBe("password");
    expect(grant[0]?.headers["apikey"]).toBe(SUPABASE_PUBLISHABLE_KEY);
    expect(decodeURIComponent(page.url())).not.toContain("battery");
  });

  test("wrong password and unknown email get the same generic message and the same controls", async ({ page }) => {
    await openLogin(page);
    await signIn(page, KNOWN, "definitely the wrong one");
    const alert = page.getByRole("alert");
    await expect(alert).toContainText(AUTH_COPY.errors.badCredentials);
    await expect(alert).toBeFocused();
    const wrong = await alert.innerText();
    await expect(emailBox(page)).toHaveValue(KNOWN);
    await expect(h1(page, "Sign in")).toBeVisible();

    await openLogin(page);
    await signIn(page, "nobody.here@example.com", "whatever you like");
    await expect(page.getByRole("alert")).toContainText(AUTH_COPY.errors.badCredentials);
    expect(await page.getByRole("alert").innerText()).toBe(wrong);
    expect(wrong).not.toMatch(/no account|not found|unknown|wrong password|incorrect password/i);
  });

  test("email_not_confirmed offers the resend, and the resend says 'we sent a new link'", async ({ page, sb }) => {
    sb.users.set("unconfirmed@example.com", { password: PASSWORD, confirmed: false });
    await openLogin(page);
    await signIn(page, "unconfirmed@example.com");
    const alert = page.getByRole("alert");
    await expect(alert).toContainText(AUTH_COPY.errors.emailNotConfirmed);
    const resend = page.getByRole("button", { name: "Send the confirmation email again" });
    await resend.click();
    await expect(page.getByRole("status").filter({ hasText: AUTH_COPY.checkEmail.resent })).toBeVisible();
    const call = sb.to("/resend")[0];
    expect(call?.body["type"]).toBe("signup");
    expect(call?.body["email"]).toBe("unconfirmed@example.com");
    expect(call?.query.get("redirect_to") ?? (call?.body["email_redirect_to"] as string | undefined)).toBe(CONFIRM_URL);
  });

  test("an empty form is refused on the page with no request", async ({ page, sb }) => {
    await openLogin(page);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page.getByRole("group").filter({ hasText: "Please fix 2 things" })).toBeFocused();
    expect(sb.calls).toEqual([]);
  });

  test("the password field can be shown, pasted into and is not autocomplete=off", async ({ page }) => {
    await openLogin(page);
    await expect(pw(page)).toHaveAttribute("autocomplete", "current-password");
    await expect(emailBox(page)).toHaveAttribute("autocomplete", "username");
    await pw(page).fill("secret value 123");
    const toggle = page.getByRole("button", { name: "Show password" });
    await toggle.click();
    await expect(pw(page)).toHaveAttribute("type", "text");
    await expect(page.getByRole("button", { name: "Hide password" })).toHaveAttribute("aria-pressed", "true");
  });
});

/* ------------------------------- Continue with Google -------------------------- */

const googleBtn = (page: Page) => page.getByRole("button", { name: "Continue with Google", exact: true });
const FALLBACK_TITLE = "We couldn't sign you in with Google";

/** Put a pending sign-in in THIS tab's sessionStorage (from a same-origin page, so the callback load sees it). */
async function seedPkce(page: Page, ageMs = 1000): Promise<void> {
  await page.goto("/privacy");
  await page.evaluate(([key, verifier, age]) => {
    sessionStorage.setItem(key as string, JSON.stringify({ verifier, createdAt: Date.now() - (age as number), next: null }));
  }, [PKCE_KEY, VERIFIER, ageMs]);
}

async function webStorageEmpty(page: Page): Promise<void> {
  const counts = await page.evaluate(() => ({ local: localStorage.length, session: sessionStorage.length }));
  expect(counts, "localStorage and sessionStorage must be empty").toEqual({ local: 0, session: 0 });
}

test.describe("Continue with Google", () => {
  for (const path of ["/login", "/signup"]) {
    test(`${path}: the button starts PKCE with exactly four parameters and stores the verifier in sessionStorage`, async ({ page, sb }) => {
      let authorize: URL | null = null;
      await page.route(`${SUPABASE_URL}/auth/v1/authorize**`, (route) => {
        authorize = new URL(route.request().url());
        return route.abort("aborted"); // the page stays, so its sessionStorage can be read
      });
      await page.goto(path);
      await expect(googleBtn(page)).toBeVisible();
      await expect(googleBtn(page)).toBeEnabled();
      await googleBtn(page).click();
      await expect.poll(() => authorize).not.toBeNull();
      const u = authorize as unknown as URL;
      expect(u.origin + u.pathname).toBe(`${SUPABASE_URL}/auth/v1/authorize`);
      expect([...u.searchParams.keys()].sort()).toEqual(["code_challenge", "code_challenge_method", "provider", "redirect_to"]);
      for (const banned of ["prompt", "access_type", "login_hint", "scopes", "scope", "state"]) expect(u.searchParams.has(banned), banned).toBe(false);
      expect(u.searchParams.get("provider")).toBe("google");
      expect(u.searchParams.get("redirect_to")).toBe(CALLBACK_URL);
      expect(u.searchParams.get("code_challenge_method")).toBe("s256");
      const challenge = u.searchParams.get("code_challenge") ?? "";
      expect(challenge).toMatch(/^[A-Za-z0-9_-]{43}$/);

      const stored = await page.evaluate((k) => sessionStorage.getItem(k), PKCE_KEY);
      expect(stored, "pb-pkce-public is set").not.toBeNull();
      const rec = JSON.parse(stored ?? "{}") as { verifier: string; createdAt: number; next: unknown };
      expect(rec.verifier).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(Math.abs(Date.now() - rec.createdAt)).toBeLessThan(60_000);
      // S256: the challenge is base64url(SHA-256(verifier)), and the verifier itself is never sent.
      expect(createHash("sha256").update(rec.verifier).digest("base64url")).toBe(challenge);
      expect(u.toString()).not.toContain(rec.verifier);
      expect(await page.evaluate(() => localStorage.length)).toBe(0);
      expect(sb.calls, "starting Google makes no Supabase API call from the page").toEqual([]);
    });
  }

  for (const path of ["/login", "/signup"]) {
    test(`${path}: the Google consent line sits under the button with a working /privacy link`, async ({ page }) => {
      await page.goto(path);
      const line = page.locator("main p").filter({ hasText: "If you continue with Google, you agree to how we handle your details." });
      await expect(line).toHaveCount(1);
      await expect(line.getByRole("link", { name: AUTH_COPY.signUp.privacyLink })).toHaveAttribute("href", "/privacy");
      // Order: button, then its consent line, then the "or" divider and the email form.
      const order = await page.locator("main").evaluate((m) => {
        const q = (sel: string) => [...m.querySelectorAll("*")].findIndex((e) => e.matches(sel));
        const all = [...m.querySelectorAll("*")];
        const line = all.findIndex((e) => e.tagName === "P" && (e.textContent ?? "").includes("If you continue with Google"));
        return { btn: q("button.google-btn"), line, divider: q(".auth-divider"), form: q("form") };
      });
      expect(order.btn).toBeLessThan(order.line);
      expect(order.line).toBeLessThan(order.divider);
    });
  }

  test("/login?next= is kept in the stored record (same-origin path only), not in the authorize URL", async ({ page }) => {
    let authorize: URL | null = null;
    await page.route(`${SUPABASE_URL}/auth/v1/authorize**`, (route) => {
      authorize = new URL(route.request().url());
      return route.abort("aborted");
    });
    await openLogin(page, "?next=%2Fplanner");
    await googleBtn(page).click();
    await expect.poll(() => authorize).not.toBeNull();
    expect((authorize as unknown as URL).searchParams.get("redirect_to")).toBe(CALLBACK_URL);
    const rec = JSON.parse((await page.evaluate((k) => sessionStorage.getItem(k), PKCE_KEY)) ?? "{}") as { next: unknown };
    expect(rec.next).toBe("/planner");
  });

  test("opening /login again forgets a half-finished Google sign-in", async ({ page }) => {
    await seedPkce(page);
    await openLogin(page);
    expect(await page.evaluate((k) => sessionStorage.getItem(k), PKCE_KEY)).toBeNull();
  });

  test("callback success: exchanges the code with the verifier, lands on /account, strips the URL, leaves nothing in storage", async ({ page, sb }) => {
    await seedPkce(page);
    await page.goto(`/auth/callback?code=${AUTH_CODE}`);
    await expect(h1(page, /^Hello\b/)).toBeVisible();
    await expect(page.locator("main")).toContainText(`Signed in as ${GOOGLE_EMAIL}`);
    expect(new URL(page.url()).pathname + new URL(page.url()).search).toBe("/account");
    expect(page.url()).not.toContain(AUTH_CODE);

    const grants = sb.to("/token");
    expect(grants).toHaveLength(1);
    expect(grants[0]?.method).toBe("POST");
    expect(grants[0]?.query.get("grant_type")).toBe("pkce");
    expect(grants[0]?.body).toEqual({ auth_code: AUTH_CODE, code_verifier: VERIFIER });
    expect(grants[0]?.headers["apikey"]).toBe(SUPABASE_PUBLISHABLE_KEY);
    // setSession checked the token with the Auth server, then kept it in memory.
    expect(sb.calls.map((c) => `${c.method} ${c.path}`)).toEqual(["POST /auth/v1/token", "GET /auth/v1/user", "GET /rest/v1/profiles"]);
    expect(sb.calls[1]?.headers["authorization"]).toBe(`Bearer ${GOOGLE_ACCESS}`);

    await webStorageEmpty(page);
    const dump = await storageDump(page);
    for (const s of [GOOGLE_ACCESS, GOOGLE_REFRESH, VERIFIER, AUTH_CODE, GOOGLE_EMAIL]) expect(dump).not.toContain(s);
    expect(dump).not.toMatch(/pkce|sb-|supabase|gotrue/i);
    // Back does not return to the callback URL with its code (replaced in history).
    await page.goBack().catch(() => undefined);
    expect(page.url()).not.toContain(AUTH_CODE);
  });

  test("callback success honours a stored same-origin next", async ({ page }) => {
    await page.goto("/privacy");
    await page.evaluate(([k, v]) => sessionStorage.setItem(k as string, JSON.stringify({ verifier: v, createdAt: Date.now(), next: "/planner" })), [PKCE_KEY, VERIFIER]);
    await page.goto(`/auth/callback?code=${AUTH_CODE}`);
    await expect(h1(page, "Planner")).toBeVisible();
    expect(new URL(page.url()).pathname).toBe("/planner");
  });

  const FAILURES: ReadonlyArray<{ name: string; seed: number | null; url: string; text: RegExp }> = [
    { name: "missing verifier", seed: null, url: `/auth/callback?code=${AUTH_CODE}`, text: /too long|another tab/ },
    { name: "expired verifier (6 minutes old)", seed: 6 * 60_000, url: `/auth/callback?code=${AUTH_CODE}`, text: /too long|another tab/ },
    { name: "error=access_denied", seed: 1000, url: "/auth/callback?error=access_denied&error_code=access_denied&error_description=anything+here", text: /cancelled/ },
    { name: "tokens in the fragment (implicit flow), even with a code", seed: 1000, url: `/auth/callback?code=${AUTH_CODE}#access_token=${GOOGLE_ACCESS}&refresh_token=${GOOGLE_REFRESH}&token_type=bearer`, text: /Something went wrong/ },
    { name: "fragment tokens only, no code", seed: 1000, url: `/auth/callback#access_token=${GOOGLE_ACCESS}&refresh_token=${GOOGLE_REFRESH}`, text: /Something went wrong/ },
    { name: "no code at all", seed: 1000, url: "/auth/callback", text: /Something went wrong/ },
  ];
  for (const f of FAILURES) {
    // GOOGLE-1 (fixed): the loader keeps the #fragment so the fragment-token refusal sees it even when a code is present.
    test(`callback failure: ${f.name} shows the fallback with Try again to /login and sends no token request`, async ({ page, sb }) => {
      if (f.seed === null) await page.goto("/privacy");
      else await seedPkce(page, f.seed);
      await page.goto(f.url);
      await expect(h1(page, FALLBACK_TITLE)).toBeVisible();
      await expect(page.getByRole("alert")).toContainText(f.text);
      await expect(page.getByRole("alert")).not.toContainText(/anything here|access_token|otp|error_code/i); // error_description is never shown
      const again = page.getByRole("link", { name: "Try again" });
      await expect(again).toHaveAttribute("href", "/login");
      expect(sb.calls, "no Supabase request at all on a failed return").toEqual([]);
      const u = new URL(page.url());
      expect(u.pathname + u.search + u.hash).toBe("/auth/callback");
      await webStorageEmpty(page); // the verifier is deleted even on failure
      expect(await storageDump(page)).not.toContain(GOOGLE_ACCESS);
      await again.click();
      await expect(h1(page, "Sign in")).toBeVisible();
      expect(new URL(page.url()).pathname).toBe("/login");
    });
  }

  test("the verifier is single-use: a second callback with the same code is refused with no second token request", async ({ page, sb }) => {
    await seedPkce(page);
    await page.goto(`/auth/callback?code=${AUTH_CODE}`);
    await expect(h1(page, /^Hello\b/)).toBeVisible();
    await page.goto(`/auth/callback?code=${AUTH_CODE}`);
    await expect(h1(page, FALLBACK_TITLE)).toBeVisible();
    expect(sb.to("/token")).toHaveLength(1);
  });

  test("a refused exchange (wrong code) shows the same fallback and stores nothing", async ({ page, sb }) => {
    await seedPkce(page);
    await page.goto("/auth/callback?code=99999999-2222-4333-8444-555555555555");
    await expect(h1(page, FALLBACK_TITLE)).toBeVisible();
    expect(sb.to("/token")).toHaveLength(1);
    expect(sb.to("/user")).toEqual([]);
    await webStorageEmpty(page);
  });

  for (const path of ["/login", "/signup"]) {
    test(`${path} offline: the Google button is disabled, nothing is sent, and it comes back online`, async ({ page, context, sb }) => {
      await page.goto(path);
      await expect(googleBtn(page)).toBeEnabled();
      await context.setOffline(true);
      await expect(googleBtn(page)).toBeDisabled();
      await expect(googleBtn(page)).toBeVisible();
      await context.setOffline(false);
      await expect(googleBtn(page)).toBeEnabled();
      expect(sb.calls).toEqual([]);
      expect(await page.evaluate((k) => sessionStorage.getItem(k), PKCE_KEY)).toBeNull();
    });
  }
});

/* -------------------------------- email links --------------------------------- */

test.describe("/auth/confirm", () => {
  test("strips the query at once, calls nothing until the button is tapped, then signs in", async ({ page, sb }) => {
    await page.goto(`/auth/confirm?token_hash=${HASH_OK}&type=email`);
    await expect(h1(page, "Confirm your email")).toBeVisible();
    await expect.poll(() => new URL(page.url()).search).toBe("");
    expect(page.url()).toBe(`${ORIGIN}/auth/confirm`);
    expect(page.url()).not.toContain(HASH_OK);
    await page.waitForTimeout(600); // a page-load verify would have fired by now
    expect(sb.calls, "nothing may be sent to Supabase before the tap (email scanners)").toEqual([]);

    await page.getByRole("button", { name: "Confirm my email" }).click();
    await expect(h1(page, /^Hello\b/)).toBeVisible();
    await expect(page.getByRole("status").filter({ hasText: AUTH_COPY.confirm.done })).toBeVisible();
    const verify = sb.to("/verify");
    expect(verify).toHaveLength(1);
    expect(verify[0]?.body["token_hash"]).toBe(HASH_OK);
    expect(verify[0]?.body["type"]).toBe("email");
    expect(page.url()).not.toContain(HASH_OK);
    expect(await storageDump(page)).not.toContain(HASH_OK);
  });

  test("after the strip, a reload shows the 'can't be used' screen (the link is not kept anywhere)", async ({ page, sb }) => {
    await page.goto(`/auth/confirm?token_hash=${HASH_OK}&type=email`);
    await expect(h1(page, "Confirm your email")).toBeVisible();
    await page.reload();
    await expect(h1(page, "This link can't be used")).toBeVisible();
    expect(sb.calls).toEqual([]);
  });

  test("an expired link: the tap leads to 'This link can't be used' with a way out, no raw error", async ({ page, sb }) => {
    await page.goto(`/auth/confirm?token_hash=${HASH_EXPIRED}&type=email`);
    await page.getByRole("button", { name: "Confirm my email" }).click();
    await expect(h1(page, "This link can't be used")).toBeFocused();
    await expect(page.locator("main")).not.toContainText(/otp|invalid or has expired|403/i);
    await expect(page.getByRole("link", { name: "Back to sign in" })).toHaveAttribute("href", "/login");
    expect(sb.to("/verify")).toHaveLength(1);
  });

  test("a malformed token_hash is never sent: the tap leads to 'can't be used' with no request", async ({ page, sb }) => {
    await page.goto("/auth/confirm?token_hash=%3Cscript%3E&type=email");
    await page.getByRole("button", { name: "Confirm my email" }).click();
    await expect(h1(page, "This link can't be used")).toBeVisible();
    expect(sb.calls).toEqual([]);
  });

  for (const [label, q] of [["no token", ""], ["wrong type", `?token_hash=${HASH_OK}&type=recovery`]] as const) {
    test(`a link with ${label} is refused with no request`, async ({ page, sb }) => {
      await page.goto(`/auth/confirm${q}`);
      await expect(h1(page, "This link can't be used")).toBeVisible();
      expect(sb.calls).toEqual([]);
    });
  }
});

test.describe("/auth/reset-password", () => {
  test("a link with token_hash sets the new password in ONE submit (verify, then update), after a tap only", async ({ page, sb }) => {
    await page.goto(`/auth/reset-password?token_hash=${HASH_RESET}&type=recovery`);
    await expect(h1(page, "Choose a new password")).toBeVisible();
    expect(page.url()).toBe(`${ORIGIN}/auth/reset-password`);
    await page.waitForTimeout(600);
    expect(sb.calls, "no call before the submit").toEqual([]);

    // A short password is refused before the one-time link is spent.
    await pw(page, "New password").fill("too short");
    await page.getByRole("button", { name: "Save new password" }).click();
    await expect(page.getByRole("group").filter({ hasText: "Please fix" })).toBeFocused();
    expect(sb.calls).toEqual([]);

    await pw(page, "New password").fill(NEW_PASSWORD);
    await page.getByRole("button", { name: "Save new password" }).click();
    await expect(h1(page, /^Hello\b/)).toBeVisible();
    await expect(page.getByRole("status").filter({ hasText: AUTH_COPY.reset.done })).toBeVisible();
    expect(sb.calls.map((c) => `${c.method} ${c.path}`)).toEqual(["POST /auth/v1/verify", "PUT /auth/v1/user", "GET /rest/v1/profiles"]);
    expect(sb.calls[0]?.body["type"]).toBe("recovery");
    expect(sb.calls[1]?.body["password"]).toBe(NEW_PASSWORD);
    expect(sb.calls[1]?.headers["authorization"]).toBe(`Bearer ${ACCESS}`);
    expect(decodeURIComponent(page.url())).not.toContain("passphrase");
  });

  test("an expired recovery link shows the 'can't be used' screen with a way to ask for a new one", async ({ page, sb }) => {
    await page.goto(`/auth/reset-password?token_hash=${HASH_EXPIRED}&type=recovery`);
    await pw(page, "New password").fill(NEW_PASSWORD);
    await page.getByRole("button", { name: "Save new password" }).click();
    await expect(h1(page, "This link can't be used")).toBeFocused();
    await expect(page.getByRole("link", { name: "Send a new reset link" })).toHaveAttribute("href", "/auth/reset-password");
    expect(sb.to("/user")).toEqual([]);
  });

  test("requesting a link answers the same for a known and an unknown address, and points the link at our page", async ({ page, sb }) => {
    const ask = async (email: string): Promise<string> => {
      await page.goto("/auth/reset-password");
      await expect(h1(page, "Reset your password")).toBeVisible();
      await emailBox(page).fill(email);
      await page.getByRole("button", { name: "Send reset link" }).click();
      await expect(h1(page, "Check your email")).toBeVisible();
      return screenText(page, email);
    };
    const known = await ask(KNOWN);
    const unknown = await ask("nobody.here@example.com");
    expect(unknown).toBe(known);
    expect(known).toContain("If an account exists for that email");
    expect(sb.to("/recover")[0]?.query.get("redirect_to")).toBe(RESET_URL);
  });
});

/* ------------------------------ guards and sessions ---------------------------- */

test.describe("session and redirects", () => {
  test("/account with no session goes to /login?next=%2Faccount", async ({ page, sb }) => {
    await page.goto("/account");
    await expect(h1(page, "Sign in")).toBeVisible();
    const u = new URL(page.url());
    expect(u.pathname + u.search).toBe("/login?next=%2Faccount");
    await expect(page.locator("main")).not.toContainText(KNOWN);
    expect(sb.calls).toEqual([]);
  });

  test("signing in from /login?next=%2Faccount returns to /account; a reload signs the client out again (memory only)", async ({ page }) => {
    await page.goto("/account");
    await expect(h1(page, "Sign in")).toBeVisible();
    await signIn(page);
    await expect(h1(page, /^Hello\b/)).toBeVisible();
    await page.reload();
    await expect(h1(page, "Sign in")).toBeVisible();
    expect(new URL(page.url()).search).toBe("?next=%2Faccount");
  });

  test("sign out: back on /login with 'You're signed out.', the session gone, Back does not show the account", async ({ page, sb }) => {
    await signedInAtAccount(page);
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(h1(page, "Sign in")).toBeVisible();
    await expect(page.getByRole("status").filter({ hasText: "You're signed out." })).toBeVisible();
    expect(sb.to("/logout")[0]?.query.get("scope")).toBe("local");
    await page.goBack(); // the /account history entry
    await expect(h1(page, "Sign in")).toBeVisible();
    await expect(page.locator("main")).not.toContainText(KNOWN);
    expect(new URL(page.url()).pathname).toBe("/login");
  });

  test("an already signed-in client who opens /login or /signup in the app goes straight to /account", async ({ page }) => {
    await signedInAtAccount(page);
    await page.evaluate(() => {
      history.pushState({}, "", "/login");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    await expect(h1(page, /^Hello\b/)).toBeVisible();
    expect(new URL(page.url()).pathname).toBe("/account");
  });

  const BAD_NEXT = [
    "//evil.example/x",
    "https://evil.example/x",
    "http://evil.example",
    "/\\evil.example",
    "/\tevil.example",
    "/\r\nSet-Cookie:x=1",
    "javascript:alert(1)",
    "evil.example",
    "///evil.example",
    "/console",
    "/console/callback",
    "/console?x=1",
  ];
  for (const next of BAD_NEXT) {
    test(`an open-redirect next is refused: ${next}`, async ({ page, sb }) => {
      await openLogin(page, `?next=${encodeURIComponent(next)}`);
      await signIn(page);
      await expect(h1(page, /^Hello\b/)).toBeVisible();
      expect(new URL(page.url()).origin).toBe(ORIGIN);
      expect(new URL(page.url()).pathname).toBe("/account");
      expect(sb.external).toEqual([]);
    });
  }

  // Percent-encoded text stays a path on OUR origin (the page never decodes it into a host), so it may be honoured: it must
  // never leave the origin.
  for (const next of ["/%5Cevil.example", "/%09/evil.example", "/%2F%2Fevil.example", "/CONSOLE%2F"]) {
    test(`a percent-encoded next stays on this origin: ${next}`, async ({ page, sb }) => {
      await openLogin(page, `?next=${encodeURIComponent(next)}`);
      await signIn(page);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      expect(new URL(page.url()).origin).toBe(ORIGIN);
      expect(sb.external).toEqual([]);
    });
  }

  test("a same-origin next is honoured, and carried to the sign-up link", async ({ page }) => {
    await openLogin(page, "?next=%2Fplanner");
    await expect(page.getByRole("link", { name: /Create an account/ })).toHaveAttribute("href", "/signup?next=%2Fplanner");
    await signIn(page);
    await expect(h1(page, "Planner")).toBeVisible();
    expect(new URL(page.url()).pathname).toBe("/planner");
  });
});

/* --------------------------------- offline, storage ---------------------------- */

test.describe("offline and storage", () => {
  test("offline: the sign-in button is disabled with a reason, nothing is sent, and it comes back online", async ({ page, context, sb }) => {
    await openLogin(page);
    await emailBox(page).fill(KNOWN);
    await pw(page).fill(PASSWORD);
    await context.setOffline(true);
    const submit = page.getByRole("button", { name: "Sign in", exact: true });
    await expect(submit).toBeDisabled();
    await expect(page.getByRole("status").filter({ hasText: AUTH_COPY.errors.offline })).toBeVisible();
    await expect(submit).toHaveAccessibleDescription(AUTH_COPY.errors.offline);
    await pw(page).press("Enter");
    expect(sb.calls).toEqual([]);
    await expectNoAxeViolations(page, "/login offline");
    await context.setOffline(false);
    await expect(submit).toBeEnabled();
    await expect(emailBox(page)).toHaveValue(KNOWN); // nothing typed was lost
  });

  test("offline on the sign-up form and the confirm button behave the same", async ({ page, context, sb }) => {
    await page.goto("/signup");
    await expect(h1(page, "Create your account")).toBeVisible();
    await context.setOffline(true);
    await expect(page.getByRole("button", { name: "Create account", exact: true })).toBeDisabled();
    await context.setOffline(false);
    await page.goto(`/auth/confirm?token_hash=${HASH_OK}&type=email`);
    await expect(page.getByRole("button", { name: "Confirm my email" })).toBeEnabled(); // the lazy chunk has loaded
    await context.setOffline(true);
    await expect(page.getByRole("button", { name: "Confirm my email" })).toBeDisabled();
    expect(sb.calls).toEqual([]);
  });

  test("no localStorage, sessionStorage, cookie or IndexedDB entry holds a token, a password or an email, at any step", async ({ page }) => {
    const secrets = [ACCESS, REFRESH, HASH_OK, HASH_RESET, PASSWORD, NEW_PASSWORD, KNOWN, EMAIL];
    const check = async (where: string): Promise<void> => {
      const dump = await storageDump(page);
      for (const s of secrets) expect(dump, `${where}: storage holds ${s}`).not.toContain(s);
      expect(dump, `${where}: a Supabase-style key`).not.toMatch(/sb-|supabase|gotrue|auth-token|pkce/i);
    };
    await signedInAtAccount(page);
    await check("after sign-in");
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(h1(page, "Sign in")).toBeVisible();
    await check("after sign-out");
    await page.goto(`/auth/confirm?token_hash=${HASH_OK}&type=email`);
    await page.getByRole("button", { name: "Confirm my email" }).click();
    await expect(h1(page, /^Hello\b/)).toBeVisible();
    await check("after confirm");
    await page.goto(`/auth/reset-password?token_hash=${HASH_RESET}&type=recovery`);
    await pw(page, "New password").fill(NEW_PASSWORD);
    await page.getByRole("button", { name: "Save new password" }).click();
    await expect(h1(page, /^Hello\b/)).toBeVisible();
    await check("after reset");
  });
});

/* ------------------------------ service worker --------------------------------- */

test.describe("service worker", () => {
  test.use({ serviceWorkers: "allow" });

  test("never answers or stores the account pages, one-time links or the lazy auth chunk", async ({ page, context }) => {
    await mockForecast(context);
    await page.goto("/");
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
    await page.reload(); // now controlled by the worker
    await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);

    const fromSw: string[] = [];
    page.on("response", (r) => {
      if (r.fromServiceWorker()) fromSw.push(new URL(r.url()).pathname + new URL(r.url()).search);
    });
    for (const path of ["/signup", `/auth/confirm?token_hash=${HASH_OK}&type=email`, "/login"]) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    }
    await signIn(page);
    await expect(h1(page, /^Hello\b/)).toBeVisible();
    await page.goto("/account"); // a controlled full load: no session, so /login
    await expect(h1(page, "Sign in")).toBeVisible();
    await page.goto("/login?error_description=x&code=abc");
    await expect(h1(page, "Sign in")).toBeVisible();

    const cached = await page.evaluate(async () => {
      const urls: string[] = [];
      for (const name of await caches.keys()) {
        const c = await caches.open(name);
        for (const req of await c.keys()) urls.push(`${name} ${new URL(req.url).pathname}${new URL(req.url).search}`);
      }
      return urls;
    });
    expect(cached.length, "the shell is still precached").toBeGreaterThan(0);
    for (const u of cached) {
      expect(u, "cache entry").not.toMatch(/\/login|\/signup|\/account|\/auth|token_hash|code=|access_token|refresh_token|error/);
    }
    // The worker answered none of the account pages (they came from the network).
    expect(fromSw.filter((u) => /^\/(login|signup|account|auth)/.test(u))).toEqual([]);
    // And the lazy chunk that holds supabase-js and the publishable key is in no cache: the shell lists entry assets only.
    const lazy = readdirSync(new URL("../../dist/assets/", import.meta.url))
      .filter((f) => f.endsWith(".js") && readFileSync(new URL(`../../dist/assets/${f}`, import.meta.url), "utf8").includes("sb_publishable_"))
      .map((f) => `/assets/${f}`);
    expect(lazy.length, "the build has a chunk with the publishable key").toBeGreaterThan(0);
    for (const u of cached) for (const f of lazy) expect(u, "cache entry").not.toContain(f);
  });

  test("cold offline load of /login is never answered by the service worker", async ({ page, context }) => {
    await page.goto("/");
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
    await page.reload();
    await context.setOffline(true);
    // Offline: the load fails, or (the preview server sends no no-store header) the browser's own HTTP cache answers. Either way the
    // service worker must not be the one answering.
    const res = await page.goto("/login").catch(() => null);
    if (res) expect(res.fromServiceWorker()).toBe(false);
  });
});

/* ---------------------------- footer links (R-31) ------------------------------ */

// The owner turned the public footer links on (ACCOUNT_LINKS_PUBLIC = true in src/components/layout.ts, 2026-12-03): "Sign in" and
// "Create account" show on home and the planner only, never on the booking flow, Deposit received, privacy or the 404 page (P1 item 7).
test.describe("footer links (shown on home and the planner only)", () => {
  const plannerUrl = `/planner?location=fort-lauderdale-beach&date=${addDays(floridaToday(), 2)}`;
  const linkNames = /^(Sign in|Create account)$/;
  for (const path of ["/", "/planner", plannerUrl]) {
    test(`${path.split("?")[0]}${path.includes("?") ? " (with a query)" : ""}: 'Sign in' and 'Create account' go to /login and /signup`, async ({ page, context }) => {
      await mockForecast(context);
      await page.goto(path);
      const nav = page.getByRole("navigation", { name: "Account" });
      await expect(nav).toBeVisible();
      await expect(nav.getByRole("link", { name: "Sign in", exact: true })).toHaveAttribute("href", "/login");
      await expect(nav.getByRole("link", { name: "Create account", exact: true })).toHaveAttribute("href", "/signup");
    });
  }
  for (const path of ["/book", "/booking/deposit-received", "/privacy", "/nope"]) {
    test(`${path}: no 'Sign in' or 'Create account' link`, async ({ page, context }) => {
      await mockForecast(context);
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(page.getByRole("navigation", { name: "Account" })).toHaveCount(0);
      await expect(page.getByRole("link", { name: linkNames })).toHaveCount(0);
    });
  }

  test("the footer link opens the sign-in page inside the app", async ({ page, context }) => {
    await mockForecast(context);
    await page.goto("/");
    await page.getByRole("navigation", { name: "Account" }).getByRole("link", { name: "Sign in", exact: true }).click();
    await expect(page).toHaveURL(/\/login$/);
    await expect(h1(page, "Sign in")).toBeVisible();
  });
});

/* -------------------------------- accessibility -------------------------------- */

interface Screen {
  name: string;
  open(page: Page, sb: Sb): Promise<void>;
}

const SCREENS: Screen[] = [
  { name: "/login", open: (p) => openLogin(p) },
  {
    name: "/login (validation summary)",
    open: async (p) => {
      await openLogin(p);
      await p.getByRole("button", { name: "Sign in", exact: true }).click();
      await expect(p.getByRole("group").filter({ hasText: "Please fix" })).toBeFocused();
    },
  },
  {
    name: "/login (wrong password)",
    open: async (p) => {
      await openLogin(p);
      await signIn(p, KNOWN, "not the password");
      await expect(p.getByRole("alert")).toContainText(AUTH_COPY.errors.badCredentials);
    },
  },
  {
    name: "/login (email not confirmed)",
    open: async (p, sb) => {
      sb.users.set("unconfirmed@example.com", { password: PASSWORD, confirmed: false });
      await openLogin(p);
      await signIn(p, "unconfirmed@example.com");
      await expect(p.getByRole("alert")).toContainText(AUTH_COPY.errors.emailNotConfirmed);
    },
  },
  {
    name: "/login (offline)",
    open: async (p) => {
      await openLogin(p);
      await p.context().setOffline(true);
      await expect(p.getByRole("button", { name: "Sign in", exact: true })).toBeDisabled();
    },
  },
  {
    name: "/signup",
    open: async (p) => {
      await p.goto("/signup");
      await expect(h1(p, "Create your account")).toBeVisible();
    },
  },
  {
    name: "/signup (validation summary)",
    open: async (p) => {
      await p.goto("/signup");
      await emailBox(p).fill("bad");
      await pw(p).fill("short");
      await p.getByRole("button", { name: "Create account", exact: true }).click();
      await expect(p.getByRole("group").filter({ hasText: "Please fix" })).toBeFocused();
    },
  },
  {
    name: "/signup (check your email)",
    open: async (p) => {
      await p.goto("/signup");
      await emailBox(p).fill(EMAIL);
      await pw(p).fill(PASSWORD);
      await p.getByRole("button", { name: "Create account", exact: true }).click();
      await expect(h1(p, "Check your email")).toBeVisible();
    },
  },
  {
    name: "/signup (check your email, long address)",
    open: async (p) => {
      await p.goto("/signup");
      await emailBox(p).fill(LONG_EMAIL);
      await pw(p).fill(PASSWORD);
      await p.getByRole("button", { name: "Create account", exact: true }).click();
      await expect(h1(p, "Check your email")).toBeVisible();
    },
  },
  {
    name: "/auth/confirm",
    open: async (p) => {
      await p.goto(`/auth/confirm?token_hash=${HASH_OK}&type=email`);
      await expect(h1(p, "Confirm your email")).toBeVisible();
    },
  },
  {
    name: "/auth/confirm (expired link)",
    open: async (p) => {
      await p.goto(`/auth/confirm?token_hash=${HASH_EXPIRED}&type=email`);
      await p.getByRole("button", { name: "Confirm my email" }).click();
      await expect(h1(p, "This link can't be used")).toBeVisible();
    },
  },
  {
    name: "/auth/reset-password (request)",
    open: async (p) => {
      await p.goto("/auth/reset-password");
      await expect(h1(p, "Reset your password")).toBeVisible();
    },
  },
  {
    name: "/auth/reset-password (link sent)",
    open: async (p) => {
      await p.goto("/auth/reset-password");
      await emailBox(p).fill(KNOWN);
      await p.getByRole("button", { name: "Send reset link" }).click();
      await expect(h1(p, "Check your email")).toBeVisible();
    },
  },
  {
    name: "/auth/reset-password (new password)",
    open: async (p) => {
      await p.goto(`/auth/reset-password?token_hash=${HASH_RESET}&type=recovery`);
      await expect(h1(p, "Choose a new password")).toBeVisible();
    },
  },
  {
    name: "/auth/reset-password (expired link)",
    open: async (p) => {
      await p.goto(`/auth/reset-password?token_hash=${HASH_EXPIRED}&type=recovery`);
      await pw(p, "New password").fill(NEW_PASSWORD);
      await p.getByRole("button", { name: "Save new password" }).click();
      await expect(h1(p, "This link can't be used")).toBeVisible();
    },
  },
  {
    name: "/auth/callback (Google cancelled)",
    open: async (p) => {
      await p.goto("/auth/callback?error=access_denied");
      await expect(h1(p, FALLBACK_TITLE)).toBeVisible();
    },
  },
  {
    name: "/auth/callback (Google sign-in expired)",
    open: async (p) => {
      await p.goto("/privacy");
      await p.goto(`/auth/callback?code=${AUTH_CODE}`);
      await expect(h1(p, FALLBACK_TITLE)).toBeVisible();
    },
  },
  {
    name: "/signup (Google button, offline)",
    open: async (p) => {
      await p.goto("/signup");
      await expect(googleBtn(p)).toBeEnabled(); // the lazy chunk has loaded
      await p.context().setOffline(true);
      await expect(googleBtn(p)).toBeDisabled();
    },
  },
  { name: "/account", open: (p) => signedInAtAccount(p) },
  {
    name: "/account (long email)",
    open: async (p, sb) => {
      sb.users.set(LONG_EMAIL, { password: PASSWORD, confirmed: true });
      await openLogin(p);
      await signIn(p, LONG_EMAIL);
      await expect(h1(p, /^Hello\b/)).toBeVisible();
    },
  },
  {
    name: "/account (long name)",
    open: async (p, sb) => {
      sb.profileName = "Maria-Alexandra Wolfeschlegelsteinhausenbergerdorff-Zimmermann".slice(0, 50); // one 50-character word
      await signedInAtAccount(p);
      await expect(h1(p, /^Hello, Maria/)).toBeVisible();
    },
  },
  {
    name: "/account/profile",
    open: async (p) => {
      await openProfile(p);
    },
  },
  {
    name: "/account/profile (name too long, field error)",
    open: async (p) => {
      await openProfile(p);
      await p.getByLabel(AUTH_COPY.profile.nameLabel).fill("x".repeat(51));
      await p.getByRole("button", { name: AUTH_COPY.profile.save }).click();
      await expect(p.getByText(tooLongText()).first()).toBeVisible();
    },
  },
  {
    name: "/account/profile (load error)",
    open: async (p, sb) => {
      sb.profilesDown = true;
      await signedInAtAccount(p);
      await p.getByRole("link", { name: AUTH_COPY.account.profileLink }).click();
      await expect(p.getByRole("alert")).toContainText(AUTH_COPY.profile.loadFailed);
    },
  },
  {
    name: "/account (after sign-out)",
    open: async (p) => {
      await signedInAtAccount(p);
      await p.getByRole("button", { name: "Sign out" }).click();
      await expect(p.getByRole("status").filter({ hasText: "You're signed out." })).toBeVisible();
    },
  },
];

test.describe("axe (WCAG 2.2 AA), every auth page and state", () => {
  for (const s of SCREENS) {
    test(`${s.name}`, async ({ page, sb }) => {
      await s.open(page, sb);
      await expectNoAxeViolations(page, s.name);
    });
  }
});

/**
 * Known product bugs, one root cause: paragraphs in <main> do not wrap an unbroken word (an email address, "name@example.com").
 * At 200% text on 320 px it is wider than the 288 px column. Same cause as the /privacy failures in layout.spec.ts.
 * Owner of the fix: src/styles/base.css or app.css (Sable / Piper), one rule such as `.page p, .page li, .page a { overflow-wrap: anywhere; }`.
 */
const KNOWN_OVERFLOW: Readonly<Record<string, string>> = {};

test.describe("320 px wide at 200% text", () => {
  test.use({ viewport: { width: 320, height: 640 } });
  for (const s of SCREENS) {
    test(`axe clean: ${s.name}`, async ({ page, sb }) => {
      await s.open(page, sb);
      await text200(page);
      await expectNoAxeViolations(page, `${s.name} (320 px, 200% text)`);
    });
    const id = KNOWN_OVERFLOW[s.name];
    const t = id ? known : test;
    t(`${id ? `${id} ` : ""}no horizontal scroll: ${s.name}`, async ({ page, sb }) => {
      await s.open(page, sb);
      await text200(page);
      expect(await overflow(page), `${s.name} at 320 px, 200% text`).toBeNull();
    });
  }
});


test.describe("profile name", () => {
  const NAME = "<script>alert(1)</script> Mar\u00eda \u{1F469}\u200D\u{1F469}\u200D\u{1F467}";

  test("no name: plain Hello and the Make it yours card; the read asks for display_name of the user's own row", async ({ page, sb }) => {
    await signedInAtAccount(page);
    await expect(h1(page, "Hello")).toHaveText("Hello");
    await expect(page.getByRole("heading", { level: 2, name: AUTH_COPY.account.namePromptTitle })).toBeVisible();
    await expect(page.getByRole("link", { name: AUTH_COPY.account.namePromptLink })).toBeVisible();
    await expect(page.getByRole("link", { name: AUTH_COPY.account.profileLink })).toHaveCount(0);
    const gets = profileCalls(sb);
    expect(gets).toHaveLength(1);
    expect(gets[0]?.method).toBe("GET");
    expect(gets[0]?.query.get("select")).toBe("display_name");
    expect(gets[0]?.query.get("id")).toMatch(/^eq\.[0-9a-f-]{36}$/);
    expect(gets[0]?.headers["authorization"]).toBe(`Bearer ${ACCESS}`);
    expect(gets[0]?.headers["apikey"]).toBe(SUPABASE_PUBLISHABLE_KEY);
    expect(await page.title()).not.toMatch(/Hello/);
  });

  test("save a name: body is exactly {display_name}, /account shows Hello, <name> and Saved., name is text, title has no name; empty removes it", async ({ page, sb }) => {
    const csp: string[] = [];
    page.on("console", (m) => {
      if (/Content Security Policy/i.test(m.text())) csp.push(m.text());
    });
    await openProfile(page);
    await page.getByLabel(AUTH_COPY.profile.nameLabel).fill(`  ${NAME}  `);
    await page.getByRole("button", { name: AUTH_COPY.profile.save }).click();
    await expect(h1(page, /^Hello, /)).toHaveText(`Hello, ${NAME}`);
    await expect(page.getByRole("status").filter({ hasText: AUTH_COPY.profile.saved })).toBeVisible();
    expect(new URL(page.url()).pathname).toBe("/account");
    expect(await page.locator("main script").count()).toBe(0);
    expect(await page.locator("h1 bdi").textContent()).toBe(NAME);
    expect(await page.title()).not.toContain(NAME);
    expect(await page.title()).not.toContain("script");
    expect(await page.title()).not.toContain("Mar");
    expect(sb.profileName).toBe(NAME);
    const patch = profileCalls(sb).filter((c) => c.method === "PATCH");
    expect(patch).toHaveLength(1);
    expect(patch[0]?.body).toEqual({ display_name: NAME });
    expect(Object.keys(patch[0]?.body ?? {})).toEqual(["display_name"]);
    expect(patch[0]?.query.get("id")).toMatch(/^eq\./);
    expect(patch[0]?.headers["authorization"]).toBe(`Bearer ${ACCESS}`);
    await expect(page.getByRole("heading", { level: 2, name: AUTH_COPY.account.namePromptTitle })).toHaveCount(0);
    await expectNoAxeViolations(page, "/account with a name");

    // The field is prefilled with the saved name; emptying it removes the name.
    await page.getByRole("link", { name: AUTH_COPY.account.profileLink }).click();
    await expect(page.getByLabel(AUTH_COPY.profile.nameLabel)).toHaveValue(NAME);
    await page.getByLabel(AUTH_COPY.profile.nameLabel).fill("   ");
    await page.getByRole("button", { name: AUTH_COPY.profile.save }).click();
    await expect(h1(page, "Hello")).toHaveText("Hello");
    expect(sb.profileName).toBeNull();
    expect(profileCalls(sb).filter((c) => c.method === "PATCH").at(-1)?.body).toEqual({ display_name: null });
    await expect(page.getByRole("heading", { level: 2, name: AUTH_COPY.account.namePromptTitle })).toBeVisible();
    expect(csp).toEqual([]);
    await webStorageEmpty(page);
  });

  for (const [what, value] of [
    ["a tab", "Ma\tria"],
    ["a C0 control character", "Ma\u0007ria"],
    ["a bidi override", "Ma\u202Eria"],
    ["more than 50 characters", "x".repeat(51)],
  ] as const) {
    test(`invalid name (${what}): field error, nothing sent`, async ({ page, sb }) => {
      await openProfile(page);
      const field = page.getByLabel(AUTH_COPY.profile.nameLabel);
      await field.evaluate((el, v) => {
        (el as HTMLInputElement).value = v;
      }, value);
      await page.getByRole("button", { name: AUTH_COPY.profile.save }).click();
      const msg = value.length > 50 ? tooLongText() : AUTH_COPY.errors.nameBadCharacter;
      await expect(page.getByText(msg).first()).toBeVisible();
      await expect(field).toHaveAttribute("aria-invalid", "true");
      expect(profileCalls(sb).filter((c) => c.method === "PATCH")).toEqual([]);
      expect(new URL(page.url()).pathname).toBe("/account/profile");
    });
  }

  test("exactly 50 characters is accepted", async ({ page, sb }) => {
    await openProfile(page);
    await page.getByLabel(AUTH_COPY.profile.nameLabel).fill("y".repeat(50));
    await page.getByRole("button", { name: AUTH_COPY.profile.save }).click();
    await expect(h1(page, /^Hello, y+$/)).toBeVisible();
    expect(sb.profileName).toBe("y".repeat(50));
  });

  test("profile read fails on /account: plain Hello, no alert, no card, Edit your profile link", async ({ page, sb }) => {
    sb.profilesDown = true;
    await signedInAtAccount(page);
    await expect(h1(page, "Hello")).toHaveText("Hello");
    await expect(page.getByRole("alert")).toHaveCount(0);
    await expect(page.getByRole("heading", { level: 2, name: AUTH_COPY.account.namePromptTitle })).toHaveCount(0);
    await expect(page.getByRole("link", { name: AUTH_COPY.account.profileLink })).toBeVisible();
  });

  test("profile read fails on /account/profile: alert and Try again, no form; Try again recovers", async ({ page, sb }) => {
    sb.profilesDown = true;
    await signedInAtAccount(page);
    await page.getByRole("link", { name: AUTH_COPY.account.profileLink }).click();
    await expect(h1(page, AUTH_COPY.profile.title)).toBeVisible();
    await expect(page.getByRole("alert")).toContainText(AUTH_COPY.profile.loadFailed);
    await expect(page.getByLabel(AUTH_COPY.profile.nameLabel)).toHaveCount(0);
    await expect(page.getByRole("button", { name: AUTH_COPY.profile.save })).toHaveCount(0);
    sb.profilesDown = false;
    await page.getByRole("button", { name: AUTH_COPY.common.tryAgain }).click();
    await expect(page.getByLabel(AUTH_COPY.profile.nameLabel)).toBeVisible();
    expect(sb.calls.filter((c) => c.method === "PATCH")).toEqual([]);
  });

  test("save fails (server down): general error, stays on the form, name unchanged", async ({ page, sb }) => {
    sb.profileName = "Keep";
    await signedInAtAccount(page);
    await page.getByRole("link", { name: AUTH_COPY.account.profileLink }).click();
    await expect(page.getByLabel(AUTH_COPY.profile.nameLabel)).toHaveValue("Keep");
    sb.profilesDown = true;
    await page.getByLabel(AUTH_COPY.profile.nameLabel).fill("Changed");
    await page.getByRole("button", { name: AUTH_COPY.profile.save }).click();
    await expect(page.getByRole("alert")).toContainText(AUTH_COPY.profile.saveFailed);
    expect(new URL(page.url()).pathname).toBe("/account/profile");
    expect(sb.profileName).toBe("Keep");
  });

  test("no session: a full load of /account/profile (SPA fallback) goes to /login?next=%2Faccount%2Fprofile, signs in, comes back; no profile call before sign-in", async ({ page, sb }) => {
    const res = await page.goto("/account/profile");
    expect(res?.status()).toBe(200);
    await expect(h1(page, "Sign in")).toBeVisible();
    expect(new URL(page.url()).pathname + new URL(page.url()).search).toBe("/login?next=%2Faccount%2Fprofile");
    expect(profileCalls(sb)).toEqual([]);
    await signIn(page);
    await expect(h1(page, AUTH_COPY.profile.title)).toBeVisible();
    expect(new URL(page.url()).pathname).toBe("/account/profile");
  });

  test("a deep /account/ path that is not the profile still gets the SPA, not a server 404", async ({ page }) => {
    const res = await page.goto("/account/nope");
    expect(res?.status()).toBe(200);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  });

  test("Cancel returns to /account without saving", async ({ page, sb }) => {
    await openProfile(page);
    await page.getByLabel(AUTH_COPY.profile.nameLabel).fill("Nope");
    await page.getByRole("link", { name: AUTH_COPY.profile.cancel }).click();
    await expect(h1(page, "Hello")).toBeVisible();
    expect(profileCalls(sb).filter((c) => c.method === "PATCH")).toEqual([]);
  });
});
