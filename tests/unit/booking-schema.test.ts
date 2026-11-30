// Booking (C-1) and questionnaire schema tests. Synthetic data only.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { z } from "zod";
import {
  BOOKING_FIELDS,
  QUESTIONNAIRE_FIELDS,
  addYears,
  bookingDateBounds,
  bookingSchema,
  bookingSubject,
  issuesByField,
  makeBookingSchema,
  questionnaireSchema,
  questionnaireSubject,
  toFormBody,
} from "../../src/lib/booking-schema";
import { QUESTIONNAIRE_QUERY } from "../../src/lib/contracts";
import { todayInFlorida } from "../../src/lib/golden-hour";

// 11:30 PM on Nov 30 in Miami (EST, UTC-5) is already Dec 1 in UTC.
const NOW = new Date("2026-12-01T04:30:00Z");
const schema = makeBookingSchema(() => NOW);

// C-1 as pinned in docs/plans/v1-build-plan.md §3 (an independent copy on purpose).
const C1 = [
  "bot-field", "subject", "booking_ref", "package", "event_hours", "total_cents", "deposit_cents",
  "balance_cents", "terms_accepted", "preferred_date", "backup_date", "time_of_day", "location", "adults",
  "children", "pets", "name", "name_pronunciation", "email", "phone", "contact_method", "purpose", "notes",
  "consent", "forecast_score_shown",
];

const VALID = {
  subject: "Booking request PB-20261221-K7Q3 (family, 2026-12-21)",
  booking_ref: "PB-20261221-K7Q3",
  package: "family",
  total_cents: "37500",
  deposit_cents: "11250",
  balance_cents: "26250",
  terms_accepted: "yes",
  preferred_date: "2026-12-21",
  backup_date: "2026-12-22",
  time_of_day: "evening",
  location: "key-biscayne",
  adults: "2",
  children: "2",
  pets: "no",
  name: "Test Client",
  email: "test@example.com",
  contact_method: "email",
  notes: "",
  consent: "yes",
  forecast_score_shown: "85",
} as const;

const EVENT = {
  ...VALID,
  subject: "Booking request PB-20261221-K7Q3 (event, 2026-12-21)",
  package: "event",
  event_hours: "3",
  total_cents: "60000",
  deposit_cents: "18000",
  balance_cents: "42000",
  time_of_day: "flexible",
} as const;

function errs(s: z.ZodType, input: unknown): Record<string, string> {
  const r = s.safeParse(input);
  return r.success ? {} : issuesByField(r.error);
}
const bookingErrs = (patch: Record<string, unknown>, base: Record<string, unknown> = VALID) =>
  errs(schema, { ...base, ...patch });
const without = (key: string, base: Record<string, unknown> = VALID) => {
  const copy: Record<string, unknown> = { ...base };
  delete copy[key];
  return copy;
};

describe("C-1 field list", () => {
  it("BOOKING_FIELDS equals the pinned C-1 list, in order", () => {
    expect([...BOOKING_FIELDS]).toEqual(C1);
  });

  it("the schema keys equal BOOKING_FIELDS, in order", () => {
    expect(Object.keys(schema.shape)).toEqual(C1);
    expect(Object.keys(bookingSchema.shape)).toEqual(C1);
  });

  it("the booking blueprint in index.html lists exactly the C-1 fields", () => {
    const html = readFileSync(new URL("../../index.html", import.meta.url), "utf8");
    const form = /<form[^>]*name="booking"[^>]*>([\s\S]*?)<\/form>/.exec(html);
    expect(form).not.toBeNull();
    const names = [...(form?.[1] ?? "").matchAll(/<(?:input|textarea|select)[^>]*name="([^"]+)"/g)].map((m) => m[1]);
    expect(names).toEqual(C1);
  });
});

describe("booking schema: valid input", () => {
  it("accepts a complete family booking and fills an empty honeypot", () => {
    const r = schema.safeParse(VALID);
    expect(r.success).toBe(true);
    if (r.success) expect(r.data["bot-field"]).toBe("");
  });

  it("accepts an event booking with hours", () => {
    expect(bookingErrs({}, EVENT)).toEqual({});
  });

  it("accepts the minimum: no backup date, phone, purpose, notes or pronunciation", () => {
    let min: Record<string, unknown> = VALID;
    for (const k of ["backup_date", "notes"]) min = without(k, min);
    expect(errs(schema, min)).toEqual({});
  });
});

describe("booking schema: acceptance criteria", () => {
  it("rejects a missing email", () => {
    expect(errs(schema, without("email"))).toEqual({ email: "email.required" });
    expect(bookingErrs({ email: "" })).toEqual({ email: "email.required" });
  });

  it("rejects a malformed email", () => {
    for (const email of ["test@example", "test.example.com", "test @example.com", `${"a".repeat(250)}@example.com`]) {
      expect(bookingErrs({ email })).toEqual({ email: "email.invalid" });
    }
  });

  it("rejects a past date, using Florida time", () => {
    expect(bookingErrs({ preferred_date: "2026-11-29" })).toEqual({ preferred_date: "preferred_date.out_of_range" });
  });

  it("rejects today in Florida, and accepts tomorrow in Florida even though UTC has already reached it", () => {
    expect(bookingErrs({ preferred_date: "2026-11-30" })).toEqual({ preferred_date: "preferred_date.out_of_range" });
    expect(bookingErrs({ preferred_date: "2026-12-01", backup_date: "2026-12-02" })).toEqual({});
  });

  it("accepts up to one year ahead and rejects the day after", () => {
    expect(bookingErrs({ preferred_date: "2027-11-30" })).toEqual({});
    expect(bookingErrs({ preferred_date: "2027-12-01" })).toEqual({ preferred_date: "preferred_date.out_of_range" });
  });

  it("rejects impossible or malformed dates", () => {
    for (const d of ["2027-02-30", "2026-13-01", "12/21/2026", "2026-12-21T17:00"]) {
      expect(bookingErrs({ preferred_date: d })).toEqual({ preferred_date: "preferred_date.invalid" });
    }
  });

  it("rejects an unknown package and a missing one", () => {
    expect(bookingErrs({ package: "wedding" })).toEqual({ package: "package.invalid" });
    expect(errs(schema, without("package"))).toEqual({ package: "package.required" });
  });

  it("rejects notes over 2,000 characters and accepts exactly 2,000", () => {
    expect(bookingErrs({ notes: "a".repeat(2000) })).toEqual({});
    expect(bookingErrs({ notes: "a".repeat(2001) })).toEqual({ notes: "notes.too_long" });
  });
});

describe("booking schema: field rules", () => {
  it("notes allow line breaks and the specific-time prefix, but not other control characters", () => {
    expect(bookingErrs({ notes: "Preferred time: 5:30 PM.\nWe have a dog." })).toEqual({});
    expect(bookingErrs({ notes: "bad\u0007bell" })).toEqual({ notes: "notes.invalid" });
  });

  it("single-line fields reject line breaks", () => {
    expect(bookingErrs({ name: "Test\nClient" })).toEqual({ name: "name.invalid" });
  });

  it("requires a name that isn't just spaces", () => {
    expect(bookingErrs({ name: "   " })).toEqual({ name: "name.required" });
  });

  it("checks the booking reference format", () => {
    for (const ref of ["PB-2026122-K7Q3", "pb-20261221-K7Q3", "PB-20261221-k7q3", "PB-20261221-K7Q3 "]) {
      expect(bookingErrs({ booking_ref: ref })).toEqual({ booking_ref: "booking_ref.invalid" });
    }
  });

  it("forecast_score_shown is an integer 0-100 or 'none'", () => {
    for (const v of ["none", "0", "100", "39"]) expect(bookingErrs({ forecast_score_shown: v })).toEqual({});
    for (const v of ["101", "-1", "8.5", "07", "None"]) {
      expect(bookingErrs({ forecast_score_shown: v })).toEqual({ forecast_score_shown: "forecast_score_shown.invalid" });
    }
    expect(bookingErrs({ forecast_score_shown: "" })).toEqual({ forecast_score_shown: "forecast_score_shown.required" });
  });

  it("pets is 'yes' or 'no'", () => {
    expect(bookingErrs({ pets: "yes" })).toEqual({});
    expect(bookingErrs({ pets: "true" })).toEqual({ pets: "pets.invalid" });
  });

  it("terms and consent must be ticked", () => {
    expect(bookingErrs({ terms_accepted: "" })).toEqual({ terms_accepted: "terms_accepted.required" });
    expect(errs(schema, without("consent"))).toEqual({ consent: "consent.required" });
    expect(bookingErrs({ consent: "no" })).toEqual({ consent: "consent.invalid" });
  });

  it("time_of_day and location must be known values", () => {
    expect(bookingErrs({ time_of_day: "noon" })).toEqual({ time_of_day: "time_of_day.invalid" });
    expect(bookingErrs({ location: "south-beach" })).toEqual({ location: "location.invalid" });
  });

  it("group sizes are whole numbers: at least 1 adult and 0 or more children", () => {
    expect(bookingErrs({ adults: "0" })).toEqual({ adults: "adults.out_of_range" });
    expect(bookingErrs({ children: "-1" })).toEqual({ children: "children.invalid" });
    expect(bookingErrs({ adults: "2.5" })).toEqual({ adults: "adults.invalid" });
  });

  it("rejects a filled honeypot and unknown fields", () => {
    expect(bookingErrs({ "bot-field": "spam" })).toEqual({ "bot-field": "bot-field.invalid" });
    const r = schema.safeParse({ ...VALID, instagram_handle: "@someone" });
    expect(r.success).toBe(false);
  });

  it("checks phone numbers only when given", () => {
    expect(bookingErrs({ phone: "(305) 555-0123" })).toEqual({});
    expect(bookingErrs({ phone: "+1 305 555 0123" })).toEqual({});
    for (const phone of ["call me", "555", "+1 (305) 555-0123 ext 9"]) {
      expect(bookingErrs({ phone })).toEqual({ phone: "phone.invalid" });
    }
  });
});

describe("booking schema: cross-field rules", () => {
  it("event_hours is required for Event, 2 to 8 whole hours", () => {
    expect(errs(schema, without("event_hours", EVENT))).toEqual({ event_hours: "event_hours.required" });
    expect(bookingErrs({ event_hours: "" }, EVENT)).toEqual({ event_hours: "event_hours.required" });
    expect(bookingErrs({ event_hours: "1" }, EVENT)).toEqual({ event_hours: "event_hours.out_of_range" });
    expect(bookingErrs({ event_hours: "9" }, EVENT)).toEqual({ event_hours: "event_hours.out_of_range" });
    expect(bookingErrs({ event_hours: "2.5" }, EVENT)).toEqual({ event_hours: "event_hours.invalid" });
    expect(
      bookingErrs({ event_hours: "8", total_cents: "160000", deposit_cents: "48000", balance_cents: "112000" }, EVENT),
    ).toEqual({});
  });

  it("event_hours isn't allowed for other packages", () => {
    expect(bookingErrs({ event_hours: "2" })).toEqual({ event_hours: "event_hours.not_allowed" });
  });

  it("backup_date uses the same range and must differ from preferred_date", () => {
    expect(bookingErrs({ backup_date: "2026-12-21" })).toEqual({ backup_date: "backup_date.same_as_preferred" });
    expect(bookingErrs({ backup_date: "2026-11-30" })).toEqual({ backup_date: "backup_date.out_of_range" });
    expect(bookingErrs({ backup_date: "" })).toEqual({});
  });

  it("phone is required when contact_method is phone or text", () => {
    expect(bookingErrs({ contact_method: "phone" })).toEqual({ phone: "phone.required" });
    expect(bookingErrs({ contact_method: "text", phone: "" })).toEqual({ phone: "phone.required" });
    expect(bookingErrs({ contact_method: "text", phone: "305-555-0123" })).toEqual({});
  });

  it("family sessions are up to 6 people; other packages aren't capped", () => {
    expect(bookingErrs({ adults: "3", children: "3" })).toEqual({});
    expect(bookingErrs({ adults: "4", children: "3" })).toEqual({ adults: "adults.family_max_people" });
    const portrait = { ...VALID, package: "portrait", total_cents: "30000", deposit_cents: "9000", balance_cents: "21000" };
    expect(bookingErrs({ adults: "4", children: "3" }, portrait)).toEqual({});
  });

  it("amounts must match the D-007 price list (pricing.ts quote)", () => {
    expect(bookingErrs({ deposit_cents: "11251" })).toEqual({ deposit_cents: "deposit_cents.mismatch" });
    expect(bookingErrs({ balance_cents: "26251" })).toEqual({ balance_cents: "balance_cents.mismatch" });
    // Portrait amounts sent with the Family package
    expect(bookingErrs({ total_cents: "30000", deposit_cents: "9000", balance_cents: "21000" })).toEqual({
      total_cents: "total_cents.mismatch",
      deposit_cents: "deposit_cents.mismatch",
      balance_cents: "balance_cents.mismatch",
    });
    // Event amounts follow the hours: 2 hours sent with 3-hour amounts
    expect(bookingErrs({ event_hours: "2" }, EVENT)).toEqual({
      total_cents: "total_cents.mismatch",
      deposit_cents: "deposit_cents.mismatch",
      balance_cents: "balance_cents.mismatch",
    });
  });

  it("malformed amounts are reported once, as invalid", () => {
    expect(bookingErrs({ total_cents: "375.00" })).toEqual({ total_cents: "total_cents.invalid" });
  });

  it("reports field and cross-field errors together", () => {
    expect(bookingErrs({ email: "", contact_method: "phone" })).toEqual({
      email: "email.required",
      phone: "phone.required",
    });
  });

  it("re-checks dates at parse time (a saved draft can expire)", () => {
    let now = NOW;
    const live = makeBookingSchema(() => now);
    expect(errs(live, { ...VALID, preferred_date: "2026-12-01", backup_date: "" })).toEqual({});
    now = new Date("2026-12-01T15:00:00Z"); // Dec 1, 10 AM in Miami
    expect(errs(live, { ...VALID, preferred_date: "2026-12-01", backup_date: "" })).toEqual({
      preferred_date: "preferred_date.out_of_range",
    });
  });
});

describe("wire helpers", () => {
  it("toFormBody starts with form-name and an empty honeypot, keeps C-1 order and leaves out empty values", () => {
    const r = schema.safeParse(VALID);
    expect(r.success).toBe(true);
    if (!r.success) return;
    const body = toFormBody("booking", r.data);
    expect(body.startsWith("form-name=booking&bot-field=&subject=")).toBe(true);
    const keys = [...new URLSearchParams(body).keys()];
    expect(keys).toEqual(["form-name", ...C1.filter((k) => !["event_hours", "name_pronunciation", "phone", "purpose", "notes"].includes(k))]);
    expect(new URLSearchParams(body).get("email")).toBe("test@example.com");
  });

  it("toFormBody sends event_hours for Event", () => {
    const r = schema.safeParse(EVENT);
    expect(r.success).toBe(true);
    if (r.success) expect(new URLSearchParams(toFormBody("booking", r.data)).get("event_hours")).toBe("3");
  });

  it("bookingSubject carries only the ref, package and date", () => {
    const s = bookingSubject("PB-20261221-K7Q3", "family", "2026-12-21");
    expect(s).toBe("Booking request PB-20261221-K7Q3 (family, 2026-12-21)");
    expect(bookingErrs({ subject: s })).toEqual({});
    expect(questionnaireSubject("PB-20261221-K7Q3")).toBe("Questionnaire PB-20261221-K7Q3");
  });

  it("issuesByField keeps the first message per field and puts path-less issues under _form", () => {
    expect(
      issuesByField({
        issues: [
          { path: ["email"], message: "email.required" },
          { path: ["email"], message: "email.invalid" },
          { path: [], message: "Unrecognized key" },
        ],
      }),
    ).toEqual({ email: "email.required", _form: "Unrecognized key" });
  });
});

describe("questionnaire (Stage 2)", () => {
  const Q = [
    "bot-field", "subject", "booking_ref", "package", "preferred_date", "location", "people", "must_have_shots",
    "avoid", "wardrobe", "comfort_needs", "indoor_outdoor", "event_timeline", "deadline", "notes", "consent",
  ];
  const QVALID = {
    subject: "Questionnaire PB-20261221-K7Q3",
    booking_ref: "PB-20261221-K7Q3",
    package: "family",
    preferred_date: "2026-12-21",
    location: "key-biscayne",
    consent: "yes",
  };
  const qErrs = (patch: Record<string, unknown>) => errs(questionnaireSchema, { ...QVALID, ...patch });

  it("field list and schema keys match, in order", () => {
    expect([...QUESTIONNAIRE_FIELDS]).toEqual(Q);
    expect(Object.keys(questionnaireSchema.shape)).toEqual(Q);
  });

  it("is PII-light: no name, email, phone, address or date-of-birth fields", () => {
    for (const f of ["name", "email", "phone", "address", "dob", "date_of_birth"]) {
      expect(Q).not.toContain(f);
      expect(questionnaireSchema.safeParse({ ...QVALID, [f]: "x" }).success).toBe(false);
    }
  });

  it("accepts just the prefilled fields and consent", () => {
    expect(qErrs({})).toEqual({});
  });

  it("accepts a full answer", () => {
    expect(
      qErrs({
        people: "Alex (AL-ex), Sam, kids aged 4 and 7",
        must_have_shots: "All four on the sand\nKids with the dog",
        avoid: "Nothing",
        wardrobe: "Blues and whites",
        comfort_needs: "Short walk from parking",
        indoor_outdoor: "outdoor",
        event_timeline: "",
        deadline: "2027-01-10",
        notes: "",
      }),
    ).toEqual({});
  });

  it("checks consent, prefilled values, lengths and enums", () => {
    expect(qErrs({ consent: "" })).toEqual({ consent: "consent.required" });
    expect(qErrs({ booking_ref: "PB-1" })).toEqual({ booking_ref: "booking_ref.invalid" });
    expect(qErrs({ package: "wedding" })).toEqual({ package: "package.invalid" });
    expect(qErrs({ preferred_date: "2026-02-30" })).toEqual({ preferred_date: "preferred_date.invalid" });
    expect(qErrs({ people: "a".repeat(1001) })).toEqual({ people: "people.too_long" });
    expect(qErrs({ indoor_outdoor: "garden" })).toEqual({ indoor_outdoor: "indoor_outdoor.invalid" });
    expect(qErrs({ deadline: "soon" })).toEqual({ deadline: "deadline.invalid" });
  });

  it("toFormBody uses the questionnaire order", () => {
    const r = questionnaireSchema.safeParse(QVALID);
    expect(r.success).toBe(true);
    if (!r.success) return;
    const keys = [...new URLSearchParams(toFormBody("questionnaire", r.data)).keys()];
    expect(keys).toEqual(["form-name", "bot-field", "subject", "booking_ref", "package", "preferred_date", "location", "consent"]);
  });
});

describe("booking date bounds (Florida time)", () => {
  it("are based on the Florida date, not UTC", () => {
    expect(todayInFlorida(NOW)).toBe("2026-11-30");
    expect(bookingDateBounds(NOW)).toEqual({ min: "2026-12-01", max: "2027-11-30" });
  });

  it("use EDT in summer: 11:59 PM on Jul 4 in Miami is still Jul 4", () => {
    expect(bookingDateBounds(new Date("2027-07-05T03:59:00Z"))).toEqual({ min: "2027-07-05", max: "2028-07-04" });
  });

  it("cross the DST change and the year end as calendar days", () => {
    // Mar 13, 2027, 11 PM EST: DST starts the next day
    expect(bookingDateBounds(new Date("2027-03-14T04:00:00Z")).min).toBe("2027-03-14");
    // Dec 31, 2026, 11 PM EST
    expect(bookingDateBounds(new Date("2027-01-01T04:00:00Z"))).toEqual({ min: "2027-01-01", max: "2027-12-31" });
  });

  it("addYears keeps the day, and Feb 29 becomes Feb 28", () => {
    expect(addYears("2028-02-29", 1)).toBe("2029-02-28");
    expect(addYears("2027-03-01", 1)).toBe("2028-03-01");
    expect(addYears("2026-11-30", 1)).toBe("2027-11-30");
  });

  it("the questionnaire link's query keys map to prefilled fields", () => {
    expect(Object.values(QUESTIONNAIRE_QUERY)).toEqual(["booking_ref", "package", "preferred_date", "location"]);
    for (const f of Object.values(QUESTIONNAIRE_QUERY)) expect(QUESTIONNAIRE_FIELDS).toContain(f);
  });
});
