// Shared helpers for the Playwright suites. Nothing here touches a real network:
//  - POST /            (Netlify Forms)   -> mockForms()
//  - /api/forecast                       -> mockForecast()   (the real handler runs on the recorded Open-Meteo fixture)
//  - /api/console/*                      -> in console.spec.ts
//  - https://buy.stripe.com/**           -> mockStripe()     (navigation is intercepted; Stripe is never loaded)
// Only synthetic people are used.
import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, test as base, type BrowserContext, type Page, type Route } from "@playwright/test";

/** page.route() or context.route(): use the context when the service worker is allowed (it makes the requests then). */
export type Routable = Pick<Page, "route"> | Pick<BrowserContext, "route">;
import forecastHandler from "../../netlify/functions/forecast.mts";
import miami from "../fixtures/open-meteo-miami-beach-2026-11-30.json" with { type: "json" };

/* ------------------------------ Real CSP (L-1) ------------------------------ */

/** The Content-Security-Policy that netlify.toml sets for "/*". `vite preview` doesn't send it, so we add it. */
export function netlifyCsp(): string {
  const toml = readFileSync(new URL("../../netlify.toml", import.meta.url), "utf8");
  const m = /^\s*Content-Security-Policy\s*=\s*"([^"\n]+)"/m.exec(toml);
  if (!m?.[1]) throw new Error("netlify.toml has no Content-Security-Policy header: the E2E CSP check can't run");
  return m[1];
}

const CSP_MARK = "__CSP_VIOLATION__";

/**
 * Adds the real CSP header to every same-origin document that `vite preview` serves, and records every
 * `securitypolicyviolation` event (the page reports it through console.error with a marker). Returns the list.
 */
export async function enforceNetlifyCsp(context: BrowserContext): Promise<string[]> {
  const csp = netlifyCsp();
  const violations: string[] = [];
  await context.addInitScript((mark: string) => {
    document.addEventListener("securitypolicyviolation", (e) => {
      console.error(`${mark} ${e.violatedDirective} blocked ${e.blockedURI || "inline"} at ${e.sourceFile || location.pathname}:${e.lineNumber}`);
    });
  }, CSP_MARK);
  await context.route(
    (url) => url.origin === "http://localhost:4173",
    async (route) => {
      const req = route.request();
      if (req.resourceType() !== "document" || req.method() !== "GET") return route.fallback();
      const res = await route.fetch();
      return route.fulfill({ response: res, headers: { ...res.headers(), "content-security-policy": csp } });
    },
  );
  const watch = (page: Page) => page.on("console", (m) => { if (m.text().startsWith(CSP_MARK)) violations.push(m.text()); });
  context.pages().forEach(watch);
  context.on("page", watch);
  return violations;
}

/**
 * Every spec imports `test` from here. It is Playwright's test plus an automatic fixture that serves the real CSP and
 * fails the test when the page logs a securitypolicyviolation (inline style, inline script, blocked connect, ...).
 */
export const test = base.extend<{ cspGuard: void }>({
  cspGuard: [
    async ({ context }, use) => {
      const violations = await enforceNetlifyCsp(context);
      await use();
      expect(violations, "CSP violations (netlify.toml policy applied to vite preview)").toEqual([]);
    },
    { auto: true },
  ],
});

/**
 * Known product bugs. A finding is declared with known("F-1 ...", fn): the test is kept, marked test.fixme (skipped,
 * so the gate stays honest and green only for what really works). Run them for real with E2E_RUN_FIXME=1.
 */
export const known: typeof base.fixme = process.env["E2E_RUN_FIXME"] ? (test as unknown as typeof base.fixme) : test.fixme;

export const AXE_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] as const;

/** "Today" in Florida as yyyy-mm-dd, for a given instant (default now). */
export function floridaToday(at: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(at);
}

export function addDays(ymd: string, days: number): string {
  const d = new Date(`${ymd}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Fails the test with a readable list when axe finds anything. Returns the violation count for the report. */
export async function expectNoAxeViolations(page: Page, label: string): Promise<void> {
  const results = await new AxeBuilder({ page } as unknown as ConstructorParameters<typeof AxeBuilder>[0]).withTags([...AXE_TAGS]).analyze();
  const summary = results.violations.map((v) => `${v.id} (${v.impact}): ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`);
  expect(summary, `axe violations on ${label}`).toEqual([]);
}

/* ------------------------------ Netlify Forms ------------------------------ */

export interface FormsMock {
  /** Raw urlencoded bodies of every POST / seen. */
  bodies: string[];
  /** Parsed bodies. */
  posts(): URLSearchParams[];
}

/** Routes POST / (Netlify Forms). GETs of / fall through to vite preview. */
export async function mockForms(page: Routable, respond: (n: number) => { status: number } | "abort" = () => ({ status: 200 })): Promise<FormsMock> {
  const bodies: string[] = [];
  await page.route(
    (url) => url.pathname === "/" && url.origin === "http://localhost:4173",
    async (route: Route) => {
      const req = route.request();
      if (req.method() !== "POST") return route.fallback();
      bodies.push(req.postData() ?? "");
      const r = respond(bodies.length);
      if (r === "abort") return route.abort("failed");
      return route.fulfill({ status: r.status, contentType: "text/html", body: r.status < 300 ? "<p>ok</p>" : "<p>error</p>" });
    },
  );
  return { bodies, posts: () => bodies.map((b) => new URLSearchParams(b)) };
}

/* ---------------------------------- Stripe --------------------------------- */

export interface StripeMock {
  /** Every URL requested on buy.stripe.com (navigation). */
  urls: string[];
}

/** Intercepts buy.stripe.com so Stripe is never loaded, and records the URL. */
export async function mockStripe(page: Routable): Promise<StripeMock> {
  const urls: string[] = [];
  await page.route("https://buy.stripe.com/**", (route) => {
    urls.push(route.request().url());
    return route.fulfill({ status: 200, contentType: "text/html", body: "<title>Stripe (mocked)</title><p>Stripe checkout (mocked)</p>" });
  });
  return { urls };
}

/* --------------------------------- Forecast -------------------------------- */

/** The recorded Miami Beach fixture, re-dated to `date`, so the real handler can score any day. */
function fixtureFor(date: string): unknown {
  const src = structuredClone(miami) as { hourly: Record<string, unknown[]> };
  const day = "2026-12-01"; // second recorded day: 100% low cloud, see tests/functions/forecast.test.ts
  const idx = (src.hourly["time"] as string[]).map((t, i) => (t.startsWith(day) ? i : -1)).filter((i) => i >= 0);
  const out: Record<string, unknown[]> = {};
  for (const [k, v] of Object.entries(src.hourly)) out[k] = idx.map((i) => (k === "time" ? `${date}${(v[i] as string).slice(10)}` : v[i]));
  return { ...src, hourly: out };
}

export interface ForecastMock {
  /** `location|date` of every request that reached the mock. */
  calls: string[];
}

export type ForecastMode = "ok" | "error" | "bad-json";

/**
 * Routes /api/forecast. In "ok" mode the real handler (netlify/functions/forecast.mts) runs in this Node process
 * against the recorded fixture, so the response always has the real C-3 shape. "error" answers like the function
 * does for an upstream failure (502 with sun times, built by the same handler).
 */
export async function mockForecast(page: Routable, mode: () => ForecastMode = () => "ok"): Promise<ForecastMock> {
  const calls: string[] = [];
  await page.route("**/api/forecast?**", async (route) => {
    const url = new URL(route.request().url());
    const location = url.searchParams.get("location") ?? "";
    const date = url.searchParams.get("date") ?? "";
    calls.push(`${location}|${date}`);
    const m = mode();
    if (m === "bad-json") return route.fulfill({ status: 200, contentType: "text/plain", body: "nope" });
    const realFetch = globalThis.fetch;
    const realError = console.error;
    if (m === "error") console.error = () => undefined; // the handler logs the upstream failure kind
    globalThis.fetch = (async () => {
      if (m === "error") return new Response("upstream down", { status: 500 });
      return new Response(JSON.stringify(fixtureFor(date)), { status: 200, headers: { "content-type": "application/json" } });
    }) as typeof fetch;
    try {
      const res = await forecastHandler(new Request(url.toString()));
      return await route.fulfill({ status: res.status, headers: Object.fromEntries(res.headers), body: await res.text() });
    } finally {
      globalThis.fetch = realFetch;
      console.error = realError;
    }
  });
  return { calls };
}

/* ------------------------------- Booking wizard ----------------------------- */

export type E2ePackage = "headshots" | "headshots-rush" | "engagement" | "family" | "graduation" | "adult-birthday" | "baby-toddler" | "kids-birthday" | "real-estate" | "school-play";

export interface BookingAnswers {
  pkg: E2ePackage;
  date: string;
  backup?: string;
  location: string;
  locationName: string;
  adults?: number;
  children?: number;
  name?: string;
  email?: string;
  notes?: string;
}

/** The accessible name of each step-1 card starts with the session name. Rush is not a card: it lives inside Headshots. */
export const PACKAGE_LABEL: Record<Exclude<E2ePackage, "headshots-rush">, RegExp> = {
  headshots: /^Professional Headshots/,
  engagement: /^Engagement Photoshoot/,
  graduation: /^Graduation/,
  "adult-birthday": /^Adult Birthday Parties/,
  family: /^Family Photos/,
  "baby-toddler": /^Baby \/ Toddler Photography/,
  "kids-birthday": /^Kids Birthday Parties/,
  "real-estate": /^Residential Real Estate/,
  "school-play": /^School Plays/,
};

/** D-007 A1 in cents, typed by hand: total / deposit / balance. School Plays has none. */
export const PRICES: Record<Exclude<E2ePackage, "school-play">, { total: string; deposit: string; balance: string; depositLabel: string; totalLabel: string; balanceLabel: string }> = {
  headshots: { total: "20000", deposit: "4000", balance: "16000", totalLabel: "$200.00", depositLabel: "$40.00", balanceLabel: "$160.00" },
  "headshots-rush": { total: "25000", deposit: "5000", balance: "20000", totalLabel: "$250.00", depositLabel: "$50.00", balanceLabel: "$200.00" },
  engagement: { total: "70000", deposit: "14000", balance: "56000", totalLabel: "$700.00", depositLabel: "$140.00", balanceLabel: "$560.00" },
  graduation: { total: "55000", deposit: "11000", balance: "44000", totalLabel: "$550.00", depositLabel: "$110.00", balanceLabel: "$440.00" },
  "adult-birthday": { total: "75000", deposit: "15000", balance: "60000", totalLabel: "$750.00", depositLabel: "$150.00", balanceLabel: "$600.00" },
  family: { total: "45000", deposit: "9000", balance: "36000", totalLabel: "$450.00", depositLabel: "$90.00", balanceLabel: "$360.00" },
  "baby-toddler": { total: "35000", deposit: "7000", balance: "28000", totalLabel: "$350.00", depositLabel: "$70.00", balanceLabel: "$280.00" },
  "kids-birthday": { total: "50000", deposit: "10000", balance: "40000", totalLabel: "$500.00", depositLabel: "$100.00", balanceLabel: "$400.00" },
  "real-estate": { total: "25000", deposit: "5000", balance: "20000", totalLabel: "$250.00", depositLabel: "$50.00", balanceLabel: "$200.00" },
};

export async function expectStep(page: Page, n: number): Promise<void> {
  await expect(page.getByRole("heading", { level: 1 })).toContainText(`Step ${n} of 5`);
}

/** Step 1: picks a card. Rush is chosen with the Delivery radios that appear inside the Headshots card. */
export async function chooseSession(page: Page, pkg: E2ePackage): Promise<void> {
  if (pkg === "headshots-rush") {
    await page.getByRole("radio", { name: PACKAGE_LABEL.headshots }).check({ force: true });
    await page.locator("#headshots-delivery-rush").check({ force: true });
  } else {
    await page.getByRole("radio", { name: PACKAGE_LABEL[pkg] }).check({ force: true });
  }
}

/** Fills the steps before `target` (default 5, the review) and stops on `target`. Assumes `page` is on /book. */
export async function fillToReview(page: Page, a: BookingAnswers, target = 5): Promise<void> {
  await expectStep(page, 1);
  if (target === 1) return;
  await chooseSession(page, a.pkg);
  await page.getByRole("button", { name: "Continue" }).click();

  await expectStep(page, 2);
  if (target === 2) return;
  await page.getByLabel(/^Preferred date/).fill(a.date);
  if (a.backup) await page.getByLabel(/^Backup date/).fill(a.backup);
  await page.getByRole("button", { name: "Continue" }).click();

  await expectStep(page, 3);
  if (target === 3) return;
  await page.getByRole("radio", { name: new RegExp(a.locationName) }).check({ force: true });
  // Wait for the golden-hour card, so forecast_score_shown is what the client really saw.
  await expect(page.getByRole("region", { name: "Golden hour" })).toContainText("Arrive by");
  await expect(page.getByRole("region", { name: "Golden hour" })).not.toHaveAttribute("aria-busy", "true");
  await page.getByRole("button", { name: "Continue" }).click();

  await expectStep(page, 4);
  if (target === 4) return;
  const adults = a.adults ?? 2;
  for (let i = 2; i < adults; i++) await page.getByRole("button", { name: "More adults" }).click();
  for (let i = 0; i < (a.children ?? 0); i++) await page.getByRole("button", { name: "More children" }).click();
  await page.getByLabel(/^Your name/).fill(a.name ?? "Test Client");
  await page.getByRole("textbox", { name: /^Email/ }).fill(a.email ?? "test.client+shoot@example.com");
  if (a.notes) await page.getByLabel(/^Anything else Daniella should know/).fill(a.notes);
  await page.getByRole("checkbox", { name: /happy for Daniella/ }).check({ force: true });
  await page.getByRole("button", { name: "Continue" }).click();

  await expectStep(page, 5);
}

/** Every saved draft in the app's IndexedDB (the offline queue). */
export async function readAllDrafts(page: Page): Promise<unknown[]> {
  return page.evaluate(
    () =>
      new Promise<unknown[]>((resolve, reject) => {
        void indexedDB.databases().then((dbs) => {
          const name = dbs[0]?.name;
          if (!name) return resolve([]);
          const req = indexedDB.open(name);
          req.onerror = () => reject(req.error);
          req.onsuccess = () => {
            const db = req.result;
            const store = db.objectStoreNames[0];
            if (!store) return resolve([]);
            const all = db.transaction(store).objectStore(store).getAll();
            all.onsuccess = () => resolve(all.result as unknown[]);
            all.onerror = () => reject(all.error);
          };
        });
      }),
  );
}
