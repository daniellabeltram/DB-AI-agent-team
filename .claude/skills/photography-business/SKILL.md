---
name: photography-business
description: Daniella Beltram Photography's business knowledge for PhotobookingTeam - session types and lengths, what good light means per session, South Florida locations and which way they face, permits, wet season and hurricane season, the two-stage intake (booking request then pre-session questionnaire) and what each answer changes. Use when deciding product behavior, form questions, location presets or client-facing advice.
user-invocable: false
---

# Photography business knowledge (S23)

Owner: `photography-domain-expert`. Shared by `ux-designer-apple-hig`.

Sources: `docs/01-use-case-golden-hour-and-intake.md` §4–5; oto.photo client questionnaire guide (2026); Iris Works, Rebecca Rice and Slagter questionnaires.

## Session types

| Type | Length | Light | Notes |
|---|---|---|---|
| Portrait | 45–60 min | Evening golden | Headshots and branding: open shade any time |
| Couples | 60 min | Golden; **sunrise for ocean** | Engagement or anniversary |
| Family | 45–60 min | Earlier part of the golden window | Kids' bedtimes, heat, short attention spans |
| Event | Per event | Fixed by the event | Score is info only; mostly indoor or fixed time |

## South Florida facts to build in

- Golden hour here is about **45–50 min** and ends about 15 min after sunset (the `golden-hour-math` skill).
- **Atlantic beaches face east**: sunrise rises over the ocean, and at sunset the sun is behind the land. Bay and lagoon spots that look west suit sunset.
- **Hurricane season June 1 – November 30.** The **wet season (roughly late May – mid-October)** brings afternoon thunderstorms; evening may clear after them, and mornings are often safer. Always suggest a **backup date** for outdoor sessions.
- Heat and humidity: shorter family sessions, shade breaks, water.
- Many parks, gardens and historic sites need a **photo permit** or fee. Each preset's permit notes must be **verified** before launch (open owner question).

## Location presets (approximate; verify)

Miami Beach South Pointe (25.768, -80.134) · Key Biscayne (25.691, -80.163) · Coral Gables (25.722, -80.268) · Fort Lauderdale Beach (26.122, -80.104) · Delray Beach (26.462, -80.073) · West Palm Beach waterfront (26.715, -80.053) · Custom (geocoded, coordinates only).

## Intake: two stages

**Stage 1: booking request** (Netlify form `booking`, about 10 fields, one screen per step): session type, preferred + backup date, time of day, location, adults, children, pets, name (+ pronunciation), email, optional phone and contact method, purpose, notes, consent.

**Stage 2: pre-session questionnaire** (Netlify form `questionnaire`, link sent after the booking is confirmed; about 2 weeks before for portrait, family and couples; 6–8 weeks before for events): everyone in the photos (names, how to say them, children's ages, pets), the 3–5 must-have shots, anything to avoid, wardrobe and outfit changes, accessibility and comfort needs, worries, anything special to know, and for events the timeline, venue contact, indoor or outdoor and VIPs, plus deadlines.

Rule of thumb: **ask only what changes the shoot plan**; prefill what's known; mark optional fields.

## Out of scope (D-003)

Payments, deposits, contracts, calendars and availability. Daniella confirms by email or phone after reading the notification.
