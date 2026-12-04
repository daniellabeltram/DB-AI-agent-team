# Plan: new price list and 20% deposit (amends D-007)

Owner: `orchestrator` (Conrad). Drafted 2026-12-03 on branch `claude/keen-mayer-0yzqh8` (from HEAD `39fdd20`).
Status: **planned, not built.** The baseline is green: `npx vitest run` gives 37 files and 1,980 tests.

## 1. Goal

Replace the five v1 sessions with the eight sessions from the owner's own site and lower the deposit from 30% to **20%**. The deposit stays non-refundable and is still paid through Stripe Payment Links. The balance is still due on the shoot day, and the reschedule rules don't change. School Plays has no fixed price: it becomes a **quote request** with no online deposit.

**Authority.** This is an amendment to D-007. The owner gave it on 2026-12-03, and it was **relayed to the orchestrator by the main session**. The amendment goes into `docs/decisions.md` in this branch's human-reviewed commit. The owner confirms it by reviewing that diff before pushing to `main`. D-001…D-006 and D-009 are unaffected. No new server, field store or env var is added.

## 2. Pinned contract (PC-1…PC-7; Wave 1 may refine these, and the orchestrator re-pins before Wave 2)

**PC-1 Package ids** (the wire value of `package`, the `/book?package=` value and the `PackageId` type), in display order:

| id | Name (client copy) | Length | Total (cents) | 20% deposit (cents) | Balance (cents) | Online deposit |
|---|---|---|---|---|---|---|
| `headshots` | Professional Headshots | 1 hr | 20000 | **4000** | 16000 | yes |
| `headshots-rush` | Professional Headshots, rush | 1 hr | 25000 | **5000** | 20000 | yes |
| `engagement` | Engagement Photoshoot | 2 hr | 70000 | **14000** | 56000 | yes |
| `graduation` | Graduation | 2 hr | 55000 | **11000** | 44000 | yes |
| `adult-birthday` | Adult Birthday Parties | 4 hr | 75000 | **15000** | 60000 | yes |
| `baby-toddler` | Baby / Toddler Photography | 2 hr | 35000 | **7000** | 28000 | yes |
| `kids-birthday` | Kids Birthday Parties | 3 hr | 50000 | **10000** | 40000 | yes |
| `real-estate` | Residential Real Estate | 2 hr | 25000 | **5000** | 20000 | yes |
| `school-play` | School Plays | 2 hr | none | none | none | **no (quote request)** |

- Deposit = `round(total × 20 / 100)` in whole cents. Every amount above is exact, so nothing rounds. `DEPOSIT_PERCENT = 20`.
- **Rush (proposal; Penny confirms).** Rush is a **separate package id** with its own fixed-price Payment Link: one link per price, and no new form field. The home list shows **eight** session cards, with Headshots as one card. The wizard offers rush as a choice inside Headshots (Standard $200 / Rush $250), and that choice sets `package` to `headshots` or `headshots-rush` (Wren designs it).
- `PRICED_PACKAGE_IDS` = every id except `school-play`. `PAYMENT_LINKS` is a `Record<PricedPackageId, string>`, so `school-play` has no link by type.
- **Removed:** `mini`, `portrait`, `couples`, `family` and `event`, together with Event hours (`EVENT_*` constants, the adjustable-quantity link, `eventHoursLine` and `eventSummaryLine`). Every new session has a fixed price.
- **No photo counts.** `PackageCopy.photos` and every "N edited photos" claim are removed.

**PC-2 Booking form fields (C-1).** The field names and their order **don't change**, so the `index.html` blueprint keeps every input (D-002: field names are a stable contract).
- `event_hours` stays in the blueprint and in C-1. The wizard always sends it empty, and the schema rejects a non-empty value (`event_hours.not_allowed`).
- For `school-play`, `total_cents`, `deposit_cents` and `balance_cents` must be `""` and `terms_accepted` may be `""`. For every priced package, the three amounts must equal `quote()` (as today), and `terms_accepted` is required (as today).
- The `adults`/`children` "family max 6 people" rule goes away unless Dawn keeps a cap for a new package.

**PC-3 Quote-request flow (`school-play`).** The wizard runs the same steps but has no deposit summary, no terms checkbox and no Pay step. The final button sends the Forms POST. On 2xx it shows a "Request received" confirmation in the page that says Daniella will reply with a quote. Per D-003 it never says "Booked". There is no navigation to Stripe and no `/booking/deposit-received`. Wren owns the exact flow, and Dawn the wording.

**PC-4 Stored package (`lastBookingPackage`, booking-ref.ts).** The value is a priced package id only, with no `:` suffix. Legacy values (`family`, `event:3`, …) read as `packageId: null`, and the page then shows its generic text. `school-play` is never stored because it never goes to Stripe.

**PC-5 Setting (indoor/outdoor) per package (proposal; Dawn confirms).** A new `setting` field on `PackageCopy`, with the values `"outdoor" | "indoor" | "either"`.
- Proposal: engagement and graduation `outdoor`; headshots (both), baby-toddler, adult-birthday and kids-birthday `either`; real-estate and school-play `indoor`.
- The free weather move applies **only when the shoot is outdoor** (D-007 open question 4, assumed yes). The questionnaire's `indoor_outdoor` answer is the evidence for `either` packages.

**PC-6 Score session type (`src/lib/score.ts`, H-2, human commit).** `SessionType` becomes the PC-1 ids, declared locally in `score.ts` with no new import (it runs inside `forecast.mts`). The "easier on kids" heat reason applies to `baby-toddler` and `kids-birthday`, and replaces `family`. Score weights don't change.

**PC-7 Copy rule.** Every client-facing "30%" becomes "20%". Prices display from `pricing.ts` cents or the hand-written strings in `policy.ts`, and the guard cross-checks them. School Plays shows the price line **"Price depends on package"** (or Dawn's wording) and the CTA "Request a quote".

## 3. Waves (each Agent call is independent within a wave)

| Wave | Agent | Files it may edit | Output |
|---|---|---|---|
| **1 (parallel)** | `payments-stripe-expert` (Penny) | `src/lib/pricing.ts`, `src/lib/booking-ref.ts`, `src/lib/booking-schema.ts`, `src/content/payment-links.ts`, `docs/decisions.md` (D-007 amendment), `docs/stripe-setup-checklist.md`, `docs/adr/007-stripe-payment-links.md` | Confirms or changes PC-1, PC-2 and PC-4; gives the Stripe owner checklist |
| 1 | `photography-domain-expert` (Dawn) | `src/content/policy.ts` (PACKAGES, POLICY 20% wording, WEATHER_MOVE), `src/pages/questionnaire.ts`, `src/lib/score.ts` | Confirms PC-5 and PC-6; writes the session copy and the quote-request wording |
| 1 | `ux-designer-apple-hig` (Wren) | none (spec only) | The rush choice and the quote-request flow (PC-3) as acceptance criteria |
| 1 | `meta-agent` (Mira, optional) | `.claude/skills/pricing-deposit-policy/`, `.claude/skills/stripe-payment-links/`, `knowledge/payments-stripe-expert/**`, `knowledge/photography-domain-expert/**` | The skills and knowledge show the new list and 20%; `npm run examples` passes |
| **2** | `frontend-engineer` (Piper) | `src/pages/book.ts`, `src/pages/home.ts`, `src/pages/deposit-received.ts`, `src/components/booking-state.ts`, `src/components/ui-text.ts`, `src/content/copy.ts`, `index.html` (check only) | Wizard, home list and confirmation built to Wren's criteria; the build passes |
| **3 (parallel)** | `qa-engineer` (Tess) | `tests/unit/**`, `tests/e2e/**`, **`tests/guards/lib.mjs`, `lib.d.mts`, `source-guards.mjs`, `release-check.mjs`** (deny-listed, so a human commit) | Build, vitest and Playwright all green, then GO or NO-GO |
| 3 | `security-expert` (Bastian) | none | Review of the money and redirect paths (payment-links, pricing, booking-schema, book.ts redirect, score.ts in forecast) |

Sequence constraints:
- Wave 2 needs Wave 1's exports (Penny's `pricing.ts` API, Dawn's `PACKAGES` shape) and Wren's criteria.
- Wave 3 needs Wave 2.
- Parallel agents don't commit. The main session commits once per wave, so no two git writers race.
- The guard rule `price-table` in `tests/guards/source-guards.mjs` matches each D-007 row with this regex: `| <Name> | $<price> | … | **$<deposit>** | $<balance> |`. Penny's new table should keep that shape, so Tess's guard update stays mechanical.

## 4. Not changed by agents (human edit by the main session)

`CLAUDE.md`'s D-007 bullet changes only through a human-reviewed commit. The orchestrator doesn't edit it on an agent's relay. The replacement text is in the orchestrator's report to the owner.

## 5. Known follow-ups

- **Old links.** Old e-mailed questionnaire links (`?package=family`) and old `/book?package=mini` links fall back to "Choose a session".
- **Old Payment Links.** Deactivate the five old Payment Links in the Stripe Dashboard if they were ever created.
- **Mentions outside the build.** `.claude/agents/orchestrator.md`, `.claude/agents/payments-stripe-expert.md`, `.claude/skills/{photography-business,client-copywriting,apple-hig-ux,system-architecture}` and several `knowledge/*` examples still mention 30% or the old list. This is a `meta-agent` follow-up beyond the optional Wave 1 scope.
- **Historical records.** `docs/release-report-v1.md` and `docs/plans/v1-*` stay as they are.
