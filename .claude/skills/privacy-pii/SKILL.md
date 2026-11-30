---
name: privacy-pii
description: How PhotobookingTeam protects client personal information - data minimization in the booking and questionnaire forms, bookings kept only in Netlify Forms, no PII in logs, Blobs, the repo or agent prompts, retention and deletion, account security and the privacy notice. Use when adding a form field, handling submissions, writing logs, or reviewing anything that touches client data.
user-invocable: false
---

# Privacy and client PII (S17)

Owner: `security-expert`. Shared by `software-architect`, `agent-console-engineer`, `ux-designer-apple-hig`, `netlify-engineer` and `photography-domain-expert`.

## Where client data lives

**Only in Netlify Forms** (`booking` and `questionnaire` forms, D-002), plus the photographer's email inbox (notifications, D-003), plus **Stripe** (the email the client confirms on Stripe's page, and the payment, D-007). The only things we pass to Stripe are the booking reference (`client_reference_id`, no personal data in it) and the email (`prefilled_email`). Nowhere else: not Blobs, not function logs, not the repo, not test fixtures, not agent prompts or chats.

## Collect only what's needed

| Collect | Don't collect |
|---|---|
| Name (+ optional pronunciation), email, optional phone and preferred contact method | Date of birth, government ID, home address (unless it's the shoot location) |
| Session type, dates, time of day, location, group size, pets | Payment card or bank data: Stripe's hosted Payment Link collects it, never our app (D-007) |
| Purpose, notes (optional, free text) | Photos or file uploads in v1 |
| Consent checkbox + privacy notice link | Children's names in Stage 1 (Stage 2 questionnaire only) |

New fields need a reason ("what does this change in the shoot plan?") agreed by `photography-domain-expert` and `ux-designer-apple-hig`, and a privacy check by `security-expert`.

## Rules

- Logs: ids and error codes only. Never names, emails, phones or notes.
- Tests and fixtures: **synthetic** data only (e.g. `Alex Example`, `alex@example.com`, a `555-01xx` phone).
- Agents: no tool reads submissions. If someone pastes client data into the console chat, the agent tells them to remove it and doesn't repeat it.
- Netlify account: 2FA on; only the owner has access.
- Retention: delete submissions older than the agreed period (proposed 12 months for requests that didn't book) through the Netlify UI or API. Delete on request within a reasonable time.
- Email notifications contain PII. Keep them in a protected mailbox.
- Offline drafts in IndexedDB are cleared after a successful send, and the user can clear them.

## Privacy notice (plain language, reviewed by a professional; not legal advice)

What we collect and why, where it's stored (Netlify), who sees it (only Daniella), how long it's kept, how to ask for deletion, the weather-data attribution, and no selling or sharing.
