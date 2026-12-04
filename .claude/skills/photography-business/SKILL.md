---
name: photography-business
description: Daniella Beltram Photography's business knowledge for PhotobookingTeam - session types and lengths, what good light means per session, South Florida locations and which way they face, permits, wet season and hurricane season, the two-stage intake (booking request then pre-session questionnaire) and what each answer changes. Use when deciding product behavior, form questions, location presets or client-facing advice.
user-invocable: false
---

# Photography business knowledge (S23)

Owner: `photography-domain-expert`. Shared by `ux-designer-apple-hig`.

Sources: `docs/01-use-case-golden-hour-and-intake.md` §4–5; oto.photo client questionnaire guide (2026); Iris Works, Rebecca Rice and Slagter questionnaires.

## Session types

The eight sessions from Daniella's own site (price list of 2026-12, plan PC-1). Prices and deposits: the `pricing-deposit-policy` skill. The Setting column and the light notes are proposals from the plan (PC-5) until Dawn confirms them in `src/content/policy.ts`.

| Session (id) | Length | Setting | Light and notes |
|---|---|---|---|
| Professional Headshots (`headshots`, rush option `headshots-rush`) | 1 h | either | Open shade any time. What "rush" changes for the client is for Dawn and the owner to word |
| Engagement Photoshoot (`engagement`) | 2 h | outdoor | Golden; **sunrise for ocean** |
| Graduation (`graduation`) | 2 h | outdoor | Golden window is shorter than the session, so plan it for part of the time |
| Adult Birthday Parties (`adult-birthday`) | 4 h | either | Time fixed by the party; the score is info only |
| Baby / Toddler Photography (`baby-toddler`) | 2 h | either | Earlier part of the golden window; nap and feeding times, heat, short attention spans |
| Kids Birthday Parties (`kids-birthday`) | 3 h | either | Time fixed by the party; heat matters; the score is info only |
| Residential Real Estate (`real-estate`) | 2 h | indoor | Interiors: weather barely matters |
| School Plays (`school-play`) | 2 h | indoor | **Quote request**: no fixed price, no online deposit. Time fixed by the show |

## South Florida facts to build in

- Golden hour here is about **45–50 min** and ends about 15 min after sunset (the `golden-hour-math` skill).
- **Atlantic beaches face east**: sunrise rises over the ocean, and at sunset the sun is behind the land. Bay and lagoon spots that look west suit sunset.
- **Hurricane season June 1 – November 30.** The **wet season (roughly late May – mid-October)** brings afternoon thunderstorms; evening may clear after them, and mornings are often safer. Always suggest a **backup date** for outdoor sessions.
- Heat and humidity: plan baby, toddler and kids sessions for the cooler part of the day, with shade breaks and water.
- Many parks, gardens and historic sites need a **photo permit** or fee. Each preset's permit notes must be **verified** before launch (open owner question).

## Location presets (approximate; verify)

Miami Beach South Pointe (25.768, -80.134) · Key Biscayne (25.691, -80.163) · Coral Gables (25.722, -80.268) · Fort Lauderdale Beach (26.122, -80.104) · Delray Beach (26.462, -80.073) · West Palm Beach waterfront (26.715, -80.053) · Custom (geocoded, coordinates only).

## Intake: two stages

**Stage 1: booking request** (Netlify form `booking`, about 10 fields, one screen per step): session type, preferred + backup date, time of day, location, adults, children, pets, name (+ pronunciation), email, optional phone and contact method, purpose, notes, consent, **package, booking reference, deposit and balance, and acceptance of the deposit terms** (D-007).

**Stage 2: pre-session questionnaire** (Netlify form `questionnaire`, link sent after the booking is confirmed; about 2 weeks before for most sessions; the oto.photo guide says 6–8 weeks for weddings and large events, and Dawn decides the timing for birthdays and school plays): everyone in the photos (names, how to say them, children's ages, pets), the 3–5 must-have shots, anything to avoid, wardrobe and outfit changes, accessibility and comfort needs, worries, anything special to know, and for parties and events the timeline, venue contact, indoor or outdoor and VIPs, plus deadlines. The `indoor_outdoor` answer is the evidence for the free weather move on `either` sessions.

Rule of thumb: **ask only what changes the shoot plan**; prefill what's known; mark optional fields.

## Prices and deposits (D-007)

Headshots $200 (rush $250) · Engagement $700 · Graduation $550 · Adult Birthday $750 · Baby / Toddler $350 · Kids Birthday $500 · Real Estate $250 · School Plays: quote request, no online deposit. A 20% non-refundable deposit is paid at booking through Stripe Payment Links, and the balance on the shoot day. Full policy: the `pricing-deposit-policy` skill.

## Out of scope (D-003)

Calendars and availability. Daniella confirms the date by email or phone after reading the notifications.
