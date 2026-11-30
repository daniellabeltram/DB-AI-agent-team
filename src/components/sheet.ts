// Bottom sheet on a native <dialog>: traps focus, closes on Esc and on the Close button (SC 2.5.7),
// and returns focus to the opener (G11).
import { COPY } from "../content/copy";
import { h } from "./dom";

export interface SheetHandle {
  dialog: HTMLDialogElement;
  close(): void;
}

export function openSheet(opts: { title: string; body: Node[]; opener: HTMLElement | null }): SheetHandle {
  const titleId = "sheet-title";
  const closeBtn = h("button", { type: "button", class: "btn btn--secondary sheet__close" }, COPY.a11y.close);
  const dialog = h("dialog", { class: "sheet", "aria-labelledby": titleId }, h("h2", { class: "sheet__title", id: titleId }, opts.title), ...opts.body, closeBtn);
  let closed = false;
  const finish = (): void => {
    if (closed) return;
    closed = true;
    dialog.remove();
    opts.opener?.focus();
  };
  closeBtn.addEventListener("click", () => close());
  dialog.addEventListener("close", finish);
  dialog.addEventListener("cancel", () => finish());
  // A click on the backdrop (the dialog element itself) closes it too.
  dialog.addEventListener("click", (e) => {
    if (e.target === dialog) close();
  });
  const close = (): void => {
    if (typeof dialog.close === "function" && dialog.open) dialog.close();
    finish();
  };
  document.body.appendChild(dialog);
  if (typeof dialog.showModal === "function") dialog.showModal();
  else dialog.setAttribute("open", "");
  closeBtn.focus();
  return { dialog, close };
}
