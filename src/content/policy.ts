// Client-facing price, package and policy wording (D-007). Owner: photography-domain-expert (Dawn).
// Plain TypeScript, no imports, so it compiles in both the DOM and the Node tsconfig.
//
// SOURCE OF TRUTH for amounts is docs/decisions.md D-007 and src/lib/pricing.ts (Penny, cents).
// The dollar strings below are written out by hand for display only. Tess's guard cross-checks
// them against the price table in tests/guards/. Never compute money from these strings.
// TODO(wave 2): if src/lib/pricing.ts exists, Piper may format money from it instead.

export type PackageId = "mini" | "portrait" | "couples" | "family" | "event";

export const PACKAGE_IDS = ["mini", "portrait", "couples", "family", "event"] as const;

export interface PackageCopy {
  readonly id: PackageId;
  readonly name: string;
  /** "30 minutes", "1 hour", "2-hour minimum" */
  readonly length: string;
  /** "10 edited photos"; empty for Event */
  readonly photos: string;
  /** Extra short note under the card title */
  readonly note: string;
  /** Total price line, e.g. "$175" or "$200 per hour" */
  readonly priceLine: string;
  /** Deposit line for the card or summary, e.g. "$52.50 deposit" */
  readonly depositLine: string;
  /** Balance on shoot day, e.g. "$122.50" */
  readonly balanceLine: string;
}

export const PACKAGES: Readonly<Record<PackageId, PackageCopy>> = {
  mini: {
    id: "mini",
    name: "Mini",
    length: "30 minutes",
    photos: "10 edited photos",
    note: "One location, no outfit change. Fits inside the golden window.",
    priceLine: "$175",
    depositLine: "$52.50",
    balanceLine: "$122.50",
  },
  portrait: {
    id: "portrait",
    name: "Portrait",
    length: "1 hour",
    photos: "25 edited photos",
    note: "Headshots, branding or a portrait at golden hour.",
    priceLine: "$300",
    depositLine: "$90.00",
    balanceLine: "$210.00",
  },
  couples: {
    id: "couples",
    name: "Couples",
    length: "1 hour",
    photos: "30 edited photos",
    note: "Engagements and anniversaries. Sunrise is lovely by the ocean.",
    priceLine: "$325",
    depositLine: "$97.50",
    balanceLine: "$227.50",
  },
  family: {
    id: "family",
    name: "Family",
    length: "1 hour, up to 6 people",
    photos: "35 edited photos",
    note: "We plan around bedtimes, heat and short attention spans.",
    priceLine: "$375",
    depositLine: "$112.50",
    balanceLine: "$262.50",
  },
  event: {
    id: "event",
    name: "Event",
    length: "2-hour minimum",
    photos: "",
    note: "The time is set by your event.",
    priceLine: "$200 per hour",
    depositLine: "$60.00 per hour",
    balanceLine: "$140.00 per hour",
  },
} as const;

/** One-line card summary: "1 hour · 25 edited photos · $300". */
export function packageSummaryLine(id: PackageId): string {
  const p = PACKAGES[id];
  const parts: string[] = [p.length];
  if (p.photos) parts.push(p.photos);
  parts.push(p.priceLine);
  return parts.join(" · ");
}

/** Event hours instruction shown before the client leaves for Stripe. Plan: "Choose N hours on the next screen". */
export function eventHoursLine(hours: number): string {
  const n = Math.max(2, Math.floor(hours));
  return `Choose ${n} hours on the next screen.`;
}

/** Event money line from whole-cent amounts passed in by the caller, e.g. "3 hours x $200 = $600.00". */
export function eventSummaryLine(hours: number, totalLabel: string): string {
  const n = Math.max(2, Math.floor(hours));
  return `${n} hours × $200 = ${totalLabel}`;
}

/** Whole cents to "$1,234.50". Display only. Pure, no Intl, so Node and browsers match. */
export function formatCents(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(Math.round(cents));
  const dollars = Math.floor(abs / 100);
  const rest = abs % 100;
  const withCommas = String(dollars).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${sign}$${withCommas}.${rest < 10 ? "0" : ""}${rest}`;
}

export const POLICY = {
  depositPercent: 30,
  rescheduleNoticeHours: 48,
  /** Shown before the Pay button, and again on Deposit received (D-007). */
  full:
    "Your 30% deposit holds your date and is non-refundable. It counts toward your total. " +
    "You can move it to a new date once if you let us know at least 48 hours before your session, " +
    "and it moves for free if bad weather cancels an outdoor shoot. " +
    "The balance is due on the day of your shoot.",
  short:
    "The 30% deposit is non-refundable. You can move it to a new date once with 48 hours' notice, " +
    "and for free if bad weather cancels an outdoor shoot.",
  heading: "Deposit and reschedule policy",
  bullets: [
    "Your deposit is 30% of the session total. It holds your date and counts toward your total.",
    "The deposit is non-refundable.",
    "You can move it to a new date once, if you let us know at least 48 hours before your session starts.",
    "If bad weather cancels an outdoor shoot, your deposit moves to a new date for free. This does not use your one move. Daniella makes the weather call and will share the forecast with you.",
    "If you ask to move with less than 48 hours' notice, ask to move a second time, or miss the session, the deposit is forfeited.",
    "Your balance is due on the day of your shoot.",
  ],
  /** Time zone note for the 48 hours. */
  noticeNote: "The 48 hours are counted from your session start time in Florida (Eastern) time.",
  weatherOutdoorOnly: "Weather moves apply to outdoor shoots.",
  checkboxLabel: "I agree to the deposit terms",
  checkboxError: "Please agree to the deposit terms so we can take you to checkout.",
  // Wording for emails and the deposit-received page when asked how to move.
  howToMove: "To move your date, reply to Daniella's email or call her. Please include your reference.",
} as const;

export const WEATHER_MOVE = {
  badge: "Weather move available",
  // Never an automatic refund or an automatic move. Daniella decides.
  explainer:
    "When the forecast looks stormy, Daniella can move your deposit to a new date for free. She makes the final call and will reply by email.",
  /** Guideline text for the owner and the planner footnote (proposed, owner to confirm). */
  guideline:
    "We suggest a weather move when thunderstorms are forecast, the chance of rain is 60% or more, or the shoot-day score is below 40.",
  indoorEvent: "Weather moves apply to outdoor shoots.",
  /** Numeric thresholds mirrored from the shoot-day-scoring skill; Sol codes the check. */
  thresholds: { rainChancePercent: 60, scoreBelow: 40, stormCodes: [95, 96, 97, 99] },
} as const;

/** Retention period in months (privacy-pii skill; owner default). */
export const RETENTION_MONTHS = 12;

export const PRIVACY = {
  title: "Privacy",
  intro: "Here is what we collect, why, and who sees it, in plain words.",
  sections: [
    {
      heading: "What we collect",
      body:
        "When you book, we ask for your name, email, session details (type, dates, time of day, place, number of people and pets) and, if you choose, your phone number, what the photos are for and a note. We ask only for what helps Daniella plan your shoot. We do not ask for your birth date, ID or home address. You never type card details into this site.",
    },
    {
      heading: "Where it is stored",
      body:
        "Your request is stored with Netlify Forms, our website host. Daniella receives it by email. Only Daniella sees it. Payment is handled by Stripe on its own secure page, so Stripe handles your card and we never see it. Stripe also receives your email and your booking reference.",
    },
    {
      heading: "How long we keep it",
      body:
        "We keep booking requests for 12 months, then delete them. You can ask us to delete your information sooner, and we will do it within a reasonable time.",
    },
    {
      heading: "Sharing",
      body: "We do not sell your information or share it for advertising.",
    },
    {
      heading: "Saved drafts on your device",
      body:
        "If you are offline, we can save your request on your device so it can send later. It is cleared after it sends, and you can clear it yourself at any time.",
    },
    {
      heading: "Weather data",
      body: "Weather data by Open-Meteo.com. Forecasts are fetched without your personal details.",
    },
    {
      heading: "Your account",
      body:
        "You do not need an account to request a session. An account does not hold a date, and it is not a booking. If you create one, we keep your email address and a password that is stored in scrambled form, so even we cannot read it, plus the times you sign in. Your account is stored by Supabase, our sign-in service. If you choose Continue with Google, Google shares your name, email address and profile picture with Supabase, which keeps them with your account. We use only your email address from Google, and we do not show Google's name or picture anywhere. If you add a name on Your profile, we keep it with your account so we can greet you. You can change or remove it at any time on Your profile. The emails that confirm your address and reset your password are sent through an email provider, which sees your email address. TODO(owner): name the email provider and the Supabase region once chosen. Supabase also keeps its own sign-in logs, which include your IP address. We do not link your account to your session requests, and we do not put your account details in your booking. We keep an account for 12 months after you last sign in, then delete it. TODO(owner): confirm the retention period (12 months is proposed). To delete your account sooner, use the Email a deletion request button on your account page, or write to hello@example.com (TODO(owner): confirm the privacy email). Daniella will delete it within 30 days (TODO(owner): confirm the number of days). Deleting an account does not delete session requests you already sent. Tell us if you want those deleted too.",
    },
    {
      heading: "Questions or deletion",
      body: "Reply to any email from Daniella and include your booking reference.",
    },
  ],
  consentLabel: "I have read the privacy notice and agree that Daniella may use my details to plan my session.",
  consentError: "Please tick the box so Daniella can use your details to reply.",
  linkText: "Read the privacy notice",
  attributionLinkText: "Weather data by Open-Meteo.com",
} as const;
