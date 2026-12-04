// Planner (P1-P10) and the golden-hour card on booking step 3 (B3). /api/forecast is the real handler on a recorded fixture.
import { expect } from "@playwright/test";
import { COPY } from "../../src/content/copy";
import { addDays, expectNoAxeViolations, floridaToday, mockForecast, type ForecastMode, test } from "./helpers";

test.use({ serviceWorkers: "block" });

const TODAY = floridaToday();
const DAY = addDays(TODAY, 3);

const card = (page: import("@playwright/test").Page) => page.getByRole("region", { name: "Golden hour" });

test("empty state, then a result: window, arrive by, sunrise/sunset, score as text and number, reasons, confidence, attribution", async ({ page }) => {
  const forecast = await mockForecast(page);
  await page.goto("/planner");
  await expect(page.getByRole("heading", { level: 1, name: "Planner" })).toBeVisible();
  await expect(card(page)).toContainText("Choose a location and a date to see the light.");
  // Not announced before the user chooses anything (P3).
  await expect(card(page).getByRole("status")).toHaveText("");
  expect(forecast.calls).toHaveLength(0);
  await expectNoAxeViolations(page, "planner (empty)");

  await page.getByLabel(/^Location/).selectOption("wellington");
  await page.getByLabel(/^Date/).fill(DAY);
  await expect(card(page)).toContainText(/Arrive by \d{1,2}:\d{2} [AP]M/);
  await expect(card(page)).not.toHaveAttribute("aria-busy", "true");
  expect(forecast.calls).toEqual([`wellington|${DAY}`]);

  const text = (await card(page).innerText()).replace(/\s+/g, " ");
  const win = /Golden hour (\d{1,2}):(\d{2}) ([AP]M)[–-](\d{1,2}):(\d{2}) ([AP]M)/.exec(text);
  expect(win, `golden window in: ${text}`).not.toBeNull();
  const minutes = (h: string, m: string, ap: string) => (Number(h) % 12) * 60 + Number(m) + (ap === "PM" ? 720 : 0);
  const start = minutes(win![1]!, win![2]!, win![3]!);
  const end = minutes(win![4]!, win![5]!, win![6]!);
  expect(end - start).toBeGreaterThanOrEqual(40); // C: the evening window is 44-50 min
  expect(end - start).toBeLessThanOrEqual(55);
  const arrive = /Arrive by (\d{1,2}):(\d{2}) ([AP]M)/.exec(text)!;
  expect(start - minutes(arrive[1]!, arrive[2]!, arrive[3]!)).toBe(15);
  expect(text).toMatch(/Sunrise \d{1,2}:\d{2} AM · Sunset \d{1,2}:\d{2} PM/);

  // Score: icon + text label + number, never colour alone (G7).
  const badge = card(page).locator(".score-badge");
  await expect(badge.locator(".score-badge__label")).toHaveText(/^(Great|Good|Fair|Poor)$/);
  await expect(badge.locator(".score-badge__value")).toHaveText(/^\d{1,3}\/100$/);
  const icon = await badge.evaluate((el) => getComputedStyle(el, "::before").content);
  expect(icon, "the score badge has an icon (G7: never colour alone)").not.toBe("none");
  await expect(card(page).locator(".golden__reasons li").first()).toBeVisible();
  await expect(card(page).getByText(/confidence/i).first()).toBeVisible();
  const credit = card(page).getByRole("link", { name: "Weather data by Open-Meteo.com" });
  await expect(credit).toHaveAttribute("href", "https://open-meteo.com/");

  // One polite sentence: "Wellington, Mon Dec 21: <light>. Golden hour a to b. Score N of 100."
  await expect(card(page).getByRole("status")).toContainText(/^Wellington, \w{3}, \w{3} \d{1,2}: .*Golden hour .* to .*\. Score \d{1,3} of 100\.$/);

  // Book this day carries both answers (SC 3.3.7).
  const book = page.getByRole("link", { name: "Book this day" });
  await expect(book).toHaveAttribute("href", `/book?location=wellington&date=${DAY}`);
  await expectNoAxeViolations(page, "planner (result)");
  await book.click();
  await expect(page).toHaveURL(/\/book$/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Step 1 of 5");
  await page.getByRole("radio", { name: /^Residential Real Estate/ }).check({ force: true });
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByLabel(/^Preferred date/)).toHaveValue(DAY);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("radio", { name: /Wellington/ })).toBeChecked();
});

test("a ?location= and ?date= query prefills the planner; an out-of-range date is dropped silently (D11)", async ({ page }) => {
  await mockForecast(page);
  await page.goto(`/planner?location=delray-beach&date=${DAY}`);
  await expect(page.getByLabel(/^Location/)).toHaveValue("delray-beach");
  await expect(page.getByLabel(/^Date/)).toHaveValue(DAY);
  await expect(card(page)).toContainText("Delray Beach");
  await page.goto(`/planner?location=delray-beach&date=${addDays(TODAY, 40)}`);
  await expect(page.getByLabel(/^Date/)).toHaveValue("");
  await expect(page.locator(".inline-error")).toHaveCount(0);
});

test("Why this score? opens a sheet with Close; Esc closes it and focus returns to the opener", async ({ page }) => {
  await mockForecast(page);
  await page.goto(`/planner?location=boynton-beach&date=${DAY}`);
  const why = page.getByRole("button", { name: "Why this score?" });
  await why.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Close" })).toBeFocused();
  await expectNoAxeViolations(page, "planner (sheet open)");
  // Focus is trapped: Tab twice stays inside the dialog.
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  expect(await page.evaluate(() => document.activeElement?.closest("dialog") !== null)).toBe(true);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(why).toBeFocused();
  await why.click();
  await page.getByRole("button", { name: "Close" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(why).toBeFocused();
});

test("forecast error: times are still shown, 'Try again' recovers, Book this day stays available", async ({ page }) => {
  let mode: ForecastMode = "error";
  const forecast = await mockForecast(page, () => mode);
  await page.goto(`/planner?location=coral-springs&date=${DAY}`);
  await expect(card(page)).toContainText("We couldn't load the forecast. Golden-hour times are still shown.");
  await expect(card(page)).toContainText(/Golden hour \d{1,2}:\d{2} [AP]M/);
  await expect(card(page)).toContainText(/Arrive by/);
  await expect(card(page)).not.toContainText(/\d{1,3}\/100/); // no score without a forecast
  await expect(page.getByRole("link", { name: "Book this day" })).toBeVisible();
  await expectNoAxeViolations(page, "planner (forecast error)");
  const callsBefore = forecast.calls.length;
  mode = "ok";
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(card(page)).toContainText(/(Great|Good|Fair|Poor)\s*\d{1,3}\/100/);
  expect(forecast.calls.length).toBe(callsBefore + 1);
});

test("an unreadable forecast response is treated like an error (no crash, no score)", async ({ page }) => {
  await mockForecast(page, () => "bad-json");
  await page.goto(`/planner?location=coral-springs&date=${DAY}`);
  await expect(card(page)).toContainText("We couldn't load the forecast.");
  await expect(card(page)).not.toContainText(/\d{1,3}\/100/);
});

test("offline with no cached forecast: golden times plus 'The forecast needs a connection.' and no retry button", async ({ page, context }) => {
  await mockForecast(page, () => "bad-json");
  await page.goto("/planner");
  await context.setOffline(true);
  await page.getByLabel(/^Location/).selectOption("boynton-beach");
  await page.getByLabel(/^Date/).fill(DAY);
  await expect(card(page)).toContainText("The forecast needs a connection.");
  await expect(card(page)).toContainText(/Golden hour \d{1,2}:\d{2} [AP]M/);
  await expect(page.getByRole("button", { name: "Try again" })).toHaveCount(0);
});

test("beyond +15 days: the planner refuses the date inline and never calls the forecast", async ({ page }) => {
  const forecast = await mockForecast(page);
  await page.goto("/planner");
  const date = page.getByLabel(/^Date/);
  expect(await date.getAttribute("min")).toBe(TODAY);
  expect(await date.getAttribute("max")).toBe(addDays(TODAY, 15));
  await page.getByLabel(/^Location/).selectOption("boynton-beach");
  await date.fill(addDays(TODAY, 16));
  await expect(page.locator(".inline-error")).toContainText(/^Pick a date from .+ to .+\.$/);
  await expect(date).toHaveAttribute("aria-invalid", "true");
  await expect(date).toHaveAccessibleDescription(/Pick a date from/);
  await expect(card(page)).not.toContainText(/\d{1,3}\/100/);
  expect(forecast.calls).toHaveLength(0);
  // The last valid day (+15) works.
  await date.fill(addDays(TODAY, 15));
  await expect(card(page)).toContainText(/(Great|Good|Fair|Poor)\s*\d{1,3}\/100/);
  // Yesterday is refused too: min is today.
  await date.fill(addDays(TODAY, -1));
  await expect(page.locator(".inline-error")).toContainText("Pick a date from");
});

test("booking step 3, date beyond the forecast: sun times and the no-forecast note, no score badge, no forecast call (D4)", async ({ page }) => {
  const forecast = await mockForecast(page);
  await page.goto("/book");
  await page.getByRole("radio", { name: /^Engagement Photoshoot/ }).check({ force: true });
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel(/^Preferred date/).fill(addDays(TODAY, 60));
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByText("Golden-hour times appear after you choose a location.")).toBeVisible();
  await page.getByRole("radio", { name: /Boynton Beach/ }).check({ force: true });
  await expect(card(page)).toContainText(COPY.planner.noForecast);
  await expect(card(page)).toContainText(/Golden hour \d{1,2}:\d{2} [AP]M/);
  await expect(card(page)).not.toContainText(/\d{1,3}\/100/);
  expect(forecast.calls).toHaveLength(0);
  await expectNoAxeViolations(page, "book step 3 (beyond forecast)");
});

test("booking step 3 sends forecast_score_shown: the integer the client saw, or none", async ({ page }) => {
  await mockForecast(page);
  const posted: string[] = [];
  await page.route((u) => u.pathname === "/" && u.origin === "http://localhost:4173", (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    posted.push(route.request().postData() ?? "");
    return route.fulfill({ status: 200, body: "ok" });
  });
  await page.route("https://buy.stripe.com/**", (r) => r.fulfill({ status: 200, body: "stripe (mocked)" }));
  const { fillToReview } = await import("./helpers");
  await page.goto("/book");
  await fillToReview(page, { pkg: "engagement", date: DAY, location: "boynton-beach", locationName: "Boynton Beach" });
  await page.getByRole("checkbox", { name: "I agree to the deposit terms" }).check({ force: true });
  await page.getByRole("button", { name: /deposit with Stripe/ }).click();
  await page.waitForURL("https://buy.stripe.com/**");
  const shown = new URLSearchParams(posted[0]).get("forecast_score_shown");
  expect(shown).toMatch(/^\d{1,3}$/);
});

// F-1 (Piper, src/styles/base.css .btn / .btn--block, src/pages/planner.ts): "Book this day" is set `hidden`
// until a result exists (P7), but .btn { display: inline-flex } beats the [hidden] attribute, so it shows always.
test("F-1 [P4, P7] 'Book this day' is not shown in the empty state or after a refused date", async ({ page }) => {
  await mockForecast(page);
  await page.goto("/planner");
  await expect(page.getByRole("link", { name: "Book this day" })).toBeHidden();
  await page.getByLabel(/^Location/).selectOption("boynton-beach");
  await page.getByLabel(/^Date/).fill(addDays(TODAY, 16));
  await expect(page.getByRole("link", { name: "Book this day" })).toBeHidden();
});
