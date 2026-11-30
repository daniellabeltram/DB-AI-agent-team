# Stripe Payment Links: the architecture-relevant facts

Sources (read 2026-11-30): https://docs.stripe.com/payment-links · https://docs.stripe.com/payment-links/url-parameters · https://docs.stripe.com/payment-links/customize · https://docs.stripe.com/payment-links/post-payment · https://docs.stripe.com/security/guide · https://docs.stripe.com/keys-best-practices

- A Payment Link opens a **Stripe-hosted** payment page. It needs no code and no API key on our side when it's created in the Dashboard.
- **Reconciliation hook:** `client_reference_id` (alphanumeric, `-`, `_`, ≤ 200; invalid values silently dropped; no sensitive data) is attached to the Checkout Session and sent in the **`checkout.session.completed`** webhook.
- **Prefill:** `prefilled_email` (editable by the client), `prefilled_promo_code` and `locale`. **No documented parameter for quantity.**
- **Customization:** adjustable quantity (min/max), custom fields, phone collection, custom text (≤ 1,200 characters).
- **After payment:** a hosted confirmation or a **redirect** (optionally with `{CHECKOUT_SESSION_ID}`). UTM codes pass through to the redirect.
- **Fulfillment options:** Dashboard and email notifications, a partner (e.g. Zapier), or the API plus webhooks. Bank-debit methods can take 2–14 days to confirm.
- **PCI:** "Anyone involved with the processing, transmission, or storage of card data must comply with PCI DSS." Hosted links keep card data off our systems.
- **Keys:** secret keys server-side only; restricted keys; rotate; none in code. **We hold none in v1.**

Upgrade path (needs an owner decision): a `stripe-webhook` Netlify Function (sync, ≤ 60 s) that verifies the signature, then records `{ booking_ref, amount, quantity }` in Blobs (no PII), to show "Deposit paid" in Daniella's tools.
