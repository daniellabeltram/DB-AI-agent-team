# Security review: D-010 Part 1 (Accept / Decline reply links)

**Reviewer:** `security-expert` (Bastian) · **Date:** 2026-12-04 · **Branch:** `claude/keen-mayer-0yzqh8`, `git diff aa7a4f8..9614dad` (2495672 and ecdafab are WIP snapshots of the same work) · **Against:** R1-1…R1-17 in `docs/plans/accept-decline-security.md`, C-8 in `docs/plans/accept-decline-plan.md` §3.2, D-010.

**Final verdict (re-check of HEAD 8273627, see the last section): APPROVE WITH NOTES.** One gate remains before merging to `main`: the owner's C-3 report.

**First-round verdict for 9614dad: REQUEST CHANGES.** The page itself is well built: strict parse, `textContent` only, `mailto:` from constants, deny-listed, isolated entry, exact-match CSP, SW bypass. Three things are missing before it can merge to `main`: the R1-12 build guards, a fix for a wrong date in the draft, and the R1-16 proof. Once C-1…C-3 below are closed, it becomes **APPROVE WITH NOTES** and needs no new review round beyond my re-check of the guard rules.

**What I checked:** I built 9614dad in a clean worktree (`npm run build`: typecheck, 28 source guards, vite, 12 dist guards, all passing). I read `dist/reply.html` and its chunks. I ran the reply, schema, SW, paths and guards suites (1,372 tests, all passing). I measured the worst-case `mailto:` length (1,868 characters, under 2,000; a 100-character CJK name fails the 600-character fragment limit first, which is a fail-closed outcome). I added the reply deny cases to `knowledge/security-expert/examples/01-path-policy.mjs`.

## MUST fix before merge

| # | Sev. | Where | Finding | Fix |
|---|---|---|---|---|
| C-1 | Medium | `tests/guards/**` at 9614dad | **R1-12 guards are absent.** There is no reply-closure rule and no banned-API scan, and `import-direction` and `inner-html` don't cover `src/reply/**`. There is also no dist rule for `reply.html`. The code is clean today (I read every import), but nothing keeps it that way. | Tess's uncommitted work in the tree (`reply-closure`, `reply-link-importers`, `distReplyRule`, `src/reply` in `import-direction`) is the right shape. I re-check it when it lands. The dist rule must prove that **every chunk `reply.html` loads was built only from `src/reply/**`, `node_modules` or Vite virtual modules**. A filename, size and banned-API scan is the minimum. The exemption for the polyfill's `fetch` must match only Vite's polyfill. The stronger option is a `generateBundle` check on `chunk.moduleIds` in deny-listed `vite.config.ts`, like `confineToRepo`. Also scan `dist/reply.html` for inline script and style. |
| C-2 | Medium (integrity of mail she sends) | `src/reply/mailto.ts:57`; cause `src/components/booking-state.ts:151` | **The derived date can be wrong.** The ref is created once and kept when the client changes the date later (ruling 3: a failed send or Back from Stripe, then a new date, then Pay). The draft would then say "I can take Saturday, December 21, and your session is confirmed" for a date the client no longer asked for. | Simplest: pass `dateLabel: null`. The templates already fall back to "the date you requested". Alternative (Eero's contract call): add a sixth key `d` = `preferred_date`. I **pre-approve it under R1-5**: `^\d{4}-\d{2}-\d{2}$`, a real date, and checked equal to `preferred_date` by the schema's `mismatch` check. It's the same data the notification already shows. See Q3. |
| C-3 | Gate (not code) | P1-0 / R1-16 | **No record that the notification renders the link fields as inert text**, or of which of her mail apps make the URL tappable. | Tess and the owner run it on the live form now (the current code is enough: put the sample URL in `notes`). Record the result in the QA report. **Also check:** a booking whose fields carry two URLs lands in *Verified submissions*, not *Spam*. Notifications go out only for verified submissions, so a spam-flagged booking sends no email (*unverified* whether Netlify's spam filter weighs URLs). |

## Notes (fine to ship with; fix when convenient)

- **N-1 Low**, `src/reply/parse.ts:90`: the name allows `.`, so `Alex. Your deposit failed. Pay at evilpay.example` passes and lands in her greeting (T1-2). Her preview is the control. Optional tightening: reject `\.\p{L}{2,}` (keeps `J.R.` and `O’Brien`).
- **N-2 Low**, `tests/guards/lib.mjs:721`: `replyCspMissing` checks only that the two header blocks exist, and `scanCsp` skips blocks with no CSP. Deleting the CSP line from the `/reply` block would pass. Require the CSP, `no-store`, COOP, `noindex` and `Referrer-Policy` in both blocks.
- **N-3 Low**, `reply.html`: add `<meta http-equiv="Content-Security-Policy">` with the R1-14 policy (minus `frame-ancestors`, which a meta tag ignores; the header and `X-Frame-Options: DENY` cover it). Then the policy holds even if Netlify's header precedence or a `/reply/` path surprises us (Q5). The meta `referrer` tag is already there.
- **N-4 Low**, `src/reply/copy.ts:13` and `src/reply/config.ts:26`: there are two constants for her address. Add a unit test that `CONTACT_EMAIL` is in `OWN_ADDRESSES` (or import it from config), so the sign-off address is always refused as a recipient.
- **N-5 Info**, `src/reply/copy.ts:133`: `refundReminder` is written but not shown. The decline-with-deposit draft promises a full refund, and nothing on the page reminds her to do it in Stripe. Route to Wren and Dawn (T1-9, business).
- **N-6 Info**: `/reply/i` in `BOOKING` banners any path containing "reply". Over-flagging is harmless.

## Rulings on the team's open items

1. **`MAIN_ORIGIN` in `src/reply/config.ts`, plus the dist exemption: holds.** The literal is pinned by `RESTRICTED_HOSTS` to two deny-listed files. The dist exemption strips only that exact origin, and only in `dist/assets/*.js` (`sw.js` and HTML stay strict). It adds **no egress**: it is our own origin, which CSP `'self'` already allows. Conditions:
   - never `location.origin` (as built);
   - at the v2 cutover, merge it with `MAIN_ORIGIN` in `src/content/site-origins.ts` and keep one entry in `RESTRICTED_HOSTS`;
   - if she moves to a custom domain, change it in a human commit (old links keep working on the `netlify.app` alias).
2. **The shared `assets/config-*.js` chunk: accept.**
   - Why it's safe: Rollup puts a module in that chunk only when both entries import it, and the reply entry's graph is fixed deny-listed code. So no proposable module can get there. Today it holds `config.ts` (deny-listed) and Vite's polyfill (npm).
   - `manualChunks` can't fix sharing: a module lives in exactly one chunk.
   - `modulePreload.polyfill: false` is **optional**. It would remove the only `fetch` in the reply closure, at the cost of preloading on Safari < 17. Under `connect-src 'none'` that `fetch` is blocked anyway, and the module still loads.
   - What I require instead is the C-1 dist rule.
3. **Date in the draft from the validated ref: safe as data, wrong as fact.** Digits, formatted by our code, no injection: that part is fine. But the ref date isn't reliably the requested date (C-2). Don't ship it as built; use one of the two C-2 fixes.
4. **Her business address in the sign-off: OK.**
   - It isn't client PII, it's already public on the site (`src/components/ui-text.ts`, the privacy notice), and it isn't a URL in R1-7's sense.
   - It lives in deny-listed copy, which matters: a changed sign-off address would redirect client replies.
   - Add the N-4 test.
5. **CSP exact match and header precedence: the design is safe in every outcome I can think of.**
   - If Netlify sends both CSPs (as two headers or comma-joined), the browser enforces both, and `'none'` wins.
   - The meta tag already covers `Referrer-Policy`, and the fragment is never in a Referer anyway.
   - Neither `Cache-Control` nor COOP is set site-wide.
   - **After deploy, run `curl -sI` on `/reply`, `/reply.html`, `/reply/` and `/reply?x=1`.** Pass criteria:
     - a `content-security-policy` containing `default-src 'none'` and `connect-src 'none'`;
     - `cache-control: no-store`;
     - `cross-origin-opener-policy: same-origin`;
     - `x-robots-tag: noindex`;
     - `x-frame-options: DENY`.

     `/reply/` may miss the `/reply` block. If so, N-3 covers it. If `/reply` itself lacks the reply CSP, tell me and ship N-3 in the next human commit.
6. **2B addressless draft: APPROVE WITH NOTES.** `mailto:?subject=…&body=…` carries no client data, so it meets R1-7 and R2-13. Conditions:
   - `email` stays `undefined` (never `""`, never filled from any stored value);
   - the greeting is "Hi," with no name;
   - the same three-way choice is required;
   - the "add the address from the booking email for PB-…" note is shown;
   - the date comes from the index's validated `sessionDate` (the real requested date), never from the ref (C-2);
   - the builder is the deny-listed `src/reply/mailto.ts`, imported by deny-listed console code inside the R2-1 isolated document.

   Her mail app may autocomplete a recipient. That's R-4 and her check.
7. **E-3 (Part 2): design as if anyone can call it, then let a live test decide.**
   - Forum reports (not docs) say event-named functions refuse direct browser calls. That is not proof.
   - The risk isn't PII: the index holds none, and `onlyIfNew` stops overwrites. The risk is **integrity**. Netlify submission ids look like timestamp-based ObjectIds (*unverified*), so a forger could pre-create rows for future ids and block the real ones (T2-8).
   - Ruling:
     1. The event function has **no `config.path`**.
     2. Before Part 2 ships, Nell or the owner POSTs and GETs `/.netlify/functions/submission-created` on the deploy and confirms in the function log that the handler never ran.
     3. If it ran, the **signed outgoing webhook is required**: `FORMS_WEBHOOK_SECRET`, Functions env only, marked secret; verify the JWS signature and the body hash before any write; reject otherwise with no detail.
   - Either way, the email stays the source of truth. v2 needs a cross-site write anyway (plan R-6), so Eero may simply pick the webhook now.

## R1 checklist

| R1 | Status |
|---|---|
| 1 no credential prompt, "never asks" line, links nowhere | Met |
| 2, 3 runbook habits | Met (`docs/runbook.md`) |
| 4 one fragment format, `URLSearchParams`, `booking` form only, ≤ 600 | Met |
| 5 five keys only | Met (a `d` key is pre-approved only as the C-2 fix) |
| 6 strict parse, raw-ASCII email, allow-listed name, generic failure, no echo | Met (N-1 optional) |
| 7 `mailto:` from constants, subject and body only, CRLF, ≤ 2,000 | Met, except the date (C-2) |
| 8 Unicode cases | Met (`tests/unit/reply-parse.test.ts`) |
| 9 own addresses and domains refused, Gmail aliases canonicalized | Met (N-4) |
| 10 recipient large, deposit-check sentence, `textContent` only | Met |
| 11 one tapped `mailto:` anchor, nothing on load | Met |
| 12 separate deny-listed entry and guards | Entry and deny-list met. **Guards missing (C-1)** |
| 13 `replaceState` first, no network, no storage | Met |
| 14 headers | Met; verify with `curl` (Q5), N-2, N-3 |
| 15 SW bypass | Met (`src/sw.ts`, tests) |
| 16 inert-rendering proof | **Not done (C-3)** |
| 17 drop link fields after 2A | Not applicable yet (plan §3.6) |

## Residual risks for the owner

RR-1…RR-4 from the security plan stand. In particular:
- **RR-2:** proposable wizard code still calls the link builder. Read every diff with the booking banner.
- **RR-3:** reply links stay in her browser history.
- **New, RR-5:** a booking that the spam filter flags sends no notification and so no reply links. Check the Spam tab weekly.

Sources for Q7 (community, not official): [Test submission-created function](https://answers.netlify.com/t/test-submission-created-function/4353), [Locking down netlify function](https://answers.netlify.com/t/locking-down-netlify-function/9679).

## Re-check of HEAD 8273627 (2026-12-04)

**Fix commits:** c258403 (C-2, N-3, N-4), faeb890 (WIP), 8273627 (C-1, N-2, end-to-end tests).

**What I checked:**
- **Clean build:** I built 8273627 in a clean worktree. All 30/30 source guards and 13/13 dist guards pass, including `reply-closure`, `reply-link-importers`, `csp` and `dist-reply`.
- **Tests:** 1,319/1,319 reply, config, guards and paths tests pass.
- **Two mutation tests on the built `assets/config-*.js`:**
  - I appended a literal that exists only outside `src/reply/` (`"depositCents"`). `dist-reply` **failed** on the foreign literal.
  - I changed one byte inside Vite's polyfill. `dist-reply` **failed** on the pinned sha256.

**Status of each finding:**

| # | Status |
|---|---|
| C-1 | **Closed.** Source side: `reply-closure` is AST-based and covers the full R1-12 list, with computed access on host objects refused. It also checks `reply.html` and `reply.css`. `src/reply/` is added to `import-direction`. `reply-link-importers` is a two-way allow-list. Dist side: `dist-reply` allows only `reply-*` and `config-*` chunks, caps them at 24 KB, rejects banned markers, cuts out the polyfill only when it matches the pinned sha256, and fails on any foreign literal. |
| C-2 | **Closed.** `src/reply/mailto.ts` always passes `dateLabel: null`. |
| C-3 | **Open: the one gate before merging to `main`.** The live test booking `PB-20261219-F546` was sent (200). Waiting for the owner to report three things. |
| N-1 | Open, optional (name with domain-like text). |
| N-2 | **Closed.** Both blocks must carry all five headers with exact values. |
| N-3 | **Closed.** The meta CSP is in `reply.html` and checked in source and in `dist/`. |
| N-4 | **Closed.** `tests/unit/reply-config.test.ts`. |
| N-5 | Open, info: the refund reminder isn't shown on the page (UX, Wren and Dawn). |

**What the owner must report for C-3:**
1. The booking reached her inbox, not Netlify's Spam tab.
2. The `notes` text shows as plain text. No live HTML link was made from the sample `<a href>`.
3. Whether the sample reply URL is tappable in her mail app.

What happens next:
- **If 1 or 2 fails, stop.** Do not merge; tell me.
- **If 3 fails**, Part 1 still merges safely. The links just add nothing, and fallback 1B (Reply in her mail app with the saved shortcuts) is the way she replies.

**Ruling: `generateBundle` moduleIds check and `modulePreload.polyfill: false`. Neither is required now; I accept the heuristic.**
- **Why the source rule is the real proof:** Rollup places a module in a chunk `reply.html` loads only if the reply entry reaches it. `reply-closure` pins that graph to `src/reply/**`, which is deny-listed, as are `vite.config.ts` and `tests/guards/**`. So a console proposal can't change the chunking or the guard.
- **What the dist rule adds:** it is defense in depth, and both mutations above were caught.
- **Hardening for later:** add a `generateBundle` check that every `moduleId` of a chunk reachable from the reply entry is under `src/reply/`, `node_modules` or a `\0` virtual module. Do it in the next human-reviewed commit that touches `vite.config.ts` anyway (the v1.1 `console.html` entry, or a Vite bump). It is exact where the dist rule is a heuristic.
- **After a Vite upgrade:** re-read the new polyfill before updating `VITE_POLYFILL_SHA256`. Don't just copy the new hash.
