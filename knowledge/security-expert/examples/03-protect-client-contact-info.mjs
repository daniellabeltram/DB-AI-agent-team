// Worked example 3: protecting the names, emails and phone numbers clients enter when they book.
// - Logs carry ids, never contact details (OWASP Logging Cheat Sheet: exclude or mask PII).
// - The Stripe hand-off carries only the booking ref + email (client_reference_id must hold no personal data).
// - Agent prompts never contain booking data.
// Run: node knowledge/security-expert/examples/03-protect-client-contact-info.mjs
import assert from "node:assert/strict";

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;
const PHONE = /(?:\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}\b/;
const g = (re) => new RegExp(re.source, "g");

export function redact(line) {
  return line
    .replace(/(prefilled_email=)[^&\s]+/g, "$1[email]")
    .replace(g(EMAIL), "[email]")
    .replace(g(PHONE), "[phone]");
}
// Safer than redaction: log a fixed allow-list of fields only.
export function bookingLog(event, b) {
  return JSON.stringify({ event, booking_ref: b.booking_ref, package: b.package, date: b.preferred_date });
}
export function assertNoPII(text) {
  if (EMAIL.test(text) || PHONE.test(text)) throw new Error("PII in agent prompt");
}

// Synthetic data only (never real client data in examples or tests).
const booking = { booking_ref: "PB-20261221-K7Q3", package: "family", preferred_date: "2026-12-21",
  name: "Alex Example", email: "alex@example.com", phone: "(305) 555-0142", notes: "Call me at 305.555.0199" };

const line = bookingLog("booking_submitted", booking);
console.log("log line:", line);
for (const pii of [booking.name, booking.email, booking.phone]) assert.ok(!line.includes(pii));

const leaky = "redirect https://buy.stripe.com/x?client_reference_id=PB-20261221-K7Q3&prefilled_email=alex%40example.com for Alex, (305) 555-0142, alex@example.com";
const clean = redact(leaky);
console.log("redacted:", clean);
assert.ok(!/alex%40example|alex@example|555-0142/.test(clean));
assert.ok(clean.includes("PB-20261221-K7Q3"), "booking refs stay: they hold no personal data");

assert.doesNotThrow(() => assertNoPII("Improve the wording of the deposit summary for the Family package."));
assert.throws(() => assertNoPII(`Here is a booking: ${JSON.stringify(booking)}`), /PII/);
console.log("Contact-info protections verified.");
