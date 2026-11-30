# Worked example 1: the booking flow with deposit (Wren)

Goal: a busy parent books a **Family** session at **Key Biscayne** for **Mon, Dec 21** on an iPhone, one-handed, in under 3 minutes, knowing exactly what they pay today and later.

Sources applied: HIG Entering data, Pickers, Accessibility, Apple Pay (payment summaries) · WCAG 2.2 (3.3.7 Redundant Entry, 2.5.8 Target Size, 2.4.11 Focus Not Obscured) · D-007.

| Step | Screen | Key content | HIG / WCAG rule applied |
|---|---|---|---|
| 1 of 5 | **Choose a session** | 5 large cards: Mini $175 · Portrait $300 · Couples $325 · Family $375 · Event $200/h (2 h min), each with length and photo count | Offer choices instead of text entry; targets ≥ 44 pt |
| 2 of 5 | **When and where** | Location list with facing hints ("Faces east: best at sunrise"), then a **compact native date picker** (min = tomorrow, max = 1 year), then a time-of-day segmented control. A live **Golden-hour card**: "Golden hour 5:01–5:51 PM · Arrive by 4:45 PM · Great · 86/100 · Gusts up to 15 mph", with an attribution line | Picker in context, no view switch; predictable values; live region announces one summary sentence |
| 3 of 5 | **Who's coming** | Adults and children steppers (Family capped at 6 people with an inline note), pets toggle, optional "What are the photos for?" | Defaults prefilled (2 adults); validate as values change |
| 4 of 5 | **Your details** | Name (+ optional "How do you say it?"), email (`type=email`, autocomplete), optional phone, preferred contact | Get info from the system (autofill); label every field; mark optional in words |
| 5 of 5 | **Review & deposit** | Everything editable in place. **Price summary**: total $375.00 · **Deposit today (30%, non-refundable) $112.50** · Balance on shoot day $262.50. One-sentence policy. Required checkbox "I agree to the deposit terms". Glass bottom bar: **"Pay $112.50 deposit"** + "Secure checkout by Stripe · Daniella Beltram Photography" | Line items for future payments; business name on the pay line; Next stays disabled until required data is there |
| — | Stripe hosted checkout | (Stripe's page; prefilled email) | Card data never in our app |
| — | **Deposit received** | "Deposit received · PB-20261221-K7Q3 · Balance $262.50 due on Dec 21 · Daniella will confirm your date by email", reschedule policy, "Add a backup date", then (Android) Install button / (iPhone) Add to Home Screen tip | HIG: confirmation page; never "Booked" before Daniella confirms |

## States that must exist

- **Offline at step 5:** Pay disabled, with the explanation "Paying needs a connection" and a **"Save my request and send it later"** button. (QA found that Enter can't submit when Pay is disabled, so the save needs its own button.)
- **Submit failed:** "We couldn't send your request. Nothing was charged. Please try again." Keep every field.
- **Date beyond 16 days:** the golden-hour card shows times, plus "Forecast opens 16 days before your date."
- **Weather looks Poor:** a soft nudge, "Consider a sunrise session or a backup date", never a blocker.

## Acceptance criteria (for frontend-engineer and qa-engineer)

1. Deposit and balance always match D-007 (tested in cents).
2. Nothing redirects to Stripe unless the Netlify Forms POST succeeded.
3. Back never loses data; the review step edits in place (WCAG 3.3.7).
4. Every target ≥ 44×44 CSS px; the focused field is never hidden behind the glass bar (WCAG 2.4.11, via `scroll-padding-bottom`).
5. axe: zero WCAG A/AA violations on every step (`knowledge/qa-engineer/examples/02-accessibility.spec.mjs`).
