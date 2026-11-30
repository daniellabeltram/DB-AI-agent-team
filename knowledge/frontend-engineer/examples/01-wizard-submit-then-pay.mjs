// Worked example 1: the booking wizard's final submit, as a small module the page calls.
// 1) validate, 2) POST to "/" for Netlify Forms (urlencoded, form-name + empty honeypot),
// 3) only on success, go to the package's Stripe Payment Link with client_reference_id + prefilled_email.
// Browser APIs used here (fetch, URL, URLSearchParams, sessionStorage-like storage) are injected so it runs in Node.
// Run: node knowledge/frontend-engineer/examples/01-wizard-submit-then-pay.mjs
import assert from "node:assert/strict";

const LINKS = { family: "https://buy.stripe.com/test_family", event: "https://buy.stripe.com/test_event" }; // src/content/payment-links.ts
const PRICES = { family: 37500 }; const EVENT_PER_HOUR = 20000;
const cents = (pkg, hours) => (pkg === "event" ? EVENT_PER_HOUR * hours : PRICES[pkg]);

export function validate(v) {
  const errors = {};
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v.email ?? "")) errors.email = "Please add an email so Daniella can reply.";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v.preferred_date ?? "")) errors.preferred_date = "Please choose a date.";
  if (v.package === "event" && !(Number.isInteger(v.event_hours) && v.event_hours >= 2)) errors.event_hours = "Events are 2 hours minimum.";
  if (v.terms_accepted !== true) errors.terms_accepted = "Please agree to the deposit terms.";
  return errors;
}

export async function submitThenPay(v, { fetch, navigate, online = true, store }) {
  const errors = validate(v);
  if (Object.keys(errors).length) return { ok: false, errors };
  const total = cents(v.package, v.event_hours);
  const deposit = Math.round((total * 30) / 100);
  const body = new URLSearchParams({ "form-name": "booking", "bot-field": "", booking_ref: v.booking_ref, package: v.package,
    event_hours: String(v.event_hours ?? ""), preferred_date: v.preferred_date, email: v.email,
    total_cents: String(total), deposit_cents: String(deposit), balance_cents: String(total - deposit), terms_accepted: "yes" });
  if (!online) { store.set("draft", body.toString()); return { ok: false, saved: true, message: "Saved, not sent yet." }; }
  let res;
  try { res = await fetch("/", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: body.toString() }); }
  catch { store.set("draft", body.toString()); return { ok: false, saved: true, message: "Saved, not sent yet." }; }
  if (!res.ok) return { ok: false, message: "We couldn't send your request. Nothing was charged. Please try again." };
  store.set("lastBookingRef", v.booking_ref); // the Deposit received page reads this (no PII)
  const url = new URL(LINKS[v.package]);
  url.searchParams.set("client_reference_id", v.booking_ref);
  url.searchParams.set("prefilled_email", v.email);
  if (v.package === "event") url.searchParams.set("utm_content", `hours-${v.event_hours}`); // reminder only; quantity is chosen on Stripe's page
  navigate(url.toString());
  return { ok: true };
}

const memory = () => { const m = new Map(); return { set: (k, x) => m.set(k, x), get: (k) => m.get(k) }; };
const values = { package: "family", preferred_date: "2026-12-21", email: "alex@example.com", booking_ref: "PB-20261221-K7Q3", terms_accepted: true };

// Happy path
let posted, went;
const store = memory();
const r1 = await submitThenPay(values, { fetch: async (_u, o) => { posted = new URLSearchParams(o.body); return { ok: true }; }, navigate: (u) => (went = u), store });
console.log("Posted:", Object.fromEntries(posted)); console.log("Navigated to:", went);
assert.equal(r1.ok, true);
assert.equal(posted.get("deposit_cents"), "11250");
assert.equal(new URL(went).searchParams.get("client_reference_id"), "PB-20261221-K7Q3");
assert.equal(store.get("lastBookingRef"), "PB-20261221-K7Q3");

// Validation: terms not accepted, event under 2 hours
const r2 = await submitThenPay({ ...values, package: "event", event_hours: 1, terms_accepted: false }, { fetch: async () => assert.fail("must not post"), navigate: () => assert.fail("must not navigate"), store });
console.log("Errors:", r2.errors);
assert.deepEqual(Object.keys(r2.errors).sort(), ["event_hours", "terms_accepted"]);

// Server error: no navigation
let navigated = false;
const r3 = await submitThenPay(values, { fetch: async () => ({ ok: false, status: 500 }), navigate: () => (navigated = true), store });
assert.equal(navigated, false); console.log("500 →", r3.message);

// Offline: draft saved, no network call
const off = memory();
const r4 = await submitThenPay(values, { fetch: async () => assert.fail("offline: no fetch"), navigate: () => assert.fail(), online: false, store: off });
assert.equal(r4.saved, true); assert.match(off.get("draft"), /^form-name=booking&bot-field=&/);
console.log("Offline →", r4.message, "\nWizard submit verified.");
