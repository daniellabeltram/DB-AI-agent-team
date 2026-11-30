# Clear price and deposit summaries (HIG payment guidance)

Source: https://developer.apple.com/design/human-interface-guidelines/apple-pay (read 2026-11-30). We don't use Apple Pay directly (Stripe's hosted page may offer it), but its payment-sheet rules are the clearest Apple guidance for showing money.

## What the HIG says

- **Use line items to explain** additional charges, discounts, **pending costs**, recurring payments and **future payments**. Don't list every product.
- **Keep line items short**: specific, understandable at a glance, ideally one line.
- **Clearly disclose when people may incur additional costs after payment authorization**, and mark unknown amounts as pending.
- **Provide a business name** after "Pay" on the total line, the same name people will see on their statement (e.g. "Pay [Business_Name]").
- **Display an order confirmation or thank-you page** after payment, with what happens next.

## Applied to our deposit (D-007)

| Line | Text | Why |
|---|---|---|
| Session total | "Session total (1 hr, up to 6 people, 35 photos) · $375.00" | What they're buying |
| **Deposit today** | "**Deposit today (30%, non-refundable) · $112.50**" | The only amount charged now; bold |
| Future payment | "Balance on shoot day · $262.50" | HIG: disclose future payments |
| Policy | One sentence: move once with 48 h notice, free for bad weather | No surprises later |
| Button | "Pay $112.50 deposit" + "Secure checkout by Stripe · Daniella Beltram Photography" | Amount + business name, as on the statement |
| After payment | "Deposit received", the balance, "Daniella will confirm your date by email" | HIG: confirmation page |

Visual spec: `examples/03-price-summary-card.html`. Amounts are monospaced (`tabular-nums`), right-aligned, and the deposit row is the strongest weight on the card.
