import { COPY } from "../content/copy";
import { append, h } from "../components/dom";
import { pageTitle, UI } from "../components/ui-text";
import type { PageContext } from "./context";

export function renderNotFound(ctx: PageContext): void {
  document.title = pageTitle(UI.notFound.h1);
  append(ctx.shell.main, h("div", { class: "stack" }, h("h1", { tabindex: "-1" }, UI.notFound.h1), h("p", {}, UI.notFound.body), h("a", { class: "btn btn--primary", href: "/", "data-link": "" }, COPY.errors.goHome)));
}
