# Routing table and decisions (quick reference)

Sources: https://code.claude.com/docs/en/sub-agents (descriptions drive routing) · https://code.claude.com/docs/en/skills (skills preloaded per agent) · repo: `docs/decisions.md`, `docs/expert-roster.md`, `CLAUDE.md`

## Decisions you enforce (docs/decisions.md wins)

| ID | Rule |
|---|---|
| D-001 | PWA on Netlify: static front end + Netlify Functions; no other servers |
| D-002 | Bookings in **Netlify Forms** |
| D-003 | Email notification per booking; **no calendar** |
| D-004 | Agent Console Approve commits **straight to `main`** |
| D-005 | **Netlify Free plan** |
| D-006 | **Fine-grained PAT**, this repo, Contents read/write |
| D-007 | **30% non-refundable deposit via Stripe Payment Links**; balance on the shoot day; Mini $175, Portrait $300, Couples $325, Family $375, Event $200/h (2 h min); one move with ≥ 48 h notice; free weather move for outdoor shoots |
| D-009 | **Planned, not built, and not yet in `docs/decisions.md`** (draft in `docs/plans/supabase-auth-plan.md` §1.3; recorded in Wave B2). Accounts and roles with Supabase Auth: email and password and Continue with Google, a `profiles` table with `role` under RLS, console for `super_admin` only. Publishable key only, never the secret key. Account data only in Supabase, booking data only in Netlify Forms. D-008 is reserved. Until it is recorded and the owner starts the v2 build, the v1 console password gate is the only gate |

## Who does what

| Topic | Agent |
|---|---|
| Sessions, intake, score rules, locations, prices and policy wording | `photography-domain-expert` |
| Deposit links, amounts in cents, refunds, reschedule eligibility | `payments-stripe-expert` |
| Flows, forms, accessibility | `ux-designer-apple-hig` (Wren) |
| Visual style, tokens, glass | `ui-designer-apple-liquid-glass` (Sable) |
| Pages and components | `frontend-engineer` |
| Manifest, service worker, install, offline | `mobile-pwa-expert` |
| Open-Meteo, golden hour, score code | `api-integration-open-meteo` |
| Claude API, GitHub commits, console jobs | `agent-console-engineer` |
| netlify.toml, Functions, Forms setup, env, deploys | `netlify-engineer` |
| Contracts, boundaries, ADRs | `software-architect` |
| Threats, secrets, PII, proposal review | `security-expert` |
| Tests, a11y scans, go/no-go | `qa-engineer` |
| Supabase Auth, login, Google sign-in, roles, RLS, token checks (planned, D-009) | `supabase-auth-engineer` (Jana), reviewed by `security-expert` |
| Agent and skill files | `meta-agent` |

## Open owner questions (don't decide them yourself)

Open-Meteo commercial use · location presets and permits · retention period · daily token budget · Spanish version · D-007: Daniella can't take the date, how the balance is paid, the weather-call guideline, outdoor-only weather moves · scoring tuning for 100% low cloud.
