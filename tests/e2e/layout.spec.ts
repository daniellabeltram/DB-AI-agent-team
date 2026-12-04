// Layout and zoom: no horizontal scroll at 320 px (also at 200% text), the real Pay bar height against
// --pay-bar-height, focus never hidden behind the sticky bars (SC 2.4.11), touch targets (SC 2.5.8).
// "200% text" is the browser text-size setting: the root font size doubles and every rem follows.
import { expect, type Page } from "@playwright/test";
import { addDays, expectNoAxeViolations, expectStep, fillToReview, floridaToday, known, mockForecast, test } from "./helpers";

test.use({ serviceWorkers: "block" });

const DATE = addDays(floridaToday(), 30);
type Zoom = "100% text" | "200% text";

async function text200(page: Page): Promise<void> {
  // Not addStyleTag: that inserts a <style> element, which the real CSP (style-src 'self') blocks. A constructed
  // stylesheet is allowed by the CSP and is what a user's own "larger text" setting amounts to.
  await page.evaluate(() => {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync("html { font-size: 200% !important; }");
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  });
}

/** scrollWidth vs clientWidth, plus the elements that stick out (for a useful failure message). */
async function horizontalOverflow(page: Page): Promise<string | null> {
  const r = await page.evaluate(() => {
    const w = document.documentElement.clientWidth;
    const sw = document.documentElement.scrollWidth;
    const els = [...document.querySelectorAll<HTMLElement>("body *")]
      .filter((el) => el.getBoundingClientRect().right > w + 1 && getComputedStyle(el).position !== "fixed")
      .slice(0, 4)
      .map((el) => `${el.tagName.toLowerCase()}.${String(el.className).split(" ")[0]} right=${Math.round(el.getBoundingClientRect().right)}`);
    return { w, sw, els };
  });
  return r.sw > r.w ? `scrollWidth ${r.sw} > clientWidth ${r.w}; wide: ${r.els.join(", ")}` : null;
}

/* ------------------------- 320 px: no horizontal scroll ------------------------- */

/** Known overflow at 200% text, by page or step. Everything not listed passes and must keep passing. */
const KNOWN_OVERFLOW: Readonly<Record<string, string>> = {};

for (const zoom of ["100% text", "200% text"] as const satisfies readonly Zoom[]) {
  test.describe(`320 px wide, ${zoom}`, () => {
    test.use({ viewport: { width: 320, height: 640 } });

    const pages: Array<{ name: string; open: (page: Page) => Promise<void> }> = [
      { name: "/", open: async (p) => void (await p.goto("/")) },
      {
        name: "/planner (result shown)",
        open: async (p) => {
          await p.goto(`/planner?location=fort-lauderdale-beach&date=${addDays(floridaToday(), 2)}`);
          await expect(p.getByRole("region", { name: "Golden hour" })).toContainText("Arrive by");
        },
      },
      { name: "/privacy", open: async (p) => void (await p.goto("/privacy")) },
      { name: "/portfolio", open: async (p) => void (await p.goto("/portfolio")) },
      {
        name: "/booking/deposit-received (Adult Birthday)",
        open: async (p) => {
          await p.goto("/privacy");
          await p.evaluate(() => {
            sessionStorage.setItem("lastBookingRef", "PB-20261221-K7Q3");
            sessionStorage.setItem("lastBookingPackage", "adult-birthday");
          });
          await p.goto("/booking/deposit-received");
        },
      },
      {
        name: "/console",
        open: async (p) => {
          await p.route("**/api/console/**", (r) => r.fulfill({ status: 401, json: { error: { code: "unauthorized", message: "x" } } }));
          await p.goto("/console");
          await expect(p.getByLabel("Password", { exact: true })).toBeVisible();
        },
      },
      { name: "/nope", open: async (p) => void (await p.goto("/nope")) },
    ];
    for (const pg of pages) {
      const id = KNOWN_OVERFLOW[`${zoom}|${pg.name}`];
      const t = id ? known : test;
      t(`${id ? `${id} ` : ""}${pg.name}: no horizontal scroll`, async ({ page }) => {
        await mockForecast(page);
        await pg.open(page);
        if (zoom === "200% text") await text200(page);
        expect(await horizontalOverflow(page), `${pg.name} at 320 px, ${zoom}`).toBeNull();
      });
    }

    const stepsTo: Array<{ step: number; prep?: (p: Page) => Promise<void> }> = [
      { step: 1 },
      { step: 2 },
      { step: 3 },
      { step: 4 },
      { step: 5 },
    ];
    for (const { step } of stepsTo) {
      const id = KNOWN_OVERFLOW[`${zoom}|book step ${step}`];
      const t = id ? known : test;
      t(`${id ? `${id} ` : ""}book step ${step}: no horizontal scroll (long name, long email, 300-character note, Adult Birthday)`, async ({ page }) => {
        await mockForecast(page);
        await page.goto("/book");
        await fillToReview(
          page,
          { pkg: "adult-birthday", date: DATE, backup: addDays(DATE, 1), location: "fort-lauderdale-beach", locationName: "Fort Lauderdale", name: "Narrow Screen Tester With A Rather Long Synthetic Name", email: "a.very.long.synthetic.address.for.layout.testing@example.com", notes: "x".repeat(300) },
          step,
        );
        if (zoom === "200% text") await text200(page);
        expect(await horizontalOverflow(page), `step ${step} at 320 px, ${zoom}`).toBeNull();
      });
    }
  });
}

/* --------------------------------- Pay bar --------------------------------- */

async function measurePayBar(page: Page) {
  return page.evaluate(() => {
    const bar = document.querySelector<HTMLElement>(".pay-bar")!;
    const probe = document.createElement("div");
    probe.style.cssText = "height: var(--pay-bar-height); position: absolute; visibility: hidden; width: 1px";
    document.body.appendChild(probe);
    const reserved = probe.getBoundingClientRect().height;
    probe.remove();
    const main = document.querySelector<HTMLElement>("main")!;
    return {
      height: Math.round(bar.getBoundingClientRect().height * 10) / 10,
      reserved,
      viewport: window.innerHeight,
      sticky: getComputedStyle(bar).position === "fixed",
      mainPaddingBottom: parseFloat(getComputedStyle(main).paddingBottom),
      scrollPaddingBottom: parseFloat(getComputedStyle(document.documentElement).scrollPaddingBottom) || 0,
    };
  });
}

const VIEWPORTS = [
  { name: "iPhone 13 (390x664 visible)", width: 390, height: 664 },
  { name: "Pixel 7 (412x839)", width: 412, height: 839 },
  { name: "small phone (320x640)", width: 320, height: 640 },
  { name: "tiny phone (320x568)", width: 320, height: 568 },
] as const;

/** At 100% text the bar is sticky on these phones and taller than --pay-bar-height: F-6. */
const PAYBAR_KNOWN: Readonly<Record<string, string>> = {
};

test.describe("step 5 Pay bar (BP1-BP6)", () => {
  for (const vp of VIEWPORTS) {
    for (const zoom of ["100% text", "200% text"] as const) {
      const id = PAYBAR_KNOWN[`${vp.name}|${zoom}`];
      const t = id ? known : test;

      t(`${id ? `${id} ` : ""}${vp.name}, ${zoom}: the space reserved by --pay-bar-height covers the real bar, or the bar is static above 35% of the viewport`, async ({ page }, info) => {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        await mockForecast(page);
        await page.goto("/book");
        if (zoom === "200% text") await text200(page);
        await fillToReview(page, { pkg: "engagement", date: DATE, location: "boynton-beach", locationName: "Boynton Beach" });
        if (zoom === "200% text") await text200(page);
        const m = await measurePayBar(page);
        info.annotations.push({
          type: "pay-bar",
          description: `${vp.name}, ${zoom}: bar ${m.height}px, --pay-bar-height ${m.reserved}px, content padding ${m.mainPaddingBottom}px, sticky=${m.sticky}, ${Math.round((m.height / m.viewport) * 100)}% of the viewport`,
        });
        console.log(`PAY-BAR ${vp.name}, ${zoom}: bar ${m.height}px vs --pay-bar-height ${m.reserved}px (content padding ${m.mainPaddingBottom}px, sticky=${m.sticky}, ${Math.round((m.height / m.viewport) * 100)}% of viewport)`);
        if (m.height > m.viewport * 0.35) {
          expect(m.sticky, `bar is ${m.height}px of ${m.viewport}px (over 35%): it must be static (BP4)`).toBe(false);
        } else {
          // Sticky: the bar covers the bottom of the page unless the page reserves at least its height (BP3).
          expect(m.reserved, `--pay-bar-height is ${m.reserved}px but the real bar is ${m.height}px`).toBeGreaterThanOrEqual(m.height);
          expect(m.mainPaddingBottom, `content padding-bottom ${m.mainPaddingBottom}px vs bar ${m.height}px`).toBeGreaterThanOrEqual(m.height);
          expect(m.scrollPaddingBottom, `scroll-padding-bottom ${m.scrollPaddingBottom}px vs bar ${m.height}px`).toBeGreaterThanOrEqual(m.height);
        }
      });

      t(`${id ? `${id} ` : ""}${vp.name}, ${zoom}: Tab through step 5, no focused control is hidden behind a sticky bar (SC 2.4.11)`, async ({ page }) => {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        await mockForecast(page);
        await page.goto("/book");
        if (zoom === "200% text") await text200(page);
        await fillToReview(page, { pkg: "adult-birthday", date: DATE, backup: addDays(DATE, 1), location: "boynton-beach", locationName: "Boynton Beach" });
        if (zoom === "200% text") await text200(page);
        await page.locator("h1").focus();
        const hidden: string[] = [];
        for (let i = 0; i < 30; i++) {
          await page.keyboard.press("Tab");
          const r = await page.evaluate(() => {
            const el = document.activeElement as HTMLElement | null;
            if (!el || el === document.body) return null;
            const bars = [...document.querySelectorAll<HTMLElement>(".pay-bar, .tab-bar")].filter((b) => getComputedStyle(b).position === "fixed" && !b.hidden);
            const box = el.getBoundingClientRect();
            const covered = bars.some((b) => {
              if (b.contains(el)) return false;
              const o = b.getBoundingClientRect();
              return box.bottom > o.top + 0.5 && box.top < o.bottom - 0.5;
            });
            const label = (el.getAttribute("aria-label") || el.textContent || el.id || el.tagName).replace(/\s+/g, " ").trim().slice(0, 40);
            return { covered, label };
          });
          if (r?.covered) hidden.push(`${r.label} (under a bar)`);
        }
        expect([...new Set(hidden)]).toEqual([]);
      });
    }
  }

  test("on step 5 the tab bar gives way to the Pay bar; the bar has its group name, caption and a 44 px button, and stays on screen", async ({ page }) => {
    await mockForecast(page);
    await page.goto("/book");
    await fillToReview(page, { pkg: "real-estate", date: DATE, location: "boynton-beach", locationName: "Boynton Beach" });
    await expect(page.getByRole("navigation", { name: "Main (phone)" })).toBeHidden();
    const group = page.getByRole("group", { name: "Payment" });
    await expect(group).toContainText("Secure checkout by Stripe · Daniella Beltram Photography");
    const pay = group.getByRole("button", { name: /^Pay \$50\.00 deposit with Stripe$/ });
    expect((await pay.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    const box = (await group.boundingBox())!;
    expect(Math.round(box.y + box.height)).toBeLessThanOrEqual(page.viewportSize()!.height);
  });
});

/* ------------------------------ Touch targets ------------------------------ */

test("touch targets: controls on every wizard step are at least 44 px tall (24 px is the hard floor)", async ({ page }) => {
  await mockForecast(page);
  await page.goto("/book");
  const small: string[] = [];
  const scan = async (step: number) => {
    const found = await page.evaluate(() => {
      const sel = "button, a[href], input:not([type=hidden]), select, textarea, summary, [role=button]";
      return [...document.querySelectorAll<HTMLElement>(`main ${sel}, footer a`)]
        .filter((el) => !el.closest("[hidden]") && getComputedStyle(el).visibility !== "hidden")
        .map((el) => {
          // A visually hidden radio or checkbox is operated through its label: measure that.
          const target = el instanceof HTMLInputElement && (el.type === "radio" || el.type === "checkbox") ? (el.labels?.[0] ?? el.closest("label") ?? el) : el;
          const r = target.getBoundingClientRect();
          return { name: (el.getAttribute("aria-label") || el.textContent || (el as HTMLInputElement).name || el.tagName).replace(/\s+/g, " ").trim().slice(0, 36), h: Math.round(r.height), w: Math.round(r.width) };
        });
    });
    // The attribution link is a lone text link with nothing interactive within 24 px: SC 2.5.8's spacing exception applies.
    for (const f of found) if (f.h < 44 && f.h > 0 && !f.name.startsWith("Weather data by")) small.push(`step ${step}: ${f.name} ${f.w}x${f.h}`);
  };
  await expectStep(page, 1);
  await scan(1);
  await page.getByRole("radio", { name: /^Professional Headshots/ }).check({ force: true });
  await scan(1); // the Headshots Delivery radios are open
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel(/^Preferred date/).fill(DATE);
  await page.getByRole("radio", { name: /A specific time/ }).check({ force: true });
  await page.getByLabel(/^Start time/).fill("17:30");
  await scan(2);
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("radio", { name: /Boynton Beach/ }).check({ force: true });
  await expect(page.getByRole("region", { name: "Golden hour" })).toContainText("Arrive by");
  await scan(3);
  await page.getByRole("button", { name: "Continue" }).click();
  await scan(4);
  await page.getByLabel(/^Your name/).fill("Target Tester");
  await page.getByRole("textbox", { name: /^Email/ }).fill("target.tester@example.com");
  await page.getByRole("checkbox", { name: /happy for Daniella/ }).check({ force: true });
  await page.getByRole("button", { name: "Continue" }).click();
  await scan(5);
  expect(small).toEqual([]);
});

test("axe on step 1 and step 5 at 320 px and 200% text", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await mockForecast(page);
  await page.goto("/book");
  await text200(page);
  await expectNoAxeViolations(page, "step 1 (320 px, 200% text)");
  await fillToReview(page, { pkg: "real-estate", date: DATE, location: "boynton-beach", locationName: "Boynton Beach" });
  await text200(page);
  await expectNoAxeViolations(page, "step 5 (320 px, 200% text)");
});
