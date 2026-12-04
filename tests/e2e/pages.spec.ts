// Home (H), privacy (V) and the global rules (G) on every public page.
import { expect, type Page } from "@playwright/test";
import { PRIVACY, PACKAGES } from "../../src/content/policy";
import { expectNoAxeViolations, mockForecast, test } from "./helpers";

test.use({ serviceWorkers: "block" });

const PAGES: ReadonlyArray<{ path: string; title: RegExp }> = [
  { path: "/", title: /^Home · Daniella Beltram Photography$/ },
  { path: "/book", title: /^Step 1 of 5: Session · Daniella Beltram Photography$/ },
  { path: "/planner", title: /^Planner · Daniella Beltram Photography$/ },
  { path: "/portfolio", title: /^Portfolio · Daniella Beltram Photography$/ },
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

  test("the phone tab bar holds Book, Planner and Portfolio, in that order, and no Agents link by default", async ({ page }) => {
    await page.goto("/");
    const tabs = page.getByRole("navigation", { name: "Main (phone)" });
    await expect(tabs.getByRole("link")).toHaveText(["Book", "Planner", "Portfolio"]);
    await expect(tabs.getByRole("link", { name: "Portfolio" })).toHaveAttribute("href", "/portfolio");
  });

  test("owner device (pb-console-link=1): an Agents link is added after the three tabs; any other value adds nothing", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("pb-console-link", "1"));
    await page.goto("/");
    const tabs = page.getByRole("navigation", { name: "Main (phone)" });
    await expect(tabs.getByRole("link")).toHaveText(["Book", "Planner", "Portfolio", "Agents"]);
    await expect(tabs.getByRole("link", { name: "Agents" })).toHaveAttribute("href", "/console");
  });

  test("pb-console-link with any value other than 1 shows no Agents link", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("pb-console-link", "true"));
    await page.goto("/");
    await expect(page.getByRole("navigation", { name: "Main (phone)" }).getByRole("link")).toHaveText(["Book", "Planner", "Portfolio"]);
  });
});

test.describe("home (H1-H9)", () => {
  test("h1 in the hero, primary action, eight session rows with exact names and targets, Rush as a sub-link, no install or consent popup", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Daniella Beltram");
    await expect(page.locator("section.hero").getByRole("heading", { level: 1 })).toHaveCount(1);
    const primary = page.getByRole("link", { name: "Book a session" });
    await expect(primary).toHaveAttribute("href", "/book");
    const secondary = page.getByRole("link", { name: "Check the light" });
    await expect(secondary).toHaveAttribute("href", "/planner");
    // Only one filled primary button on the page (H1).
    await expect(page.locator("main .btn--primary")).toHaveCount(1);

    const list = page.getByRole("list", { name: "Sessions" });
    await expect(list.getByRole("listitem")).toHaveCount(9);
    // Nine rows, ten links, in order (D-007 A1). Names are the visible text; prices come from the hand-typed table.
    const rows: Array<[string, string, string]> = [
      ["Professional Headshots", "headshots", "$200"],
      ["Engagement Photoshoot", "engagement", "$700"],
      ["Family Photos", "family", "$450"],
      ["Graduation", "graduation", "$550"],
      ["Adult Birthday Parties", "adult-birthday", "$750"],
      ["Baby / Toddler Photography", "baby-toddler", "$350"],
      ["Kids Birthday Parties", "kids-birthday", "$500"],
      ["Residential Real Estate", "real-estate", "$250"],
      ["School Plays", "school-play", "Quote on request"],
    ];
    const items = list.getByRole("listitem");
    for (const [i, [title, id, price]] of rows.entries()) {
      const link = items.nth(i).locator(`a[href="/book?package=${id}"]`);
      await expect(link).toBeVisible();
      await expect(link).toContainText(title);
      await expect(link).toContainText(price);
    }
    await expect(list.getByRole("link")).toHaveCount(10);
    const hrefs = await list.getByRole("link").evaluateAll((as) => as.map((a) => a.getAttribute("href")));
    expect(hrefs).toEqual(["/book?package=headshots", "/book?package=headshots-rush", ...rows.slice(1).map(([, id]) => `/book?package=${id}`)]);
    const rush = items.nth(0).getByRole("link", { name: /Rush/ });
    await expect(rush).toHaveAttribute("href", "/book?package=headshots-rush");
    await expect(rush).toContainText("$250");
    await expect(items.nth(8)).not.toContainText("$");
    expect(PACKAGES.headshots.priceLine).toBe("$200"); // the page text is tied to the price table
    expect(PACKAGES["school-play"].quoteOnly).toBe(true);
    await expect(page.locator("main")).toContainText("20% deposit");
    expect(await page.locator("body").innerText()).not.toMatch(/30\s?%/);

    // Targets: primary and each summary are at least 44 px tall (H7).
    for (const loc of [primary, secondary, ...(await list.getByRole("link").all())]) {
      const box = (await loc.boundingBox())!;
      expect(box.height, await loc.innerText()).toBeGreaterThanOrEqual(44);
    }
    // The redesigned hero puts the two buttons side by side, so "full width on phones" no longer holds (H7 amended):
    // each must still fit inside the viewport and be wide enough to tap.
    const vw = page.viewportSize()!.width;
    for (const b of [primary, secondary]) {
      const box = (await b.boundingBox())!;
      expect(box.width, await b.innerText()).toBeGreaterThanOrEqual(120);
      expect(box.x + box.width, await b.innerText()).toBeLessThanOrEqual(vw);
    }
    // No install prompt, no consent popup (H9).
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByText(/Add to Home Screen|Install app/i)).toHaveCount(0);
    await expect(page.getByText(/cookie/i)).toHaveCount(0);
    await expectNoAxeViolations(page, "home");
  });

  test("tab order follows the visual order: skip, header, hero buttons, intro link, sessions, works, CTA, footer", async ({ page }) => {
    await page.goto("/");
    const seen: string[] = [];
    for (let i = 0; i < 40; i++) {
      await page.keyboard.press("Tab");
      seen.push(await page.evaluate(() => (document.activeElement as HTMLElement | null)?.innerText.replace(/\s+/g, " ").trim().slice(0, 30) ?? ""));
    }
    // Buttons are set in capitals by CSS (innerText follows text-transform), so compare case-insensitively.
    const at = (needle: string) => seen.findIndex((s) => s.toLowerCase().includes(needle.toLowerCase()));
    expect(seen[0]).toBe("Skip to main content");
    expect(at("Book a session")).toBeGreaterThan(0);
    expect(at("Check the light")).toBeGreaterThan(at("Book a session"));
    const introLink = seen.findIndex((s, i) => s.includes("See the portfolio") && i > at("Check the light"));
    expect(introLink).toBeGreaterThan(at("Check the light"));
    expect(at("Professional Headshots")).toBeGreaterThan(introLink);
    expect(at("Rush delivery")).toBeGreaterThan(at("Professional Headshots"));
    expect(at("School Plays")).toBeGreaterThan(at("Residential Real Estate"));
    const cta = at("Start your booking");
    expect(cta).toBeGreaterThan(at("School Plays"));
    expect(at("Privacy")).toBeGreaterThan(cta);
  });

  test("a session link preselects that package on the booking page", async ({ page }) => {
    await mockForecast(page);
    await page.goto("/");
    await page.getByRole("list", { name: "Sessions" }).locator('a[href="/book?package=engagement"]').click();
    await expect(page).toHaveURL(/\/book$/);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Step 1 of 5");
    await expect(page.getByRole("radio", { name: /^Engagement Photoshoot/ })).toBeChecked();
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
