# Protecting the names, emails and phone numbers clients enter when they book

Sources (read 2026-11-30): https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html · https://docs.netlify.com/manage/forms/setup/ · https://docs.netlify.com/manage/forms/notifications/ · https://docs.stripe.com/payment-links/url-parameters · https://docs.netlify.com/build/data-and-storage/netlify-blobs/

## Where contact details exist, and the only places they may exist

| Place | Why it's there | Protection |
|---|---|---|
| **Netlify Forms** submissions (`booking`, `questionnaire`) | The booking inbox (D-002) | Netlify account with 2FA; only the owner; delete on a retention schedule |
| The photographer's **email** (Forms notifications) | D-003 | Protected mailbox; notifications only cover verified (non-spam) submissions |
| **Stripe** (email on the payment page) | Deposit (D-007) | Stripe Dashboard with two-step authentication |
| The client's own browser (`sessionStorage` / IndexedDB draft) | Wizard state, offline draft | Cleared after a successful send |

**Nowhere else:** not function logs, not Netlify Blobs, not the repo, not test fixtures (synthetic data only), not Agent Console prompts or chats, not analytics.

## Rules

1. **Collect less:** name, email, optional phone. No date of birth, no address unless it's the shoot location, no card data.
2. **Log ids, not people:** use an allow-list of log fields (`booking_ref`, `package`, `date`). OWASP lists PII among the data to remove, mask or hash in logs.
3. **Booking reference ≠ personal data:** `PB-YYYYMMDD-XXXX`. It's safe to send to Stripe as `client_reference_id`, which Stripe says must not hold sensitive information.
4. **Never log Payment Link URLs** (they carry `prefilled_email`).
5. **Agents never see bookings.** No tool reads Netlify Forms. A pre-prompt guard rejects text that looks like an email or phone number (`examples/03-protect-client-contact-info.mjs`).
6. **Untrusted text:** booking notes are attacker-controlled; never render them as HTML, and never feed them to a model.
7. **Uploads:** none in v1. Netlify recommends extra protection when form uploads contain PII.
8. **Retention and deletion:** delete stale submissions (proposed 12 months for requests that didn't book), and delete on request.
