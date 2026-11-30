# PhotobookingTeam API and data contracts, v1

Owner: `software-architect` (Eero) · Version **1.0.0** · 2026-11-30 · Types: `src/lib/contracts.ts` · Schemas: `src/lib/booking-schema.ts`

This file is the prose version of plan §3 (C-1…C-7) as built in Wave 1, plus the orchestrator rulings of 2026-11-30 (§9). Where a Wave 1 implementation already existed, the contract describes what was built (orchestrator ruling) rather than an earlier sketch. `docs/decisions.md` wins over this file.

**Change rule:** a contract change updates the browser, the function, the tests **and** the pinned copy in `tests/guards/` in one change, and bumps the version here. Field names in Netlify Forms are permanent in practice: a rename hides old submissions' values in the Netlify UI.

---

## 1. System map and trust boundaries

```
Browser / PWA (static dist/, sw.js)
 ├─ POST /            Netlify Forms "booking" | "questionnaire"  → email to Daniella (D-002, D-003)
 ├─ → buy.stripe.com  Payment Link, top-level navigation, only after a Forms 2xx (D-007)
 ├─ GET /api/forecast                       → forecast.mts → Open-Meteo        (public)
 └─ /console → /api/console/*               → console-*.mts → Claude | GitHub | Blobs "console"
                                               agent-job-background (15 min), console-reaper (scheduled)
```

| Module | Owns | May import at runtime | Proposable from the console? |
|---|---|---|---|
| `src/lib/**` | Pure shared logic: pricing, booking-ref, reschedule, locations, golden-hour, score, booking-schema, contracts | Other `src/lib`, `zod`, `suncalc` | Yes (human-approved diff) |
| `src/content/**` | Copy, policy, `payment-links.ts` | Nothing (`payment-links.ts`: `import type` only) | Yes, **except** `payment-links.ts` |
| `src/pages/**`, `src/components/**`, `src/api.ts` | UI. Talks only to `/api/*` and `POST /` | `src/lib`, `src/content` | Yes |
| `src/sw.ts` | Service worker, self-contained | Nothing | **No** |
| `src/console/**` | Console UI | Itself and deny-listed files; `import type` from anything | **No** |
| `netlify/functions/*.mts`, `_lib/**` | HTTP endpoints, auth, paths, Blobs, budget, GitHub, Claude | Console functions: deny-listed files only, plus `import type`. `forecast.mts`: `src/lib` (see ADR-008, residual risk) | **No** |

Rules:

- **Console code imports proposable files with `import type` only** (ADR-008 decision 5). Types are erased at build time.
- `src/lib` and `src/content`: no DOM, no `fetch`, no env, no `process`/`Netlify`/`globalThis`. They compile under both tsconfigs, so relative imports have no `.ts` extension.
- **Client PII** (name, email, phone, notes, questionnaire answers) exists only in the browser during the wizard, in Netlify Forms, in Daniella's inbox and at Stripe (email). Never in Blobs, logs, `sessionStorage` after submit, agent prompts or the repo.

---

## 2. Netlify Forms (D-002)

Submit: `POST /`, `Content-Type: application/x-www-form-urlencoded`, body built by `toFormBody(formName, data)`: `form-name` first, then the fields in contract order, `bot-field` always present and empty, other empty values left out. The response has no JSON contract: **2xx = stored**, anything else = not stored (never redirect to Stripe then).

All values are **strings** on the wire, and the Zod schemas validate exactly that shape. Validation messages are stable keys `<field>.<rule>`, which the UI maps to wording in `src/content/copy.ts`. `issuesByField(error)` returns the first key per field.

### 2.1 `booking` (C-1): 25 fields, in this order

| Field | Required | Wire value | Rule keys |
|---|---|---|---|
| `bot-field` | always sent | `""` (honeypot) | `invalid` |
| `subject` | ✓ | `bookingSubject(ref, package, date)` → `Booking request PB-20261221-K7Q3 (family, 2026-12-21)`. No PII | `required`, `too_long` (200), `invalid` |
| `booking_ref` | ✓ | `^PB-\d{8}-[A-Z0-9]{4}$` (`booking-ref.ts`) | `required`, `invalid` |
| `package` | ✓ | `mini \| portrait \| couples \| family \| event` (`pricing.ts`) | `required`, `invalid` |
| `event_hours` | Event only | `"2"`…`"8"` (`EVENT_MIN_HOURS`/`EVENT_MAX_HOURS` from `pricing.ts`). Absent for other packages | `required`, `out_of_range`, `invalid`, `not_allowed` |
| `total_cents`, `deposit_cents`, `balance_cents` | ✓ | Whole cents, equal to `quote(package, hours)` from `pricing.ts` (D-007) | `required`, `invalid`, `mismatch` |
| `terms_accepted` | ✓ | `"yes"` | `required`, `invalid` |
| `preferred_date` | ✓ | `YYYY-MM-DD`, from **tomorrow to today + 1 year in Florida time** (`bookingDateBounds()`) | `required`, `invalid`, `out_of_range` |
| `backup_date` | – | Same range, ≠ `preferred_date` | `invalid`, `out_of_range`, `same_as_preferred` |
| `time_of_day` | ✓ | `sunrise \| evening \| flexible \| specific`. A specific start time goes at the start of `notes`: `Preferred time: 5:30 PM.` | `required`, `invalid` |
| `location` | ✓ | C-5 preset id (`locations.ts`) | `required`, `invalid` |
| `adults` | ✓ | Integer 1–99 | `required`, `invalid`, `out_of_range`, `family_max_people` (Family: adults + children ≤ 6) |
| `children` | ✓ | Integer 0–99 | `required`, `invalid`, `out_of_range` |
| `pets` | ✓ | `yes \| no` | `required`, `invalid` |
| `name` | ✓ | 1–100 characters, single line | `required`, `too_long`, `invalid` |
| `name_pronunciation` | – | ≤ 100, single line | `too_long`, `invalid` |
| `email` | ✓ | ≤ 254, WHATWG email pattern with a dot in the domain | `required`, `invalid` |
| `phone` | if `contact_method` is `phone` or `text` | Digits, spaces, `+ ( ) . -`; 7–15 digits | `required`, `invalid` |
| `contact_method` | ✓ | `email \| phone \| text` | `required`, `invalid` |
| `purpose` | – | ≤ 200, single line | `too_long`, `invalid` |
| `notes` | – | ≤ 2,000 UTF-16 code units (same as `maxlength` and `.length`); tab, LF and CR allowed, other control characters not | `too_long`, `invalid` |
| `consent` | ✓ | `"yes"` | `required`, `invalid` |
| `forecast_score_shown` | ✓ | The integer score the client saw, `"0"`…`"100"`, or `"none"` | `required`, `invalid` |

Unknown keys fail the schema (`z.strictObject`). The schema reads the clock **at parse time**, so a saved offline draft whose date has passed fails when it's replayed. The draft queue must re-validate before sending and ask the client to pick a new date.

### 2.2 `questionnaire` (Stage 2): 16 fields, pinned in Wave 1

Sent as a private link after Daniella confirms: `/questionnaire?ref=<booking_ref>&package=<id>&date=<YYYY-MM-DD>&location=<id>` (`QUESTIONNAIRE_QUERY`). The link holds no personal data. The four values are prefilled and shown for confirmation (WCAG 2.2 SC 3.3.7).

| Field | Required | Wire value |
|---|---|---|
| `bot-field` | always sent | `""` |
| `subject` | ✓ | `questionnaireSubject(ref)` → `Questionnaire PB-20261221-K7Q3` |
| `booking_ref`, `package`, `preferred_date`, `location` | ✓ | Prefilled. Date: any real date |
| `people` | – | First names, how to say them, children's **ages** (no dates of birth). ≤ 1,000 |
| `must_have_shots` | – | The 3–5 must-have shots. ≤ 1,000 |
| `avoid` | – | Angles, topics, people not to pair. ≤ 1,000 |
| `wardrobe` | – | Plan and outfit changes. ≤ 1,000 |
| `comfort_needs` | – | Walking distance, seating, breaks, nap or feeding times. **No medical details** (the UI says so). ≤ 1,000 |
| `indoor_outdoor` | – | `outdoor \| indoor \| both` (weather-move evidence, D-007) |
| `event_timeline` | – | Events: start and end, key moments. ≤ 1,000 |
| `deadline` | – | `YYYY-MM-DD` (e.g. card print deadline) |
| `notes` | – | ≤ 2,000 |
| `consent` | ✓ | `"yes"` |

**Deliberately absent:** name, email and phone (joined through `booking_ref`), address, date of birth, venue contact, guest lists. Adding a field needs the privacy-pii process (Dawn + Wren + Bastian).

---

## 3. `GET /api/forecast` (C-3, as built by `forecast.mts`)

Query: `location=<preset id>&date=YYYY-MM-DD`. Lead days are counted from **today in Florida**.

| Lead | Status | Body |
|---|---|---|
| < 0 | 400 | `date_in_past` |
| 0–15 | 200 | Full: scored evening window |
| 16–731 | 200 | `hourly: []`, `score: null`, `confidence: { level: "none", note: "Forecast opens 16 days before" }`. Sun times still filled |
| > 731 | 400 | `date_too_far` |

```ts
interface ForecastResponse {
  location: LocationId; date: string;
  sun: { sunrise; sunset; goldenStart /* +6° */; goldenEnd /* −4° */; blueEnd /* −8° */: LocalDateTime; azimuthSunset: number /* ° from north */ };
  hourly: Array<{ time: LocalDateTime; cloudCoverLow; cloudCoverMid; cloudCoverHigh; precipitationProbability: number /* % */;
                  windGust: number /* mph */; apparentTemperature: number /* °F */; visibilityKm: number /* 0.1 km */; weatherCode: number }>;
  score: { value: number /* 0–100 */; label: "Great" | "Good" | "Fair" | "Poor"; reasons: string[] } | null;
  confidence: { level: "high" | "medium" | "low" | "none"; note: string };   // 0–3 / 4–7 / 8–15 / beyond
  attribution: { text; url; license: "CC BY 4.0"; licenseUrl; commercialPlan: boolean };
}
```

- `LocalDateTime` = `"2026-12-21T17:32"`, Florida local, no offset.
- `hourly` holds **only the scoring window** (30 min before golden start through golden end), not the whole day.
- Success: `Cache-Control: public, max-age=900`. Errors: `no-store`.
- Errors: `{ error: { code, message } }` with 400 `invalid_location | invalid_date | date_in_past | date_too_far`, 405 `method_not_allowed` and **502 `forecast_unavailable`, whose body also carries `sun`** so the UI keeps showing golden-hour times. An unknown upstream visibility unit, a bad shape or a missing value in the window all count as 502. 429 comes from Netlify's rate limiter (60/60 s per IP), not from our code.
- The 100%-low-cloud cap is **not** applied (owner default).

---

## 4. Console API (C-4)

Every route: rate limited; `Sec-Fetch-Site: same-origin` and `Origin == URL` (403 `forbidden`); session cookie `__Host-session` (401 `unauthorized`), except login. State-changing routes also need `x-csrf-token` (403 `csrf_failed`). The console page gets the token from the login response, or after a reload from the readable `__Host-csrf` cookie. The server checks it against HMAC(sid), not against the cookie. Every response is `Cache-Control: no-store`, `X-Robots-Tag: noindex`.

### 4.1 Built in Wave 1

| Route | Request | Success | Notes |
|---|---|---|---|
| `POST /api/console/login` | `{ password }` (≤ 1,024 chars) | 200 `{ csrfToken, expiresAt, idleTimeoutSeconds }` + both cookies | Every failure, including lockout, is the same 401 `login_failed`. 5/60 s per IP; lockout keyed by HMAC(ip): 10 failures → 15 min |
| `POST /api/console/logout` | – | 204, cookies cleared, session record deleted | CSRF |
| `GET /api/console/agents` | – | 200 `{ agents: [{ name, persona, model, personality }] }` | Never returns system prompts, tools or skills |

Sessions: 30 min idle, 8 h absolute (S-3).

### 4.2 Pinned for Wave 2 (agent-console-engineer part B)

| Route | Request | Success | Errors |
|---|---|---|---|
| `POST /api/console/chat` | `{ agent, messages: [{ role, content }] }` (≤ 20 messages, ≤ 8,000 chars each, last one `user`) | `text/event-stream`: `text` (string), `done` `{ stopReason, fallbackModel? }`, `error` `{ code, message }`; must finish within **60 s** | 404 unknown agent, 429 `budget_exhausted` |
| `POST /api/console/jobs` | `{ agent, task }` (task ≤ 4,000) | **202** `{ jobId }` | 429 `budget_exhausted` |
| `GET /api/console/jobs/:id?after=<seq>` | – | `{ jobId, agent, status, createdAt, updatedAt, events: [{ seq, t, type, text }], lastSeq, proposalId?, error? }` | 404 |
| `POST /api/console/jobs/:id/cancel` | – | 200 `{ jobId, cancelRequested: true }` | 404, 409 if finished |
| `GET /api/console/proposals/:id` | – | `{ id, agent, summary, files: [{ path, action, bytes }], diff, baseCommitSha, status, banners[], createdAt, commitSha? }` | 404 |
| `POST /api/console/proposals/:id/approve` | `{ password }` (step-up, owner default on) | 200 `{ status: "approved", commitSha, commitUrl }` | 401 `login_failed`, 409 `stale` (no commit calls made), 409 `conflict` (not pending), 422 `unprocessable` (path policy or content scan) |
| `POST /api/console/proposals/:id/reject` | `{ reason? }` (≤ 500) | 200 `{ status: "rejected" }` | 409 `conflict` |

- `status` is one of `queued | running | continuing | done | failed | cancelled`. `banners` is a subset of `booking_payment_flow | agent_team`, computed on the server (S-8). ADR-008 proposes adding a third banner for `src/lib` files that functions import.
- Background: `POST /.netlify/functions/agent-job-background`, header `x-job-secret`, body `{ jobId }` only (256 KB limit, retried at +1 and +2 min, so it's idempotent). Scheduled: `console-reaper` (30 s, paged).

### 4.3 Blobs: store `console`, site-wide, `consistency: "strong"`

Key builders and record types are in `netlify/functions/_lib/blobs.ts` (`keys`), `auth.ts` and `budget.ts`, which are deny-listed and the source of truth. Keys: `auth/sessions/<sha256(sid)>`, `auth/lockout/<hmac(ip)>`, `jobs/<id>`, `jobs/<id>/events/<seq 000000>`, `jobs/<id>/checkpoint` (added to C-4: the long-running-jobs pattern needs it), `proposals/<id>`, `audit/<iso-ts>-<id>`, `budget/<YYYY-MM-DD Florida>`. Ids match `^[A-Za-z0-9_-]{1,128}$`. **Never** booking or questionnaire data, secrets, raw session ids or IPs.

---

## 5. Errors

JSON endpoints return `{ error: { code, message } }`, where `message` is generic and safe to show. Never upstream bodies, secrets, request bodies or PII. Forecast codes are in §3; console codes are `ConsoleErrorCode` in `contracts.ts` (as built in `_lib/errors.ts`).

## 6. Limits check (Free plan, D-005)

| Path | Type | Limit | Design |
|---|---|---|---|
| `/api/forecast` | sync | 60 s, 6 MB | One Open-Meteo call (one retry on 5xx), small JSON, 15 min CDN cache |
| login, logout, agents, jobs, proposals | sync | 60 s | Blobs reads and writes; approve makes 3–4 GitHub writes |
| chat | sync, streamed | 60 s, 20 MB | `effort: "low"`, modest `max_tokens`, trimmed history; long work → job |
| `agent-job-background` | background | 15 min, 256 KB in | `{ jobId }` only; lease, checkpoint, continuation at 13 min, at most 3 continuations |
| `console-reaper` | scheduled | 30 s | Paged `list` |
| Forms `POST /` | Netlify | 8 MB | About 5 KB at most |

## 7. Env (C-6)

`ANTHROPIC_API_KEY`, `GITHUB_TOKEN`, `GITHUB_OWNER`, `GITHUB_REPO`, `GITHUB_BRANCH`, `CONSOLE_PASSWORD_HASH`, `SESSION_SECRET`, `JOB_INVOKE_SECRET`, `OPEN_METEO_API_KEY` (optional), `CLAUDE_DAILY_TOKEN_BUDGET` (missing = 0 = refuse). Netlify provides `URL`. Functions scope, secrets marked secret, never `VITE_*`, never in `netlify.toml`.

## 8. Versioning

`CONTRACT_VERSION` in `contracts.ts` follows semver. Additive optional fields bump the minor version; a rename or removal bumps the major version and needs the orchestrator. Netlify Forms field names are never renamed: add a new field and stop sending the old one.

## 9. Changelog

**1.0.0 (2026-11-30, Wave 1)**

- C-1 unchanged. Orchestrator rulings applied: `forecast_score_shown` = integer string or `none`; `pets` = `yes|no`; `event_hours` 2–8, Event only; specific time → `notes` prefix; dates from tomorrow to +1 year (Florida); backup ≠ preferred; phone required for phone or text contact; Family ≤ 6 people.
- Amounts are checked against `pricing.ts` `quote()`, so there's no second price table in the schema.
- Questionnaire fields pinned (§2.2).
- C-3 adopted from the built `forecast.mts`: camelCase hourly fields, `confidence` and `attribution` as objects, `score: null` beyond +15, 502 carries `sun`, and the error codes above. It replaces the older sketch (`rainChance`, `gustMph`, string `confidence`, string `attribution`) in `knowledge/software-architect/examples/02-forecast-contract-check.mjs` and the `system-architecture` skill. **meta-agent:** update both.
- C-4 login, logout and agents responses and error codes adopted from the Wave 1 build. `jobs/<id>/checkpoint` key added.
