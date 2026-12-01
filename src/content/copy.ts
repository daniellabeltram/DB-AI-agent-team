// Client-facing strings for PhotobookingTeam v1. Owner: photography-domain-expert (Dawn).
// One file, so a Spanish version can follow. Plain TypeScript, no imports, no DOM or Node APIs.
// Voice: warm, calm, plain words (about grade 8). "Daniella" for the photographer, "you" for the client.
// Never write "Booked" or "Confirmed" before Daniella confirms the date.
// Leave room for text about 30% longer in the layout.

export const COPY = {
  brand: {
    name: "Daniella Beltram Photography",
    appName: "PhotobookingTeam",
  },

  nav: {
    book: "Book",
    planner: "Planner",
    about: "About",
    skipToContent: "Skip to content",
  },

  home: {
    title: "Find your light. Book your session.",
    subtitle:
      "Pick a session, a day and a place in South Florida. We show you when the golden light happens and how the weather looks.",
    primaryCta: "Start your booking",
    secondaryCta: "See the best days in the planner",
    howItWorks: [
      "Choose your session and a day.",
      "See the golden-hour window and the forecast.",
      "Send your request and pay a 30% deposit.",
      "Daniella confirms your date by email.",
    ],
    depositNote: "A 30% deposit holds your date. You pay the balance on the shoot day.",
  },

  wizard: {
    stepOf: (n: number, total: number): string => `Step ${n} of ${total}`,
    back: "Back",
    next: "Next",
    totalSteps: 5,
    steps: {
      session: {
        title: "Choose your session",
        help: "Pick the one that fits. Prices and photos are shown on each card.",
        optionLabel: "Session type",
        eventHoursLabel: "How many hours?",
        eventHoursHelp: "Events are $200 per hour with a 2-hour minimum.",
        eventHoursError: "Please choose 2 hours or more. Events have a 2-hour minimum.",
        packageError: "Please choose a session to continue.",
      },
      when: {
        title: "When and where",
        help: "Pick a place first, then a day. We will show you the light for that day.",
        locationLabel: "Location",
        locationHelp: "These are our favorite spots. Daniella can suggest others after you send your request.",
        locationError: "Please choose a location.",
        dateLabel: "Preferred date",
        dateHelp: "Forecasts open 16 days before the date. Golden-hour times work for any date.",
        dateError: "Please choose a date from today onward.",
        dateTooFar: "Please choose a date within the next 12 months.",
        backupLabel: "Backup date (optional)",
        backupHelp: "Outdoor sessions can be rained out. A backup date makes a move easy.",
        backupError: "Your backup date must be different from your preferred date and from today onward.",
        timeLabel: "Time of day",
        timeOptions: {
          sunrise: "Sunrise",
          evening: "Evening golden hour",
          flexible: "Flexible",
          specific: "A specific time",
        },
        timeHelp: {
          sunrise: "Soft morning light. Best for ocean views that face east.",
          evening: "Warm light before sunset.",
          flexible: "Let Daniella choose the best time for the day.",
          specific: "Tell us the time in your notes. Daniella will tell you if the light works.",
        },
        timeError: "Please choose a time of day.",
        eventTimeNote: "For events, the time is set by your event. The forecast is just for your information.",
        wetSeasonTip:
          "Summer afternoons often bring storms. Morning sessions are usually safer, and a backup date helps.",
        hurricaneTip: "Hurricane season runs June 1 to November 30. We will watch the forecast with you.",
      },
      details: {
        title: "Who is coming",
        help: "Just the basics, so Daniella can plan. You can share more later.",
        adultsLabel: "Adults",
        childrenLabel: "Children",
        petsLabel: "Pets joining us",
        purposeLabel: "What are the photos for? (optional)",
        purposePlaceholder: "Holiday card, anniversary, new headshot...",
        nameLabel: "Your name",
        pronunciationLabel: "How to say your name (optional)",
        emailLabel: "Email",
        emailHelp: "Daniella will reply here.",
        phoneLabel: "Phone (optional)",
        contactMethodLabel: "Best way to reach you (optional)",
        contactMethods: { email: "Email", phone: "Phone call", text: "Text message" },
        notesLabel: "Anything else Daniella should know? (optional)",
        notesHelp: "Please leave out card numbers and passwords.",
        notesCounter: (used: number, max: number): string => `${used} of ${max} characters`,
        errors: {
          name: "Please add your name so Daniella knows who to write to.",
          email: "Please add an email so Daniella can reply.",
          emailInvalid: "That email does not look right. Please check it, like name@example.com.",
          phoneInvalid: "That phone number does not look right. Please check it or leave it blank.",
          adults: "Please add at least one adult.",
          groupTooLarge: "Family sessions fit up to 6 people. Please change the numbers or choose another session.",
          notesTooLong: "Your note is a little long. Please shorten it to 2,000 characters.",
        },
      },
      review: {
        title: "Review and pay deposit",
        help: "Check everything. You can change any part before you pay.",
        editLabel: "Change",
        editSection: (section: string): string => `Change ${section}`,
        summary: {
          session: "Session",
          date: "Date",
          backup: "Backup date",
          time: "Time of day",
          location: "Location",
          people: "People",
          contact: "Contact",
          total: "Session total",
          deposit: "Deposit today (30%, non-refundable)",
          balance: "Balance on shoot day",
          noBackup: "None",
        },
        peopleLine: (adults: number, children: number, pets: boolean): string => {
          const a = adults === 1 ? "1 adult" : `${adults} adults`;
          const c = children === 0 ? "" : children === 1 ? ", 1 child" : `, ${children} children`;
          return `${a}${c}${pets ? ", with pets" : ""}`;
        },
        beforeYouPay: "Before you pay",
        nextScreenNote: "On the next screen you pay on Stripe's secure page. Card details go straight to Stripe.",
        payButton: (deposit: string): string => `Pay ${deposit} deposit with Stripe`,
        payButtonBusy: "Sending your request...",
        savingNote: "We are saving your request first. Please do not close this page.",
        stripeNote: "Secure checkout by Stripe",
        errors: {
          termsNotAccepted: "Please agree to the deposit terms before you pay.",
          consentMissing: "Please tick the privacy box so Daniella can use your details to reply.",
          sendFailed:
            "We could not send your request just now. Nothing was charged. Please try again in a moment.",
          sendFailedKept: "Your answers are still here, so you do not need to start again.",
          linkMissing:
            "Checkout is not ready for this session yet. Your request was not charged. Please email Daniella and she will help.",
          fixFields: "Please fix the highlighted fields to continue.",
          errorSummaryTitle: "Please check these fields",
        },
      },
    },
    offline: {
      banner: "You're offline.",
      payNeedsConnection: "Paying needs a connection. You can save your request and send it later.",
      saveForLater: "Save my request and send it later",
      saved: "You're offline. Your request is saved and will send when you're back online.",
      sendNow: "Send your saved request now?",
      sendNowYes: "Send now",
      sendNowLater: "Not now",
      sentFromDraft: "Your saved request was sent. Next, you can pay the deposit.",
      sentNeedsPay: "Your request was sent. Your date is not held until the deposit is paid.",
      clearDraft: "Clear my saved request",
      draftCleared: "Your saved request was cleared from this device.",
      backOnline: "You're back online.",
      planner: "You're offline. We can show golden-hour times, but not the forecast.",
    },
  },

  // Session-type help shown beside the light advice.
  sessionTips: {
    mini: "A short visit inside the golden window. One location, no outfit change.",
    portrait: "Evening golden hour is the classic. Headshots and branding work well in open shade at any time.",
    couples: "Golden hour is lovely. By the ocean, sunrise is best, because the sun rises over the water.",
    family: "We suggest the earlier part of the golden window, when it is cooler and kids still have energy.",
    event: "The time is set by your event. We show the forecast for your information only.",
  },

  planner: {
    title: "Planner",
    subtitle: "Find the best light in the next 16 days.",
    locationLabel: "Location",
    sessionLabel: "Session",
    datesHeading: "Next 16 days",
    bestDays: "Best days first",
    rankedList: "Days ranked by shoot-day score",
    goldenWindow: (start: string, end: string): string => `Golden hour ${start}–${end}`,
    arriveBy: (time: string): string => `Arrive by ${time}.`,
    goldenLine: (start: string, end: string, arrive: string): string =>
      `Golden hour ${start}–${end}. Arrive by ${arrive}.`,
    sunrise: "Sunrise",
    sunset: "Sunset",
    sunriseAt: (t: string): string => `Sunrise ${t}`,
    sunsetAt: (t: string): string => `Sunset ${t}`,
    bookThisDay: "Book this day",
    bookDayFor: (dayLabel: string, place: string): string => `Book ${dayLabel} at ${place}`,
    openDetails: "See why this score",
    closeDetails: "Close",
    loading: "Checking the forecast...",
    loaded: "Forecast updated.",
    noForecast: "The forecast opens 16 days before your date. Golden-hour times are ready now.",
    forecastUnavailable:
      "We cannot reach the forecast right now. Golden-hour times are still shown. Please try again in a few minutes.",
    retry: "Try again",
    attribution: "Weather data by Open-Meteo.com",
    attributionUrl: "https://open-meteo.com/",
    confidenceLabel: "Forecast confidence",
    scoreLabel: "Shoot-day score",
    scoreOutOf: (value: number): string => `${value} out of 100`,
    scoreExplainerTitle: "How we score the day",
    scoreExplainer:
      "We look at the hours of your session. Rain chance counts most, then clouds near the horizon, wind, heat and haze. It is our own guide, not a promise. Daniella makes the final call.",
    scoreReasonsTitle: "Why this score",
    beachSunsetHint:
      "This beach faces east. The sun sets behind you, so for sunrise over the ocean, choose Sunrise.",
    blueHour: "Blue hour follows, with deep blue skies.",
    heatTip: "Feels hot out there. We will plan shade breaks and water.",
    familyHeatTip: "For families, the earlier part of the window is cooler.",
    stormWarning: "Thunderstorms are forecast in this window.",
  },

  // Labels follow the shoot-day-scoring skill exactly.
  score: {
    great: "Great light expected",
    good: "Good conditions",
    fair: "Possible, have a backup date",
    poor: "Consider rescheduling",
    nothingLost: "Clear, calm and comfortable",
    eventInfoOnly: "For your information only. Your event time is fixed.",
  },

  confidence: {
    high: "High confidence",
    medium: "Medium confidence. Check again closer to the date.",
    low: "Early outlook. Check again closer to the date.",
    none: "The forecast opens 16 days before your date. Golden-hour times are ready now.",
  },

  weatherMove: {
    badge: "Weather move available",
    explainer:
      "When the forecast looks stormy, Daniella can move your deposit to a new date for free. She makes the final call and will reply by email.",
    outdoorOnly: "Weather moves apply to outdoor shoots.",
    reasonsIntro: "Here is what the forecast shows:",
  },

  depositReceived: {
    title: "Deposit received",
    // Never "Booked" or "Confirmed": Daniella has not confirmed the date yet.
    // Never claim the payment happened: this page has no webhook and anyone can open the URL (R5).
    lead: "Thanks! Your request is in. Stripe emails your receipt once your payment goes through.",
    body: (balance: string): string =>
      `Daniella will confirm your date by email. Your balance of ${balance} is due on the shoot day.`,
    referenceLabel: "Your reference",
    referenceLine: (ref: string): string => `Your reference is ${ref}.`,
    whatNext: "What happens next",
    nextSteps: [
      "Daniella reads your request and replies by email to confirm your date.",
      "About two weeks before your session, she sends a short questionnaire.",
      "Your balance is due on the day of your shoot.",
    ],
    eventHoursReminder: (hours: number): string => `Remember: you chose ${hours} hours for your event.`,
    addBackup: "Add a backup date?",
    addBackupLink: "Add a backup date to my request",
    policyHeading: "Your deposit terms",
    noReference: "We could not find your reference. If you paid, please email Daniella and she will help.",
    notPaidNote: "If you did not finish paying, your date is not held. You can start again any time.",
    backHome: "Back to home",
  },

  questionnaire: {
    title: "Before your session",
    intro: "A few questions help Daniella plan your shoot. It takes about five minutes.",
    prefilledNote: "We filled in what we already know. Please check it.",
    optionalWord: "optional",
    fields: {
      everyone: "Who will be in the photos? (names and how to say them)",
      childrenAges: "Children's ages",
      pets: "Pets joining us",
      mustHaveShots: "Your 3 to 5 must-have shots",
      avoid: "Anything you would like us to avoid",
      wardrobe: "Outfits and outfit changes",
      comfort: "Comfort or accessibility needs (walking distance, seating, breaks, nap times)",
      worries: "Any worries about the session?",
      special: "Anything special Daniella should know?",
      deadline: "Is there a deadline for your photos?",
      eventTimeline: "Event timeline (optional)",
      venueContact: "Venue contact (optional)",
      indoorOutdoor: "Indoor, outdoor or both?",
      vips: "VIPs or key people to photograph (optional)",
    },
    submit: "Send my answers",
    sent: "Thank you! Daniella has your answers.",
    error: "We could not send your answers just now. Please try again. Your answers are still here.",
    needsReference: "Please add your booking reference so Daniella can match your answers.",
  },

  location: {
    // Plain text shown for each preset (C-5).
    chooseHint: "Choose a place",
    customComingSoon: "Other places: tell Daniella in your notes and she will suggest the best light.",
    tipsLink: (place: string): string => `See tips for ${place}`,
    permitNote:
      "Some parks and gardens need a photo permit. Daniella will tell you if your spot does.",
  },

  install: {
    title: "Add Daniella's app to your phone",
    body: "Open your planner and your reference in one tap.",
    ios: "Add to your Home Screen: tap Share, then \"Add to Home Screen\".",
    android: "Tap Install to add this app to your phone.",
    installButton: "Install",
    dismiss: "Not now",
    dismissed: "Okay. We will not ask again for a while.",
    installed: "Added to your phone.",
  },

  errors: {
    generic: "Something went wrong. Please try again.",
    network: "We could not connect. Please check your internet and try again.",
    notFound: "We could not find that page. You can go back to the start.",
    tryAgain: "Try again",
    goHome: "Go to home",
    dateInPast: "That date has passed. Please choose a day from today onward.",
    required: (field: string): string => `Please add ${field}.`,
  },

  a11y: {
    loading: "Loading",
    close: "Close",
    required: "required",
    optional: "optional",
    stepProgress: (n: number, total: number): string => `Step ${n} of ${total}`,
    sheetClose: "Close details",
  },
} as const;

export type ScoreLabelKey = "Great" | "Good" | "Fair" | "Poor";
export type ConfidenceKey = "High" | "Medium" | "Low" | "None";

/** UI sentence for a score label (shoot-day-scoring skill). */
export function scoreLabelText(label: ScoreLabelKey): string {
  switch (label) {
    case "Great":
      return COPY.score.great;
    case "Good":
      return COPY.score.good;
    case "Fair":
      return COPY.score.fair;
    default:
      return COPY.score.poor;
  }
}

/** Full sentence for assistive tech and badges: "85 out of 100. Great light expected." */
export function scoreSentence(value: number, label: ScoreLabelKey): string {
  return `${value} out of 100. ${scoreLabelText(label)}.`;
}

/** Confidence text from the number of days between today and the shoot date (Florida time). */
export function confidenceForLeadDays(days: number): { key: ConfidenceKey; text: string } {
  if (days > 16) return { key: "None", text: COPY.confidence.none };
  if (days >= 8) return { key: "Low", text: COPY.confidence.low };
  if (days >= 4) return { key: "Medium", text: COPY.confidence.medium };
  return { key: "High", text: COPY.confidence.high };
}

/** Confidence text from the key the forecast function returns. */
export function confidenceText(key: ConfidenceKey): string {
  switch (key) {
    case "High":
      return COPY.confidence.high;
    case "Medium":
      return COPY.confidence.medium;
    case "Low":
      return COPY.confidence.low;
    default:
      return COPY.confidence.none;
  }
}

/** Score reasons list, or the all-clear line when nothing lost points. */
export function reasonsOrAllClear(reasons: readonly string[]): readonly string[] {
  return reasons.length > 0 ? reasons : [COPY.score.nothingLost];
}

/** The deposit-received balance sentence with the amount filled in, e.g. "$262.50". */
export function depositReceivedBody(balance: string): string {
  return COPY.depositReceived.body(balance);
}

/** Money summary in one line: "Deposit today (30%, non-refundable): $90.00 · Balance on shoot day: $210.00 · Total: $300.00". */
export function moneyLine(deposit: string, balance: string, total: string): string {
  return `Deposit today (30%, non-refundable): ${deposit} · Balance on shoot day: ${balance} · Total: ${total}`;
}

/** The Event line before checkout: "Choose 3 hours on the next screen." */
export function eventNextScreenLine(hours: number): string {
  const n = Math.max(2, Math.floor(hours));
  return `Choose ${n} hours on the next screen.`;
}

/**
 * Location display names and hints for C-5. Ids must match src/lib/locations.ts.
 *
 * VERIFY BEFORE LAUNCH (not client text): coordinates are approximate, the facing and the
 * best-time notes come from the sun geometry and example 03, and NO photo-permit rule has been
 * checked for any spot. Daniella must confirm each name, the exact meeting spot and each
 * permit or fee with the city, county or park before launch. Coral Gables and Delray Beach
 * hints are generic because no source was checked for specific gardens or beach access.
 */
export const LOCATION_COPY = {
  "miami-beach": {
    name: "Miami Beach (South Pointe)",
    shortName: "Miami Beach",
    hint: "Faces east: sunrise rises over the ocean",
    bestTime: "Sunrise for ocean views. In the evening the sun sets behind the city.",
  },
  "key-biscayne": {
    name: "Key Biscayne",
    shortName: "Key Biscayne",
    hint: "Sunrise over the ocean, or sunset over the bay",
    bestTime: "Sunrise on the ocean side, or evening on the bay side looking west.",
  },
  "coral-gables": {
    name: "Coral Gables",
    shortName: "Coral Gables",
    hint: "Shady streets and gardens, lovely in soft evening light",
    bestTime: "Evening golden hour, or morning in the shade.",
  },
  "fort-lauderdale-beach": {
    name: "Fort Lauderdale Beach",
    shortName: "Fort Lauderdale Beach",
    hint: "Faces east: best at sunrise",
    bestTime: "Sunrise over the ocean.",
  },
  "delray-beach": {
    name: "Delray Beach",
    shortName: "Delray Beach",
    hint: "Faces east: sunrise rises over the ocean",
    bestTime: "Sunrise over the ocean.",
  },
  "west-palm-beach": {
    name: "West Palm Beach waterfront",
    shortName: "West Palm Beach",
    hint: "Sunrise over the lagoon",
    bestTime: "Sunrise over the lagoon, or evening light on the waterfront.",
  },
} as const;

export type LocationCopyId = keyof typeof LOCATION_COPY;

/** Display name for a preset id; falls back to the id so the UI never shows blank. */
export function locationName(id: string): string {
  const entry = (LOCATION_COPY as Record<string, { name: string } | undefined>)[id];
  return entry ? entry.name : id;
}
