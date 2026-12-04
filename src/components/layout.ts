// App shell: skip link, header, <main>, footer (Privacy + Contact Daniella) and the phone tab bar (Book, Planner).
// The Console is linked ("Agents") only on a device where the owner has opened /console before (owner request 2026-12-03; was G4).
import { isOwnerDevice } from "./owner-device";
import { COPY } from "../content/copy";
import { append, clear, h } from "./dom";
import { getSignedInName, onSignedInNameChange } from "./greeting";
import { createThemeToggle } from "./theme";
import { CONTACT_EMAIL, INSTAGRAM_URL, SITE, UI } from "./ui-text";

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
  { href: "/portfolio", label: UI.tabPortfolio, match: (p) => p.startsWith("/portfolio") },
];

/**
 * Whether the footer shows "Sign in" and "Create account" (home and the planner only). The owner turned them on 2026-12-03,
 * before custom SMTP: until it is connected, confirmation emails reach only the Supabase team addresses.
 * The pages /login, /signup, /account and /auth/* work when opened directly either way.
 */
export const ACCOUNT_LINKS_PUBLIC = true;

const ACCOUNT_LINK_PATHS: readonly string[] = ["/", "/planner"];

export function mountShell(app: HTMLElement, opts: { accountLinks?: boolean } = {}): Shell {
  const accountLinks = opts.accountLinks ?? ACCOUNT_LINKS_PUBLIC;
  clear(app);
  const skip = h("a", { class: "skip-link", href: "#main" }, UI.skipToMain);
  const brand = h("a", { class: "site-header__brand", href: "/", "data-link": "" }, COPY.brand.name);

  // The "Agents" tab is a full page load (no data-link) so /console gets its own strict CSP header.
  const ownerDevice = isOwnerDevice();
  const makeLinks = (cls: string): HTMLAnchorElement[] => [
    ...NAV_LINKS.map((l) => h("a", { class: cls, href: l.href, "data-link": "" }, l.label)),
    ...(ownerDevice ? [h("a", { class: cls, href: "/console" }, UI.tabAgents)] : []),
  ];
  const headerLinks = makeLinks("site-nav__link");
  const tabLinks = makeLinks("tab-bar__link");

  const headerNav = h("nav", { class: "site-nav", "aria-label": UI.navLabel }, ...headerLinks);
  const themeToggle = createThemeToggle();
  // "Welcome, NAME": only while a name is known (signed in, name saved). The name is a text node inside <bdi>.
  const greeting = h("a", { class: "site-header__greeting", href: "/account", "data-link": "" });
  const showName = (name: string | null): void => {
    if (name === null) {
      greeting.hidden = true;
      greeting.replaceChildren();
      return;
    }
    greeting.replaceChildren(UI.welcome, h("bdi", {}, name));
    greeting.hidden = false;
  };
  showName(getSignedInName());
  onSignedInNameChange(showName);
  const header = h("header", { class: "site-header" }, brand, themeToggle, greeting, headerNav);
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
      h("a", { class: "site-footer__link", href: INSTAGRAM_URL, rel: "noopener noreferrer", "aria-label": UI.instagramLabel }, UI.instagram),
    ),
    h("p", { class: "text-footnote text-secondary" }, SITE),
  );
  // "Sign in" and "Create account" (P1 item 7): plain links on home, the planner and About only. Never on the wizard or
  // Deposit received, so an account is never read as a booking step or a confirmation.
  const accountNav = h(
    "nav",
    { "aria-label": UI.accountNav.label, class: "site-footer__nav" },
    h("a", { class: "site-footer__link", href: "/login", "data-link": "" }, UI.accountNav.login),
    h("a", { class: "site-footer__link", href: "/signup", "data-link": "" }, UI.accountNav.signUp),
  );
  accountNav.hidden = true;
  if (accountLinks) footer.insertBefore(accountNav, footer.lastElementChild);
  const tabBar = h("nav", { class: "tab-bar glass", "aria-label": `${UI.navLabel} (phone)` }, ...tabLinks);
  append(app, skip, header, banners, main, footer, tabBar);

  return {
    main,
    banners,
    setCurrent(path) {
      accountNav.hidden = !ACCOUNT_LINK_PATHS.includes(path);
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
