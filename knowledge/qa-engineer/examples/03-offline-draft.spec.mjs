// Worked example 3 (Playwright): offline behavior with context.setOffline (https://playwright.dev/docs/emulation).
// Offline, the Pay button is disabled (so Enter can't submit: the browser blocks implicit submission when the
// default button is disabled) and an explicit "Save my request" button keeps a draft: "Saved, not sent yet".
// Never "Booked", and nothing goes to Stripe.
// Run: cd knowledge && npx playwright test qa-engineer/examples/03-offline-draft.spec.mjs --trace off
import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";

const SITE = "https://photobookingteam.test";
const PAGE = readFileSync(new URL("./fixtures/review-and-deposit.html", import.meta.url), "utf8");

test("offline: Pay is disabled and the request can be saved as a draft", async ({ page, context }) => {
  await page.route(`${SITE}/book`, (r) => r.fulfill({ contentType: "text/html", body: PAGE }));
  let stripeHit = false;
  await context.route("https://buy.stripe.com/**", (r) => { stripeHit = true; return r.abort(); });
  await page.goto(`${SITE}/book`);
  await page.getByLabel("Email (required)").fill("alex@example.com");
  await page.getByLabel("I agree to the deposit terms").check();

  await context.setOffline(true);
  const pay = page.getByRole("button", { name: /deposit with Stripe/ });
  await expect(pay).toBeDisabled();

  await expect(page.getByRole("button", { name: "Save my request and send it later" })).toBeVisible();
  await page.getByRole("button", { name: "Save my request and send it later" }).click();
  await expect(page.getByRole("status")).toHaveText(/Saved, not sent yet/);
  const draft = await page.evaluate(() => sessionStorage.getItem("draft"));
  expect(new URLSearchParams(draft).get("form-name")).toBe("booking");
  expect(stripeHit).toBe(false);
  await expect(page.getByText(/Booked/)).toHaveCount(0);

  await context.setOffline(false);
  await expect(pay).toBeEnabled();
  await expect(page.getByRole("button", { name: "Save my request and send it later" })).toBeHidden();
});
