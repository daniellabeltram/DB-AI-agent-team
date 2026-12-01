// Booking wizard: happy path (Netlify Forms POST, then Stripe), Event variant, failure path, offline.
// Criteria: B1-B5, BP, O, E in docs/plans/v1-acceptance-criteria.md.
import { expect, test, type Page } from "@playwright/test";
import {
  addDays,
  expectNoAxeViolations,
  expectStep,
  fillToReview,
  floridaToday,
  mockForecast,
  mockForms,
  mockStripe,
  known,
  readAllDrafts,
} from "./helpers";

// The service worker would answer some requests before page.route sees them. It has its own tests (unit).
test.use({ serviceWorkers: "block" });

const DATE = addDays(floridaToday(), 30);
const BACKUP = addDays(floridaToday(), 31);

/** C-1, in order. */
const C1 = [
  "bot-field", "subject", "booking_ref", "package", "event_hours", "total_cents", "deposit_cents", "balance_cents",
  "terms_accepted", "preferred_date", "backup_date", "time_of_day", "location", "adults", "children", "pets", "name",
  "name_pronunciation", "email", "phone", "contact_method", "purpose", "notes", "consent", "forecast_score_shown",
];

async function startBooking(page: Page): Promise<void> {
  await mockForecast(page);
  await page.goto("/book");
}

test.describe("booking happy path", () => {
  test("family: 5 steps, POST body, then the Payment Link with ref and prefilled email", async ({ page }) => {
    const forms = await mockForms(page);
    const stripe = await mockStripe(page);
    await startBooking(page);

    // Step 1 to 4 are axe-scanned in a.spec; here we walk them for real.
    await fillToReview(page, { pkg: "family", date: DATE, backup: BACKUP, location: "key-biscayne", locationName: "Key Biscayne", adults: 3, children: 2, name: "Test Client", email: "test.client+shoot@example.com", notes: "Synthetic note" });

    // Review: exact money in the Price summary and on the Pay button (C-2: family 37500 / 11250 / 26250).
    const price = page.getByRole("region", { name: "Price summary" });
    await expect(price).toContainText("$375.00");
    await expect(price).toContainText("$112.50");
    await expect(price).toContainText("$262.50");
    const pay = page.getByRole("button", { name: "Pay $112.50 deposit with Stripe" });
    await expect(pay).toBeEnabled();

    // Terms are required: unticked Pay shows the summary and sends nothing.
    await pay.click();
    // The summary (tabindex -1) has focus and says how many things to fix (G9).
    await expect(page.locator(":focus")).toContainText("Please fix 1 thing");
    await expect(page.getByText("Please agree to the deposit terms.").first()).toBeVisible();
    expect(forms.bodies).toHaveLength(0);
    expect(stripe.urls).toHaveLength(0);

    await page.getByRole("checkbox", { name: "I agree to the deposit terms" }).check({ force: true });
    await pay.click();
    await page.waitForURL("https://buy.stripe.com/**");

    // Exactly one POST, urlencoded, with the C-1 fields.
    expect(forms.bodies).toHaveLength(1);
    const body = forms.posts()[0]!;
    expect(body.get("form-name")).toBe("booking");
    expect(body.get("bot-field")).toBe("");
    expect(body.has("bot-field")).toBe(true);
    expect([...body.keys()].filter((k) => k !== "form-name").every((k) => C1.includes(k))).toBe(true);
    expect(body.get("package")).toBe("family");
    expect(body.get("total_cents")).toBe("37500");
    expect(body.get("deposit_cents")).toBe("11250");
    expect(body.get("balance_cents")).toBe("26250");
    expect(body.get("terms_accepted")).toBe("yes");
    expect(body.get("consent")).toBe("yes");
    expect(body.get("preferred_date")).toBe(DATE);
    expect(body.get("backup_date")).toBe(BACKUP);
    expect(body.get("location")).toBe("key-biscayne");
    expect(body.get("adults")).toBe("3");
    expect(body.get("children")).toBe("2");
    expect(body.get("name")).toBe("Test Client");
    expect(body.get("email")).toBe("test.client+shoot@example.com");
    expect(body.get("booking_ref")).toMatch(/^PB-\d{8}-[A-Z0-9]{4}$/);
    expect(body.get("event_hours") ?? "").toBe(""); // only sent for Event
    expect(body.get("forecast_score_shown")).toMatch(/^(\d{1,3}|none)$/);

    // Redirect: the Family link, with the ref and the encoded email.
    expect(stripe.urls).toHaveLength(1);
    const u = new URL(stripe.urls[0]!);
    expect(u.origin + u.pathname).toBe("https://buy.stripe.com/test_TODO_owner_family");
    expect(u.searchParams.get("client_reference_id")).toBe(body.get("booking_ref"));
    expect(u.searchParams.get("client_reference_id")).toMatch(/^[A-Za-z0-9_-]{1,200}$/);
    expect(u.searchParams.get("prefilled_email")).toBe("test.client+shoot@example.com");
    expect(stripe.urls[0]).toContain("prefilled_email=test.client%2Bshoot%40example.com");
    // No name, phone or notes leak into the Stripe URL.
    expect(stripe.urls[0]).not.toContain("Test");
    expect(stripe.urls[0]).not.toContain("Synthetic");
  });

  test("the browser Back button and the in-page Back keep every answer", async ({ page }) => {
    await startBooking(page);
    await page.getByRole("radio", { name: /^Couples/ }).check({ force: true });
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByLabel(/^Preferred date/).fill(DATE);
    await page.getByRole("button", { name: "Continue" }).click();
    await expectStep(page, 3);
    await page.goBack();
    await expectStep(page, 2);
    await expect(page.getByLabel(/^Preferred date/)).toHaveValue(DATE);
    await page.getByRole("button", { name: "Back" }).click();
    await expectStep(page, 1);
    await expect(page.getByRole("radio", { name: /^Couples/ })).toBeChecked();
    // Reload keeps answers (sessionStorage) until the form is sent.
    await page.reload();
    await expect(page.getByRole("radio", { name: /^Couples/ })).toBeChecked();
  });

  // One test per package so each starts with a clean sessionStorage (answers survive a reload by design).
  const table: Array<[string, string, string, string, string]> = [
    ["mini", "17500", "5250", "12250", "$52.50"],
    ["portrait", "30000", "9000", "21000", "$90.00"],
    ["couples", "32500", "9750", "22750", "$97.50"],
    ["family", "37500", "11250", "26250", "$112.50"],
    ["event", "40000", "12000", "28000", "$120.00"],
  ];
  for (const [pkg, total, dep, bal, label] of table) {
    test(`${pkg}: posts ${total}/${dep}/${bal} cents and the Pay button says ${label}`, async ({ page }) => {
      const forms = await mockForms(page);
      const stripe = await mockStripe(page);
      await startBooking(page);
      await fillToReview(page, { pkg: pkg as "mini", date: DATE, location: "miami-beach", locationName: "Miami Beach" });
      await expect(page.getByRole("button", { name: `Pay ${label} deposit with Stripe` })).toBeVisible();
      await expect(page.getByRole("region", { name: "Price summary" }).locator(".price-line--total")).toContainText(label);
      await page.getByRole("checkbox", { name: "I agree to the deposit terms" }).check({ force: true });
      await page.getByRole("button", { name: /deposit with Stripe/ }).click();
      await page.waitForURL("https://buy.stripe.com/**");
      const b = forms.posts()[0]!;
      expect([b.get("package"), b.get("total_cents"), b.get("deposit_cents"), b.get("balance_cents")]).toEqual([pkg, total, dep, bal]);
      expect(new URL(stripe.urls[0]!).pathname).toBe(`/test_TODO_owner_${pkg}`);
    });
  }
});

test("a specific start time is sent as time_of_day=specific with 'Preferred time: 5:30 PM.' at the start of notes (orchestrator ruling)", async ({ page }) => {
  const forms = await mockForms(page);
  await mockStripe(page);
  await startBooking(page);
  await page.getByRole("radio", { name: /^Portrait/ }).check({ force: true });
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel(/^Preferred date/).fill(DATE);
  await expect(page.getByRole("radio", { name: "Evening golden hour" })).toBeChecked(); // default for portrait
  await page.getByRole("radio", { name: "A specific time" }).check({ force: true });
  await expect(page.getByText("Start time field shown")).toBeAttached();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByText("Please choose a start time.").first()).toBeVisible();
  await page.getByLabel(/^Start time/).fill("17:30");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("radio", { name: /Miami Beach/ }).check({ force: true });
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel(/^Your name/).fill("Time Tester");
  await page.getByRole("textbox", { name: /^Email/ }).fill("time.tester@example.com");
  await page.getByLabel(/^Anything else Daniella should know/).fill("Please bring the blue blanket.");
  await page.getByRole("checkbox", { name: /happy for Daniella/ }).check({ force: true });
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByText("A specific time · 5:30 PM")).toBeVisible();
  await page.getByRole("checkbox", { name: "I agree to the deposit terms" }).check({ force: true });
  await page.getByRole("button", { name: /deposit with Stripe/ }).click();
  await page.waitForURL("https://buy.stripe.com/**");
  const b = forms.posts()[0]!;
  expect(b.get("time_of_day")).toBe("specific");
  expect(b.get("notes")).toMatch(/^Preferred time: 5:30 PM\./);
  expect(b.get("notes")).toContain("Please bring the blue blanket.");
});

test.describe("event variant", () => {
  test("Event, 3 hours: $60 x hours deposit, event_hours sent, 'Choose 3 hours' note, Stripe event link", async ({ page }) => {
    const forms = await mockForms(page);
    const stripe = await mockStripe(page);
    await startBooking(page);

    await page.getByRole("radio", { name: /^Event/ }).check({ force: true });
    // Stepper: minimum 2, "More hours" announces the deposit.
    const hours = page.getByLabel(/^Hours/);
    await expect(hours).toHaveValue("2");
    await page.getByRole("button", { name: "Fewer hours" }).click();
    await expect(hours).toHaveValue("2");
    await page.getByRole("button", { name: "More hours" }).click();
    await expect(page.getByText("3 hours, deposit $180.00")).toBeAttached();
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByLabel(/^Preferred date/).fill(DATE);
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByRole("radio", { name: /Coral Gables/ }).check({ force: true });
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByLabel(/^Your name/).fill("Event Tester");
    await page.getByRole("textbox", { name: /^Email/ }).fill("event.tester@example.com");
    await page.getByRole("checkbox", { name: /happy for Daniella/ }).check({ force: true });
    await page.getByRole("button", { name: "Continue" }).click();
    await expectStep(page, 5);

    await expect(page.getByText("Event · 3 hours · $200 per hour")).toBeVisible();
    await expect(page.getByText("Choose 3 hours on the next screen.")).toBeVisible();
    const price = page.getByRole("region", { name: "Price summary" });
    await expect(price).toContainText("$600.00");
    await expect(price).toContainText("$180.00");
    await expect(price).toContainText("$420.00");
    const pay = page.getByRole("button", { name: "Pay $180.00 deposit with Stripe" });
    await expect(pay).toHaveAccessibleDescription(/Choose 3 hours on the next screen/);

    await page.getByRole("checkbox", { name: "I agree to the deposit terms" }).check({ force: true });
    await pay.click();
    await page.waitForURL("https://buy.stripe.com/**");
    const b = forms.posts()[0]!;
    expect(b.get("package")).toBe("event");
    expect(b.get("event_hours")).toBe("3");
    expect(b.get("total_cents")).toBe("60000");
    expect(b.get("deposit_cents")).toBe("18000");
    expect(b.get("balance_cents")).toBe("42000");
    expect(b.get("time_of_day")).toBe("flexible");
    expect(new URL(stripe.urls[0]!).pathname).toBe("/test_TODO_owner_event");
  });

  test("Event hours stay within 2 to 8", async ({ page }) => {
    await startBooking(page);
    await page.getByRole("radio", { name: /^Event/ }).check({ force: true });
    const hours = page.getByLabel(/^Hours/);
    for (let i = 0; i < 10; i++) await page.getByRole("button", { name: "More hours" }).click();
    await expect(hours).toHaveValue("8");
  });
});

test.describe("failure path (E1-E8)", () => {
  for (const [label, respond] of [
    ["500", () => ({ status: 500 })],
    ["422", () => ({ status: 422 })],
    ["network error", () => "abort" as const],
  ] as const) {
    test(`POST / ${label}: no redirect, alert has focus, answers and booking_ref kept`, async ({ page }) => {
      const forms = await mockForms(page, respond);
      const stripe = await mockStripe(page);
      await startBooking(page);
      await fillToReview(page, { pkg: "portrait", date: DATE, location: "miami-beach", locationName: "Miami Beach", name: "Fail Tester", email: "fail.tester@example.com" });
      await page.getByRole("checkbox", { name: "I agree to the deposit terms" }).check({ force: true });
      const pay = page.getByRole("button", { name: "Pay $90.00 deposit with Stripe" });
      await pay.click();

      const alert = page.getByRole("alert").filter({ hasText: "We couldn't send your request" });
      await expect(alert).toBeVisible();
      await expect(alert).toContainText("Nothing was charged. Please try again.");
      await expect(alert).toBeFocused();
      expect(stripe.urls).toHaveLength(0);
      expect(page.url()).toContain("/book");
      // Pay is back, the save button is offered, the terms box and the answers are intact.
      await expect(pay).toBeEnabled();
      await expect(page.getByRole("button", { name: "Save my request and send it later" })).toBeVisible();
      await expect(page.getByRole("checkbox", { name: "I agree to the deposit terms" })).toBeChecked();
      await expect(page.getByText("Fail Tester, fail.tester@example.com")).toBeVisible();
      // No server text is shown (E7).
      await expect(page.getByText(/^error$/)).toHaveCount(0);

      // A retry reuses the same booking_ref (E4). Never auto-retried: still one POST before the click.
      expect(forms.bodies).toHaveLength(1);
      await pay.click();
      await expect(alert).toBeVisible();
      expect(forms.bodies).toHaveLength(2);
      const refs = forms.posts().map((p) => p.get("booking_ref"));
      expect(refs[0]).toMatch(/^PB-\d{8}-[A-Z0-9]{4}$/);
      expect(refs[1]).toBe(refs[0]);
      expect(stripe.urls).toHaveLength(0);
    });
  }

  test("after the third failure in a row the alert adds 'Or email Daniella'", async ({ page }) => {
    await mockForms(page, () => ({ status: 500 }));
    const stripe = await mockStripe(page);
    await startBooking(page);
    await fillToReview(page, { pkg: "mini", date: DATE, location: "miami-beach", locationName: "Miami Beach" });
    await page.getByRole("checkbox", { name: "I agree to the deposit terms" }).check({ force: true });
    const pay = page.getByRole("button", { name: /deposit with Stripe/ });
    const alert = page.getByRole("alert").filter({ hasText: "We couldn't send your request" });
    await pay.click();
    await expect(alert).toBeVisible();
    await expect(alert.getByRole("link", { name: "Or email Daniella" })).toHaveCount(0);
    await pay.click();
    await pay.click();
    await expect(alert.getByRole("link", { name: "Or email Daniella" })).toHaveAttribute("href", /^mailto:/);
    expect(stripe.urls).toHaveLength(0);
  });

  test("a double tap on Pay sends once", async ({ page }) => {
    const forms = await mockForms(page, () => ({ status: 200 }));
    await mockStripe(page);
    await startBooking(page);
    await fillToReview(page, { pkg: "mini", date: DATE, location: "miami-beach", locationName: "Miami Beach" });
    await page.getByRole("checkbox", { name: "I agree to the deposit terms" }).check({ force: true });
    const pay = page.getByRole("button", { name: /deposit with Stripe/ });
    await pay.dblclick();
    await page.waitForURL("https://buy.stripe.com/**");
    expect(forms.bodies).toHaveLength(1);
  });
});

test.describe("offline (O1-O6)", () => {
  // The real service worker is allowed here: saving a draft waits for navigator.serviceWorker.ready (Background Sync).
  // The SW makes some requests itself, so the mocks are on the context.
  test.use({ serviceWorkers: "allow" });

  test("Pay is disabled, 'Paying needs a connection' is announced, the draft is saved, never sent or paid", async ({ page, context }) => {
    const forms = await mockForms(context);
    const stripe = await mockStripe(context);
    await mockForecast(context);
    await page.goto("/book");
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
    await fillToReview(page, { pkg: "couples", date: DATE, location: "delray-beach", locationName: "Delray Beach", name: "Offline Tester", email: "offline.tester@example.com" });
    await page.getByRole("checkbox", { name: "I agree to the deposit terms" }).check({ force: true });

    await context.setOffline(true);
    const pay = page.getByRole("button", { name: "Pay $97.50 deposit with Stripe" });
    await expect(pay).toBeDisabled();
    const note = page.getByRole("status").filter({ hasText: "Paying needs a connection." });
    await expect(note).toBeVisible();
    const save = page.getByRole("button", { name: "Save my request and send it later" });
    await expect(save).toBeVisible();
    await expect(save).toBeEnabled();

    await save.click();
    await expect(page.getByRole("status").filter({ hasText: "Saved, not sent yet. We'll send your request when you're back online." })).toBeVisible();
    await expect(save).toBeFocused();

    // The draft is in IndexedDB with the POST-body fields and the booking_ref.
    const draft = await readAllDrafts(page);
    expect(draft).toHaveLength(1);
    const json = JSON.stringify(draft[0]);
    expect(json).toContain('"form-name":"booking"');
    expect(json).toMatch(/PB-\d{8}-[A-Z0-9]{4}/);
    expect(json).toContain('"deposit_cents":"9750"');
    expect(json).toContain('"bot-field":""');
    expect(forms.bodies).toHaveLength(0);
    expect(stripe.urls).toHaveLength(0);
    await expect(page.getByText(/\bBooked\b|\bConfirmed\b/)).toHaveCount(0);

    // Back online: Pay re-enables and says so.
    await context.setOffline(false);
    await expect(pay).toBeEnabled();
    await expect(page.getByRole("status").filter({ hasText: "You're back online." })).toBeVisible();
    expect(forms.bodies).toHaveLength(0); // the draft is only sent by Background Sync or the resend banner
  });

  test("Enter in a field while offline on step 5 does nothing destructive (Pay is the default button and is disabled)", async ({ page, context }) => {
    const forms = await mockForms(context);
    const stripe = await mockStripe(context);
    await mockForecast(context);
    await page.goto("/book");
    await fillToReview(page, { pkg: "mini", date: DATE, location: "miami-beach", locationName: "Miami Beach" });
    await context.setOffline(true);
    await page.getByRole("checkbox", { name: "I agree to the deposit terms" }).focus();
    await page.keyboard.press("Enter");
    await page.keyboard.press("Space");
    expect(forms.bodies).toHaveLength(0);
    expect(stripe.urls).toHaveLength(0);
  });

  test("steps 1 to 4 work offline with only the offline banner, and Enter never submits", async ({ page, context }) => {
    const forms = await mockForms(context);
    await mockForecast(context);
    await page.goto("/book");
    await context.setOffline(true);
    await expect(page.getByText("You're offline. You can keep filling this in. Paying needs a connection.")).toBeVisible();
    await page.getByRole("radio", { name: /^Mini/ }).check({ force: true });
    await page.keyboard.press("Enter");
    await expectStep(page, 2);
    expect(forms.bodies).toHaveLength(0);
  });
});

test("Enter inside a text input on step 4 triggers Continue, not a submit to the network (B4.11)", async ({ page }) => {
  const forms = await mockForms(page);
  await startBooking(page);
  await fillToReview(page, { pkg: "mini", date: DATE, location: "miami-beach", locationName: "Miami Beach" });
  await page.getByRole("button", { name: "Back" }).click();
  await expectStep(page, 4);
  await page.getByLabel(/^Your name/).press("Enter");
  await expectStep(page, 5);
  expect(forms.bodies).toHaveLength(0);
});

test("steps are a11y-clean (axe) with answers present", async ({ page }) => {
  await mockForms(page);
  await mockStripe(page);
  await startBooking(page);
  await expectStep(page, 1);
  await expectNoAxeViolations(page, "book step 1");
  await page.getByRole("radio", { name: /^Event/ }).check({ force: true });
  await expectNoAxeViolations(page, "book step 1 (Event hours shown)");
  await page.getByRole("button", { name: "Continue" }).click();
  await expectStep(page, 2);
  await expectNoAxeViolations(page, "book step 2");
  await page.getByLabel(/^Preferred date/).fill(DATE);
  await page.getByRole("button", { name: "Continue" }).click();
  await expectStep(page, 3);
  await page.getByRole("radio", { name: /Key Biscayne/ }).check({ force: true });
  await expect(page.getByRole("region", { name: "Golden hour" }).getByText(/Arrive by/)).toBeVisible();
  await expectNoAxeViolations(page, "book step 3 (forecast card shown)");
  await page.getByRole("button", { name: "Continue" }).click();
  await expectStep(page, 4);
  await expectNoAxeViolations(page, "book step 4");
  await page.getByLabel(/^Your name/).fill("Axe Tester");
  await page.getByRole("textbox", { name: /^Email/ }).fill("axe.tester@example.com");
  await page.getByRole("checkbox", { name: /happy for Daniella/ }).check({ force: true });
  await page.getByRole("button", { name: "Continue" }).click();
  await expectStep(page, 5);
  await expectNoAxeViolations(page, "book step 5");
  // Error state on step 5.
  await page.getByRole("button", { name: /deposit with Stripe/ }).click();
  await expect(page.getByText("Please agree to the deposit terms.").first()).toBeVisible();
  await expectNoAxeViolations(page, "book step 5 (error summary)");
});

// F-2 (Piper, src/styles/base.css .btn--block / src/pages/book.ts #save-draft): the Save button is `hidden` while
// online with no failure (O3), but .btn--block { display: flex } beats the [hidden] attribute, so it always shows.
known("F-2 [O3, B5] 'Save my request and send it later' is hidden while online and nothing has failed", async ({ page }) => {
  await mockForecast(page);
  await page.goto("/book");
  await fillToReview(page, { pkg: "mini", date: DATE, location: "miami-beach", locationName: "Miami Beach" });
  await expect(page.getByRole("button", { name: /deposit with Stripe/ })).toBeEnabled();
  await expect(page.getByRole("button", { name: "Save my request and send it later" })).toBeHidden();
});
