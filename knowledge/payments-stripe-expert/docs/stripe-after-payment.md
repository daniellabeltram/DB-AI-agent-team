# After a Payment Link payment: confirmation, notifications, receipts

Source (read 2026-11-30): https://docs.stripe.com/payment-links/post-payment

- **Confirmation behavior:** by default customers see a localized thank-you message. You can customize it, or **redirect to a URL of your choice** (Dashboard: **After the payment** when creating or editing a link).
- A redirect URL can include **`{CHECKOUT_SESSION_ID}`** to pass the customer's Checkout Session ID. We don't need it: we have no key to look it up, and the page only needs a booking ref from `sessionStorage` to say thanks.
- **Tracking:** payments appear in the Dashboard's payments overview. New accounts get an email after the first payment. To get **emails for all successful payments**, update notification preferences in **Personal details** settings. **Daniella should turn this on.**
- For one-time payments, the Checkout Session uses a **guest customer**.
- **Fulfillment automation:** use a partner such as Zapier, or the API plus webhooks ("fulfill orders after a customer pays"). For bank debits or vouchers, listen for extra webhooks because confirmation can take 2–14 days. **v1 doesn't use webhooks.**
- **Receipts:** can be sent automatically or manually after payment. Turn on automatic receipts.

## Our redirect page: `/booking/deposit-received`

Only the eight priced packages end here. School Plays is a quote request with no payment, so it shows a "Request received" message in the booking page itself and never visits this page (plan PC-3).

Shows: "Deposit received", the booking reference, the balance due on the shoot day, "Daniella will confirm your date by email", the reschedule policy, and the install suggestion. Never "Booked", because the date isn't confirmed yet. Anyone can open this URL and there is no webhook, so the page **never claims the payment went through**: the built lead says "Thanks! Your request is in. Stripe emails your receipt once your payment goes through." (`src/content/copy.ts` `depositReceived`). D-007 wins over D-003's "Request received": the post-payment page is titled "Deposit received". "Request received" is not used on it.
