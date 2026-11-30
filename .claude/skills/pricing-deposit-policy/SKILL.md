---
name: pricing-deposit-policy
description: Daniella Beltram Photography's price list, the 30% non-refundable deposit math in whole cents, the balance due on the shoot day, and the reschedule rules (one move with 48 hours notice, free weather move for outdoor shoots). Use when showing prices, computing deposits or balances, writing policy text, or deciding whether a deposit can be moved.
user-invocable: false
---

# Pricing and deposit policy (S27)

Owner: `photography-domain-expert`. Shared by `payments-stripe-expert`, `ux-designer-apple-hig`, `frontend-engineer` and `qa-engineer`.

Source of truth: `docs/decisions.md` **D-007**.

## Price list (cents are the unit in code)

| id | Session | Total | Length | Photos | Deposit 30% | Balance on shoot day |
|---|---|---|---|---|---|---|
| `mini` | Mini | 17500 | 30 min | 10 | **5250** | 12250 |
| `portrait` | Portrait | 30000 | 1 h | 25 | **9000** | 21000 |
| `couples` | Couples | 32500 | 1 h | 30 | **9750** | 22750 |
| `family` | Family (up to 6 people) | 37500 | 1 h | 35 | **11250** | 26250 |
| `event` | Event, per hour | 20000/h | **min 2 h** | — | **6000/h** (2 h = 12000) | 14000/h (2 h = 28000) |

```js
const deposit = (totalCents) => Math.round((totalCents * 30) / 100); // whole cents
const balance = (totalCents) => totalCents - deposit(totalCents);
// event: total = 20000 * hours, hours = integer >= 2
```

Show money with `Intl.NumberFormat("en-US", { style: "currency", currency: "USD" })`. Never use floating-point dollars in logic.

## Reschedule rules

| Situation | Outcome |
|---|---|
| Client asks to move **≥ 48 h** before the session start, first move | Deposit moves to the new date (uses the one move) |
| Client asks **< 48 h** before, not weather | Deposit **forfeited** |
| Second client move | Deposit **forfeited** |
| **Bad weather cancels an outdoor shoot** (Daniella's call) | Deposit moves **free**: doesn't use the one move, no notice needed |
| No-show | Deposit forfeited |
| Daniella can't take the requested date | **Open question.** Proposal: offer other dates, otherwise a full refund |

- Measure 48 hours from the **session start time in America/New_York**, to the moment the request reaches Daniella.
- Proposed weather guideline (owner to confirm): thunderstorm code 95/96/97/99, or rain chance ≥ 60%, or score < 40 in the session window.

## Wording (client-facing)

"Your 30% deposit holds your date and is non-refundable. It counts toward your total. You can move it to a new date once if you let us know at least 48 hours before your session, and it moves for free if bad weather cancels an outdoor shoot. The balance is due on the day of your shoot."

Show this **before** the Pay button, with a required "I agree to the deposit terms" checkbox, and again on the Deposit received page.
