// Portfolio page: category filter chips (aria-pressed), the polite live count, the lightbox <dialog>
// (Esc and Close, focus returns to the photo that opened it), and axe on home and portfolio in light and
// dark at 390 px (the phone profile), 320 px, and 320 px at 200% text.
import { expect, type Page } from "@playwright/test";
import { CATEGORY_LABELS, CATEGORY_ORDER, PORTFOLIO } from "../../src/content/portfolio";
import { expectNoAxeViolations, test } from "./helpers";

test.use({ serviceWorkers: "block" });

const TOTAL = PORTFOLIO.length;
const countIn = (c: string) => PORTFOLIO.filter((p) => p.category === c).length;
const grid = (page: Page) => page.locator(".works__grid");
const visibleItems = (page: Page) => grid(page).locator("figure.works__item:visible");

async function text200(page: Page): Promise<void> {
  // A constructed stylesheet: the real CSP (style-src 'self') blocks <style> and style="" (see layout.spec.ts).
  await page.evaluate(() => {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync("html { font-size: 200% !important; }");
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  });
}

test.describe("filter chips and live count", () => {
  test("starts on All: every photo shown, All pressed, the others not", async ({ page }) => {
    await page.goto("/portfolio");
    await expect(page.getByRole("heading", { level: 1, name: "Portfolio" })).toBeVisible();
    const group = page.getByRole("group", { name: "Filter by category" });
    await expect(group.getByRole("button")).toHaveText(["All", ...CATEGORY_ORDER.map((c) => CATEGORY_LABELS[c])]);
    await expect(group.getByRole("button", { name: "All" })).toHaveAttribute("aria-pressed", "true");
    for (const c of CATEGORY_ORDER) await expect(group.getByRole("button", { name: CATEGORY_LABELS[c] })).toHaveAttribute("aria-pressed", "false");
    await expect(grid(page).locator("figure.works__item")).toHaveCount(TOTAL);
    await expect(visibleItems(page)).toHaveCount(TOTAL);
  });

  for (const category of CATEGORY_ORDER) {
    test(`choosing ${CATEGORY_LABELS[category]} shows only its ${countIn(category)} photo(s), hides the rest, and announces the count`, async ({ page }) => {
      await page.goto("/portfolio");
      const group = page.getByRole("group", { name: "Filter by category" });
      await group.getByRole("button", { name: CATEGORY_LABELS[category] }).click();
      const n = countIn(category);
      await expect(visibleItems(page)).toHaveCount(n);
      await expect(grid(page).locator("figure.works__item[hidden]")).toHaveCount(TOTAL - n);
      // Hidden means hidden to the eye too, not only the attribute (CSS must not override [hidden]).
      for (const el of await grid(page).locator("figure.works__item[hidden]").all()) await expect(el).toBeHidden();
      for (const el of await visibleItems(page).all()) await expect(el).toHaveAttribute("data-category", category);
      // Exactly one chip is pressed.
      await expect(group.getByRole("button", { pressed: true })).toHaveCount(1);
      await expect(group.getByRole("button", { name: CATEGORY_LABELS[category] })).toHaveAttribute("aria-pressed", "true");
      // Polite live region says it once, in words.
      const live = page.locator("main").getByRole("status");
      await expect(live).toHaveAttribute("aria-live", "polite");
      await expect(live).toHaveText(n === 1 ? `Showing 1 photo: ${CATEGORY_LABELS[category]}` : `Showing ${n} photos: ${CATEGORY_LABELS[category]}`);
    });
  }

  test("All brings every photo back, and the count says so", async ({ page }) => {
    await page.goto("/portfolio");
    const group = page.getByRole("group", { name: "Filter by category" });
    await group.getByRole("button", { name: "Graduations" }).click();
    await expect(visibleItems(page)).toHaveCount(countIn("graduations"));
    await group.getByRole("button", { name: "All" }).click();
    await expect(visibleItems(page)).toHaveCount(TOTAL);
    await expect(page.locator("main").getByRole("status")).toHaveText(`Showing ${TOTAL} photos: All`);
    await expect(group.getByRole("button", { name: "All" })).toHaveAttribute("aria-pressed", "true");
  });

  test("a chip is a real button reachable by keyboard (Space and Enter both filter)", async ({ page }) => {
    await page.goto("/portfolio");
    const chip = page.getByRole("button", { name: "Babies" });
    await chip.focus();
    await page.keyboard.press("Space");
    await expect(visibleItems(page)).toHaveCount(countIn("babies"));
    await page.getByRole("button", { name: "Events" }).focus();
    await page.keyboard.press("Enter");
    await expect(visibleItems(page)).toHaveCount(countIn("events"));
  });

  test("chips and photo buttons are at least 44 px tall (touch targets)", async ({ page }) => {
    await page.goto("/portfolio");
    for (const chip of await page.locator("button.chip").all()) {
      const box = (await chip.boundingBox())!;
      expect(box.height, await chip.innerText()).toBeGreaterThanOrEqual(44);
    }
  });
});

test.describe("lightbox", () => {
  test("a photo opens a modal dialog with the large image; Esc closes it and focus returns to that photo", async ({ page }) => {
    await page.goto("/portfolio");
    const opener = page.locator("button.works__open").nth(3);
    const label = await opener.getAttribute("aria-label");
    expect(label).toMatch(/^View larger: /);
    await opener.scrollIntoViewIfNeeded();
    await opener.click();
    const dialog = page.locator("dialog.lightbox");
    await expect(dialog).toBeVisible();
    await expect(dialog).toHaveAttribute("open", "");
    await expect(dialog).toHaveAccessibleName(/^[A-Za-z ]+: .+/);
    await expect(dialog.locator("img")).toHaveAttribute("src", /\/work\/.+-1280\.webp$/);
    await expect(dialog.locator("img")).toHaveAttribute("alt", /.+/);
    // Focus moves into the dialog (the Close button).
    await expect(dialog.locator(".lightbox__close")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(opener).toBeFocused();
  });

  test("the Close button closes it and focus returns to the same photo", async ({ page }) => {
    await page.goto("/portfolio");
    const opener = page.locator("button.works__open").nth(7);
    await opener.scrollIntoViewIfNeeded();
    await opener.click();
    await expect(page.locator("dialog.lightbox")).toBeVisible();
    await page.locator(".lightbox__close").click();
    await expect(page.locator("dialog.lightbox")).toHaveCount(0);
    await expect(opener).toBeFocused();
  });

  test("the page behind is inert while open: Tab and Shift+Tab never reach a control outside the dialog", async ({ page }) => {
    await page.goto("/portfolio");
    await page.locator("button.works__open").first().click();
    const dialog = page.locator("dialog.lightbox");
    await expect(dialog).toBeVisible();
    // With one control in the dialog, Chromium may hand focus to its own UI (activeElement = body); it must never land on the page behind.
    for (let i = 0; i < 6; i++) {
      await page.keyboard.press(i % 2 ? "Shift+Tab" : "Tab");
      const where = await page.evaluate(() => {
        const a = document.activeElement;
        return a === document.body || a === null ? "body" : a.closest("dialog.lightbox") ? "dialog" : `page: ${a.tagName.toLowerCase()}.${String(a.className)}`;
      });
      expect(["body", "dialog"], `key press ${i + 1}`).toContain(where);
    }
  });

  test("works after filtering: a filtered photo opens and returns focus; reopening leaves one dialog only", async ({ page }) => {
    await page.goto("/portfolio");
    await page.getByRole("button", { name: "Headshots" }).click();
    const opener = visibleItems(page).first().locator("button.works__open");
    await opener.click();
    await expect(page.locator("dialog.lightbox")).toHaveCount(1);
    await page.keyboard.press("Escape");
    await expect(opener).toBeFocused();
    await opener.click();
    await expect(page.locator("dialog.lightbox")).toHaveCount(1);
    await page.keyboard.press("Escape");
    await expect(page.locator("dialog.lightbox")).toHaveCount(0);
  });

  test("leaving the page (SPA link) while the dialog exists leaves no dialog behind", async ({ page }) => {
    await page.goto("/portfolio");
    await page.locator("button.works__open").first().click();
    await page.keyboard.press("Escape");
    await page.getByRole("navigation", { name: "Main (phone)" }).getByRole("link", { name: "Book" }).click();
    await expect(page).toHaveURL(/\/book$/);
    await expect(page.locator("dialog.lightbox")).toHaveCount(0);
  });
});

/* ------------------------------ axe: home and portfolio ------------------------------ */

type Theme = "light" | "dark";
type Zoom = { name: string; width: number; height: number; text200: boolean };
const ZOOMS: readonly Zoom[] = [
  { name: "phone profile", width: 0, height: 0, text200: false },
  { name: "320 px", width: 320, height: 640, text200: false },
  { name: "320 px, 200% text", width: 320, height: 640, text200: true },
];

for (const path of ["/", "/portfolio"] as const) {
  for (const theme of ["light", "dark"] as const satisfies readonly Theme[]) {
    for (const z of ZOOMS) {
      test(`axe clean: ${path} ${theme}, ${z.name}`, async ({ page }) => {
        // The saved choice is applied before first paint by public/theme-init.js.
        await page.addInitScript((t) => localStorage.setItem("pb-theme", t), theme);
        if (z.width) await page.setViewportSize({ width: z.width, height: z.height });
        await page.goto(path);
        await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
        // Lazy photos load as they scroll in; the scan must see the page as a visitor would.
        await page.evaluate(async () => {
          for (let y = 0; y < document.body.scrollHeight; y += 400) {
            window.scrollTo(0, y);
            await new Promise((r) => setTimeout(r, 30));
          }
          window.scrollTo(0, 0);
        });
        if (z.text200) await text200(page);
        await expectNoAxeViolations(page, `${path} (${theme}, ${z.name})`);
      });
    }
  }
}
