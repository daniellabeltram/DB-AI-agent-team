// Wizard state, wire values and per-step validation. No DOM. State lives in sessionStorage until the
// request is sent (SC 3.3.7): a reload or the Back button never loses an answer.
import { COPY } from "../content/copy";
import { POLICY } from "../content/policy";
import { bookingDateBounds, bookingSubject, issuesByField, makeBookingSchema } from "../lib/booking-schema";
import { getOrCreateBookingRef } from "../lib/booking-ref";
import { PACKAGE_IDS, isPackageId, isPricedPackageId, isQuotePackageId, quote, type PackageId, type Quote } from "../lib/pricing";
import { buildReplyLink } from "../reply/link";
import { isLocationId } from "../lib/locations";
import { isValidYmd } from "../lib/golden-hour";
import { clockFromTimeInput, dateLabelLong, UI } from "./ui-text";

export const STATE_KEY = "pb-wizard";
export const TOTAL_STEPS = 5;

export interface WizardState {
  step: number;
  package: string;
  preferred_date: string;
  backup_date: string;
  time_of_day: string;
  /** "17:30" from the time input; goes into notes as "Preferred time: 5:30 PM." */
  specific_time: string;
  location: string;
  adults: string;
  children: string;
  pets: string;
  name: string;
  name_pronunciation: string;
  email: string;
  phone: string;
  contact_method: string;
  purpose: string;
  notes: string;
  consent: string;
  terms_accepted: string;
  booking_ref: string;
  forecast_score_shown: string;
}

export function defaultState(): WizardState {
  return {
    step: 1,
    package: "",
    preferred_date: "",
    backup_date: "",
    time_of_day: "",
    specific_time: "",
    location: "",
    adults: "2",
    children: "0",
    pets: "no",
    name: "",
    name_pronunciation: "",
    email: "",
    phone: "",
    contact_method: "email",
    purpose: "",
    notes: "",
    consent: "",
    terms_accepted: "",
    booking_ref: "",
    forecast_score_shown: "none",
  };
}

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

function defaultStore(): Store | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

export function loadState(store: Store | null = defaultStore()): WizardState {
  const base = defaultState();
  try {
    const raw = store?.getItem(STATE_KEY);
    if (!raw) return base;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return base;
    for (const key of Object.keys(base) as Array<keyof WizardState>) {
      const v = (parsed as Record<string, unknown>)[key];
      if (key === "step") {
        if (typeof v === "number" && v >= 1 && v <= TOTAL_STEPS) base.step = v;
      } else if (typeof v === "string") {
        base[key] = v as never;
      }
    }
  } catch {
    return defaultState();
  }
  return base;
}

export function saveState(state: WizardState, store: Store | null = defaultStore()): void {
  try {
    store?.setItem(STATE_KEY, JSON.stringify(state));
  } catch {
    // Storage may be full or blocked. The wizard still works for this page view.
  }
}

export function clearState(store: Store | null = defaultStore()): void {
  try {
    store?.removeItem(STATE_KEY);
  } catch {
    // Nothing to do.
  }
}

/** Prefill from /book?package=&location=&date= . A value that is out of range is dropped silently (D11). */
export function applyQuery(state: WizardState, query: URLSearchParams, now: Date = new Date()): WizardState {
  const next = { ...state };
  const pkg = query.get("package");
  if (isPackageId(pkg)) next.package = pkg;
  const loc = query.get("location");
  if (isLocationId(loc)) next.location = loc;
  const date = query.get("date");
  if (date && isValidYmd(date)) {
    const { min, max } = bookingDateBounds(now);
    if (date >= min && date <= max) next.preferred_date = date;
  }
  return next;
}

/** Every session starts on "evening" (golden hour). The package is kept in the signature for callers that reset it on a change. */
export function defaultTimeOfDay(_pkg: string): string {
  return "evening";
}

export function packageOf(state: WizardState): PackageId | null {
  return isPackageId(state.package) ? state.package : null;
}

/** True when the chosen package is a quote request (School Plays): no price, no deposit, no Stripe. */
export function isQuoteRequest(state: WizardState): boolean {
  return isQuotePackageId(state.package);
}

/** Total, deposit and balance in cents, or null when no priced package is chosen (none yet, or School Plays). */
export function quoteFor(state: WizardState): Quote | null {
  const pkg = state.package;
  return isPricedPackageId(pkg) ? quote(pkg) : null;
}

/** The booking ref is made once and stays the same even if the date changes later (ruling 3). */
export function ensureBookingRef(state: WizardState, now: Date = new Date()): string {
  if (state.booking_ref) return state.booking_ref;
  const date = isValidYmd(state.preferred_date) ? state.preferred_date : bookingDateBounds(now).min;
  state.booking_ref = getOrCreateBookingRef(date);
  return state.booking_ref;
}

export function notesWithTime(state: WizardState): string {
  if (state.time_of_day === "specific" && state.specific_time) {
    const prefix = `Preferred time: ${clockFromTimeInput(state.specific_time)}.`;
    return state.notes.trim() ? `${prefix} ${state.notes}` : prefix;
  }
  return state.notes;
}

/** Wire values, exactly what is POSTed. Pass the result to the schema, then to toFormBody. */
export function wireValues(state: WizardState): Record<string, string> {
  const pkg = packageOf(state);
  const q = quoteFor(state);
  const quoteOnly = isQuotePackageId(state.package);
  const out: Record<string, string> = {
    "bot-field": "",
    subject: pkg && state.booking_ref ? bookingSubject(state.booking_ref, pkg, state.preferred_date) : "",
    booking_ref: state.booking_ref,
    package: state.package,
    event_hours: "", // retired with the Event package: always blank (PC-2)
    total_cents: q ? String(q.totalCents) : "",
    deposit_cents: q ? String(q.depositCents) : "",
    balance_cents: q ? String(q.balanceCents) : "",
    // A quote request has no deposit terms, so a tick left over from an earlier choice is never sent.
    terms_accepted: quoteOnly ? "" : state.terms_accepted,
    preferred_date: state.preferred_date,
    backup_date: state.backup_date,
    time_of_day: state.time_of_day,
    location: state.location,
    adults: state.adults,
    children: state.children,
    pets: state.pets,
    name: state.name.trim(),
    name_pronunciation: state.name_pronunciation.trim(),
    email: state.email.trim(),
    phone: state.phone.trim(),
    contact_method: state.contact_method,
    purpose: state.purpose.trim(),
    notes: notesWithTime(state),
    consent: state.consent,
    forecast_score_shown: state.forecast_score_shown || "none",
  };
  // D-010: the Accept and Decline links for Daniella's notification (C-8). Same builder as the schema's `mismatch` check.
  const reply = { ref: state.booking_ref, email: out["email"] ?? "", name: out["name"] ?? "" };
  out["reply_accept"] = buildReplyLink("accept", reply);
  out["reply_decline"] = buildReplyLink("decline", reply);
  return out;
}

/** Which fields each step owns (C-1 names). Step 5 owns the terms box. */
export const STEP_FIELDS: Readonly<Record<number, readonly string[]>> = {
  1: ["package"],
  2: ["preferred_date", "backup_date", "time_of_day", "specific_time"],
  3: ["location"],
  4: ["adults", "children", "pets", "name", "name_pronunciation", "email", "phone", "contact_method", "purpose", "notes", "consent"],
  5: ["terms_accepted"],
};

export function stepOfField(field: string): number {
  for (const [step, fields] of Object.entries(STEP_FIELDS)) if (fields.includes(field)) return Number(step);
  return 5;
}

export interface ValidationContext {
  now?: Date;
}

/**
 * Validate with the shared Zod schema and keep the errors for `fields`. Returns field -> stable key.
 * Pass the steps you want checked. For Pay, pass all five.
 */
export function validateSteps(state: WizardState, steps: readonly number[], ctx: ValidationContext = {}): Record<string, string> {
  const work = { ...state };
  ensureBookingRef(work, ctx.now);
  const now = ctx.now ?? new Date();
  const schema = makeBookingSchema(() => now);
  const wire = wireValues(work);
  const errors: Record<string, string> = {};
  const parsed = schema.safeParse(wire);
  const wanted = new Set(steps.flatMap((s) => STEP_FIELDS[s] ?? []));
  if (!parsed.success) {
    for (const [field, key] of Object.entries(issuesByField(parsed.error))) {
      if (wanted.has(field)) errors[field] = key;
    }
  }
  if (wanted.has("specific_time") && state.time_of_day === "specific" && !state.specific_time) errors["specific_time"] = "specific_time.required";
  // Notes are checked on the text the client typed plus the time prefix, the same string that is sent.
  return errors;
}

export function errorText(key: string, now: Date = new Date()): string {
  const { min, max } = bookingDateBounds(now);
  const range = UI.dateRange(dateLabelLong(min), dateLabelLong(max));
  switch (key) {
    case "package.required":
    case "package.invalid":
      return UI.chooseSessionError;
    case "preferred_date.required":
      return UI.dateRequired;
    case "preferred_date.invalid":
    case "preferred_date.out_of_range":
    case "backup_date.invalid":
    case "backup_date.out_of_range":
      return range;
    case "backup_date.same_as_preferred":
      return UI.backupDifferent;
    case "time_of_day.required":
    case "time_of_day.invalid":
      return COPY.wizard.steps.when.timeError;
    case "specific_time.required":
      return UI.startTimeRequired;
    case "location.required":
    case "location.invalid":
      return UI.locationRequired;
    case "adults.required":
    case "adults.invalid":
    case "adults.out_of_range":
      return COPY.wizard.steps.details.errors.adults;
    case "children.required":
    case "children.invalid":
    case "children.out_of_range":
      return "Please enter a number of children from 0 to 99.";
    case "name.required":
      return UI.nameRequired;
    case "name.too_long":
    case "name.invalid":
      return "Please shorten your name to 100 characters, without line breaks.";
    case "name_pronunciation.too_long":
    case "name_pronunciation.invalid":
      return "Please shorten this to 100 characters, without line breaks.";
    case "email.required":
      return UI.emailRequired;
    case "email.invalid":
      return UI.emailInvalid;
    case "phone.required":
      return UI.phoneRequiredForMethod;
    case "phone.invalid":
      return UI.phoneInvalid;
    case "purpose.too_long":
    case "purpose.invalid":
      return "Please shorten this to 200 characters, without line breaks.";
    case "notes.too_long":
    case "notes.invalid":
      return UI.notesTooLong;
    case "consent.required":
    case "consent.invalid":
      return UI.consentRequired;
    case "terms_accepted.required":
    case "terms_accepted.invalid":
      return UI.review.termsRequired;
    default:
      return COPY.wizard.steps.review.errors.fixFields;
  }
}

/** The rule text shown before the Pay button (POLICY.short). */
export const POLICY_TEXT = POLICY.short;
export const ALL_PACKAGE_IDS = PACKAGE_IDS;
