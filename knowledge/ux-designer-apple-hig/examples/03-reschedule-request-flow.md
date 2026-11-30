# Worked example 3: asking to move a session (D-007)

A small flow reached from the link in Daniella's confirmation email (`/booking/move?ref=PB-…`). The app only **collects the request and shows what the policy means**; Daniella confirms by email. No calendar, no refunds in the app.

## Screen: "Move your session"

1. **Header:** "Family · Mon, Dec 21, 4:45 PM · Key Biscayne · Ref PB-20261221-K7Q3"
2. **Why are you moving?** (radio group in a `<fieldset>`)
   - "Bad weather is forecast for my outdoor session"
   - "Something came up"
3. **The app explains the outcome before they send**, using the same rules as `knowledge/payments-stripe-expert/examples/03-reschedule-eligibility.mjs`:

| Situation | Message (live region, polite) |
|---|---|
| ≥ 48 h before, first move | "You can move your deposit to a new date once. This uses your one move." |
| < 48 h before, not weather | "It's less than 48 hours before your session, so the deposit can't be moved under our policy. Daniella will reply to talk it through." |
| Already moved once | "Your deposit has already been moved once, so it can't be moved again under our policy. Daniella will reply." |
| Weather, outdoor | "Bad weather moves are free and don't use your one move. Daniella makes the final call." Shows the **Golden-hour card** for the session with the forecast reasons, e.g. "Thunderstorms forecast · 70% chance of rain" |
| Weather, indoor event | "Weather moves apply to outdoor shoots." |

4. **Up to 3 preferred new dates** (native date inputs, min = tomorrow), each with its own golden-hour summary.
5. **Send request** → "Request sent. Daniella will confirm your new date by email."

## Rules applied

- Be clear and honest **before** the action (HIG: disclose costs and consequences; no surprises).
- Don't make people retype: the reference, package and location are prefilled (WCAG 3.3.7).
- Never use red-only states. The "can't be moved" message is text first, with an icon.
- The request goes to Netlify Forms (`name="move-request"`, a new blueprint) and contains no new personal data beyond the booking ref.
