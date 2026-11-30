// App shell: skip link, header, <main>, footer (Privacy + Contact Daniella) and the phone tab bar (Book, Planner).
// The Console is never linked from here (G4).
import { COPY } from "../content/copy";
import { append, clear, h } from "./dom";
import { CONTACT_EMAIL, SITE, UI } from "./ui-text";

export interface Shell {
  main: HTMLElement;
  banners: HTMLElement;
  /** Mark the current section in the tab bar and header. */
  setCurrent(path: string): void;
  /** The tab bar gives way to the Pay bar on step 5. */
  setTabBarHidden(hidden: boolean): void;
  setMainClass(className: string): void;
}

const NAV_LINKS: ReadonlyArray<{ href: string; label: string; match: (path: string) => boolean }> = [
  { href: "/book", label: UI.tabBook, match: (p) => p.startsWith("/book") },
  { href: "/planner", label: UI.tabPlanner, match: (p) => p.startsWith("/planner") },
];

export function mountShell(app: HTMLElement): Shell {
  clear(app);
  const skip = h("a", { class: "skip-link", href: "#main" }, UI.skipToMain);
  const brand = h("a", { class: "site-header__brand", href: "/", "data-link": "" }, COPY.brand.name);

  const makeLinks = (cls: string): HTMLAnchorElement[] =>
    NAV_LINKS.map((l) => h("a", { class: cls, href: l.href, "data-link": "" }, l.label));
  const headerLinks = makeLinks("site-nav__link");
  const tabLinks = makeLinks("tab-bar__link");

  const headerNav = h("nav", { class: "site-nav", "aria-label": UI.navLabel }, ...headerLinks);
  const header = h("header", { class: "site-header" }, brand, headerNav);
  const banners = h("div", { class: "banners" });
  const main = h("main", { id: "main", class: "page", tabindex: "-1" });
  const footer = h(
    "footer",
    { class: "site-footer" },
    h(
      "nav",
      { "aria-label": UI.footerLabel, class: "site-footer__nav" },
      h("a", { class: "site-footer__link", href: "/privacy", "data-link": "" }, UI.privacy),
      h("a", { class: "site-footer__link", href: `mailto:${CONTACT_EMAIL}` }, UI.contactDaniella),
    ),
    h("p", { class: "text-footnote text-secondary" }, SITE),
  );
  const tabBar = h("nav", { class: "tab-bar glass", "aria-label": `${UI.navLabel} (phone)` }, ...tabLinks);
  append(app, skip, header, banners, main, footer, tabBar);

  return {
    main,
    banners,
    setCurrent(path) {
      NAV_LINKS.forEach((l, i) => {
        for (const link of [headerLinks[i], tabLinks[i]]) {
          if (!link) continue;
          if (l.match(path)) link.setAttribute("aria-current", "page");
          else link.removeAttribute("aria-current");
        }
      });
    },
    setTabBarHidden(hidden) {
      tabBar.hidden = hidden;
    },
    setMainClass(className) {
      main.className = className;
    },
  };
}
