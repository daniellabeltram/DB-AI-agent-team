# PhotobookingTeam v1: Wave 2 brief (orchestrator)

Wave 1 is complete and green: typecheck, 651 tests in 17 files, the build and the guards, and the knowledge examples at 25/25. Read the plan (`docs/plans/v1-build-plan.md` §2–§4), Wren's criteria (`docs/plans/v1-acceptance-criteria.md`, including the rulings at the end), and **your section below**. The built modules are the source of truth. Read their exports before you use them.

## What Wave 1 built (import these, don't duplicate them)

| Module | Owner | Key exports |
|---|---|---|
| `src/lib/contracts.ts` | Eero | `BOOKING_FIELDS` (C-1), `QUESTIONNAIRE_FIELDS`, `QUESTIONNAIRE_QUERY`, forecast and console types |
| `src/lib/booking-schema.ts` | Eero | `makeBookingSchema(now)`, `bookingSchema`, `questionnaireSchema`, `bookingDateBounds`, `toFormBody`, `issuesByField`, `bookingSubject`. Errors are stable keys such as `email.required`; map them to `copy.ts` |
| `src/lib/pricing.ts` | Penny | `quote(pkg, hours?)`, `formatUsd`, `PACKAGE_IDS`, `EVENT_MIN_HOURS`=2, `EVENT_MAX_HOURS`=8 |
| `src/lib/booking-ref.ts` | Penny | `getOrCreateBookingRef`, `rememberSubmittedBookingRef`, `readLastBooking`, `clearPendingBookingRef` |
| `src/content/payment-links.ts` | Penny (deny-listed) | `paymentLinkUrl(pkg, {bookingRef, email})`, `hasPlaceholderPaymentLinks()` |
| `src/lib/golden-hour.ts`, `score.ts`, `locations.ts` | Sol | `formatClock`, `arriveBy`, `sunsetHint`, `todayInFlorida`, `addDays`, `LOCATION_IDS`, `getLocation` |
| `netlify/functions/forecast.mts` | Sol | `GET /api/forecast?location&date`. Beyond today+15 it returns 200 with `score: null`, `hourly: []` and confidence `none`. A 502 still carries `sun` |
| `src/content/copy.ts`, `policy.ts` | Dawn | `COPY`, `POLICY`, `PRIVACY`, `PACKAGES`, `eventHoursLine`, `formatCents`, helpers |
| `src/styles/tokens.css`, `base.css` | Sable | Class list in the comment at the top of `base.css` |
| `src/offline/draft-queue.ts`, `register-sw.ts`, `src/components/install-prompt.ts`, `src/sw.ts` | Kit | `saveDraft`, `registerBackgroundSync`, `promptToSendSavedDrafts`, `registerServiceWorker`, `mountInstallPrompt` |
| `netlify/functions/_lib/*`, `console-{login,logout,agents}.mts` | Quinn (deny-listed) | See the signatures in the next section |
| `netlify.toml`, booking blueprint in `index.html` | Nell | CSP `style-src 'self'`: **no inline styles, no `style=` attributes and no `<style>` blocks** |

## Orchestrator rulings

1. **C-7 change:** `build` runs **all** Vitest tests (unit + functions), not only `test:unit`, because the function tests are hermetic. Piper makes the change in `package.json`.
2. **Server-side code in `src/lib` (ADR-008 risk):**
   - `forecast.mts` imports `src/lib/{score,golden-hour,locations}.ts`, and console proposals may edit those files. Controls for v1:
     - (a) Tess's source guard bans `process`, `Netlify`, `globalThis`, `fetch`, `eval`, `Function(`, `import(`, `require(` and `XMLHttpRequest` in every `src/lib/**` and `src/content/**` file;
     - (b) Quinn adds a third server-computed banner, "Runs on the server, next to secrets", for any proposal touching a file that a function imports.
     - (c) Human review of every diff stays the main control.
   - The owner makes the final call on ADR-008. Deny-listing those three files is the fallback.
3. **The booking ref** stays stable even if the client changes the date at review. It's an identifier, not a date claim.
4. **Family over 6 people** is blocked with the inline error (owner question kept open).
5. **The console read policy** stays as Quinn built it (the `llm-agent-security` skill). Bastian rules on it in Wave 4.
6. **Only 3 models** (opus, sonnet, haiku) for console agents, as built.
7. **Coverage folder clash:** Piper sets a per-run `reportsDirectory` in `vitest.config.ts` only if it's simple. Otherwise run coverage one at a time.
8. **Payment-link host check:** Tess's guard allows `buy.stripe.com` only in `src/content/payment-links.ts` and in the `src/sw.ts` bypass rule.

## Wave 2 tasks (parallel; disjoint files)

### Piper (`frontend-engineer`): the pages
- **Files:**
  - `src/main.ts` (router; imports `tokens.css` then `base.css`; calls `registerServiceWorker` once)
  - `src/api.ts`
  - `src/pages/{home,book,planner,questionnaire,deposit-received,privacy}.ts`
  - `src/pages/console.ts` (lazy loader only; it dynamic-imports `src/console/main.ts`, which is Quinn's)
  - `src/components/**` except `install-prompt.ts`
  - `tests/unit/<ui pieces>.test.ts`, using happy-dom
  - `package.json` and `vitest.config.ts` for ruling 1
- **Build it from:** Wren's criteria G, D, H, B1–B5, BP, P, R, V, O and E, plus the rulings. Text comes from Dawn's `COPY`/`POLICY`, styles from Sable's classes. Use only `textContent` and DOM APIs; never use `innerHTML` with dynamic data. No inline styles.
- **Booking submission:**
  - Validate with `makeBookingSchema(new Date())`.
  - Then `POST /` urlencoded via `toFormBody`, with `form-name=booking` and an empty `bot-field`.
  - Only on a 2xx: `rememberSubmittedBookingRef`, then `location.assign(paymentLinkUrl(...))`.
  - Never log or store the returned URL; it contains the email.
- **Offline:** Pay is disabled, with "Save my request and send it later" calling `saveDraft`, then `registerBackgroundSync`. When that returns false, use `promptToSendSavedDrafts` on open and online.
- **The questionnaire page** posts to form `questionnaire` with `QUESTIONNAIRE_FIELDS`, prefilled from the `?ref&package&date&location` query.
- **Console:** keep it the **only** lazy chunk and never reference it from `index.html`. Public pages stay in the main bundle so they work offline.
- **Check:** the Pay bar's real height against `--pay-bar-height`.
- **Report:** bundle size before and after (budget: main JS ≤ 50 KB gzip).

### Quinn (`agent-console-engineer`): part B
- Files are in the plan's §4 Wave 2 row:
  - `_lib/{github,claude}.ts` (`agents.ts` already exists)
  - `console-{chat,jobs,proposals,reaper}.mts`
  - `agent-job-background.mts`
  - `src/console/**`: the console UI, deny-listed. Import only from itself or deny-listed files, plus `import type`.
  - tests
- **Requirements:**
  - S-1…S-8, including the step-up password on Approve via `verifyPassword`.
  - Add the third banner from ruling 2b.
  - Set the reaper schedule in its own file: `config.schedule = "@hourly"`.
  - Chat: 4k tokens, effort low, the last 20 turns. Jobs: 16k tokens, effort from the agent file; ≤ 25 tool iterations; ≤ 13 min; ≤ 3 continuations.
  - Forced `tool_choice` returns 400 on 5.5 models, so don't use it.
  - The console UI renders Markdown via DOMPurify and diffs as text, and has no inline styles (strict CSP). It can use Sable's classes.
  - Mock `@anthropic-ai/sdk` and GitHub `fetch` in tests. Never make real calls.
- **Tests that must exist:** one tree + one commit + one ref update with `force:false`; stale base → 409 with no commit calls; refusal → no tools run; budget 0 → 429; the prompt-injection regression.

### Tess (`qa-engineer`): guards and unit gaps
- **Files:** `tests/guards/**` (deny-listed) and unit-test gaps in `tests/unit/`. Don't edit others' source files; report bugs instead.
- **`source-guards.mjs`** checks:
  - secret patterns in `src/` and `dist/` only (Quinn's `paths.ts` holds the patterns as regexes, so scope accordingly);
  - the outbound-host allow-list: `api.open-meteo.com` and `customer-api.open-meteo.com` only in `netlify/functions/_lib/open-meteo.ts`, and `buy.stripe.com` per ruling 8;
  - `atob`/`fromCharCode` and ruling 2a's banned tokens in `src/lib/**` and `src/content/**`;
  - deny-listed console code (`src/console/**`, `netlify/functions/**`) only `import type` from proposal-editable files;
  - booking blueprint == `BOOKING_FIELDS` == pinned C-1 list, and the questionnaire blueprint == `QUESTIONNAIRE_FIELDS` once Nell adds it;
  - the price table in `pricing.ts` and Dawn's `PACKAGES` strings == D-007;
  - no "Booked"/"Confirmed" status text in `src/content/**` or `src/pages/**`;
  - no `innerHTML =` with non-literal data in `src/pages/**` and `src/components/**`;
  - no inline `style=` or `<style>`.
- **`dist-guards.mjs`** checks:
  - `dist/sw.js` exists, came from `src/sw.ts`, has no `export`, and its source never references `/api/console` or `/console` outside the bypass check;
  - no secret patterns in `dist/`;
  - the manifest has no console shortcut;
  - no `VITE_` secret names.
- **Release check** (a separate script, not in `build`): `hasPlaceholderPaymentLinks() === false`.
- The guards must pass on the current tree. If they fail on someone else's file, report it rather than editing the file.

### Nell (`netlify-engineer`): questionnaire blueprint
- Add a second hidden form, `questionnaire`, in `index.html` between the marker and `<div id="app">` only, with exactly `QUESTIONNAIRE_FIELDS` in order, `data-netlify`, and `netlify-honeypot="bot-field"`.
- Add the `/questionnaire*` SPA rewrite if it's missing.
- Answer Eero's questions from your knowledge folder (Node 22 ≥ 22.12, devDependencies installed, a failed build keeps the last deploy) and Quinn's (where `included_files` puts `.claude/agents`).
