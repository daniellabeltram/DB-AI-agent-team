// Strings the pages need that Dawn's COPY/POLICY don't have yet, taken word for word from Wren's criteria
// (docs/plans/v1-acceptance-criteria.md). Where COPY has a string, the pages use COPY.
// TODO(dawn): move these into src/content/copy.ts so there is one place for wording.
// Never write the words "Booked" or "Confirmed" here (D-007: Daniella confirms by email).
import { PACKAGES, type PackageId } from "../content/policy";
import { FIXED_TOTAL_CENTS, depositCents, formatUsd } from "../lib/pricing";

/** "$200" (no ".00" on whole dollars), built from pricing cents so a price never exists in two places. */
export function usdShort(cents: number): string {
  return formatUsd(cents).replace(/\.00$/, "");
}

const STD = FIXED_TOTAL_CENTS.headshots;
const RUSH = FIXED_TOTAL_CENTS["headshots-rush"];

/** The address for "Contact Daniella", shown in the footer on every page (SC 3.2.6). Owner confirmed 2026-12-04. */
export const CONTACT_EMAIL = "daniellabeltramphotography@gmail.com";
/** Daniella's photography Instagram (owner request 2026-12-04). A plain link: the app never fetches from Instagram. */
export const INSTAGRAM_URL = "https://www.instagram.com/dbeltramphotography/";
export const INSTAGRAM_HANDLE = "@dbeltramphotography";

export const SITE = "Daniella Beltram Photography";

/** "{page} · Daniella Beltram Photography" */
export function pageTitle(page: string): string {
  return `${page} · ${SITE}`;
}

export const UI = {
  skipToMain: "Skip to main content",
  contactDaniella: "Contact Daniella",
  instagram: "Instagram",
  instagramLabel: "Daniella on Instagram, @dbeltramphotography (opens Instagram)",
  privacy: "Privacy",
  navLabel: "Main",
  footerLabel: "Site",
  tabBook: "Book",
  tabPlanner: "Planner",
  tabAgents: "Agents",
  themeToggle: "Dark mode",
  welcome: "Welcome, ",
  home: {
    h1: "Daniella Beltram",
    eyebrow: "South Florida photographer",
    subtitle: "Headshots, engagements, graduations, babies and parties in golden light.",
    primary: "Book a session",
    secondary: "Check the light",
    heroAlt: "A couple on the beach at golden hour, seen from a distance as the sun sets",
    introEyebrow: "Meet Daniella",
    introHeading: "Photos that feel like you",
    introText: [
      "I am a photographer in South Florida. I love the soft light just before sunset, and I plan every session around it.",
      "My job is to help you feel at ease, so the photos look like you on your best day.",
    ],
    introLink: "See the portfolio",
    sessionsHeading: "Sessions",
    startsWith: "Starts with a 20% deposit.",
    /** School Plays row on the home list (a quote request, so no dollar amount). */
    quotePrice: "Quote on request",
    /** Smaller sub-link under Headshots: "Rush delivery · $250". */
    rushLink: `Rush delivery · ${usdShort(RUSH)}`,
    worksEyebrow: "Portfolio",
    worksHeading: "Selected work",
    worksLink: "See the portfolio",
    quote: "I want you to enjoy the session first. The photos will follow.",
    quoteBy: "Daniella",
    ctaHeading: "Let's make something beautiful",
    ctaText: "Pick a session, a day and a place. We will show you when the light is best.",
    ctaLink: "Start your booking",
    ctaAlt: "A couple standing close together on the beach at sunset",
  },
  tabPortfolio: "Portfolio",
  portfolio: {
    h1: "Portfolio",
    eyebrow: "My work",
    intro: "Couples, graduations, headshots, babies, events and homes, photographed in South Florida.",
    filtersLabel: "Filter by category",
    all: "All",
    count: (n: number, label: string): string => (n === 1 ? `Showing 1 photo: ${label}` : `Showing ${n} photos: ${label}`),
    open: (alt: string): string => `View larger: ${alt}`,
    cta: "Like what you see?",
    ctaLink: "Book a session",
  },
  steps: {
    session: "Choose your session",
    when: "When would you like your session?",
    where: "Where would you like your session?",
    who: "Who is coming?",
    review: "Review and pay deposit",
    /** Step 5 heading for a quote request (School Plays). */
    reviewQuote: "Review & send",
    shortTitles: ["Session", "When", "Where", "Who", "Review"],
  },
  continue: "Continue",
  back: "Back",
  chooseSession: "Choose a session",
  chooseSessionError: "Please choose a session.",
  /** Headshots card price line: Standard and Rush on one card (Rush has no card of its own). */
  headshotsCardPrice: `${usdShort(STD)} or ${usdShort(RUSH)} rush`,
  delivery: {
    legend: "Delivery",
    standard: `Standard · ${usdShort(STD)}`,
    rush: `Rush · ${usdShort(RUSH)}`,
    /** Announced when the Headshots card is chosen. `selected` is "Standard" or "Rush". */
    shown: (selected: string): string => `Two delivery options: Standard ${usdShort(STD)}, or Rush ${usdShort(RUSH)}. ${selected} is selected.`,
    /** The visible hint, and the end of the change announcement. */
    hint: (id: "headshots" | "headshots-rush"): string => `${usdShort(FIXED_TOTAL_CENTS[id])}, with a ${usdShort(depositCents(FIXED_TOTAL_CENTS[id]))} deposit today.`,
    changed: (selected: string, hint: string): string => `${selected} selected. ${hint}`,
  },
  /** School Plays on step 1 and step 4 only: Dawn's QUOTE_REQUEST has the sentences, these are the labels. */
  quote: {
    nextHeading: "What happens next",
    sendGroup: "Send your request",
    needsConnection: "Sending needs a connection.",
    sendingStatus: "Sending your request…",
    homeLink: "Back to home",
    reply: "I usually reply within 24 hours.",
  },
  required: "(required)",
  optional: "(optional)",
  offlineBanner: "You're offline. You can keep filling this in. Paying needs a connection.",
  datePreferred: "Preferred date",
  dateBackup: "Backup date (optional)",
  dateRequired: "Please choose a date.",
  dateRange: (min: string, max: string): string => `Pick a date from ${min} to ${max}.`,
  backupDifferent: "Choose a different day for your backup.",
  startTime: "Start time",
  startTimeShown: "Start time field shown",
  startTimeRequired: "Please choose a start time.",
  goldenHint: "Golden-hour times appear after you choose a location.",
  locationRequired: "Please choose a location.",
  locationLegend: "Choose a location",
  sunriseOnly: "Consider a sunrise session or a backup date.",
  retry: "Try again",
  forecastFailed: "We couldn't load the forecast. Golden-hour times are still shown.",
  forecastNeedsConnection: "The forecast needs a connection.",
  updatedAgo: (ago: string): string => `Updated ${ago} ago`,
  arriveByLabel: "Arrive by",
  goldenHourLabel: "Golden hour",
  sunriseLabel: "Sunrise",
  sunsetLabel: "Sunset",
  whyScore: "Why this score?",
  closeSheet: "Close",
  fewer: (what: string): string => `Fewer ${what}`,
  more: (what: string): string => `More ${what}`,
  petsLabel: "Bringing a pet?",
  nameLabel: "Your name",
  consentLabel: "I'm happy for Daniella to use these details to reply about my request.",
  consentLink: "Read how we use your details",
  consentRequired: "Please tick to continue.",
  contactMethodLegend: "Best way to reach you",
  nameRequired: "Please add your name.",
  emailRequired: "Please add an email so Daniella can reply.",
  emailInvalid: "That email doesn't look right. Example: name@example.com.",
  phoneRequiredForMethod: "Add a phone number so Daniella can call or text, or choose email.",
  phoneInvalid: "That phone number doesn't look right. Please check it or leave it blank.",
  notesTooLong: "Your notes are too long. Please shorten them to 2,000 characters.",
  notesCount: (used: number, max: number): string => `${used.toLocaleString("en-US")} of ${max.toLocaleString("en-US")}`,
  notesLimitNear: (left: number): string => `${left} characters left`,
  fixCount: (n: number): string => (n === 1 ? "Please fix 1 thing" : `Please fix ${n} things`),
  review: {
    priceHeading: "Price summary",
    payNow: "Pay now",
    termsRequired: "Please agree to the deposit terms.",
    changeWhat: {
      session: "session",
      date: "date",
      backup: "backup date",
      time: "time of day",
      location: "location",
      people: "people",
      contact: "contact details",
    },
    sending: "Sending…",
    sendingStatus: "Sending your request…",
    priceChanged: (total: string, deposit: string): string => `Your session total is now ${total}. Deposit ${deposit}.`,
    sendFailed: "We couldn't send your request. Nothing was charged. Please try again.",
    emailDaniella: "Or email Daniella",
    saving: "Saving…",
    savedNotSent: "Saved, not sent yet. We'll send your request when you're back online.",
    needsConnection: "Paying needs a connection.",
    backOnline: "You're back online.",
    saveFailed: "We couldn't save your request on this device. Please try again.",
    checkoutNote: "Secure checkout by Stripe · Daniella Beltram Photography",
    payGroup: "Payment",
  },
  resend: {
    label: "Saved request",
    sendNow: "Send now",
    notNow: "Not now",
    delete: "Delete saved request",
    confirmDelete: "Delete your saved request?",
    confirmYes: "Delete",
    cancel: "Cancel",
    deleted: "Saved request deleted.",
    sentPay: (deposit: string): string => `Request sent. Pay your ${deposit} deposit to hold your date.`,
    sentNoPay: "Request sent. Daniella will reply by email.",
    sendFailed: "We couldn't send your saved request yet. It is still saved. Please try again later.",
  },
  update: { text: "A new version is ready.", reload: "Reload", label: "App update" },
  planner: {
    h1: "Planner",
    empty: "Choose a location and a date to see the light.",
    location: "Location",
    date: "Date",
    selectPlaceholder: "Choose a location",
    bookThisDay: "Book this day",
    sheetTitle: "Why this score",
    sheetClose: "Close",
  },
  deposit: {
    h1: "Deposit received",
    generic: "Thanks. If you've just paid, Daniella will confirm your date by email.",
    referenceLine: (ref: string): string => `Booking reference ${ref}`,
    copy: "Copy",
    copied: "Copied",
    copyLabel: "Copy booking reference",
    backupTip: "Want a backup date? Reply to Daniella's email with one.",
    dismissInstall: "Dismiss install tip",
    balanceHeading: "Balance",
  },
  privacyPage: {
    contents: "On this page",
    askDeletion: "Email Daniella to ask for deletion",
    consentSection: "Questions or deletion",
  },
  questionnaire: {
    h1: "Before your session",
    bookingRef: "Booking reference",
    refHelp: "It starts with PB- and is in Daniella's email.",
    people: "Who will be in the photos? First names, how to say them, and children's ages",
    mustHave: "Your 3 to 5 must-have shots",
    avoid: "Anything you would like us to avoid",
    wardrobe: "Outfits and outfit changes",
    comfort: "Comfort needs (walking distance, seating, breaks, nap or feeding times)",
    indoorOutdoor: "Indoor, outdoor or both?",
    eventTimeline: "Event timeline",
    deadline: "Is there a deadline for your photos?",
    notes: "Anything else Daniella should know?",
    consent: "I'm happy for Daniella to use these answers to plan my session.",
    options: { outdoor: "Outdoor", indoor: "Indoor", both: "Both" },
    refInvalid: "That reference doesn't look right. It looks like PB-20261221-K7Q3.",
    sentGeneric: "Thank you! Daniella has your answers.",
    sendFailed: "We couldn't send your answers just now. Your answers are still here. Please try again.",
    sending: "Sending…",
    prefilledNote: "We filled in what we already know. Please check it.",
  },
  notFound: { h1: "We couldn't find that page", body: "You can go back to the start." },
  consoleLoading: "Loading the console…",
  authLoading: "Loading…",
  authFailed: "This page couldn't load. Check your connection and reload the page.",
  /** Footer links to the account pages. Same words as AUTH_COPY.nav (src/auth/copy.ts); a unit test keeps them equal.
   *  Kept here so the main bundle never imports the auth copy file. */
  accountNav: { label: "Account", login: "Sign in", signUp: "Create account" },
  consoleFailed: "The console couldn't load. Please reload the page.",
} as const;

/** The price a session card shows. Headshots shows both deliveries ("$200 or $250 rush"). */
export function cardPriceLine(id: PackageId): string {
  return id === "headshots" ? UI.headshotsCardPrice : PACKAGES[id].priceLine;
}

/** Accessible name for a session card, e.g. "Engagement Photoshoot, 2 hours, $700". It starts with the visible title. */
export function packageName(id: PackageId): string {
  const p = PACKAGES[id];
  return [p.name, p.length, cardPriceLine(id)].join(", ");
}

/** "2026-12-21" -> "Mon, Dec 21" (the weekday comes from Intl, never hand-written). */
export function dateLabel(ymd: string): string {
  const d = new Date(`${ymd}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return ymd;
  return d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
}

/** Long form for the review and range errors: "Mon, Dec 21, 2026". */
export function dateLabelLong(ymd: string): string {
  const d = new Date(`${ymd}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return ymd;
  return d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

/** "2026-12-21T17:32" -> "5:32 PM". Florida local strings from /api/forecast need no time zone work. */
export function clockFromLocal(local: string): string {
  const m = /T(\d{2}):(\d{2})/.exec(local);
  if (!m) return local;
  const hour = Number(m[1]);
  const minute = m[2];
  const suffix = hour >= 12 ? "PM" : "AM";
  const twelve = hour % 12 === 0 ? 12 : hour % 12;
  return `${twelve}:${minute} ${suffix}`;
}

/** Subtract minutes from a local "YYYY-MM-DDTHH:MM" string (same day math is enough for "arrive by"). */
export function minusMinutes(local: string, minutes: number): string {
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})/.exec(local);
  if (!m) return local;
  const total = Number(m[2]) * 60 + Number(m[3]) - minutes;
  const wrapped = ((total % 1440) + 1440) % 1440;
  const hh = String(Math.floor(wrapped / 60)).padStart(2, "0");
  const mm = String(wrapped % 60).padStart(2, "0");
  return `${m[1]}T${hh}:${mm}`;
}

/** "17:30" (from <input type="time">) -> "5:30 PM". */
export function clockFromTimeInput(value: string): string {
  return clockFromLocal(`1970-01-01T${value}`);
}

/** "5 minutes", "2 hours" for the "Updated X ago" line. */
export function agoText(ms: number): string {
  const minutes = Math.max(1, Math.round(ms / 60_000));
  if (minutes < 60) return minutes === 1 ? "1 minute" : `${minutes} minutes`;
  const hours = Math.round(minutes / 60);
  return hours === 1 ? "1 hour" : `${hours} hours`;
}
