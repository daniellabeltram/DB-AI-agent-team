# Payment Link URL parameters: tracking and prefill

Sources (read 2026-11-30): https://docs.stripe.com/payment-links/url-parameters · https://docs.stripe.com/payment-links/customize

## `client_reference_id` (reconciliation)

- "Use `client_reference_id` to attach a unique string of your choice to the Checkout Session. This can be a customer ID or a cart ID (or similar)."
- It is **sent in the `checkout.session.completed` webhook** after payment.
- Syntax: **alphanumeric characters, dashes, or underscores, any value up to 200 characters**. "Invalid values are silently dropped, but your payment page continues to work as expected."
- Stripe's warning: links "might show up in unexpected places", so the value must **not include sensitive information or secrets**. Only share links with URL parameters with the intended recipient.
- **Ours:** the booking reference, e.g. `PB-20261221-K7Q3`, validated with `^[A-Za-z0-9_-]{1,200}$` before we build the URL. It never contains a name or email.

## `prefilled_email`

- "Use `prefilled_email` to enter an email address on the payment page automatically. Your end customer can still edit this field."
- It must be a valid email; invalid values are ignored. Stripe recommends **percent-encoding** it (`URLSearchParams` does this, e.g. `alex+shoot@example.com` → `alex%2Bshoot%40example.com`).

## UTM codes

`utm_source`, `utm_content`, `utm_medium`, `utm_term` and `utm_campaign`. Alphanumeric, dashes or underscores, **≤ 150 characters**. Invalid values are discarded. They're passed on to the redirect URL only when confirmation behavior is `redirect`. Optional for us (e.g. `utm_source=pwa`).

## Order of operations in the app

1. Validate the form, then submit it to Netlify Forms (with `booking_ref`, `package`, `deposit_cents`, `balance_cents`, `terms_accepted`).
2. **Only if the response is OK**, `location.assign(paymentLinkUrl(...))`.
3. Never log the final URL: it contains the email (PII).
4. `school-play` is a quote request: it submits the form (step 1) and stops. It has no Payment Link, so step 2 never runs for it.
