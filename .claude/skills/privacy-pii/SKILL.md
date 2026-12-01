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

When Supabase Auth ships (v2), the rule becomes: **"Booking data never leaves Netlify Forms. Account data lives only in Supabase Auth. Neither goes into logs, Blobs, the repo, tests or prompts."** It covers clients and the owner alike. Until v2 ships there are no accounts, and the paragraph above is the whole picture. Authority: D-009 amendment A1 (Wave D); rulings R-31 and R-36 in `docs/plans/supabase-auth-plan.md` §7.

**Client accounts are on (R-31).** Clients can create accounts at launch, on the separate auth site (`<auth-host>`). That makes two **new processors** of client personal data:
- **Supabase** (Auth, Free plan): account data and its own sign-in logs. The region is the owner's choice (US East recommended; the list is unverified).
- **The custom SMTP provider**: it sees the email address of every confirm and reset message. Required before sign-ups open; click and open tracking off; the credential lives only in the Supabase dashboard.

| Account data | Where | Rules |
|---|---|---|
| Email, password hash, sign-in times; for Google: Google name, email and identity, stored by Supabase | Supabase Auth (`auth.users`, `auth.identities`) | We copy none of it. `public.profiles` holds only `id`, `role`, `created_at`. We don't show Google pictures |
| Supabase's own logs (Auth logs with IPs and emails; optional `auth.audit_log_entries` with IPs) | Supabase, visible only in the dashboard | API and database logs are kept 1 day on Free; **Auth-log retention on Free is unverified**. The privacy notice says Supabase keeps its own sign-in logs with IPs |
| The user's id (UUID, the token's `sub`) | `actorId` on `jobs/<id>`, `proposals/<id>` and `audit/*` in Blobs (V2-C8), function logs where needed | A UUID, **never an email** |
| Tokens | **Browser memory only, on both auth-site entries** (R-23): nothing in any storage, cookie or `BroadcastChannel` | Never logged, stored in Blobs, or put in a URL we log. Fragment tokens are refused and cleared |
| The PKCE verifier `{ verifier, createdAt, next }`, the code, `token_hash` | The starting tab's `sessionStorage` (`pb-pkce-console` / `pb-pkce-public`) for at most 5 min, deleted before the exchange; the code and `token_hash` are stripped from the address bar | Never logged |
| The unlock record `auth/unlock/<sha256(session_id)>` = `{ sub, unlockedAt, pwv }` | Netlify Blobs, auth site, store `console` (R-30) | A hash, a UUID, a time and a password version: no email, no token, no IP. Deleted by `lock` and by the reaper after 8 h |
| The lockout record `auth/lockout/<HMAC(k_ip, ip)>` | Netlify Blobs, auth site | An HMAC of the IP, never the IP. The reaper deletes expired records (R-30) |

- **Booking and questionnaire data never go to Supabase**, and account data never goes to Netlify Forms, Blobs or prompts. **Accounts are not linked to bookings.** No agent tool reads Supabase.
- **Sign-up settings:** "Confirm email" **and** "Confirm phone" both on, so sign-up doesn't reveal which emails have accounts. Anonymous sign-ins off. Minimum password length 12.
- **Launch gates before sign-ups open (R-31):** custom SMTP set and its limit raised; the privacy notice published; `{privacyEmail}` and `{deletionDays}` answered; the owner is `super_admin`; Confirm email on; the iPhone check recorded; the handling of unconfirmed accounts chosen. **No placeholder ships.**
- **Deletion requests arrive by a `mailto:` link** on `/account` ("Email a deletion request"; no personal data prefilled). **Never through Netlify Forms**: that would put account data in the booking store. The app holds no secret key, so the owner deletes the account in the Supabase dashboard; the `profiles` row goes with it (`on delete cascade`). Respond within the promised `{deletionDays}`. Deleting an account doesn't delete that client's session requests in Netlify Forms unless they ask (say so in the notice).
- **Retention:** recommended **12 months** for accounts that never sign in again (owner's choice, `{retentionPeriod}`). Whether Supabase ever cleans up unconfirmed accounts is unverified, so their handling is an owner decision and a launch gate.
- **Tests:** synthetic accounts only (`owner@example.com`, `Test Client`), placeholder hosts `https://<project-ref>.supabase.co`, `https://<main-host>`, `https://<auth-host>`, key `sb_publishable_EXAMPLE`; never a real project ref, domain or key.
- **Privacy notice "Your account" section** (Dawn's draft is the base; a professional reviews it; not legal advice): what account data is kept and why, that accounts are optional and are not bookings, who processes it (Supabase, the SMTP provider, the region once chosen), what Google shares at sign-in, that Supabase keeps sign-in logs with IPs, how long accounts are kept, and how to ask for deletion.
- **Security:** 2FA on the Supabase account and organization, the SMTP provider account and the owner's email account. **Her Google account is now the console's sign-in** (Google only, R-24): 2-Step Verification on, a passkey if possible. Roles and users change only in the dashboard.

*Superseded by Wave D:* "sign-ups off at launch, no Log in or Sign up link"; `sessionStorage` sessions on the public auth pages; the step-up record keyed by a TOTP timestamp; "Google sign-in can't open the console".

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
