// TODO(Dawn): STUB. Replace this file with the real wording (plan section 3.2, "Template keys"; Penny reviews
// the money wording). mailto.ts and main.ts code against the exports below: keep their names and shapes.
// Rules for templates (R1-7): no URL, phone number, price or payment link; `name` only in the greeting.

export type TemplateKey =
  | "accept.paid" | "accept.unpaid" | "accept.quote"
  | "decline.paid" | "decline.unpaid" | "decline.quote";

export interface TemplateContext {
  /** NFC, validated name, or null (addressless console draft). Greeting only. */
  readonly name: string | null;
  /** "Saturday, December 21", derived from the validated booking ref, or null. */
  readonly dateLabel: string | null;
}

export interface Template {
  subject(ref: string): string;
  body(ctx: TemplateContext): string;
}

const hi = (c: TemplateContext): string => (c.name === null ? "Hi," : `Hi ${c.name},`);
const when = (c: TemplateContext): string => (c.dateLabel === null ? "the date you requested" : c.dateLabel);

export const TEMPLATES: Readonly<Record<TemplateKey, Template>> = {
  "accept.paid": {
    subject: (ref) => `Your photo session is confirmed (${ref})`,
    body: (c) => `${hi(c)}\n\nThank you for your booking. Your session on ${when(c)} is confirmed. The balance is due on the shoot day.\n\nDaniella Beltram Photography`,
  },
  "accept.unpaid": {
    subject: (ref) => `Your photo session request (${ref})`,
    body: (c) => `${hi(c)}\n\nI can take ${when(c)}. Your date is held once the deposit is paid.\n\nDaniella Beltram Photography`,
  },
  "accept.quote": {
    subject: (ref) => `Your photo session request (${ref})`,
    body: (c) => `${hi(c)}\n\nI'm available on ${when(c)}. My quote follows.\n\nDaniella Beltram Photography`,
  },
  "decline.paid": {
    subject: (ref) => `About your photo session request (${ref})`,
    body: (c) => `${hi(c)}\n\nI'm sorry, I can't take ${when(c)}. Your deposit will be refunded in full. If your backup date still works, reply and I'll hold it for you.\n\nDaniella Beltram Photography`,
  },
  "decline.unpaid": {
    subject: (ref) => `About your photo session request (${ref})`,
    body: (c) => `${hi(c)}\n\nI'm sorry, I can't take ${when(c)}. Nothing was charged. If your backup date still works, reply and I'll hold it for you.\n\nDaniella Beltram Photography`,
  },
  "decline.quote": {
    subject: (ref) => `About your photo session request (${ref})`,
    body: (c) => `${hi(c)}\n\nI'm sorry, I can't take ${when(c)}. If your backup date still works, reply and I'll look at it.\n\nDaniella Beltram Photography`,
  },
};

export const PAGE = {
  title: "Reply to a booking request",
  eyebrow: "Daniella Beltram Photography",
  accept: "Accept this request",
  decline: "Decline this request",
  refLabel: "Booking reference",
  recipientLabel: "Your reply will go to",
  checkNote:
    "Check this is the email in the booking (and, for a priced session, that the deposit with this reference arrived in Stripe) before you send.",
  choiceLegend: "What is the deposit status? (required)",
  choices: {
    paid: "Deposit received in Stripe",
    unpaid: "No deposit yet",
    quote: "School Plays quote",
  },
  choiceFirst: "Choose one option above to write the draft.",
  previewLabel: "Draft preview",
  subjectLabel: "Subject",
  openDraft: "Open email draft",
  draftReady: "Draft ready. Open it in your mail app, check it, then press Send there.",
  never: "This page never asks for a password. If a reply link ever does, close it.",
  invalid: "This reply link isn't valid. Reply from your mail app instead.",
  none: "Open the link from the booking email again.",
} as const;
