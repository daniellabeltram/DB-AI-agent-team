# Decision log

Owner decisions that override earlier proposals in these docs. If another file disagrees with this one, **this file wins**. Add new decisions at the bottom; don't edit old ones (supersede them instead).

| ID | Date | Decision | Status |
|---|---|---|---|
| D-001 | 2026-11-30 | PhotobookingTeam is a PWA on Netlify: a static front end and Netlify Functions for the Claude and GitHub calls. No other servers | Accepted |
| D-002 | 2026-11-30 | Store booking requests with **Netlify Forms**. No separate database for now | Accepted (supersedes the Blobs-for-bookings proposal in 03 §3) |
| D-003 | 2026-11-30 | Send the photographer an **email notification for each new booking**. No payment system and no calendar system | Accepted; **payment part superseded by D-007** (the email notification and "no calendar" still stand) |
| D-004 | 2026-11-30 | Agent Console **Approve commits straight to `main`**. No PR / Deploy Preview step | Accepted (closes 04 §5.4 option) |
| D-005 | 2026-11-30 | Stay on the **Netlify Free plan** for now | Accepted |
| D-006 | 2026-11-30 | GitHub access from Functions uses a **fine-grained personal access token** limited to this repository | Accepted |
| D-007 | 2026-11-30 | **30% non-refundable deposit at booking through Stripe Payment Links** (no card data ever touches our app); balance due on the shoot day; fixed price list; one deposit move with 48 h notice, free move when bad weather cancels an outdoor shoot | Accepted (supersedes the "no payment system" part of D-003) |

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

## D-007 · Deposits with Stripe Payment Links, prices and the reschedule policy

### Price list

| Session | Price | Length | Delivered | 30% deposit (paid at booking) | Balance (due on shoot day) |
|---|---|---|---|---|---|
| Mini | $175 | 30 min | 10 edited photos | **$52.50** | $122.50 |
| Portrait | $300 | 1 hr | 25 edited photos | **$90.00** | $210.00 |
| Couples | $325 | 1 hr | 30 edited photos | **$97.50** | $227.50 |
| Family | $375 | 1 hr, up to 6 people | 35 edited photos | **$112.50** | $262.50 |
| Event | $200 per hour, **2-hour minimum** | 2 h + | — | **$60.00 per hour** (2 h = $120.00) | $140.00 per hour (2 h = $280.00) |

The deposit is 30% of the session total, computed in **whole cents** (`round(total_cents × 30 / 100)`). Every amount above is exact, so there is no rounding today. The table is the source of truth; code must reproduce it in a test.

### How payment works (no card data in our app)

1. The client completes the booking wizard. The request is submitted to **Netlify Forms** (D-002) with a booking reference (e.g. `PB-20261221-K7Q3`), the package, the total, the deposit and the balance, and a checkbox accepting the deposit and reschedule terms.
2. Only after the form submission succeeds, the browser navigates to the **Stripe Payment Link** for that package, adding:
   - `client_reference_id=<booking reference>` (letters, digits, `-` and `_` only, ≤ 200 characters; it is attached to the Checkout Session for reconciliation)
   - `prefilled_email=<client email, URL-encoded>` (the client can still change it on Stripe's page)
3. Stripe's **hosted** page takes the payment. Card details go straight to Stripe; our site, our functions and our logs never see them. **The app holds no Stripe API key at all.**
4. After payment, the Payment Link **redirects** to our `/booking/deposit-received` page. It shows "Deposit received", the balance due on the shoot day, and that Daniella will confirm the date.
5. Daniella gets the Netlify Forms booking email and the Stripe payment notification (turn on emails for all successful payments under Stripe Dashboard → Personal details → notification preferences). She matches them by booking reference and email.

There are **five Payment Links**, one per session. The Event link uses **adjustable quantity** (hours) with a minimum of 2 at $60 per hour. Payment Link URLs live in one config file (`src/content/payment-links.ts`), which is **deny-listed for Agent Console proposals**, because changing it could redirect client payments.

No webhook in v1 (that would need a Stripe secret key and a function). A `checkout.session.completed` webhook in a Netlify Function is the documented upgrade path if automatic reconciliation is needed later.

### Policy (shown before payment and in the confirmation)

- The deposit is **non-refundable** and is credited toward the session total.
- **One move:** the deposit can be moved to a new date **once**, if the client asks **at least 48 hours** before the session start time.
- **Weather move:** if **bad weather cancels an outdoor shoot**, the deposit moves to a new date **free**. This doesn't use up the one move and has no notice requirement. Daniella makes the weather call; the app's forecast score and reasons are the shared evidence (see the `shoot-day-scoring` skill).
- Less than 48 hours' notice (not weather-related), a second move, or a no-show: the deposit is **forfeited**.
- The **balance is due on the shoot day**.

### Open questions for the owner (proposals, not yet decided)

1. **When Daniella can't take the requested date** (there's no calendar, D-003), we propose she offers other dates and, if none suits, **refunds the deposit in full** through the Stripe Dashboard. Stripe's fees on the original payment aren't returned, and refunds take about 5–10 business days to reach the customer.
2. **How the balance is paid on the shoot day:** in person, by a separate Stripe Payment Link or invoice, or other. The app only shows the amount.
3. **Weather call guideline:** we propose Daniella offers a weather move when the forecast for the session window shows a thunderstorm code (95/96/97/99), or a rain chance of 60% or more, or a score below 40. She still has the final say.
4. Is a weather move limited to **outdoor** sessions only (indoor events excluded)? We assume yes.
