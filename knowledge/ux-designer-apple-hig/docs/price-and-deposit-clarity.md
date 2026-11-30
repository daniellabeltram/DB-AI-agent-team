# Clear price and deposit summaries

Sources (read 2026-11-30): https://developer.apple.com/design/human-interface-guidelines/apple-pay · https://docs.stripe.com/payment-links/post-payment · `docs/decisions.md` D-007

## HIG payment-sheet rules we borrow

- **Line items explain** pending costs and **future payments**; keep them short and on one line.
- **Disclose costs that come after authorization.** For us, that's the balance due on the shoot day.
- **Business name on the pay line**, matching the card statement.
- **Show a confirmation or thank-you page** saying what happens next.

## Our wording (D-007)

- Line items: "Session total" · **"Deposit today (30%, non-refundable)"** · "Balance on shoot day".
- Policy sentence, **before** the button: "Your deposit holds your date and counts toward your total. Move it once with 48 hours' notice, or free if bad weather cancels your outdoor shoot."
- A required checkbox, "I agree to the deposit terms". Its error text: "Please agree to the deposit terms."
- Button: "Pay $112.50 deposit" (the amount is always in the button).
- After Stripe's hosted page (redirect, Stripe post-payment docs): **"Deposit received"**, the reference, the balance and date, "Daniella will confirm your date by email". **Never "Booked"** before she confirms.

## Never

- A price that changes after the review step without saying so.
- "Non-refundable" hidden in small print or only on Stripe's page.
- A Pay button without an amount.
