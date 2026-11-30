// The Netlify Forms blueprints in index.html == the Zod schemas == the pinned C-1 / questionnaire lists.
// (The static twin of this check runs in tests/guards/source-guards.mjs; this one also proves the schema keys.)
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { BOOKING_FIELDS, QUESTIONNAIRE_FIELDS, QUESTIONNAIRE_QUERY } from "../../src/lib/contracts";
import { bookingSchema, questionnaireSchema } from "../../src/lib/booking-schema";
import { PINNED_BOOKING_FIELDS, PINNED_QUESTIONNAIRE_FIELDS, parseForms } from "../guards/lib.mjs";

const forms = parseForms(readFileSync(resolve(import.meta.dirname, "../../index.html"), "utf8"));

describe("booking form", () => {
  it("contracts.ts == pinned C-1 list, in order", () => {
    expect([...BOOKING_FIELDS]).toEqual(PINNED_BOOKING_FIELDS);
  });
  it("the Zod schema accepts exactly the C-1 fields", () => {
    expect(Object.keys(bookingSchema.shape).sort()).toEqual([...PINNED_BOOKING_FIELDS].sort());
  });
  it("the hidden blueprint lists every field the wizard sends, in order", () => {
    const f = forms["booking"];
    expect(f, "booking blueprint missing from index.html").toBeDefined();
    expect(f?.fields).toEqual(PINNED_BOOKING_FIELDS);
    expect(f?.attrs["data-netlify"]).toBe("true");
    expect(f?.attrs["netlify-honeypot"]).toBe("bot-field");
    expect(f?.hidden).toBe(true);
  });
});

describe("questionnaire form", () => {
  it("contracts.ts == pinned list, in order", () => {
    expect([...QUESTIONNAIRE_FIELDS]).toEqual(PINNED_QUESTIONNAIRE_FIELDS);
  });
  it("the Zod schema accepts exactly the questionnaire fields", () => {
    expect(Object.keys(questionnaireSchema.shape).sort()).toEqual([...PINNED_QUESTIONNAIRE_FIELDS].sort());
  });
  it("the hidden blueprint lists them in order", () => {
    const f = forms["questionnaire"];
    expect(f, "questionnaire blueprint missing from index.html").toBeDefined();
    expect(f?.fields).toEqual(PINNED_QUESTIONNAIRE_FIELDS);
    expect(f?.attrs["data-netlify"]).toBe("true");
    expect(f?.attrs["netlify-honeypot"]).toBe("bot-field");
    expect(f?.hidden).toBe(true);
  });
  it("the prefill query maps only onto fields that exist (SC 3.3.7)", () => {
    for (const field of Object.values(QUESTIONNAIRE_FIELDS.length ? QUESTIONNAIRE_QUERY : {})) {
      expect(PINNED_QUESTIONNAIRE_FIELDS).toContain(field);
    }
    expect(Object.keys(QUESTIONNAIRE_QUERY).sort()).toEqual(["date", "location", "package", "ref"]);
  });
  it("holds no name, email or phone (PII-light by design)", () => {
    for (const pii of ["name", "email", "phone", "address"]) expect(PINNED_QUESTIONNAIRE_FIELDS).not.toContain(pii);
  });
});

describe("blueprint hygiene", () => {
  it("every form has a unique name", () => {
    const html = readFileSync(resolve(import.meta.dirname, "../../index.html"), "utf8");
    const names = [...html.replace(/<!--[\s\S]*?-->/g, "").matchAll(/<form\b[^>]*\bname="([^"]+)"/g)].map((m) => m[1]);
    expect(new Set(names).size).toBe(names.length);
    expect(names.sort()).toEqual(["booking", "questionnaire"]);
  });
});
