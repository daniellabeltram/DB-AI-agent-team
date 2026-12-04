# ADR-007: Take booking deposits with Stripe Payment Links

- **Status:** Accepted (owner decision [D-007](../decisions.md), 2026-11-30); **amended 2026-12-03 by D-007 A1** (see "Amendment A1" below, which wins where it differs)
- **Deciders:** owner. Written by `payments-stripe-expert` (Penny), based on the `software-architect` draft, with `security-expert` rules.
- **Implements:** plan contract C-2 (prices in cents) and the `booking_ref` rule in C-1

## Amendment A1 (2026-12-03): eight fixed-price links, 20%, School Plays by quote

Requested by the owner on 2026-12-03 (D-007 amendment A1; plan `docs/plans/price-list-2026-12-plan.md`). It takes effect with the owner's reviewed commit. Where this section and the original decision below differ, this section wins.

1. **Eight Stripe Payment Links**, one per priced package, each a one-time USD price with **quantity fixed at 1**: Professional Headshots $40.00, Professional Headshots rush $50.00, Engagement $140.00, Graduation $110.00, Adult Birthday $150.00, Baby / Toddler $70.00, Kids Birthday $100.00, Residential Real Estate $50.00. Each is its own Stripe product. **No link has adjustable quantity**, so the old "Event hours can't be prefilled" gap is gone. See [the setup checklist](../stripe-setup-checklist.md).
2. **Amounts** in `src/lib/pricing.ts`: `DEPOSIT_PERCENT = 20`, `deposit = round(total × 20 / 100)`, `balance = total − deposit`, all exact in whole cents. `PRICED_PACKAGE_IDS` (eight) and `QUOTE_PACKAGE_IDS` (`school-play`) split `PACKAGE_IDS`. `quote()` and `paymentLinkUrl()` take a `PricedPackageId`, so School Plays has no price and no link **by type**, and both throw for it at run time.
3. **Rush is a separate package** (`headshots-rush`), not an option on one link: a Payment Link has one fixed price per line item and our URL can't preset a choice, so one link per price is the only way the amount paid always matches the request.
4. **School Plays is a quote request** (`school-play`): the Netlify Forms submit is the last step. No amounts, no deposit-terms checkbox, no Stripe, no `/booking/deposit-received`. The schema requires the three amounts and `terms_accepted` to be empty for it, and the email subject says "Quote request" instead of "Booking request".
5. **Form contract unchanged** (D-002): `event_hours` stays in C-1 and the blueprint but must be empty (`event_hours.not_allowed`). The Family "up to 6 people" rule is gone with the Family package.
6. **Stored package** (`lastBookingPackage`): a priced package id only, no `:` suffix. Old values (`family`, `event:3`) read as `packageId: null`, and the page shows its generic text.
7. Decisions 3, 4, 5 (origin and reference checks), 6, 7, 8, 9 and 10 below are **unchanged**.

Consequences of A1: **+** no quantity mismatch to reconcile; every amount paid is fixed by the link. **−** Eight links to keep in step with `pricing.ts` instead of five. **−** Two links charge the same $50.00, so reconciliation checks the Stripe product name, not only the amount. **−** A School Plays deposit (after the quote) happens outside the app (open question 5 in D-007 A1).

## Context

PhotobookingTeam is a static PWA with Netlify Functions on the Netlify Free plan (D-001, D-005). Booking requests are Netlify Forms submissions (D-002), and the owner gets an email for each one (D-003). The owner wants a **30% non-refundable deposit at booking**, the balance on the shoot day, and **no card data or Stripe key in our app**.

## Decision

1. **Five Stripe Payment Links**, created by hand in the Stripe Dashboard: Mini $52.50, Portrait $90.00, Couples $97.50, Family $112.50, and Event $60.00 per hour with **adjustable quantity, min 2, max 8**. All are one-time USD prices. See [the setup checklist](../stripe-setup-checklist.md).
2. **Amounts in whole cents** in `src/lib/pricing.ts`: `deposit = round(total × 30 / 100)`, `balance = total − deposit`, and Event total `= 20000 × hours` with integer hours 2–8. `tests/unit/pricing.test.ts` reproduces the D-007 table exactly.
3. **Booking reference** `PB-<YYYYMMDD>-<4 chars>` from Web Crypto (`src/lib/booking-ref.ts`). It contains no personal data, matches C-1 and Stripe's `client_reference_id` rule `^[A-Za-z0-9_-]{1,200}$`, and is kept in `sessionStorage` so a retried submit reuses it.
4. **Order of operations in the browser:** validate → `POST /` to Netlify Forms → **only on a 2xx** store the ref and package (no PII) and `location.assign(paymentLinkUrl(pkg, { bookingRef, email }))`. A failed or offline submit never goes to Stripe.
5. `paymentLinkUrl()` in `src/content/payment-links.ts` accepts only a plain `https://buy.stripe.com/<id>` base (no credentials, port, extra path, query or hash). It sets exactly `client_reference_id` and `prefilled_email` (percent-encoded; left out if it isn't an email), and throws on any other reference. The returned URL contains the email, so **it is never logged or stored**.
6. Stripe **redirects** to `/booking/deposit-received`. That page can't prove a payment (no webhook). It shows only what this tab stored at submit time (reference, and the balance computed from package and hours). If nothing is stored, it shows neutral wording ("If you've just paid, Daniella will confirm your date by email"). It never says "Booked" or "Confirmed".
7. **No webhook and no Stripe key in v1.** Daniella reconciles by booking reference and email in the Stripe and Netlify dashboards, and checks Event quantity against the requested hours.
8. **Reschedule eligibility** (`src/lib/reschedule.ts`): one client move with ≥ 48 h notice, measured from the session start in America/New_York (DST-correct). A free weather move applies when Daniella decides bad weather cancels an **outdoor** shoot; it doesn't use the one move. Otherwise the deposit is forfeited. The app only reports eligibility ("Weather move available"). It never moves or refunds anything.
9. **Refunds** are a manual Dashboard action by the owner (5–10 business days to arrive; Stripe's fee isn't returned). The app has no key and never promises a refund.
10. `src/content/payment-links.ts` is **deny-listed** for Agent Console proposals and has only type imports, so no allowed path can change where payments go.

## Options considered

| Option | Card data in app | Stripe key in app | New code | Fit |
|---|---|---|---|---|
| **Payment Links (chosen)** | No (Stripe-hosted) | **None** | Small (URL builder) | Static-friendly, Free plan, least risk |
| Checkout Session from a Netlify Function | No (hosted) | Restricted key in env | Function + webhook | Exact Event quantity and metadata, but more to secure |
| Stripe Elements on our page | Card fields in our page (Stripe iframe) | Publishable + secret | Most | Highest PCI and security surface, no benefit for a deposit |

## Consequences

- **+** No card data and no Stripe secret in our systems. Nothing to rotate. Works on the Free plan with no extra function.
- **+** One small, fully tested money path (`pricing.ts` and `payment-links.ts`, 100% line and branch coverage).
- **−** Prices live in two places, Stripe and `src/lib/pricing.ts`, and must match. The checklist and a pricing test guard the code side; the owner's test-mode run guards the Stripe side.
- **−** No automatic "paid" status: reconciliation is manual.
- **−** **Event hours can't be prefilled.** The client re-selects the quantity on Stripe (2–8), and could pay for a different number of hours than requested. Mitigations: the same 2–8 range in the app and on the link; the line "Choose N hours on the next screen" right before Pay; and Daniella checks the paid quantity during reconciliation (checklist §5). The Checkout Session option above would close this gap.
- **−** `src/lib/pricing.ts` isn't deny-listed, so a console proposal could change an amount shown in the app (not where payment goes). `qa-engineer`'s price guard and `security-expert`'s money-path banner on proposals cover this.

## Upgrade path (needs an owner decision and a `security-expert` review)

A sync Netlify Function `stripe-webhook` receives `checkout.session.completed`. It verifies the Stripe signature with the webhook signing secret, uses a **restricted** key only if it needs to read anything, keeps both in Netlify env (Functions scope, secret), and records `{ booking_ref, amount_total, quantity }` (no PII) for Daniella. This would also allow an automatic Event quantity check.

## Sources

https://docs.stripe.com/payment-links · https://docs.stripe.com/payment-links/url-parameters · https://docs.stripe.com/payment-links/customize · https://docs.stripe.com/payment-links/post-payment · https://docs.stripe.com/refunds · https://docs.stripe.com/keys-best-practices
