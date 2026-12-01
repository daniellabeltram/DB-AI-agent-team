// Worked example 2 (Playwright + axe): automated WCAG A/AA scan of the review-and-deposit step,
// following https://playwright.dev/docs/accessibility-testing. Automated scans can't catch every
// WCAG issue, so the manual VoiceOver/TalkBack script still runs before releases.
// Run: cd knowledge && npx playwright test qa-engineer/examples/02-accessibility.spec.mjs --trace off
import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { readFileSync } from "node:fs";

const SITE = "https://photobookingteam.test";
const PAGE = readFileSync(new URL("./fixtures/review-and-deposit.html", import.meta.url), "utf8");
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

test("review-and-deposit step has no detectable WCAG A/AA violations", async ({ page }) => {
  await page.route(`${SITE}/book`, (r) => r.fulfill({ contentType: "text/html", body: PAGE }));
  await page.goto(`${SITE}/book`);
  const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  expect(results.violations).toEqual([]);
});

// NOTE: this fixture is served through page.route with no CSP header, so editing its <style> text is fine here.
// Against the REAL site (CSP style-src 'self'), addStyleTag() and style="" fail: use document.adoptedStyleSheets
// with a CSSStyleSheet (see docs/playwright-accessibility.md and tests/e2e/pages.spec.ts).
test("the scan really catches problems (an unlabeled field + low-contrast text)", async ({ page }) => {
  const broken = PAGE
    .replace('<label for="email">Email (required)</label>', "")
    .replace(".policy { color: var(--muted);", ".policy { color: #c8c8c8;");
  await page.route(`${SITE}/broken`, (r) => r.fulfill({ contentType: "text/html", body: broken }));
  await page.goto(`${SITE}/broken`);
  const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  const ids = results.violations.map((v) => v.id);
  expect(ids).toContain("label");
  expect(ids).toContain("color-contrast");
});

test("primary targets are at least 44×44 CSS px (Apple HIG default; WCAG 2.5.8 minimum is 24×24)", async ({ page }) => {
  await page.route(`${SITE}/book`, (r) => r.fulfill({ contentType: "text/html", body: PAGE }));
  await page.goto(`${SITE}/book`);
  const box = await page.getByRole("button", { name: /deposit with Stripe/ }).boundingBox();
  expect(box.height).toBeGreaterThanOrEqual(44);
  const check = await page.getByLabel("I agree to the deposit terms").boundingBox();
  expect(Math.min(check.width, check.height)).toBeGreaterThanOrEqual(24);
});
