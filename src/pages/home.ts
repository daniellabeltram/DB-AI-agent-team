import { COPY } from "../content/copy";
import { DANIELLA, HERO, HOME_WORK_IDS, PORTFOLIO } from "../content/portfolio";
import { PACKAGES, PACKAGE_CARD_IDS, PHOTO_DELIVERY } from "../content/policy";
import { append, h } from "../components/dom";
import { workFigure } from "../components/photo";
import { INSTAGRAM_HANDLE, INSTAGRAM_URL, pageTitle, UI } from "../components/ui-text";
import type { PageContext } from "./context";

const T = UI.home;

export function renderHome(ctx: PageContext): void {
  document.title = pageTitle("Home");
  ctx.shell.setMainClass("page page--home");

  const hero = h(
    "section",
    { class: "hero", "aria-labelledby": "page-title" },
    h("img", {
      class: "hero__img",
      src: "/work/hero-sunset-1600.webp",
      srcset: "/work/hero-sunset-800.webp 800w, /work/hero-sunset-1600.webp 1600w",
      sizes: "100vw",
      alt: T.heroAlt,
      fetchpriority: "high",
      decoding: "async",
      width: HERO.w,
      height: HERO.h,
    }),
    h(
      "div",
      { class: "hero__overlay" },
      h("p", { class: "eyebrow" }, T.eyebrow),
      h("h1", { class: "hero__title", tabindex: "-1", id: "page-title" }, T.h1),
      h("p", { class: "hero__subtitle" }, T.subtitle),
      h(
        "div",
        { class: "hero__actions" },
        h("a", { class: "btn btn--primary", href: "/book", "data-link": "" }, T.primary),
        h("a", { class: "btn btn--secondary", href: "/planner", "data-link": "" }, T.secondary),
      ),
    ),
  );

  const intro = h(
    "section",
    { class: "intro", "aria-labelledby": "intro-title" },
    h(
      "div",
      { class: "intro__photos" },
      h("img", {
        class: "intro__photo",
        src: "/work/daniella-900.webp",
        alt: DANIELLA.alt,
        width: DANIELLA.w,
        height: DANIELLA.h,
        loading: "lazy",
        decoding: "async",
      }),
    ),
    h(
      "div",
      { class: "intro__text" },
      h("p", { class: "eyebrow" }, T.introEyebrow),
      h("h2", { class: "display", id: "intro-title" }, T.introHeading),
      ...T.introText.map((t) => h("p", {}, t)),
      h("a", { class: "btn btn--secondary", href: "/portfolio", "data-link": "" }, T.introLink),
      h("p", { class: "text-secondary" }, h("a", { href: INSTAGRAM_URL, rel: "noopener noreferrer" }, `Follow ${INSTAGRAM_HANDLE} on Instagram`)),
    ),
  );

  const list = h("ul", { class: "session-list", "aria-label": T.sessionsHeading });
  // Nine rows (Rush is a sub-link inside Headshots). The visible text is the link's name: no aria-label override.
  for (const id of PACKAGE_CARD_IDS) {
    const p = PACKAGES[id];
    const price = id === "school-play" ? T.quotePrice : p.priceLine;
    list.appendChild(
      h(
        "li",
        {},
        h(
          "a",
          { class: "session-link", href: `/book?package=${id}`, "data-link": "" },
          h("span", { class: "session-link__title" }, p.name),
          h("span", { class: "session-link__price" }, price),
          h("span", { class: "session-link__meta" }, p.length),
        ),
        id === "headshots" ? h("a", { class: "session-rush", href: "/book?package=headshots-rush", "data-link": "" }, T.rushLink) : null,
      ),
    );
  }
  const sessions = h("section", { class: "stack", "aria-labelledby": "sessions-title" }, h("h2", { id: "sessions-title" }, T.sessionsHeading), list, h("p", { class: "text-secondary" }, COPY.home.depositNote), h("h3", { id: "delivery-title" }, PHOTO_DELIVERY.heading), h("ul", { "aria-labelledby": "delivery-title" }, ...PHOTO_DELIVERY.bullets.map((b) => h("li", {}, b))));

  const picks = HOME_WORK_IDS.map((id) => PORTFOLIO.find((p) => p.id === id)).filter((p): p is (typeof PORTFOLIO)[number] => p !== undefined);
  const works = h(
    "section",
    { class: "works", "aria-labelledby": "works-title" },
    h("p", { class: "eyebrow" }, T.worksEyebrow),
    h("h2", { class: "display", id: "works-title" }, T.worksHeading),
    h("div", { class: "works__grid" }, ...picks.map((p) => workFigure(p))),
    h("a", { class: "btn btn--secondary", href: "/portfolio", "data-link": "" }, T.worksLink),
  );

  const quote = h(
    "figure",
    { class: "quote-band" },
    h("blockquote", { class: "quote-band__quote" }, h("p", {}, T.quote)),
    h("figcaption", { class: "quote-band__by" }, `— ${T.quoteBy}`),
  );

  const cta = h(
    "section",
    { class: "cta-band", "aria-labelledby": "cta-title" },
    h("img", { class: "cta-band__img", src: "/work/couple-sunset-1280.webp", srcset: "/work/couple-sunset-640.webp 427w, /work/couple-sunset-1280.webp 853w", sizes: "100vw", alt: T.ctaAlt, width: 853, height: 1280, loading: "lazy", decoding: "async" }),
    h(
      "div",
      { class: "cta-band__overlay" },
      h("h2", { class: "display", id: "cta-title" }, T.ctaHeading),
      h("p", {}, T.ctaText),
      h("a", { class: "btn", href: "/book", "data-link": "" }, T.ctaLink),
    ),
  );

  append(ctx.shell.main, hero, intro, sessions, works, quote, cta);
}
