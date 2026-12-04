# Intake questions and the price list

Sources (read 2026-11-30; price list updated 2026-12-04 from the owner's own site, relayed in `docs/plans/price-list-2026-12-plan.md`): https://oto.photo/guides/photography-client-questionnaire · https://www.iris-works.com/questions-portrait-questionnaire · https://rebeccaricephoto.com/2026/05/08/photography-client-questionnaire-family-sessions/ · https://www.slagterphotography.com/family-session-questionnaire · `docs/decisions.md` D-007 · https://docs.stripe.com/refunds

## Intake (oto.photo guide)

- Ten core questions cover almost any session: who will be in the photos (full names and how to say them; ages for children; pets), what the photos are for, the **3–5 must-have shots**, anything to avoid, date/start time/meeting place (confirm), wardrobe and outfit changes, comfort and accessibility needs (walking distance, seating, nap and feeding times, breaks), and deadlines.
- **When to send:** after the booking is confirmed (contract and deposit in), not with the first reply. Portrait, family and couples: about 2 weeks before, answers back a week before. Branding and headshots: 2–3 weeks before. Weddings and events: a short round at booking, the full one 6–8 weeks before.
- **Keep it short:** ask only what changes the plan; prefill what's known and ask to confirm; concrete questions; mark the optional ones; about ten questions on one screen, about five minutes.
- Other good questions: "What worries do you have about your photo session?" (Slagter); "Anything special you'd like me to know about your family?" (Rebecca Rice); "How did you two meet?" (Iris Works, couples).

## Price list and deposit (D-007, owner decision; amended 2026-12-03)

The owner replaced the v1 packages with the sessions on her own site and lowered the deposit from 30% to **20%** (plan `docs/plans/price-list-2026-12-plan.md`, PC-1). The decision text in `docs/decisions.md` wins if it differs from this table.

| Session | Price | Length | Deposit today (20%) | Balance on the day |
|---|---|---|---|---|
| Professional Headshots | $200 | 1 hr | $40.00 | $160.00 |
| Professional Headshots, rush | $250 | 1 hr | $50.00 | $200.00 |
| Engagement Photoshoot | $700 | 2 hr | $140.00 | $560.00 |
| Graduation | $550 | 2 hr | $110.00 | $440.00 |
| Adult Birthday Parties | $750 | 4 hr | $150.00 | $600.00 |
| Baby / Toddler Photography | $350 | 2 hr | $70.00 | $280.00 |
| Kids Birthday Parties | $500 | 3 hr | $100.00 | $400.00 |
| Residential Real Estate | $250 | 2 hr | $50.00 | $200.00 |
| School Plays | **Quote request** | 2 hr | none (no online deposit) | none |

- No photo counts, no hourly pricing and no "up to 6 people" cap any more. Every priced session has a fixed total.
- School Plays: the page says "Price depends on package", the button is "Request a quote", and the confirmation says "Request received" and that Daniella will reply with a quote. It never says "Booked".
- Rush is its own package with its own fixed price (a proposal until Penny confirms). Which sessions are outdoor, indoor or either (PC-5) decides when the free weather move applies; Dawn confirms the values in `src/content/policy.ts`.
- The deposit is **non-refundable**. It moves **once** with **≥ 48 h** notice; it moves **free** when bad weather cancels an outdoor shoot (Daniella's call).
- If a refund is ever given (open question: Daniella can't take the date), Stripe **doesn't return its processing fees**, and the money takes about **5–10 business days** to reach the client (Stripe refunds docs).
