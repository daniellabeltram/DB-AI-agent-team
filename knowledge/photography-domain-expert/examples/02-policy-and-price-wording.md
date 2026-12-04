# Worked example 2: client-facing price and policy wording

Tone: warm, clear, about grade 8; amounts exact; no surprises (Apple HIG payment guidance: disclose future payments, keep line items short, show a confirmation). The source of truth is D-007 (amended 2026-12-03: the owner's own price list and a 20% deposit). The final strings live in `src/content/policy.ts`; Dawn's wording there wins over this example.

## Session cards (step 1)

Eight cards, in this order. The prices come from `pricing.ts` cents, never typed by hand in a page.

- **Professional Headshots** · 1 hour · **$200** (choose Standard $200 or Rush $250 inside the wizard)
- **Engagement Photoshoot** · 2 hours · **$700**
- **Graduation** · 2 hours · **$550**
- **Adult Birthday Parties** · 4 hours · **$750**
- **Baby / Toddler Photography** · 2 hours · **$350**
- **Kids Birthday Parties** · 3 hours · **$500**
- **Residential Real Estate** · 2 hours · **$250**
- **School Plays** · 2 hours · **Price depends on package** · button **Request a quote**

No photo counts ("N edited photos") appear anywhere: the new list doesn't promise them.

## Review step (Engagement example)

> **Session total** · $700.00
> **Deposit today (20%, non-refundable)** · **$140.00**
> **Balance on shoot day** · $560.00
>
> Your deposit holds your date and counts toward your total. You can move it to a new date once if you let us know at least 48 hours before your session, and it moves for free if bad weather cancels an outdoor shoot.
>
> ☐ I agree to the deposit terms
>
> **[ Pay $140.00 deposit ]**  Secure checkout by Stripe · Daniella Beltram Photography

## Rush headshots (same card, one choice)

> Professional Headshots · 1 hour
> ( ) Standard · $200.00 · deposit today $40.00
> ( ) Rush · $250.00 · deposit today $50.00

## School Plays (quote request, no deposit)

> **School Plays** · 2 hours · Price depends on package
> No payment today. Tell us about your show and Daniella will reply with a quote.
> **[ Request a quote ]**
>
> After it sends: **Request received.** Daniella will reply with a quote.

No deposit summary, no terms checkbox, no Pay button, and never "Booked". The booking stays a request until Daniella answers.

## After payment

> **Deposit received.** Thank you! Your reference is PB-20261221-K7Q3.
> Daniella will confirm your date by email. Your balance of $560.00 is due on Mon, Dec 21.

## Words to avoid

| Avoid | Use instead |
|---|---|
| "Booked!" / "Confirmed!" before Daniella confirms | "Deposit received. Daniella will confirm your date by email." |
| "Retainer", "fee" | "Deposit (counts toward your total)" |
| "No refunds" alone, in small print | The full policy sentence above, before the Pay button |
| "Rain = free reschedule" | "Moves for free if bad weather cancels an outdoor shoot (Daniella makes the call)" |
| "30% deposit", "Mini", "Portrait", "Couples", "Family", "Event $200/hr" | The 20% deposit and the eight session names above (the v1 list is gone) |
| A price or deposit for School Plays | "Price depends on package" and "Request a quote" |
