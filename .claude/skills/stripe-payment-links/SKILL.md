---
name: stripe-payment-links
description: How PhotobookingTeam takes the 20% booking deposit with Stripe Payment Links - one Stripe-hosted fixed-price link per priced package (School Plays is a quote request with no link), the client_reference_id and prefilled_email URL parameters, redirect after payment, reconciliation in the Dashboard, refunds, and why the app holds no Stripe key or card data. Use when building or reviewing anything that sends a client to pay, shows payment status, or touches refunds.
user-invocable: false
---

# Stripe Payment Links (S26)

Owner: `payments-stripe-expert`. Shared by `security-expert`, `frontend-engineer` and `qa-engineer`.

Sources: https://docs.stripe.com/payment-links · https://docs.stripe.com/payment-links/url-parameters · https://docs.stripe.com/payment-links/customize · https://docs.stripe.com/payment-links/post-payment · https://docs.stripe.com/refunds · https://docs.stripe.com/keys-best-practices · `docs/decisions.md` D-007. Read `knowledge/payments-stripe-expert/` first.

## Setup (Stripe Dashboard, done by the owner)

One link per priced package id (PC-1). Every link has a **fixed price and a fixed quantity of 1**.

| Link (package id) | Product name on Stripe | Price (20% deposit) |
|---|---|---|
| headshots | Deposit · Professional Headshots (20%, non-refundable) | $40.00 |
| headshots-rush | Deposit · Professional Headshots, rush | $50.00 |
| engagement | Deposit · Engagement Photoshoot | $140.00 |
| graduation | Deposit · Graduation | $110.00 |
| adult-birthday | Deposit · Adult Birthday Party | $150.00 |
| baby-toddler | Deposit · Baby / Toddler Photography | $70.00 |
| kids-birthday | Deposit · Kids Birthday Party | $100.00 |
| real-estate | Deposit · Residential Real Estate | $50.00 |

- **School Plays has no link.** It is a quote request with no online deposit (PC-3), so there is nothing to pay and no redirect to Stripe. `PAYMENT_LINKS` is a `Record<PricedPackageId, string>`, so the type has no `school-play` key.
- **Rush is its own link** (one link per price, no new form field). That design is a proposal until Penny confirms it in Wave 1 of `docs/plans/price-list-2026-12-plan.md`.
- **Old links:** the five v1 links (mini, portrait, couples, family, event) should be deactivated in the Dashboard if they were ever created. Setup steps: `docs/stripe-setup-checklist.md`.
- **After the payment → Redirect** to `https://<site>/booking/deposit-received`. Stripe can also add `{CHECKOUT_SESSION_ID}` to the URL, but we don't need it because we have no key to look it up.
- Turn on email receipts, and **email notifications for all successful payments** (Dashboard → Personal details).
- Optionally put the deposit terms in the Payment Link's custom text (≤ 1,200 characters).
- Store the eight URLs in `src/content/payment-links.ts`. That file is **deny-listed** for Agent Console proposals; only a human edits it.

## Building the URL (browser, after the Netlify Forms submit succeeds)

```ts
const REF = /^[A-Za-z0-9_-]{1,200}$/;            // Stripe: alphanumeric, dash, underscore, ≤ 200; invalid → silently dropped
export function paymentLinkUrl(base: string, bookingRef: string, email: string): string {
  if (!REF.test(bookingRef)) throw new Error("bad booking ref");
  const url = new URL(base);
  if (url.origin !== "https://buy.stripe.com") throw new Error("not a Stripe Payment Link");
  url.searchParams.set("client_reference_id", bookingRef);
  url.searchParams.set("prefilled_email", email); // URLSearchParams percent-encodes it
  return url.toString();
}
```

- `client_reference_id` must never contain personal data or secrets (Stripe warns links can show up in unexpected places). Use the booking reference only, e.g. `PB-20261221-K7Q3`.
- `prefilled_email` is only a prefill; the client can change it on Stripe's page.
- **No quantity to prefill.** Every link has a fixed price and quantity 1 (the old Event hours link is gone), so the client has nothing to re-choose on Stripe's page. Daniella checks the paid amount against the booking's `deposit_cents`.
- Never build the link before the form submit has succeeded.
- `school-play` never reaches this function: quote requests submit the form and stop.

## Reconciliation (no webhook in v1)

The client reference is attached to the Checkout Session. Daniella matches the Stripe payment to the Netlify Forms booking by **booking reference + email**. Upgrade path: a Netlify Function receiving `checkout.session.completed` (needs a **restricted** Stripe key + webhook signature secret in env, and a security review).

## Refunds (owner's manual action in the Dashboard)

Payments → ⋯ → **Refund payment** (full or partial; the reason is required). It takes about **5–10 business days** to reach the customer. A card refund can be cancelled within 30 minutes. **Stripe's processing fees aren't returned.** Policy: deposits are non-refundable (D-007), except the proposed "Daniella can't take the date" case (open question).

## Never

- A Stripe secret or publishable key in the repo, the bundle or `VITE_*`.
- Collecting card numbers in our own forms (Stripe's hosted page does that).
- Logging full Payment Link URLs with `prefilled_email` (that's PII).
- Showing "Booked" because the deposit was paid; Daniella still confirms the date.
