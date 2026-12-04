// Booking (C-1) and questionnaire schema tests. Synthetic data only.
import { buildReplyLink } from "../../src/reply/link";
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
  "consent", "forecast_score_shown", "reply_accept", "reply_decline",
];

const VALID = {
  subject: "Booking request PB-20261221-K7Q3 (engagement, 2026-12-21)",
  booking_ref: "PB-20261221-K7Q3",
  package: "engagement",
  total_cents: "70000",
  deposit_cents: "14000",
  balance_cents: "56000",
  terms_accepted: "yes",
  preferred_date: "2026-12-21",
  backup_date: "2026-12-22",
  time_of_day: "evening",
  location: "wellington",
  adults: "2",
  children: "2",
  pets: "no",
  name: "Test Client",
  email: "test@example.com",
  contact_method: "email",
  notes: "",
  consent: "yes",
  forecast_score_shown: "85",
  // D-010: exactly what buildReplyLink() makes for this submission (test@example.com, "Test Client").
  reply_accept: "https://photobooking-beltram.netlify.app/reply#v=1&a=accept&r=PB-20261221-K7Q3&e=test%40example.com&n=Test+Client",
  reply_decline: "https://photobooking-beltram.netlify.app/reply#v=1&a=decline&r=PB-20261221-K7Q3&e=test%40example.com&n=Test+Client",
} as const;

// D-007 A1, typed by hand: [total, deposit, balance] in cents.
const PRICED: Record<string, [string, string, string]> = {
  headshots: ["20000", "4000", "16000"],
  "headshots-rush": ["25000", "5000", "20000"],
  engagement: ["70000", "14000", "56000"],
  graduation: ["55000", "11000", "44000"],
  "adult-birthday": ["75000", "15000", "60000"],
  family: ["45000", "9000", "36000"],
  "baby-toddler": ["35000", "7000", "28000"],
  "kids-birthday": ["50000", "10000", "40000"],
  "real-estate": ["25000", "5000", "20000"],
};
const forPackage = (id: string) => {
  const [t, d, b] = PRICED[id]!;
  return { ...VALID, subject: `Booking request PB-20261221-K7Q3 (${id}, 2026-12-21)`, package: id, total_cents: t, deposit_cents: d, balance_cents: b };
};

// School Plays: a quote request. No amounts, no terms.
const QUOTE = {
  ...VALID,
  subject: "Quote request PB-20261221-K7Q3 (school-play, 2026-12-21)",
  package: "school-play",
  total_cents: "",
  deposit_cents: "",
  balance_cents: "",
  terms_accepted: "",
} as const;

function errs(s: z.ZodType, input: unknown): Record<string, string> {
  const r = s.safeParse(input);
  return r.success ? {} : issuesByField(r.error);
}
// A patch to ref, email or name keeps the reply links in step (as the wizard does), unless the patch sets them itself.
const bookingErrs = (patch: Record<string, unknown>, base: Record<string, unknown> = VALID) => {
  const merged: Record<string, unknown> = { ...base, ...patch };
  const str = (k: string): string => (typeof merged[k] === "string" ? (merged[k] as string) : "");
  const data = { ref: str("booking_ref"), email: str("email"), name: str("name") };
  if (!("reply_accept" in patch)) merged["reply_accept"] = buildReplyLink("accept", data);
  if (!("reply_decline" in patch)) merged["reply_decline"] = buildReplyLink("decline", data);
  return errs(schema, merged);
};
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
  it("accepts a complete engagement booking and fills an empty honeypot", () => {
    const r = schema.safeParse(VALID);
    expect(r.success).toBe(true);
    if (r.success) expect(r.data["bot-field"]).toBe("");
  });

  it.each(Object.keys(PRICED))("accepts a complete %s booking with its own amounts", (id) => {
    expect(bookingErrs({}, forPackage(id))).toEqual({});
  });

  it("accepts a School Plays quote request with empty amounts and terms", () => {
    expect(bookingErrs({}, QUOTE)).toEqual({});
  });

  it("accepts a School Plays quote request with the amount and terms fields left out", () => {
    let q: Record<string, unknown> = QUOTE;
    for (const k of ["total_cents", "deposit_cents", "balance_cents", "terms_accepted"]) q = without(k, q);
    expect(errs(schema, q)).toEqual({});
  });

  it("accepts the minimum: no backup date, phone, purpose, notes or pronunciation", () => {
    let min: Record<string, unknown> = VALID;
    for (const k of ["backup_date", "notes"]) min = without(k, min);
    expect(errs(schema, min)).toEqual({});
  });
});

describe("booking schema: acceptance criteria", () => {
  it("rejects a missing email", () => {
    const noEmail = { ref: "PB-20261221-K7Q3", email: "", name: "Test Client" };
    expect(
      errs(schema, {
        ...without("email"),
        reply_accept: buildReplyLink("accept", noEmail),
        reply_decline: buildReplyLink("decline", noEmail),
      }),
    ).toEqual({ email: "email.required" });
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
  it("event_hours is retired: any value is rejected for every package, empty is fine", () => {
    for (const id of [...Object.keys(PRICED), "school-play"]) {
      const base = id === "school-play" ? QUOTE : forPackage(id);
      expect(bookingErrs({ event_hours: "2" }, base)).toEqual({ event_hours: "event_hours.not_allowed" });
      expect(bookingErrs({ event_hours: "3" }, base)).toEqual({ event_hours: "event_hours.not_allowed" });
      expect(bookingErrs({ event_hours: "" }, base)).toEqual({});
    }
  });

  it("School Plays: any amount is rejected", () => {
    for (const f of ["total_cents", "deposit_cents", "balance_cents"]) {
      expect(bookingErrs({ [f]: "20000" }, QUOTE)).toEqual({ [f]: `${f}.not_allowed` });
      expect(bookingErrs({ [f]: "0" }, QUOTE)[f]).toBeDefined(); // a zero amount is rejected too (invalid, not a valid cents value)
    }
    expect(bookingErrs({ total_cents: "20000", deposit_cents: "4000", balance_cents: "16000" }, QUOTE)).toEqual({
      total_cents: "total_cents.not_allowed",
      deposit_cents: "deposit_cents.not_allowed",
      balance_cents: "balance_cents.not_allowed",
    });
  });

  it("School Plays: the deposit terms are not allowed (there is no deposit)", () => {
    expect(bookingErrs({ terms_accepted: "yes" }, QUOTE)).toEqual({ terms_accepted: "terms_accepted.not_allowed" });
  });

  it("priced packages: amounts and the terms are required, and empty amounts are not a quote request", () => {
    expect(bookingErrs({ total_cents: "", deposit_cents: "", balance_cents: "", terms_accepted: "" }, forPackage("headshots"))).toEqual({
      total_cents: "total_cents.required",
      deposit_cents: "deposit_cents.required",
      balance_cents: "balance_cents.required",
      terms_accepted: "terms_accepted.required",
    });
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

  it("group sizes have no per-package cap any more (the old Family 6-person rule is gone)", () => {
    for (const id of Object.keys(PRICED)) expect(bookingErrs({ adults: "4", children: "3" }, forPackage(id))).toEqual({});
    expect(bookingErrs({ adults: "4", children: "3" }, QUOTE)).toEqual({});
  });

  it("amounts must match the D-007 A1 price list (pricing.ts quote)", () => {
    expect(bookingErrs({ deposit_cents: "14001" })).toEqual({ deposit_cents: "deposit_cents.mismatch" });
    expect(bookingErrs({ balance_cents: "56001" })).toEqual({ balance_cents: "balance_cents.mismatch" });
    // Graduation amounts sent with the Engagement package
    expect(bookingErrs({ total_cents: "55000", deposit_cents: "11000", balance_cents: "44000" })).toEqual({
      total_cents: "total_cents.mismatch",
      deposit_cents: "deposit_cents.mismatch",
      balance_cents: "balance_cents.mismatch",
    });
  });

  it("the old 30% amounts are rejected", () => {
    // Engagement at 30% would be $210.00
    expect(bookingErrs({ deposit_cents: "21000", balance_cents: "49000" })).toEqual({
      deposit_cents: "deposit_cents.mismatch",
      balance_cents: "balance_cents.mismatch",
    });
  });

  it("Standard and Rush headshots are different packages: each must carry its own amounts", () => {
    expect(bookingErrs({ package: "headshots-rush" }, forPackage("headshots"))).toEqual({
      total_cents: "total_cents.mismatch",
      deposit_cents: "deposit_cents.mismatch",
      balance_cents: "balance_cents.mismatch",
    });
    expect(bookingErrs({ package: "headshots" }, forPackage("headshots-rush"))).toEqual({
      total_cents: "total_cents.mismatch",
      deposit_cents: "deposit_cents.mismatch",
      balance_cents: "balance_cents.mismatch",
    });
  });

  it.each(["mini", "portrait", "couples", "event"])("the removed package %s is invalid", (pkg) => {
    expect(bookingErrs({ package: pkg })).toEqual({ package: "package.invalid" });
  });

  it("malformed amounts are reported once, as invalid", () => {
    expect(bookingErrs({ total_cents: "700.00" })).toEqual({ total_cents: "total_cents.invalid" });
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

  it("toFormBody for School Plays sends no amounts, terms or event_hours with a value", () => {
    const r = schema.safeParse(QUOTE);
    expect(r.success).toBe(true);
    if (!r.success) return;
    const body = new URLSearchParams(toFormBody("booking", r.data));
    expect(body.get("package")).toBe("school-play");
    for (const f of ["total_cents", "deposit_cents", "balance_cents", "terms_accepted", "event_hours"]) {
      expect(body.get(f) ?? "", f).toBe("");
    }
  });

  it("bookingSubject carries only the ref, package and date", () => {
    const s = bookingSubject("PB-20261221-K7Q3", "engagement", "2026-12-21");
    expect(s).toBe("Booking request PB-20261221-K7Q3 (engagement, 2026-12-21)");
    expect(bookingErrs({ subject: s })).toEqual({});
    expect(bookingSubject("PB-20261221-K7Q3", "school-play", "2026-12-21")).toBe("Quote request PB-20261221-K7Q3 (school-play, 2026-12-21)");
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
    package: "baby-toddler",
    preferred_date: "2026-12-21",
    location: "wellington",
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

  it.each(["headshots", "headshots-rush", "engagement", "family", "graduation", "adult-birthday", "baby-toddler", "kids-birthday", "real-estate", "school-play"])(
    "accepts the %s package",
    (pkg) => {
      expect(qErrs({ package: pkg })).toEqual({});
    },
  );

  it.each(["mini", "portrait", "couples", "event"])("rejects the removed package %s", (pkg) => {
    expect(qErrs({ package: pkg })).toEqual({ package: "package.invalid" });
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

describe("D-010 reply links (C-8)", () => {
  it("accepts the links the builder makes", () => {
    expect(bookingErrs({})).toEqual({});
  });
  it("requires both links", () => {
    expect(bookingErrs({ reply_accept: "" })).toEqual({ reply_accept: "reply_accept.required" });
    expect(bookingErrs({ reply_decline: "" })).toEqual({ reply_decline: "reply_decline.required" });
  });
  it("rejects a link over 600 characters, and one that is not on our /reply path", () => {
    expect(bookingErrs({ reply_accept: `${VALID.reply_accept}${"a".repeat(600)}` })).toEqual({ reply_accept: "reply_accept.too_long" });
    expect(bookingErrs({ reply_decline: "https://evil.example/reply#v=1" })).toEqual({ reply_decline: "reply_decline.invalid" });
  });
  it("rejects a link that is not the one built from this submission (mismatch)", () => {
    const other = buildReplyLink("accept", { ref: "PB-20261221-K7Q3", email: "attacker@example.com", name: "Test Client" });
    expect(bookingErrs({ reply_accept: other })).toEqual({ reply_accept: "reply_accept.mismatch" });
    expect(bookingErrs({ reply_decline: VALID.reply_accept })).toEqual({ reply_decline: "reply_decline.mismatch" });
  });
  it("builder output stays within 600 characters and never throws, even for long accented names", () => {
    const data = { ref: "PB-20261221-K7Q3", email: "a".repeat(64) + "@example.com", name: "é".repeat(100) };
    for (const action of ["accept", "decline"] as const) {
      const link = buildReplyLink(action, data);
      expect(link.length).toBeLessThanOrEqual(600);
      expect(link.startsWith("https://photobooking-beltram.netlify.app/reply#v=1&a=")).toBe(true);
    }
  });
});
