# Stripe setup checklist (owner)

Owner: Daniella (done by hand in the Stripe Dashboard). Written by `payments-stripe-expert` (Penny), 2026-11-30.
Decision: [D-007](decisions.md) · Design: [ADR-007](adr/007-stripe-payment-links.md)
Sources (read 2026-11-30): https://docs.stripe.com/payment-links · https://docs.stripe.com/payment-links/customize · https://docs.stripe.com/payment-links/url-parameters · https://docs.stripe.com/payment-links/post-payment · https://docs.stripe.com/refunds · https://docs.stripe.com/keys-best-practices

The app holds **no Stripe key** and never sees a card number. Everything below happens in the Stripe Dashboard, and the only thing that goes into the code is five public URLs.

## 1. Account safety (once)

- [ ] Two-step authentication is on for the Stripe account. Only you have access.
- [ ] Don't create API keys for this app. It doesn't need any. If Stripe or anyone asks you to paste a key into the website or into the Agent Console, don't. A future webhook would need a **restricted** key, stored only in Netlify environment variables after a security review and your decision.

## 2. Create five Payment Links (do it in **test mode** first)

Create each one under **Payment Links → New**, with a one-time price in **USD**.

| Link | Product name | Price | Quantity |
|---|---|---|---|
| mini | Deposit · Mini session (30%, non-refundable) | **$52.50** | fixed 1 |
| portrait | Deposit · Portrait session (30%, non-refundable) | **$90.00** | fixed 1 |
| couples | Deposit · Couples session (30%, non-refundable) | **$97.50** | fixed 1 |
| family | Deposit · Family session (30%, non-refundable) | **$112.50** | fixed 1 |
| event | Deposit · Event, per hour (30%, non-refundable) | **$60.00** per unit | **Let customers adjust quantity: minimum 2, maximum 8** |

The app computes the same amounts in whole cents, and a test checks them against D-007 ($175, $300, $325, $375, $200 per hour, each × 30%). If you ever change a price, change it in D-007, the code and Stripe together.

For **every** link:

- [ ] **After the payment → Don't show confirmation page → Redirect customers to your website:** `https://<your-site>/booking/deposit-received`. Leave `{CHECKOUT_SESSION_ID}` out, because the app has no key to look it up.
- [ ] **Custom text** (optional, ≤ 1,200 characters), shown near the Pay button:
  > Your 30% deposit holds your date and is non-refundable. It counts toward your total. You can move it to a new date once if you let us know at least 48 hours before your session, and it moves for free if bad weather cancels an outdoor shoot. The balance is due on the day of your shoot.
- [ ] Don't add phone or address collection. The booking form already has what you need, and we collect only what's needed.
- [ ] Leave promotion codes off unless you plan to use them.

Event link only:

- [ ] Quantity is **adjustable, min 2, max 8**. The app limits the hours to 2–8 as well (`EVENT_MAX_HOURS` in `src/lib/pricing.ts`). If you want longer events, change both at the same time.
- [ ] Stripe can't preset the quantity from our link. The app tells the client "Choose N hours on the next screen". When you reconcile, check that the paid quantity matches the hours in the booking (see §5).

## 3. Notifications and receipts

- [ ] **Settings → Personal details → Notifications:** turn on emails for **all successful payments**. Without this, Stripe emails you only after the first payment.
- [ ] **Settings → Customer emails:** turn on **successful payment** receipts, so the client gets Stripe's receipt.
- [ ] Netlify Forms already emails you each booking request (D-003). Keep both mailboxes protected, because they contain client details.

## 4. Put the five URLs into the app (human edit only)

- [ ] Copy each link's URL (it looks like `https://buy.stripe.com/test_…` in test mode).
- [ ] Replace the five `TODO(owner)` placeholders in `src/content/payment-links.ts`. Edit the file yourself or have a developer do it in a reviewed commit. The **Agent Console can't change this file** (it's deny-listed), because a changed URL would send client payments somewhere else.
- [ ] Test in test mode with Stripe's test card `4242 4242 4242 4242` on a deploy: submit a booking for each package (Event with 3 hours), pay, and check that:
  - the amount on Stripe's page matches the app's "Deposit today";
  - you land on `/booking/deposit-received`, and it shows the reference and the balance, never "Booked";
  - in Stripe, the payment shows the booking reference (`client_reference_id`) and the client's email.
- [ ] **At launch:** switch to live mode, create the same five links there (test-mode links don't carry over), and replace the URLs again with the live `https://buy.stripe.com/…` ones. `hasPlaceholderPaymentLinks()` must return false before launch.

## 5. Your routine for each new deposit (no webhook in v1)

1. A Netlify Forms email arrives with a reference such as `PB-20261221-K7Q3`, the package, the hours (Event) and the deposit amount.
2. A Stripe "successful payment" email arrives. In **Payments**, open it: the **client reference** is the same `PB-…` value, and the email is the one the client confirmed on Stripe's page.
3. Match the two by **reference + email**. Check the amount: $52.50 / $90.00 / $97.50 / $112.50, or $60.00 × hours for an Event. **For an Event, check that the paid quantity equals the requested hours.**
   - Paid fewer hours than requested: ask the client to pay the difference with the balance, or adjust the booking with them.
   - Paid more hours: confirm with the client, and either credit it toward the balance or refund the extra (see §6).
4. A booking with no payment after a day or so means the client left Stripe's page. Reply as you see fit; the request alone doesn't hold the date.
5. A payment with no matching booking (rare: a client reached the link another way): contact the client by the email on the payment.
6. Confirm the date to the client by email. **Only you confirm a date.** The app never says "Booked".

## 6. Refunds and moves (manual, in the Dashboard)

- Deposits are **non-refundable** (D-007). The remedy is a **move**: once with ≥ 48 hours' notice before the session start (Florida time), or free when bad weather cancels an outdoor shoot. The app shows "Weather move available" as evidence only. It never moves or refunds anything by itself.
- When you do refund (for example if you decide to refund when you can't take the date, still an open question):
  - **Payments →** the payment **→ ⋯ → Refund payment.** It defaults to a full refund; enter a smaller amount for a partial one. Choose a reason (**Other** needs a note).
  - It takes about **5–10 business days** to reach the client. You can cancel a card refund within **30 minutes**.
  - **Stripe's processing fee isn't returned to you**, so a refund costs you that fee.
  - If the client has opened a dispute, don't refund. Respond to the dispute instead, or you may pay twice.

## 7. If something looks wrong

- A Payment Link URL in the app doesn't match the one in your Dashboard: don't approve any change. Fix it in a reviewed commit, and check `git log` for who changed `src/content/payment-links.ts`.
- You see a Stripe key (`sk_live_…`, `sk_test_…`, `rk_…`) anywhere in the repo, the site or an email: **rotate it right away** in the Dashboard (Developers → API keys), then tell the security reviewer.
