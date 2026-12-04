---
name: pricing-deposit-policy
description: Daniella Beltram Photography's price list (the eight sessions from her own site), the 20% non-refundable deposit math in whole cents, the balance due on the shoot day, the quote-request rule for School Plays, and the reschedule rules (one move with 48 hours notice, free weather move for outdoor shoots). Use when showing prices, computing deposits or balances, writing policy text, or deciding whether a deposit can be moved.
user-invocable: false
---

# Pricing and deposit policy (S27)

Owner: `photography-domain-expert`. Shared by `payments-stripe-expert`, `ux-designer-apple-hig`, `frontend-engineer` and `qa-engineer`.

Source of truth: `docs/decisions.md` **D-007** (amended 2026-12-03: new price list, 20% deposit) and the pinned contract PC-1 to PC-7 in `docs/plans/price-list-2026-12-plan.md`. If `docs/decisions.md` and this skill ever differ, the decision wins: fix the skill.

## Price list (cents are the unit in code)

| id | Session | Length | Total | Deposit 20% | Balance on shoot day | Setting (PC-5) |
|---|---|---|---|---|---|---|
| `headshots` | Professional Headshots | 1 h | 20000 | **4000** | 16000 | either |
| `headshots-rush` | Professional Headshots, rush | 1 h | 25000 | **5000** | 20000 | either |
| `engagement` | Engagement Photoshoot | 2 h | 70000 | **14000** | 56000 | outdoor |
| `graduation` | Graduation | 2 h | 55000 | **11000** | 44000 | outdoor |
| `adult-birthday` | Adult Birthday Parties | 4 h | 75000 | **15000** | 60000 | either |
| `baby-toddler` | Baby / Toddler Photography | 2 h | 35000 | **7000** | 28000 | either |
| `kids-birthday` | Kids Birthday Parties | 3 h | 50000 | **10000** | 40000 | either |
| `real-estate` | Residential Real Estate | 2 h | 25000 | **5000** | 20000 | indoor |
| `school-play` | School Plays | 2 h | **no fixed price** | none | none | indoor |

- **School Plays is a quote request.** No total, no deposit, no Payment Link, no terms checkbox and no Pay step. Daniella replies with a quote. Show "Price depends on package" and the button "Request a quote". Never say "Booked".
- **Rush** is its own package id with its own fixed price and Payment Link (the wizard offers Standard $200 / Rush $250 inside Headshots). Setting values and the rush design are proposals until Dawn and Penny confirm them (plan PC-1, PC-5).
- **No photo counts and no per-hour pricing.** The old Mini, Portrait, Couples, Family and Event ($200/h) are gone, and so are Event hours. Every priced session has a fixed total.

```js
const DEPOSIT_PERCENT = 20;
const deposit = (totalCents) => Math.round((totalCents * DEPOSIT_PERCENT) / 100); // whole cents
const balance = (totalCents) => totalCents - deposit(totalCents);
// Every total above is a multiple of $50, so the deposit is exact and nothing rounds.
```

Show money with `Intl.NumberFormat("en-US", { style: "currency", currency: "USD" })`. Never use floating-point dollars in logic.

## Reschedule rules (unchanged by the 20% amendment)

| Situation | Outcome |
|---|---|
| Client asks to move **≥ 48 h** before the session start, first move | Deposit moves to the new date (uses the one move) |
| Client asks **< 48 h** before, not weather | Deposit **forfeited** |
| Second client move | Deposit **forfeited** |
| **Bad weather cancels an outdoor shoot** (Daniella's call) | Deposit moves **free**: doesn't use the one move, no notice needed |
| No-show | Deposit forfeited |
| Daniella can't take the requested date | **Open question.** Proposal: offer other dates, otherwise a full refund |

- Measure 48 hours from the **session start time in America/New_York**, to the moment the request reaches Daniella.
- The free weather move applies **only when the shoot is outdoor**. Use the package's setting (PC-5); for `either` packages the questionnaire's `indoor_outdoor` answer is the evidence.
- Proposed weather guideline (owner to confirm): thunderstorm code 95/96/97/99, or rain chance ≥ 60%, or score < 40 in the session window.

## Wording (client-facing)

"Your 20% deposit holds your date and is non-refundable. It counts toward your total. You can move it to a new date once if you let us know at least 48 hours before your session, and it moves for free if bad weather cancels an outdoor shoot. The balance is due on the day of your shoot."

Show this **before** the Pay button, with a required "I agree to the deposit terms" checkbox, and again on the Deposit received page. Quote requests have no deposit, so none of this text appears for School Plays.
