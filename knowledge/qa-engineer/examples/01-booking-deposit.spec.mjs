// Worked example 1 (Playwright): the booking → Stripe deposit hand-off, with network mocking
// (page.route + route.fulfill, from https://playwright.dev/docs/mock).
// Run: cd knowledge && npx playwright test qa-engineer/examples/01-booking-deposit.spec.mjs --trace off
import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";

const SITE = "https://photobookingteam.test";
const PAGE = readFileSync(new URL("./fixtures/review-and-deposit.html", import.meta.url), "utf8");

test.beforeEach(async ({ page }) => {
  await page.route(`${SITE}/book`, (route) => route.fulfill({ contentType: "text/html", body: PAGE }));
});

test("family deposit: exact amounts, form posted first, then Stripe with ref and email", async ({ page }) => {
  let posted = null;
  await page.route(`${SITE}/`, async (route) => {
    if (route.request().method() === "POST") { posted = route.request().postData(); return route.fulfill({ status: 200, body: "ok" }); }
    return route.continue();
  });
  let stripeUrl = null;
  await page.route("https://buy.stripe.com/**", (route) => { stripeUrl = route.request().url(); return route.fulfill({ body: "Stripe checkout (mocked)" }); });

  await page.goto(`${SITE}/book`);
  await expect(page.locator("#deposit")).toHaveText("$112.50");
  await expect(page.locator("#balance")).toHaveText("$262.50");
  await page.getByLabel("Email (required)").fill("alex+shoot@example.com");
  await page.getByLabel("I agree to the deposit terms").check();
  await page.getByRole("button", { name: "Pay $112.50 deposit with Stripe" }).click();
  await page.waitForURL("https://buy.stripe.com/**");

  const form = new URLSearchParams(posted);
  expect(form.get("form-name")).toBe("booking");
  expect(form.get("bot-field")).toBe("");
  expect(form.get("deposit_cents")).toBe("11250");
  const u = new URL(stripeUrl);
  expect(u.origin).toBe("https://buy.stripe.com");
  expect(u.searchParams.get("client_reference_id")).toMatch(/^[A-Za-z0-9_-]{1,200}$/);
  expect(u.searchParams.get("prefilled_email")).toBe("alex+shoot@example.com");
  expect(stripeUrl).toContain("prefilled_email=alex%2Bshoot%40example.com");
});

test("changing the package updates the deposit and the button", async ({ page }) => {
  await page.goto(`${SITE}/book`);
  await page.getByLabel("Package").selectOption("couples");
  await expect(page.locator("#deposit")).toHaveText("$97.50");
  await expect(page.getByRole("button", { name: "Pay $97.50 deposit with Stripe" })).toBeVisible();
});

test("if the form submit fails, nobody is sent to pay", async ({ page }) => {
  await page.route(`${SITE}/`, (route) => route.fulfill({ status: 500, body: "error" }));
  let stripeHit = false;
  await page.route("https://buy.stripe.com/**", (route) => { stripeHit = true; return route.abort(); });
  await page.goto(`${SITE}/book`);
  await page.getByLabel("Email (required)").fill("alex@example.com");
  await page.getByLabel("I agree to the deposit terms").check();
  await page.getByRole("button", { name: /deposit with Stripe/ }).click();
  await expect(page.getByRole("status")).toHaveText(/Nothing was charged/);
  expect(stripeHit).toBe(false);
});
