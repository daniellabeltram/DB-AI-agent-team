// Stripe Payment Links for the 30% deposit (D-007). Owner: payments-stripe-expert (Penny).
//
// HUMAN-EDITED ONLY. This file is deny-listed for Agent Console proposals (CLAUDE.md): changing a URL here
// redirects client payments. It has type-only imports, so nothing outside the deny-list can change what it does.
//
// No Stripe key exists anywhere in this app. Payment Links are public URLs created in the Stripe Dashboard
// (see docs/stripe-setup-checklist.md). Card data is entered only on Stripe's hosted page.
//
// The values below are PLACEHOLDERS. TODO(owner): replace each with the URL Stripe shows for that link,
// e.g. https://buy.stripe.com/test_... while testing, then the live https://buy.stripe.com/... at launch.

import type { PackageId } from "../lib/pricing";

export const STRIPE_PAYMENT_LINK_ORIGIN = "https://buy.stripe.com";

export const PAYMENT_LINKS: Readonly<Record<PackageId, string>> = Object.freeze({
  mini: "https://buy.stripe.com/test_TODO_owner_mini", // TODO(owner): Deposit · Mini session, $52.50, quantity 1
  portrait: "https://buy.stripe.com/test_TODO_owner_portrait", // TODO(owner): Deposit · Portrait session, $90.00, quantity 1
  couples: "https://buy.stripe.com/test_TODO_owner_couples", // TODO(owner): Deposit · Couples session, $97.50, quantity 1
  family: "https://buy.stripe.com/test_TODO_owner_family", // TODO(owner): Deposit · Family session, $112.50, quantity 1
  event: "https://buy.stripe.com/test_TODO_owner_event", // TODO(owner): Deposit · Event (per hour), $60.00, adjustable quantity, min 2, max 8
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
 * NEVER log or store the returned URL: it contains the client's email (PII).
 */
export function paymentLinkUrl(packageId: PackageId, params: PaymentLinkParams): string {
  if (!Object.prototype.hasOwnProperty.call(PAYMENT_LINKS, packageId)) {
    throw new RangeError("No Payment Link for this package");
  }
  return buildPaymentLinkUrl(PAYMENT_LINKS[packageId], params);
}
