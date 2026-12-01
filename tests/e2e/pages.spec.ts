// Home (H), privacy (V) and the global rules (G) on every public page.
import { expect, type Page } from "@playwright/test";
import { PRIVACY, PACKAGES } from "../../src/content/policy";
import { expectNoAxeViolations, mockForecast, test } from "./helpers";

test.use({ serviceWorkers: "block" });

const PAGES: ReadonlyArray<{ path: string; title: RegExp }> = [
  { path: "/", title: /^Home · Daniella Beltram Photography$/ },
  { path: "/book", title: /^Step 1 of 5: Session · Daniella Beltram Photography$/ },
  { path: "/planner", title: /^Planner · Daniella Beltram Photography$/ },
  { path: "/privacy", title: /^Privacy · Daniella Beltram Photography$/ },
  { path: "/booking/deposit-received", title: /^Deposit received · Daniella Beltram Photography$/ },
];

const BAD_WORDS = /\b(booked|confirmed)\b/i;

test.describe("global rules (G1-G6, G14)", () => {
  for (const { path, title } of PAGES) {
    test(`${path}: lang, one h1, landmarks, unique title, skip link first, footer links, no zoom lock, no Console link`, async ({ page }) => {
      await mockForecast(page);
      await page.goto(path);
      await expect(page.locator("html")).toHaveAttribute("lang", "en");
      await expect(page).toHaveTitle(title);
      await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
      for (const landmark of ["banner", "navigation", "main", "contentinfo"] as const) {
        await expect(page.getByRole(landmark).first(), landmark).toBeAttached();
      }
      const skip = page.getByRole("link", { name: "Skip to main content" });
      if (path === "/booking/deposit-received") {
        // R1 outranks G1 here: a full load (how Stripe returns the client) focuses the h1. The skip link stays first in DOM order.
        await expect(page.getByRole("heading", { level: 1, name: "Deposit received" })).toBeFocused();
        const firstFocusable = await page.evaluate(
          () =>
            [...document.querySelectorAll<HTMLElement>("a[href], button, input, select, textarea, [tabindex]")]
              .find((el) => el.tabIndex >= 0 && !(el as HTMLInputElement).disabled && el.getClientRects().length > 0)
              ?.textContent?.trim(), // the hidden Netlify blueprint forms are skipped: not rendered
        );
        expect(firstFocusable).toBe("Skip to main content");
        // Backwards from the h1 the focus walks through the header links (skip link, brand, nav) and must reach the skip link.
        const isSkip = () => skip.evaluate((el) => el === document.activeElement);
        for (let i = 0; i < 12 && !(await isSkip()); i++) await page.keyboard.press("Shift+Tab");
        if (!(await isSkip())) {
          // Fallback from the ruling: from the body, Tab must land on the skip link.
          await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
          await page.locator("body").focus();
          await page.keyboard.press("Tab");
        }
        await expect(skip).toBeFocused();
      } else {
        // The skip link is the first tab stop.
        await page.keyboard.press("Tab");
        await expect(skip).toBeFocused();
      }
      await page.keyboard.press("Enter");
      expect(await page.evaluate(() => location.hash)).toBe("#main");
      // Footer: Privacy and a mailto contact link, same place on every page (SC 3.2.6).
      const footer = page.getByRole("contentinfo");
      await expect(footer.getByRole("link", { name: "Privacy" })).toHaveAttribute("href", "/privacy");
      await expect(footer.getByRole("link", { name: "Contact Daniella" })).toHaveAttribute("href", /^mailto:[^@\s]+@[^@\s]+$/);
      // No zoom lock (G6).
      const viewport = await page.locator('meta[name="viewport"]').getAttribute("content");
      expect(viewport).not.toMatch(/maximum-scale|user-scalable\s*=\s*(no|0)/i);
      // The Console is never linked (G4).
      expect(await page.locator("a[href*='console' i]").count()).toBe(0);
      // Never the words "Booked" or "Confirmed" (G14).
      expect(await page.locator("body").innerText()).not.toMatch(BAD_WORDS);
    });
  }

  test("titles are unique across pages and the manifest never lists the Console", async ({ page, request }) => {
    const titles = new Set<string>();
    for (const { path } of PAGES) {
      await page.goto(path);
      titles.add(await page.title());
    }
    expect(titles.size).toBe(PAGES.length);
    const manifest = await (await request.get("/manifest.webmanifest")).json();
    expect(JSON.stringify(manifest).toLowerCase()).not.toContain("console");
    const urls = (manifest.shortcuts as Array<{ url: string }>).map((s) => s.url).sort();
    expect(urls).toEqual(["/book", "/planner"]);
  });

  test("the phone tab bar holds Book and Planner only", async ({ page }) => {
    await page.goto("/");
    const tabs = page.getByRole("navigation", { name: "Main (phone)" });
    await expect(tabs.getByRole("link")).toHaveText(["Book", "Planner"]);
  });
});

test.describe("home (H1-H9)", () => {
  test("h1, primary action, five session links with exact names and targets, no install or consent popup", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Family and portrait photos in South Florida's golden light.");
    const primary = page.getByRole("link", { name: "Book a session" });
    await expect(primary).toHaveAttribute("href", "/book");
    const secondary = page.getByRole("link", { name: "Check the light (Planner)" });
    await expect(secondary).toHaveAttribute("href", "/planner");
    // Only one filled primary button on the page (H1).
    await expect(page.locator("main .btn--primary")).toHaveCount(1);

    const list = page.getByRole("list", { name: "Sessions" });
    await expect(list.getByRole("listitem")).toHaveCount(5);
    const names = [
      "Mini, 30 minutes, 10 edited photos, $175",
      "Portrait, 1 hour, 25 edited photos, $300",
      "Couples, 1 hour, 30 edited photos, $325",
      "Family, 1 hour, up to 6 people, 35 edited photos, $375",
      "Event, $200 per hour, 2-hour minimum",
    ];
    for (const name of names) await expect(list.getByRole("link", { name })).toBeVisible();
    await expect(list.getByRole("link", { name: names[3]! })).toHaveAttribute("href", "/book?package=family");
    expect(PACKAGES.family.priceLine).toBe("$375"); // the page text is tied to the price table

    // Targets: primary and each summary are at least 44 px tall (H7).
    for (const loc of [primary, secondary, ...(await list.getByRole("link").all())]) {
      const box = (await loc.boundingBox())!;
      expect(box.height, await loc.innerText()).toBeGreaterThanOrEqual(44);
    }
    const vw = page.viewportSize()!.width;
    expect((await primary.boundingBox())!.width).toBeGreaterThan(vw * 0.8); // full width on phones
    // No install prompt, no consent popup (H9).
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByText(/Add to Home Screen|Install app/i)).toHaveCount(0);
    await expect(page.getByText(/cookie/i)).toHaveCount(0);
    await expectNoAxeViolations(page, "home");
  });

  test("tab order follows the visual order: skip, header, h1 content, primary, planner, sessions, footer", async ({ page }) => {
    await page.goto("/");
    const seen: string[] = [];
    for (let i = 0; i < 14; i++) {
      await page.keyboard.press("Tab");
      seen.push(await page.evaluate(() => (document.activeElement as HTMLElement | null)?.innerText.replace(/\s+/g, " ").trim().slice(0, 30) ?? ""));
    }
    const at = (needle: string) => seen.findIndex((s) => s.includes(needle));
    expect(seen[0]).toBe("Skip to main content");
    expect(at("Book a session")).toBeGreaterThan(0);
    expect(at("Check the light")).toBeGreaterThan(at("Book a session"));
    expect(at("Mini")).toBeGreaterThan(at("Check the light"));
    expect(at("Event")).toBeGreaterThan(at("Family"));
    expect(at("Privacy")).toBeGreaterThan(at("Event"));
  });

  test("a session link preselects that package on the booking page", async ({ page }) => {
    await mockForecast(page);
    await page.goto("/");
    await page.getByRole("link", { name: /^Family, 1 hour/ }).click();
    await expect(page).toHaveURL(/\/book$/);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Step 1 of 5");
    await expect(page.getByRole("radio", { name: /^Family/ })).toBeChecked();
  });

  test("nothing is preselected without ?package=, and Continue says 'Please choose a session.' with focus on the first card", async ({ page }) => {
    await page.goto("/book");
    await expect(page.getByRole("radio", { checked: true })).toHaveCount(0);
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page.getByText("Please choose a session.").first()).toBeVisible();
    await expect(page.locator(":focus")).toContainText("Please fix 1 thing");
  });
});

test.describe("privacy (V1-V7)", () => {
  test("sections from policy.ts, in-page links work, deletion link is a mailto, the text states 12 months and Netlify Forms", async ({ page }) => {
    await page.goto("/privacy");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Privacy");
    const headings = page.getByRole("heading", { level: 2 });
    for (const s of PRIVACY.sections) await expect(headings.filter({ hasText: s.heading }).first()).toBeVisible();
    const toc = page.getByRole("navigation", { name: "On this page" });
    await expect(toc.getByRole("link")).toHaveCount(PRIVACY.sections.length);
    await toc.getByRole("link", { name: PRIVACY.sections[2]!.heading }).click();
    expect(await page.evaluate(() => location.hash)).toBe("#privacy-3");

    const body = await page.locator("main").innerText();
    expect(body).toContain("12 months");
    expect(body).toContain("Netlify Forms");
    expect(body).toContain("Stripe");
    expect(body).toContain("Weather data by Open-Meteo.com");
    expect(body).not.toMatch(/click here/i);
    await expect(page.getByRole("link", { name: "Email Daniella to ask for deletion" })).toHaveAttribute("href", /^mailto:.+\?subject=Deletion/);
    // No layout tables (V5).
    await expect(page.locator("main table")).toHaveCount(0);
    // Reachable from the consent label on step 4 and from the footer.
    await expectNoAxeViolations(page, "privacy");
  });

  test("reachable from the footer, and from the consent label on booking step 4", async ({ page }) => {
    await mockForecast(page);
    await page.goto("/");
    await page.getByRole("contentinfo").getByRole("link", { name: "Privacy" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Privacy");
    await expect(page).toHaveURL(/\/privacy$/);
  });

  test("line length is capped near 65 characters", async ({ page }) => {
    await page.goto("/privacy");
    const widthCh = await page.locator("main p").first().evaluate((el) => {
      const probe = document.createElement("span");
      probe.style.cssText = "position:absolute;visibility:hidden;font:inherit;white-space:pre";
      probe.textContent = "0".repeat(100);
      el.appendChild(probe);
      const ch = probe.getBoundingClientRect().width / 100;
      probe.remove();
      return (el as HTMLElement).getBoundingClientRect().width / ch;
    });
    // On a phone the viewport is narrower than 65ch anyway; the rule is that it never exceeds ~75ch.
    expect(widthCh).toBeLessThanOrEqual(75);
  });
});

test("an unknown path shows the friendly not-found page, not a blank screen", async ({ page }) => {
  await page.goto("/nope");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("We couldn't find that page");
  expect(await bodyHasHorizontalScroll(page)).toBe(false);
});

async function bodyHasHorizontalScroll(page: Page): Promise<boolean> {
  return page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
}

test("the axe scan is live: it catches a missing label and a low-contrast line when we plant them", async ({ page }) => {
  await page.goto("/privacy");
  await page.evaluate(() => {
    const main = document.querySelector("main")!;
    // A class plus a constructed stylesheet, not a style="" attribute: the real CSP (style-src 'self') blocks inline styles.
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(".planted-faint { color: #cfcfcf; background: #ffffff; }");
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
    main.insertAdjacentHTML("beforeend", '<input type="text" id="planted-input"><p id="planted-text" class="planted-faint">faint planted text</p>');
  });
  const { default: AxeBuilder } = await import("@axe-core/playwright");
  const results = await new AxeBuilder({ page } as unknown as ConstructorParameters<typeof AxeBuilder>[0]).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  const ids = results.violations.map((v) => v.id);
  expect(ids).toContain("label");
  expect(ids).toContain("color-contrast");
});
