# Handing off to a Stripe Payment Link

Sources (read 2026-11-30): https://docs.stripe.com/payment-links/url-parameters · https://docs.stripe.com/payment-links/customize · https://docs.stripe.com/payment-links/post-payment

- Append **`client_reference_id`** = the booking reference. Letters, digits, `-` and `_`, ≤ 200 characters; invalid values are **silently dropped**. **No personal data in it.**
- Append **`prefilled_email`**, URL-encoded (`URLSearchParams.set` does it). The client can change it on Stripe's page.
- Optional UTM codes (`utm_source`, `utm_medium`, `utm_campaign`, `utm_term`, `utm_content`): alphanumeric, `-`, `_`, ≤ 150 characters. They're passed on to the redirect URL.
- After payment, Stripe **redirects** to our `/booking/deposit-received` page (configured on the link). That page reads `lastBookingRef` from `sessionStorage` and shows "Deposit received", the balance and next steps.
- **Event hours:** the quantity (hours) can't be prefilled by URL. Tell the client "Choose 3 hours on the next screen".
- Never log the final URL (it has the email). Never navigate to Stripe if the Netlify Forms POST failed.
- Pay needs a network connection: disable the button offline.
