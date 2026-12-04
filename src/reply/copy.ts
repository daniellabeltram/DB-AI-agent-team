// Words for the /reply page and the Bookings view (D-010). Owner: Dawn (photography-domain-expert).
// Deny-listed (src/reply/**): changes only through a human-reviewed commit. Pure data and tiny string builders:
// no imports, no network, no storage.
//
// Money facts (D-007, D-010): the deposit is 20% and non-refundable. Declining a paid booking means a FULL refund in
// Stripe, unless the client takes a date Daniella offers; that move does not use the client's one move. Refunds take
// about 5 to 10 business days. School Plays is a quote request with no deposit.
//
// Rules for templates (R1-7): plain text; no URL, phone number, price or payment link; `name` only in the greeting;
// the ref only in subjects. mailto.ts turns "\n" into CRLF. Keep these export names and shapes: mailto.ts and
// main.ts import them.

export const CONTACT_EMAIL = "daniellabeltramphotography@gmail.com";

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

const SIGN_OFF = `Warmly,\nDaniella\nDaniella Beltram Photography\n${CONTACT_EMAIL}`;

/** Greeting, paragraphs, sign-off, joined with blank lines. */
const compose = (c: TemplateContext, paragraphs: readonly string[]): string =>
  [hi(c), ...paragraphs, SIGN_OFF].join("\n\n");

export const TEMPLATES: Readonly<Record<TemplateKey, Template>> = {
  "accept.paid": {
    subject: (ref) => `Your photo session is confirmed (${ref})`,
    body: (c) =>
      compose(c, [
        `Good news: I can take ${when(c)}, and your session is confirmed.`,
        "Your 20% deposit has arrived. It holds your date and counts toward your total. The balance is due on the day of your shoot.",
        "We'll settle the start time and meeting place by email. Closer to the date I'll send a short questionnaire so I can plan your session around you.",
        "If anything changes, just reply to this email.",
      ]),
  },
  "accept.unpaid": {
    subject: (ref) => `Good news about your session request (${ref})`,
    body: (c) =>
      compose(c, [
        `Thank you for your request. I'm available on ${when(c)}.`,
        "Your date is held once the 20% deposit is paid. The deposit is non-refundable and counts toward your total, and the balance is due on the day of your shoot. You can move the deposit to a new date once with at least 48 hours' notice, and for free if bad weather cancels an outdoor shoot.",
        "If you'd like to go ahead, reply to this email and I'll send you a secure payment link.",
      ]),
  },
  "accept.quote": {
    subject: (ref) => `Your School Plays quote request (${ref})`,
    body: (c) =>
      compose(c, [
        `Thank you for your request. I'm available on ${when(c)}.`,
        "I'll send your quote in a separate email. The price depends on the package, so I'll write to you with the details. You don't pay anything now, and your date isn't held until you accept the quote.",
        "If you have questions about the show in the meantime, just reply to this email.",
      ]),
  },
  "decline.paid": {
    subject: (ref) => `Your requested date is unavailable (${ref})`,
    body: (c) =>
      compose(c, [
        `Thank you for your request. Unfortunately, ${when(c)} is unavailable, so I can't take your session that day.`,
        "I'll refund your deposit in full through Stripe, and you don't need to do anything. Refunds take about 5 to 10 business days to show up, depending on your bank.",
        "If you'd rather keep your deposit for another date, I'd love that. If your backup date still works, or you'd like me to suggest other dates, reply to this email and I'll move your deposit there instead of refunding it. A move to a date I offer doesn't use your one move.",
      ]),
  },
  "decline.unpaid": {
    subject: (ref) => `Your requested date is unavailable (${ref})`,
    body: (c) =>
      compose(c, [
        `Thank you for your request. Unfortunately, ${when(c)} is unavailable, so I can't take your session that day.`,
        "Nothing has been charged, so there is nothing to refund.",
        "If your backup date still works, or you'd like me to suggest other dates, reply to this email and I'll do my best to find a time that suits you.",
      ]),
  },
  "decline.quote": {
    subject: (ref) => `Your requested date is unavailable: School Plays (${ref})`,
    body: (c) =>
      compose(c, [
        `Thank you for your request. Unfortunately, ${when(c)} is unavailable, so I can't take your session that day.`,
        "You haven't paid anything, so there is nothing to refund.",
        "If another date is possible for your show, tell me and I'll see if I can fit it in.",
      ]),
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
  invalid: "This reply link looks wrong. Use Reply in your mail app instead.",
  none: "Open the link from the booking email again.",
} as const;

// ---- Extra exports (not used by the stub's importers yet) ----

/** One short line under each choice. */
export const CHOICE_HINTS = {
  paid: "I found the payment with this reference in Stripe.",
  unpaid: "I didn't find a payment with this reference.",
  quote: "A School Plays request. There is no deposit.",
} as const;

/** Show only for Decline with "Deposit received in Stripe". The page refunds nothing. */
export const refundReminder =
  "Declining a paid booking means a full refund in Stripe, unless the client takes a date you offer. This page doesn't refund anything. In Stripe, open the payment with this reference, then Refund payment.";

/** Fallback 1B: Reply in the mail app plus a saved text replacement. Phrases come from the same templates. */
const fallbackPhrase = (key: TemplateKey): string => TEMPLATES[key].body({ name: null, dateLabel: null });

export const REPLY_FALLBACK = {
  intro:
    "If a reply link won't open or looks wrong, tap Reply in the booking email. Your mail app already addresses it to the client. Type one of these shortcuts and send.",
  shortcuts: [
    { shortcut: "ddacceptpaid", label: "Accept: deposit received", phrase: fallbackPhrase("accept.paid") },
    { shortcut: "ddacceptunpaid", label: "Accept: no deposit yet", phrase: fallbackPhrase("accept.unpaid") },
    { shortcut: "ddacceptquote", label: "Accept: School Plays quote", phrase: fallbackPhrase("accept.quote") },
    { shortcut: "dddeclinepaid", label: "Decline: deposit received", phrase: fallbackPhrase("decline.paid") },
    { shortcut: "dddeclineunpaid", label: "Decline: no deposit yet", phrase: fallbackPhrase("decline.unpaid") },
    { shortcut: "dddeclinequote", label: "Decline: School Plays quote", phrase: fallbackPhrase("decline.quote") },
  ],
  checkBeforeSending:
    "Before you send, check the date in the booking email and, for a decline with a deposit, refund it in Stripe.",
} as const;

/** Bookings view (Part 2B). It shows no client details. `{ref}` is filled by the view. */
export const BOOKINGS_VIEW = {
  title: "Bookings",
  intro: "A status list for your own notes. It isn't a calendar. Contact details stay in the booking emails.",
  statusLabels: { new: "Pending", accepted: "Accepted", declined: "Declined" },
  columns: { ref: "Reference", session: "Session", sessionDate: "Requested date", received: "Received", status: "Status" },
  unknownSession: "Session not recognised",
  unknownDate: "Date not given",
  contactDetailsNote: "Contact details are in the booking email for {ref}.",
  noRecipientNote: "This draft has no recipient. For the address, tap Accept or Decline in the booking email for {ref}.",
  openDraft: "Open reply draft",
  openDraftFor: "Open reply draft for {ref}",
  markAccepted: "Mark as accepted",
  markDeclined: "Mark as declined",
  markAcceptedFor: "Mark {ref} as accepted",
  markDeclinedFor: "Mark {ref} as declined",
  undo: "Undo (back to Pending)",
  undoFor: "Undo for {ref}: set back to Pending",
  markHint: "Mark it after you send the email. This page can't see whether it was sent.",
  duplicateRef: "Two requests share this reference. Check both emails.",
  empty: "No bookings yet. New requests appear here from the day this page went live. Older ones stay in your email.",
  loading: "Loading bookings",
  loadError: "Couldn't load the bookings. Please try again.",
  saveError: "Couldn't save that change. Please try again.",
  saved: "Saved.",
  loadMore: "Show older bookings",
} as const;
