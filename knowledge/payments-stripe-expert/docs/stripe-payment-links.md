# Stripe Payment Links: what they are and how we use them

Sources (read 2026-11-30): https://docs.stripe.com/payment-links · https://docs.stripe.com/payment-links/customize · https://docs.stripe.com/api/payment-link/object

## Facts from the docs

- Payment Links let you "accept payments online without writing code": a link opens a **Stripe-hosted** payment page. They can sell a product or subscription, or take a donation.
- Payment methods: Payment Links can dynamically show **40+ payment methods**, managed in the Dashboard without code.
- Customization options: collect addresses and **phone numbers**; **custom fields** (types include a numbers-only field, up to 255 digits); **adjustable quantity** with optional **minimum and maximum**; custom text (the warning says up to **1,200 characters**).
- URL parameters for prefill: `prefilled_email`, `prefilled_promo_code` and `locale`, for example `https://buy.stripe.com/test_eVa3do41l4Ye6KkcMN?prefilled_email=jenny%40example.com&prefilled_promo_code=20off&locale=de`.
- The API object (`payment_link`) has fields such as `active`, `after_completion` (`hosted_confirmation` or `redirect`), `phone_number_collection`, `custom_fields`, `custom_text`, `currency`, `metadata` and `url` (e.g. `https://buy.stripe.com/test_...`). Create one with `POST /v1/payment_links` and `line_items[0][price]`. **We create ours in the Dashboard**, so no API key is needed.

## Our eight links (D-007, amended 2026-12-03: new price list and a 20% deposit)

One link per priced package id, each with a **fixed price and fixed quantity 1**. The deposit is 20% of the session total (plan `docs/plans/price-list-2026-12-plan.md`, PC-1).

| Package id | Session total | Unit price on the link (20%) | Quantity |
|---|---|---|---|
| `headshots` | $200 | $40.00 | fixed 1 |
| `headshots-rush` | $250 | $50.00 | fixed 1 |
| `engagement` | $700 | $140.00 | fixed 1 |
| `graduation` | $550 | $110.00 | fixed 1 |
| `adult-birthday` | $750 | $150.00 | fixed 1 |
| `baby-toddler` | $350 | $70.00 | fixed 1 |
| `kids-birthday` | $500 | $100.00 | fixed 1 |
| `real-estate` | $250 | $50.00 | fixed 1 |

**School Plays has no link.** It has no fixed price, so it is a quote request: the booking form is submitted to Netlify Forms and Daniella replies with a quote. There is no deposit, no redirect to Stripe and no `/booking/deposit-received` visit (PC-3).

**No quantity gap any more.** The v1 Event link used adjustable quantity (hours), and none of the documented URL parameters (`client_reference_id`, `prefilled_email`, `prefilled_promo_code`, `locale`, UTM codes) can preset the quantity. With fixed quantity 1 on every link, the client has nothing to re-choose, and Daniella checks the paid amount against `deposit_cents` in the booking. Don't bring back adjustable quantity without a Checkout Session created by a function (needs a Stripe key and an owner decision).

**Rush** is its own package id with its own link (one link per price, no new form field). That design is a proposal until Penny confirms it.

The five v1 links (mini, portrait, couples, family, event) should be **deactivated** in the Dashboard if they were ever created.

Product names say what is being paid, e.g. "Deposit · Engagement Photoshoot (20%, non-refundable)". Put the deposit terms in the link's custom text so they also appear on Stripe's page.

## Why Payment Links fit PhotobookingTeam

- **No card data in our app**: Stripe hosts the whole payment page.
- **No Stripe API key in our app**: the links are public URLs, so nothing secret goes in Netlify env, `VITE_*` or the repo.
- Works on the Netlify Free plan with no extra function (D-005).
