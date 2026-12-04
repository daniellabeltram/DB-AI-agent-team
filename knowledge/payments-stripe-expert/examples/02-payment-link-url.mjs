// Worked example 2: send the client to the right Stripe Payment Link, ONLY after the Netlify Forms
// submit succeeded, with client_reference_id (booking ref) and prefilled_email.
// Rules from https://docs.stripe.com/payment-links/url-parameters and /customize:
//   client_reference_id: alphanumeric, dashes or underscores, up to 200 chars; invalid values are silently dropped;
//   never put sensitive information in it. prefilled_email: must be a valid email; encode it.
// Run: node knowledge/payments-stripe-expert/examples/02-payment-link-url.mjs
import assert from "node:assert/strict";
import { randomInt } from "node:crypto";

// In the app these live in src/content/payment-links.ts (human-edited only), one fixed-price link per PRICED
// package id. "school-play" is a quote request and has no link. These are Stripe's own sample links.
const PAYMENT_LINKS = {
  headshots: "https://buy.stripe.com/test_eVa5nPg1j1wmfXq5kr",
  engagement: "https://buy.stripe.com/test_cN25nr0iZ7bUa7meUY",
};
const REF = /^[A-Za-z0-9_-]{1,200}$/;
const ALPH = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O/1/I to avoid misreading

export function newBookingRef(date) { // e.g. PB-20261221-K7Q3: no personal data in it
  let s = ""; for (let i = 0; i < 4; i++) s += ALPH[randomInt(ALPH.length)];
  return `PB-${date.replaceAll("-", "")}-${s}`;
}

export function paymentLinkUrl(pkg, { bookingRef, email }) {
  const base = PAYMENT_LINKS[pkg];
  if (!base) throw new Error(`no Payment Link for ${pkg}`);
  if (!REF.test(bookingRef)) throw new Error("booking ref must be letters, digits, - or _ (max 200)");
  const url = new URL(base);
  if (url.origin !== "https://buy.stripe.com") throw new Error("refusing a non-Stripe payment URL");
  url.searchParams.set("client_reference_id", bookingRef);
  if (email) url.searchParams.set("prefilled_email", email);
  return url.toString();
}

// Simulated browser flow: submit to Netlify Forms first, then redirect.
async function submitThenPay(fetchImpl, form) {
  const res = await fetchImpl("/", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ "form-name": "booking", "bot-field": "", ...form }).toString() });
  if (!res.ok) return { redirected: false, message: "We couldn't send your request. Nothing was charged. Please try again." };
  return { redirected: true, to: paymentLinkUrl(form.package, { bookingRef: form.booking_ref, email: form.email }) };
}

const ref = newBookingRef("2026-12-21");
assert.match(ref, /^PB-20261221-[A-Z2-9]{4}$/);
const form = { package: "engagement", booking_ref: ref, email: "alex+shoot@example.com", deposit_cents: "14000" }; // 20% of $700.00

const ok = await submitThenPay(async () => ({ ok: true }), form);
console.log("Submit OK →", ok.to);
const u = new URL(ok.to);
assert.equal(u.searchParams.get("client_reference_id"), ref);
assert.equal(u.searchParams.get("prefilled_email"), "alex+shoot@example.com");
assert.match(ok.to, /prefilled_email=alex%2Bshoot%40example\.com/); // '+' and '@' are encoded

const failed = await submitThenPay(async () => ({ ok: false, status: 500 }), form);
console.log("Submit failed →", failed);
assert.equal(failed.redirected, false);

assert.throws(() => paymentLinkUrl("engagement", { bookingRef: "Alex Smith 12/21", email: "a@b.co" }), /booking ref/);
assert.throws(() => paymentLinkUrl("wedding", { bookingRef: ref }), /no Payment Link/);
// School Plays is a quote request: it submits the form but never gets a Payment Link.
assert.throws(() => paymentLinkUrl("school-play", { bookingRef: ref }), /no Payment Link/);
// The removed v1 package ids have no link either.
for (const old of ["mini", "portrait", "couples", "family", "event"]) assert.throws(() => paymentLinkUrl(old, { bookingRef: ref }), /no Payment Link/);
console.log("Payment Link URLs verified. Never log ok.to: it contains the client's email.");
