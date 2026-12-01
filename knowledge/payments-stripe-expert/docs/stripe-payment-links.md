# Stripe Payment Links: what they are and how we use them

Sources (read 2026-11-30): https://docs.stripe.com/payment-links · https://docs.stripe.com/payment-links/customize · https://docs.stripe.com/api/payment-link/object

## Facts from the docs

- Payment Links let you "accept payments online without writing code": a link opens a **Stripe-hosted** payment page. They can sell a product or subscription, or take a donation.
- Payment methods: Payment Links can dynamically show **40+ payment methods**, managed in the Dashboard without code.
- Customization options: collect addresses and **phone numbers**; **custom fields** (types include a numbers-only field, up to 255 digits); **adjustable quantity** with optional **minimum and maximum**; custom text (the warning says up to **1,200 characters**).
- URL parameters for prefill: `prefilled_email`, `prefilled_promo_code` and `locale`, for example `https://buy.stripe.com/test_eVa3do41l4Ye6KkcMN?prefilled_email=jenny%40example.com&prefilled_promo_code=20off&locale=de`.
- The API object (`payment_link`) has fields such as `active`, `after_completion` (`hosted_confirmation` or `redirect`), `phone_number_collection`, `custom_fields`, `custom_text`, `currency`, `metadata` and `url` (e.g. `https://buy.stripe.com/test_...`). Create one with `POST /v1/payment_links` and `line_items[0][price]`. **We create ours in the Dashboard**, so no API key is needed.

## Our five links (D-007)

| Package | Unit price on the link | Quantity |
|---|---|---|
| Mini | $52.50 | fixed 1 |
| Portrait | $90.00 | fixed 1 |
| Couples | $97.50 | fixed 1 |
| Family | $112.50 | fixed 1 |
| Event | $60.00 per hour | **adjustable, minimum 2** and **maximum 8** (as built: `EVENT_MAX_HOURS = 8` in `src/lib/pricing.ts`; the Dashboard's adjustable-quantity max must match) |

**Event hours gap:** none of the documented URL parameters (`client_reference_id`, `prefilled_email`, `prefilled_promo_code`, `locale`, UTM codes) can preset the **quantity**. The client picks the hours again on Stripe's page, so they could pay for 2 hours after requesting 3. Mitigations: our page says "Choose {hours} hours on the next screen"; Daniella checks the paid quantity against the request; or move events to a Checkout Session created by a function (needs a Stripe key and an owner decision).

Product names say what is being paid, e.g. "Deposit · Portrait session (30%, non-refundable)". Put the deposit terms in the link's custom text so they also appear on Stripe's page.

## Why Payment Links fit PhotobookingTeam

- **No card data in our app**: Stripe hosts the whole payment page.
- **No Stripe API key in our app**: the links are public URLs, so nothing secret goes in Netlify env, `VITE_*` or the repo.
- Works on the Netlify Free plan with no extra function (D-005).
