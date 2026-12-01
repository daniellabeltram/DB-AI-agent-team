---
name: stripe-payment-links
description: How PhotobookingTeam takes the 30% booking deposit with Stripe Payment Links - one Stripe-hosted link per package, the client_reference_id and prefilled_email URL parameters, redirect after payment, reconciliation in the Dashboard, refunds, and why the app holds no Stripe key or card data. Use when building or reviewing anything that sends a client to pay, shows payment status, or touches refunds.
user-invocable: false
---

# Stripe Payment Links (S26)

Owner: `payments-stripe-expert`. Shared by `security-expert`, `frontend-engineer` and `qa-engineer`.

Sources: https://docs.stripe.com/payment-links · https://docs.stripe.com/payment-links/url-parameters · https://docs.stripe.com/payment-links/customize · https://docs.stripe.com/payment-links/post-payment · https://docs.stripe.com/refunds · https://docs.stripe.com/keys-best-practices · `docs/decisions.md` D-007. Read `knowledge/payments-stripe-expert/` first.

## Setup (Stripe Dashboard, done by the owner)

| Link | Product name on Stripe | Price | Quantity |
|---|---|---|---|
| mini | Deposit · Mini session (30%, non-refundable) | $52.50 | 1 |
| portrait | Deposit · Portrait session | $90.00 | 1 |
| couples | Deposit · Couples session | $97.50 | 1 |
| family | Deposit · Family session | $112.50 | 1 |
| event | Deposit · Event (per hour) | $60.00 | **adjustable, min 2, max 8** (`EVENT_MAX_HOURS` in `src/lib/pricing.ts`; keep the Dashboard max and that constant in step, see `docs/stripe-setup-checklist.md`) |

- **After the payment → Redirect** to `https://<site>/booking/deposit-received`. Stripe can also add `{CHECKOUT_SESSION_ID}` to the URL, but we don't need it because we have no key to look it up.
- Turn on email receipts, and **email notifications for all successful payments** (Dashboard → Personal details).
- Optionally put the deposit terms in the Payment Link's custom text (≤ 1,200 characters).
- Store the five URLs in `src/content/payment-links.ts`. That file is **deny-listed** for Agent Console proposals; only a human edits it.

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
- **Event hours can't be prefilled:** none of the documented URL parameters sets quantity. Tell the client "Choose {hours} hours on the next screen", and have Daniella check the paid quantity against the request.
- Never build the link before the form submit has succeeded.

## Reconciliation (no webhook in v1)

The client reference is attached to the Checkout Session. Daniella matches the Stripe payment to the Netlify Forms booking by **booking reference + email**. Upgrade path: a Netlify Function receiving `checkout.session.completed` (needs a **restricted** Stripe key + webhook signature secret in env, and a security review).

## Refunds (owner's manual action in the Dashboard)

Payments → ⋯ → **Refund payment** (full or partial; the reason is required). It takes about **5–10 business days** to reach the customer. A card refund can be cancelled within 30 minutes. **Stripe's processing fees aren't returned.** Policy: deposits are non-refundable (D-007), except the proposed "Daniella can't take the date" case (open question).

## Never

- A Stripe secret or publishable key in the repo, the bundle or `VITE_*`.
- Collecting card numbers in our own forms (Stripe's hosted page does that).
- Logging full Payment Link URLs with `prefilled_email` (that's PII).
- Showing "Booked" because the deposit was paid; Daniella still confirms the date.
