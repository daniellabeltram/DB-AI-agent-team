// Stripe Payment Links for the 20% deposit (D-007 amendment A1, 2026-12-03). Owner: payments-stripe-expert (Penny).
//
// HUMAN-EDITED ONLY. This file is deny-listed for Agent Console proposals (CLAUDE.md): changing a URL here
// redirects client payments. It has type-only imports, so nothing outside the deny-list can change what it does.
//
// No Stripe key exists anywhere in this app. Payment Links are public URLs created in the Stripe Dashboard
// (see docs/stripe-setup-checklist.md). Card data is entered only on Stripe's hosted page.
//
// The values below are PLACEHOLDERS. TODO(owner): replace each with the URL Stripe shows for that link,
// e.g. https://buy.stripe.com/test_... while testing, then the live https://buy.stripe.com/... at launch.
// Each comment states the exact deposit that link must charge: a one-time USD price, quantity fixed at 1.
// Every link is its own Stripe product, even where two deposits are the same amount (rush headshots and
// real estate are both $50.00), so the payment itself shows which package was paid.
// School Plays is a quote request: it has no link by type, and paymentLinkUrl() throws for it.
// Placeholder paths use "_" not "-", because the LINK_PATH check below allows only letters, digits and "_".

import type { PricedPackageId } from "../lib/pricing";

export const STRIPE_PAYMENT_LINK_ORIGIN = "https://buy.stripe.com";

export const PAYMENT_LINKS: Readonly<Record<PricedPackageId, string>> = Object.freeze({
  headshots: "https://buy.stripe.com/test_TODO_owner_headshots", // TODO(owner): Deposit · Professional Headshots (20%, non-refundable), $40.00, quantity 1
  "headshots-rush": "https://buy.stripe.com/test_TODO_owner_headshots_rush", // TODO(owner): Deposit · Professional Headshots, rush (20%, non-refundable), $50.00, quantity 1
  engagement: "https://buy.stripe.com/test_TODO_owner_engagement", // TODO(owner): Deposit · Engagement Photoshoot (20%, non-refundable), $140.00, quantity 1
  family: "https://buy.stripe.com/test_TODO_owner_family", // TODO(owner): Deposit · Family Photos (20%, non-refundable), $90.00, quantity 1
  graduation: "https://buy.stripe.com/test_TODO_owner_graduation", // TODO(owner): Deposit · Graduation (20%, non-refundable), $110.00, quantity 1
  "adult-birthday": "https://buy.stripe.com/test_TODO_owner_adult_birthday", // TODO(owner): Deposit · Adult Birthday Party (20%, non-refundable), $150.00, quantity 1
  "baby-toddler": "https://buy.stripe.com/test_TODO_owner_baby_toddler", // TODO(owner): Deposit · Baby / Toddler Photography (20%, non-refundable), $70.00, quantity 1
  "kids-birthday": "https://buy.stripe.com/test_TODO_owner_kids_birthday", // TODO(owner): Deposit · Kids Birthday Party (20%, non-refundable), $100.00, quantity 1
  "real-estate": "https://buy.stripe.com/test_TODO_owner_real_estate", // TODO(owner): Deposit · Residential Real Estate (20%, non-refundable), $50.00, quantity 1
});

/** True while any link is still a TODO placeholder (for a launch check; not a security control). */
export function hasPlaceholderPaymentLinks(links: Readonly<Record<string, string>> = PAYMENT_LINKS): boolean {
  return Object.values(links).some((u) => u.includes("TODO"));
}

/** Stripe: alphanumeric, dashes or underscores, up to 200 characters; invalid values are silently dropped. */
const CLIENT_REFERENCE = /^[A-Za-z0-9_-]{1,200}$/;
/** One path segment, e.g. /test_eVa5nPg1j1wmfXq5kr or /eVa5nPg1j1wmfXq5kr. */
const LINK_PATH = /^\/[A-Za-z0-9_]{1,200}$/;
/** A light shape check only. Stripe ignores an invalid prefill, and Zod has already validated the form. */
const EMAIL_SHAPE = /^[^\s@]{1,64}@[^\s@]{1,253}\.[^\s@]{1,63}$/;

export interface PaymentLinkParams {
  /** Booking reference only (e.g. PB-20261221-K7Q3). Never a name, email or anything personal. */
  readonly bookingRef: string;
  /** Client email, used only to prefill Stripe's page (the client can change it there). Optional. */
  readonly email?: string;
}

/**
 * Builds a Stripe Payment Link URL from an explicit base. Prefer paymentLinkUrl(); this is exported for tests.
 * Throws if the base isn't a plain https://buy.stripe.com link or the reference breaks Stripe's rule.
 */
export function buildPaymentLinkUrl(base: string, { bookingRef, email }: PaymentLinkParams): string {
  if (!CLIENT_REFERENCE.test(bookingRef)) {
    throw new RangeError("Booking reference must be letters, digits, - or _ (max 200)");
  }
  let url: URL;
  try {
    url = new URL(base);
  } catch {
    throw new RangeError("Not a Stripe Payment Link");
  }
  if (
    url.origin !== STRIPE_PAYMENT_LINK_ORIGIN ||
    url.username !== "" ||
    url.password !== "" ||
    !LINK_PATH.test(url.pathname)
  ) {
    throw new RangeError("Not a Stripe Payment Link");
  }
  url.hash = "";
  url.search = ""; // only our two parameters, nothing carried over from the base
  url.searchParams.set("client_reference_id", bookingRef);
  const trimmed = email?.trim() ?? "";
  if (trimmed.length <= 254 && EMAIL_SHAPE.test(trimmed)) {
    url.searchParams.set("prefilled_email", trimmed); // URLSearchParams percent-encodes it
  }
  return url.toString();
}

/**
 * The Stripe Payment Link for `packageId`, with client_reference_id and prefilled_email.
 * Call ONLY after the Netlify Forms POST returned 2xx, then location.assign() the result.
 * Priced packages only: School Plays (a quote request) never goes to Stripe, and any id without a link throws.
 * NEVER log or store the returned URL: it contains the client's email (PII).
 */
export function paymentLinkUrl(packageId: PricedPackageId, params: PaymentLinkParams): string {
  if (!Object.prototype.hasOwnProperty.call(PAYMENT_LINKS, packageId)) {
    throw new RangeError("No Payment Link for this package");
  }
  return buildPaymentLinkUrl(PAYMENT_LINKS[packageId], params);
}
