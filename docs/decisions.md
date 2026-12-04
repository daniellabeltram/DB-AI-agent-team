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
| D-007 | 2026-11-30 | **30% non-refundable deposit at booking through Stripe Payment Links** (no card data ever touches our app); balance due on the shoot day; fixed price list; one deposit move with 48 h notice, free move when bad weather cancels an outdoor shoot | Accepted (supersedes the "no payment system" part of D-003); **amended by A1 (2026-12-03): 20% deposit and the eight-session price list, School Plays by quote; A2 (2026-12-04): Family Photos $450, editing and RAW-file note** |
| D-009 | 2026-12-01 | **Accounts and roles with Supabase Auth.** Email and password and Continue with Google on isolated public auth pages; a `profiles` table with `role` (`user` default, `super_admin`) under RLS; only `super_admin` may use the Agent Console, which (per amendment A1) signs in with **Google only**, then the **console password** to unlock and on every Approve; no TOTP or other MFA. The app holds only the Supabase project URL and the **publishable** key, in `src/content/supabase-config.ts` (no env vars). Amends D-001 and D-002 (below). D-008 is skipped on purpose: it is reserved for the owner's sign-off on ADR-008 | Accepted (owner request 2026-12-01); open: Supabase plan tier, client sign-up at launch, step-up method. Not built; amended by A1 (Wave D, 2026-12-01) |
| D-010 | 2026-12-04 | **Accept / Decline for booking requests.** Part 1: each booking email carries Accept and Decline links to an isolated page on our site that writes the reply as a draft in Daniella's own mail app. Part 2: a private Bookings page in the Agent Console tracks each request's status from a booking index with **no client personal data** and **no Netlify access token**. Replies are drafts she sends herself; no email service. Amends D-002 and D-003; closes D-007 open question 1 | Accepted (owner request 2026-12-04, "can u do both?"; refund-in-full and no client details on the page confirmed by the owner the same day) |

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

*Amended by A1 (2026-12-03), below. A1 replaces the price list, the 30% deposit, the five Payment Links and the Event hours. Where A1 and this section differ, A1 wins; this section stays as history. The payment flow, the policy and the open questions still stand except where A1 says otherwise.*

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

### D-007 amendment A1 (2026-12-03): the sessions from the owner's site and a 20% deposit

**Status:** Requested by the owner on 2026-12-03 (relayed by the main session to the orchestrator; plan: `docs/plans/price-list-2026-12-plan.md`). **It takes effect when the owner reviews this diff and commits it** (a human-reviewed commit). Until that commit reaches `main`, the D-007 section above describes production. A1 wins over that section where they differ.

#### Price list (A1)

| Session | Price | Length | Package id | 20% deposit (paid at booking) | Balance (due on shoot day) |
|---|---|---|---|---|---|
| Professional Headshots | $200 | 1 hr | `headshots` | **$40.00** | $160.00 |
| Professional Headshots, rush | $250 | 1 hr | `headshots-rush` | **$50.00** | $200.00 |
| Engagement Photoshoot | $700 | 2 hr | `engagement` | **$140.00** | $560.00 |
| Family Photos | $450 | 2 hr | `family` | **$90.00** | $360.00 |
| Graduation | $550 | 2 hr | `graduation` | **$110.00** | $440.00 |
| Adult Birthday Parties | $750 | 4 hr | `adult-birthday` | **$150.00** | $600.00 |
| Baby / Toddler Photography | $350 | 2 hr | `baby-toddler` | **$70.00** | $280.00 |
| Kids Birthday Parties | $500 | 3 hr | `kids-birthday` | **$100.00** | $400.00 |
| Residential Real Estate | $250 | 2 hr | `real-estate` | **$50.00** | $200.00 |
| School Plays | Price depends on package | 2 hr | `school-play` | none (quote request) | none |

The deposit is **20%** of the session total, computed in **whole cents** (`round(total_cents × 20 / 100)`). Every amount above is exact, so nothing rounds. The table is the source of truth; `src/lib/pricing.ts` must reproduce it in a test.

- **Every priced session has one fixed price.** No hours, no quantities and no photo counts. The Event package and its per-hour pricing are gone, along with Mini, Portrait, Couples and Family.
- **Rush headshots are their own package** (`headshots-rush`) with their own Payment Link, not an option on the Headshots link. A Payment Link has one fixed price and Stripe can't preset a choice from our URL, so one link per price is the only way the amount paid always matches the request. The home page may still show Headshots as one card; the booking form offers Standard or Rush and sends `headshots` or `headshots-rush`.
- **School Plays is a quote request.** There's no price, no deposit, no deposit-terms checkbox, no Payment Link and no Stripe step. The request goes to Netlify Forms (D-002) and Daniella replies with a quote. The app never says "Booked" (D-003).

#### What changes in how payment works (A1)

- **Eight Payment Links**, one per priced session, each a one-time USD price with **quantity fixed at 1**. No link uses adjustable quantity. Each is its own Stripe product, even where two deposits are the same amount (rush headshots and real estate are both $50.00), so the payment shows which package was paid. The URLs live in `src/content/payment-links.ts` (still deny-listed for Agent Console proposals). Owner steps: `docs/stripe-setup-checklist.md`.
- Steps 1–5 of "How payment works" above are unchanged for the eight priced sessions. A School Plays request stops at step 1 and never reaches Stripe.
- The booking form keeps every field name (D-002). `event_hours` stays in the form but must be empty. For School Plays, `total_cents`, `deposit_cents`, `balance_cents` and `terms_accepted` are empty.
- The five old Payment Links (Mini, Portrait, Couples, Family, Event), if they were ever created, are **deactivated** in the Stripe Dashboard so nobody can pay an old 30% deposit.

#### Policy (A1)

Unchanged apart from the percentage: the deposit is **20%**, **non-refundable** and credited toward the session total; **one move** with at least 48 hours' notice; a **free weather move** when bad weather cancels an outdoor shoot; forfeited with less notice (not weather), on a second move or on a no-show; the **balance is due on the shoot day**. Every client-facing "30%" becomes "20%".

#### Amendment A2 (2026-12-04, owner request): Family Photos and what clients receive

- **Family Photos is back** as a priced session: **$450, 2 hours**, package id `family`, deposit **$90.00**, balance **$360.00** (row added to the A1 table above). It's a **new Stripe product and a new Payment Link** ("Deposit · Family Photos (20%, non-refundable)"); any old 30% Family link stays deactivated. That makes **nine Payment Links**.
- **What clients receive** (shown under the price list): every delivered photo is edited; detailed touch-ups (retouching) are done on a select number of favorites; unedited RAW files can be bought for an additional fee, priced by Daniella on request (no online payment for RAW files).

#### Open questions added by A1 (proposals, not yet decided)

5. **Deposit for a School Plays booking after the quote:** we propose Daniella takes it outside the app (a one-off Payment Link or a Stripe invoice made in the Dashboard), at the same 20%, non-refundable terms. The app doesn't take it.
6. **Which sessions count as outdoor** for the weather move (question 4): proposed in the plan's PC-5 (engagement and graduation outdoor; real estate and school plays indoor; the rest either way, decided by the questionnaire's indoor or outdoor answer). Dawn confirms; the owner decides.

## D-009 · Accounts and roles with Supabase Auth (Planned, not built)

**Status:** Accepted (owner request 2026-12-01); open: Supabase plan tier, client sign-up at launch, step-up method. **Not built.** *Amended by A1 (below), which closes the open points and wins where it differs.* Until a human cutover commit switches v2 on, the v1 console password gate is the truth (`docs/api.md` 1.2.0), and the v1 lines in D-002 ("login lockouts" in Blobs) and D-005 ("the console's own password gate") still describe production. Design: `docs/adr/009-supabase-auth.md`. Pinned contracts: `docs/plans/v2-auth-build-plan.md` §3 (V2-C1…C10). Rulings: `docs/plans/supabase-auth-plan.md` §5 (R-1…R-18).

**Why D-009 and not D-008.** D-008 is reserved for the owner's sign-off on ADR-008 ("build is the gate"); the repo pairs D-NNN with ADR-NNN, so this decision pairs with ADR-009. A gap is harmless; two different things sharing "008" is not.

- **Provider.** Supabase (hosted) is the identity provider: sign up, log in, log out and forgot password with email and password, plus **Continue with Google** (PKCE). These live on public auth pages (`/login`, `/signup`, `/auth/callback`, `/auth/confirm`, `/auth/reset-password`, `/account`) served by an isolated `auth.html` that loads only deny-listed code. Email confirmation is on; confirm and reset emails use `token_hash` + `verifyOtp` on `/auth/confirm`. Every response is the same whether or not an account exists. Minimum password length 12. No CAPTCHA.
- *Superseded by A1:* **Console sign-in (R-3).** The console signs in with **email, password and TOTP** only, on an isolated `console.html` that loads only deny-listed code and keeps the session **in memory** (no storage, no broadcast). **No Google button on the console**, and **no MFA challenge or verify ever runs outside `console.html`**. Sessions from the public pages are `aal1`, and the console refuses them.
- **Data.** One table, `public.profiles`: `id uuid` primary key referencing `auth.users(id) on delete cascade`, `role text not null default 'user' check (role in ('user','super_admin'))`, `created_at`. **No email, Google name or photo is copied into it.** RLS is on. `authenticated` may **select only its own row**; all other privileges are revoked, and there is no insert, update or delete policy. A role-guard trigger refuses any role or id change not made by the dashboard (`postgres`). The default row is created on sign-up by `private.handle_new_user()` (`security definer`, `set search_path = ''`, always `'user'`), which **never reads `raw_user_meta_data`**, because users control that field.
- **Amends D-001.** "No other servers" means no servers we run or deploy code to. Supabase is a managed service. No Edge Functions, Storage, Realtime or further tables without a new decision.
- **Amends D-002.** Booking and questionnaire data stay **only** in Netlify Forms and never go to Supabase. Supabase holds account data only. The team rule becomes: *"Booking data never leaves Netlify Forms. Account data lives only in Supabase Auth. Neither goes into logs, Blobs, the repo, tests or prompts."* It applies to clients and the owner alike.
- **Keys (R-1).** The project URL and the publishable key (`sb_publishable_…`) live in one deny-listed file, `src/content/supabase-config.ts`, used by the browser and the functions. **No `SUPABASE_*` or `VITE_SUPABASE_*` env vars.** The secret key (`sb_secret_…`) and the legacy `service_role` key are **never** in code, env vars, docs, tests or prompts. So functions can only act **as the signed-in user** (through RLS), and admin actions (role changes, deleting or listing users, removing an MFA factor) happen only in the Supabase dashboard.
- **Gate.** Only `super_admin` may open the Agents page, chat, start or cancel jobs, view proposals, Approve or Reject. **Every** `/api/console/*` function verifies the Supabase access token and reads the role from `profiles` **on every request**, *(superseded by A1:)* requires `aal2`, and checks the session with Supabase on every POST. *Superseded by A1:* Approve also needs a fresh, single-use TOTP. If Supabase can't be reached, the console fails closed. `/api/forecast` and Netlify Forms stay public; the background job runner keeps its server secret (`JOB_INVOKE_SECRET`) and records who started the job as a UUID, never an email.
- **Sessions (R-6).** JWT expiry 10 minutes; an 8-hour absolute limit enforced by the functions; 30 minutes idle signs the console out.
- *Superseded by A1:* **Sign-ups (R-14).** **Off at launch, as an owner choice** (the build supports both): only the owner has an account, `/signup` shows a closed state, and the public site shows no Log in or Sign up link. Turning sign-ups on needs custom SMTP and a privacy-notice update.
- *Superseded by A1:* **What replaces v1 (R-15).** One human cutover commit, after QA GO and security APPROVE, switches every console route to the new gate. No dual mode. The password, the `__Host-session` sessions, the CSRF token and the IP lockout retire. For a **14-day soak**, `CONSOLE_PASSWORD_HASH` and `SESSION_SECRET` stay set so an Instant rollback still gives a working v1 console; after it the owner deletes them, disables the legacy Supabase keys and the `auth/` Blobs keys are purged.
- *Superseded by A1:* **First super_admin (owner step).** The owner signs up with email and password and confirms her email (before sign-ups are turned off), then she sets her role in the Supabase dashboard **SQL editor**: `update public.profiles set role = 'super_admin' where id = (select id from auth.users where email = '<her email>');`. This is the **only** way to grant the role, and also how she removes it. She enrols TOTP at her first console sign-in.
- *Superseded by A1:* **Plans.** Supabase plan: open (Free projects pause after 7 days of low activity, which locks the console until resumed; paid plans don't pause). Netlify plan: unchanged (D-005).
- *Superseded by A1:* **Open for the owner:** the Supabase plan tier; client sign-ups at launch (recommended off); the Approve step-up method (recommended: TOTP; fallback: the v1 step-up password for Approve only).

### D-009 amendment A1 (Wave D, 2026-12-01)

**Status:** Accepted by the owner on 2026-12-01 (answers in `docs/plans/supabase-auth-plan.md` §6 and §6.1). **Planned (D-009, not built).** A1 closes D-009's three open points: the Supabase plan is **Free**, client sign-ups are **on**, and the Approve step-up is the **console password**. Where A1 and the bullets above differ, A1 wins; the bullets marked "*Superseded by A1*" stay visible as history. Until the v2 cutover commit, the v1 console password gate is still the only gate in production (`docs/api.md` 1.2.0). Design: `docs/adr/009-supabase-auth.md` (amended by Wave D). Rulings: plan §7 (R-19…R-40). Pinned contracts: `docs/plans/v2-auth-build-plan.md` §3 (V2-C1…C11; a contract wins over prose). **No build wave starts before A1 is committed** (R-19).

- **Supabase plan: Free.** The Pro-only controls (session time-box, inactivity timeout, leaked-password check, log drains) are not used. Free allows two projects: production and a separate dev project.
- **Two Netlify sites from this repo (R-20).** The **main site** (`<main-host>`, the existing site) serves the public PWA, its service worker and manifest, Netlify Forms and `/api/forecast`. A new **auth site** (`<auth-host>`, same repo, branch `main`) serves `console.html` (`/console`, `/console/*`) and `auth.html` (`/login`, `/signup`, `/auth/*`, `/account`, and every other path as a not-found state). It also runs every `/api/console/*` function, `agent-job-background` and `console-reaper`, and holds every console secret. Both sites are a static front end plus Functions, so D-001 holds.
- **Invariant A, two-site form (R-21).** (1) The auth site serves only output built from deny-listed sources and npm packages: no `index.html`, main-bundle chunk, service worker or manifest. (2) It **never answers with a redirect to another origin**, on any path; `auth.html` first strips any `#…`. (3) Both entries refuse to start unless `location.origin` is the auth origin and `window.opener` is null. (4) The main site never loads supabase-js, has no Supabase host or publishable key in its build, and serves no auth page; its `/login`, `/signup`, `/account*` and `/console*` answer 301 to the same path on the auth site, and `/auth/*` answers 404.
- **Supabase URL configuration (R-22).** Site URL = `https://<auth-host>/auth/callback`. The redirect allow-list is exactly `https://<auth-host>/auth/callback`, `/auth/confirm`, `/auth/reset-password` and `/console/callback`. `<main-host>` appears nowhere in Supabase. No wildcards; `localhost` only in the dev project. Email templates use `{{ .RedirectTo }}`, never `{{ .SiteURL }}` plus a path.
- **Sessions in memory only, with our own PKCE leg (R-23).** Both entries use `persistSession: false`: nothing in `localStorage`, IndexedDB or cookies, and no `BroadcastChannel`. Each entry is a single-page app; a reload, a new tab, or moving between the console and the sign-in pages means signing in again. Google runs through our own PKCE leg in deny-listed `src/auth/oauth.ts`: the verifier waits in that tab's `sessionStorage` for at most 5 minutes and is deleted before the code exchange. The library's stock PKCE flow is the fallback only if our leg fails the real-project check.
- **Console sign-in: Google only; no MFA anywhere (R-24).** `/console` offers only Continue with Google: no email and password form, no TOTP. No code calls the MFA API, and MFA enrolment and verification are switched off in the dashboard. Clients use `/login` with email and password or Google.
- **The gate (R-25…R-27).** On every console request: (1) same-origin, (2) Bearer shape, (3) token verified, then the 8-hour limit, (4) the session checked with Supabase on POST routes, (5) exactly one `super_admin` role row, then (6) **the unlock**: after Google sign-in, the owner types the **console password** (`CONSOLE_PASSWORD_HASH`, scrypt) once at `POST /api/console/unlock`. This works only for a session that signed in with Google, and it records an unlock bound to that session's `session_id` for at most 8 hours. `POST /api/console/lock` ends it at sign-out. **Approve** sends `{ password }` and checks the console password again every time. New error codes: 403 `unlock_required` and 403 `password_failed`. `aal2`, `mfa_required`, `step_up_required`, `csrf_failed` and `login_failed` are gone. Supabase unreachable means 503 `auth_unavailable` (fail closed).
- **Env (R-28).** `CONSOLE_PASSWORD_HASH` and `SESSION_SECRET` **stay permanently, on the auth site only**. They no longer retire after the soak. `SESSION_SECRET` derives only the lockout key and the password-version key. The console password is **new**: at least 16 random characters from a password manager, used nowhere else. Every console variable lives on the auth site, never as a team-shared variable. After the soak, the main site keeps only what `/api/forecast` needs. Still no `SUPABASE_*` env vars (R-1).
- **Cutover and soak with two sites (R-29).** First the auth site is created with its domain and env. Then the owner is set as `super_admin` in Supabase, with sign-ups still off. **One merge to `main` deploys both sites**, with no dual mode. For 14 days the main site keeps its v1 console env and its v1 Blobs store: rollback means an Instant rollback of the main site and stopping the auth site from publishing. After the soak, the owner deletes the console variables from the main site, purges its `auth/*` Blobs keys and disables the legacy Supabase keys. v1 jobs, proposals and audit records are not migrated.
- **Sign-ups on (R-31).** `/signup` is live. Confirm email and Confirm phone are both on, the minimum password length is 12, anonymous sign-ins are off, and there is no CAPTCHA at launch. Custom SMTP is set up **before** sign-ups open. The public site gets plain "Sign in" and "Create account" links to the auth site in the footer of home, the planner and About. Accounts are deleted on request by email. Sign-ups open only after the launch gates pass: custom SMTP, the privacy notice, the owner's privacy answers, the owner as `super_admin`, Confirm email on, the iPhone check, and a rule for unconfirmed accounts.
- **First super_admin (R-32).** (1) With sign-ups off, the owner creates her user in the Supabase dashboard with her Google address; the trigger gives it `user`. (2) She sets `super_admin` in the SQL editor with the statement above. (3) At the cutover she signs in with Google on `/console`. If linking to that user doesn't work while sign-ups are off (*unverified*), she opens sign-ups for that minute only. (4) Only then do sign-ups go on.
- **Plans.** If the Supabase Free project pauses after 7 days of low activity, the console and client sign-in stop until she resumes it in the dashboard. Booking and the deposit are unaffected. Netlify stays on Free (D-005) with two sites, **subject to the two-site check (R-38)**. If Free can't host the second site, the owner decides; the build doesn't start.
- **Unchanged from D-009:** Data, Amends D-001, Amends D-002 and Keys; JWT expiry 10 minutes, the 8-hour absolute limit and 30 minutes idle sign-out (idle sign-out now also calls `lock`); D-008 stays reserved for the owner's sign-off on ADR-008.

### D-009 amendment A2 (2026-12-02): phase 1, client accounts on the main site

**Status:** Accepted by the owner on 2026-12-02 ("I want registration and login capability", and the three follow-up answers). **Being built.**

- **Client accounts first, on the main site.** Email and password sign-up, sign-in, sign-out and password reset go live on `https://photobooking-beltram.netlify.app` (Supabase project `kzlsrvoofsfgesfwfbky`, Free). Continue with Google comes next, after the owner sets up a Google Cloud OAuth client.
- **The Agent Console is unchanged:** it stays on the v1 console password and does not trust Supabase sessions. That is why A1's separate auth site is not needed yet. The sign-in pages move to the auth site when the console switches to v2 (A1, R-20).
- **Email confirmation stays on.** Until a custom SMTP service is connected, only the owner's own address can receive the emails; clients are not invited before that.
- **Everything else in D-009 and A1 holds:** the publishable key only (never a secret or `service_role` key), `profiles` under RLS with the role guard, memory-only sessions, bookings in Netlify Forms, no MFA.
- **Build brief:** `docs/plans/v2-phase1-client-accounts.md`.

---

## D-010 · Accept / Decline for booking requests

**Status:** Requested by the owner on 2026-12-04 ("can u do both?"). Accepted by the owner on 2026-12-04 (full refund on decline; no client details on the Bookings page, so no Netlify access token). Plan: `docs/plans/accept-decline-plan.md`. Security requirements: `docs/plans/accept-decline-security.md`. Record: `docs/adr/010-accept-decline.md`.

- **Part 1: reply links in the booking email.**
  - The booking form sends two more fields, `reply_accept` and `reply_decline`. Each holds one link to `https://photobooking-beltram.netlify.app/reply#…`.
  - The part after `#` holds the booking reference, the client's email address and name. It stays on the phone and never reaches our server.
  - The reply page is separate from the rest of the app and can't be changed by an Agent Console proposal. It saves nothing, sends nothing and **never asks for a password or a payment**.
  - Daniella chooses whether a deposit arrived (or it's a School Plays quote). The page then writes an email draft in her own mail app with wording kept in the app. **She checks the address and presses Send herself.**
  - Anyone can send a form, so the page treats everything in the link as untrusted. If a link looks wrong or the page refuses it, she uses **Reply** in her mail app.
- **Part 2: a private Bookings page with no client details.**
  - When Netlify accepts a booking, a function records **only** the Netlify submission id, the booking reference, the session type, the requested date, the time it arrived, and a status: **pending, accepted or declined**. It goes in Netlify Blobs. **No name, email, phone, notes or any other client detail.**
  - Inside the Agent Console, behind the console password, the Bookings page lists these records. Her buttons set the status (each change is recorded with its time), and open the reply draft.
  - Client details stay in the booking email and the Netlify dashboard. The page has no Netlify access token and can't read or delete submissions.
  - It runs only on a console page that loads no Agent Console-proposable code.
- **Replies are drafts, never automatic.** No email service (such as Resend) and no email API key. Adding one needs a new decision.
- **When Daniella declines a date (closes D-007 open question 1).**
  - If the client paid the deposit, she refunds it **in full** in the Stripe Dashboard, unless the client takes another date she offers.
  - A move to a date Daniella offers **doesn't use the client's one move**.
  - Stripe doesn't return its fee on a refunded payment, and the refund takes about 5–10 business days to reach the client. The app still holds no Stripe key (D-007).
- **What doesn't change:** bookings live only in Netlify Forms (D-002, as amended); one email notification per booking and no calendar (D-003, as amended); no other servers (D-001); Netlify Free plan (D-005).
- **With v2 (D-009):** the Bookings page and its functions move to the auth site with the rest of the console at the cutover. Existing status records are copied once or start fresh, as the v2 build plan decides.

### D-002 amendment A1 (2026-12-04, with D-010)

- The booking form gains two fields, `reply_accept` and `reply_decline` (D-010). The blueprint lists them like every field.
- The "function subscribed to the form-submission event" named above now exists. It copies **only** the submission id, booking reference, session type, requested date and arrival time into a **booking index** in Netlify Blobs (`bookings/index/<submission id>`), with a status. **No client personal data.** Booking details otherwise stay only in Netlify Forms.
- A private, owner-only **Bookings page** in the Agent Console shows that index. It's a status list, not the old inbox: it can't read or delete submissions. Still **no database**.

### D-003 amendment A1 (2026-12-04, with D-010)

- Daniella still confirms by email or phone. The app now **writes the reply for her** as a draft in her own mail app (D-010), and she sends it herself. Still **no email provider and no API key**.
- The status on the Bookings page is a note for Daniella, not a calendar or an availability system. Still **no calendar**.
