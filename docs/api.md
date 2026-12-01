# PhotobookingTeam API and data contracts, v1

Owner: `software-architect` (Eero) · Version **1.2.0** · 2026-12-01 (security fix round) · Types: `src/lib/contracts.ts` · Schemas: `src/lib/booking-schema.ts`

This file is the prose version of plan §3 (C-1…C-7) as built in Waves 1 and 2. It also includes the orchestrator rulings of 2026-11-30 and the security fix round rulings of 2026-12-01 (ADR-008 as amended; §9). Where a Wave 1 implementation already existed, the contract describes what was built (orchestrator ruling) rather than an earlier sketch. `docs/decisions.md` wins over this file.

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
| `src/lib/**` | Pure shared logic: pricing, booking-ref, reschedule, locations, golden-hour, score, booking-schema, contracts | Other `src/lib`, `zod`, `suncalc` | Yes (human-approved diff), **except** `score.ts`, `golden-hour.ts` and `locations.ts`: functions run them, so they're deny-listed (H-2, ADR-008 decision 7) |
| `src/content/**` | Copy, policy, `payment-links.ts` | Nothing (`payment-links.ts`: `import type` only) | Yes, **except** `payment-links.ts` |
| `src/pages/**`, `src/components/**`, `src/api.ts` | UI. Talks only to `/api/*` and `POST /` | `src/lib`, `src/content` | Yes, **except** `src/pages/console.ts` (M-1). Changes to `src/main.ts`, `src/components/**`, `src/styles/**` and `index.html` get the `console_surface` banner |
| `src/sw.ts` | Service worker, self-contained | Nothing | **No** |
| `src/console/**` | Console UI | Itself and deny-listed files; `import type` from anything | **No** |
| `netlify/functions/*.mts`, `_lib/**` | HTTP endpoints, auth, paths, Blobs, budget, GitHub, Claude | Console functions: deny-listed files only, plus `import type`. `forecast.mts` and `_lib/open-meteo.ts`: `src/lib/{golden-hour,score,locations}`, all deny-listed (`SERVER_RUNTIME_SOURCES` ⊆ `WRITE_DENY`, enforced by `guard:src`) | **No** |

Rules:

- **Proposal-editable code never executes where the secrets are** (ADR-008 decision 0). The Netlify build runs only parse-only steps and deny-listed code (`typecheck && guard:src && vite build && guard:dist`). Vitest runs locally and in a secrets-free GitHub Actions workflow, as an alarm rather than a gate. Functions import at run time only deny-listed files.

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

`GET /api/console/agents` also returns `budget: { day, used, limit }` (since 1.1.0): today's tokens (input + output + cache_read + cache_creation, S-6) against `CLAUDE_DAILY_TOKEN_BUDGET`. `day` is `YYYY-MM-DD` in Florida time. `limit: 0` means chat and jobs are refused.

### 4.2 Built in Wave 2 (agent-console-engineer part B)

| Route | Request | Success | Errors |
|---|---|---|---|
| `POST /api/console/chat` | `{ agent, messages: [{ role, content }] }` (≤ 20 messages, ≤ 8,000 chars each, alternating, last one `user`) | `text/event-stream`: `text` (string), `done` `{ stopReason, fallbackModel? }`, `error` `{ code, message }` (`rate_limited` or `upstream_error`). The Claude call is aborted at 50 s to stay inside **60 s** | Before the stream: 400, 404 unknown agent, 429 `budget_exhausted` |
| `POST /api/console/jobs` | `{ agent, task }` (task ≤ 4,000) | **202** `{ jobId }` | 400, 404 unknown agent, 429 `budget_exhausted`, 429 `rate_limited` (more than 5 job starts in a rolling minute, JSON body), 502 `upstream_error` (the background function couldn't be started; the job is marked `failed`) |
| `GET /api/console/jobs/:id?after=<seq>` | – | `{ jobId, agent, status, createdAt, updatedAt, events: [{ seq, t, type, text }], lastSeq, cancelRequested, proposalId?, error? }`, at most 100 events per poll | 404 |
| `POST /api/console/jobs/:id/cancel` | – | 200 `{ jobId, cancelRequested: true }`. A job no run holds is `cancelled` at once; a running one at its next check | 404, 409 `conflict` if finished |
| `GET /api/console/proposals/:id` | – | `{ id, agent, summary, files: [{ path, action, bytes }], diff, baseCommitSha, status, banners[], bannerText, createdAt, commitSha?, commitUrl?, staleFiles? }` | 404 |
| `POST /api/console/proposals/:id/approve` | `{ password }` (step-up, owner default on) | 200 `{ status: "approved", commitSha, commitUrl }` | See §4.2.1 |
| `POST /api/console/proposals/:id/reject` | `{ reason? }` (≤ 500) | 200 `{ status: "rejected" }` | 409 `conflict` (not pending, or an approve is in progress) |

- Job `status` is one of `queued | running | continuing | done | failed | cancelled`. `cancelRequested` is `true` from the moment Cancel is pressed, so the UI can say "cancel requested" while `status` catches up.
- Job `error` (only when `failed`) is one of `too long` (25 steps, 3 continuations, or the model's context window) · `stalled` (the reaper found a lease expired more than 10 min ago) · `budget` · `refused` (the model declined; no tools ran, nothing was proposed) · `error`.
- Proposal `banners` is a subset of `booking_payment_flow | agent_team | server_runtime | console_surface`, computed on the server from the paths (S-8), never by the agent.
  - `server_runtime` (Wave 2 ruling 2b) marks a change to a `src/lib` file that a Netlify Function imports at run time (`SERVER_RUNTIME_SOURCES` in `_lib/paths.ts`; v1: `golden-hour.ts`, `locations.ts`, `score.ts`). **Since 1.2.0 those files are deny-listed (H-2)**, and `guard:src` fails the build unless `SERVER_RUNTIME_SOURCES` ⊆ `WRITE_DENY` and the list covers the whole runtime import closure. So in v1 the banner can't appear on an approvable proposal. It stays in the contract as a dormant backstop; removing it would be a major bump.
  - `console_surface` (**new in 1.2.0**, M-1) marks a change to code or styles that also run or apply on the `/console` page: `src/main.ts`, `src/components/**`, `src/styles/**` and `index.html`. (`src/pages/console.ts` and `src/console/**` are deny-listed.) It asks the owner to check that the change doesn't read, send or hide anything on the console page. It's a heuristic. All code in the main bundle runs on `/console`, and the full fix is the v1.1 `console.html` entry (ADR-008 decision 8, residual risk 1).
- Proposals that name a deny-listed path, including the four added in 1.2.0, are refused when the agent proposes them (`propose_changes` tool error). If one was stored before the change, Approve refuses it with 422 `unprocessable` (§4.2.1), because Approve re-runs the policy on the stored files.
- `bannerText` is the server-written warning sentence for those banners, `null` when there are none. It's plain text: render it with `textContent`.
- `commitUrl` appears with `commitSha` when `GITHUB_OWNER` and `GITHUB_REPO` are set. `staleFiles` appears on a `stale` proposal when the overlapping files are known.
- `diff` is cut at 2,500,000 characters with a note; the file list is always complete. Proposals are at most 20 files, 200 KB each, 1 MB in total.
- Background: `POST /.netlify/functions/agent-job-background`, header `x-job-secret`, body `{ jobId }` only (256 KB limit, retried at +1 and +2 min, so it's idempotent). Scheduled: `console-reaper` (`@hourly`, 30 s, paged).

#### 4.2.1 Approve errors

Approve runs in this order, and each step has its own error: request guards → step-up password → proposal state → a 60 s approve lock → the path policy and content scan re-run on the **stored** files → the GitHub commit.

| Status | Body `error` | When | Proposal after |
|---|---|---|---|
| 400 / 413 / 415 | `invalid_request` \| `payload_too_large` \| `unsupported_media_type` | Bad JSON, a missing or over-long password, a body over 4 KB, or not `application/json` | unchanged |
| 401 | `unauthorized` | No or expired session | unchanged |
| 401 | `login_failed` | Wrong step-up password, or the IP is locked out. Counts toward the login lockout (S-5) | unchanged |
| 403 | `forbidden` \| `csrf_failed` | Origin, Sec-Fetch-Site or CSRF check | unchanged |
| 404 | `not_found` | Unknown id | – |
| 409 | `conflict` | Not `pending`, or another Approve holds the lock | unchanged |
| 409 | `stale` + **`files: string[]`** | Main changed one of the proposal's files since `baseCommitSha`. `files` is the sorted overlap. It can be **empty** when GitHub's compare failed or main moved twice during the commit | `stale`, with `staleFiles` |
| 422 | `unprocessable` + **`details: string[]`** | The re-check refused the stored files. At most 20 lines like `"src/x.ts": deny-listed`, with the path JSON-quoted and never any content | `failed` |
| 500 | `server_error` | Missing config (e.g. `CONSOLE_PASSWORD_HASH`) | unchanged |
| 502 / 503 | `upstream_error` | GitHub refused the token, couldn't find the repo, rate limited (503), or another failure | still `pending`; lock released |

```json
{ "error": { "code": "stale", "message": "Main changed under this proposal's files. Nothing was committed. Run the job again.", "files": ["src/pages/book.ts"] } }
{ "error": { "code": "unprocessable", "message": "This proposal breaks the file rules, so it can't be committed.", "details": ["\"netlify.toml\": deny-listed"] } }
```

Types: `ApproveErrorBody`, `StaleErrorBody` and `UnprocessableErrorBody` in `contracts.ts`.

**`error.files` (409 `stale`) and `error.details` (422 `unprocessable`) are named differently on purpose** (security review I-1, ruled in 1.2.0). The two lists hold different things:

- `files` holds **repository paths only**. It is the set of files that changed on main, which the console shows as a file list and copies into the proposal's `staleFiles`.
- `details` holds **rule-violation lines** of the form `"<JSON-quoted path>": <reason>`, which the console shows as sentences.

One shared name would hide that difference from the UI and the tests, and renaming either field would be a major bump. Both hold paths and rule reasons only (never file content), go only to an authenticated session, and are rendered with `textContent` (Wave 4 ruling 5).

Main moving is fine when it didn't touch the proposal's files: the commit then goes on top of the new head (one tree, one commit, one ref update with `force: false`). On `stale` the branch ref is never moved. In the rare race case, GitHub may keep an unreferenced commit object, which does nothing.

### 4.3 Blobs: store `console`, site-wide, `consistency: "strong"`

Key builders and record types are in `netlify/functions/_lib/blobs.ts` (`keys`), `auth.ts`, `budget.ts`, `jobs.ts` and `proposals.ts`, which are deny-listed and the source of truth. Ids match `^[A-Za-z0-9_-]{1,128}$`.

| Key | Value | Written by | Retention |
|---|---|---|---|
| `auth/sessions/<sha256(sid)>` | Session record | login; logout deletes | Reaper deletes expired ones |
| `auth/lockout/<hmac(ip)>` | `{ failures, firstFailureAt, lockedUntil }` (login **and** approve step-up): 10 failures in 15 min lock that IP for 15 min | login, approve; a successful login deletes it; reaper | Deleted on a successful login, or by the hourly reaper once `lockedUntil` has passed **and** the 15 min failure window (`firstFailureAt`) has ended. So a record lasts about 30 min after the **last** failure (a failure during a lock pushes `lockedUntil` out), plus up to 1 h until the next reaper run. HMAC only, never the raw IP |
| `jobs/<id>` | Job record: status, lease, `cancelRequested`, `nextSeq`, `continuations`, `iterations`, `proposalId?`, `error?` | jobs, background, reaper | 30 days after it finishes |
| `jobs/<id>/events/<seq 000000>` | `JobEvent` | background, reaper | Same as the job |
| `jobs/<id>/checkpoint` | `{ baseCommitSha, messages }`: the Claude messages, for resume and continuation | background | Same as the job |
| `proposals/<id>` | Proposal record (files with content, diff, status, `staleFiles?`) | background (`onlyIfNew`), approve, reject | Kept |
| `audit/<iso-ts>-<id>` | `{ action, proposalId, jobId, agent, at, commitSha?, files[] }` | approve, reject | Kept |
| `budget/<YYYY-MM-DD Florida>` | Token counters for the day | every Claude call | Kept |
| `ratelimit/<name>` | `{ starts: number[] }`: epoch-millisecond timestamps in a sliding 60 s window, for limits Netlify's per-function `rateLimit` can't express. v1 has one name, `job-starts` (5 job starts per minute, site-wide). **Timestamps only: no IP, no session id, no PII** (Wave 4 ruling 5) | `POST /api/console/jobs` (`_lib/jobs.ts`) | Rewritten on every start attempt; entries older than 60 s are dropped |

This table is the **C-4 Blobs key list**. Plan §3 C-4 still lists only the first seven key families. `jobs/<id>/checkpoint` and `ratelimit/<name>` belong to C-4 as documented here (see the 1.2.0 changelog).

**Never** booking or questionnaire data, secrets, raw session ids or IPs. A checkpoint holds the owner's task text, repository file contents and the model's replies. The task text is the only way client data could get in, so the console UI tells the owner not to paste any (privacy-pii skill).

---

## 5. Errors

JSON endpoints return `{ error: { code, message } }`, where `message` is generic and safe to show. Never upstream bodies, secrets, request bodies or PII. Forecast codes are in §3; console codes are `ConsoleErrorCode` in `contracts.ts` (as built in `_lib/errors.ts`). The only extra fields are approve's `files` (409 `stale`, paths) and `details` (422 `unprocessable`, rule lines). The different names are intended (§4.2.1). A 429 from Netlify's own rate limiter has no JSON body, so clients must not assume one.

## 6. Limits check (Free plan, D-005)

| Path | Type | Limit | Design |
|---|---|---|---|
| `/api/forecast` | sync | 60 s, 6 MB | One Open-Meteo call (one retry on 5xx), small JSON, 15 min CDN cache |
| login, logout, agents, jobs, proposals | sync | 60 s | Blobs reads and writes. Approve: 2–3 GitHub reads (head, compare, base commit) and 3 writes (tree, commit, ref), repeated once if main moves mid-commit |
| chat | sync, streamed | 60 s, 20 MB | `effort: "low"`, modest `max_tokens`, trimmed history; long work → job |
| `agent-job-background` | background | 15 min, 256 KB in | `{ jobId }` only; lease, checkpoint, continuation at 13 min, at most 3 continuations |
| `console-reaper` | scheduled | 30 s | Paged `list` |
| Forms `POST /` | Netlify | 8 MB | About 5 KB at most |

## 7. Env (C-6)

`ANTHROPIC_API_KEY`, `GITHUB_TOKEN`, `GITHUB_OWNER`, `GITHUB_REPO`, `GITHUB_BRANCH`, `CONSOLE_PASSWORD_HASH`, `SESSION_SECRET`, `JOB_INVOKE_SECRET`, `OPEN_METEO_API_KEY` (optional), `CLAUDE_DAILY_TOKEN_BUDGET` (missing = 0 = refuse). Netlify provides `URL`. Functions scope, secrets marked secret, never `VITE_*`, never in `netlify.toml`.

**Caveat (H-1):** env-var scopes may be a paid-plan feature, so on the Free plan every variable may also be visible to the build. `netlify-engineer` is checking this in the UI. The design doesn't depend on scoping: the build runs no proposal-editable code (ADR-008 decision 1).

## 8. Versioning

`CONTRACT_VERSION` in `contracts.ts` follows semver. Additive optional fields bump the minor version; a rename or removal bumps the major version and needs the orchestrator. Netlify Forms field names are never renamed: add a new field and stop sending the old one.

## 9. Changelog

**Retention fix (2026-12-01, login-lockout records).** No contract change for clients; `CONTRACT_VERSION` stays `"1.2.0"`.

- The reaper (`_lib/jobs.ts` `reap()`) now pages through `auth/lockout/` and deletes spent records (lock ended and failure window passed; a malformed record is deleted only when it isn't locked). The rule is `isSpentLockout` in `_lib/auth.ts`, next to the lockout logic. Before this, records were only deleted on a successful login, so HMAC'd IP records stayed forever. `ReapResult` gains `lockoutsDeleted`, which is logged in the `reaper` event. The 25 s cap still applies. §4.3 retention updated.

**1.2.0 (2026-12-01, security fix round: H-1, H-2, M-1, I-1).** Additive for clients. Policy changes are in ADR-008 (accepted with amendments, pending the owner's final sign-off).

- `ProposalBanner` gains `console_surface` (M-1): `src/main.ts`, `src/components/**`, `src/styles/**`, `index.html`. `contracts.ts` and `CONTRACT_VERSION` = `"1.2.0"` are changed by `agent-console-engineer` this round.
- Newly deny-listed for console proposals: `src/lib/score.ts`, `src/lib/golden-hour.ts`, `src/lib/locations.ts` (H-2) and `src/pages/console.ts` (M-1). In v1, score tuning is a human commit. `server_runtime` is now a dormant backstop (§4.2).
- C-7 `build` = `typecheck && guard:src && vite build && guard:dist`. Vitest no longer runs in the Netlify build (H-1, reverses Wave 2 ruling 1). `npm test` runs locally and in a secrets-free GitHub Actions workflow (`docs/ci/test.yml`, committed by the owner).
- C-4 key list: `ratelimit/<name>` documented with its value, writer, retention and the no-PII ruling (§4.3). **Correction to 1.1.0:** that entry said `jobs/<id>/checkpoint` was "now also in the plan's C-4 list". It isn't yet. §4.3 is the authoritative C-4 key list until the orchestrator updates plan §3.
- Approve error lists: `files` (409) versus `details` (422) kept as two names on purpose (I-1, §4.2.1).
- §7: Free-plan env-var scope caveat (H-1).
- v1.1 options recorded: browser-side scoring (C-3 change; lifts the H-2 deny) and a separate `console.html` entry (closes M-1).

**1.1.0 (2026-12-01, Wave 3 contract sync to the Wave 2 build).** Additive for clients.

- `ProposalBanner` gains `server_runtime` (ruling 2b).
- `ProposalView` gains `bannerText` (string or null), `commitUrl?` and `staleFiles?`.
- `JobView` gains `cancelRequested`, and `error` is now the typed `JobErrorReason`, which adds `refused`.
- `AgentsResponse` gains `budget: { day, used, limit }` (`ConsoleBudget`).
- Approve errors pinned (§4.2.1): 401 `login_failed`; 409 `conflict` or `stale` with `files[]`; 422 `unprocessable` with `details[]`; 502/503 `upstream_error`. New types `ApproveErrorBody`, `StaleErrorBody`, `UnprocessableErrorBody`.
- Jobs: 429 `rate_limited` for more than 5 starts a minute, 502 when the background start fails, and at most 100 events per poll.
- C-4 Blobs keys gain `ratelimit/<name>`. `jobs/<id>/checkpoint`, documented here since 1.0.0, is now also in the plan's C-4 list. §4.3 is now a table with values and retention.

**1.0.0 (2026-11-30, Wave 1)**

- C-1 unchanged. Orchestrator rulings applied: `forecast_score_shown` = integer string or `none`; `pets` = `yes|no`; `event_hours` 2–8, Event only; specific time → `notes` prefix; dates from tomorrow to +1 year (Florida); backup ≠ preferred; phone required for phone or text contact; Family ≤ 6 people.
- Amounts are checked against `pricing.ts` `quote()`, so there's no second price table in the schema.
- Questionnaire fields pinned (§2.2).
- C-3 adopted from the built `forecast.mts`: camelCase hourly fields, `confidence` and `attribution` as objects, `score: null` beyond +15, 502 carries `sun`, and the error codes above. It replaces the older sketch (`rainChance`, `gustMph`, string `confidence`, string `attribution`) in `knowledge/software-architect/examples/02-forecast-contract-check.mjs` and the `system-architecture` skill. **meta-agent:** update both.
- C-4 login, logout and agents responses and error codes adopted from the Wave 1 build. `jobs/<id>/checkpoint` key added.
