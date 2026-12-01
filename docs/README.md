# PhotobookingTeam: research docs

Research and design context for **PhotobookingTeam**, a mobile-first, installable web app (PWA) on Netlify for **Daniella Beltram Photography**. Clients pick a session type (portrait, couples, family, event), a date and a South Florida location, and see the **golden-hour window** and a **forecast-based shoot-day score** from the free Open-Meteo API. The app also includes an **Agent Console** where the photographer chats with the team's AI agents and approves the code changes they propose.

These docs are the shared brief for the team of expert agents we build next (`.claude/agents/`). Read this page first, then the topic file for your role.

Researched on **2026-11-30** from the official docs listed in each file.

## Status (2026-12-01)

**v1 is built and merged to `main`** (2026-12-01): the booking wizard with the Stripe deposit, the golden-hour planner, the questionnaire, deposit-received, privacy, offline drafts and install, and the Agent Console. Gate: build green with source guards 22/22 and dist guards 11/11, 1011 unit and function tests, 252/252 end-to-end tests on iPhone 13 and Pixel 7 under the real CSP, axe 0 violations. The owner's pre-launch list is in the [release report](release-report-v1.md) §6 and the [runbook](runbook.md).

**v2 planned, not built: Supabase Auth (D-009, 2026-12-01).** Login with email and password and Continue with Google; a `profiles` table with a `role` column under RLS; a `super_admin`-only Agent Console. The team has a 15th agent, `supabase-auth-engineer` (Jana), with three new skills. The design, rulings and build plan are listed in the Index below. Nothing is built: the v1 console password gate stays until the v2 cutover.

## Index

| # | File | Covers | Main readers |
|---|---|---|---|
| 01 | [Use case: golden hour, scoring, intake form](01-use-case-golden-hour-and-intake.md) | Open-Meteo fields and terms, golden-hour math (SunCalc), real South Florida numbers, the 0–100 shoot-day score, session types, locations, intake form fields | Product, frontend, "golden-hour" agent |
| 02 | [PWA installability and Capacitor](02-pwa-installability.md) | Manifest, Android vs iPhone install rules, service worker caching plan, when a native wrapper is worth it | Frontend, PWA agent |
| 03 | [Architecture on Netlify](03-architecture-netlify.md) | Function limits, system diagram, booking storage (Blobs vs Forms), forecast proxy, env vars, `netlify.toml`, deploy flow | Backend, DevOps agent |
| 04 | [Agent Console and security](04-agent-console-and-security.md) | Reading `.claude/agents`, chat streaming, propose → approve → commit, password gate, fine-grained token, path allow-list, rate limits, PII protection, long jobs in background functions | Security, backend, console agent |
| 05 | [Testing and accessibility](05-testing-and-accessibility.md) | Test pyramid, must-have tests, WCAG 2.2 AA checklist, manual device script, CI outline | QA, accessibility agent |
| — | [Agent brains](agent-brains.md) | Each agent's name, model (opus/sonnet/haiku) and why, personality, and knowledge folder | Everyone |
| — | [Agent knowledge](../knowledge/README.md) | Per-agent sourced notes and runnable worked examples (28/28 passing) | Every agent |
| — | [v1 build plan](plans/v1-build-plan.md) · [acceptance criteria](plans/v1-acceptance-criteria.md) · [Wave 2 brief](plans/v1-wave2-brief.md) | How v1 was built: waves, contracts, file ownership, rulings | Orchestrator, everyone |
| — | [Supabase Auth plan and rulings](plans/supabase-auth-plan.md) · [v2 auth build plan](plans/v2-auth-build-plan.md) · [v2 auth acceptance criteria](plans/v2-auth-acceptance-criteria.md) | **Planned (D-009, not built).** The team-and-docs plan with rulings R-1…R-18 (§5); the build plan with contracts V2-C1…C10, waves and cutover; the auth flows and WCAG criteria | Orchestrator, everyone |
| — | [ADR-009](adr/009-supabase-auth.md) · [Threat model: auth v2](threat-model-auth-v2.md) | **Planned (D-009).** Supabase Auth design (token custody, verification, role read, contract 2.0.0); threats T-1…T-14 and the security rulings | Architect, security, console, everyone |
| — | [API contract](api.md) · [ADR-007](adr/007-stripe-payment-links.md) · [ADR-008](adr/008-build-as-gate.md) | `/api/*` contract 1.2.0; Stripe Payment Links; what may run during the build | Everyone |
| — | [Release report](release-report-v1.md) · [Security review](security-review-v1.md) | v1 QA verdict (GO for the code) and security verdict | Owner |
| — | [Runbook](runbook.md) · [Stripe setup checklist](stripe-setup-checklist.md) · [Proposed CI](ci/test.yml) | Incidents, secret rotation, rollback, deposit reconciliation; Stripe setup; secrets-free CI to copy into `.github/workflows/` | Owner |
| — | [Decision log](decisions.md) | **Owner decisions (D-001…). Wins over any other file** | Everyone |
| — | [Expert roster](expert-roster.md) | The 15 agents (11 required + frontend engineer, photography domain expert, payments expert and Supabase Auth engineer), one-line jobs, 30 skills and which agents share each | Everyone, meta-agent |

## Key decisions

Owner decisions D-001 to D-007 are recorded in [decisions.md](decisions.md): PWA on Netlify with no other servers; **bookings in Netlify Forms**; **an email notification per booking** (no calendar); **a 30% non-refundable deposit through Stripe Payment Links** with fixed prices and a reschedule policy (D-007); **Approve commits straight to `main`**; the **Netlify Free plan**; and a **fine-grained token**. The design points below follow them.

**D-009 (planned, not built):** Supabase Auth for accounts and roles. It amends D-001 (Supabase is a managed service; we run no server there) and D-002 (bookings stay only in Netlify Forms; Supabase holds account data only). The app holds only the project URL and the **publishable** key, in the deny-listed `src/content/supabase-config.ts`; never the secret key. **D-008** is reserved for the owner's sign-off on ADR-008. See [decisions.md](decisions.md) and [ADR-009](adr/009-supabase-auth.md).


1. **PWA first, no native wrapper in v1.** Capacitor only if we need App Store presence or iOS push without Home Screen install (02 §6).
2. **Static Vite + TypeScript frontend, Netlify Functions backend.** All third-party calls (Open-Meteo, Claude, GitHub) happen server-side, so the browser holds no secrets (03).
3. **Golden hour = sun altitude +6° to -4°**, computed with SunCalc. In South Florida that is about 45–50 minutes, ending about 15 minutes after sunset (01 §2).
4. **The shoot-day score is a deterministic, explainable 0–100 heuristic** (rain 35, light 25, wind 20, heat 10, haze 10; thunderstorms cap it at 30), shared by browser and server (01 §3).
5. **Bookings are stored in Netlify Forms** (blueprint form + AJAX + honeypot) with a built-in email notification per submission (D-002, D-003). Netlify Blobs holds only Agent Console state.
6. **Agents propose, humans approve.** Agents can only read allow-listed files and call `propose_changes`. The approve endpoint makes one atomic Git Data API commit to `main` with a fine-grained token scoped to this one repository (Contents read/write only). The push triggers the Netlify redeploy (04).
7. **Agents never see client data.** Booking free text is untrusted and may contain prompt injections (04 §5.7).
8. **Long agent work runs as background-function jobs** (15 min, checkpoint and continue, idempotent under Netlify's automatic retries). The browser polls job status from Blobs. Chat turns stay within the 60 s synchronous limit (04 §6).
9. **WCAG 2.2 AA** with axe in every E2E test, plus manual VoiceOver and TalkBack passes (05).

## Open questions for the owner

- [ ] **Open-Meteo commercial use.** The free tier is non-commercial only, and a business booking site likely counts as commercial. Buy an Open-Meteo API plan, or confirm with Open-Meteo? (01 §1)
- [ ] Final list of location presets, verified coordinates, and which spots need photo permits (01 §4.2).
- [ ] Retention period for booking submissions in Netlify Forms (suggested 12 months) and the privacy notice text.
- [ ] Daily Claude token budget and default model per agent. Sonnet 5.5 is a good default for most agents; Opus 5.5 for the hardest work (04 §1).
- [ ] Spanish-language version?
- [ ] **Supabase Auth (D-009), before the build:** accept D-009; the Supabase plan (Free projects pause after 7 days of low activity); client sign-ups at launch (the team recommends off); the authenticator app for the Approve step-up; no Google button on the console; signing in again on every console reload; the production domain and region; the 14-day rollback window. Full list: [supabase-auth-plan.md](plans/supabase-auth-plan.md) §5.4.
- [ ] **v1 fix L-8:** the reaper never deletes old login-lockout records. Schedule the small separate fix ([threat model](threat-model-auth-v2.md), new findings).

Resolved 2026-11-30 (see [decisions.md](decisions.md)): booking storage (D-002), notification channel (D-003), direct-to-main vs PRs (D-004), Netlify plan (D-005), GitHub token type (D-006), deposits and prices (D-007). D-007 adds four open questions: what happens when Daniella can't take the requested date, how the balance is paid, the weather-call guideline, and whether weather moves cover outdoor sessions only.

## Facts verified against official docs (quick reference)

| Fact | Value | Source |
|---|---|---|
| Open-Meteo forecast endpoint | `https://api.open-meteo.com/v1/forecast`, ≤ 16 forecast days | open-meteo.com/en/docs |
| Open-Meteo free limits | < 10,000/day, 5,000/hour, 600/min; non-commercial; CC BY 4.0 | open-meteo.com/en/terms |
| Netlify sync function limit | 60 s; 6 MB buffered; 20 MB streamed | docs.netlify.com/build/functions/configuration |
| Netlify background function | 15 min; 256 KB payload; 202 response; retries at +1 and +2 min | same + background-functions |
| Netlify scheduled function | 30 s | same |
| Netlify Blobs | eventual consistency by default (≤ 60 s), `strong` optional; 5 GB per object; 600-byte keys; encrypted; no public URL | docs.netlify.com/build/data-and-storage/netlify-blobs |
| Netlify env vars in functions | Functions scope required; not from `netlify.toml`; redeploy to apply | docs.netlify.com/build/functions/environment-variables |
| Netlify rate limiting | `config.rateLimit` {windowLimit, windowSize ≤ 180 s, aggregateBy ip/domain} | docs.netlify.com/manage/security/.../rate-limiting |
| PWA install (Chromium) | name/short_name, 192 + 512 icons, start_url, display, HTTPS, engagement (tap + 30 s) | MDN, web.dev |
| iOS install | Share → Add to Home Screen (any browser since iOS 16.4); no `beforeinstallprompt`; push only for Home Screen apps | MDN, webkit.org |
| GitHub write a file | `PUT /repos/{o}/{r}/contents/{path}` needs Contents: write; multi-file atomic commit via git/trees → git/commits → PATCH ref | docs.github.com |
| GitHub secondary limits | ≤ 80 content-creating requests/min, ≤ 500/hour | docs.github.com |
| Claude models (default) | `claude-opus-5-5` ($4/$20 per MTok); `claude-sonnet-5-5` ($2/$10); `claude-haiku-5-5` ($0.10/$0.50) | Claude API reference |
| Subagent files | `.claude/agents/*.md`, YAML frontmatter `name`, `description` (required), `model`, `tools`, `effort`, `color` … | code.claude.com/docs/en/sub-agents |

## How this research was done

- Official pages were read on 2026-11-30 through a web scraper, because this cloud session's sandbox couldn't reach the doc sites directly. The live Open-Meteo API also couldn't be called from the sandbox, so the variable names come from its docs page. **Make one live API call early in the build to confirm them.**
- The golden-hour table in 01 §2.4 was computed locally with SunCalc 1.9.0.
- Claude API details (model IDs, prices, thinking and tool-choice rules) come from Anthropic's Claude API reference as of 2026-11. Models change, so check `GET /v1/models` when building.
- Items marked "heuristic", "approximate" or "verify" are the team's proposals, not official facts.
