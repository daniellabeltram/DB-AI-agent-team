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
| D-009 | **Planned, not built; amended by A1 (Wave D, 2026-12-01).** Accounts and roles with Supabase Auth on the **Free** plan (the entry is in `docs/decisions.md`; until amendment A1 is committed there, the file still shows the old text and wins, so report any difference). Clients sign up (sign-ups on) with email and password or Continue with Google; a `profiles` table with `role` (`user` or `super_admin`) under RLS; a console for `super_admin` only. **Two Netlify sites from one repo:** the main site (PWA, Forms, `/api/forecast`, no Supabase) and the **auth site**, which serves only deny-listed code (`console.html`, `auth.html`), all `/api/console/*` functions and every console secret (R-20 to R-22). The owner signs in to the console with **Google only**; **no TOTP or other MFA anywhere** (R-24); sessions are memory-only and Google runs through our own PKCE leg (R-23). After sign-in the **console password** (`CONSOLE_PASSWORD_HASH`, kept on the auth site, R-28) unlocks the console once per session and is typed again on every Approve (R-25, R-26). Every `/api/console/*` route runs one guard on every request (same-origin, Bearer, `jose` token check, `GET /auth/v1/user` on POST routes, role read, the unlock record), with codes `forbidden`, `unauthorized`, `session_expired`, `role_required`, `unlock_required`, `password_failed`, `auth_unavailable` (R-27). No `/me` route (R-7). The app holds **only** the project URL and the publishable key, in the deny-listed `src/content/supabase-config.ts` (and the two origins in `src/content/site-origins.ts`); **no `SUPABASE_*` env vars** (R-1). Server modules are `_lib/auth-*.ts` (R-4; `auth-unlock.ts` replaces `auth-stepup.ts`). Auth copy lives in `src/auth/copy.ts` (R-18). Account data only in Supabase, booking data only in Netlify Forms. D-008 is reserved. Rulings: `docs/plans/supabase-auth-plan.md` §5 (R-1 to R-18) and §7 (R-19 to R-40; §7.2 says what it supersedes); pinned contracts: `docs/plans/v2-auth-build-plan.md` §3 (V2-C1 to V2-C11). Route the unlock and Approve password to `agent-console-engineer`, not `supabase-auth-engineer`. Until the v2 cutover commit, the v1 console password gate is the only gate |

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
| Supabase Auth, login, Google sign-in, roles, RLS, token checks (planned, D-009) | `supabase-auth-engineer` (Jana), reviewed by `security-expert`. The console-password unlock and the Approve password go to `agent-console-engineer` |
| Agent and skill files | `meta-agent` |

## Open owner questions (don't decide them yourself)

Open-Meteo commercial use · location presets and permits · retention period · daily token budget · Spanish version · D-007: Daniella can't take the date, how the balance is paid, the weather-call guideline, outdoor-only weather moves · scoring tuning for 100% low cloud.
