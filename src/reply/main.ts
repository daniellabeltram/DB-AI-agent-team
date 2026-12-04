// The /reply page (D-010 Part 1). Isolated entry: it imports only files in src/reply/ (R1-12).
//
// - Reads the fragment, then calls history.replaceState at once (R1-13). No network, no storage, no timers.
// - Treats the fragment as hostile: strict parse (./parse). On any failure it shows one generic message and
//   never echoes a value (R1-6).
// - Text nodes only (textContent). No HTML strings, no style attributes (R1-10).
// - The only action is one <a href="mailto:..."> that the owner taps, built from constants (R1-7, R1-11).
// - Never asks for a password or anything else, and links nowhere else (R1-1).

import { PAGE } from "./copy";
import { REPLY_PATH } from "./config";
import { buildDraft, type DepositChoice } from "./mailto";
import { parseReplyHash, type ParsedReply } from "./parse";

type Child = Node | string;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, ...children: Child[]): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  for (const c of children) node.append(typeof c === "string" ? document.createTextNode(c) : c);
  return node;
}

function render(root: HTMLElement, ...nodes: Node[]): void {
  root.replaceChildren(...nodes);
}

function message(root: HTMLElement, text: string): void {
  document.title = PAGE.title;
  const h1 = el("h1", "reply-title", PAGE.title);
  h1.tabIndex = -1;
  render(root, el("p", "eyebrow", PAGE.eyebrow), h1, el("p", "note", text), el("p", "never", PAGE.never));
  h1.focus();
}

const CHOICES: readonly DepositChoice[] = ["paid", "unpaid", "quote"];

function showReply(root: HTMLElement, reply: ParsedReply): void {
  const title = reply.action === "accept" ? PAGE.accept : PAGE.decline;
  document.title = title;
  const h1 = el("h1", "reply-title", title);
  h1.tabIndex = -1;

  const refRow = el("p", "meta", `${PAGE.refLabel}: `, el("strong", "", reply.ref));
  const recipient = el(
    "section", "recipient-box",
    el("p", "label", PAGE.recipientLabel),
    el("p", "recipient", reply.email),
  );
  recipient.setAttribute("aria-label", PAGE.recipientLabel);
  const check = el("p", "check", PAGE.checkNote);

  const fieldset = el("fieldset", "choices");
  fieldset.append(el("legend", "", PAGE.choiceLegend));
  const radios: HTMLInputElement[] = [];
  for (const choice of CHOICES) {
    const input = el("input");
    input.type = "radio";
    input.name = "deposit";
    input.value = choice;
    input.required = true;
    radios.push(input);
    fieldset.append(el("label", "choice", input, el("span", "", PAGE.choices[choice])));
  }

  const status = el("p", "status");
  status.setAttribute("role", "status");
  const preview = el("div", "preview");
  const action = el("div", "action");

  const waiting = (): HTMLElement => {
    const span = el("span", "btn btn-disabled", PAGE.openDraft);
    span.setAttribute("aria-disabled", "true");
    return span;
  };
  render(action, waiting());
  preview.hidden = true;

  const update = (): void => {
    const picked = radios.find((r) => r.checked);
    if (!picked) return;
    const choice = picked.value as DepositChoice;
    let draft;
    try {
      draft = buildDraft({ action: reply.action, ref: reply.ref, email: reply.email, name: reply.name }, choice);
    } catch {
      message(root, PAGE.invalid);
      return;
    }
    const anchor = el("a", "btn", PAGE.openDraft);
    anchor.setAttribute("href", draft.href);
    render(action, anchor);
    preview.replaceChildren(
      el("p", "label", PAGE.previewLabel),
      el("p", "preview-subject", `${PAGE.subjectLabel}: ${draft.subject}`),
      el("p", "preview-body", draft.body.replace(/\r\n/g, "\n")),
    );
    preview.hidden = false;
    status.textContent = PAGE.draftReady;
  };
  for (const r of radios) r.addEventListener("change", update);

  render(
    root,
    el("p", "eyebrow", PAGE.eyebrow), h1, refRow, recipient, check, fieldset,
    el("p", "hint", PAGE.choiceFirst), preview, status, action, el("p", "never", PAGE.never),
  );
  h1.focus();
}

function main(): void {
  const root = document.getElementById("reply");
  if (!root) return;
  // Read the fragment, then clear it from the address bar and the current history entry at once (R1-13).
  const hash = location.hash;
  history.replaceState(null, "", REPLY_PATH);
  const result = parseReplyHash(hash);
  if (result.ok) showReply(root, result.reply);
  else message(root, result.reason === "none" ? PAGE.none : PAGE.invalid);
}

main();
