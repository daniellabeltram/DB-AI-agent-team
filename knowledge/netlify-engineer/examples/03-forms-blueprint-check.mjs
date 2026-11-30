// Worked example 3: the Netlify Forms blueprint check. Netlify detects forms from static HTML at deploy
// time; a JS-rendered form needs a hidden blueprint listing every field. A field missing from the blueprint
// is silently dropped, so this check runs in CI against the built index.html.
// Run: node knowledge/netlify-engineer/examples/03-forms-blueprint-check.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

export function blueprintFields(html, formName) {
  const form = new RegExp(`<form[^>]*name="${formName}"[^>]*>([\\s\\S]*?)</form>`).exec(html);
  if (!form) throw new Error(`no blueprint form "${formName}"`);
  const tag = /<form[^>]*>/.exec(form[0])[0];
  if (!/data-netlify="true"|\snetlify[\s>]/.test(tag)) throw new Error("blueprint needs data-netlify=\"true\"");
  return new Set([...form[1].matchAll(/<(?:input|textarea|select)[^>]*name="([^"]+)"/g)].map((m) => m[1]));
}

// Everything the booking wizard sends (D-002 intake + D-007 deposit fields). form-name is added by the JS submit.
const WIZARD_FIELDS = ["bot-field", "subject", "booking_ref", "package", "event_hours", "total_cents", "deposit_cents",
  "balance_cents", "terms_accepted", "preferred_date", "backup_date", "time_of_day", "location", "adults", "children", "pets",
  "name", "name_pronunciation", "email", "phone", "contact_method", "purpose", "notes", "consent", "forecast_score_shown"];

const html = readFileSync(new URL("./fixtures/index.html", import.meta.url), "utf8");
const fields = blueprintFields(html, "booking");
const missing = WIZARD_FIELDS.filter((f) => !fields.has(f));
console.log(`Blueprint has ${fields.size} fields; missing: ${missing.length ? missing.join(", ") : "none"}`);
assert.deepEqual(missing, []);

// A new wizard field without a blueprint entry is caught before deploy:
const missingAfterChange = [...WIZARD_FIELDS, "instagram_handle"].filter((f) => !fields.has(f));
assert.deepEqual(missingAfterChange, ["instagram_handle"]);
console.log("Adding 'instagram_handle' to the wizard without the blueprint would fail CI:", missingAfterChange);

// The AJAX body the wizard posts to "/" (Netlify Forms setup docs):
const body = new URLSearchParams({ "form-name": "booking", "bot-field": "", subject: "New booking PB-20261221-K7Q3 (Family)",
  booking_ref: "PB-20261221-K7Q3", package: "family", email: "alex@example.com" }).toString();
assert.match(body, /^form-name=booking&bot-field=&/);
console.log("AJAX body starts with form-name and an empty honeypot ✓");
