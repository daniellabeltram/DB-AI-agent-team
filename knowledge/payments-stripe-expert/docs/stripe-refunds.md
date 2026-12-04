# Refunds (and why deposits are normally non-refundable)

Source (read 2026-11-30): https://docs.stripe.com/refunds

- **Dashboard:** Payments → overflow menu (⋯) → **Refund payment**. The default is a full refund; enter a smaller amount for a partial refund. Pick a reason; **Other** needs a note.
- **API:** Refunds API. You can issue more than one refund against a charge, but **never more than the original amount**.
- The customer sees the credit about **5–10 business days** later, depending on their bank.
- Eligible card refunds can be **cancelled in the Dashboard within 30 minutes**.
- **"Stripe's processing fees from the original transaction aren't returned."**
- A refund can fail (closed account, card problem); the money returns to the Stripe balance, which can take up to 30 days. `failure_reason` values include `charge_for_pending_refund_disputed`, `declined`, `expired_or_canceled_card`, `insufficient_funds`, `lost_or_stolen_card`, `merchant_request` and `unknown`.
- If a customer disputes a charge while a refund is pending, Stripe recommends accepting or challenging the dispute rather than refunding, to avoid paying twice.

## Our policy (D-007)

- Deposits (20% of the session total) are **non-refundable**; moving the deposit is the remedy (once with ≥ 48 h notice, or free for bad weather on outdoor shoots).
- **Open owner question:** if Daniella can't take the requested date (no calendar, D-003), we propose a **full refund** if no other date suits. It's done manually in the Dashboard by Daniella. Fees aren't returned, so it costs her the processing fee.
- The app never issues refunds (it has no key) and never promises them.
