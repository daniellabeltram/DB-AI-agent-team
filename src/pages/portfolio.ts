// Portfolio: every photo, filterable by category (buttons with aria-pressed), count announced politely,
// tap a photo for a larger view in a <dialog> (Close and Esc; focus returns to the photo).
import { CATEGORY_LABELS, CATEGORY_ORDER, PORTFOLIO, type PortfolioCategory, type PortfolioPhoto } from "../content/portfolio";
import { COPY } from "../content/copy";
import { announce, append, h, liveRegion } from "../components/dom";
import { workFigure } from "../components/photo";
import { pageTitle, UI } from "../components/ui-text";
import type { PageContext, PageHandle } from "./context";

const T = UI.portfolio;

function openLightbox(p: PortfolioPhoto, opener: HTMLElement): void {
  const closeBtn = h("button", { type: "button", class: "btn btn--secondary lightbox__close" }, COPY.a11y.close);
  const dialog = h(
    "dialog",
    { class: "lightbox", "aria-label": `${CATEGORY_LABELS[p.category]}: ${p.alt}` },
    h("img", { class: "lightbox__img", src: `/work/${p.stem}-1280.webp`, alt: p.alt, width: p.w, height: p.h, decoding: "async" }),
    closeBtn,
  );
  let done = false;
  const finish = (): void => {
    if (done) return;
    done = true;
    dialog.remove();
    opener.focus();
  };
  const close = (): void => {
    if (typeof dialog.close === "function" && dialog.open) dialog.close();
    finish();
  };
  closeBtn.addEventListener("click", close);
  dialog.addEventListener("close", finish);
  dialog.addEventListener("cancel", finish);
  dialog.addEventListener("click", (e) => {
    if (e.target === dialog) close();
  });
  document.body.appendChild(dialog);
  if (typeof dialog.showModal === "function") dialog.showModal();
  else dialog.setAttribute("open", "");
  closeBtn.focus();
}

export function renderPortfolio(ctx: PageContext): PageHandle {
  document.title = pageTitle(T.h1);
  ctx.shell.setMainClass("page page--portfolio");

  const live = liveRegion();
  const items: Array<{ el: HTMLElement; category: PortfolioCategory }> = [];
  const grid = h("div", { class: "works__grid" });
  for (const p of PORTFOLIO) {
    const el = workFigure(p, (img) => {
      const btn = h("button", { type: "button", class: "works__open", "aria-label": T.open(p.alt) }, img);
      btn.addEventListener("click", () => openLightbox(p, btn));
      return btn;
    });
    items.push({ el, category: p.category });
    grid.appendChild(el);
  }

  const chips: Array<{ btn: HTMLButtonElement; value: "all" | PortfolioCategory; label: string }> = [];
  const filters = h("div", { class: "portfolio__filters", role: "group", "aria-label": T.filtersLabel });
  const options: Array<{ value: "all" | PortfolioCategory; label: string }> = [{ value: "all", label: T.all }, ...CATEGORY_ORDER.map((c) => ({ value: c, label: CATEGORY_LABELS[c] }))];
  const apply = (value: "all" | PortfolioCategory, say: boolean): void => {
    let shown = 0;
    for (const it of items) {
      const show = value === "all" || it.category === value;
      it.el.hidden = !show;
      if (show) shown += 1;
    }
    for (const c of chips) c.btn.setAttribute("aria-pressed", String(c.value === value));
    const label = options.find((o) => o.value === value)?.label ?? T.all;
    if (say) announce(live, T.count(shown, label));
  };
  for (const o of options) {
    const btn = h("button", { type: "button", class: "chip", "aria-pressed": "false" }, o.label);
    btn.addEventListener("click", () => apply(o.value, true));
    chips.push({ btn, value: o.value, label: o.label });
    filters.appendChild(btn);
  }
  apply("all", false);

  append(
    ctx.shell.main,
    h(
      "div",
      { class: "stack" },
      h("section", { class: "stack", "aria-labelledby": "page-title" }, h("p", { class: "eyebrow" }, T.eyebrow), h("h1", { class: "display", tabindex: "-1", id: "page-title" }, T.h1), h("p", { class: "text-secondary" }, T.intro)),
      filters,
      live,
      h("section", { class: "works", "aria-label": T.h1 }, grid),
      h("section", { class: "stack" }, h("h2", {}, T.cta), h("a", { class: "btn btn--primary", href: "/book", "data-link": "" }, T.ctaLink)),
    ),
  );
  return { cleanup: () => document.querySelectorAll("dialog.lightbox").forEach((d) => d.remove()) };
}
