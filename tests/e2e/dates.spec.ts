// Date rules (D1-D11) with a fake clock. Dates are computed in America/New_York, never from the device time zone.
import { expect, type Page } from "@playwright/test";
import { addDays, floridaToday, expectNoAxeViolations, test } from "./helpers";

test.use({ serviceWorkers: "block" });

async function toStep2(page: Page): Promise<void> {
  await page.goto("/book");
  await page.getByRole("radio", { name: /^Residential Real Estate/ }).check({ force: true });
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Step 2 of 5");
}

/**
 * Each case: the instant, the device time zone, and what Florida's calendar says at that instant.
 * A page that used the device's date instead would get the "device" value, which is different by design.
 */
const CASES = [
  {
    name: "11:30 PM Pacific on Dec 1 (device date Dec 1, Florida is already Dec 2)",
    at: "2026-12-02T07:30:00Z",
    tz: "America/Los_Angeles",
    floridaToday: "2026-12-02",
    deviceToday: "2026-12-01",
  },
  {
    name: "10:30 PM Florida on Dec 1 (a device in Tokyo is already on Dec 2)",
    at: "2026-12-02T03:30:00Z",
    tz: "Asia/Tokyo",
    floridaToday: "2026-12-01",
    deviceToday: "2026-12-02",
  },
  {
    name: "just after midnight Florida on Dec 2, device in Honolulu still on Dec 1",
    at: "2026-12-02T05:05:00Z",
    tz: "Pacific/Honolulu",
    floridaToday: "2026-12-02",
    deviceToday: "2026-12-01",
  },
] as const;

for (const c of CASES) {
  test.describe(c.name, () => {
    test.use({ timezoneId: c.tz });

    test("sanity: the fake clock really puts the device and Florida on different days", async ({ page }) => {
      await page.clock.install({ time: new Date(c.at) });
      await page.goto("/privacy");
      const seen = await page.evaluate(() => ({
        device: new Intl.DateTimeFormat("en-CA").format(new Date()),
        florida: new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date()),
      }));
      expect(seen).toEqual({ device: c.deviceToday, florida: c.floridaToday });
      expect(floridaToday(new Date(c.at))).toBe(c.floridaToday);
    });

    test("booking: min is tomorrow in Florida, max is one year after Florida today; planner: min is today, max +15", async ({ page }) => {
      await page.clock.install({ time: new Date(c.at) });
      await toStep2(page);
      const preferred = page.getByLabel(/^Preferred date/);
      const backup = page.getByLabel(/^Backup date/);
      const min = addDays(c.floridaToday, 1);
      const max = `${Number(c.floridaToday.slice(0, 4)) + 1}${c.floridaToday.slice(4)}`;
      for (const input of [preferred, backup]) {
        await expect(input).toHaveAttribute("min", min);
        await expect(input).toHaveAttribute("max", max);
        await expect(input).toHaveAttribute("type", "date");
      }
      await expect(preferred).toHaveAttribute("aria-required", "true");

      await page.goto("/planner");
      const date = page.getByLabel(/^Date/);
      await expect(date).toHaveAttribute("min", c.floridaToday);
      await expect(date).toHaveAttribute("max", addDays(c.floridaToday, 15));
    });

    test("booking: today (Florida) is refused inline, tomorrow (Florida) is accepted, nothing is clamped", async ({ page }) => {
      await page.clock.install({ time: new Date(c.at) });
      await toStep2(page);
      const preferred = page.getByLabel(/^Preferred date/);
      await preferred.fill(c.floridaToday);
      await expect(preferred).toHaveValue(c.floridaToday); // never silently clamped (D5)
      await expect(page.locator(".inline-error")).toContainText(/^Pick a date from .+ to .+\.$/);
      await expect(preferred).toHaveAttribute("aria-invalid", "true");
      await page.getByRole("button", { name: "Continue" }).click();
      await expect(page.getByRole("heading", { level: 1 })).toContainText("Step 2 of 5");
      await expect(page.locator(":focus")).toContainText("Please fix 1 thing");

      await preferred.fill(addDays(c.floridaToday, 1));
      await page.getByRole("button", { name: "Continue" }).click();
      await expect(page.getByRole("heading", { level: 1 })).toContainText("Step 3 of 5");
    });
  });
}

test.describe("date field rules on the live clock", () => {
  test("empty date: 'Please choose a date.' and focus goes to the summary, input value is untouched", async ({ page }) => {
    await toStep2(page);
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page.getByText("Please choose a date.").first()).toBeVisible();
    await expect(page.locator(":focus")).toContainText("Please fix 1 thing");
    // The summary lists a link that moves focus to the field.
    await page.locator(":focus").getByRole("link", { name: /Preferred date/ }).click();
    await expect(page.getByLabel(/^Preferred date/)).toBeFocused();
    await expectNoAxeViolations(page, "book step 2 (error)");
  });

  test("past dates and dates beyond one year are refused; the backup must differ from the preferred date (D7)", async ({ page }) => {
    const today = floridaToday();
    await toStep2(page);
    const preferred = page.getByLabel(/^Preferred date/);
    const backup = page.getByLabel(/^Backup date/);
    await preferred.fill(addDays(today, -3));
    await expect(page.locator(".inline-error")).toContainText("Pick a date from");
    await preferred.fill(addDays(today, 400));
    await expect(page.locator(".inline-error")).toContainText("Pick a date from");
    await preferred.fill(addDays(today, 10));
    await expect(page.locator(".inline-error")).toHaveCount(0);
    await backup.fill(addDays(today, 10));
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page.getByText("Choose a different day for your backup.").first()).toBeVisible();
    await backup.fill(addDays(today, 11));
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Step 3 of 5");
  });

  test("a booking can be made further out than the forecast: +60 days is accepted (D4)", async ({ page }) => {
    await toStep2(page);
    await page.getByLabel(/^Preferred date/).fill(addDays(floridaToday(), 60));
    await expect(page.locator(".inline-error")).toHaveCount(0);
  });

  test("date input is a native date input, 16 px or larger font and 44 px tall; the value is yyyy-mm-dd (D1, D6, D8)", async ({ page }) => {
    await toStep2(page);
    const preferred = page.getByLabel(/^Preferred date/);
    await expect(preferred).toHaveAttribute("type", "date");
    await expect(page.locator("input[type=date]")).toHaveCount(2); // never split into day/month/year fields
    const fontPx = await preferred.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
    expect(fontPx).toBeGreaterThanOrEqual(16);
    expect((await preferred.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    const date = addDays(floridaToday(), 14);
    await preferred.fill(date);
    expect(await preferred.inputValue()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  test("a ?date= query from the planner prefills the booking date, and an out-of-range one is dropped (D11)", async ({ page }) => {
    const ok = addDays(floridaToday(), 5);
    await page.goto(`/book?package=real-estate&date=${ok}&location=boynton-beach`);
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page.getByLabel(/^Preferred date/)).toHaveValue(ok);
    await page.evaluate(() => sessionStorage.clear());
    await page.goto(`/book?package=real-estate&date=${addDays(floridaToday(), -5)}`);
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page.getByLabel(/^Preferred date/)).toHaveValue("");
  });
});
