// Client-facing price, package and policy wording (D-007). Owner: photography-domain-expert (Dawn).
// Plain TypeScript, no imports, so it compiles in both the DOM and the Node tsconfig.
//
// SOURCE OF TRUTH for amounts is docs/decisions.md D-007 and src/lib/pricing.ts (Penny, cents).
// The dollar strings below are written out by hand for display only. Tess's guard cross-checks
// them against the price table in tests/guards/. Never compute money from these strings.
// TODO(wave 2): if src/lib/pricing.ts exists, Piper may format money from it instead.

// Price list of 2026-12 (amends D-007; owner's own site, relayed 2026-12-03). No photo counts anywhere.

export type PackageId =
  | "headshots"
  | "headshots-rush"
  | "engagement"
  | "family"
  | "graduation"
  | "adult-birthday"
  | "baby-toddler"
  | "kids-birthday"
  | "real-estate"
  | "school-play";

/** Display order (PC-1). The wire value of `package` and the /book?package= value. */
export const PACKAGE_IDS = [
  "headshots",
  "headshots-rush",
  "engagement",
  "family",
  "graduation",
  "adult-birthday",
  "baby-toddler",
  "kids-birthday",
  "real-estate",
  "school-play",
] as const satisfies readonly PackageId[];

/** The nine cards on the home list and wizard step 1. Rush is a choice inside Headshots, not its own card. */
export const PACKAGE_CARD_IDS = [
  "headshots",
  "engagement",
  "family",
  "graduation",
  "adult-birthday",
  "baby-toddler",
  "kids-birthday",
  "real-estate",
  "school-play",
] as const satisfies readonly PackageId[];

/** Where the shoot happens. Decides whether the free weather move can apply (see weatherMoveApplies). */
export type PackageSetting = "indoor" | "outdoor" | "either";

export interface PackageCopy {
  readonly id: PackageId;
  /** Client-facing name, e.g. "Professional Headshots". */
  readonly name: string;
  /** "1 hour", "2 hours" */
  readonly length: string;
  /** Session length in whole hours, for sorting and the accessible name. Not used for money. */
  readonly lengthHours: number;
  /** indoor, outdoor or either (PC-5). */
  readonly setting: PackageSetting;
  /** Soft guidance on how many people fit in the plan; null = no cap. NOT a hard block (owner default, unconfirmed). */
  readonly guestCap: number | null;
  /** Short note under the card title: light and location advice. No photo counts. */
  readonly note: string;
  /** Total price line, e.g. "$200". For School Plays: "Price depends on your package". */
  readonly priceLine: string;
  /** Deposit (20%), e.g. "$40.00". Empty string for a quote-only session. */
  readonly depositLine: string;
  /** Balance on shoot day, e.g. "$160.00". Empty string for a quote-only session. */
  readonly balanceLine: string;
  /** true = no online deposit; the wizard sends a quote request (PC-3). */
  readonly quoteOnly: boolean;
  /** Label for the card button and the wizard's final button. */
  readonly cta: string;
}

const PAY_CTA = "Choose this session";
const QUOTE_CTA = "Request a quote";

export const PACKAGES: Readonly<Record<PackageId, PackageCopy>> = {
  headshots: {
    id: "headshots",
    name: "Professional Headshots",
    length: "1 hour",
    lengthHours: 1,
    setting: "either",
    guestCap: 1,
    note: "Soft, even light is best: open shade outdoors, or a bright window indoors. Bring two or three outfits.",
    priceLine: "$200",
    depositLine: "$40.00",
    balanceLine: "$160.00",
    quoteOnly: false,
    cta: PAY_CTA,
  },
  "headshots-rush": {
    id: "headshots-rush",
    name: "Professional Headshots, rush",
    length: "1 hour",
    lengthHours: 1,
    setting: "either",
    guestCap: 1,
    note: "The same 1-hour session, finished faster. Daniella will confirm your delivery date when she confirms your session.",
    priceLine: "$250",
    depositLine: "$50.00",
    balanceLine: "$200.00",
    quoteOnly: false,
    cta: PAY_CTA,
  },
  engagement: {
    id: "engagement",
    name: "Engagement Photoshoot",
    length: "2 hours",
    lengthHours: 2,
    setting: "outdoor",
    guestCap: 4,
    note: "Golden hour is the favorite. By the ocean, sunrise is the one with the sun over the water.",
    priceLine: "$700",
    depositLine: "$140.00",
    balanceLine: "$560.00",
    quoteOnly: false,
    cta: PAY_CTA,
  },
  family: {
    id: "family",
    name: "Family Photos",
    length: "2 hours",
    lengthHours: 2,
    setting: "either",
    guestCap: 10,
    note: "Relaxed and natural, with time for everyone to warm up. Golden hour outdoors is the favorite. Coordinate colors rather than matching outfits.",
    priceLine: "$450",
    depositLine: "$90.00",
    balanceLine: "$360.00",
    quoteOnly: false,
    cta: PAY_CTA,
  },
  graduation: {
    id: "graduation",
    name: "Graduation",
    length: "2 hours",
    lengthHours: 2,
    setting: "outdoor",
    guestCap: 8,
    note: "Bring your cap and gown. Morning or late-day light is kinder than midday sun. Campuses and parks may ask for a permit.",
    priceLine: "$550",
    depositLine: "$110.00",
    balanceLine: "$440.00",
    quoteOnly: false,
    cta: PAY_CTA,
  },
  "adult-birthday": {
    id: "adult-birthday",
    name: "Adult Birthday Parties",
    length: "4 hours",
    lengthHours: 4,
    setting: "either",
    guestCap: 40,
    note: "Your party sets the time. Tell us if it is indoors or outdoors, and we plan the light and the key moments around it.",
    priceLine: "$750",
    depositLine: "$150.00",
    balanceLine: "$600.00",
    quoteOnly: false,
    cta: PAY_CTA,
  },
  "baby-toddler": {
    id: "baby-toddler",
    name: "Baby / Toddler Photography",
    length: "2 hours",
    lengthHours: 2,
    setting: "either",
    guestCap: 6,
    note: "Slow and relaxed, on your little one's schedule. Soft window light at home, or morning light outdoors.",
    priceLine: "$350",
    depositLine: "$70.00",
    balanceLine: "$280.00",
    quoteOnly: false,
    cta: PAY_CTA,
  },
  "kids-birthday": {
    id: "kids-birthday",
    name: "Kids Birthday Parties",
    length: "3 hours",
    lengthHours: 3,
    setting: "either",
    guestCap: 25,
    note: "We plan around cake time and short attention spans. Outdoors in Florida, mornings and shade are easiest on little ones.",
    priceLine: "$500",
    depositLine: "$100.00",
    balanceLine: "$400.00",
    quoteOnly: false,
    cta: PAY_CTA,
  },
  "real-estate": {
    id: "real-estate",
    name: "Residential Real Estate",
    length: "2 hours",
    lengthHours: 2,
    setting: "indoor",
    guestCap: null,
    note: "Best on a bright day with the lights on and the blinds open. Daniella will ask how she gets in.",
    priceLine: "$250",
    depositLine: "$50.00",
    balanceLine: "$200.00",
    quoteOnly: false,
    cta: PAY_CTA,
  },
  "school-play": {
    id: "school-play",
    name: "School Plays",
    length: "2 hours",
    lengthHours: 2,
    setting: "indoor",
    guestCap: null,
    note: "Priced to fit your show. Send the details and Daniella will reply with a quote. You pay nothing online.",
    priceLine: "Price depends on your package",
    depositLine: "",
    balanceLine: "",
    quoteOnly: true,
    cta: QUOTE_CTA,
  },
} as const;

/** One-line card summary: "1 hour · $200" or, for a quote request, "2 hours · Price depends on your package". */
export function packageSummaryLine(id: PackageId): string {
  const p = PACKAGES[id];
  return [p.length, p.priceLine].join(" · ");
}

/**
 * Does the free weather move apply? Outdoor: yes. Indoor: no. "Either": it depends on the questionnaire's
 * indoor_outdoor answer ("outdoor" or "both" = yes; "indoor" or no answer yet = no). Daniella still makes the call.
 */
export function weatherMoveApplies(setting: PackageSetting, answer?: "outdoor" | "indoor" | "both" | ""): boolean {
  if (setting === "outdoor") return true;
  if (setting === "indoor") return false;
  return answer === "outdoor" || answer === "both";
}

/**
 * Stage 2 questionnaire branches: which optional questions each session sees, and a label that fits it.
 * Field names never change (D-002 stable contract); a hidden question is simply sent empty.
 * "notes", "booking_ref", "package", "preferred_date", "location" and "consent" are always shown.
 * No package chosen yet = every question with its default label (from ui-text.ts).
 */
export type BranchField = "people" | "must_have_shots" | "avoid" | "wardrobe" | "comfort_needs" | "indoor_outdoor" | "event_timeline" | "deadline";

export interface QuestionnaireBranch {
  readonly show: readonly BranchField[];
  /** Label overrides; a field not listed keeps its default label. */
  readonly labels: Readonly<Partial<Record<BranchField, string>>>;
}

export const QUESTIONNAIRE_BRANCHES: Readonly<Record<PackageId, QuestionnaireBranch>> = {
  headshots: {
    show: ["must_have_shots", "avoid", "wardrobe", "indoor_outdoor", "deadline"],
    labels: {
      must_have_shots: "Where will your photos be used? (LinkedIn, website, company page)",
      wardrobe: "Outfits you plan to bring",
      deadline: "Is there a date you need your photos by?",
    },
  },
  "headshots-rush": {
    show: ["must_have_shots", "avoid", "wardrobe", "indoor_outdoor", "deadline"],
    labels: {
      must_have_shots: "Where will your photos be used? (LinkedIn, website, company page)",
      wardrobe: "Outfits you plan to bring",
      deadline: "What date do you need your photos by?",
    },
  },
  engagement: {
    show: ["people", "must_have_shots", "avoid", "wardrobe", "comfort_needs", "indoor_outdoor", "deadline"],
    labels: {
      people: "Your names, how to say them, and anyone else joining (pets are welcome)",
      deadline: "Is there a save-the-date or print deadline?",
    },
  },
  family: {
    show: ["people", "must_have_shots", "avoid", "wardrobe", "comfort_needs", "indoor_outdoor"],
    labels: {
      people: "First names of everyone in the photos and how to say them (pets are welcome)",
      comfort_needs: "Nap times, little ones' needs, or anything that helps your family feel at ease",
    },
  },
  graduation: {
    show: ["people", "must_have_shots", "avoid", "wardrobe", "comfort_needs", "indoor_outdoor", "event_timeline", "deadline"],
    labels: {
      people: "The graduate's name, how to say it, and anyone joining",
      wardrobe: "Cap and gown, plus any outfit changes",
      event_timeline: "Ceremony or party times we should plan around",
      deadline: "Is there an announcement or print deadline?",
    },
  },
  "adult-birthday": {
    show: ["people", "must_have_shots", "avoid", "comfort_needs", "indoor_outdoor", "event_timeline"],
    labels: {
      people: "The guest of honor and key guests (VIPs): first names and how to say them",
      must_have_shots: "Moments and people you must have",
      event_timeline: "Party timeline: arrival, cake, toasts, activities",
    },
  },
  "baby-toddler": {
    show: ["people", "must_have_shots", "avoid", "wardrobe", "comfort_needs", "indoor_outdoor"],
    labels: {
      people: "Your little one's first name and age, and anyone else in the photos",
      comfort_needs: "Nap times, feeding times and anything that helps your little one feel at ease",
    },
  },
  "kids-birthday": {
    show: ["people", "must_have_shots", "avoid", "comfort_needs", "indoor_outdoor", "event_timeline"],
    labels: {
      people: "The birthday child's first name and age, and key guests",
      comfort_needs: "Cake time, nap times, or a quiet space that helps",
      event_timeline: "Party timeline: arrival, games, cake",
    },
  },
  "real-estate": {
    show: ["must_have_shots", "avoid", "comfort_needs", "deadline"],
    labels: {
      must_have_shots: "Rooms and features to show",
      avoid: "Anything to leave out of the photos",
      comfort_needs: "How Daniella gets in (lockbox, agent, parking). Please do not type door codes here",
      deadline: "Listing date",
    },
  },
  "school-play": {
    show: ["must_have_shots", "avoid", "comfort_needs", "event_timeline", "deadline"],
    labels: {
      must_have_shots: "Scenes or moments you want",
      avoid: "Anything to avoid, such as students who must not be photographed",
      comfort_needs: "Access: where Daniella can stand, flash rules, and who to check in with",
      event_timeline: "Call time, rehearsal and show times",
      deadline: "Is there a date you need the photos by?",
    },
  },
};

/** Wording for School Plays (PC-3): a quote request, no deposit, no Stripe. Never says "Booked". */
export const QUOTE_REQUEST = {
  /** Price line on the card and summary (same text as PACKAGES["school-play"].priceLine). */
  priceLine: "Price depends on your package",
  cta: "Request a quote",
  /** Wizard step intro. */
  intro: "School plays are priced to fit your show. Tell Daniella about it and she will reply with a quote. You pay nothing today.",
  /** Hint under the notes field. */
  notesPrompt:
    "Tell us about the play: the date and time, how long it runs, whether you want the dress rehearsal or the performance, and where it is.",
  /** Shown instead of the deposit summary on the review step. */
  reviewNote: "No deposit is due now. Daniella will send a quote by email.",
  /** Privacy nudge, because the show has children in it. */
  privacyNote: "Please do not put children's names or photos in your request.",
  /** Final button. */
  submit: "Send quote request",
  sending: "Sending…",
  /** Confirmation, shown in the page after the form is sent (2xx). */
  receivedTitle: "Request received",
  receivedBody:
    "Thank you! Daniella will read your request and reply by email with a quote. Your date is not held yet, and you have not paid anything.",
  receivedRef: "Your reference is {ref}. Please include it if you write to Daniella.",
  failed: "We couldn't send your request just now. Your answers are still here. Please try again.",
} as const;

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
  depositPercent: 20,
  rescheduleNoticeHours: 48,
  /** Shown before the Pay button, and again on Deposit received (D-007). */
  full:
    "Your 20% deposit holds your date and is non-refundable. It counts toward your total. " +
    "You can move it to a new date once if you let us know at least 48 hours before your session, " +
    "and it moves for free if bad weather cancels an outdoor shoot. " +
    "The balance is due on the day of your shoot.",
  short:
    "The 20% deposit is non-refundable. You can move it to a new date once with 48 hours' notice, " +
    "and for free if bad weather cancels an outdoor shoot.",
  heading: "Deposit and reschedule policy",
  bullets: [
    "Your deposit is 20% of the session total. It holds your date and counts toward your total.",
    "The deposit is non-refundable.",
    "You can move it to a new date once, if you let us know at least 48 hours before your session starts.",
    "If bad weather cancels an outdoor shoot, your deposit moves to a new date for free. This does not use your one move. Daniella makes the weather call and will share the forecast with you.",
    "If you ask to move with less than 48 hours' notice, ask to move a second time, or miss the session, the deposit is forfeited.",
    "Your balance is due on the day of your shoot.",
  ],
  /** Time zone note for the 48 hours. */
  noticeNote: "The 48 hours are counted from your session start time in Florida (Eastern) time.",
  weatherOutdoorOnly: "Free weather moves apply to outdoor shoots only. If your shoot is indoors, the usual 48-hour move still applies.",
  checkboxLabel: "I agree to the deposit terms",
  checkboxError: "Please agree to the deposit terms so we can take you to checkout.",
  // Wording for emails and the deposit-received page when asked how to move.
  howToMove: "To move your date, reply to Daniella's email or call her. Please include your reference.",
} as const;

/** What every session includes (owner request 2026-12-04). Shown under the price list. */
export const PHOTO_DELIVERY = {
  heading: "What you receive",
  bullets: [
    "Every photo you receive is edited.",
    "Detailed touch-ups (retouching) are done on a select number of your favorites.",
    "Unedited RAW files can be purchased for an additional fee. Just ask Daniella.",
  ],
} as const;

export const WEATHER_MOVE = {
  badge: "Weather move available",
  // Never an automatic refund or an automatic move. Daniella decides.
  explainer:
    "When the forecast looks stormy, Daniella can move your deposit to a new date for free. She makes the final call and will reply by email.",
  /** Guideline text for the owner and the planner footnote (proposed, owner to confirm). */
  guideline:
    "We suggest a weather move when thunderstorms are forecast, the chance of rain is 60% or more, or the shoot-day score is below 40.",
  indoorEvent: "Free weather moves apply to outdoor shoots only.",
  /** Shown for packages whose setting is "either" until the questionnaire says indoor, outdoor or both. */
  eitherSetting: "A free weather move applies if your shoot is outdoors. Tell us in the questionnaire whether you will be indoors, outdoors or both.",  /** Numeric thresholds mirrored from the shoot-day-scoring skill; Sol codes the check. */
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
        "You do not need an account to request a session. An account does not hold a date, and it is not a booking. If you create one, we keep your email address and a password that is stored in scrambled form, so even we cannot read it, plus the times you sign in. Your account is stored by Supabase, our sign-in service. If you choose Continue with Google, Google shares your name, email address and profile picture with Supabase, which keeps them with your account. We use only your email address from Google, and we do not show Google's name or picture anywhere. If you add a name on Your profile, we keep it with your account so we can greet you. You can change or remove it at any time on Your profile. The emails that confirm your address and reset your password are sent through an email provider, which sees your email address. TODO(owner): name the email provider and the Supabase region once chosen. Supabase also keeps its own sign-in logs, which include your IP address. We do not link your account to your session requests, and we do not put your account details in your booking. We keep an account for 12 months after you last sign in, then delete it. TODO(owner): confirm the retention period (12 months is proposed). To delete your account sooner, use the Email a deletion request button on your account page, or write to daniellabeltramphotography@gmail.com. Daniella will delete it within 30 days (TODO(owner): confirm the number of days). Deleting an account does not delete session requests you already sent. Tell us if you want those deleted too.",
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
