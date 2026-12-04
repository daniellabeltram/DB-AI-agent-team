// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from "vitest";
import { mountShell } from "../../src/components/layout";
import { PORTFOLIO, CATEGORY_ORDER } from "../../src/content/portfolio";
import { PACKAGES, PACKAGE_IDS } from "../../src/content/policy";
import { renderHome } from "../../src/pages/home";
import { renderPortfolio } from "../../src/pages/portfolio";
import type { PageContext } from "../../src/pages/context";

function ctxFor(path: string): PageContext {
  const app = document.createElement("div");
  document.body.appendChild(app);
  const shell = mountShell(app);
  return { shell, path, query: new URLSearchParams(), navigate: () => undefined, initial: true };
}

beforeEach(() => document.body.replaceChildren());

describe("home", () => {
  it("renders hero, intro, sessions, works and the cta band", () => {
    const ctx = ctxFor("/");
    renderHome(ctx);
    const main = ctx.shell.main;
    const hero = main.querySelector<HTMLImageElement>("section.hero img.hero__img")!;
    expect(hero.getAttribute("srcset")).toBe("/work/hero-sunset-800.webp 800w, /work/hero-sunset-1600.webp 1600w");
    expect(hero.getAttribute("fetchpriority")).toBe("high");
    expect(hero.getAttribute("width")).toBe("1600");
    expect(hero.alt.length).toBeGreaterThan(10);
    expect(main.querySelectorAll("h1")).toHaveLength(1);
    expect(main.querySelector("h1.hero__title")?.textContent).toBe("Daniella Beltram");
    expect(main.querySelector(".hero__actions a[href='/book']")?.textContent).toBe("Book a session");
    expect(main.querySelector(".hero__actions a[href='/planner']")?.textContent).toBe("Check the light");
    expect(main.querySelector(".intro .intro__photos img")?.getAttribute("src")).toBe("/work/daniella-900.webp");
    expect(main.querySelector(".intro a[href='/portfolio']")).not.toBeNull();
    const figs = main.querySelectorAll(".works__grid figure.works__item");
    expect(figs).toHaveLength(6);
    const img = figs[0]!.querySelector("img")!;
    expect(img.getAttribute("srcset")).toBe("/work/couple-sunset-640.webp 427w, /work/couple-sunset-1280.webp 853w");
    expect(img.getAttribute("sizes")).toBe("(min-width: 48rem) 33vw, 50vw");
    expect(img.getAttribute("loading")).toBe("lazy");
    expect(figs[0]!.querySelector("figcaption")?.textContent).toBe("Couples");
    expect(main.querySelector(".cta-band a[href='/book']")).not.toBeNull();
    expect(main.querySelectorAll(".btn--primary")).toHaveLength(1);
  });

  it("keeps the price list exactly as the price table: 9 rows, 10 links, in order", () => {
    const ctx = ctxFor("/");
    renderHome(ctx);
    const items = ctx.shell.main.querySelectorAll("ul.session-list > li");
    expect(items).toHaveLength(9);
    const links = ctx.shell.main.querySelectorAll("ul.session-list a");
    expect(links).toHaveLength(10);
    expect([...links].map((a) => a.getAttribute("href"))).toEqual([
      "/book?package=headshots",
      "/book?package=headshots-rush",
      "/book?package=engagement",
      "/book?package=family",
      "/book?package=graduation",
      "/book?package=adult-birthday",
      "/book?package=baby-toddler",
      "/book?package=kids-birthday",
      "/book?package=real-estate",
      "/book?package=school-play",
    ]);
    // each priced row shows the price from the price table; the rush sub-link sits inside the Headshots row
    const prices = (li: Element) => li.querySelector(".session-link__price")?.textContent;
    expect([...items].map(prices)).toEqual(["$200", "$700", "$450", "$550", "$750", "$350", "$500", "$250", "Quote on request"]);
    expect(items[0]!.querySelector("a.session-rush")?.getAttribute("href")).toBe("/book?package=headshots-rush");
    expect(items[0]!.querySelector("a.session-rush")?.textContent).toContain("$250");
    expect(items[0]!.querySelectorAll("a")).toHaveLength(2);
    for (const li of [...items].slice(1)) expect(li.querySelectorAll("a")).toHaveLength(1);
    expect(items[8]!.textContent).not.toMatch(/\$\d/);
    expect(items[8]!.textContent).toContain("Quote on request");
  });

  it("the hero subtitle names the new sessions", () => {
    const ctx = ctxFor("/");
    renderHome(ctx);
    expect(ctx.shell.main.querySelector(".hero__subtitle")?.textContent).toBe("Headshots, engagements, graduations, babies and parties in golden light.");
  });

  it("the deposit note says 20% and nothing on the home page says 30%", () => {
    const ctx = ctxFor("/");
    renderHome(ctx);
    const text = ctx.shell.main.textContent ?? "";
    expect(text).toContain("20% deposit");
    expect(text).not.toMatch(/30\s?%/);
    expect(text).toContain("School Plays: Daniella sends a quote");
  });

  it("every image has non-empty alt and no inline style or raw html", () => {
    const ctx = ctxFor("/");
    renderHome(ctx);
    for (const img of ctx.shell.main.querySelectorAll("img")) expect(img.getAttribute("alt")?.trim()).toBeTruthy();
    expect(ctx.shell.main.querySelector("[style]")).toBeNull();
  });
});

describe("portfolio", () => {
  it("shows all 26 photos, each with alt, width and height", () => {
    const ctx = ctxFor("/portfolio");
    renderPortfolio(ctx);
    const imgs = ctx.shell.main.querySelectorAll(".works__grid figure.works__item img");
    expect(imgs).toHaveLength(26);
    expect(PORTFOLIO).toHaveLength(26);
    for (const img of imgs) {
      expect(img.getAttribute("alt")?.trim()).toBeTruthy();
      expect(Number(img.getAttribute("width"))).toBeGreaterThan(0);
      expect(Number(img.getAttribute("height"))).toBeGreaterThan(0);
    }
    expect(ctx.shell.main.querySelector("h1")?.textContent).toBe("Portfolio");
    expect(CATEGORY_ORDER).toHaveLength(6);
  });

  it("filters, toggles aria-pressed and announces the count", () => {
    const ctx = ctxFor("/portfolio");
    renderPortfolio(ctx);
    const group = ctx.shell.main.querySelector("[role=group].portfolio__filters")!;
    expect(group.getAttribute("aria-label")).toBeTruthy();
    const chips = [...group.querySelectorAll<HTMLButtonElement>("button.chip")];
    expect(chips.map((c) => c.textContent)).toEqual(["All", "Couples", "Graduations", "Headshots", "Babies", "Events", "Real estate"]);
    expect(chips[0]!.getAttribute("aria-pressed")).toBe("true");
    chips[2]!.click();
    expect(chips[0]!.getAttribute("aria-pressed")).toBe("false");
    expect(chips[2]!.getAttribute("aria-pressed")).toBe("true");
    const items = [...ctx.shell.main.querySelectorAll<HTMLElement>("figure.works__item")];
    expect(items.filter((i) => !i.hidden)).toHaveLength(7);
    expect(items.filter((i) => !i.hidden).every((i) => i.dataset.category === "graduations")).toBe(true);
    expect(ctx.shell.main.querySelector("[role=status]")?.textContent).toBe("Showing 7 photos: Graduations");
    chips[6]!.click();
    expect(ctx.shell.main.querySelector("[role=status]")?.textContent).toBe("Showing 1 photo: Real estate");
    chips[0]!.click();
    expect(items.some((i) => i.hidden)).toBe(false);
  });

  it("opens a larger view in a dialog and returns focus on close", () => {
    const ctx = ctxFor("/portfolio");
    renderPortfolio(ctx);
    const btn = ctx.shell.main.querySelector<HTMLButtonElement>("button.works__open")!;
    btn.click();
    const dialog = document.querySelector("dialog.lightbox")!;
    expect(dialog.querySelector("img")?.getAttribute("src")).toBe("/work/couple-sunset-1280.webp");
    dialog.querySelector<HTMLButtonElement>("button")!.click();
    expect(document.querySelector("dialog.lightbox")).toBeNull();
    expect(document.activeElement).toBe(btn);
  });
});

describe("navigation", () => {
  it("lists Book, Planner, Portfolio in header and tab bar", () => {
    const ctx = ctxFor("/portfolio");
    ctx.shell.setCurrent("/portfolio");
    for (const nav of document.querySelectorAll("nav.site-nav, nav.tab-bar")) {
      expect([...nav.querySelectorAll("a")].map((a) => a.textContent)).toEqual(["Book", "Planner", "Portfolio"]);
      expect(nav.querySelector("[aria-current=page]")?.textContent).toBe("Portfolio");
    }
  });
});
