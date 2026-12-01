---
name: privacy-pii
description: How PhotobookingTeam protects client personal information - data minimization in the booking and questionnaire forms, bookings kept only in Netlify Forms, no PII in logs, Blobs, the repo or agent prompts, retention and deletion, account security and the privacy notice; plus where account data will live under the planned (D-009, not built) Supabase Auth. Use when adding a form field, handling submissions, writing logs, or reviewing anything that touches client data.
user-invocable: false
---

# Privacy and client PII (S17)

Owner: `security-expert`. Shared by `software-architect`, `agent-console-engineer`, `ux-designer-apple-hig`, `netlify-engineer`, `photography-domain-expert`, `payments-stripe-expert` and `supabase-auth-engineer`.

## Where client data lives

**Only in Netlify Forms** (`booking` and `questionnaire` forms, D-002), plus the photographer's email inbox (notifications, D-003), plus **Stripe** (the email the client confirms on Stripe's page, and the payment, D-007). The only things we pass to Stripe are the booking reference (`client_reference_id`, no personal data in it) and the email (`prefilled_email`). Nowhere else: not Blobs, not function logs, not the repo, not test fixtures, not agent prompts or chats.

### Account data: Planned (D-009, not built)

When Supabase Auth ships (v2), the rule becomes: **"Booking data never leaves Netlify Forms. Account data lives only in Supabase Auth. Neither goes into logs, Blobs, the repo, tests or prompts."** It covers clients and the owner alike. Until v2 ships there are no accounts, and the paragraph above is the whole picture.

| Account data | Where | Rules |
|---|---|---|
| Email, password hash, sign-in times, MFA factors; for Google: Google name, picture URL and identity, stored by Supabase | Supabase Auth (`auth.users`, `auth.identities`), a **new processor** | We copy none of it. `public.profiles` holds only `id`, `role`, `created_at`. We don't show Google pictures. Supabase's own Auth logs (with IPs and emails) are visible only in the dashboard |
| The user's id (UUID, the token's `sub`) | `actorId` on `jobs/<id>`, `proposals/<id>` and `audit/*` in Blobs (V2-C8), function logs where needed | A UUID, **never an email** |
| Tokens, PKCE codes and verifiers, `token_hash` | Console (`/console`): browser **memory** only, nothing in any storage (R-3). Public auth pages: the tab's `sessionStorage`, for the PKCE leg and an `aal1` session | Never logged, stored in Blobs, or put in a URL we log. The code and `token_hash` are stripped from the address bar after use |
| The step-up record `auth/stepup/<sha256(session_id + ":" + totpTimestamp)>` = `{ usedAt }` | Netlify Blobs, store `console` (R-5) | A hash and a time: no email, no token, no IP. The reaper deletes it after 15 min |

- **Booking and questionnaire data never go to Supabase**, and Supabase account data never goes to Netlify Forms, Blobs or prompts. No agent tool reads Supabase.
- **Sign-ups off at launch** (R-14, recommended; owner decides): only the owner has an account, `/signup` shows a closed state, and the public site has no Log in or Sign up link. Turning them on needs a privacy-notice update, custom SMTP (Supabase's built-in sender only reaches the project's team, 2 emails per hour), and "Confirm email" **and** "Confirm phone" on so sign-up doesn't reveal which emails have accounts.
- **Deletion:** the app holds no secret key, so the owner deletes accounts in the Supabase dashboard; the `profiles` row goes with it (`on delete cascade`). Respond to requests within a reasonable time. Retention for accounts that never sign in again: owner's choice (proposed 12 months, like bookings).
- **Tests:** synthetic accounts only (`owner@example.com`, `Test Client`), a placeholder project URL `https://<project-ref>.supabase.co`, never a real project ref or key.
- **Privacy notice additions (when accounts exist):** what account data is kept, by whom (Supabase), where, how long, how to delete it, and what Google shares at sign-in. Dawn drafts it; a professional reviews it.
- **Security:** 2FA on the Supabase account and organization that control the console (roles, factors and users change only there), like the Netlify account. 2FA on the owner's Google account too, although Google sign-in can't open the console (it gives `aal1`; the console takes email, password and TOTP only, R-3).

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
