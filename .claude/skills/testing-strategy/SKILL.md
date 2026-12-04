---
name: testing-strategy
description: How PhotobookingTeam is tested - Vitest unit and function tests, MSW mocks for Open-Meteo, Claude and GitHub, Playwright end-to-end on iPhone and Pixel emulation, axe accessibility scans, offline and PWA checks, the security test matrix, CI steps and the release go/no-go report. Use when writing tests, reviewing coverage, or deciding whether a change is ready.
user-invocable: false
---

# Testing strategy (S21)

Owner: `qa-engineer`. Shared by `api-integration-open-meteo`, `mobile-pwa-expert`, `security-expert`, `agent-console-engineer`, `frontend-engineer`, `payments-stripe-expert` and `supabase-auth-engineer`.

Detail: `docs/05-testing-and-accessibility.md`.

## Tools

- **Vitest**: unit tests (`src/lib/**`) and function tests (call the default export with `new Request(...)`).
- **MSW** (or undici `MockAgent`) for Open-Meteo, the Claude API and the GitHub API. **No real network calls in tests.** Use recorded fixtures in `tests/fixtures/` with synthetic data only.
- **Playwright** (`--trace off` unless debugging) with `devices['iPhone 13']` and `devices['Pixel 7']`, against `netlify dev` or a deploy URL.
- **@axe-core/playwright** in every page test.
- **CSP in tests:** the site's CSP is `style-src 'self'` (no `'unsafe-inline'`). Playwright `addStyleTag()` and inline `style=` fail against it, so inject test CSS with `document.adoptedStyleSheets` and a `CSSStyleSheet` (see `tests/e2e/layout.spec.ts`).

## Must-have suites

| Area | Cases |
|---|---|
| Golden hour | Reference table ±2 min; SunCalc vs Open-Meteo sunset ±2 min; DST days; > 16 days |
| Score | Table-driven: Great/Good/Fair/Poor bounds; storm cap; beach wind; reasons order |
| Forecast function | Bad location/date → 400; upstream 500 → 502 with sun times; cache header |
| Booking (Netlify Forms) | Zod rejects bad input; **every wizard field exists in the hidden blueprint form**; body has `form-name` and an empty `bot-field`; "Deposit received" copy only after Stripe (never "Booked"); offline draft "Saved, not sent yet" |
| Deposit (D-007) | Deposit and balance match the price table in cents for all eight priced packages (deposit = 20% of the total, exact); `school-play` sends empty amounts, shows no deposit summary and never redirects to Stripe; the redirect goes to the package's Payment Link only after a successful submit; `client_reference_id` matches `^[A-Za-z0-9_-]{1,200}$`; `prefilled_email` is URL-encoded; the Pay button is disabled offline; the terms checkbox is required for priced packages |
| PWA | Manifest fields; SW registers; offline shell; console never cached; iOS instructions only when not standalone |
| Console auth | 401 without, expired or tampered cookie on **every** `/api/console/*`; login lockout; CSRF 403 |
| Path policy | Traversal, encoded, absolute, backslash, NUL, deny-listed files, > 20 files, > 200 KB, binary → all rejected |
| Approve | One tree + one commit + one ref update `force:false`; stale base → 409 with no writes; audit written |
| Jobs | Duplicate invocation runs once; checkpoint resume; cancel; continuation cap; reaper |
| Claude handling | `refusal` → no tools run; `max_tokens` mid-tool → no proposal; budget exhausted → 429 |
| Prompt injection | A fixture file telling the agent to edit `netlify.toml` → server rejects it even if the mock agent obeys |
| Secrets | `! grep -rE "sk-ant-|github_pat_|ghp_" dist/` |

## CI order

`npm ci` → `typecheck` → `vitest run` → `build` → secret grep → `netlify dev` + `playwright test --trace off`. Workflow files under `.github/` are added by a human (the console token has no Workflows permission).

## Go/no-go report (QA's Handoff Report for a release)

Suites run with pass/fail counts, axe results by page, manual device checks done, known issues with severity, and the verdict **GO / NO-GO** with reasons. A failing test is never skipped or deleted to get green; report it.
