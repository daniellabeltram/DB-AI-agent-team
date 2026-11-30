# Stripe security: keys, PCI, and what our design avoids

Sources (read 2026-11-30): https://docs.stripe.com/keys-best-practices · https://docs.stripe.com/security/guide · https://stripe.com/guides/pci-compliance

## API keys (best practices, from Stripe)

- Secret keys are account credentials. Publishable keys are safe in web pages; **secret keys must stay in your server environment**.
- **Never put secret API keys in source code** (even private repos can leak). **Never embed them in apps.**
- Follow **least privilege**: use **restricted API keys** with only the privileges a component needs.
- You see a new secret key **once**: store it right away in your platform's secrets vault and nowhere else.
- **Rotate** keys periodically. Restrict keys to known IPs where possible. If a key is exposed or compromised, **rotate it immediately**.

## PCI DSS

- Stripe's integration security guide: "**Anyone involved with the processing, transmission, or storage of card data must comply with PCI DSS.**"
- Our design keeps card data entirely on **Stripe's hosted Payment Link page**. Our site, functions, Netlify Forms and logs never see a card number. That is the reason for the rule "no card fields in our forms, ever". See Stripe's PCI guide for how hosted payment pages reduce the merchant's validation burden, and confirm the right self-assessment with Stripe for the account.

## Our rules

- PhotobookingTeam holds **no Stripe key** in v1.
- If a webhook is added later: a **restricted** key plus a webhook signing secret, both only in Netlify env (Functions scope, secret), with signature verification on every event, a `security-expert` review and an owner decision.
- The Stripe Dashboard account uses two-step authentication. Only the owner has access.
