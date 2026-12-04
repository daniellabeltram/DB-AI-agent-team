// /booking/deposit-received (R1-R10). The page can't prove a payment (no webhook in v1), so it only shows what this
// browser stored at submit time, and never the words "Booked" or "Confirmed" (D-007).
import { devices, expect, type Page } from "@playwright/test";
import { COPY } from "../../src/content/copy";
import { POLICY } from "../../src/content/policy";
import { addDays, expectNoAxeViolations, fillToReview, floridaToday, mockForecast, mockForms, mockStripe, test } from "./helpers";

test.use({ serviceWorkers: "block" });

const BAD_WORDS = /\b(booked|confirmed)\b/i;
const REF = "PB-20261221-K7Q3";

async function seed(page: Page, entries: Record<string, string>): Promise<void> {
  await page.goto("/privacy");
  await page.evaluate((e) => {
    sessionStorage.clear();
    for (const [k, v] of Object.entries(e)) sessionStorage.setItem(k, v);
  }, entries);
}

test.describe("with stored booking data", () => {
  test("engagement: focus on the h1, balance sentence, reference and Copy, policy, backup tip, storage cleared", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await seed(page, { lastBookingRef: REF, lastBookingPackage: "engagement", wizardSentinel: "x" });
    await page.goto("/booking/deposit-received");

    const h1 = page.getByRole("heading", { level: 1 });
    await expect(h1).toHaveText("Deposit received");
    const main = page.locator("main");
    await expect(main).toContainText("Daniella will confirm your date by email. Your balance of $560.00 is due on the shoot day.");
    await expect(main).toContainText(`Booking reference ${REF}`);
    await expect(main).toContainText(POLICY.short);
    await expect(main).toContainText("Want a backup date? Reply to Daniella's email with one.");
    expect(await page.locator("body").innerText()).not.toMatch(BAD_WORDS);

    await page.getByRole("button", { name: "Copy booking reference" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Copied" })).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(REF);

    // The stored booking data is forgotten after it is shown, and it never held an email or a phone number.
    const stored = await page.evaluate(() => JSON.stringify({ ...sessionStorage }));
    expect(stored).not.toContain("lastBookingRef");
    expect(stored).not.toContain("lastBookingPackage");
    await expectNoAxeViolations(page, "deposit-received (with data)");
  });

  test("balance per package matches D-007 A1 (all eight priced packages, Rush included)", async ({ page }) => {
    const cases: Array<[string, string]> = [
      ["headshots", "$160.00"],
      ["headshots-rush", "$200.00"],
      ["engagement", "$560.00"],
      ["graduation", "$440.00"],
      ["adult-birthday", "$600.00"],
      ["family", "$360.00"],
      ["baby-toddler", "$280.00"],
      ["kids-birthday", "$400.00"],
      ["real-estate", "$200.00"],
    ];
    for (const [pkg, balance] of cases) {
      await seed(page, { lastBookingRef: REF, lastBookingPackage: pkg });
      await page.goto("/booking/deposit-received");
      await expect(page.locator("main"), pkg).toContainText(`Your balance of ${balance} is due on the shoot day.`);
    }
  });

  test("a legacy or quote package value reads as unknown: generic text, no amount, no 30% wording", async ({ page }) => {
    for (const pkg of ["event:3", "mini", "school-play"]) {
      await seed(page, { lastBookingRef: REF, lastBookingPackage: pkg });
      await page.goto("/booking/deposit-received");
      await expect(page.locator("main"), pkg).not.toContainText("Your balance of");
      await expect(page.locator("main"), pkg).toContainText("Daniella will confirm your date by email.");
      expect(await page.locator("main").innerText()).not.toMatch(/30\s?%/);
    }
  });

  test("a backup date given at booking hides the backup tip", async ({ page }) => {
    await seed(page, { lastBookingRef: REF, lastBookingPackage: "real-estate", "pb-backup-given": "1" });
    await page.goto("/booking/deposit-received");
    await expect(page.locator("main")).toContainText(`Booking reference ${REF}`);
    await expect(page.getByText("Want a backup date?")).toHaveCount(0);
  });

  test("a tampered reference or package is not shown (nothing the visitor didn't create)", async ({ page }) => {
    await seed(page, { lastBookingRef: "<img src=x onerror=window.__pwn=1>", lastBookingPackage: "engagement" });
    await page.goto("/booking/deposit-received");
    await expect(page.getByText("Booking reference")).toHaveCount(0);
    await expect(page.locator("main")).toContainText("Thanks. If you've just paid, Daniella will confirm your date by email.");
    expect(await page.evaluate(() => (window as unknown as { __pwn?: number }).__pwn)).toBeUndefined();
  });

  test("full journey: booking -> Payment Link (mocked) -> back to the deposit page shows the same reference", async ({ page }) => {
    const forms = await mockForms(page);
    const stripe = await mockStripe(page);
    await mockForecast(page);
    await page.goto("/book");
    await fillToReview(page, { pkg: "headshots-rush", date: addDays(floridaToday(), 20), backup: addDays(floridaToday(), 21), location: "boynton-beach", locationName: "Boynton Beach", name: "Journey Tester", email: "journey.tester@example.com", notes: "synthetic" });
    await page.getByRole("checkbox", { name: "I agree to the deposit terms" }).check({ force: true });
    await page.getByRole("button", { name: "Pay $50.00 deposit with Stripe" }).click();
    await page.waitForURL("https://buy.stripe.com/**");
    const ref = forms.posts()[0]!.get("booking_ref")!;
    expect(new URL(stripe.urls[0]!).searchParams.get("client_reference_id")).toBe(ref);

    // The explicit keys hold no email or phone (B5.13).
    // Stripe redirects back to the success URL in the same tab.
    await page.goto("/booking/deposit-received");
    await expect(page.locator("main")).toContainText(`Booking reference ${ref}`);
    await expect(page.locator("main")).toContainText("Your balance of $200.00 is due on the shoot day.");
    await expect(page.getByText("Want a backup date?")).toHaveCount(0); // a backup date was given
    const body = await page.locator("body").innerText();
    expect(body).not.toContain("journey.tester@example.com");
    expect(body).not.toContain("Journey Tester");
    // Everything the wizard kept (answers, ref) is gone afterwards.
    const stored = await page.evaluate(() => JSON.stringify({ ...sessionStorage }));
    expect(stored).not.toContain("journey.tester@example.com");
    expect(stored).not.toContain(ref);
  });
});

test.describe("without stored data (opened from a bookmark or another browser)", () => {
  // The real service worker is allowed here, so a registration error would show up as a page error.
  test.use({ serviceWorkers: "allow" });
  test("generic text only: no reference, no amount, no date, no code error, never Booked", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto("/booking/deposit-received");
    await page.evaluate(() => sessionStorage.clear());
    await page.goto("/booking/deposit-received");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Deposit received");
    const main = page.locator("main");
    await expect(main).toContainText("Thanks. If you've just paid, Daniella will confirm your date by email.");
    await expect(main).not.toContainText("Booking reference");
    await expect(main).not.toContainText(/PB-\d{8}/);
    await expect(main).not.toContainText(/\$\d/);
    await expect(page.getByRole("link", { name: "Back to home" })).toHaveAttribute("href", "/");
    expect(await page.locator("body").innerText()).not.toMatch(BAD_WORDS);
    expect(errors).toEqual([]);
    await expectNoAxeViolations(page, "deposit-received (no data)");
  });
});

test.describe("install block (R8)", () => {
  test("iOS shows Add to Home Screen steps once; Dismiss hides it for 30 days; Android shows an Install button after beforeinstallprompt", async ({ page }) => {
    await page.goto("/booking/deposit-received");
    await page.evaluate(() => localStorage.clear());
    await page.goto("/booking/deposit-received");
    const aside = page.getByRole("complementary", { name: "Install the app" });
    const isIos = await page.evaluate(() => /iPhone|iPad/.test(navigator.userAgent));
    if (isIos) {
      await expect(aside).toContainText(/Add to (your )?Home Screen/);
      await expect(aside.getByRole("button", { name: "Install app" })).toHaveCount(0);
      await expectNoAxeViolations(page, "deposit-received (iOS install tip)");
      await aside.getByRole("button", { name: "Dismiss install tip" }).click();
      await expect(aside).not.toContainText(/Home Screen/);
      await page.reload();
      await expect(page.getByRole("complementary", { name: "Install the app" })).not.toContainText(/Home Screen/);
      // After 30 days it comes back.
      await page.evaluate(() => localStorage.setItem("pb-install-dismissed-at", String(Date.now() - 31 * 86_400_000)));
      await page.reload();
      await expect(page.getByRole("complementary", { name: "Install the app" })).toContainText(/Home Screen/);
    } else {
      await expect(aside).not.toContainText(/Home Screen/); // no iOS tip on Android
      await expect(aside.getByRole("button", { name: "Install app" })).toHaveCount(0); // not before the browser says so
      await page.evaluate(() => {
        const ev = new Event("beforeinstallprompt", { cancelable: true }) as Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
        ev.prompt = () => Promise.resolve();
        ev.userChoice = Promise.resolve({ outcome: "dismissed" });
        window.dispatchEvent(ev);
      });
      await expect(aside.getByRole("button", { name: "Install app" })).toBeVisible();
      const box = (await aside.getByRole("button", { name: "Install app" }).boundingBox())!;
      expect(box.height).toBeGreaterThanOrEqual(44);
      await expectNoAxeViolations(page, "deposit-received (Android install button)");
      await aside.getByRole("button", { name: "Dismiss install tip" }).click();
      await expect(aside.getByRole("button", { name: "Install app" })).toHaveCount(0);
    }
  });

  test("no install prompt on home, planner or the booking form", async ({ page }) => {
    for (const path of ["/", "/planner", "/book"]) {
      await page.goto(path);
      await page.evaluate(() => {
        const ev = new Event("beforeinstallprompt", { cancelable: true });
        window.dispatchEvent(ev);
      });
      await expect(page.getByRole("button", { name: /Install app|Dismiss install tip/ }), path).toHaveCount(0);
      await expect(page.getByText(/Add to (your )?Home Screen/), path).toHaveCount(0);
    }
  });
});

test.describe("install tip text (iPhone user agent on every project)", () => {
  test.use({ userAgent: devices["iPhone 13"].userAgent });

  // F-4 (Piper, src/pages/deposit-received.ts): R8 says iOS shows the `install.ios` text from copy.ts. The page
  // overrides only `dismiss`, so the component's own DEFAULT_TEXTS are shown and COPY.install.ios is never used.
  test("F-4 [R8] iOS install tip uses the copy.ts text (COPY.install.ios)", async ({ page }) => {
    await page.goto("/booking/deposit-received");
    await page.evaluate(() => localStorage.clear());
    await page.goto("/booking/deposit-received");
    await expect(page.getByRole("complementary", { name: "Install the app" })).toContainText(COPY.install.ios);
  });
});

test("R1: when the page opens by navigation inside the app, focus moves to the h1", async ({ page }) => {
  await page.goto("/privacy");
  await page.evaluate(() => {
    history.pushState({}, "", "/booking/deposit-received");
    window.dispatchEvent(new PopStateEvent("popstate", { state: {} }));
  });
  await expect(page.getByRole("heading", { level: 1, name: "Deposit received" })).toBeFocused();
});

// F-5 (Piper, src/main.ts render()): R1 says focus moves to the h1 "Deposit received" on load. The router moves focus
// only on client-side navigation (`!first`), so a real arrival from Stripe (a full page load) leaves focus on <body>.
test("F-5 [R1] arriving from Stripe (full page load) puts focus on the h1 'Deposit received'", async ({ page }) => {
  await page.goto("/booking/deposit-received");
  await expect(page.getByRole("heading", { level: 1, name: "Deposit received" })).toBeFocused();
});
