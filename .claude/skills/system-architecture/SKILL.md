---
name: system-architecture
description: The PhotobookingTeam system architecture and how to change it - static Vite front end, Netlify Functions, Netlify Forms for bookings, Blobs for console state, module boundaries, API contracts and decision records. Use when designing a feature, defining an /api contract, placing code, or recording an architecture decision.
user-invocable: false
---

# System architecture (S3)

Owner: `software-architect`. Shared by `orchestrator`, `security-expert`, `agent-console-engineer` and `netlify-engineer`.

Full detail: `docs/03-architecture-netlify.md`, `docs/04-agent-console-and-security.md`, `docs/decisions.md`.

## Fixed decisions (don't reopen without the owner)

- D-001: PWA on Netlify, static front end + Netlify Functions, **no other servers**
- D-002: bookings in **Netlify Forms**; D-003: email notification, no calendar
- D-007: 30% deposit through **Stripe Payment Links** (Stripe-hosted; no Stripe key and no card data in our app)
- D-004: Approve commits **straight to `main`**; D-005: **Netlify Free plan**; D-006: fine-grained token

## System map

```
Browser/PWA ─ static pages (dist/) ─ sw.js
   ├─ POST /  (Netlify Forms: booking, questionnaire) → email notification
   ├─ → buy.stripe.com Payment Link (?client_reference_id&prefilled_email) → redirect /booking/deposit-received
   ├─ GET  /api/forecast            → Open-Meteo proxy + golden hour + score
   └─ /console → /api/console/*     → login, agents, chat (stream ≤60 s),
                                      jobs (background ≤15 min), proposals, approve
Functions → Open-Meteo | Claude API | GitHub REST (fine-grained PAT) | Blobs (console state)
Push to main → Netlify build → production deploy
```

## Module boundaries

| Path | Owns | Rules |
|---|---|---|
| `src/lib/` | Pure shared logic: `golden-hour.ts`, `score.ts`, `locations.ts`, `booking-schema.ts`, `pricing.ts`, `contracts.ts` | No DOM, no `fetch`, no env. Imported by the browser **and** functions. 100% unit-tested. **`golden-hour.ts`, `score.ts` and `locations.ts` are deny-listed for console proposals** (H-2): `forecast.mts` runs them next to the secrets, so score tuning is a human commit |
| `src/pages/`, `src/components/` | UI | Talks only to `/api/*` and `POST /` (Forms). Proposable, **except `src/pages/console.ts`** (the console loader, deny-listed, M-1). Changes to `src/main.ts`, `src/components/**`, `src/styles/**` and `index.html` get the `console_surface` banner |
| `src/console/**` | Agent Console UI | Deny-listed. Imports only from itself or other deny-listed files (`import type` for proposable ones) |
| `src/sw.ts`, `public/sw.js` | Service worker | Human-reviewed only (both deny-listed for console proposals) |
| `src/content/payment-links.ts` | Stripe Payment Link URLs | Deny-listed: a changed link could redirect client money |
| `netlify/functions/*.mts` | HTTP endpoints | Thin: auth → validate → call `_lib` → respond |
| `netlify/functions/_lib/` | auth, paths allow-list, github, claude, blobs, budget, jobs, proposals | Security-critical; deny-listed for console proposals |
| `tests/guards/**` | Build guard scripts (`guard:src`, `guard:dist`) | Deny-listed: parse-only, independent copies of the contracts (ADR-008) |
| `docs/decisions.md` | Owner decisions | Deny-listed: no agent rewrites them |
| `.claude/agents`, `.claude/skills` | Agent team | Bundled into functions with `included_files`; proposals get the `agent_team` banner |

Source of truth for every deny entry: `netlify/functions/_lib/paths.ts` (`WRITE_DENY`); full list in the `llm-agent-security` skill.

## API contract rules

- JSON in, JSON out; errors are `{ error: { code, message } }` with correct status codes (400/401/403/404/409/422/429/500).
- Every endpoint declares `config.path`, `config.method` and `config.rateLimit`.
- Version contracts in `docs/api.md`. Changing a field means updating the browser, the function and the tests in one proposal.
- The forecast response is `{ location, date, sun: { sunrise, sunset, goldenStart, goldenEnd, blueEnd, azimuthSunset }, hourly: [...], score: { value, label, reasons[] }, confidence, attribution }`.

## Limits to design within

Sync function 60 s; buffered 6 MB; stream 20 MB (assume the 60 s limit); background 15 min with a 256 KB payload and automatic retries; scheduled 30 s; memory fixed at 1024 MB and region `cmh` on Free.

## Decision records

Write new ones as `docs/adr/NNN-title.md` (Context, Decision, Consequences, Alternatives). Owner decisions go in `docs/decisions.md`. Only the owner adds those; the architect drafts them.

## Review checklist for any design

- [ ] Fits D-001…D-007
- [ ] No secret or client PII reaches the browser bundle, Blobs or agent prompts
- [ ] Each step stays within the function time and size limits
- [ ] Shared logic lives in `src/lib`, not duplicated
- [ ] Contract documented and testable
