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
| Mini ($175) | 30 min | Golden window (fits inside it) | 10 edited photos; one location, no outfit change |
| Portrait ($300) | 1 h | Evening golden | 25 edited photos. Headshots and branding: open shade any time |
| Couples ($325) | 1 h | Golden; **sunrise for ocean** | 30 edited photos. Engagement or anniversary |
| Family ($375) | 1 h, up to 6 people | Earlier part of the golden window | 35 edited photos. Kids' bedtimes, heat, short attention spans |
| Event ($200/h) | 2 h minimum | Fixed by the event | Score is info only; mostly indoor or fixed time |

## South Florida facts to build in

- Golden hour here is about **45–50 min** and ends about 15 min after sunset (the `golden-hour-math` skill).
- **Atlantic beaches face east**: sunrise rises over the ocean, and at sunset the sun is behind the land. Bay and lagoon spots that look west suit sunset.
- **Hurricane season June 1 – November 30.** The **wet season (roughly late May – mid-October)** brings afternoon thunderstorms; evening may clear after them, and mornings are often safer. Always suggest a **backup date** for outdoor sessions.
- Heat and humidity: shorter family sessions, shade breaks, water.
- Many parks, gardens and historic sites need a **photo permit** or fee. Each preset's permit notes must be **verified** before launch (open owner question).

## Location presets (approximate; verify)

Miami Beach South Pointe (25.768, -80.134) · Key Biscayne (25.691, -80.163) · Coral Gables (25.722, -80.268) · Fort Lauderdale Beach (26.122, -80.104) · Delray Beach (26.462, -80.073) · West Palm Beach waterfront (26.715, -80.053) · Custom (geocoded, coordinates only).

## Intake: two stages

**Stage 1: booking request** (Netlify form `booking`, about 10 fields, one screen per step): session type, preferred + backup date, time of day, location, adults, children, pets, name (+ pronunciation), email, optional phone and contact method, purpose, notes, consent, **package, booking reference, deposit and balance, and acceptance of the deposit terms** (D-007).

**Stage 2: pre-session questionnaire** (Netlify form `questionnaire`, link sent after the booking is confirmed; about 2 weeks before for portrait, family and couples; 6–8 weeks before for events): everyone in the photos (names, how to say them, children's ages, pets), the 3–5 must-have shots, anything to avoid, wardrobe and outfit changes, accessibility and comfort needs, worries, anything special to know, and for events the timeline, venue contact, indoor or outdoor and VIPs, plus deadlines.

Rule of thumb: **ask only what changes the shoot plan**; prefill what's known; mark optional fields.

## Prices and deposits (D-007)

Mini $175 (30 min, 10 photos) · Portrait $300 (1 h, 25) · Couples $325 (1 h, 30) · Family $375 (1 h, up to 6 people, 35) · Event $200/h (2 h minimum). A 30% non-refundable deposit is paid at booking through Stripe Payment Links, and the balance on the shoot day. Full policy: the `pricing-deposit-policy` skill.

## Out of scope (D-003)

Calendars and availability. Daniella confirms the date by email or phone after reading the notifications.
