// The error summary (G9): tabindex -1, an h2 "Please fix N things", and links to the fields.
import { h } from "./dom";
import { UI } from "./ui-text";

export interface SummaryItem {
  /** id of the control to focus, or null to run `onSelect` only */
  targetId: string | null;
  label: string;
  message: string;
  onSelect?: () => void;
}

export function createErrorSummary(items: readonly SummaryItem[], doc: Document = document): HTMLElement {
  const list = h("ul", {});
  for (const item of items) {
    const link = h("a", { href: item.targetId ? `#${item.targetId}` : "#" }, `${item.label}: ${item.message}`);
    link.addEventListener("click", (e) => {
      e.preventDefault();
      if (item.onSelect) {
        item.onSelect();
        return;
      }
      const target = item.targetId ? doc.getElementById(item.targetId) : null;
      if (target) target.focus();
    });
    list.appendChild(h("li", {}, link));
  }
  return h("div", { class: "error-summary", tabindex: "-1", role: "group", "aria-labelledby": "error-summary-title" }, h("h2", { id: "error-summary-title" }, UI.fixCount(items.length)), list);
}
