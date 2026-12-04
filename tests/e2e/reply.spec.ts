// D-010 Part 1: the /reply page (accept-decline-security R1-1, R1-6 to R1-13) and the wizard-to-reply chain.
// `vite preview` has no /reply rewrite (netlify.toml has it), so the page is opened as /reply.html. After load the page
// replaces its own URL with /reply, which is what the owner sees on Netlify. Synthetic people only.
import { readFileSync } from "node:fs";
import { expect, type Page } from "@playwright/test";
import { addDays, expectNoAxeViolations, fillToReview, floridaToday, mockForecast, mockForms, mockStripe, test } from "./helpers";

// The service worker is covered by tests/unit/sw-routing.test.ts. Here it would only hide requests from page.route/page.on.
test.use({ serviceWorkers: "block" });

const ORIGIN = "http://localhost:4173";
const REF = "PB-20261221-K7Q3";
const EMAIL = "alex+photos@example.com";
const NAME = "Alex Example";
const GENERIC = "This reply link looks wrong. Use Reply in your mail app instead.";
const NONE = "Open the link from the booking email again.";

/* ------------------------------ helpers ------------------------------ */

function frag(over: Partial<Record<"v" | "a" | "r" | "e" | "n", string>> = {}, extra: Array<[string, string]> = []): string {
  const base = { v: "1", a: "accept", r: REF, e: EMAIL, n: NAME, ...over };
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(base)) p.set(k, v);
  for (const [k, v] of extra) p.append(k, v);
  return `#${p.toString()}`;
}

/** The reply CSP of netlify.toml for /reply.html (the block that has no other path). */
function replyCsp(): string {
  const toml = readFileSync(new URL("../../netlify.toml", import.meta.url), "utf8");
  const m = /for\s*=\s*"\/reply\.html"[\s\S]*?Content-Security-Policy\s*=\s*"([^"\n]+)"/.exec(toml);
  if (!m?.[1]) throw new Error("netlify.toml has no Content-Security-Policy for /reply.html");
  return m[1];
}

/**
 * The shared fixture already adds the site-wide CSP to every document. On Netlify /reply gets that policy AND the reply policy
 * (the browser enforces both), so the test serves both, comma-joined. Violations still fail the test through the fixture.
 */
async function serveReplyCsp(page: Page): Promise<void> {
  const reply = replyCsp();
  await page.route(`${ORIGIN}/reply.html`, async (route) => {
    const res = await route.fetch();
    const site = res.headers()["content-security-policy"];
    await route.fulfill({ response: res, headers: { ...res.headers(), "content-security-policy": site ? `${site}, ${reply}` : reply } });
  });
}

async function open(page: Page, hash: string): Promise<void> {
  await serveReplyCsp(page);
  await page.goto(`/reply.html${hash}`);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
}

const choice = (page: Page, name: RegExp) => page.getByRole("radio", { name });

/** Every mailto: link in the page. */
const mailtos = (page: Page) => page.locator('a[href^="mailto:" i]');

interface Draft { to: string; keys: string[]; subject: string; body: string; raw: string }

async function draftOf(page: Page): Promise<Draft> {
  const href = (await mailtos(page).getAttribute("href"))!;
  const q = href.indexOf("?");
  const to = href.slice("mailto:".length, q);
  const rawQuery = href.slice(q + 1);
  const params = new URLSearchParams(rawQuery);
  return { to, keys: [...params.keys()], subject: params.get("subject") ?? "", body: params.get("body") ?? "", raw: href };
}

/** Everything a page loaded, so a test can prove it asked for nothing but its own files. */
function watchRequests(page: Page): { urls: string[]; methods: string[] } {
  const seen = { urls: [] as string[], methods: [] as string[] };
  page.on("request", (r) => { seen.urls.push(r.url()); seen.methods.push(r.method()); });
  return seen;
}

/* ------------------------------ a valid link ------------------------------ */

test.describe("/reply with a valid fragment", () => {
  test("shows the recipient large, three radios and a disabled draft until a choice is made", async ({ page }) => {
    await open(page, frag());
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Accept this request");
    await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
    await expect(page.locator("main")).toContainText(REF);
    // The recipient, in plain text, in the large box (R1-10). Not the name, which is only for the greeting.
    const recipient = page.locator(".recipient");
    await expect(recipient).toHaveText(EMAIL);
    const size = await recipient.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
    expect(size).toBeGreaterThanOrEqual(22);
    await expect(page.locator("main")).toContainText("Check this is the email in the booking");
    // Three radios in one group, none checked.
    const radios = page.getByRole("radio");
    await expect(radios).toHaveCount(3);
    for (const r of await radios.all()) await expect(r).not.toBeChecked();
    await expect(choice(page, /Deposit received in Stripe/)).toBeVisible();
    await expect(choice(page, /No deposit yet/)).toBeVisible();
    await expect(choice(page, /School Plays quote/)).toBeVisible();
    // The draft control is disabled and is not a link: no mailto: anywhere yet.
    await expect(mailtos(page)).toHaveCount(0);
    await expect(page.locator('[aria-disabled="true"]')).toHaveText("Open email draft");
    await expect(page.getByRole("link")).toHaveCount(0);
  });

  test("a choice gives exactly one mailto link with only subject and body, CRLF line breaks and no URL in the body", async ({ page }) => {
    await open(page, frag());
    await choice(page, /Deposit received in Stripe/).check({ force: true });
    await expect(mailtos(page)).toHaveCount(1);
    await expect(page.getByRole("link", { name: "Open email draft" })).toBeVisible();
    await expect(page.locator('[aria-disabled="true"]')).toHaveCount(0);
    const d = await draftOf(page);
    expect(d.to).toBe(EMAIL); // the validated address, in the path, as is (RFC 6068)
    expect(d.keys).toEqual(["subject", "body"]); // never to, cc, bcc, in-reply-to (R1-7)
    expect(d.raw).not.toMatch(/[?&](?:to|cc|bcc|in-reply-to)=/i);
    expect(d.raw.match(/\?/g)).toHaveLength(1);
    expect(d.raw.length).toBeLessThanOrEqual(2000);
    expect(d.subject).toContain(REF);
    expect(d.subject).not.toContain("Alex"); // the name is for the greeting only
    expect(d.body.startsWith("Hi Alex Example,\r\n")).toBe(true);
    expect(d.body).toContain("\r\n"); // CRLF
    expect(d.body).not.toMatch(/(?<!\r)\n/); // and no bare LF
    expect(d.body).not.toMatch(/(?<!\n)\r(?!\n)/);
    expect(d.body).not.toMatch(/https?:|www\.|:\/\/|\$/i); // no URL, no price
    // Switching the choice swaps the draft: still exactly one link.
    await choice(page, /No deposit yet/).check({ force: true });
    await expect(mailtos(page)).toHaveCount(1);
    expect((await draftOf(page)).subject).toContain(REF);
    // Nothing happened by itself: still on the page.
    expect(new URL(page.url()).pathname).toBe("/reply");
  });

  test("Decline writes a decline draft; the refund promise is in the text, never a link", async ({ page }) => {
    await open(page, frag({ a: "decline" }));
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Decline this request");
    await choice(page, /Deposit received in Stripe/).check({ force: true });
    const d = await draftOf(page);
    expect(d.keys).toEqual(["subject", "body"]);
    expect(d.body).toMatch(/refund/i);
    expect(d.body).not.toMatch(/https?:|\$/i);
  });

  test("the URL becomes /reply at once and the fragment is gone; a reload says to open the email link again", async ({ page, context }) => {
    // A reload of /reply needs the Netlify rewrite, which vite preview doesn't have: serve reply.html for it.
    await context.route(`${ORIGIN}/reply`, async (route) => {
      const res = await route.fetch({ url: `${ORIGIN}/reply.html` });
      await route.fulfill({ response: res });
    });
    await open(page, frag());
    expect(page.url()).toBe(`${ORIGIN}/reply`);
    expect(await page.evaluate(() => location.hash)).toBe("");
    expect(await page.evaluate(() => history.length)).toBeLessThanOrEqual(2);
    await page.reload();
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.locator("main")).toContainText(NONE);
    await expect(page.getByRole("radio")).toHaveCount(0);
    await expect(mailtos(page)).toHaveCount(0);
    expect(page.url()).toBe(`${ORIGIN}/reply`);
  });

  test("an empty hash shows the open-the-email-again state, not an error", async ({ page }) => {
    await open(page, "");
    await expect(page.locator("main")).toContainText(NONE);
    await expect(page.locator("main")).not.toContainText(GENERIC);
  });

  test("the page asks for nothing: no password field, no form, no link, no input except the three radios", async ({ page }) => {
    await open(page, frag());
    await expect(page.locator('input:not([type="radio"]), textarea, select, form, a[href]')).toHaveCount(0);
    await expect(page.locator("main")).toContainText("This page never asks for a password");
    const text = (await page.locator("main").innerText()).toLowerCase();
    expect(text).not.toContain("sign in");
    expect(text).not.toContain("session expired");
  });

  test("no network request beyond its own assets, and no write method", async ({ page }) => {
    const seen = watchRequests(page);
    await open(page, frag());
    await choice(page, /Deposit received in Stripe/).check({ force: true });
    await expect(mailtos(page)).toHaveCount(1);
    await page.waitForLoadState("networkidle");
    expect(seen.urls.length).toBeGreaterThan(0);
    for (const u of seen.urls) {
      const url = new URL(u);
      expect(url.origin, u).toBe(ORIGIN);
      expect(`${url.pathname}`, u).toMatch(/^\/(?:reply\.html|assets\/(?:reply|config)-[A-Za-z0-9_-]+\.(?:js|css))$/);
      expect(url.search, u).toBe("");
      expect(u, "the fragment never leaves the browser").not.toContain(REF);
    }
    expect(new Set(seen.methods)).toEqual(new Set(["GET"]));
    // No storage of any kind (R1-13).
    const store = await page.evaluate(async () => ({
      local: localStorage.length,
      session: sessionStorage.length,
      cookie: document.cookie,
      caches: (await caches.keys()).length,
      dbs: (await indexedDB.databases()).length,
    }));
    expect(store).toEqual({ local: 0, session: 0, cookie: "", caches: 0, dbs: 0 });
  });
});

/* ------------------------------ a tampered link ------------------------------ */

test.describe("/reply with a tampered fragment: one generic message, no echo, no draft", () => {
  const ZW = "​";
  const cases: Array<[string, string]> = [
    ["an extra ?bcc key", frag({}, [["bcc", "someone@example.net"]])],
    ["a bcc smuggled in the email value", frag({ e: `${EMAIL}?bcc=someone@example.net` })],
    ["%0D%0A in the email", frag({ e: "alex@example.com\r\nbcc:someone@example.net" })],
    ["%0D%0A in the name", frag({ n: "Alex\r\nBcc: someone@example.net" })],
    ["a fullwidth @ in the email", frag({ e: "alex＠example.com" })],
    ["the owner's own address", frag({ e: "daniellabeltramphotography@gmail.com" })],
    ["the owner's address with dots and a +tag", frag({ e: "daniella.beltram.photography+x@gmail.com" })],
    ["our own host", frag({ e: "someone@photobooking-beltram.netlify.app" })],
    ["an extra key", frag({}, [["x", "1"]])],
    ["a repeated key", frag({}, [["a", "decline"]])],
    ["a missing key", "#v=1&a=accept&r=" + REF + "&e=" + encodeURIComponent(EMAIL)],
    ["a wrong version", frag({ v: "2" })],
    ["an unknown action", frag({ a: "refund" })],
    ["a homoglyph domain (Cyrillic a)", frag({ e: "alex@exаmple.com" })],
    ["a homoglyph local part (Cyrillic a)", frag({ e: "аlex@example.com" })],
    ["an xn-- label", frag({ e: "alex@xn--exmple-cua.com" })],
    ["a bidi override in the name", frag({ n: "Alex ‮elpmaxe" })],
    ["a zero-width space in the name", frag({ n: `Al${ZW}ex` })],
    ["a URL in the name", frag({ n: "Alex https://evil.example" })],
    ["a bad ref", frag({ r: "PB-20261340-K7Q3" })],
    ["a ref with a lower-case suffix", frag({ r: "PB-20261221-k7q3" })],
    ["over 600 characters", frag({ n: "A".repeat(700) })],
    ["exactly one character over 600", `#${"x".repeat(600)}`],
  ];

  for (const [label, hash] of cases) {
    test(`${label}`, async ({ page }) => {
      const seen = watchRequests(page);
      await open(page, hash);
      await expect(page.locator("main")).toContainText(GENERIC);
      // No echo: nothing the link carried appears anywhere in the page, the title or the address bar.
      const html = await page.content();
      for (const secret of ["someone@example.net", "bcc", "evil.example", "elpmaxe", "example.com", "photography+x", "refund", "xn--", REF, "Alex", "alex"]) {
        expect(html.toLowerCase().includes(secret.toLowerCase()), `echoed "${secret}"`).toBe(false);
      }
      expect(await page.title()).toBe("Reply to a booking request");
      expect(page.url()).toBe(`${ORIGIN}/reply`);
      // No draft and no controls to make one.
      await expect(mailtos(page)).toHaveCount(0);
      await expect(page.getByRole("radio")).toHaveCount(0);
      await expect(page.locator(".recipient")).toHaveCount(0);
      expect(seen.urls.every((u) => new URL(u).origin === ORIGIN)).toBe(true);
    });
  }

  test("a name with accents and an apostrophe is still accepted (the allow-list is not too tight)", async ({ page }) => {
    await open(page, frag({ n: "Zoë O’Brien-Nguyễn" }));
    await expect(page.getByRole("radio")).toHaveCount(3);
    await choice(page, /No deposit yet/).check({ force: true });
    expect((await draftOf(page)).body.startsWith("Hi Zoë O’Brien-Nguyễn,")).toBe(true);
  });
});

/* ------------------------------ accessibility ------------------------------ */

test.describe("/reply accessibility", () => {
  const states: Array<[string, string, boolean]> = [
    ["valid, nothing chosen", frag(), false],
    ["valid, a choice made", frag({ a: "decline" }), true],
    ["tampered", frag({ e: "alex＠example.com" }), false],
    ["no fragment", "", false],
  ];

  for (const scheme of ["light", "dark"] as const) {
    for (const [label, hash, choose] of states) {
      test(`axe clean: ${label}, ${scheme}`, async ({ page }) => {
        await page.emulateMedia({ colorScheme: scheme });
        await open(page, hash);
        if (choose) {
          await choice(page, /Deposit received in Stripe/).check({ force: true });
          await expect(mailtos(page)).toHaveCount(1);
        }
        await expectNoAxeViolations(page, `/reply (${label}, ${scheme})`);
      });
    }
  }

  for (const scheme of ["light", "dark"] as const) {
    test(`320 px wide at 200% text: no horizontal scroll, axe clean, targets >= 24 px (${scheme})`, async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 640 });
      await page.emulateMedia({ colorScheme: scheme });
      await open(page, frag());
      await choice(page, /Deposit received in Stripe/).check({ force: true });
      // CSP forbids addStyleTag; a constructed stylesheet is what a larger-text setting amounts to (tests/e2e/layout.spec.ts).
      await page.evaluate(() => {
        const sheet = new CSSStyleSheet();
        sheet.replaceSync("html { font-size: 200% !important; }");
        document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
      });
      const m = await page.evaluate(() => ({ w: document.documentElement.clientWidth, sw: document.documentElement.scrollWidth }));
      expect(m.sw, `scrollWidth ${m.sw} > clientWidth ${m.w}`).toBeLessThanOrEqual(m.w);
      await expectNoAxeViolations(page, `/reply 320px 200% (${scheme})`);
      for (const loc of [page.getByRole("link", { name: "Open email draft" }), ...(await page.getByRole("radio").all())]) {
        const b = (await loc.boundingBox())!;
        expect(b.width).toBeGreaterThanOrEqual(24);
        expect(b.height).toBeGreaterThanOrEqual(24);
      }
      // The recipient is still fully visible, not clipped (R1-10).
      const r = (await page.locator(".recipient").boundingBox())!;
      expect(r.x).toBeGreaterThanOrEqual(0);
      expect(r.x + r.width).toBeLessThanOrEqual(m.w + 1);
    });
  }

  test("keyboard: Tab reaches the radios, Space picks one, then the draft link; focus is visible", async ({ page, browserName }) => {
    void browserName;
    await open(page, frag());
    await page.keyboard.press("Tab");
    await expect(page.getByRole("radio").first()).toBeFocused();
    await page.keyboard.press("Space");
    await expect(choice(page, /Deposit received in Stripe/)).toBeChecked();
    await expect(mailtos(page)).toHaveCount(1);
    await page.keyboard.press("Tab");
    // Radios in one group are one tab stop, so the next stop is the draft link.
    await expect(page.getByRole("link", { name: "Open email draft" })).toBeFocused();
    const outline = await page.getByRole("link", { name: "Open email draft" }).evaluate((el) => getComputedStyle(el).outlineStyle);
    expect(outline).not.toBe("none");
  });
});

/* ------------------------------ wizard -> email link -> reply ------------------------------ */

test.describe("wizard to reply, end to end", () => {
  const DATE = addDays(floridaToday(), 30);
  /** The fragment of a link from the POST body, after checking it points at the real /reply page. `open` adds /reply.html (vite preview has no rewrite). */
  const toLocal = (link: string): string => {
    const u = new URL(link);
    expect(`${u.origin}${u.pathname}`).toBe("https://photobooking-beltram.netlify.app/reply");
    return u.hash;
  };

  test("a priced session (Engagement): reply_accept from the POST opens a draft that names the ref and has no $ or http", async ({ page }) => {
    const forms = await mockForms(page);
    const stripe = await mockStripe(page);
    await mockForecast(page);
    await page.goto("/book");
    await fillToReview(page, { pkg: "engagement", date: DATE, location: "boynton-beach", locationName: "Boynton Beach", name: "Chain Tester", email: "chain.tester+a@example.com" });
    await page.getByRole("checkbox", { name: "I agree to the deposit terms" }).check({ force: true });
    await page.getByRole("button", { name: /^Pay \$140\.00 deposit/ }).click();
    await page.waitForURL("https://buy.stripe.com/**");
    expect(stripe.urls).toHaveLength(1);
    expect(forms.bodies).toHaveLength(1);
    const body = forms.posts()[0]!;
    const ref = body.get("booking_ref")!;
    const accept = body.get("reply_accept")!;
    expect(accept).toContain("a=accept");

    await open(page, toLocal(accept));
    await expect(page.locator(".recipient")).toHaveText("chain.tester+a@example.com");
    await expect(page.locator("main")).toContainText(ref);
    await choice(page, /Deposit received in Stripe/).check({ force: true });
    const d = await draftOf(page);
    expect(d.to).toBe("chain.tester+a@example.com");
    expect(d.subject).toContain(ref);
    expect(d.body.startsWith("Hi Chain Tester,")).toBe(true);
    expect(d.body).not.toContain("$");
    expect(d.body).not.toContain("http");
    expect(d.keys).toEqual(["subject", "body"]);

    // The Decline link from the same POST goes to the same person.
    await open(page, toLocal(body.get("reply_decline")!));
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Decline this request");
    await expect(page.locator(".recipient")).toHaveText("chain.tester+a@example.com");
  });

  test("a School Plays quote request: reply_accept opens a quote draft with the ref, no $ and no http", async ({ page }) => {
    const forms = await mockForms(page);
    const stripe = await mockStripe(page);
    await mockForecast(page);
    await page.goto("/book");
    await fillToReview(page, { pkg: "school-play", date: DATE, location: "boynton-beach", locationName: "Boynton Beach", name: "Quote Chain", email: "quote.chain@example.com" });
    await page.locator("#send-quote").click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Request received");
    expect(stripe.urls).toHaveLength(0);
    expect(forms.bodies).toHaveLength(1);
    const body = forms.posts()[0]!;
    expect(body.get("package")).toBe("school-play");
    const ref = body.get("booking_ref")!;

    await open(page, toLocal(body.get("reply_accept")!));
    await expect(page.locator(".recipient")).toHaveText("quote.chain@example.com");
    await choice(page, /School Plays quote/).check({ force: true });
    const d = await draftOf(page);
    expect(d.subject).toContain(ref);
    expect(d.subject).toContain("School Plays");
    expect(d.body).not.toContain("$");
    expect(d.body).not.toContain("http");
    expect(d.body).not.toMatch(/\bdeposit has arrived\b/i); // a quote request never says a deposit arrived
    expect(d.keys).toEqual(["subject", "body"]);
  });
});
