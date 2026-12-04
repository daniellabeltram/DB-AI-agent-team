# Stripe setup checklist (owner)

Owner: Daniella (done by hand in the Stripe Dashboard). Written by `payments-stripe-expert` (Penny), 2026-11-30; **rewritten 2026-12-03 for the new price list and the 20% deposit** (D-007 amendment A1).
Decision: [D-007 and amendment A1](decisions.md) · Design: [ADR-007](adr/007-stripe-payment-links.md)
Sources (read 2026-11-30): https://docs.stripe.com/payment-links · https://docs.stripe.com/payment-links/customize · https://docs.stripe.com/payment-links/url-parameters · https://docs.stripe.com/payment-links/post-payment · https://docs.stripe.com/refunds · https://docs.stripe.com/keys-best-practices

The app holds **no Stripe key** and never sees a card number. Everything below happens in the Stripe Dashboard. The only thing that goes into the code is **eight public URLs**.

## 1. Account safety (once)

- [ ] Two-step authentication is on for the Stripe account. Only you have access.
- [ ] Don't create API keys for this app. It doesn't need any. If Stripe or anyone asks you to paste a key into the website or into the Agent Console, don't. A future webhook would need a **restricted** key, stored only in Netlify environment variables after a security review and your decision.

## 2. Retire the old links (if you ever created them)

- [ ] Under **Payment Links**, **deactivate** the five old links: Mini ($52.50), Portrait ($90.00), Couples ($97.50), Family ($112.50) and Event ($60.00 per hour). Do it in test mode and in live mode. A deactivated link can't take payments, so nobody can pay an old 30% deposit from an old email or bookmark.

## 3. Create nine Payment Links (do it in **test mode** first)

Create each one under **Payment Links → New**, with a **new product** and a **one-time price in USD**. **Quantity stays at 1**: don't turn on "Let customers adjust quantity" on any link.

| Link (`package` id) | Product name | Deposit price | Session total | Balance on the shoot day |
|---|---|---|---|---|
| `headshots` | Deposit · Professional Headshots (20%, non-refundable) | **$40.00** | $200 | $160.00 |
| `headshots-rush` | Deposit · Professional Headshots, rush (20%, non-refundable) | **$50.00** | $250 | $200.00 |
| `engagement` | Deposit · Engagement Photoshoot (20%, non-refundable) | **$140.00** | $700 | $560.00 |
| `family` | Deposit · Family Photos (20%, non-refundable) | **$90.00** | $450 | $360.00 |
| `graduation` | Deposit · Graduation (20%, non-refundable) | **$110.00** | $550 | $440.00 |
| `adult-birthday` | Deposit · Adult Birthday Party (20%, non-refundable) | **$150.00** | $750 | $600.00 |
| `baby-toddler` | Deposit · Baby / Toddler Photography (20%, non-refundable) | **$70.00** | $350 | $280.00 |
| `kids-birthday` | Deposit · Kids Birthday Party (20%, non-refundable) | **$100.00** | $500 | $400.00 |
| `real-estate` | Deposit · Residential Real Estate (20%, non-refundable) | **$50.00** | $250 | $200.00 |

- **School Plays has no link.** It's a quote request: the client never goes to Stripe. If you take a deposit after you send the quote, do it yourself in the Dashboard (open question 5 in D-007 A1).
- **Rush headshots and real estate both cost $50.00.** Make them **two separate products**, not one product used twice, so each payment shows its own product name and you can tell which package was paid.
- The app computes the same amounts in whole cents, and a test checks them against D-007 A1 (each total × 20%). If you ever change a price, change it in D-007, the code and Stripe together.

For **every** link:

- [ ] **After the payment → Don't show confirmation page → Redirect customers to your website:** `https://<your-site>/booking/deposit-received`. Leave `{CHECKOUT_SESSION_ID}` out, because the app has no key to look it up.
- [ ] **Custom text** (optional, ≤ 1,200 characters), shown near the Pay button. Use Dawn's final wording from `src/content/policy.ts` once it's done; the meaning is:
  > Your 20% deposit holds your date and is non-refundable. It counts toward your total. You can move it to a new date once if you let us know at least 48 hours before your session, and it moves for free if bad weather cancels an outdoor shoot. The balance is due on the day of your shoot.
- [ ] Don't add phone or address collection. The booking form already has what you need, and we collect only what's needed.
- [ ] Leave promotion codes off unless you plan to use them.
- [ ] Quantity is **fixed at 1** (no adjustable quantity).

## 4. Notifications and receipts

- [ ] **Settings → Personal details → Notifications:** turn on emails for **all successful payments**. Without this, Stripe emails you only after the first payment.
- [ ] **Settings → Customer emails:** turn on **successful payment** receipts, so the client gets Stripe's receipt.
- [ ] Netlify Forms already emails you each booking request (D-003). Keep both mailboxes protected, because they contain client details.

## 5. Put the eight URLs into the app (human edit only)

- [ ] Copy each link's URL (it looks like `https://buy.stripe.com/test_…` in test mode).
- [ ] Replace the eight `TODO(owner)` placeholders in `src/content/payment-links.ts`. Each placeholder's comment says which deposit it must charge; check that the link you paste charges exactly that amount. Edit the file yourself or have a developer do it in a reviewed commit. The **Agent Console can't change this file** (it's deny-listed), because a changed URL would send client payments somewhere else.
- [ ] Test in test mode with Stripe's test card `4242 4242 4242 4242` on a deploy: submit a booking for **each of the eight priced packages** (Headshots both Standard and Rush), pay, and check that:
  - the amount on Stripe's page matches the app's "Deposit today" and the table in §3;
  - the quantity is 1 and can't be changed;
  - you land on `/booking/deposit-received`, and it shows the reference and the balance, never "Booked";
  - in Stripe, the payment shows the booking reference (`client_reference_id`) and the client's email.
- [ ] Submit one **School Plays** request in test mode: it must **not** open Stripe, it shows a "request received" message, and your Netlify Forms email has the subject "Quote request PB-…".
- [ ] **At launch:** switch to live mode, create the same eight links there (test-mode links don't carry over), and replace the URLs again with the live `https://buy.stripe.com/…` ones. `hasPlaceholderPaymentLinks()` must return false and `node tests/guards/release-check.mjs` must pass before launch.

## 6. Your routine for each new deposit (no webhook in v1)

1. A Netlify Forms email arrives with a reference such as `PB-20261221-K7Q3`, the package and the deposit amount. The subject starts with "Booking request".
2. A Stripe "successful payment" email arrives. In **Payments**, open it: the **client reference** is the same `PB-…` value, and the email is the one the client confirmed on Stripe's page.
3. Match the two by **reference + email**. Check that the **product name** matches the booking's package and the amount matches §3: $40.00 / $50.00 / $140.00 / $110.00 / $150.00 / $70.00 / $100.00 / $50.00. For a $50.00 payment, the product name tells you whether it's rush headshots or real estate.
4. A booking with no payment after a day or so means the client left Stripe's page. Reply as you see fit; the request alone doesn't hold the date.
5. A payment with no matching booking (rare: a client reached the link another way): contact the client by the email on the payment.
6. Confirm the date to the client by email. **Only you confirm a date.** The app never says "Booked".

**School Plays requests** arrive with the subject "Quote request PB-…" and no amounts. There's no Stripe payment to match. Reply with your quote.

## 7. Refunds and moves (manual, in the Dashboard)

- Deposits are **non-refundable** (D-007). The remedy is a **move**: once with ≥ 48 hours' notice before the session start (Florida time), or free when bad weather cancels an outdoor shoot. The app shows "Weather move available" as evidence only. It never moves or refunds anything by itself.
- When you do refund (for example if you decide to refund when you can't take the date, still an open question):
  - **Payments →** the payment **→ ⋯ → Refund payment.** It defaults to a full refund; enter a smaller amount for a partial one. Choose a reason (**Other** needs a note).
  - It takes about **5–10 business days** to reach the client. You can cancel a card refund within **30 minutes**.
  - **Stripe's processing fee isn't returned to you**, so a refund costs you that fee.
  - If the client has opened a dispute, don't refund. Respond to the dispute instead, or you may pay twice.

## 8. If something looks wrong

- A Payment Link URL in the app doesn't match the one in your Dashboard: don't approve any change. Fix it in a reviewed commit, and check `git log` for who changed `src/content/payment-links.ts`.
- A client paid an old 30% amount ($52.50, $90.00, $97.50, $112.50 or $60.00 per hour): an old link is still active. Deactivate it (§2) and sort out the difference with the client.
- You see a Stripe key (`sk_live_…`, `sk_test_…`, `rk_…`) anywhere in the repo, the site or an email: **rotate it right away** in the Dashboard (Developers → API keys), then tell the security reviewer.
