# PhotobookingTeam v1: build plan (orchestrator)

Author: Conrad (orchestrator) · 2026-11-30 · Status: **ready to dispatch, nothing built yet**

**Goal (one sentence):** ship v1 of the PWA: booking wizard to Netlify Forms, then a 30% Stripe Payment Link deposit, a golden-hour planner with a forecast score, PWA install and offline drafts, and a password-gated Agent Console that only *proposes* changes. Everything is gated by `npm run build`, unit and function tests, and Playwright with axe.

**Checked against `docs/decisions.md`:** D-001 (static + Functions only) ✓ · D-002 (Forms, blueprint in `index.html`) ✓ · D-003 (email notification, no calendar) ✓ · D-004 (Approve → `main`) ✓ · D-005 (Free plan limits) ✓ · D-006 (fine-grained PAT, env only) ✓ · D-007 (prices, 30% deposit in cents, Payment Links, never "Booked") ✓. No conflicts.

## How to run this plan

You need a session that has the `Agent` tool and can spawn the 13 specialists, so the orchestrator should be the **main thread** (`claude --agent orchestrator`). A main session that dispatches the prompts below works too. Run each wave's tasks **in one message** (parallel). Wait for every Handoff Report, merge them (§5), then start the next wave. Paste the **shared preamble (§2)** and the **contracts (§3)** into every prompt, because subagents don't see this file unless you tell them to read it. Telling them "Read `docs/plans/v1-build-plan.md` §2–§3 first" is enough.

---

## 1. Waves at a glance

| Wave | Parallel tasks (one message) | Why this order |
|---|---|---|
| **0** Scaffold | `frontend-engineer` (alone) | Everyone needs `package.json`, the lockfile, tsconfig, the Vite and Vitest configs and the npm scripts. Only one agent edits `package.json` |
| **1** Core | `api-integration-open-meteo` ‖ `payments-stripe-expert` ‖ `software-architect` ‖ `agent-console-engineer` (part A) ‖ `mobile-pwa-expert` ‖ `ui-designer-apple-liquid-glass` ‖ `photography-domain-expert` ‖ `netlify-engineer` ‖ `ux-designer-apple-hig` | Disjoint files (§4). Contracts are pinned in §3, so nobody waits on anyone |
| **2** Assemble | `frontend-engineer` (pages) ‖ `agent-console-engineer` (part B) ‖ `qa-engineer` (guards + unit gaps) | Needs Wave 1's lib, content, tokens, SW and auth |
| **3** E2E | `qa-engineer` (Playwright + axe, full gate) | Needs the pages. Its failures go back to the file owners (§5) |
| **4** Verify | `qa-engineer` (GO/NO-GO) ‖ `security-expert` (final tree review) | Independent reviews of the same tree |
| **5** Docs and fixes | `security-expert` + `payments-stripe-expert` (`docs/runbook.md` sections, sequential: same file) ‖ `meta-agent` (knowledge note fix) ‖ fix-ups from Wave 4 to the owners | Then re-run Wave 4 if any code changed |

The orchestrator updates `docs/README.md` (status) and the `CLAUDE.md` Status line at the end. `CLAUDE.md` is deny-listed, so list it in the owner report.

---

## 2. Shared preamble (paste into every specialist prompt)

```
You are working on PhotobookingTeam v1 in /home/user/DB-AI-agent-team (Claude Code dev session supervised by the owner).
1. Read your own knowledge/<your-agent-name>/ folder first (docs/ and examples/) and prefer it over memory. Then read CLAUDE.md, docs/decisions.md (wins over everything), and docs/plans/v1-build-plan.md §2-§4.
2. Edit ONLY the files assigned to you in §4 of the plan. If you need a change in someone else's file (including package.json), list it under "Needs from others"; don't make it.
3. No git (no commit, no push). No deploys, no Netlify account, no env vars created. No secrets anywhere (code, docs, tests, reports).
4. Tests never call real Claude, GitHub, Stripe, Netlify or Open-Meteo: mock fetch and Blobs, use recorded fixtures. Synthetic people only (e.g. "Test Client", test@example.com).
5. Dependencies are already installed in Wave 0 (exact pins). Don't add any without asking through "Needs from others".
6. Keep `cd knowledge && npm run examples` passing (baseline 25/25).
7. Deny-listed / human-only files you create or edit: name every one in "Changed files" so the owner can review them.
8. End with a Handoff Report in the CLAUDE.md format, with real test numbers.
```

---

## 3. Contracts (pinned; changing one needs the orchestrator)

### C-1 Booking form fields (blueprint == Zod schema == guard list)

From `knowledge/netlify-engineer/examples/fixtures/index.html`, in this order:

`bot-field, subject, booking_ref, package, event_hours, total_cents, deposit_cents, balance_cents, terms_accepted, preferred_date, backup_date, time_of_day, location, adults, children, pets, name, name_pronunciation, email, phone, contact_method, purpose, notes, consent, forecast_score_shown`

- `package` ∈ `mini | portrait | couples | family | event`. `event_hours` is an integer ≥ 2, sent only for `event`.
- `location` ∈ the preset ids from C-5. `time_of_day` ∈ `sunrise | evening | flexible | specific`.
- `notes` ≤ 2,000 characters. `booking_ref` matches `^PB-\d{8}-[A-Z0-9]{4}$` (it must also pass `^[A-Za-z0-9_-]{1,200}$`).
- Questionnaire form fields: `software-architect` pins them in Wave 1 from `docs/01` §5 Stage 2 (`booking_ref` + prefilled `package`, `preferred_date`, `location` per SC 3.3.7). The list then goes into `src/lib/contracts.ts` and the guard.

### C-2 Prices (D-007, cents)

mini 17500/5250/12250 · portrait 30000/9000/21000 · couples 32500/9750/22750 · family 37500/11250/26250 · event 20000/h, min 2 h, deposit 6000/h, balance 14000/h. `deposit = round(total × 30 / 100)`.

### C-3 Forecast

`GET /api/forecast?location=<preset>&date=YYYY-MM-DD`. Dates run from today to +15 (Florida time). Response: `{ location, date, sun: { sunrise, sunset, goldenStart, goldenEnd, blueEnd, azimuthSunset }, hourly: [...], score: { value, label, reasons[] }, confidence, attribution }`. Errors are `{ error: { code, message } }`. Unknown visibility unit → 502. `Cache-Control: public, max-age=900`.

### C-4 Console API (all under `/api/console/`, JSON, generic errors)

`POST login` · `POST logout` · `GET agents` · `POST chat` (stream ≤ 60 s) · `POST jobs` (202 + id) · `GET jobs/:id` · `POST jobs/:id/cancel` · `GET proposals/:id` · `POST proposals/:id/approve` (CSRF + step-up password) · `POST proposals/:id/reject`. Background: `agent-job-background` (invoked with `JOB_INVOKE_SECRET`). Scheduled: `console-reaper`.

Blobs store `console` (site-wide, `consistency: "strong"`): `auth/sessions/<sha256(sid)>`, `auth/lockout/<hmac(ip)>`, `jobs/<id>`, `jobs/<id>/events/<seq>`, `proposals/<id>`, `audit/<iso-ts>-<id>`, `budget/<yyyy-mm-dd>`, plus (added in Wave 2) `jobs/<id>/checkpoint` and `ratelimit/<name>`. `docs/api.md` §4.3 is the authoritative key list.

### C-5 Locations (presets only in v1; all flagged "verify before launch")

`miami-beach` 25.768,-80.134 · `key-biscayne` 25.691,-80.163 · `coral-gables` 25.722,-80.268 · `fort-lauderdale-beach` 26.122,-80.104 · `delray-beach` 26.462,-80.073 · `west-palm-beach` 26.715,-80.053

### C-6 Env var names (values never in the repo)

`ANTHROPIC_API_KEY`, `GITHUB_TOKEN`, `GITHUB_OWNER`, `GITHUB_REPO`, `GITHUB_BRANCH`, `CONSOLE_PASSWORD_HASH`, `SESSION_SECRET`, `JOB_INVOKE_SECRET`, `OPEN_METEO_API_KEY` (optional), `CLAUDE_DAILY_TOKEN_BUDGET` (default 0 = refuse). Netlify provides `URL` for the Origin check. The IP-HMAC key is derived from `SESSION_SECRET` with a distinct label, unless `security-expert` asks for its own var.

### C-7 npm scripts (Wave 0 writes them; `qa-engineer` fills the guards)

`typecheck` · `test:unit` · `guard:src` (`node tests/guards/source-guards.mjs`) · `guard:dist` (`node tests/guards/dist-guards.mjs`) · `build` = typecheck → guard:src → `vite build` → guard:dist (**amended 2026-12-01, security H-1:** no tests run in the Netlify build; see ADR-008) · `test` = unit + function tests · `test:e2e` = Playwright (`--trace off`; projects iPhone 13 with `browserName: 'chromium'` and Pixel 7; browsers at `/opt/pw-browsers`).

### Owner defaults for open questions (use these; they're listed in the final report)

Weather move shown as "Weather move available", never an auto-refund · step-up password on Approve: on · `CLAUDE_DAILY_TOKEN_BUDGET` default 0 · retention 12 months (documented) · Open-Meteo free endpoint for now · location coordinates flagged "verify before launch" · the 100%-low-cloud score cap is **not** applied.

---

## 4. Tasks and file ownership

### Wave 0: `frontend-engineer` (Piper)

- **Files:** `package.json`, `package-lock.json`, `tsconfig.json` (+ `tsconfig.functions.json` if needed; strict), `vite.config.ts` (multi-page: `index.html` + console entry `src/console/main.ts`; `src/sw.ts` → `dist/sw.js`), `vitest.config.ts`, `playwright.config.ts`, `.gitignore`, `index.html` skeleton (app shell, `viewport-fit=cover`, manifest and apple-touch-icon links, one `<!-- BLUEPRINTS: netlify-engineer -->` marker), `src/main.ts` router stub, stub `tests/guards/{source,dist}-guards.mjs` that exit 0 (owned by QA from Wave 2).
- **Deps (exact pins, each published ≤ 2026-11-16, checked with `npm view <pkg> time`):** vite, typescript, vitest, zod, suncalc, @types/suncalc, @types/node, @netlify/functions, @netlify/blobs, @anthropic-ai/sdk, dompurify, @playwright/test **1.63.0**, @axe-core/playwright **4.11.1**, fake-indexeddb (unit tests for the draft queue). Nothing else.
- **Accept:** `npm ci && npm run build` passes on the empty app; `npm test` runs (0 tests is OK); deny-listed files are listed in the report.

### Wave 1 (parallel)

| Agent | Files it owns | Acceptance |
|---|---|---|
| `api-integration-open-meteo` (Sol) | `src/lib/golden-hour.ts`, `src/lib/score.ts`, `src/lib/locations.ts`, `netlify/functions/forecast.mts`, `netlify/functions/_lib/open-meteo.ts`, `tests/unit/{golden-hour,score,locations}.test.ts`, `tests/functions/forecast.test.ts`, `tests/fixtures/open-meteo-*.json` (copy the Miami fixture from `knowledge/api-integration-open-meteo/examples/fixtures/` and West Palm Beach from the session scratchpad `open-meteo-west-palm-beach-2026-12-05.json`, path given by the orchestrator) | C-3 and C-5. Visibility in km (ft when `precipitation_unit=inch`; unknown → 502); storm codes 95/96/97/99; the score formula exactly as in the `shoot-day-scoring` skill (no low-cloud cap); \|Δ sunset\| ≤ 2 min against the fixture; DST days; `OPEN_METEO_API_KEY` optional; 100% line and branch coverage of these `src/lib` files |
| `payments-stripe-expert` (Penny) | `src/lib/pricing.ts`, `src/lib/booking-ref.ts` (crypto; generated once and reused on retry through sessionStorage), `src/lib/reschedule.ts`, `src/content/payment-links.ts` (**deny-listed**: five `https://buy.stripe.com/test_…` placeholders marked `TODO(owner)`, `paymentLinkUrl()` with the origin and ref checks), `tests/unit/{pricing,booking-ref,reschedule,payment-links}.test.ts`, `docs/stripe-setup-checklist.md`, `docs/adr/007-stripe-payment-links.md` | C-2 exact; the Event link has adjustable quantity (min 2); the copy "Choose N hours on the next screen"; redirect only after a Forms 2xx (documented for Piper) |
| `software-architect` (Eero) | `src/lib/booking-schema.ts` (Zod; exports `BOOKING_FIELDS` == C-1), `src/lib/contracts.ts` (forecast and console types, questionnaire fields), `tests/unit/booking-schema.test.ts`, `docs/api.md` (v1), `docs/adr/008-build-as-gate.md` | Schema rejects a missing email, a past date, an unknown package and notes > 2,000 characters; the field list equals C-1 |
| `agent-console-engineer` (Quinn) part A | `netlify/functions/_lib/{auth,csrf,paths,blobs,errors,budget}.ts`, `netlify/functions/console-{login,logout,agents}.mts`, `tests/functions/{auth,paths,login,agents}.test.ts` | Security list below (S-1…S-8) for auth, CSRF, Origin, Sec-Fetch-Site, the lockout keyed by the IP HMAC, server-side sessions (30 min idle, 8 h absolute, logout deletes the record), the path policy and its fuzz list from `docs/05` §2, budget counting input + output + cache_read + cache_creation |
| `mobile-pwa-expert` (Kit) | `public/manifest.webmanifest` (per the Kit fixture), `public/icons/*` (192, 512, maskable 512, apple-touch 180, opaque placeholders), `src/sw.ts` (**deny-listed**), `src/offline/draft-queue.ts`, `src/components/install-prompt.ts`, `tests/unit/{sw-routing,draft-queue}.test.ts` | Never touches `POST /`, `buy.stripe.com`, `/console*` or `/api/console/*`; Background Sync on Chromium and a "Send your saved request now?" prompt on iOS; install prompt only on deposit-received |
| `ui-designer-apple-liquid-glass` (Sable) | `src/styles/tokens.css`, `src/styles/base.css`, `tests/unit/contrast.test.ts` | Contrast ≥ 4.5:1 over glass; reduced motion, transparency and contrast; 16 px+ inputs; 44 px targets; safe-area insets; `scroll-padding-bottom` for the sticky Pay bar |
| `photography-domain-expert` (Dawn) | `src/content/copy.ts`, `src/content/policy.ts` | Wording from the knowledge examples; never "Booked"/"Confirmed" before Daniella confirms; "Weather move available"; the Event line "Choose N hours on the next screen"; the privacy notice text (12-month retention) |
| `netlify-engineer` (Nell) | `netlify.toml` (**deny-listed**), `.env.example` (names only), blueprint forms in `index.html` (between the marker only) | Blueprints == C-1 plus the questionnaire list from Eero (the questionnaire blueprint is added in Wave 2 if Eero's list isn't ready); CSP `connect-src 'self'`, `form-action 'self' https://buy.stripe.com` if needed; `sw.js` no-cache; `/console*` no-store and noindex; `included_files` for `.claude/agents/**` and `.claude/skills/**`; `console-reaper` schedule |
| `ux-designer-apple-hig` (Wren) | none (report only) | Acceptance criteria per page and step for Piper and Tess: 5-step wizard, offline states ("Paying needs a connection", "Save my request and send it later"), focus order, error recovery, console login (paste allowed, no CAPTCHA) |

### Wave 2 (parallel)

| Agent | Files | Acceptance |
|---|---|---|
| `frontend-engineer` (Piper) | `src/main.ts`, `src/api.ts`, `src/pages/{home,book,planner,questionnaire,deposit-received,privacy}.ts`, `src/pages/console.ts` (lazy loader only), `src/components/**` (except install-prompt), `tests/unit/{ui pieces}.test.ts` | Wren's criteria; date min/max in Florida time; submit `POST /` urlencoded with `form-name` and an empty `bot-field`; redirect to `paymentLinkUrl()` only after a 2xx; offline Pay disabled plus a save-draft button; deposit-received never says "Booked"; no `innerHTML` with dynamic data |
| `agent-console-engineer` (Quinn) part B | `netlify/functions/_lib/{github,claude,agents}.ts`, `netlify/functions/console-{chat,jobs,proposals,reaper}.mts`, `netlify/functions/agent-job-background.mts`, `src/console/**` (**deny-listed**, imports only from itself or deny-listed files), `tests/functions/{chat,jobs,proposals,github,claude}.test.ts` | S-1…S-8; one tree + one commit + one ref update with `force: false`; stale base → 409 with no commit calls; refusal → no tools run; budget 0 → 429; the prompt-injection regression test; Markdown sanitized with DOMPurify; diffs rendered as text |
| `qa-engineer` (Tess) | `tests/guards/**` (**deny-listed**), unit-test gaps in `tests/unit/` | The guards from §3 C-7 and the brief (secret patterns, outbound-host allow-list, `atob`/`fromCharCode`, blueprint == schema == pinned list, price table, `dist/sw.js` from `src/sw.ts`); the expected values live in `tests/guards/` |

### Security requirements S-1…S-8 (paste into Quinn's and Bastian's prompts)

1. Secrets only in env, Functions scope; nothing in `VITE_*`.
2. scrypt N=2^17, r=8, p=1, raised `maxmem`; constant-time compare.
3. `__Host-session` cookie (HttpOnly, Secure, SameSite=Strict, Path=/); server-side session record; 30 min idle, 8 h absolute; logout deletes it.
4. CSRF header token, `Origin` == `URL` env, `Sec-Fetch-Site: same-origin` on every console route; step-up password on Approve.
5. Login rate limit and lockout keyed by the HMAC of the IP; `config.rateLimit` on every endpoint.
6. Budget counts input + output + cache_read + cache_creation tokens; default budget 0 refuses.
7. Approve re-runs the path policy (allow and deny lists in the orchestrator brief; deny wins) and scans the content for key patterns and bidi or zero-width characters; ≤ 20 files, ≤ 200 KB each, UTF-8, mode 100644.
8. The banner is computed on the server when a change touches the booking or payment flow or `.claude/**`; errors are generic; no PII in logs.

### Wave 3: `qa-engineer`

`tests/e2e/**`: booking happy path (mock `POST /` and `buy.stripe.com`), failure path (no redirect), offline save, planner with a mocked `/api/forecast`, deposit-received, privacy, console login; axe 0 violations on home, every book step, planner, deposit-received, privacy and console login; iPhone 13 (Chromium) and Pixel 7. Run `npm ci && npm run build && npm test && npm run test:e2e` and `cd knowledge && npm run examples`. Route failures through the orchestrator.

### Wave 4: verify (parallel)

- `qa-engineer`: the full DoD run with real numbers → **GO / NO-GO**.
- `security-expert`: review the final tree against S-1…S-8, `docs/04`, the `llm-agent-security` skill, CSP and headers, the SW bypass rules, `payment-links.ts`, and the guards → **APPROVE / APPROVE WITH NOTES / BLOCK**.

### Wave 5: docs

`docs/runbook.md`: `security-expert` writes the incident steps (rotate keys, instant rollback, lock the console), then `payments-stripe-expert` adds Daniella's deposit reconciliation routine (the same file, so in sequence). `meta-agent`: fix `knowledge/orchestrator/docs/claude-code-subagents-for-orchestration.md` (see §6). The orchestrator updates `docs/README.md` and the `CLAUDE.md` Status line.

---

## 5. Merge rules

- A Handoff Report that uses a field name, route or env name not in §3 → send it back to its author. The contract wins.
- "Needs from others" → the orchestrator routes it to the file owner in §4 with the context pasted in. Never let two agents edit one file in the same wave.
- `package.json` changes go only through `frontend-engineer`, in sequence.

## 6. Note for meta-agent

`knowledge/orchestrator/docs/claude-code-subagents-for-orchestration.md` says a subagent can spawn its own subagents. When the orchestrator ran as a *subagent* on 2026-11-30, its tool list had **no `Agent` tool**, so it couldn't dispatch the team. Add a line: "Team builds need the orchestrator as the main thread (`claude --agent orchestrator`); invoked as a subagent it may have no `Agent` tool."
