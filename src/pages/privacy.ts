import { PRIVACY } from "../content/policy";
import { append, h } from "../components/dom";
import { CONTACT_EMAIL, pageTitle, UI } from "../components/ui-text";
import type { PageContext } from "./context";

export function renderPrivacy(ctx: PageContext): void {
  document.title = pageTitle(PRIVACY.title);
  const toc = h("ul", {});
  const sections = PRIVACY.sections.map((s, i) => {
    const id = `privacy-${i + 1}`;
    toc.appendChild(h("li", {}, h("a", { href: `#${id}`, class: "link-block" }, s.heading)));
    const askDeletion = s.heading === UI.privacyPage.consentSection ? h("p", {}, h("a", { href: `mailto:${CONTACT_EMAIL}?subject=Deletion%20request`, class: "link-block" }, UI.privacyPage.askDeletion)) : null;
    return h("section", { "aria-labelledby": id, class: "prose" }, h("h2", { id }, s.heading), h("p", {}, s.body), askDeletion);
  });
  append(
    ctx.shell.main,
    h(
      "div",
      { class: "stack prose" },
      h("h1", { tabindex: "-1", id: "page-title" }, PRIVACY.title),
      h("p", {}, PRIVACY.intro),
      h("nav", { "aria-label": UI.privacyPage.contents }, h("h2", { class: "visually-hidden" }, UI.privacyPage.contents), toc),
      ...sections,
    ),
  );
}
