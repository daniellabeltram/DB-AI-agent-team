# PhotobookingTeam v1: release report (Tess, qa-engineer)

Date: 2026-12-01 · Tree: HEAD `4f0b4b2`, clean working tree · Node engines >= 22.12 · Browsers: Chromium only (`/opt/pw-browsers`)

## Verdict

**GO for the code** (merge `v1` to `main`), with one hard condition for the owner: **do not take real bookings until the five Stripe Payment Links are replaced with live links** (section 6). `main` deploys production, so merging with the placeholders means the Pay button sends clients to non-working test links. Everything automated is green. Nothing was skipped, deleted or weakened. Manual device checks have **not** been done (section 5), and that is the biggest remaining risk. Merging and deploying is the owner's decision.

## 1. Definition-of-done run (from a clean install)

I deleted `node_modules`, `dist` and `test-results` first.

| Step | Result |
|---|---|
| `npm ci` | 140 packages, 3 s |
| `npm run build` (typecheck, test, guard:src, vite build, guard:dist) | **exit 0** |
| typecheck (app, functions and e2e tsconfigs) | clean |
| `npm test` (Vitest, unit + function tests) | **28 files, 873 tests, 873 passed, 0 failed, 0 skipped** |
| `guard:src` | **17/17 rules pass** |
| `guard:dist` | **8/8 rules pass** |
| `npm run test:e2e -- --trace off` | **252 passed, 0 failed, 0 skipped, 0 flaky** (126 on iPhone 13 profile, 126 on Pixel 7, 1.4 min) |
| `cd knowledge && npm run examples` | **25/25 pass**, including the Playwright examples |
| `node tests/guards/release-check.mjs` | **FAIL, expected**: the five Stripe links are `TODO` placeholders and test-mode (10 messages, 2 per package). Owner item, not a code failure |

Notes on the runs:
- E2E uses `vite preview` of `dist/` with Functions, `POST /` and `buy.stripe.com` mocked. **Nothing was run against `netlify dev`** (no CLI installed), so real Functions routing, `netlify.toml` headers and Forms detection are untested live.
- The iPhone 13 profile runs in **Chromium, not WebKit**. Safari-specific behavior is untested.
- There are no `fixme` or skipped tests left. The earlier findings F-1 to F-5 are now ordinary passing tests.
- Extra check I ran (ad hoc script, not committed): the built pages served with the exact CSP from `netlify.toml` (`style-src 'self'`, `script-src 'self'`, `connect-src 'self'`) on /, /book, /planner, /privacy, /booking/deposit-received and /console, plus booking step 2. **0 CSP violations and 0 page errors.**
- `npm audit`: **0 vulnerabilities in production dependencies** (`--omit=dev`). Dev tooling has 3 advisories (vitest 4.0.18, @vitest/mocker, @vitest/coverage-v8; the critical one needs the Vitest UI server, which we don't run). It doesn't ship in `dist/`. Suggest bumping Vitest to >= 4.1.12 in a later human-reviewed change to `package.json`.

### Unit coverage (v8, informational; there are no thresholds)

100% lines and branches on the pure logic: `golden-hour`, `score`, `locations`, `pricing`, `reschedule`, `booking-ref`, `score-badge`, `csrf`. `paths.ts` 100% lines, 99% branches. `auth.ts` 98.9% lines, `github.ts` 97%, `claude.ts` 98%, `budget.ts` 100% lines. Lower, and mostly covered by E2E instead: `field.ts` 58%, `connectivity.ts` 75%, `sheet.ts` 0% in unit (covered by the E2E "Why this score?" test), `copy.ts` 30% (strings), console views `view-chat.ts` 79%, `view-job.ts` 74%, `view-proposal.ts` 78%.

## 2. Bundle sizes against the mobile-performance budgets

| Asset | Raw | gzip | Budget | Status |
|---|---|---|---|---|
| Initial JS `index-*.js` (public pages) | 175.2 KB | **55.7 KB** | <= 70 KB gz | Pass (14 KB headroom) |
| Initial CSS `index-*.css` | 20.6 KB | **4.6 KB** | <= 20 KB gz | Pass |
| Console chunk `main-*.js` (lazy, DOMPurify included) | 55.0 KB | 20.8 KB | not on public pages | Pass: loaded only through `import("../console/main")`, `dist-public-has-no-console` guard passes |
| Console CSS `main-*.css` (lazy) | 3.7 KB | 1.0 KB | | Pass |
| `sw.js` | 4.0 KB | 1.8 KB | | |
| Hero image / web fonts | none | none | <= 150 KB / 0 | Pass (no images or `@font-face` in `src`, `index.html` or `public`) |

**Not measured:** LCP, CLS and INP (no Lighthouse run in this environment). The E2E layout tests check reserved space and Pay-bar behavior at 320 px and 200% text, but they are not a CLS measurement. Run Lighthouse on the first deploy preview.

## 3. Axe results (wcag2a, wcag2aa, wcag21a, wcag21aa, wcag22aa; both profiles)

**0 violations on every scanned state.** The scan is proven live by a test that plants a missing label and a low-contrast line and expects axe to catch both.

| Page / state | Scanned |
|---|---|
| Home | yes |
| Book steps 1 (also with Event hours), 2, 2 (error), 3 (forecast card), 3 (beyond forecast), 4, 5, 5 (error summary) | yes |
| Book steps 1 and 5 at 320 px and 200% text | yes |
| Planner: empty, result, sheet open, forecast error | yes |
| Deposit received: with data, without data, iOS install tip, Android install button | yes |
| Privacy | yes |
| Console login, login with error, agents list | yes |
| **Not scanned** | console chat, job and proposal/Approve views; the offline "Saved, not sent yet" state; the resend banner; the not-found page; dark mode, reduced-transparency and forced-colors renderings |

## 4. Coverage against Wren's criteria (`docs/plans/v1-acceptance-criteria.md`)

Counted by reading the test titles and grepping assertions. "Partial" means some sub-items of the criterion group have a test and some don't. Treat this as a map, not a proof.

**Covered by an automated test** (E2E unless noted): G1-G6, G14 (pages.spec), G7 and G13 (planner and unit), G9 and G10 (booking), D1-D11 (dates.spec on a fake clock at 11:30 PM Pacific), H1-H9, B-common 1-8, B1 (including 1.3, 1.5 and 1.6), B2 (specific time prefix), B3 (card, score sent, beyond-forecast, error), B4.11, B5.5 to B5.11, BP1 to BP6 (layout.spec at 320 px, 200% text, with the SC 2.4.11 Tab walk), P1 to P8, R1 to R10, V1 to V7 (line length, links, sections), O1 to O6, E1 to E8, C1 to C6, C7, C9, C10.

**Criteria or sub-items with NO automated test** (gaps):

| ID | What is untested | Severity |
|---|---|---|
| O7-O10 | Resend banner: "Send your saved request now?" with Send now, Not now, Delete saved request, the confirm dialog, and the post-send "Pay your deposit" notice. Only the draft queue and SW background sync have unit tests. **No browser test of the banner at all** | Medium (offline-send path) |
| O12, B1.4, B3.10, B4.12 | Arrow-key movement in radio groups is not tested (native radios, so low risk) | Low |
| B4.2, B4.3, B4.6, B4.7, B4.8 | Family 6-person cap, pets yes/no, phone required for phone/text contact, the "x of 2,000" notes counter, the consent checkbox error: only schema or state unit tests, **no browser test** | Low |
| B5.2, B5.13 | "Change" links round trip on the review step, and "no email or phone stored in `sessionStorage`" | Low-medium (B5.13 is a privacy rule) |
| B3.9, P5 | Offline with a cached forecast: "Updated {X} ago" (SW unit tests cover the 3 h limit, no browser test) | Low |
| G11 | Focus trap and focus return in the sheet: Esc and return-to-opener are tested, the trap is not | Low |
| G12 | `prefers-reduced-motion`, reduced transparency, increased contrast, dark mode: contrast arithmetic is unit-tested, but no browser run with those emulations | Medium (needs manual check) |
| O1 (full) | Live connectivity switching is covered for step 5 only | Low |
| C7 N/A, C8 | Lockout text uses "a few minutes" (N not supplied); focus-to-h1 after a successful login | Low |
| BP4 | The static-bar fallback above 35% of the viewport is checked; however at 320x568 and 200% text the test log shows `--pay-bar-height 0px` while the bar is 331 px, so the check passes through the "static" branch only | Info |
| PWA | **No E2E that registers the real service worker**, reloads offline and sees the shell come from it (`response.fromServiceWorker()`), and no check of installability. SW logic is unit-tested with fakes (29 routing tests, 0 console or Stripe entries in caches) | Medium |
| Console | No browser test for chat, job polling or proposal Approve UI (function side is well tested: auth, CSRF, path fuzz, stale base, refusal, budget, injection) | Medium |
| Real `netlify dev` | Forms detection of the blueprint, `config.path` routes, headers and redirects are checked only by static guards | Medium |

**Needs manual device checks** (cannot be automated here):
1. **VoiceOver on iPhone** (Safari and the installed app): wizard focus moves to each step h1, error summary, the forecast live-region sentence, the Pay bar reading order, deposit-received, the offline status messages.
2. **TalkBack on Android** (Chrome and installed): same script, plus the date picker and radio groups.
3. **Real iPhone install**: Share, Add to Home Screen, icon, standalone launch, the iOS install tip shows only in the browser, offline launch, safe-area insets and the sticky Pay bar with the keyboard open, 16 px input zoom.
4. **Real Android install**: `beforeinstallprompt` Install button after engagement, installed icon (maskable), Background Sync resend after reconnecting.
5. WebKit rendering (backdrop-filter, `<input type="date">` and `type="time"` pickers), dark mode, reduced transparency, 200% text, landscape.
6. A real Stripe test-mode round trip (see section 6).

## 5. Known issues

| # | Severity | Issue |
|---|---|---|
| 1 | Launch blocker (owner) | Stripe links are test placeholders (`release-check` fails) |
| 2 | Medium | Manual device checks not done; WebKit never run |
| 3 | Medium | No live-platform test (`netlify dev` or a deploy preview) of Forms, Functions, headers and the real SW |
| 4 | Low | Dev-only Vitest advisories (section 1) |
| 5 | Info | LCP, CLS and INP not measured |
| 6 | Info | Locations flagged "verify before launch"; lockout text says "a few minutes" |

No failing test, no skipped test, no secret in `dist/` (guards and CSP check pass).

## 6. Owner pre-launch to-do list

Nothing here is done by the team without you.

1. **Stripe Payment Links.** Create the five links per `docs/stripe-setup-checklist.md`: Mini $52.50, Portrait $90.00, Couples $97.50, Family $112.50, Event $60.00 per hour with adjustable quantity (min 2, set a max such as 8). Redirect after payment to `https://<your-site>/booking/deposit-received`. Turn on email receipts and email notification of successful payments. Put the live `https://buy.stripe.com/...` URLs in `src/content/payment-links.ts` (human-only file). Then run `node tests/guards/release-check.mjs`; it must print a pass. Do a test-mode payment first, then one real small payment you refund yourself.
2. **Environment variables** in Netlify (Functions scope, mark as secret): `ANTHROPIC_API_KEY`, `GITHUB_TOKEN` (fine-grained, this repo only, Contents read/write + Metadata read, with an expiry reminder), `GITHUB_OWNER`, `GITHUB_REPO`, `GITHUB_BRANCH`, `CONSOLE_PASSWORD_HASH` (generate with the repo's scrypt helper from stdin), `SESSION_SECRET` (strong random), `JOB_INVOKE_SECRET`, `CLAUDE_DAILY_TOKEN_BUDGET` (default 0 refuses every chat, so set a number), optional `OPEN_METEO_API_KEY`. Names are in `.env.example`. Confirm `URL` is the https production URL (the Origin check fails closed otherwise).
3. **Netlify Forms.** After the first deploy, open Forms and confirm both `booking` and `questionnaire` are detected with all fields. Send one test booking and confirm every field shows up (unknown fields are dropped silently).
4. **Email notification.** Forms, Settings and usage, Form notifications, Add notification, Email, to Daniella's address, for the `booking` form (and `questionnaire`). Send a test and check spam.
5. **Contact email.** Replace the `TODO(owner)` contact constant in `src/content/copy.ts` and confirm the mailto works from the footer and Privacy.
6. **Other owner decisions:** confirm the weather-move guideline, the Event 8-hour maximum, the 12-month retention wording, the coordinates of the six locations, and the lockout minutes text.
7. **Device checks** (section 4 list): VoiceOver, TalkBack, real iPhone install, real Android install. Run Lighthouse on the first deploy preview.
8. **GitHub ruleset** on `main`: block force-push and deletion, still allow the console token's direct commits (D-004). Know that Netlify "instant rollback" is the undo.
9. Keep Bastian's `docs/security-review-v1.md` verdict in view: this report does not replace it.

## 7. Disagreements with `docs/decisions.md`

None found. D-003 says the confirmation must say "Request received", while D-007 and the build rulings use "Deposit received" after payment. D-007 wins and the tests assert "Deposit received", never "Booked" or "Confirmed". meta-agent should align the knowledge notes.

---

## Handoff Report: qa-engineer (Tess)
Task: Wave 4 release GO/NO-GO for PhotobookingTeam v1 (HEAD 4f0b4b2)
Status: done
Changed files:
- `docs/release-report-v1.md` - this report (new). No code, tests or guards changed. `docs/security-review-v1.md` untouched.

Decisions and assumptions:
- Verdict **GO** for the code, conditional on the owner replacing the Stripe placeholder links before any real booking (D-007, `release-check` expected to fail until then).
- Ran from a clean `npm ci`; E2E is Chromium only with mocked Functions (build plan C-7).
- No conflict with `docs/decisions.md` (D-007 over D-003 wording, noted above).

Verification:
- `npm run build`: exit 0; typecheck clean; Vitest 28 files, 873/873; guard:src 17/17; guard:dist 8/8.
- `npm run test:e2e -- --trace off`: 252/252 (126 iPhone 13, 126 Pixel 7), 0 skipped; axe 0 violations on every scanned page and state.
- `knowledge` examples 25/25. `release-check`: FAIL as expected (placeholders).
- Bundle: initial JS 55.7 KB gzip (budget 70), CSS 4.6 KB (budget 20), console chunk lazy, no fonts or images.
- Ad hoc CSP check with the real `netlify.toml` policy: 0 violations. `npm audit --omit=dev`: 0.

Needs from others (for the orchestrator to route):
- frontend-engineer (Piper) and QA follow-up (after v1): E2E for the resend banner (O7-O10), `sessionStorage` has no email or phone (B5.13), Change links, and reduced-motion/transparency runs. Not blockers.
- mobile-pwa-expert (Kit): an E2E with the real service worker offline reload (needs a human to approve test changes; all in `tests/`).
- frontend-engineer: bump Vitest to >= 4.1.12 (touches `package.json`, human-reviewed) to clear the dev advisories.
- netlify-engineer (Nell): verify Forms detection and headers on the first deploy preview.
- meta-agent (Mira): align knowledge notes on "Deposit received".
- security-expert (Bastian): your verdict is separate and still needed for sign-off.

Open questions for the owner:
- Contact email for "Contact Daniella"; the lockout wait time to show; the Event hours maximum; confirm the six location coordinates; the Daily token budget number.
