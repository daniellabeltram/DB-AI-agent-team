// Builds the one mailto: draft (C-8, R1-7). Pure: no DOM. Imports only ./parse and ./copy.
//
//   "mailto:" + e + "?subject=" + encodeURIComponent(subject) + "&body=" + encodeURIComponent(body)
//
// Only `subject` and `body`, never to/cc/bcc/in-reply-to. The address goes in the path as is, after the strict
// C-8 check. The wording comes from deny-listed templates in ./copy.ts; the name appears only in the greeting.

import { TEMPLATES, type TemplateKey } from "./copy";
import { refDate, validateEmail, validateName, isValidRef, type ReplyAction } from "./parse";

export type DepositChoice = "paid" | "unpaid" | "quote";

export const MAILTO_MAX = 2000;

export interface MailtoInput {
  readonly action: ReplyAction;
  readonly ref: string;
  /** Optional (the console's addressless draft). When present it must already pass the C-8 check. */
  readonly email?: string | undefined;
  /** Optional: greeting only. */
  readonly name?: string | undefined;
}

export function templateKey(action: ReplyAction, choice: DepositChoice): TemplateKey {
  return `${action}.${choice}`;
}

/** "Saturday, December 21" from the digits of a valid ref (never free text from the form). */
export function sessionDateLabel(ref: string): string | null {
  const iso = refDate(ref);
  if (iso === null) return null;
  const t = new Date(`${iso}T12:00:00Z`);
  return new Intl.DateTimeFormat("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" }).format(t);
}

export interface Draft {
  readonly subject: string;
  readonly body: string;
  readonly href: string;
}

/** Throws RangeError when an input fails the C-8 rules or the href is too long. Callers validate first. */
export function buildDraft(input: MailtoInput, choice: DepositChoice): Draft {
  if (!isValidRef(input.ref)) throw new RangeError("bad ref");
  let to = "";
  if (input.email !== undefined) {
    if (validateEmail(input.email) !== input.email) throw new RangeError("bad address");
    to = input.email;
  }
  let name: string | null = null;
  if (input.name !== undefined) {
    name = validateName(input.name);
    if (name === null) throw new RangeError("bad name");
  }
  const template = TEMPLATES[templateKey(input.action, choice)];
  const subject = template.subject(input.ref);
  // The ref keeps its date when a client changes the date and resends, so it is not reliably the requested
  // date: the draft says "the date you requested" instead (security review C-2).
  const body = template.body({ name, dateLabel: null }).replace(/\r?\n/g, "\r\n");
  const href = `mailto:${to}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  if (href.length > MAILTO_MAX) throw new RangeError("draft too long");
  return { subject, body, href };
}
