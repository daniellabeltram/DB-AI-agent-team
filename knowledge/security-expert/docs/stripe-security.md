# Stripe security for PhotobookingTeam

Sources (read 2026-11-30): https://docs.stripe.com/keys-best-practices · https://docs.stripe.com/security/guide · https://docs.stripe.com/payment-links/url-parameters

- **PCI DSS:** "Anyone involved with the processing, transmission, or storage of card data must comply with PCI DSS." Our design never processes card data: clients pay on **Stripe's hosted Payment Link page** (D-007). Rule: **no card fields in any of our forms, ever.**
- **Keys:** secret keys are credentials and must stay server-side; never in source code or apps; use **restricted keys** (least privilege); store once in a secrets vault; rotate; restrict by IP where possible; **rotate immediately** if exposed. **We hold no Stripe key at all in v1.**
- **`client_reference_id`:** Stripe warns links can show up in unexpected places, so it must not contain sensitive information or secrets. Ours is the booking reference only.
- **`prefilled_email` puts the client's email in the URL.** Don't log those URLs. Don't send them anywhere except the client's own browser navigation.
- **Payment Link URLs are a money path.** A changed URL could send deposits to someone else's account, so `src/content/payment-links.ts` is **deny-listed** for Agent Console proposals and changes only through a human commit you review.
- **Webhooks (future):** if ever added, verify the Stripe signature on every event, use a restricted key, and keep both secrets only in Netlify env (Functions scope, secret).
