// Price list of 2026-12 (D-007 amendment A1): the Headshots Delivery group (Standard or Rush), the School Plays quote
// request, and axe plus overflow checks on the new views at the phone profile, 320 px, and 320 px at 200% text.
// Nothing here touches a real network: Netlify Forms and Stripe are mocked, and only synthetic people are used.
import { expect, type Page } from "@playwright/test";
import { addDays, chooseSession, expectNoAxeViolations, expectStep, fillToReview, floridaToday, mockForecast, mockForms, mockStripe, test, type E2ePackage } from "./helpers";

test.use({ serviceWorkers: "block" });

const DATE = addDays(floridaToday(), 30);
const where = { date: DATE, location: "boynton-beach", locationName: "Boynton Beach" } as const;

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
    return sw > w ? `scrollWidth ${sw} > clientWidth ${w}` : null;
  });
}

const payPath = (pkg: string): string => `/test_TODO_owner_${pkg.replace(/-/g, "_")}`;

/* ------------------------------ Headshots Delivery ------------------------------ */

test.describe("Headshots Delivery group", () => {
  test("step 1: eight cards, no rush card, price line '$200 or $250 rush'", async ({ page }) => {
    await mockForecast(page);
    await page.goto("/book");
    await expect(page.locator("label.choice-card")).toHaveCount(8);
    await expect(page.locator('input[name="package"][value="headshots-rush"]')).toHaveCount(0); // Rush is not a card
    await expect(page.locator("label.choice-card").first().locator(".choice-card__price")).toHaveText("$200 or $250 rush");
    await expect(page.getByRole("group", { name: "Delivery" })).toHaveCount(0);
  });

  test("selecting Headshots shows Delivery right after the card (Standard default); another card removes it", async ({ page }) => {
    await mockForecast(page);
    await page.goto("/book");
    await page.getByRole("radio", { name: /^Professional Headshots/ }).check({ force: true });
    const group = page.getByRole("group", { name: "Delivery" });
    await expect(group).toBeVisible();
    const std = page.locator("#headshots-delivery-standard");
    const rush = page.locator("#headshots-delivery-rush");
    await expect(std).toBeChecked();
    await expect(rush).not.toBeChecked();
    // Directly after the Headshots card, before the Engagement card.
    const order = await page.evaluate(() => {
      const kids = [...document.querySelector("#g-package")!.children];
      const card = kids.findIndex((k) => k.matches("label.choice-card") && k.querySelector("#package-headshots"));
      return { next: kids[card + 1]?.tagName, nextHasDelivery: !!kids[card + 1]?.querySelector("#headshots-delivery-standard") || kids[card + 1]?.id.startsWith("g-headshots_delivery") };
    });
    expect(order).toEqual({ next: "FIELDSET", nextHasDelivery: true });
    await expect(page.getByText("Two delivery options: Standard $200, or Rush $250. Standard is selected.")).toBeAttached();

    await page.getByRole("radio", { name: /^Engagement Photoshoot/ }).check({ force: true });
    await expect(group).toHaveCount(0);
  });

  test("Rush announces itself, and Standard goes back; the hint follows", async ({ page }) => {
    await mockForecast(page);
    await page.goto("/book");
    await page.getByRole("radio", { name: /^Professional Headshots/ }).check({ force: true });
    await page.locator("#headshots-delivery-rush").check({ force: true });
    await expect(page.getByText("Rush selected. $250, with a $50 deposit today.")).toBeAttached();
    await expect(page.locator("#headshots-delivery-hint")).toHaveText("$250, with a $50 deposit today.");
    await page.locator("#headshots-delivery-standard").check({ force: true });
    await expect(page.getByText("Standard selected. $200, with a $40 deposit today.")).toBeAttached();
  });

  test("re-selecting the Headshots card keeps Rush, and a reload keeps Rush", async ({ page }) => {
    await mockForecast(page);
    await page.goto("/book");
    await page.getByRole("radio", { name: /^Professional Headshots/ }).check({ force: true });
    await page.locator("#headshots-delivery-rush").check({ force: true });
    await page.getByRole("radio", { name: /^Professional Headshots/ }).click({ force: true });
    await expect(page.locator("#headshots-delivery-rush")).toBeChecked();
    await page.reload();
    await expect(page.locator("#headshots-delivery-rush")).toBeChecked();
  });

  test("/book?package=headshots-rush preselects Rush", async ({ page }) => {
    await mockForecast(page);
    await page.goto("/book?package=headshots-rush");
    await expect(page.getByRole("radio", { name: /^Professional Headshots/ })).toBeChecked();
    await expect(page.locator("#headshots-delivery-rush")).toBeChecked();
    await expect(page.locator("#headshots-delivery-standard")).not.toBeChecked();
  });

  test("the home Rush sub-link opens the wizard on Rush", async ({ page }) => {
    await mockForecast(page);
    await page.goto("/");
    await page.getByRole("link", { name: /Rush delivery/ }).click();
    await expect(page.locator("#headshots-delivery-rush")).toBeChecked();
  });

  for (const delivery of ["headshots", "headshots-rush"] as const) {
    const [total, dep, bal, label] = delivery === "headshots" ? ["20000", "4000", "16000", "$40.00"] : ["25000", "5000", "20000", "$50.00"];
    const other = delivery === "headshots" ? "headshots-rush" : "headshots";
    test(`${delivery}: the POST has the right package and cents, headshots_delivery is never sent, and Stripe gets that package's own link`, async ({ page }) => {
      const forms = await mockForms(page);
      const stripe = await mockStripe(page);
      await mockForecast(page);
      await page.goto("/book");
      await fillToReview(page, { pkg: delivery, ...where });
      await expect(page.getByRole("button", { name: `Pay ${label} deposit with Stripe` })).toBeVisible();
      await page.getByRole("checkbox", { name: "I agree to the deposit terms" }).check({ force: true });
      await page.getByRole("button", { name: /deposit with Stripe/ }).click();
      await page.waitForURL("https://buy.stripe.com/**");
      expect(forms.bodies).toHaveLength(1);
      const b = forms.posts()[0]!;
      expect([b.get("package"), b.get("total_cents"), b.get("deposit_cents"), b.get("balance_cents")]).toEqual([delivery, total, dep, bal]);
      expect(b.has("headshots_delivery")).toBe(false);
      expect(forms.bodies[0]).not.toContain("headshots_delivery");
      expect(forms.bodies[0]).not.toContain("delivery");
      expect(stripe.urls).toHaveLength(1);
      expect(new URL(stripe.urls[0]!).pathname).toBe(payPath(delivery));
      expect(new URL(stripe.urls[0]!).pathname).not.toBe(payPath(other));
      expect(new URL(stripe.urls[0]!).searchParams.get("client_reference_id")).toBe(b.get("booking_ref"));
    });
  }

  test("Change from review to Rush updates the amounts, then Pay uses the Rush link", async ({ page }) => {
    const forms = await mockForms(page);
    const stripe = await mockStripe(page);
    await mockForecast(page);
    await page.goto("/book");
    await fillToReview(page, { pkg: "headshots", ...where });
    const price = page.getByRole("region", { name: "Price summary" });
    await expect(price).toContainText("$200.00");
    await expect(price).toContainText("$160.00");
    await expect(page.getByRole("button", { name: "Pay $40.00 deposit with Stripe" })).toBeVisible();
    await page.getByRole("link", { name: /^Change\s+session/ }).click();
    await expectStep(page, 1);
    await page.locator("#headshots-delivery-rush").check({ force: true });
    await page.getByRole("button", { name: "Continue" }).click();
    await expectStep(page, 5);
    await expect(price).toContainText("$250.00");
    await expect(price).toContainText("$200.00");
    await expect(page.getByRole("button", { name: "Pay $50.00 deposit with Stripe" })).toBeVisible();
    await expect(page.getByText("Your session total is now $250.00. Deposit $50.00.")).toBeAttached();
    await page.getByRole("checkbox", { name: "I agree to the deposit terms" }).check({ force: true });
    await page.getByRole("button", { name: /deposit with Stripe/ }).click();
    await page.waitForURL("https://buy.stripe.com/**");
    expect(forms.posts()[0]!.get("package")).toBe("headshots-rush");
    expect(forms.posts()[0]!.get("deposit_cents")).toBe("5000");
    expect(new URL(stripe.urls[0]!).pathname).toBe(payPath("headshots-rush"));
  });
});

/* ------------------------------ School Plays quote request ------------------------------ */

async function toQuoteReview(page: Page): Promise<void> {
  await mockForecast(page);
  await page.goto("/book");
  await fillToReview(page, { pkg: "school-play", ...where, name: "Quote Tester", email: "quote.tester@example.com" });
}

test.describe("School Plays quote request", () => {
  test("step 5: 'Review & send', What happens next, and no price list, terms checkbox, Pay button or Stripe text", async ({ page }) => {
    await toQuoteReview(page);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Step 5 of 5 · Review & send");
    await expect(page.getByRole("heading", { level: 2, name: "What happens next" })).toBeVisible();
    await expect(page.locator("dl.price-list")).toHaveCount(0);
    await expect(page.getByRole("checkbox", { name: /deposit terms/ })).toHaveCount(0);
    await expect(page.locator("#pay-button")).toHaveCount(0);
    await expect(page.locator("#send-quote")).toHaveText("Send quote request");
    const text = await page.locator("main").innerText();
    expect(text).not.toMatch(/Stripe|checkout/i);
    expect(text).not.toMatch(/\$\d/);
    expect(text).not.toMatch(/30\s?%|20\s?%/);
  });

  test("a click sends once: aria-busy and disabled while sending, and a double click makes one request", async ({ page }) => {
    let posts = 0;
    await page.route(
      (u) => u.pathname === "/" && u.origin === "http://localhost:4173",
      async (route) => {
        if (route.request().method() !== "POST") return route.fallback();
        posts += 1;
        await new Promise((r) => setTimeout(r, 600));
        return route.fulfill({ status: 200, contentType: "text/html", body: "<p>ok</p>" });
      },
    );
    await mockStripe(page);
    await toQuoteReview(page);
    const send = page.locator("#send-quote");
    await send.dblclick();
    await expect(send).toHaveAttribute("aria-busy", "true");
    await expect(send).toBeDisabled();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Request received");
    expect(posts).toBe(1);
  });

  test("2xx: the POST has package=school-play and no amounts, terms or event_hours; no navigation; Request received has focus; storage cleared", async ({ page }) => {
    const forms = await mockForms(page);
    const stripe = await mockStripe(page);
    await toQuoteReview(page);
    const before = page.url();
    await page.locator("#send-quote").click();
    const h1 = page.getByRole("heading", { level: 1 });
    await expect(h1).toHaveText("Request received");
    await expect(h1).toBeFocused();
    expect(page.url()).toBe(before);
    expect(stripe.urls).toHaveLength(0);
    expect(forms.bodies).toHaveLength(1);
    const b = forms.posts()[0]!;
    expect(b.get("form-name")).toBe("booking");
    expect(b.get("bot-field")).toBe("");
    expect(b.get("package")).toBe("school-play");
    expect(b.get("subject")).toMatch(/^Quote request PB-/);
    for (const f of ["total_cents", "deposit_cents", "balance_cents", "terms_accepted", "event_hours"]) expect(b.get(f) ?? "", f).toBe("");
    const text = await page.locator("main").innerText();
    expect(text).not.toMatch(/\b(Booked|Confirmed)\b/i);
    expect(text).not.toMatch(/Stripe/);
    expect(text).toMatch(/PB-\d{8}-[A-Z0-9]{4}/);
    // Nothing the client typed is kept on the device, and no booking ref is left for the next request (N-1).
    const stored = await page.evaluate(() => JSON.stringify({ ...sessionStorage }));
    expect(stored).not.toContain("quote.tester@example.com");
    expect(stored).not.toContain("Quote Tester");
    expect(stored).not.toContain("pb-wizard");
    expect(stored).not.toContain("pendingBookingRef");
    expect(stored).not.toContain("lastBookingRef");
    expect(stored).not.toContain("lastBookingPackage");
  });

  test("500: input is kept, the failed message shows (never 'Nothing was charged'), Email Daniella appears after 3 failures", async ({ page }) => {
    const forms = await mockForms(page, () => ({ status: 500 }));
    const stripe = await mockStripe(page);
    await toQuoteReview(page);
    const send = page.locator("#send-quote");
    const alert = page.getByRole("alert").filter({ hasText: "We couldn't send your request just now" });
    const mail = alert.getByRole("link", { name: "Or email Daniella" });
    for (let i = 1; i <= 3; i++) {
      await send.click();
      await expect(alert).toBeVisible();
      await expect(alert).toBeFocused();
      await expect(alert).not.toContainText("Nothing was charged");
      await expect(send).toBeEnabled();
      if (i < 3) await expect(mail).toHaveCount(0);
    }
    await expect(mail).toHaveAttribute("href", /^mailto:/);
    expect(forms.bodies).toHaveLength(3);
    expect(stripe.urls).toHaveLength(0);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Step 5 of 5 · Review & send");
    await expect(page.getByText("Quote Tester, quote.tester@example.com")).toBeVisible();
    expect(new Set(forms.posts().map((p) => p.get("booking_ref"))).size).toBe(1); // a retry reuses the ref
    await expect(page.locator("main")).not.toContainText("Nothing was charged");
  });

  test("steps 1 and 4 for School Plays: the intro line, the notes prompt and the children's-names reminder", async ({ page }) => {
    await mockForecast(page);
    await page.goto("/book");
    await page.getByRole("radio", { name: /^School Plays/ }).check({ force: true });
    await expect(page.getByText("School plays are priced to fit your show.")).toBeVisible();
    await fillToReview(page, { pkg: "school-play", ...where }, 4);
    await expect(page.getByText("Please do not put children's names or photos in your request.")).toBeVisible();
  });

  test("a saved School Plays draft never offers Pay (resend banner)", async ({ page, context }) => {
    test.setTimeout(60_000);
    await mockForms(page);
    await mockStripe(page);
    await mockForecast(page);
    await page.goto("/book");
    // Seed a draft the way the wizard saves it, then open the banner while online.
    await page.evaluate(
      () =>
        new Promise<void>((resolve, reject) => {
          const open = indexedDB.open("pb-drafts", 1);
          open.onupgradeneeded = () => open.result.createObjectStore("drafts", { keyPath: "id" });
          open.onsuccess = () => {
            const tx = open.result.transaction("drafts", "readwrite");
            tx.objectStore("drafts").put({
              id: "PB-20261221-K7Q3",
              createdAt: Date.now(),
              fields: { "form-name": "booking", "bot-field": "", booking_ref: "PB-20261221-K7Q3", package: "school-play", total_cents: "", deposit_cents: "", balance_cents: "", terms_accepted: "", email: "quote.tester@example.com" },
            });
            tx.oncomplete = () => resolve();
            tx.onerror = () => reject(tx.error);
          };
        }),
    );
    await page.goto("/");
    await page.getByRole("button", { name: "Send now" }).click();
    await expect(page.getByRole("button", { name: /^Pay / })).toHaveCount(0);
    await expect(page.getByText(/Pay your/)).toHaveCount(0);
  });
});

/* ------------------------------ Accessibility and overflow ------------------------------ */

const PROFILES = [
  { name: "phone profile", size: null, zoom: false },
  { name: "320 px", size: { width: 320, height: 640 }, zoom: false },
  { name: "320 px, 200% text", size: { width: 320, height: 640 }, zoom: true },
] as const;

type View = { name: string; open: (page: Page) => Promise<void> };

const VIEWS: View[] = [
  {
    name: "step 1 with Headshots and the Delivery group open",
    open: async (p) => {
      await p.goto("/book");
      await chooseSession(p, "headshots-rush");
      await expect(p.getByRole("group", { name: "Delivery" })).toBeVisible();
    },
  },
  {
    name: "step 5, priced package",
    open: async (p) => {
      await p.goto("/book");
      await fillToReview(p, { pkg: "engagement" as E2ePackage, ...where });
    },
  },
  {
    name: "step 5, school-play",
    open: async (p) => {
      await p.goto("/book");
      await fillToReview(p, { pkg: "school-play", ...where });
    },
  },
  {
    name: "Request received",
    open: async (p) => {
      await mockForms(p);
      await p.goto("/book");
      await fillToReview(p, { pkg: "school-play", ...where });
      await p.locator("#send-quote").click();
      await expect(p.getByRole("heading", { level: 1 })).toHaveText("Request received");
    },
  },
];

for (const profile of PROFILES) {
  for (const view of VIEWS) {
    test(`axe and no horizontal overflow: ${view.name} (${profile.name})`, async ({ page }) => {
      if (profile.size) await page.setViewportSize(profile.size);
      await mockForecast(page);
      await mockStripe(page);
      await view.open(page);
      if (profile.zoom) await text200(page);
      await expectNoAxeViolations(page, `${view.name} (${profile.name})`);
      expect(await overflow(page), `${view.name} (${profile.name})`).toBeNull();
    });
  }
}
