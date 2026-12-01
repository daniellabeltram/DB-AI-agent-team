// Agent Console login (C1-C11). /api/console/* is mocked with page.route: there is no Functions runtime under
// `vite preview`. The server-side auth matrix (401/403/lockout/CSRF) is covered by tests/functions/*.
import { expect, test, type Page } from "@playwright/test";
import { expectNoAxeViolations } from "./helpers";

test.use({ serviceWorkers: "block" });

const FAILED = "That didn't work. Check your password and try again.";
const AGENTS = {
  agents: [
    { name: "qa-engineer", persona: "Tess", model: "claude-sonnet-5-5", personality: "## Personality\nYou are **Tess**: skeptical, methodical and kind." },
    { name: "orchestrator", persona: "Conrad", model: "claude-opus-5-5", personality: "Plans the work. <img src=x onerror=\"window.__xss=1\"><script>window.__xss=2</script>" },
    { name: "netlify-engineer", persona: "Nell", model: "claude-haiku-5-5", personality: "Deploys." },
  ],
  budget: { day: "2026-12-01", used: 0, limit: 0 },
};

interface ConsoleMock {
  logins: Array<{ body: unknown; headers: Record<string, string> }>;
  calls: string[];
  /** Headers of the non-GET calls (CSRF). */
  posts: Array<{ url: string; headers: Record<string, string> }>;
}

/** A stateful mock: agents is 401 until a login with the right password has been accepted. */
async function mockConsole(page: Page, opts: { onLogin?: (n: number, password: string) => { status: number; body?: unknown } } = {}): Promise<ConsoleMock> {
  const state: ConsoleMock = { logins: [], calls: [], posts: [] };
  let signedIn = false;
  await page.route("**/api/console/**", async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    state.calls.push(`${req.method()} ${path}`);
    if (req.method() !== "GET") state.posts.push({ url: path, headers: req.headers() });
    if (path === "/api/console/login" && req.method() === "POST") {
      const body = JSON.parse(req.postData() ?? "{}") as { password?: string };
      state.logins.push({ body, headers: req.headers() });
      const r = opts.onLogin?.(state.logins.length, body.password ?? "") ?? { status: body.password === "correct horse battery staple" ? 200 : 401 };
      if (r.status === 200) {
        signedIn = true;
        return route.fulfill({ status: 200, json: r.body ?? { csrfToken: "csrf-test-token", expiresAt: "2026-12-01T20:00:00Z", idleTimeoutSeconds: 1800 }, headers: { "cache-control": "no-store" } });
      }
      return route.fulfill({ status: r.status, json: r.body ?? { error: { code: "invalid_credentials", message: "Invalid." } } });
    }
    if (path === "/api/console/agents") {
      return signedIn ? route.fulfill({ status: 200, json: AGENTS }) : route.fulfill({ status: 401, json: { error: { code: "unauthorized", message: "Unauthorized." } } });
    }
    if (path === "/api/console/logout") {
      signedIn = false;
      return route.fulfill({ status: 204 });
    }
    return route.fulfill({ status: 404, json: { error: { code: "not_found", message: "Not found." } } });
  });
  return state;
}

test.describe("login form (C1-C6, C9, C10)", () => {
  test("page basics: noindex, h1, autofocus on the password field, labelled, no CAPTCHA, not linked from the site", async ({ page }) => {
    await mockConsole(page);
    await page.goto("/console");
    await expect(page.getByRole("heading", { level: 1, name: "Agent Console" })).toBeVisible();
    const field = page.getByLabel("Password", { exact: true });
    await expect(field).toBeFocused();
    await expect(field).toHaveAttribute("type", "password");
    await expect(field).toHaveAttribute("autocomplete", "current-password");
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
    await expect(page).toHaveTitle(/^Agent Console · Daniella Beltram Photography$/);
    // No CAPTCHA, puzzle, image challenge or timer (C5).
    await expect(page.locator("iframe, canvas, img, [class*='captcha' i], [id*='captcha' i]")).toHaveCount(0);
    // No install prompt and no site chrome (C1): the only link is back to the site.
    await expect(page.getByRole("button", { name: /Install|Dismiss install/ })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Planner" })).toHaveCount(0);
    await expectNoAxeViolations(page, "console login");
  });

  test("targets are at least 44 px; Show password toggles aria-pressed and the field type", async ({ page }) => {
    await mockConsole(page);
    await page.goto("/console");
    const field = page.getByLabel("Password", { exact: true });
    const toggle = page.getByRole("button", { name: "Show password" });
    const submit = page.getByRole("button", { name: "Sign in" });
    for (const [name, loc] of [["field", field], ["toggle", toggle], ["Sign in", submit]] as const) {
      expect((await loc.boundingBox())!.height, name).toBeGreaterThanOrEqual(44);
    }
    await expect(toggle).toHaveAttribute("aria-pressed", "false");
    await toggle.click();
    await expect(field).toHaveAttribute("type", "text");
    await expect(page.getByRole("button", { name: "Hide password" })).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("button", { name: "Hide password" }).click();
    await expect(field).toHaveAttribute("type", "password");
  });

  test("paste, drop and the context menu are not blocked (SC 3.3.8)", async ({ page, context }) => {
    await mockConsole(page);
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.goto("/console");
    const field = page.getByLabel("Password", { exact: true });
    // Synthetic events: none of them may be cancelled by the page.
    const prevented = await field.evaluate((el) => {
      const out: Record<string, boolean> = {};
      for (const type of ["paste", "drop", "contextmenu", "copy", "cut"]) {
        const ev = new Event(type, { bubbles: true, cancelable: true });
        el.dispatchEvent(ev);
        out[type] = ev.defaultPrevented;
      }
      return out;
    });
    expect(prevented).toEqual({ paste: false, drop: false, contextmenu: false, copy: false, cut: false });
    // A real paste from the clipboard (what a password manager does) fills the field.
    await page.evaluate(() => navigator.clipboard.writeText("pasted-secret-value"));
    await field.focus();
    await page.keyboard.press("ControlOrMeta+V");
    await expect(field).toHaveValue("pasted-secret-value");
  });

  test("a wrong password shows one generic alert next to the field, clears it and keeps focus", async ({ page }) => {
    const api = await mockConsole(page);
    await page.goto("/console");
    const field = page.getByLabel("Password", { exact: true });
    await field.fill("wrong password");
    await field.press("Enter"); // Tab, type, Enter submits (C9)
    const alert = page.getByRole("alert");
    await expect(alert).toHaveText(FAILED);
    await expect(field).toHaveValue("");
    await expect(field).toBeFocused();
    await expect(field).toHaveAttribute("aria-invalid", "true");
    await expect(field).toHaveAccessibleDescription(FAILED);
    expect(api.logins).toHaveLength(1);
    expect(api.logins[0]!.body).toEqual({ password: "wrong password" });
    await expectNoAxeViolations(page, "console login (error shown)");
  });

  test("every kind of rejection says the same thing: 401 and 400 give the same text (C6)", async ({ page }) => {
    await mockConsole(page, { onLogin: (n) => ({ status: n === 1 ? 401 : 400, body: { error: { code: n === 1 ? "invalid_credentials" : "bad_request", message: n === 1 ? "No." : "Different server text." } } }) });
    await page.goto("/console");
    const field = page.getByLabel("Password", { exact: true });
    await field.fill("one");
    await field.press("Enter");
    await expect(page.getByRole("alert")).toHaveText(FAILED);
    await field.fill("two");
    await field.press("Enter");
    await expect(page.getByRole("alert")).toHaveText(FAILED);
    await expect(page.getByText("Different server text.")).toHaveCount(0);
  });

  test("an empty submit does not call the server and asks for the password", async ({ page }) => {
    const api = await mockConsole(page);
    await page.goto("/console");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByRole("alert")).toHaveText("Enter your password.");
    expect(api.logins).toHaveLength(0);
  });

  test("after a lockout (429) the message is generic, Sign in is aria-disabled and the field stays readable (C7)", async ({ page }) => {
    const api = await mockConsole(page, { onLogin: () => ({ status: 429, body: { error: { code: "rate_limited", message: "x" } } }) });
    await page.goto("/console");
    const field = page.getByLabel("Password", { exact: true });
    await field.fill("whatever");
    await field.press("Enter");
    await expect(page.getByRole("alert")).toHaveText("Too many tries. Please wait a few minutes, then try again.");
    await expect(page.getByRole("button", { name: "Sign in" })).toHaveAttribute("aria-disabled", "true");
    await expect(field).toBeVisible();
    // While paused a further Enter sends nothing.
    await field.fill("again");
    await field.press("Enter");
    expect(api.logins).toHaveLength(1);
  });

  test("offline: a clear message, no crash", async ({ page, context }) => {
    await mockConsole(page);
    await page.goto("/console");
    await expect(page.getByLabel("Password", { exact: true })).toBeVisible(); // the lazy console chunk has loaded
    await context.setOffline(true);
    // Mocked responses would still be delivered while offline, so make the network really fail.
    await page.unroute("**/api/console/**");
    await page.route("**/api/console/**", (r) => r.abort("internetdisconnected"));
    const field = page.getByLabel("Password", { exact: true });
    await field.fill("anything");
    await field.press("Enter");
    await expect(page.getByRole("alert")).toHaveText("You're offline. Signing in needs a connection.");
  });
});

test.describe("sign in and out", () => {
  test("wrong, then right: success shows the agents list, sends JSON only, and later POSTs carry the CSRF token", async ({ page }) => {
    const api = await mockConsole(page);
    await page.goto("/console");
    const field = page.getByLabel("Password", { exact: true });
    await field.fill("wrong");
    await field.press("Enter");
    await expect(page.getByRole("alert")).toHaveText(FAILED);

    await field.fill("correct horse battery staple");
    await field.press("Enter");

    // Focus goes to the console h1 (C8), and the agents are listed with persona, model badge and personality.
    const h1 = page.getByRole("heading", { level: 1, name: "Agent Console" });
    await expect(h1).toBeFocused();
    await expect(page.getByRole("heading", { level: 2, name: "Agents" })).toBeVisible();
    const list = page.getByRole("list").filter({ has: page.getByRole("button", { name: /Chat with/ }) });
    await expect(list.getByRole("listitem")).toHaveCount(3);
    await expect(page.getByRole("button", { name: "Chat with Tess · qa-engineer" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Chat with Conrad · orchestrator" })).toContainText("Opus 5.5");
    await expect(page.getByRole("button", { name: "Chat with Tess · qa-engineer" })).toContainText("Sonnet 5.5");
    await expect(page.getByText("skeptical, methodical and kind")).toBeVisible();
    // The budget line shows that chat and jobs are off at budget 0.
    await expect(page.getByText(/AI budget: 0 tokens a day/)).toBeVisible();
    await expect(page.getByLabel("Password", { exact: true })).toHaveCount(0);

    // The login call: POST, JSON, same-origin, the password only in the body.
    const login = api.logins.at(-1)!;
    expect(login.headers["content-type"]).toContain("application/json");
    expect(login.body).toEqual({ password: "correct horse battery staple" });
    expect(page.url()).not.toContain("correct");
    // Model output is sanitized: the injected <img onerror> and <script> never ran (LLM05).
    expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined();
    await expect(page.locator(".console-agent img, .console-agent script")).toHaveCount(0);
    await expectNoAxeViolations(page, "console (agents list)");

    // Sign out sends the CSRF token from the login response and returns to the form with a notice.
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page.getByRole("status").filter({ hasText: "You're signed out." })).toBeVisible();
    await expect(page.getByLabel("Password", { exact: true })).toBeVisible();
    const logout = api.posts.find((p) => p.url === "/api/console/logout");
    expect(logout?.headers["x-csrf-token"]).toBe("csrf-test-token");
  });

  test("reloading while signed in goes straight to the agents (the cookie is the session)", async ({ page }) => {
    await mockConsole(page);
    await page.goto("/console");
    const field = page.getByLabel("Password", { exact: true });
    await field.fill("correct horse battery staple");
    await field.press("Enter");
    await expect(page.getByRole("heading", { level: 2, name: "Agents" })).toBeVisible();
    await page.reload();
    await expect(page.getByRole("heading", { level: 2, name: "Agents" })).toBeVisible();
  });

  test("a session that ends mid-use returns to the form with a notice (401 on a later call)", async ({ page }) => {
    await mockConsole(page);
    await page.goto("/console");
    const field = page.getByLabel("Password", { exact: true });
    await field.fill("correct horse battery staple");
    await field.press("Enter");
    await expect(page.getByRole("heading", { level: 2, name: "Agents" })).toBeVisible();
    // The session is gone: the next call (sending a chat message) answers 401.
    await page.unroute("**/api/console/**");
    await page.route("**/api/console/**", (r) => r.fulfill({ status: 401, json: { error: { code: "unauthorized", message: "x" } } }));
    await page.getByRole("button", { name: "Chat with Tess · qa-engineer" }).click();
    await page.getByLabel("Message Tess").fill("hello");
    await page.getByRole("button", { name: "Send" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Your session ended. Sign in again to continue." })).toBeVisible();
    await expect(page.getByLabel("Password", { exact: true })).toBeVisible();
  });
});

test("the console is never reachable from the public pages (no link, not in the service worker precache list)", async ({ page, request }) => {
  for (const path of ["/", "/book", "/planner", "/privacy"]) {
    await page.goto(path);
    expect(await page.locator("a[href*='console' i]").count(), path).toBe(0);
  }
  const html = await (await request.get("/")).text();
  expect(html).not.toMatch(/console/i);
  const sw = await (await request.get("/sw.js")).text();
  // The SW lists /console only in its bypass rule, never as something to cache.
  expect(sw).not.toMatch(/precache[^;]*console/i);
});
