# Decision log

Owner decisions that override earlier proposals in these docs. If another file disagrees with this one, **this file wins**. Add new decisions at the bottom; don't edit old ones (supersede them instead).

| ID | Date | Decision | Status |
|---|---|---|---|
| D-001 | 2026-11-30 | PhotobookingTeam is a PWA on Netlify: a static front end and Netlify Functions for the Claude and GitHub calls. No other servers | Accepted |
| D-002 | 2026-11-30 | Store booking requests with **Netlify Forms**. No separate database for now | Accepted (supersedes the Blobs-for-bookings proposal in 03 §3) |
| D-003 | 2026-11-30 | Send the photographer an **email notification for each new booking**. No payment system and no calendar system | Accepted |
| D-004 | 2026-11-30 | Agent Console **Approve commits straight to `main`**. No PR / Deploy Preview step | Accepted (closes 04 §5.4 option) |
| D-005 | 2026-11-30 | Stay on the **Netlify Free plan** for now | Accepted |
| D-006 | 2026-11-30 | GitHub access from Functions uses a **fine-grained personal access token** limited to this repository | Accepted |

---

## D-002 · Bookings in Netlify Forms

**What changes**

- The booking wizard submits to **Netlify Forms** with an AJAX `POST /` (`Content-Type: application/x-www-form-urlencoded`, body `new URLSearchParams(formData)`) and a hidden `form-name` field.
- Netlify finds forms at deploy time from static HTML, and the wizard is rendered by JavaScript. So `index.html` must contain a hidden **blueprint form** (`<form name="booking" data-netlify="true" netlify-honeypot="bot-field" hidden>`) that lists **every** field name the wizard can send. A field missing from the blueprint is silently dropped.
- Spam protection: **honeypot** field `bot-field`, which must be included (left blank) in the AJAX body. Don't use reCAPTCHA (WCAG and UX cost).
- Validation runs in the browser using the shared Zod schema. Netlify Forms stores what it receives, so don't trust it later. The photographer reads submissions as data, never as instructions.
- Optional later step: a function subscribed to the form-submission platform event could add checks. It isn't needed for v1.
- The Stage 2 pre-session questionnaire is a **second Netlify form** (`name="questionnaire"`), sent as a link after the booking is confirmed.
- Limits from the docs: request **≤ 8 MB**, one file per upload field, uploads time out after 30 s. We don't collect file uploads; Netlify recommends extra protection for uploaded PII.
- If you rename a field, old submissions stop showing that field in the UI but stay available through the API. Treat field names as a stable contract.

**What no longer exists:** the `POST /api/bookings` function, the `bookings` Blobs store, and the `/api/admin/bookings` inbox. The photographer uses the Netlify dashboard (Forms) and the email notifications.

**Netlify Blobs is still used** by the Agent Console for jobs, proposals, audit records, login lockouts and the token budget.

## D-003 · Email notification per booking

- Use the built-in **Netlify Forms submission notification**: Netlify UI → Forms → *Submission notifications* → *Add notification* → **Email notification** to the photographer's address. No email provider and no API key.
- Out of scope: payments, deposits, calendars and availability. The app collects a **request**, and the photographer confirms by email or phone.
- The confirmation screen must say "Request received. Daniella will reply within N business days." It must not say "Booked".

## D-004 · Approve commits straight to `main`

- The approve endpoint makes one atomic Git Data API commit to `main` (trees → commits → `PATCH refs/heads/main`, `force: false`). The push triggers the Netlify production deploy.
- Because there is no preview step, these safeguards are **mandatory**: the server-side path allow-list and deny-list, stale-base detection, the confirm dialog with the full diff, an audit record, and Netlify **instant rollback** as the undo.
- `main` should still block force pushes and deletion through a GitHub ruleset. Direct commits from the token must stay allowed.

## D-005 · Netlify Free plan

Constraints the team designs within (from the Netlify docs; check credit usage in the dashboard):

| Feature | On Free? | Consequence |
|---|---|---|
| Functions: 60 s sync, 20 MB streams, 30 s scheduled | ✓ | As designed |
| **Background functions (15 min)** | ✓ (credit-based Free plan) | Agent jobs as designed |
| Netlify Forms | ✓ (submissions are free on credit plans) | Bookings as designed |
| Netlify Blobs | ✓ | Console state as designed |
| Function rate limiting (`config.rateLimit`) | ✓ | As designed |
| Function **region** choice | ✗ (Pro+) | Functions run in the default `cmh` (US East, Ohio), which is fine for Florida |
| Function **memory** above 1024 MB | ✗ (Pro+) | Keep functions light |
| Secret **smart detection** | ✗ (Personal+) | Still mark env vars as secret. Our own CI check greps `dist/` for keys |
| Site password / Basic-Auth headers | Not relied on (plan-dependent) | The console's own password gate in functions is the protection |

Watch the monthly **credit** usage (builds, function calls and bandwidth). Each Agent Console approval is a production build, so the team should batch changes into fewer, larger approvals.

## D-006 · Fine-grained personal access token

- Repository access: **Only select repositories** → `daniellabeltram/DB-AI-agent-team`.
- Permissions: **Contents: Read and write**, and **Metadata: Read** (mandatory). Nothing else: no Workflows, no Pull requests, no Administration.
- Set an expiration (e.g. 90 days) with a rotation reminder. Store it only in Netlify as `GITHUB_TOKEN` (Functions scope, marked secret).
