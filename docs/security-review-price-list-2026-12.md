# Security and privacy review: price list and 20% deposit (D-007 amendment A1)

Reviewer: security-expert (Bastian) · 2026-12-04 · Branch `claude/keen-mayer-0yzqh8`, commits `39fdd20..6565bfb`

## Verdict: APPROVE WITH NOTES

The money path is sound. School Plays cannot reach Stripe, either by type or at run time. Every amount equals `quote()`, and tampered input cannot select another package's link or an outside URL. No rule was weakened in the agent team's files. One low-severity reconciliation bug (N-1) should be fixed on this branch before merge. The other notes are hardening.

**Merge condition (not a finding):** this range edits deny-listed files: `src/content/payment-links.ts`, `src/lib/score.ts`, `docs/decisions.md` and `CLAUDE.md`. They were committed by an agent on a branch. That is allowed, but the owner must read and merge them personally, and A1 says so itself ("takes effect when the owner reviews this diff and commits it"). A relayed "approved by the owner" is not that review.

## What was checked

| Area | Result |
|---|---|
| Narrowing before `paymentLinkUrl`, `location.assign` and `rememberSubmittedBookingRef` | `book.ts:604` (`isPricedPackageId(pkg)`, else the quote is confirmed and the function returns), `resend-banner.ts:42` (`isPricedPackageId` + finite deposit). `PAYMENT_LINKS` is `Record<PricedPackageId, string>`, and `paymentLinkUrl` and `rememberSubmittedBookingRef` take `PricedPackageId`, so `src` and `functions` typecheck clean. |
| School Plays at run time | `paymentLinkUrl("school-play")` throws (own-property check), `quote("school-play")` throws, `rememberSubmittedBookingRef(…, {packageId:"school-play"})` stores nothing, and the schema rejects any amount or terms tick for `school-play` (`not_allowed`). |
| Amounts equal `quote()` | All 8 deposits match A1 and the link comments ($40, $50, $140, $110, $150, $70, $100, $50). The schema requires all three amounts plus terms for priced packages, and rejects `""`, absent keys, wrong values and `event_hours` ≠ `""`. `headshots` amounts with `package=headshots-rush` are rejected. |
| Tampering | `?package=` values `__proto__`, a URL, `event` → dropped. Saved state `package` is a free string, but every consumer narrows it (`packageOf`, `quoteFor`, `isPricedPackageId`), and the schema enum blocks it before the POST. Stored `lastBookingPackage=__proto__` reads back as `null`. The 8 links are distinct. |
| `LINK_PATH` and origin | Unchanged. Off-origin, `http:`, userinfo, `-` in the path and look-alike hosts are all rejected. Placeholders use `_` and pass. |
| Quote send path | `sending` is checked synchronously before `setSending(true)`, the form is removed on success, and `finished` stops re-render and popstate. `clearState()` runs. Nothing is logged. The ref and all text are rendered through `h()` (text nodes only). The `guard:src` `inner-html`, `inline-style`, `hidden-characters` and blueprint rules pass. `index.html` is unchanged, `bot-field` is still sent empty, and `headshots_delivery` is never posted (`fetch` sends `wireValues` only). |
| `score.ts` | Still no imports. `SessionType` is a local union. `KID_SESSIONS` is a module constant with no I/O. `forecast.mts` passes no session type. |
| `.claude`, `knowledge` | Only price, percentage and School Plays wording changed. No tool, `Agent`, approval, deny-list, handoff or untrusted-text rule was touched, no new URLs, no injection phrases, no hidden Unicode (whole diff scanned). |
| Deny-list | `paths.ts` is unchanged. `^src/content/payment-links(\.|\/)` still covers it by stem. `tests/functions/paths.test.ts` has 871 tests and all pass. |

## Findings

**N-1 · Low · `src/pages/book.ts:665-696` (`showQuoteReceived`).** The pending booking ref is not cleared after a quote request. `clearState()` removes the wizard state, but `pendingBookingRef` survives. A priced booking for the same date in the same tab would then get the quote's reference, so one `client_reference_id` would match two Netlify Forms entries, which muddles payment reconciliation. The reverse case (priced attempt, Back, then School Plays) is the same.
*Fix:* call `clearPendingBookingRef()` (from `src/lib/booking-ref.ts`) next to `clearState()` in `showQuoteReceived`. Add a test: after a quote is sent, the next `ensureBookingRef` returns a new ref.

**N-2 · Low (hardening) · `src/components/resend-banner.ts:42-60`.** The Pay label shows the draft's own `deposit_cents`, not `quote(pkg).depositCents`. Stripe charges the link's fixed price, so no money is at risk, but an edited or stale draft could show a different amount than the one charged.
*Fix:* show `quote(pkg).depositCents`, and offer Pay only when the draft's value equals it.

**N-3 · Info · `src/pages/book.ts:449` vs `:612`.** The link is chosen from `pkg`, captured when the review step renders, while the POST sends `state.package`. They cannot differ today, because every package change re-renders step 5.
*Fix (optional):* choose the link from `parsed.data.package`, so the link and the stored request come from the same value.

**N-4 · Info · old offline drafts.** A draft saved before this deploy (package `family`, 30% amounts) is still sent from the queue without being checked against the current schema. It shows "sent, no pay", so no money moves, but Daniella may receive an old-price request.
*Fix (optional):* re-check queued drafts with the schema before sending.

**N-5 · Info · naming.** "Amendment A1" now names both a D-007 amendment and a D-009 amendment. Say "D-007 A1" or "D-009 A1" in every reference. This is for `meta-agent` and the owner.

## Residual risks for the owner (unchanged in kind by this change)

- `src/lib/pricing.ts`, `book.ts` and `resend-banner.ts` are proposable (each carries the `booking_payment_flow` banner). A console proposal could show a different deposit, or pass another priced id to `paymentLinkUrl`, for example the $40 headshots link for a $700 engagement. Your Approve and the banner are the control. Hardening for a later human commit: keep each link's expected deposit in deny-listed `payment-links.ts` and make `paymentLinkUrl` throw unless the submitted `deposit_cents` equals it.
- Before launch: create the 8 links as fixed-price, quantity-1 products, replace the placeholders in a human commit (`guard:release`), and deactivate the five old links.
- The `tests/guards/**` edits in progress (Tess) are build gates. They need a security look before merge.
