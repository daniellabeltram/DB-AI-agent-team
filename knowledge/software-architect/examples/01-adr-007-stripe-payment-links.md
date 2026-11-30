# ADR-007: Take booking deposits with Stripe Payment Links

- **Status:** Accepted (owner decision D-007, 2026-11-30)
- **Deciders:** owner; drafted by `software-architect` with `payments-stripe-expert` and `security-expert`

## Context

PhotobookingTeam is a static PWA + Netlify Functions on the Netlify Free plan (D-001, D-005). Bookings are Netlify Forms submissions (D-002). The owner now wants a **30% non-refundable deposit at booking**, the balance on the shoot day, and **no card data in our app**.

## Decision

Use **five Stripe Payment Links** (one per package; Event = $60/hour with adjustable quantity, min 2), created in the Stripe Dashboard. After a successful Netlify Forms POST, the browser navigates to the package's link with `client_reference_id=<booking ref>` and `prefilled_email`. Stripe redirects to `/booking/deposit-received`. **No webhook and no Stripe key in v1**; the owner reconciles by booking reference and email in the Stripe and Netlify dashboards.

## Options considered

| Option | Card data in app | Stripe key in app | New code | Fit |
|---|---|---|---|---|
| **Payment Links (chosen)** | No (Stripe-hosted) | **None** | Small (URL builder) | Static-friendly, Free plan, least risk |
| Checkout Session from a Netlify Function | No (hosted) | Restricted key in env | Function + webhook | Exact quantities and metadata, but more to secure |
| Stripe Elements on our page | Card fields inside our page (Stripe iframe) | Publishable + secret | Most | Highest PCI and security surface; no benefit for a deposit |

## Consequences

- **+** No PCI-sensitive data or Stripe secrets in our systems; nothing to rotate; works offline-first except for the pay step.
- **+** Prices live in Stripe **and** in `src/lib` (amounts must match; a test reproduces the D-007 table).
- **−** No automatic "paid" status in the app: manual reconciliation (the upgrade path is the function + `checkout.session.completed` webhook option above).
- **−** Event hours can't be prefilled; the client re-selects the quantity on Stripe (copy reminds them; the owner checks).
- **−** Payment Link URLs are a money path: `src/content/payment-links.ts` is **deny-listed** for Agent Console proposals.
- **Open:** behavior when Daniella can't take the date (proposed: full refund in the Dashboard; Stripe doesn't return its fee); how the balance is paid.

## Sources

https://docs.stripe.com/payment-links · https://docs.stripe.com/payment-links/url-parameters · https://docs.stripe.com/payment-links/post-payment · https://docs.stripe.com/refunds · https://docs.stripe.com/keys-best-practices
