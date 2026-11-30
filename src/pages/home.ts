import { COPY } from "../content/copy";
import { PACKAGES, PACKAGE_IDS } from "../content/policy";
import { append, h } from "../components/dom";
import { packageName, pageTitle, UI } from "../components/ui-text";
import type { PageContext } from "./context";

export function renderHome(ctx: PageContext): void {
  document.title = pageTitle("Home");
  ctx.shell.setMainClass("page");
  const h1 = h("h1", { tabindex: "-1", id: "page-title" }, UI.home.h1);
  const list = h("ul", { class: "session-list", "aria-label": UI.home.sessionsHeading });
  for (const id of PACKAGE_IDS) {
    const p = PACKAGES[id];
    const meta = [p.length, p.photos].filter(Boolean).join(" · ");
    list.appendChild(
      h(
        "li",
        {},
        h(
          "a",
          { class: "session-link", href: `/book?package=${id}`, "data-link": "", "aria-label": packageName(id) },
          h("span", { class: "session-link__title" }, p.name),
          h("span", { class: "session-link__price" }, p.priceLine),
          h("span", { class: "session-link__meta" }, meta),
        ),
      ),
    );
  }
  append(
    ctx.shell.main,
    h(
      "div",
      { class: "stack" },
      h("section", { class: "stack", "aria-labelledby": "page-title" }, h1, h("p", { class: "text-secondary" }, COPY.home.subtitle)),
      h("a", { class: "btn btn--primary btn--block", href: "/book", "data-link": "" }, UI.home.primary),
      h("a", { class: "btn btn--secondary btn--block", href: "/planner", "data-link": "" }, UI.home.secondary),
      h("section", { class: "stack", "aria-labelledby": "sessions-title" }, h("h2", { id: "sessions-title" }, UI.home.sessionsHeading), list, h("p", { class: "text-secondary" }, COPY.home.depositNote)),
    ),
  );
}
