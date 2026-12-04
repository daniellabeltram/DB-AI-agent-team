# Expert roster: the PhotobookingTeam agent team

**Decisions (fixed, see [decisions.md](decisions.md)):** Netlify Forms for bookings with an email notification, Approve commits straight to `main`, Netlify Free plan, fine-grained token. PhotobookingTeam is a PWA on Netlify. It has a static front end and uses Netlify Functions for the Claude and GitHub calls. There are no other servers. Background on these choices is in [03 Architecture](03-architecture-netlify.md) and [04 Agent Console](04-agent-console-and-security.md). **Planned (D-009, not built):** accounts and roles with Supabase Auth (see [the plan](plans/supabase-auth-plan.md)); the 15th agent and skills S28 to S30 below exist so the team is ready for it. v1 still runs the console password gate.

This roster lists the experts (agents) needed to **design, build, test and deploy** the app and to **run its Agent Console**. Each agent will become a file in `.claude/agents/<name>.md` (format in [04 §1](04-agent-console-and-security.md)). Each skill below can become a shared skill in `.claude/skills/<skill>/SKILL.md`, which agents preload with the `skills:` frontmatter field. That way every agent that shares a skill works from the same playbook.

---

## 1. Roster

Names, models and the reasons for each model: [agent-brains.md](agent-brains.md).

### Required (11)

| # | Agent name | Name | Model | One-line job |
|---|---|---|---|---|
| 1 | `orchestrator` | Conrad | opus | Runs the team: turns goals into a plan, assigns work to the right expert, tracks handoffs, and decides when a change is done and ready for approval. |
| 2 | `meta-agent` | Mira | sonnet | Builds and improves the agents themselves: writes and tunes `.claude/agents/*.md` and shared skills, and fixes gaps the team runs into. |
| 3 | `software-architect` | Eero | opus | Owns the system design within the "static + Netlify Functions" decision: module boundaries, data model, API contracts, and decision records. |
| 4 | `api-integration-open-meteo` | Sol | sonnet | Owns the Open-Meteo integration: the forecast proxy function, variables, caching, terms and attribution, and turning raw data into golden-hour windows and scores. |
| 5 | `mobile-pwa-expert` | Kit | sonnet | Makes the app install and behave like a native app on iPhone and Android: manifest, icons, service worker, offline booking, and update flow. |
| 6 | `security-expert` | Bastian | opus | Guards the app and the Agent Console: auth, secrets, path allow-list, prompt injection, rate limits, client PII, and security review of every proposal. |
| 7 | `agent-console-engineer` | Quinn | opus | Builds the Agent Console: agent listing, streaming chat and background jobs with the Claude API, and the propose → approve → commit flow to GitHub, all from Netlify Functions. |
| 8 | `ui-designer-apple-liquid-glass` | **Sable** | sonnet | Designs the visual layer in an Apple Liquid Glass style: design tokens, translucent materials, type, color, iconography and motion, all within accessibility limits. |
| 9 | `ux-designer-apple-hig` | **Wren** | sonnet | Designs flows and interactions following Apple's Human Interface Guidelines: booking wizard, planner, intake questionnaire, install prompts and console usability. |
| 10 | `qa-engineer` | Tess | sonnet | Proves it works: test strategy, unit, function and E2E tests, accessibility scans, device checks, and the release go/no-go report. |
| 11 | `netlify-engineer` | Nell | haiku | Owns the platform: `netlify.toml`, Functions configuration and limits, Blobs stores, environment variables and secrets, headers, deploys, previews and rollbacks. |

### Added because this app really needs them (4)

| # | Agent name | Model | One-line job | Why it's needed |
|---|---|---|---|---|
| 12 | `frontend-engineer` (Piper) | sonnet | Builds the static front end in Vite + TypeScript: booking wizard (Netlify Forms), planner, questionnaire and console screens, implementing Sable's and Wren's designs. | The designers design and the PWA expert covers the platform layer, but no required role writes the bulk of the UI code. Without this agent, that work gets spread across specialists. |
| 13 | `photography-domain-expert` (Dawn) | sonnet | Represents Daniella's business: session types, the intake questions, what "good light" means for each shoot, location presets and permits, and client-facing wording. | The score weightings, intake form and location tips are product decisions about photography, not engineering. Someone has to own them and sign off on them ([01](01-use-case-golden-hour-and-intake.md)). |
| 14 | `payments-stripe-expert` (Penny) | opus | Owns the 20% booking deposit: Stripe Payment Links per priced package, the pay URL, exact amounts in cents, the post-payment page, refunds and reschedule eligibility. | Added with decision D-007: money flows need one owner who gets every cent and every policy rule right. |
| 15 | `supabase-auth-engineer` (Jana) | opus | **Planned (D-009, not built).** Owns Supabase Auth: email and password and Continue with Google, the `profiles` table with a `role` under RLS, token verification in functions, and the owner's Supabase and Google setup steps. | Added with D-009: sign-in, roles and token checks decide who can approve changes to the live site, and a mistake means account takeover. One owner keeps keys, redirects, RLS and claims checks consistent. |

### Considered and not added

| Role | Why not | Covered by |
|---|---|---|
| Separate backend engineer | No servers; the few functions split cleanly by domain | `netlify-engineer`, `api-integration-open-meteo`, `agent-console-engineer` |
| DevOps / SRE | Netlify handles hosting, TLS, CDN, deploys and rollback | `netlify-engineer` |
| Dedicated accessibility specialist | WCAG 2.2 AA is built into design and test duties | `ux-designer-apple-hig` (Wren), `ui-designer-apple-liquid-glass` (Sable), `qa-engineer` |
| Database engineer | Netlify Blobs key-value store, no SQL in v1. **Planned (D-009):** the one `profiles` table is owned by `supabase-auth-engineer` | `software-architect`, `netlify-engineer`, `supabase-auth-engineer` |
| Technical writer | Docs are owned by whoever changes the feature | Each agent, with `orchestrator` checking |
| Product manager | The owner (you) sets priorities; the orchestrator plans | You + `orchestrator` + `photography-domain-expert` |

---

## 2. Skills and who shares them

**Legend:** ★ = owns the skill (keeps the shared skill file current and is the final reviewer) · ● = uses it regularly · ○ = needs working knowledge.

Agent short names: ORC orchestrator · META meta-agent · ARCH software-architect · API api-integration-open-meteo · PWA mobile-pwa-expert · SEC security-expert · CON agent-console-engineer · SABLE ui-designer-apple-liquid-glass · WREN ux-designer-apple-hig · QA qa-engineer · NET netlify-engineer · FE frontend-engineer · DOM photography-domain-expert · PAY payments-stripe-expert · AUTH supabase-auth-engineer


### 2.0 Skill IDs → project skill folders

Each skill is a project skill at `.claude/skills/<folder>/SKILL.md`, and agents preload their ★ and ● skills with `skills:`.

| ID | Folder | ID | Folder | ID | Folder |
|---|---|---|---|---|---|
| S1 | `team-orchestration` | S10 | `shoot-day-scoring` | S19 | `liquid-glass-visual-design` |
| S2 | `agent-skill-authoring` | S11 | `pwa-install-offline` | S20 | `accessibility-wcag22` |
| S3 | `system-architecture` | S12 | `claude-messages-api` | S21 | `testing-strategy` |
| S4 | `typescript-vite-frontend` | S13 | `github-commits-api` | S22 | `mobile-performance` |
| S5 | `netlify-functions` | S14 | `long-running-jobs` | S23 | `photography-business` |
| S6 | `netlify-blobs` | S15 | `web-app-security` | S24 | `llm-cost-control` |
| S7 | `netlify-config-deploy` | S16 | `llm-agent-security` | S25 | `client-copywriting` |
| S8 | `open-meteo-api` | S17 | `privacy-pii` | | |
| S9 | `golden-hour-math` | S18 | `apple-hig-ux` | S26 | `stripe-payment-links` |
| | | | | S27 | `pricing-deposit-policy` |
| | | | | S28 | `supabase-auth` |
| | | | | S29 | `supabase-rls-profiles` |
| | | | | S30 | `google-oauth-signin` |

### 2.1 Skill matrix

| # | Skill | ORC | META | ARCH | API | PWA | SEC | CON | SABLE | WREN | QA | NET | FE | DOM | PAY | AUTH |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| S1 | Team orchestration and handoffs | ★ | ● | ● | | | | ○ | | | ○ | | | |  |  |
| S2 | Agent and skill authoring (`.claude/agents`, `.claude/skills`) | ● | ★ | | | | ○ | ● | | | | | | |  |  |
| S3 | System architecture and decision records | ● | ○ | ★ | ○ | ○ | ● | ● | | | | ● | ○ | | ○ | ● |
| S4 | TypeScript and Vite front end | | | ● | ○ | ● | | ● | | | ● | | ★ | |  | ● |
| S5 | Netlify Functions (sync, streaming, background, scheduled) | | | ● | ● | | ● | ● | | | ○ | ★ | ○ | |  | ● |
| S6 | Netlify Blobs data design | | | ● | ● | | ● | ● | | | ○ | ★ | | |  |  |
| S7 | Netlify config, environment variables, secrets and deploys | ○ | | ● | | ○ | ● | ● | | | ○ | ★ | ○ | | ○ | ● |
| S8 | Open-Meteo API and weather data | | | ○ | ★ | | | | | | ○ | | ○ | ● |  |  |
| S9 | Golden-hour math (SunCalc, sun angles) | | | | ★ | | | | | ○ | ● | | ● | ● |  |  |
| S10 | Shoot-day scoring rules | | | | ● | | | | | ○ | ● | | ○ | ★ |  |  |
| S11 | PWA install, manifest and service worker | | | ○ | | ★ | ● | | ○ | ● | ● | ● | ● | |  |  |
| S12 | Claude API (Messages, streaming, tool use, models, refusals, caching) | ○ | ● | ○ | | | ● | ★ | | | ● | | | |  |  |
| S13 | GitHub REST / Git Data API and fine-grained tokens | | ○ | ○ | | | ● | ★ | | | ● | ● | | |  |  |
| S14 | Long-running jobs (background, checkpoint, idempotency) | ○ | | ● | | | ○ | ★ | | | ● | ● | | |  |  |
| S15 | Web app security (sessions, CSRF, CSP, rate limits) | | | ● | ○ | ○ | ★ | ● | | | ● | ● | ○ | | ● | ● |
| S16 | LLM and agent security (prompt injection, allow-lists, least agency) | ● | ● | ○ | | | ★ | ● | | | ● | | | |  | ● |
| S17 | Privacy and client PII handling | ○ | | ● | | ○ | ★ | ● | | ● | ○ | ● | ○ | ● | ● | ● |
| S18 | Apple HIG UX (flows, forms, navigation) | | | | | ● | | ○ | ● | ★ | ○ | | ● | ● |  |  |
| S19 | Liquid Glass visual design and design tokens | | | | | ○ | | | ★ | ● | ○ | | ● | |  |  |
| S20 | Accessibility (WCAG 2.2 AA) | | | ○ | | ● | | ○ | ● | ★ | ● | | ● | |  |  |
| S21 | Testing (Vitest, Playwright, axe, mocks) | ○ | ○ | | ● | ● | ● | ● | | | ★ | ○ | ● | | ● | ● |
| S22 | Performance budgets on phones | | | ○ | ○ | ● | | | ● | | ● | ○ | ★ | |  |  |
| S23 | Photography business knowledge (sessions, intake, locations, permits) | ○ | | | ○ | | | | ○ | ● | | | | ★ |  |  |
| S24 | LLM cost and token-budget control | ● | ○ | | | | ● | ★ | | | ○ | | | |  |  |
| S25 | Client-facing copywriting and tone | | | | | | | | ● | ● | | | ○ | ★ |  |  |
| S26 | Stripe Payment Links (deposit links, URL params, redirect, refunds) |  |  | ○ |  |  | ● |  |  | ○ | ● | ○ | ● | ○ | ★ |  |
| S27 | Pricing and deposit policy (prices, 20% in cents, reschedule rules) | ○ |  |  | ○ |  |  |  | ○ | ● | ● |  | ● | ★ | ● |  |
| S28 | Supabase Auth (planned, D-009 A1): keys, sign-in, PKCE, redirects, token checks, the console-password unlock, two sites | ○ |  | ● |  | ○ | ● | ● |  | ○ | ● | ○ | ● |  |  | ★ |
| S29 | Supabase RLS and the profiles table (planned, D-009) |  |  | ● |  |  | ● | ○ |  |  | ● | ○ |  |  |  | ★ |
| S30 | Google sign-in with Supabase (planned, D-009) |  |  |  |  | ○ | ● |  | ○ | ○ |  |  | ● |  |  | ★ |

### 2.2 Skill definitions

Each entry gives what the skill covers, the owner (★), and who shares it.

**S1 · Team orchestration and handoffs.** Break goals into tasks with acceptance criteria. Route each task to the right agent. Keep a task board. Hold a "definition of done" (tests pass, security sign-off, a11y checked, docs updated). Package finished work into one Agent Console proposal for the owner to approve. Owner: ORC · Shared: META, ARCH (● planning) · CON, QA (○ status and gates).

**S2 · Agent and skill authoring.** Use the Claude Code subagent format (`name`, `description`, `model`, `tools`, `effort`, `skills`, `color`, plus a body starting with `## Personality`). Write focused system prompts and shared `SKILL.md` files. Measure how agents perform and refine them. Owner: META · Shared: ORC, CON (● the console parses these files) · SEC (○ reviews tool grants).

**S3 · System architecture and decision records.** Work within the fixed decision (static + Functions, no servers). Define module boundaries (`src/lib` shared by browser and functions), API contracts for `/api/*`, the data model in Blobs, and short decision records in `docs/adr/`. Owner: ARCH · Shared: ORC, SEC, CON, NET, AUTH (●) · META, API, PWA, FE, PAY (○).

**S4 · TypeScript and Vite front end.** Strict TypeScript, Vite builds, small vanilla components, shared Zod schemas, no secrets in `VITE_*` variables. Owner: FE · Shared: ARCH, PWA, CON, QA, AUTH (●) · API (○).

**S5 · Netlify Functions.** Modern syntax (`export default async (req, context) => Response`, `export const config`). Know the limits: 60 s sync, 6 MB buffered, 20 MB streamed, 15 min background with 256 KB payload and automatic retries, 30 s scheduled. Use `config.rateLimit`. Owner: NET · Shared: ARCH, API, SEC, CON, AUTH (●) · QA, FE (○).

**S6 · Netlify Blobs data design.** `getStore` with `consistency: "strong"` where it matters, key-prefix layouts for Agent Console state only (`jobs/<id>`, `jobs/<id>/events/<seq>`, `proposals/<id>`, `audit/<ts>`); bookings are in Netlify Forms (D-002), site-wide stores rather than deploy-specific ones, retention cleanup, and conditional writes for leases. Owner: NET · Shared: ARCH, API, SEC, CON (●) · QA (○).

**S7 · Netlify config, environment variables, secrets and deploys.** `netlify.toml` (build, functions, `included_files`, headers). Environment variables with Functions scope, marked secret, and a redeploy to apply them. Continuous deployment from `main`, Deploy Previews, rollback. Owner: NET · Shared: ARCH, SEC, CON, AUTH (●) · ORC, PWA, QA, FE, PAY (○).

**S8 · Open-Meteo API and weather data.** `/v1/forecast` variables, `timezone=America/New_York`, US units, the 16-day horizon, free-tier limits and the commercial-use question, CC BY 4.0 attribution, caching, and the switch to an API key. Owner: API · Shared: DOM (● what the numbers mean for a shoot) · ARCH, QA, FE (○).

**S9 · Golden-hour math.** SunCalc `getTimes`, `addTime(-4…)`, `getPosition` for azimuth. Our angle constants (+6° to -4° golden, -4° to -8° blue). Cross-check against Open-Meteo sunrise and sunset. Handle DST days. Owner: API · Shared: QA, FE, DOM (●) · WREN (○ how windows are shown).

**S10 · Shoot-day scoring rules.** The deterministic 0–100 score (rain 35, light 25, wind 20, heat 10, haze 10, thunderstorm cap at 30), the reasons text, confidence by lead time, and per-session-type tweaks. Owner: DOM (decides the rules) · Shared: API, QA (● implement and test) · WREN, FE (○).

**S11 · PWA install, manifest and service worker.** Manifest fields and icons (192, 512, maskable, apple-touch-icon). Android `beforeinstallprompt` versus iOS "Add to Home Screen" instructions. Caching strategy per route, bypassing the cache for the console, offline booking queue (Netlify Forms POST), the update prompt, and iOS push limits. Owner: PWA · Shared: SEC, WREN, QA, NET, FE (●) · ARCH, SABLE (○).

**S12 · Claude API.** Messages API with streaming. Tool use with `strict` tools, `tool_choice: auto` (forced tool choice returns 400 on current models). Adaptive thinking and `effort`, `stop_reason` handling (including `refusal`), server-side fallbacks, prompt caching, model IDs (`claude-opus-5-5`, `claude-sonnet-5-5`, `claude-haiku-5-5`), and usage accounting. Owner: CON · Shared: META, SEC, QA (●) · ORC, ARCH (○).

**S13 · GitHub REST / Git Data API and fine-grained tokens.** Contents API for reads. An atomic multi-file commit through trees → commits → `PATCH` ref with `force: false`. Stale-base detection, secondary rate limits (80 per minute, 500 per hour), and a token scoped to this repository with Contents read/write and nothing else. Owner: CON · Shared: SEC, QA, NET (●) · META, ARCH (○).

**S14 · Long-running jobs.** The pattern of a sync function that starts the job, a background function that runs it, and the browser polling status. Leases and idempotency under Netlify retries, checkpoints and continuations, cancellation, and a scheduled reaper for stuck jobs. Owner: CON · Shared: ARCH, QA, NET (●) · ORC, SEC (○).

**S15 · Web app security.** Hashed console password (scrypt), signed HttpOnly SameSite=Strict cookies, CSRF tokens and `Origin` checks, CSP and security headers, rate limits and lockout, and safe errors. Owner: SEC · Shared: ARCH, CON, QA, NET, PAY, AUTH (●) · API, PWA, FE (○).

**S16 · LLM and agent security.** The OWASP LLM Top 10 (prompt injection, excessive agency, improper output handling, unbounded consumption). The server-side path allow-list and deny-list, a human approval gate on every change, sanitized Markdown, and never sending booking data to agents. Owner: SEC · Shared: ORC, META, CON, QA, AUTH (●) · ARCH (○).

**S17 · Privacy and client PII handling.** Collect only what's needed. Bookings stay in Netlify Forms (D-002) and never reach agents, logs or the repo. Retention and deletion of submissions, 2FA on the Netlify account, and a privacy notice for review. Owner: SEC · Shared: ARCH, CON, WREN, NET, DOM, PAY, AUTH (●) · ORC, PWA, QA, FE (○).

**S18 · Apple HIG UX.** Clear navigation, progressive disclosure in the booking wizard, sensible defaults and prefill (no redundant entry), native-feeling controls (native date input, sheets, segmented controls), error recovery, the two-stage intake, and install education. Owner: WREN · Shared: PWA, SABLE, FE, DOM (●) · CON, QA (○).

**S19 · Liquid Glass visual design and design tokens.** Translucent layered materials (on the web, `backdrop-filter` with solid fallbacks), depth and light, rounded geometry, SF-like system type stack, a color and spacing token set in CSS custom properties, and restrained motion. It must respect `prefers-reduced-motion`, `prefers-reduced-transparency` and `prefers-contrast`, and keep text contrast over glass at or above 4.5:1. Owner: SABLE · Shared: WREN, FE (●) · PWA, QA (○).

**S20 · Accessibility (WCAG 2.2 AA).** Labels, fieldsets and errors. Focus not obscured, 24×24 minimum targets (44×44 preferred), dragging alternatives, consistent help, accessible authentication. Live regions for the forecast and chat. VoiceOver and TalkBack testing. Owner: WREN · Shared: PWA, SABLE, QA, FE (●) · ARCH, CON (○).

**S21 · Testing.** Vitest unit and function tests, MSW mocks for Open-Meteo, Claude and GitHub, Playwright E2E on iPhone and Pixel emulation, `@axe-core/playwright`, offline tests, the security test matrix, and the secret grep on `dist/`. Owner: QA · Shared: API, PWA, SEC, CON, FE, PAY, AUTH (●) · ORC, META, NET (○).

**S22 · Performance budgets on phones.** A small JavaScript bundle, image optimization, fast first paint on 4G, the cost of blur effects on mid-range Android, and Lighthouse budgets in CI. Owner: FE · Shared: PWA, SABLE, QA (●) · ARCH, API, NET (○).

**S23 · Photography business knowledge.** Session types and lengths, what each client needs, golden hour versus open shade, which way beaches face (east coast = sunrise over the ocean), backup dates in the wet season and hurricane season, location permits, and how intake answers change the shoot plan. Owner: DOM · Shared: WREN (●) · ORC, API, SABLE (○).

**S24 · LLM cost and token-budget control.** The daily token budget, per-request `max_tokens`, effort per agent, choosing models per agent (Sonnet by default, Opus for the hardest work), prompt caching, and spend limits in the Anthropic Console. Owner: CON · Shared: ORC, SEC (●) · META, QA (○).

**S25 · Client-facing copywriting and tone.** Warm, clear, brand-consistent text for booking, forecast reasons ("Gusts up to 22 mph, so hair may blow"), errors and confirmations, at about a grade-8 reading level, with Spanish-ready strings. Owner: DOM · Shared: SABLE, WREN (●) · FE (○).

---

**S26 · Stripe Payment Links.** One Stripe-hosted fixed-price Payment Link per priced package (eight links; School Plays is a quote request with no link). Build the pay URL with `client_reference_id` (booking ref, `^[A-Za-z0-9_-]{1,200}$`) and an encoded `prefilled_email`, only after the Netlify Forms submit succeeds. Redirect to `/booking/deposit-received`. Reconcile in the Dashboard by booking ref and email. Refunds in the Dashboard (fees not returned, 5–10 business days). No Stripe key and no card data in the app. Owner: PAY · Shared: SEC, QA, FE (●) · ARCH, WREN, NET, DOM (○).

**S27 · Pricing and deposit policy.** The D-007 price list (eight sessions from the owner's own site, 2026-12) and the 20% deposit and balance in whole cents (for example Engagement $700 → $140 deposit; School Plays is a quote request with no deposit), the non-refundable rule, one move with ≥ 48 h notice, the free weather move for outdoor shoots, and the client wording. Owner: DOM · Shared: PAY, WREN, QA, FE (●) · ORC, API, SABLE (○).

**S28 · Supabase Auth.** *Planned (D-009 amendment A1, not built).* Only the project URL and the publishable key in the app (never the secret or `service_role` key). The console and the sign-in pages run on their own Netlify site (the auth site), which serves only deny-listed code; the console signs in with Google only. Sign up, log in, log out and password reset with exact-match redirect URLs (the Site URL (`/auth/callback` on the auth host) plus three more exact URLs, four in all); memory-only sessions and our own PKCE leg, so nothing is stored or broadcast. Verifying the access token in a function (`getClaims` does not check `iss` or `aud`, so we do), `GET /auth/v1/user` on POST routes, JWKS and claims. The guard order ends in the console-password unlock (no TOTP or other MFA; the unlock and Approve password belong to the console engineer). Email confirmation, custom SMTP, rate limits and the Free-plan limits. Owner: AUTH · Shared: ARCH, SEC, CON, FE, QA (●) · ORC, PWA, WREN, NET (○).

**S29 · Supabase RLS and the profiles table.** *Planned (D-009, not built).* `public.profiles` with `role` (`user` or `super_admin`), RLS with one select policy, revoked grants, the role-guard trigger, the security-definer sign-up trigger with an empty `search_path` that ignores user metadata, reading the role with the user's own token, and the owner's first-`super_admin` dashboard step. Owner: AUTH · Shared: ARCH, SEC, QA (●) · CON, NET (○).

**S30 · Google sign-in with Supabase.** *Planned (D-009 amendment A1, not built).* Continue with Google on both entries of the auth site through our own PKCE leg (`src/auth/oauth.ts`, memory-only sessions; the console is Google only), the Google Cloud Web client and consent screen, the Supabase callback as the authorized redirect URI, the three scopes, the "Continue with Google" button rules, and installed-PWA caveats. Owner: AUTH · Shared: SEC, FE (●) · PWA, SABLE, WREN (○).

## 3. Skills per agent (quick view)

| Agent | Owns | Also uses (●) |
|---|---|---|
| `orchestrator` | S1 | S2, S3, S16, S24 |
| `meta-agent` | S2 | S1, S12, S16 |
| `software-architect` | S3 | S1, S4, S5, S6, S7, S14, S15, S17, S28, S29 |
| `api-integration-open-meteo` | S8, S9 | S5, S6, S10, S21 |
| `mobile-pwa-expert` | S11 | S4, S18, S20, S21, S22 |
| `security-expert` | S15, S16, S17 | S3, S5, S6, S7, S11, S12, S13, S21, S24, S26, S28, S29, S30 |
| `agent-console-engineer` | S12, S13, S14, S24 | S2, S3, S4, S5, S6, S7, S15, S16, S17, S21, S28 |
| `ui-designer-apple-liquid-glass` (Sable) | S19 | S18, S20, S22, S25 |
| `ux-designer-apple-hig` (Wren) | S18, S20 | S11, S17, S19, S23, S25, S27 |
| `qa-engineer` | S21 | S4, S9, S10, S11, S12, S13, S14, S15, S16, S20, S22, S26, S27, S28, S29 |
| `netlify-engineer` | S5, S6, S7 | S3, S11, S13, S14, S15, S17 |
| `frontend-engineer` | S4, S22 | S9, S11, S18, S19, S20, S21, S26, S27, S28, S30 |
| `photography-domain-expert` | S10, S23, S25, S27 | S8, S9, S17, S18 |
| `payments-stripe-expert` | S26 | S15, S17, S21, S27 |
| `supabase-auth-engineer` (Jana) | S28, S29, S30 | S3, S4, S5, S7, S15, S16, S17, S21 |

---

## 4. How the team works together

1. **You** state a goal in the Agent Console, e.g. "Add a sunrise option to the planner".
2. **`orchestrator`** plans it and assigns the pieces: **DOM** defines what a good sunrise shoot looks like → **API** extends the scoring → **WREN** and **SABLE** design the toggle → **FE** builds it → **QA** adds tests → **SEC** reviews the diff → **NET** checks config and deploy impact.
3. **`agent-console-engineer`**'s pipeline collects the result as **one proposal** with a diff. Agents never commit.
4. **You click Approve.** The function makes one atomic commit to `main`, and Netlify redeploys.
5. **`meta-agent`** reviews how the run went and proposes improvements to agent prompts or shared skills. These are also changes to `.claude/agents/**`, so they also need your approval.

**Gates before any proposal reaches you:** QA green (tests + axe), SEC sign-off (paths, secrets, PII), and ORC confirms the definition of done. Changes to guardrail files (`netlify/functions/**`, `netlify.toml`, `package.json`, `.github/**`, `src/sw.ts`) are deny-listed for agents ([04 §5.2](04-agent-console-and-security.md)). A human makes those in a normal PR, with SEC and NET reviewing.

## 5. Status

**Built (2026-12-01):** all 15 agents (payments-stripe-expert added with D-007, supabase-auth-engineer added for the planned D-009) are in `.claude/agents/` and all 30 skills are in `.claude/skills/`. Each agent's `skills:` list equals its ★ and ● skills in §2.1 (checked by a script). Only `orchestrator` has the `Agent` tool (an allow-list of the 14 specialists), so every handoff goes through it. Team rules and the Handoff Report format are in `/CLAUDE.md`. Each agent also has `knowledge/<agent>/` (sourced `docs/` and worked `examples/`), which it reads first (`## Before you answer`). The Supabase Auth skills and agent describe a **planned** feature (D-009, not built): v1 runs the console password gate.
