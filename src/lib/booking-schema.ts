/**
 * Booking (C-1) and Stage 2 questionnaire schemas for Netlify Forms (D-002). Owner: software-architect.
 *
 * The schemas validate the WIRE shape: every value is the string that is POSTed to "/" urlencoded.
 * Wizard state, offline drafts and the POST body all use this one shape, so there is nothing to convert.
 *
 * Messages are stable keys, `<field>.<rule>`, not client wording. The UI maps them to text from
 * src/content/copy.ts. Rules: required, invalid, too_long, out_of_range, not_allowed,
 * same_as_preferred, family_max_people, mismatch.
 *
 * Client validation is for UX only. Netlify stores whatever it receives, so readers treat submissions
 * as untrusted data. Pure: no DOM, no fetch, no env.
 */
import { z } from "zod";
import { BOOKING_REF_PATTERN } from "./booking-ref";
import {
  BOOKING_FIELDS,
  BOOKING_FORM_NAME,
  BOOKING_MAX_YEARS_AHEAD,
  CONTACT_METHODS,
  FAMILY_MAX_PEOPLE,
  INDOOR_OUTDOOR,
  NOTES_MAX_LENGTH,
  QUESTIONNAIRE_FIELDS,
  QUESTIONNAIRE_TEXT_MAX_LENGTH,
  TIME_OF_DAY,
  YES_NO,
  type BookingField,
  type FormName,
  type QuestionnaireField,
} from "./contracts";
import { addDays, isValidYmd, todayInFlorida } from "./golden-hour";
import { LOCATION_IDS } from "./locations";
import { EVENT_MAX_HOURS, EVENT_MIN_HOURS, PACKAGE_IDS, isPackageId, isValidEventHours, quote, type PackageId } from "./pricing";

export { BOOKING_FIELDS, QUESTIONNAIRE_FIELDS };
export type { BookingField, QuestionnaireField };

/* ------------------------------------------------------------------ */
/* Booking dates (Florida time)                                         */
/* ------------------------------------------------------------------ */

/** Same month and day `years` later. Feb 29 becomes Feb 28 in a non-leap year. `ymd` must be a valid date. */
export function addYears(ymd: string, years: number): string {
  const year = String(Number(ymd.slice(0, 4)) + years).padStart(4, "0");
  const candidate = `${year}${ymd.slice(4)}`;
  return isValidYmd(candidate) ? candidate : `${year}-02-28`;
}

/**
 * Booking dates run from tomorrow to one year from today, both in Florida time (never the device's
 * zone or UTC). Use the same values for `<input type="date">` min and max.
 */
export function bookingDateBounds(now: Date = new Date()): { min: string; max: string } {
  const today = todayInFlorida(now);
  return { min: addDays(today, 1), max: addYears(today, BOOKING_MAX_YEARS_AHEAD) };
}

/* ------------------------------------------------------------------ */
/* Field rules                                                          */
/* ------------------------------------------------------------------ */

/** C0 controls and DEL. Single-line fields reject all of them. */
const CONTROL_SINGLE_LINE = /[\u0000-\u001f\u007f]/;
/** Multi-line fields allow tab, LF and CR only. */
const CONTROL_MULTI_LINE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;
const UINT = /^(0|[1-9]\d*)$/;
const CENTS = /^[1-9]\d{0,7}$/;
/** WHATWG `type="email"` pattern, plus at least one dot in the domain. */
const EMAIL =
  /^[A-Za-z0-9.!#$%&'*+\/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;
/** Digits with spaces, dots, dashes and parentheses, optional leading "+": "(305) 555-0123", "+1 305 555 0123". */
const PHONE = /^\+?[0-9(][0-9 ().-]{5,23}[0-9]$/;

/** Returns the failed rule name, or null when the value is fine. */
type Rule = (value: string) => string | null;

/** A string field whose failures produce exactly one issue, `<name>.<rule>`. */
function field(name: string, rule: Rule) {
  return z
    .string({ error: (iss) => (iss.input === undefined ? `${name}.required` : `${name}.invalid`) })
    .superRefine((value, ctx) => {
      const failed = rule(value);
      if (failed !== null) ctx.addIssue({ code: "custom", message: `${name}.${failed}`, input: value });
    });
}

const enumOf = <const T extends readonly [string, ...string[]]>(name: string, values: T) =>
  z.enum(values, {
    error: (iss) => (iss.input === undefined || iss.input === "" ? `${name}.required` : `${name}.invalid`),
  });

const blank = (v: string): boolean => v.trim() === "";

function text(opts: { required: boolean; max: number; multiline?: boolean }): Rule {
  const control = opts.multiline ? CONTROL_MULTI_LINE : CONTROL_SINGLE_LINE;
  return (v) => {
    if (blank(v)) return opts.required ? "required" : null;
    if (v.length > opts.max) return "too_long";
    return control.test(v) ? "invalid" : null;
  };
}

function pattern(re: RegExp): Rule {
  return (v) => (v === "" ? "required" : re.test(v) ? null : "invalid");
}

function optionalOneOf(values: readonly string[]): Rule {
  return (v) => (v === "" || values.includes(v) ? null : "invalid");
}

function intInRange(min: number, max: number, required = true): Rule {
  return (v) => {
    if (v === "") return required ? "required" : null;
    if (!UINT.test(v)) return "invalid";
    const n = Number(v);
    return n >= min && n <= max ? null : "out_of_range";
  };
}

/** A checkbox that must be ticked, sent as "yes". */
const ticked: Rule = (v) => (v === "yes" ? null : v === "" ? "required" : "invalid");

function bookingDate(now: () => Date, required: boolean): Rule {
  return (v) => {
    if (v === "") return required ? "required" : null;
    if (!isValidYmd(v)) return "invalid";
    const { min, max } = bookingDateBounds(now());
    return v >= min && v <= max ? null : "out_of_range";
  };
}

const anyDate =
  (required: boolean): Rule =>
  (v) => {
    if (v === "") return required ? "required" : null;
    return isValidYmd(v) ? null : "invalid";
  };

const email: Rule = (v) => {
  if (blank(v)) return "required";
  return v.length <= 254 && EMAIL.test(v) ? null : "invalid";
};

const phone: Rule = (v) => {
  if (v === "") return null;
  if (!PHONE.test(v)) return "invalid";
  const digits = v.replace(/\D/g, "").length;
  return digits >= 7 && digits <= 15 ? null : "invalid";
};

/** The integer score the client saw ("0"…"100"), or "none" when no forecast was shown. */
const scoreShown: Rule = (v) => {
  if (v === "") return "required";
  if (v === "none") return null;
  return intInRange(0, 100)(v) === null ? null : "invalid";
};

/** Reads a string property from a value that may be only partly valid (the cross-field checks always run). */
function prop(obj: unknown, key: string): string {
  if (typeof obj !== "object" || obj === null) return "";
  const v = (obj as Record<string, unknown>)[key];
  return typeof v === "string" ? v : "";
}

const isPlainObject = (p: { value: unknown }): boolean =>
  typeof p.value === "object" && p.value !== null && !Array.isArray(p.value);

/* ------------------------------------------------------------------ */
/* Booking (C-1)                                                        */
/* ------------------------------------------------------------------ */

/** Build the booking schema. `now` is injectable for tests and is read at parse time, so a saved draft is re-checked. */
export function makeBookingSchema(now: () => Date = () => new Date()) {
  return z
    .strictObject({
      "bot-field": z.literal("", { error: "bot-field.invalid" }).default(""),
      subject: field("subject", text({ required: true, max: 200 })),
      booking_ref: field("booking_ref", pattern(BOOKING_REF_PATTERN)),
      package: enumOf("package", PACKAGE_IDS),
      /** Event only: "2"…"8". Absent or "" for the other packages */
      event_hours: field("event_hours", intInRange(EVENT_MIN_HOURS, EVENT_MAX_HOURS, false)).optional(),
      total_cents: field("total_cents", pattern(CENTS)),
      deposit_cents: field("deposit_cents", pattern(CENTS)),
      balance_cents: field("balance_cents", pattern(CENTS)),
      terms_accepted: field("terms_accepted", ticked),
      preferred_date: field("preferred_date", bookingDate(now, true)),
      backup_date: field("backup_date", bookingDate(now, false)).optional(),
      time_of_day: enumOf("time_of_day", TIME_OF_DAY),
      location: enumOf("location", LOCATION_IDS),
      adults: field("adults", intInRange(1, 99)),
      children: field("children", intInRange(0, 99)),
      pets: enumOf("pets", YES_NO),
      name: field("name", text({ required: true, max: 100 })),
      name_pronunciation: field("name_pronunciation", text({ required: false, max: 100 })).optional(),
      email: field("email", email),
      phone: field("phone", phone).optional(),
      contact_method: enumOf("contact_method", CONTACT_METHODS),
      purpose: field("purpose", text({ required: false, max: 200 })).optional(),
      /** A "specific" start time goes first: "Preferred time: 5:30 PM." (C-1 unchanged) */
      notes: field("notes", text({ required: false, max: NOTES_MAX_LENGTH, multiline: true })).optional(),
      consent: field("consent", ticked),
      forecast_score_shown: field("forecast_score_shown", scoreShown),
    })
    .superRefine(
      (b, ctx) => {
        const add = (path: BookingField, rule: string): void =>
          ctx.addIssue({ code: "custom", path: [path], message: `${path}.${rule}`, input: prop(b, path) });

        const pkg = prop(b, "package");
        const hoursText = prop(b, "event_hours");
        if (pkg === "event" && hoursText === "") add("event_hours", "required");
        if (pkg !== "event" && pkg !== "" && hoursText !== "") add("event_hours", "not_allowed");

        const preferred = prop(b, "preferred_date");
        if (preferred !== "" && prop(b, "backup_date") === preferred) add("backup_date", "same_as_preferred");

        const method = prop(b, "contact_method");
        if ((method === "phone" || method === "text") && prop(b, "phone") === "") add("phone", "required");

        const adults = prop(b, "adults");
        const children = prop(b, "children");
        if (pkg === "family" && UINT.test(adults) && UINT.test(children)) {
          if (Number(adults) + Number(children) > FAMILY_MAX_PEOPLE) add("adults", "family_max_people");
        }

        // The amounts must be the D-007 price list's, computed by pricing.ts (no second copy here).
        const hours = UINT.test(hoursText) ? Number(hoursText) : undefined;
        if (isPackageId(pkg) && (pkg !== "event" || isValidEventHours(hours))) {
          const q = quote(pkg, hours);
          if (prop(b, "total_cents") !== String(q.totalCents)) add("total_cents", "mismatch");
          if (prop(b, "deposit_cents") !== String(q.depositCents)) add("deposit_cents", "mismatch");
          if (prop(b, "balance_cents") !== String(q.balanceCents)) add("balance_cents", "mismatch");
        }
      },
      { when: isPlainObject },
    );
}

export const bookingSchema = makeBookingSchema();
export type BookingInput = z.input<typeof bookingSchema>;
export type Booking = z.output<typeof bookingSchema>;

/** Subject of Daniella's email notification. No personal data: only the ref, package and date. */
export function bookingSubject(bookingRef: string, pkg: PackageId, preferredDate: string): string {
  return `Booking request ${bookingRef} (${pkg}, ${preferredDate})`;
}

/* ------------------------------------------------------------------ */
/* Stage 2 questionnaire                                                 */
/* ------------------------------------------------------------------ */

const longText = (name: QuestionnaireField) =>
  field(name, text({ required: false, max: QUESTIONNAIRE_TEXT_MAX_LENGTH, multiline: true })).optional();

export const questionnaireSchema = z.strictObject({
  "bot-field": z.literal("", { error: "bot-field.invalid" }).default(""),
  subject: field("subject", text({ required: true, max: 200 })),
  booking_ref: field("booking_ref", pattern(BOOKING_REF_PATTERN)),
  package: enumOf("package", PACKAGE_IDS),
  preferred_date: field("preferred_date", anyDate(true)),
  location: enumOf("location", LOCATION_IDS),
  /** First names, how to say them, children's ages. No dates of birth */
  people: longText("people"),
  must_have_shots: longText("must_have_shots"),
  avoid: longText("avoid"),
  wardrobe: longText("wardrobe"),
  /** Practical needs only (walking, seating, breaks, nap or feeding times). No medical details */
  comfort_needs: longText("comfort_needs"),
  indoor_outdoor: field("indoor_outdoor", optionalOneOf(INDOOR_OUTDOOR)).optional(),
  /** Events: start and end, key moments */
  event_timeline: longText("event_timeline"),
  /** e.g. a card print deadline */
  deadline: field("deadline", anyDate(false)).optional(),
  notes: field("notes", text({ required: false, max: NOTES_MAX_LENGTH, multiline: true })).optional(),
  consent: field("consent", ticked),
});
export type QuestionnaireInput = z.input<typeof questionnaireSchema>;
export type Questionnaire = z.output<typeof questionnaireSchema>;

export function questionnaireSubject(bookingRef: string): string {
  return `Questionnaire ${bookingRef}`;
}

/* ------------------------------------------------------------------ */
/* Wire helpers                                                         */
/* ------------------------------------------------------------------ */

/**
 * urlencoded body for `fetch("/", { method: "POST", headers: { "Content-Type":
 * "application/x-www-form-urlencoded" }, body })`. `form-name` comes first, then the fields in
 * contract order. `bot-field` is always sent empty. Other empty or missing values are left out.
 * Pass only data that has already passed the matching schema.
 */
export function toFormBody(formName: FormName, data: Readonly<Record<string, string | undefined>>): string {
  const fields: readonly string[] = formName === BOOKING_FORM_NAME ? BOOKING_FIELDS : QUESTIONNAIRE_FIELDS;
  const body = new URLSearchParams([["form-name", formName]]);
  for (const name of fields) {
    if (name === "bot-field") {
      body.append(name, "");
      continue;
    }
    const value = data[name];
    if (value !== undefined && value !== "") body.append(name, value);
  }
  return body.toString();
}

/** First message key per field, for inline errors and the error summary. Issues without a field go under "_form". */
export function issuesByField(error: {
  issues: ReadonlyArray<{ path: ReadonlyArray<PropertyKey>; message: string }>;
}): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const head = issue.path[0];
    const key = typeof head === "string" ? head : "_form";
    if (!(key in out)) out[key] = issue.message;
  }
  return out;
}
