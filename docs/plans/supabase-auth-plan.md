# Supabase Auth: team and docs plan (orchestrator)

Author: Conrad (orchestrator) · 2026-12-01 · Status: **Waves A–C done; owner answers in §6 and §6.1; Wave D rulings R-19…R-40 in §7 (they supersede parts of §5, see §7.2); Wave D2 apply round next. Docs and team only: nothing in the app is built.**

**Goal (one sentence):** add a `supabase-auth-engineer` agent (with skills, sourced knowledge and tested examples), and update the roster, the decision records, the security docs and a new v2 build plan. These describe how the app will get Supabase Auth: email and password, Continue with Google, a `profiles` table with a `role` column under RLS, and a `super_admin`-only Agent Console that every console function checks on every request. Nothing is built now; the change is pushed to `main` as one commit.

**How to run it.** I ran as a subagent with no `Agent` tool, so the **main session dispatches** this plan. Run each wave's tasks in **one message** (parallel). Each prompt starts with the preamble in §3.1. Wait for every Handoff Report before starting the next wave, and paste the reports into the Wave B prompt (§3.3).

---

## 1. Decision check

### 1.1 What the goal touches

| Decision | Effect | Verdict |
|---|---|---|
| **D-001** (static + Functions, no other servers) | Adds a **managed** third-party service (Supabase Auth and Postgres), like Stripe, Claude, GitHub and Open-Meteo already are. We run no server and deploy no code there (no Supabase Edge Functions). But we do own a schema there: a table, policies and a trigger | **Amended by the new decision:** "no other servers" now means "no servers we run or deploy code to". Supabase is allowed for auth plus the one `profiles` table |
| **D-002** (bookings in Forms; "no separate database for now") | The `profiles` table *is* a database, but it holds no bookings | **Amended in scope:** bookings and questionnaires stay **only** in Netlify Forms. Supabase holds account data only (`auth.users` + `profiles`) |
| D-003 (email notification, no calendar) | Supabase sends auth emails (confirm, reset). That is a second email channel, not a booking notification | Unchanged |
| D-004 (Approve → `main`) | Who may Approve changes (super_admin only). How the commit is made doesn't change | Unchanged |
| **D-005** (Netlify Free) | No new Netlify feature. Each console request adds an outbound call to Supabase (JWKS is cached; the role read is a REST call). Supabase has **its own plan and bill** | Unchanged for Netlify. **The Supabase tier is an open owner question** |
| D-006 (fine-grained PAT) | No change | Unchanged |
| D-007 (Stripe Payment Links) | Accounts are not tied to payments | Unchanged |
| **ADR-008** (build as gate; pending the owner's final sign-off) | New pinned values for the guards (Supabase host allow-list, the `sb_secret_` and `service_role` secret patterns). New deny-list entries (auth pages, Supabase config, `supabase/**` migrations). Decision 0's "Browser, `/console`" row changes, because the owner's credentials there become Supabase tokens. **The M-1 residual gets worse** if tokens are readable by JS (§2 Q1), so the v1.1 `console.html` item likely becomes a **v2 prerequisite** | Not reopened. ADR-009 states its impact, and ADR-008 gets a cross-reference line (Wave B2) |

The owner is asking for this, so it is a **new owner decision**, not a conflict to refuse.

### 1.2 Numbering: D-009 and ADR-009 (D-008 is skipped on purpose)

- `docs/decisions.md` stops at **D-007**. A search of every file and of git history (`git log --all -S"D-008"`) finds **no "D-008" text anywhere**. Eero's earlier unaccepted draft is **ADR-008** ("build is the gate"), whose status is *"Accepted with amendments, pending the owner's final sign-off"*.
- The repo pairs owner decisions with ADRs by number (D-007 ↔ ADR-007). If the owner signs off ADR-008, the natural entry is **D-008**. So **D-008 stays reserved** for that sign-off, and this goal becomes **D-009 + ADR-009**. Two different things never share the number "008".
- If the owner would rather never record ADR-008 as a D-entry, D-008 stays unused. A gap is harmless; reusing a number is not.

### 1.3 Draft decision entry (Eero writes it into `docs/decisions.md` in Wave B2, after Wave A's rulings)

Table row:

`| D-009 | 2026-12-01 | **Accounts and roles with Supabase Auth.** Email and password and Continue with Google; a `profiles` table with `role` (`user` default, `super_admin`) under RLS; only `super_admin` may use the Agent Console. The app holds only the Supabase project URL and the **publishable** key | Accepted (owner request 2026-12-01); **open:** Supabase plan tier, client sign-up at launch, step-up method. Amends D-001 and D-002 as below. Not built yet: the v1 console password gate stays until v2 ships |`

Section text (to refine with Wave A's answers):

- **Provider.** Supabase (hosted) is the identity provider: sign up, log in, log out and forgot password with email and password, plus **Continue with Google** (`signInWithOAuth({ provider: "google" })`, PKCE flow). Email confirmation is on.
- **Data.** One table, `public.profiles`: `id uuid` primary key referencing `auth.users(id) on delete cascade`, `role text not null default 'user' check (role in ('user','super_admin'))`, `created_at`. **No email or Google name or photo is copied into it.** RLS is on. Users may **select only their own row**. They have **no insert, update or delete** rights, and the `role` column is protected by column privileges and a trigger. The default row is created on sign-up by a `security definer` trigger function (`set search_path = ''`) that **ignores `raw_user_meta_data`**, because users control that field.
- **Amends D-001.** "No other servers" means no servers we run or deploy code to. Supabase is a managed service. No Edge Functions, Storage, Realtime or further tables without a new decision.
- **Amends D-002.** Booking and questionnaire data stay **only** in Netlify Forms and never go to Supabase. Supabase holds account data only. The team rule becomes: *"Booking data never leaves Netlify Forms. Account data lives only in Supabase Auth. Neither goes into logs, Blobs, the repo, tests or prompts."* It applies to clients and the owner alike.
- **Keys.** The browser and the functions use **only** the project URL and the publishable key (`sb_publishable_…`). The **secret key** (`sb_secret_…`) and the legacy `service_role` key are **never** in code, env vars, docs, tests or prompts. **Consequence:** functions can only act **as the signed-in user** (through RLS). Admin actions (role changes, deleting users, listing users) happen only in the Supabase dashboard.
- **Gate.** Only `super_admin` may open the Agents page, chat, start or cancel jobs, view proposals, Approve or Reject. **Every** `/api/console/*` function verifies the Supabase access token and reads the role **on every request**. Public endpoints stay public (`/api/forecast` and Netlify Forms); see owner question 6.
- **What replaces v1** (once v2 is built and verified, not before): `CONSOLE_PASSWORD_HASH`, the `__Host-session` server-side sessions, the CSRF token and the IP lockout are retired. The step-up on Approve is replaced as ruled in ADR-009 (recommended: Supabase TOTP MFA, §2 Q4). `SESSION_SECRET` stays only if something still derives keys from it. Until the switch, the v1 gate stays on.
- **First super_admin (owner step).** The owner signs up in the app, confirms her email, and then sets her role in the Supabase dashboard: **SQL editor** → `update public.profiles set role = 'super_admin' where id = (select id from auth.users where email = '<her email>');` (or edit the row in the Table editor). The app holds no secret key and users can't change roles, so this is the **only** way to grant the role. It is also how she removes it.
- **Supabase plan:** open (§4 Q2). **Netlify plan:** unchanged (D-005).

---

## 2. Design questions the experts must answer (not guess)

Each question names who answers it. "Lean" is my starting position, not a ruling. Answers come back in Handoff Reports. I rule on them in Wave B1, and Eero records them in ADR-009.

| # | Question | Answer by | Options and my lean |
|---|---|---|---|
| **Q1** | **Where the browser keeps the tokens, given the M-1 residual.** supabase-js stores the session (including the **refresh token**) in `localStorage` by default. Any proposal-editable script on the same origin can read it, including public pages the owner visits while logged in. In v1, the `HttpOnly` cookie was out of JS's reach. A stolen refresh token gives a **long-lived super_admin session** | Eero + Bastian (Quinn and Kit advise) | (A) the default localStorage: weakest. (B) **In-memory storage on an isolated `console.html` that loads only deny-listed code.** The super_admin logs in only there; only the PKCE verifier goes in `sessionStorage`. (C) A backend-for-frontend: functions do the code exchange and keep the tokens in `__Host-` HttpOnly cookies, so CSRF stays. (D) The console on its own origin (a second Netlify site or subdomain). **Lean: B**, with C if Bastian judges B too weak. Either way, the `console.html` entry from ADR-008 v1.1 becomes a **v2 prerequisite** |
| **Q2** | **Verifying the access token in functions with only the publishable key.** `auth.getClaims(jwt)` checks the signature locally against the project's **JWKS** (`/auth/v1/.well-known/jwks.json`) when asymmetric signing keys (ES256/RS256) are on, and falls back to a server call for legacy HS256. `auth.getUser(jwt)` always calls the Auth server, and it can tell when a user was deleted or (to be confirmed) a session was revoked | Jana (new agent) + Eero, Bastian reviews | **Lean:** turn on asymmetric signing keys (owner dashboard step; revoke the legacy HS256 secret afterwards). Use `getClaims` on every route, with an exact check of `iss` = `https://<ref>.supabase.co/auth/v1`, `aud` = `authenticated`, `exp`, `alg` not `none` and not `HS256`, and a known `kid`. Add `getUser` on Approve and job start. The JWT `role` claim (`authenticated`) is **not** the app role. Confirm from the docs whether `getUser` catches a revoked session |
| **Q3** | **Reading the role through RLS with the user's own token** | Jana + Eero | **Lean:** per request, `createClient(URL, PUBLISHABLE_KEY, { global: { headers: { Authorization: "Bearer <token>" } }, auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } })`, then `.from("profiles").select("role").eq("id", claims.sub).single()`; no row or an error → 403. The alternative is a **Custom Access Token hook** that puts `app_role` in the JWT: no DB call, but a role change waits for the next token refresh. Possible hybrid: the hook claim for UI hints, a **DB read for every authorization**. Pick the Supabase region close to Netlify `cmh` (e.g. `us-east-1`; verify) |
| **Q4** | **Preventing role escalation** | Jana + Bastian | **Lean: defence in depth.** (1) No `insert`/`update`/`delete` policies for `authenticated` and `anon`; `revoke insert, update, delete on public.profiles from anon, authenticated`. (2) A `before update` trigger that raises an error when `role` changes, unless the change comes from the dashboard role (confirm the role name used by the SQL editor; possibly `postgres`). (3) The sign-up trigger `handle_new_user()` is `security definer`, `set search_path = ''`, always inserts `'user'` and **never** reads `raw_user_meta_data`. (4) Never authorize on `user_metadata`. (5) A tested example proves each rule (§3.2 Mira) |
| **Q5** | **Step-up re-auth on Approve, including for Google users** (no password to re-type) | Bastian + Eero (Wren for UX) | (a) **Supabase TOTP MFA**: super_admin must have `aal2` on every console request, and Approve needs a **fresh** TOTP verification (an `amr` entry `totp` no more than 5 min old, checked on the server). It works for password and Google users alike. (b) Keep the v1 scrypt step-up password (`CONSOLE_PASSWORD_HASH`) for Approve only. (c) A fresh login (Google may sign in silently, so this is weak). **Lean: (a)**, fallback (b). Confirm TOTP is available on the chosen plan |
| **Q6** | **CSRF once a Bearer token replaces cookies** | Bastian | With `Authorization: Bearer`, a cross-site page can't attach the token, so the CSRF token can go. **Lean:** keep `Sec-Fetch-Site: same-origin` and the `Origin == URL` check as defence in depth. If Q1 picks (C) cookies, keep the full v1 CSRF scheme |
| **Q7** | **CSP and network** | Nell + Bastian | **Lean:** `connect-src 'self' https://<ref>.supabase.co` (the exact host, never `*.supabase.co`). The Google and Supabase `/authorize` steps are **top-level navigations**, which `connect-src` doesn't cover, so no Google host is needed in `connect-src`. Confirm, along with `form-action` (we use `fetch`, not form posts). Don't show Google avatars (PII minimisation), so `img-src` is unchanged. The guards' outbound-host allow-list pins the same host. `netlify.toml` and `tests/guards/**` are deny-listed (human commits) |
| **Q8** | **PKCE and redirect URLs** | Jana + Nell + Bastian | `flowType: "pkce"`. Callback `/auth/callback` (exchange the code, then go to a **same-origin, relative** `next` only; no open redirect). Supabase URL configuration: Site URL = production; additional redirect URLs are **exact paths** (`/auth/callback`, `/auth/reset-password`, `/auth/confirm`), with no wildcards in production. Decide on `localhost` for dev. Google Cloud OAuth client (Web): authorized redirect URI = `https://<ref>.supabase.co/auth/v1/callback`. The Google client secret lives **only in the Supabase dashboard**, never in our app. Netlify SPA rewrites for `/login`, `/signup`, `/auth/*` |
| **Q9** | **Password reset and email confirmation** | Jana + Wren + Dawn | `resetPasswordForEmail(email, { redirectTo: <site>/auth/reset-password })`, the `PASSWORD_RECOVERY` event, then `updateUser({ password })`. Every response is the same, whether or not the account exists ("If an account exists for that email, we sent a link"). Email confirmation **on**. Email templates use the PKCE or `token_hash` link style (confirm which in the docs). Minimum password length and strength settings, and whether leaked-password protection is on the chosen plan |
| **Q10** | **Auth emails actually reach clients** | Jana + Nell | The default Supabase sender is believed to send **only to the project's team members**, at a very low hourly limit. Client confirm and reset emails would then **not arrive** without **custom SMTP** (a provider configured in the Supabase dashboard; its key stays there). Verify, and flag the cost and setup as an owner question |
| **Q11** | **Rate limits and brute force** | Bastian + Jana | Sign-in goes from the browser **straight to Supabase**, so our IP lockout and `config.rateLimit` no longer protect the password. Document Supabase Auth's built-in limits (dashboard → Auth → Rate Limits) and the CAPTCHA option (Turnstile or hCaptcha; WCAG 3.3.8 cost, so v1 had none). Keep `config.rateLimit` on every console function. **Lean:** no CAPTCHA at launch, TOTP for super_admin, revisit on abuse |
| **Q12** | **Sessions: lifetime, idle and logout** | Jana + Bastian | v1 had 30 min idle and 8 h absolute. Supabase: the JWT expiry is configurable (default 1 h; lean 10–15 min for the console); refresh-token rotation; time-boxed and inactivity timeouts may be **paid-plan** features (verify). **Lean:** the server enforces an 8 h absolute limit from the sign-in `amr` timestamp in the claims, plus `signOut({ scope: "global" })` on logout |
| **Q13** | **PII and who registers** | Bastian + Dawn + Wren | Registered users' emails, and Google name, photo and identity, now live in Supabase, a new processor. That changes the privacy notice, deletion requests (only the owner can delete auth users, in the dashboard; no secret key) and cost (MAU, SMTP). **Today no feature needs a client login.** **Lean:** build sign-up as the owner asked, but launch with Supabase **"Allow new users to sign up" off** until a logged-in client feature exists. That is an owner choice (§4 Q3). The PII rule in §1.3 covers clients and the owner |
| **Q14** | **"Every Netlify Function checks the token"** | Eero + Quinn | Taken literally, it would lock `/api/forecast` (the public planner) and the background and scheduled functions (which get no user token). **Lean:** every `/api/console/*` function and every future authenticated function checks token and role on every request. `forecast` stays public. `agent-job-background` keeps `JOB_INVOKE_SECRET` and runs only jobs whose `actorId` was role-checked at start (no bearer token stored in Blobs). `console-reaper` is scheduled. Owner confirms (§4 Q6) |
| **Q15** | **Proposal-editable code near credentials** | Bastian | The login, sign-up, callback and reset pages are where passwords and auth codes are typed or handled. If a console proposal could edit them, it could phish the owner (the M-1/M-2 class). **Lean:** deny-list `src/auth/**` (the Supabase client, the role gate), the auth pages, the Supabase config file (URL and publishable key; a changed URL sends passwords to another project, like `payment-links.ts`), and `supabase/**` (migrations and policies). Secret patterns `sb_secret_` and the legacy `service_role` JWT go in `guard:dist` and `guard:src` |
| **Q16** | **Installed PWA plus Google OAuth** | Kit | In an **iOS Home Screen app**, the OAuth redirect may finish in Safari, which has separate storage, instead of the installed app. The service worker must never cache `/auth/*` URLs that carry `code` or `token_hash`, and must never touch cross-origin Supabase or Google calls. Report what works on iOS and Android, and the fallback (e.g. email and password in the installed app) |
| **Q17** | **Where the URL and publishable key live in the browser** | Eero + Nell | (a) `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` in the Netlify UI: not secret, but invisible in the repo, and the guards can't pin them. (b) **A deny-listed `src/content/supabase-config.ts`**, reviewed like `payment-links.ts`, with the guard pinning the host. **Lean: (b).** Functions read `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` from env (not secret, but Functions-scoped for consistency), and the guard checks they match (b) |
| **Q18** | **Cutover** | Eero + Quinn | Retire the v1 gate only after v2 passes QA and security, in the same human commit that turns on the new gate. Never run both gates half-on. Retire Blobs keys `auth/sessions/*` and `auth/lockout/*`. `audit/*` records gain `actorId` (a UUID, never an email) |

---

## 3. Waves

| Wave | Parallel tasks (one message) | Why this order |
|---|---|---|
| **A** Discovery and team | Mira ‖ Eero ‖ Bastian ‖ Nell ‖ Wren ‖ Dawn ‖ Quinn (report) ‖ Kit (report) ‖ Tess (report) | Disjoint files (§3.2). The §1.3 draft and the §2 questions are the shared baseline, so nobody waits |
| **B1** Reconcile | Conrad (orchestrator, run as a subagent) alone | Needs every Wave A report. It writes the rulings and the v2 build plan |
| **B2** Apply rulings | Eero ‖ Mira ‖ Bastian ‖ Wren (each only if a ruling touches their files; Eero always, for D-009) | Needs B1's rulings |
| **C** Verify | Mira (team validator) ‖ Tess (examples + app gate + scope check) ‖ Bastian (docs review) | Independent checks of the same tree. Failures go back to the file owner, then C runs again |
| **Push** | Main session: one commit, fast-forward push to `main` | One push = one production deploy (D-005) |

### 3.1 Shared preamble (paste at the top of every prompt)

```
You are working on PhotobookingTeam in /home/user/DB-AI-agent-team. v1 is live on main. This task is DOCS AND TEAM ONLY for a planned feature: Supabase Auth (email+password, Continue with Google, a profiles table with a role column under RLS, super_admin-only Agent Console). Nothing is built now.
1. Read your own knowledge/<your-agent-name>/ folder first (docs/ and examples/) and prefer it over memory. Then read CLAUDE.md, docs/decisions.md (wins over everything), and docs/plans/supabase-auth-plan.md §1 (the D-009 draft), §2 (design questions) and §3.2–3.4 (file ownership for your wave).
2. NO APP CODE. Don't create or edit anything under src/, netlify/, tests/, public/, supabase/, or index.html, netlify.toml, package.json, package-lock.json, vite/vitest/playwright/tsconfig configs, .env*. Edit ONLY the files assigned to you for this wave in plan §3. If something else needs changing, put it under "Needs from others"; don't do it.
3. No git (no commit, push or branch). No deploys. No accounts: don't create Supabase, Google Cloud or Netlify projects, don't run SQL against any real database, and don't call the Supabase MCP tools. Don't install external agent skills (e.g. `npx skills add ...`).
4. No secrets, real keys, real project refs, real emails or client data anywhere. Placeholders only: https://<project-ref>.supabase.co, sb_publishable_EXAMPLE, owner@example.com, "Test Client". Never write a string shaped like a Supabase secret key or a service_role JWT.
5. Every fact about Supabase, supabase-js, Google sign-in, Postgres RLS or Netlify comes from an official page, cited with URL and read date (supabase.com/docs: many guides also serve a ".md" version of the page; supabase.com/pricing; developers.google.com/identity; postgresql.org/docs; docs.netlify.com). If a page can't be reached, write "*Unverified: <url> not reachable from this session*". Never invent a limit, price or API. Proxy help: /root/.ccr/README.md.
6. Label every rule about the new system **"Planned (D-009, not built)"** so no agent mistakes it for v1 behaviour. Don't delete v1 descriptions: the v1 console password gate runs until v2 ships.
7. Keep `cd knowledge && npm run examples` passing (run it before and after; report both counts).
8. Answer every plan §2 question that names you, with one recommendation and its reason. If you disagree with my "lean", say so and why.
9. End with a Handoff Report in the CLAUDE.md format, with real check results.
```

### 3.2 Wave A: prompts and file ownership (all in one message)

No file appears in two rows. "Report only" agents edit nothing.

| Agent | Owns (create or edit) | Must not touch |
|---|---|---|
| **Mira** `meta-agent` | `.claude/agents/supabase-auth-engineer.md` (new) · `.claude/agents/orchestrator.md` · the `skills:` frontmatter of the `.claude/agents/*.md` files that gain a new skill · `.claude/skills/{supabase-auth,supabase-rls-profiles,google-oauth-signin}/SKILL.md` (new) · `.claude/skills/{team-orchestration,agent-skill-authoring,llm-cost-control}/SKILL.md` · `knowledge/supabase-auth-engineer/**` (new) · `knowledge/package.json`, `knowledge/package-lock.json` · `knowledge/README.md` · `knowledge/meta-agent/**` · `knowledge/orchestrator/docs/team-routing-and-decisions.md` · `docs/agent-brains.md` · `docs/expert-roster.md` · `CLAUDE.md` (team table and counts only) | Bastian's, Eero's and Nell's files below |
| **Eero** `software-architect` | `docs/adr/009-supabase-auth.md` (new) · `.claude/skills/system-architecture/SKILL.md` · `knowledge/software-architect/docs/` (one new note) | `docs/decisions.md` (Wave B2), `docs/api.md` (changes at build time), `docs/adr/008-*` (Wave B2) |
| **Bastian** `security-expert` | `docs/threat-model-auth-v2.md` (new) · `docs/04-agent-console-and-security.md` · `.claude/skills/{web-app-security,llm-agent-security,privacy-pii}/SKILL.md` · `knowledge/security-expert/docs/` (one new note) | `docs/runbook.md` (changes at build time), `docs/security-review-v1.md` (historical) |
| **Nell** `netlify-engineer` | `docs/03-architecture-netlify.md` · `.claude/skills/netlify-config-deploy/SKILL.md` · `knowledge/netlify-engineer/docs/` (one new note) | `netlify.toml`, `.env.example` (build time) |
| **Wren** `ux-designer-apple-hig` | `docs/plans/v2-auth-acceptance-criteria.md` (new) | — |
| **Dawn** `photography-domain-expert` | report only | `src/content/**` |
| **Quinn** `agent-console-engineer` | report only | — |
| **Kit** `mobile-pwa-expert` | report only | — |
| **Tess** `qa-engineer` | report only | — |

#### A1 · Mira (meta-agent)

```
<preamble>
Task: add the supabase-auth-engineer agent "the same way as before" (follow knowledge/meta-agent/examples/01-good-agent-file.md and 02-good-skill-file.md and the agent-skill-authoring skill), and wire it into the team. Owner goal and context: plan §1–§2.

1. .claude/agents/supabase-auth-engineer.md: name supabase-auth-engineer; a human first name, unique on the team (suggestion: "Jana"; your call); model opus and effort high (auth mistakes mean account takeover; agent-brains.md rule: opus where mistakes are costly); a color shared with a related role; least-privilege tools (Read, Glob, Grep, Bash, Write, Edit; NO Agent tool); a description that routes "Supabase Auth, supabase-js auth calls, Google sign-in, profiles/RLS/roles, token verification in Netlify Functions". Body starts with ## Personality, then ## Before you answer (knowledge/supabase-auth-engineer/ first; docs/decisions.md wins), Mission, Responsibilities, Rules (publishable key only, never the secret or service_role key; never authorize on user_metadata; booking data never in Supabase; deny-listed files are human commits; Handoff Report), Output.
2. Three new skills in .claude/skills/<name>/SKILL.md (user-invocable: false, under 500 lines, sources linked, everything labelled "Planned (D-009, not built)"):
   - supabase-auth (S28): clients and keys, sign up / log in / log out / reset, PKCE and redirect URLs, sessions and token storage, getClaims vs getUser, JWKS and claims, email confirmation, SMTP, rate limits, MFA (TOTP).
   - supabase-rls-profiles (S29): the profiles table, RLS policies, column privileges, the role-guard trigger, the security-definer sign-up trigger (search_path = ''), the first-super_admin owner step, reading the role with the user's token.
   - google-oauth-signin (S30): signInWithOAuth provider google, Google Cloud OAuth client and consent screen, the authorized redirect URI, scopes (openid email profile), the branding rules for the "Continue with Google" button, installed-PWA caveats.
   Owner of all three: supabase-auth-engineer. Don't edit web-app-security, llm-agent-security or privacy-pii (Bastian), system-architecture (Eero) or netlify-config-deploy (Nell) this wave.
3. Who preloads the new skills (● in the matrix). Suggested; decide and justify: SEC ● all three; CON ● supabase-auth; FE ● supabase-auth + google-oauth-signin; QA ● supabase-auth + supabase-rls-profiles; ARCH ● supabase-auth + supabase-rls-profiles; NET, WREN, PWA ○. The new agent's ● list: S3, S4, S5, S7, S15, S16, S17, S21 (adjust with reasons). Update the skills: frontmatter of each agent that gains a ● (frontmatter only).
4. knowledge/supabase-auth-engineer/docs/: at least 6 notes, each with source URLs and read date: (a) Auth overview + API keys (publishable vs secret, legacy anon/service_role); (b) supabase-js auth API (createClient options incl. flowType/storage/persistSession, signUp, signInWithPassword, signInWithOAuth, signOut scopes, resetPasswordForEmail, updateUser, getSession vs getUser vs getClaims, onAuthStateChange events); (c) JWT signing keys, JWKS, claims (iss, aud, sub, role, aal, amr, session_id), expiry; (d) RLS + profiles (supabase "managing user data", RLS guide, postgresql.org CREATE POLICY and GRANT column privileges, security definer + search_path); (e) Google sign-in (Supabase Google guide, Google OAuth web-server and consent-screen docs, Google sign-in branding guidelines); (f) PKCE, redirect URLs, password reset, email confirmation, custom SMTP, rate limits, MFA TOTP, session timeouts and which features need a paid plan (supabase.com/pricing). Answer plan §2 Q2, Q3, Q4, Q8, Q9, Q10, Q12 from these notes.
5. knowledge/supabase-auth-engineer/examples/: exactly 2–3 runnable examples (the validator allows 2–3; fixtures/ is extra), offline, no real Supabase:
   - 01-verify-access-token.mjs: make an ES256 key pair with WebCrypto, serve a JWKS through a mocked fetch, sign Supabase-shaped tokens, and verify them. It must reject: expired, wrong iss, wrong aud, alg none, HS256 with the public key, unknown kid, tampered payload, missing "Bearer ". It must show that the JWT "role" claim is not the app role. If you use @supabase/supabase-js getClaims with a mocked fetch, pin it exactly.
   - 02-profiles-rls.mjs: run the real profiles SQL (table, RLS, policies, revokes, both triggers, plus an auth.uid() stub as Supabase defines it) in an embedded Postgres (e.g. @electric-sql/pglite, pinned exactly) as role "authenticated". Prove: a user reads only their own row; can't read others; can't update role (column privilege AND trigger, tested separately); can't insert or delete; sign-up with raw_user_meta_data {"role":"super_admin"} still gets "user"; the owner (dashboard role) can set super_admin. Include a negative control: with RLS disabled, the "reads others" assertion must fail, so we know the test bites. If the embedded Postgres can't model roles, say so in the report and fall back to a SQL lint; never claim more than you proved.
   - 03-redirects-and-pkce.mjs: the S256 code challenge (RFC 7636 test vector), an exact-match redirect allow-list, a `next` parameter that accepts only same-origin relative paths (reject //evil, https://evil, /\evil, encoded variants), and the super_admin gate decision table (no token / bad token / role user / role super_admin / no profile row → 401/401/403/200/403).
   New deps: exact pins in knowledge/package.json, each published at least 14 days ago (check with `npm view <pkg> time`), and update the lockfile. Say which you added and why.
6. Team wiring: .claude/agents/orchestrator.md (add supabase-auth-engineer to Agent(...) and "13" → "14 specialists" wherever counted); the team-orchestration routing table (a "Supabase Auth, login, Google sign-in, roles, RLS, token checks" row); agent-skill-authoring ("15 agents"); llm-cost-control (add the new agent to the opus list); knowledge/orchestrator/docs/team-routing-and-decisions.md (routing row, D-009 as "planned"); knowledge/meta-agent/examples/03-validate-team.py (add a short column name, e.g. AUTH → supabase-auth-engineer); knowledge/README.md (table row); docs/agent-brains.md (row: name, opus, why, personality, knowledge folder; totals 6 opus · 8 sonnet · 1 haiku, 15 agents); docs/expert-roster.md (§1 add the agent to "Added because this app really needs them" with the reason "D-009"; §2.0 S28–S30; §2.1 a new AUTH column and three rows; §2.2 definitions; §3 quick view; §5 status: 15 agents, 30 skills); CLAUDE.md (team table row, "14 subagents" → 15, "27 shared skills" → 30). Don't add a D-009 bullet to CLAUDE.md yet (Wave B2).
7. Run: python3 knowledge/meta-agent/examples/03-validate-team.py (must print "Team is consistent") and cd knowledge && npm run examples (report the before and after counts).
Deny-listed/human-only files you edit: CLAUDE.md. Name it in Changed files.
```

#### A2 · Eero (software-architect)

```
<preamble>
Task: write docs/adr/009-supabase-auth.md (Context, Decision, Consequences, Alternatives, Follow-ups, the same style as ADR-007 and ADR-008) and update .claude/skills/system-architecture/SKILL.md (system map, module table, decision list with D-009 marked "planned"). Optionally add one sourced note to knowledge/software-architect/docs/.
Read first: netlify/functions/_lib/{auth,csrf}.ts, src/console/** (skim), docs/api.md §4 and §7, docs/adr/008-build-as-gate.md (decision 0 table, decision 8, residual risk 1), docs/03-architecture-netlify.md §2.
The ADR must:
- State the D-001 and D-002 amendments and the key rule (publishable key only) as in plan §1.3, and why D-009 (D-008 reserved for ADR-008's sign-off, plan §1.2).
- Rule on Q1 (token custody, with Bastian's view expected separately: give your recommendation and say which threat it answers), Q2, Q3, Q14, Q17 and Q18.
- Give a planned contract (labelled "contract 2.0.0, planned"): the auth guard order for every /api/console/* route (same-origin → Bearer present → token verified → role read → aal/step-up where needed → handler); error codes (401 unauthorized, 403 forbidden/role_required, 403 step_up_required); the removed routes (console-login, console-logout) and any new one (e.g. GET /api/console/me → { userId, role, aal }); the Approve body change; Blobs keys retired and audit records gaining actorId (UUID, never an email); env names (SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY; which v1 vars are retired); browser routes (/login, /signup, /auth/callback, /auth/confirm, /auth/reset-password, /account) and which are deny-listed.
- Give the module boundaries: where the Supabase client and the role gate live (e.g. src/auth/** browser, netlify/functions/_lib/supabase-auth.ts server), supabase/migrations/** for the SQL, and which of them are deny-listed (coordinate with Q15; Bastian owns the deny list wording).
- Say what changes in ADR-008 (decision 0 console row, residual risk 1, new guard pins). Don't edit ADR-008 now; list the exact amendment text in your report for Wave B2.
- List the owner steps (Supabase project and region, asymmetric signing keys, URL configuration, Google provider, SMTP, sign-ups toggle, first super_admin SQL, TOTP enrolment).
Also return, in your report, the final D-009 row and section text (based on plan §1.3) for Wave B2.
```

#### A3 · Bastian (security-expert)

```
<preamble>
Task: the threat model for Supabase Auth and the security-doc updates. Files you own this wave: docs/threat-model-auth-v2.md (new), docs/04-agent-console-and-security.md (add a "Planned (D-009)" subsection after §5.3; keep §5.3 as the v1 truth), .claude/skills/web-app-security/SKILL.md, .claude/skills/llm-agent-security/SKILL.md (planned deny-list additions marked "v2, planned": enforcement only when _lib/paths.ts changes), .claude/skills/privacy-pii/SKILL.md (where account data lives; the amended rule from plan §1.3), and one new sourced note in knowledge/security-expert/docs/. Mira edits the new supabase-* skills; don't touch them.
Read first: docs/security-review-v1.md (top two sections), docs/adr/008-build-as-gate.md (decisions 0, 8, 9; residual risk 1), netlify/functions/_lib/{auth,csrf,paths}.ts.
The threat model (STRIDE or the OWASP ASVS V2/V3/V4 headings) covers at least: stolen access or refresh tokens (XSS, proposal-editable code on the same origin, the M-1 residual); role escalation (RLS gaps, user_metadata, an UPDATE policy, a trigger bypass); token forgery or confusion (alg, iss, aud, kid, HS256 vs JWKS); open redirects in callback/next; OAuth login CSRF and PKCE; account enumeration (sign-up, reset); brute force now that sign-in bypasses our functions; phishing through a proposal that edits the login, callback or reset pages, or the Supabase URL; the publishable key's actual power (what anon and authenticated can do via the Data API beyond profiles; expose nothing else); the secret key leaking into the build or dist; Supabase or Google outage and project pausing (the owner locked out of the console); account deletion and data-subject requests; logs.
Rule on Q1 (with Eero), Q4, Q5, Q6, Q7, Q11, Q12, Q13 and Q15, with one recommendation each. Give the exact new deny-list entries, the secret patterns and the host pins the guards must gain (for the v2 build plan; don't edit paths.ts or tests/guards). Say which v1 controls (S-1…S-8) stay, change or go.
```

#### A4 · Nell (netlify-engineer)

```
<preamble>
Task: the Netlify side of Supabase Auth, as docs only. Files you own this wave: docs/03-architecture-netlify.md (§2 diagram: add the browser → Supabase Auth and functions → Supabase JWKS/REST arrows; §5 env table; §6 a "planned v2" note under the netlify.toml starter, all labelled "Planned (D-009, not built)"), .claude/skills/netlify-config-deploy/SKILL.md, and one new sourced note in knowledge/netlify-engineer/docs/. Don't edit netlify.toml or .env.example.
Answer Q7, Q8 (the Netlify part), Q10 (only whether this touches Netlify; it shouldn't) and Q17 (the Netlify part), and report:
- the env var names and scopes for SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY (not secret, but Functions-scoped), which v1 vars are retired at cutover (CONSOLE_PASSWORD_HASH; SESSION_SECRET only if nothing else derives from it), and confirm that no Supabase secret key is ever set in Netlify;
- the exact planned CSP string (connect-src adds only https://<project-ref>.supabase.co) and why no Google host is needed (top-level navigation), with sources;
- the SPA rewrites to add for /login, /signup, /account and /auth/* (no "force"), and the headers for /auth/* (no-store, noindex);
- the Supabase URL-configuration values the owner sets (Site URL, additional redirect URLs as exact paths) for the Netlify production URL, and whether Deploy Previews or branch deploys need entries (D-004 says no previews);
- the Free-plan impact (function invocations and outbound calls; no new Netlify feature).
If anything needs judgment beyond your knowledge folder, say so and hand it back to the orchestrator.
```

#### A5 · Wren (ux-designer-apple-hig)

```
<preamble>
Task: write docs/plans/v2-auth-acceptance-criteria.md: the auth flows and their acceptance criteria, for Piper (build) and Tess (tests) later. Planned, not built.
Cover: sign up (email, password, confirm-your-email state, resend); log in (email+password; Continue with Google per Google's branding guidelines); log out; forgot password → email → /auth/reset-password → new password → signed in; the OAuth callback (loading, error, cancelled); a non-super_admin who opens /console (a clear "This area is for the studio owner" state, no hint about roles or how to gain them); the super_admin TOTP enrolment and the Approve step-up (Q5 lean (a); also cover fallback (b)); offline (auth needs a connection); the installed PWA (coordinate with Q16: describe the fallback text if Google sign-in can't return to the app).
Accessibility per WCAG 2.2 AA: 3.3.8 Accessible Authentication (paste and password managers allowed, autocomplete="email" / "current-password" / "new-password" / "one-time-code", no CAPTCHA), 3.3.7 Redundant Entry, error messages tied to fields, focus order, 44 px targets, VoiceOver and TalkBack checks, generic non-enumerating messages (Q9). Answer Q9 (UX part) and Q13 (UX part: what a client gains from an account today; should the public site even show "Sign up"?).
Use placeholders for copy; Dawn writes the words separately (paste-ready slots like {copy.auth.resetSent}).
```

#### A6 · Dawn (photography-domain-expert)

```
<preamble>
Task (report only): client-facing auth wording for Daniella's brand, at about a grade-8 reading level, Spanish-ready. Give a copy table with keys (e.g. auth.signUp.title, auth.login.google, auth.resetSent, auth.confirmEmail, auth.notOwner, auth.offline, auth.errors.*), plus short bodies for the Supabase email templates (confirm sign-up, reset password) and the privacy-notice additions (what account data is kept and where, how to delete an account; flag it for professional review, not legal advice).
Answer Q13 from the business side: does a client gain anything from an account today (bookings stay request-based in Netlify Forms, D-002/D-003)? Recommend sign-ups on or off at launch, and say why.
Never say "Booked" or "Confirmed" about a session. Never promise anything D-007 doesn't allow.
```

#### A7 · Quinn (agent-console-engineer)

```
<preamble>
Task (report only, don't edit code): the impact of D-009 on the Agent Console as built in v1. Read netlify/functions/_lib/{auth,csrf,blobs,jobs,proposals}.ts, netlify/functions/console-*.mts, agent-job-background.mts, src/console/**, tests/functions/** (skim), docs/api.md §4.
Report: (1) every file, function and test that changes or is retired when the Supabase gate replaces the password gate (a table: file → change → deny-listed yes/no); (2) the guard order per route and where chat (SSE, 60 s) checks the token (once at start? the token may expire mid-stream); (3) jobs: how the background function knows the actor without storing a bearer token (Q14), and what happens if the role is revoked mid-job; (4) Approve: the new step-up (Q5) and its order relative to the 60 s lock and the policy re-run; (5) the Blobs keys retired or changed and the audit record's actorId; (6) your answers to Q14 and Q18, and your view on Q1 from the console side (what the console UI must do with the token, and the console.html prerequisite); (7) a test inventory for the build (mock JWKS, mocked Supabase REST, role matrix per route).
```

#### A8 · Kit (mobile-pwa-expert)

```
<preamble>
Task (report only): answer Q16. With sources: how OAuth redirects behave in an installed PWA on iOS (Home Screen, standalone) and Android (Chrome WebAPK); whether the session ends up in the app or the browser; the service-worker rules needed (bypass /auth/* and any URL with code or token_hash; never cache cross-origin Supabase or Google requests; navigation preload or shell behaviour for /auth/callback); and the recommended fallback and copy slot (for Wren and Dawn). Say exactly which src/sw.ts changes the build needs (deny-listed; human commit later).
```

#### A9 · Tess (qa-engineer)

```
<preamble>
Task (report only): the test strategy for the v2 auth build, with no real Supabase or Google in any test. Cover: unit (the token verifier with a local ES256 JWKS; the redirect/next validator; the role gate matrix); function tests (each /api/console/* route × {no token, bad token, expired, role user, role super_admin, no profile row, aal1 vs aal2, stale step-up}); RLS tests (embedded Postgres or a migration lint; say which you trust and why); Playwright on iPhone 13 and Pixel 7 with the Supabase host routed to mocks (sign up, log in, Google button hand-off to a mocked /authorize, reset, non-owner /console state), axe 0 on every new page; the guard additions (sb_secret_ and service_role patterns in guard:src and guard:dist, the Supabase host in the outbound allow-list, the new deny-list entries, the CSP connect-src check in the E2E helper). Also run `cd knowledge && npm run examples` now and report the baseline count.
```

### 3.3 Wave B1: reconcile and write the build plan (Conrad alone)

Run `orchestrator` as a subagent with this prompt, and paste **all nine Wave A Handoff Reports** under it:

```
<preamble>
You are Conrad. Wave A of docs/plans/supabase-auth-plan.md is done; the nine Handoff Reports are pasted below.
1. Merge: list every conflict (names, routes, env vars, deny entries, Q1–Q18 answers) and rule on each in a new "§5 Rulings (Wave B1)" section of docs/plans/supabase-auth-plan.md. Anything that's an owner choice goes to §4, not a ruling.
2. Write docs/plans/v2-auth-build-plan.md in the v1 build plan format (docs/plans/v1-build-plan.md): goal, decision check, waves at a glance (including the human-commit steps for deny-listed files), shared preamble, pinned contracts (V2-C1 the auth guard and error codes; V2-C2 the profiles SQL; V2-C3 env names; V2-C4 browser routes and redirect URLs; V2-C5 CSP and outbound hosts; V2-C6 deny-list additions and secret patterns), tasks and file ownership per wave (supabase-auth-engineer, agent-console-engineer, frontend-engineer, netlify-engineer, mobile-pwa-expert, qa-engineer, security-expert, plus the owner's dashboard steps), tests, the cutover (Q18), the runbook updates at build time, and the definition of done for when it's built.
3. Update docs/README.md: the index rows (ADR-009, threat model, v2 plan, v2 acceptance criteria), Key decisions (D-009 planned), and open questions.
4. Return the list of B2 follow-ups (owner → exact change → why).
Edit only those three files.
```

### 3.4 Wave B2: apply the rulings (parallel; one message)

| Agent | Owns | Task |
|---|---|---|
| **Eero** | `docs/decisions.md` · `docs/adr/009-supabase-auth.md` · `docs/adr/008-build-as-gate.md` | Add the D-009 row and section (final text = plan §1.3 + the §5 rulings), and say in it why D-008 is skipped. Bring ADR-009 in line with the rulings. Add **one** "Related: ADR-009 / D-009" amendment-log line to ADR-008, with the decision 0 console-row note. Don't change ADR-008's status. `docs/decisions.md` is deny-listed for console proposals; this is a human-reviewed dev-session commit, so name it |
| **Mira** | `CLAUDE.md` + her Wave A files | Add the D-009 bullet to "Fixed decisions" (marked planned, not built). Apply any rulings that touch the new agent, the new skills, the roster or the brains |
| **Bastian** | his Wave A files | Apply the rulings that touch them |
| **Wren** | `docs/plans/v2-auth-acceptance-criteria.md` | Apply the rulings, and paste Dawn's copy keys into the slots |

Each prompt: `<preamble>` + "Apply these rulings from docs/plans/supabase-auth-plan.md §5: <paste the ones for this agent>. Edit only <files>." Skip an agent whose list is empty (Eero always runs).

### 3.5 Wave C: verify (parallel; one message)

| Agent | Task (read-only unless it's their own file) | Pass criteria |
|---|---|---|
| **Mira** (read-only; she has no shell, see §5 R-17) | Review the team files: every `skills:` entry exists, only the orchestrator has `Agent(...)` and it lists all 14 specialists, every new note has a source link, no stale counts ("13 specialists", "14 agents", "27 skills") | A list of findings, or "none" |
| **Tess** (added to Wave C, R-17) | Also runs `python3 knowledge/meta-agent/examples/03-validate-team.py` | "Team is consistent", 15 agents, 30 skills |
| **Tess** | `cd knowledge && npm ci && npm run examples`; repo `npm ci && npm run build && npm test`; `git diff --name-only <base>` shows only `docs/`, `.claude/`, `knowledge/` and `CLAUDE.md`; grep the diff for `sb_secret_`, `service_role`, `eyJ` (JWT-looking strings) and real-looking project refs | All examples pass (baseline + new); build green; tests green with v1 counts unchanged; scope clean; no secret shapes → **GO / NO-GO** |
| **Bastian** | Review every changed file. Facts are sourced; every "planned" label is present; D-009 is consistent across decisions, ADR-009, the skills, docs/04, the threat model and the v2 plan; the new agent has least-privilege tools and keeps the rules (publishable key only, the user_metadata rule, Handoff via the orchestrator); no secrets or real identifiers; deny-list additions are complete | **APPROVE / APPROVE WITH NOTES / BLOCK** |

On a failure: the file owner fixes, then Wave C runs again (only the failed checks, plus Bastian if a doc changed).

### 3.6 Push (main session)

The owner asked for a push to `main`. One commit on the current branch (`claude/keen-mayer-0yzqh8`), for example *"Plan Supabase Auth (D-009): supabase-auth-engineer agent, skills, knowledge, ADR-009, threat model, v2 build plan"*, with the attribution lines. Then a **fast-forward** push to `main` (`git push origin HEAD:main`). **Never force.** If `main` moved, rebase and re-run Wave C's Tess checks. One push = one production deploy (D-005). The deployed console then lists the new agent. The console stays as configured (budget unchanged).

---

## 4. Definition of done (this docs-and-team change) and owner questions

### 4.1 Definition of done

- [ ] `.claude/agents/supabase-auth-engineer.md` exists: body starts with `## Personality`, `## Before you answer` → `knowledge/supabase-auth-engineer/`, no `Agent` tool, model and why recorded in `docs/agent-brains.md`
- [ ] Three new skills (S28–S30); the roster matrix, quick view and `skills:` lists agree; the orchestrator's `Agent(...)` list and routing table include the new agent; `CLAUDE.md` table and counts updated (15 agents, 30 skills)
- [ ] `knowledge/supabase-auth-engineer/docs/` ≥ 6 notes, each with official source URLs and read dates; `examples/` holds 2–3 runnable, offline examples, including the RLS escalation tests with a negative control
- [ ] `03-validate-team.py`: consistent · `npm run examples`: all pass (baseline + new)
- [ ] `docs/decisions.md` has **D-009** (D-008 reserved, reason stated); `docs/adr/009-supabase-auth.md`; ADR-008 cross-reference line
- [ ] Security docs: `docs/threat-model-auth-v2.md`, `docs/04` planned subsection, the `web-app-security`, `llm-agent-security` and `privacy-pii` skills, all labelled planned
- [ ] `docs/03` and the `netlify-config-deploy` skill (env names, CSP, redirects) updated as planned
- [ ] `docs/plans/v2-auth-build-plan.md` + `docs/plans/v2-auth-acceptance-criteria.md`; `docs/README.md` index, decisions and questions updated
- [ ] **No app files changed**, with one approved exception: `tests/functions/agents.test.ts` now expects 15 agents instead of 14 (R-16). App `build` and `test` still green; no secret-shaped strings; no Supabase or Google project created
- [ ] QA **GO** · Security **APPROVE** (or WITH NOTES) on the docs
- [ ] One commit, fast-forward push to `main`; the owner report lists the open questions below

### 4.2 Open questions for the owner (to answer before the build)

1. **Confirm D-009** as recorded in `docs/decisions.md` (recorded 2026-12-01 as accepted at your request, with the open items listed there), with **D-008 reserved** for your sign-off on ADR-008? ADR-009 stays Proposed until you confirm.
2. **Supabase plan:** Free or Pro? Wave A verifies the details. My understanding to check: Free projects **pause after about a week of inactivity**, which would lock you out of the console until you un-pause; Pro costs about $25/month and adds backups and some session controls.
3. **Who registers?** No client feature needs an account today. Launch with sign-ups **off** (owner only) or **on** for clients? On means client emails (and Google names and photos) live in Supabase: a privacy-notice update, deletion requests handled in the Supabase dashboard, and more monthly users.
4. **Auth emails:** the default Supabase sender likely reaches only your team's addresses at a few emails per hour. Clients' confirm and reset emails need a **custom SMTP** provider (set up in Supabase; may cost money). Which provider, and which sender address?
5. **Step-up on Approve:** an authenticator app (TOTP) for your account (recommended; it works with Google sign-in too), or keep the current console password just for Approve?
6. **"Every Netlify Function checks the token":** may the public forecast and the booking form stay open to everyone (recommended), with the background job runner keeping its server secret?
7. **Google sign-in setup:** a Google Cloud project in your name; the consent-screen app name, logo and support email. Google's screen will show `<ref>.supabase.co` unless you buy Supabase's custom-domain add-on. Is that OK?
8. **Region:** a Supabase project in US East (close to Netlify's Ohio functions)?
9. **Cutover:** remove the v1 console password only after v2 passes QA and security (recommended)?
10. **Retention:** how long to keep accounts that haven't signed in (e.g. 12 months, like bookings)?

---

## 5. Rulings (Wave B1)

Conrad, 2026-12-01, from the nine Wave A Handoff Reports (A1 Mira, A2 Eero, A3 Bastian, A4 Nell, A5 Wren, A6 Dawn, A7 Quinn, A8 Kit, A9 Tess), the committed Wave A files at `8dfb229`, and the saved official pages (`supabase-docs/`, 26 pages, read 2026-12-01). Everything here is **Planned (D-009, not built)**. A ruling overrides my §2 "lean" wherever they differ. Where a ruling contradicts a committed Wave A file, §5.3 says who fixes it in B2. The pinned values live in `docs/plans/v2-auth-build-plan.md` §3 (V2-C1…C10); if this section and that one ever disagree, the build plan's contract wins and this section gets fixed.

### 5.1 Facts now verified (from the saved official pages or library source)

- The default Supabase SMTP sends **only to project team members, 2 emails/hour**, with no SLA. Custom SMTP starts at 30/hour (`auth-smtp`, `auth-rate-limits`).
- Free projects **pause after 7 days of low activity**, with a warning email about a week before. Paid plans never pause (`billing-free-plan-pausing`).
- Session time-box, inactivity timeout and single-session are **Pro and above**. JWT expiry: "usually between 5 minutes and 1 hour"; below 5 minutes is discouraged (`auth-sessions`).
- **TOTP MFA is free and on by default.** The MFA verify limit is 15 per minute per IP (`auth-mfa-totp`, `auth-rate-limits`).
- Leaked-password protection (HaveIBeenPwned) is **Pro and above** (`auth-password-security`).
- Supabase shows **`jose`** with the JWKS for server verification (`auth-jwts`). The JWKS is cached 10 + 10 minutes (`auth-signing-keys`).
- `getClaims` (auth-js 2.120.0 source) checks the signature and `exp` only. It does not check `iss` or `aud`, and it falls back to `getUser` for HS keys, a missing `kid` or an unknown `kid` (Quinn, Mira, Bastian N-2).
- `persistSession: true` posts the full session, refresh token included, on a same-origin `BroadcastChannel`. `persistSession: false` keeps the PKCE verifier in memory, so it is lost on the redirect (Bastian N-1, Eero F7b–d, Quinn point 9).
- Re-verifying TOTP moves the `amr` `totp` timestamp (Bastian, Auth server source). `GET /auth/v1/user` returns 403 `session_not_found` for a signed-out session and `user_not_found` for a deleted user (Eero F5, Mira; the Auth server source).
- The Auth server accepts any `redirect_to` path on the Site URL's host (Bastian N-3).
- Still **unverified** (each gets a build-time check, V2 plan §6): the role the dashboard SQL editor runs as (`postgres` assumed); whether "Allow new users to sign up = off" also blocks a first Google sign-in; the dashboard path for removing a user's MFA factor; which regions are offered; installed-PWA OAuth return on iOS and Android (Kit); the Google button rules beyond the saved branding page.

### 5.2 Rulings

*Wave D (§7) supersedes R-3 and R-5 and parts of R-6, R-8, R-9, R-13, R-14 and R-15; each row is marked. §7.2 has the full status list.*

| # | Topic (your point) | Ruling | Why |
|---|---|---|---|
| **R-1** | Where the URL and publishable key live (point 1, Q17) | **One deny-listed file, `src/content/supabase-config.ts`** (constants only, no imports), imported by the browser auth code **and** the server auth module. **No `SUPABASE_*` env vars at all.** This overrides my lean | One source of truth, reviewed by a human commit like `payment-links.ts`, and the guards can pin its host. The key isn't secret, so env buys nothing. Two copies would need a match check. Eero and Nell both recommend it. The file joins `SERVER_RUNTIME_SOURCES` (already ⊆ `WRITE_DENY`) |
| **R-2** | How functions verify the token (point 2, Q2) | **`jose` (exact pin), wrapped in our own checks.** `jwtVerify(token, createLocalJWKSet(jwks), { algorithms: ["ES256"], issuer: "<url>/auth/v1", audience: "authenticated", clockTolerance: 30 })`. The JWKS is fetched with the injected `deps.fetch` and cached module-wide for ≤ 10 min. An unknown `kid` triggers at most **one refetch per 60 s**. Pre-checks: one Bearer header, ≤ 4 KB, three segments, `alg` = ES256 and `kid` present before any fetch. Post-checks: `role === "authenticated"`, `sub` a UUID, `session_id` present, `is_anonymous !== true`, the 8 h absolute limit (R-6). **No `getClaims` and no supabase-js on the server.** `GET /auth/v1/user` (via `deps.fetch`) on **every POST route** | `jose` is the vetted library Supabase itself shows (Eero). The wrapper adds the checks `getClaims` skips (Quinn, Mira, Bastian T-3). The fetch-storm cap is Quinn's. The injected fetch makes it testable (Tess). It satisfies all four reports |
| **R-3** | Console token custody (point 3, Q1) | **[Superseded in Wave D: R-20, R-23, R-24 (§7.2)]** **B+, Eero's version: `console.html` with `persistSession: false` (memory only, no `BroadcastChannel`) and NO Google sign-in on the console.** The owner signs in there with **email + password + TOTP**. Bastian's other controls all apply: an isolated entry whose import closure is guard-checked; COOP `same-origin`; `Referrer-Policy: no-referrer`; refuse to run when `window.opener` is set; aal2 everywhere; 8 h absolute; 10 min JWT; single-use step-up. **Quinn's custom storage adapter is rejected**: with `persistSession: true` the session is still broadcast (N-1). **Google stays on the public `auth.html` pages** (`flowType: "pkce"`, `sessionStorage`, its own `storageKey`). Those sessions are treated as exposed: they are aal1, and the console refuses aal1. **No MFA challenge or verify ever runs outside `console.html`**, so an aal2 session never exists on a broadcasting page. That covers a TOTP user's password reset too (V2 plan §6 item 7). **Option D** (a separate console origin) is the fallback if the T-1 isolation tests fail. Option C is not used | Without a redirect leg, Bastian's custom PKCE helper is unnecessary, which means less deny-listed crypto code. The no-MFA-outside-console rule closes a hole I found while merging: a password reset with MFA on `auth.html` would have produced a broadcast aal2 session with a fresh `totp` entry. Owner impact: owner question 7 |
| **R-4** | Server module naming (point 4, Q15) | **Every server auth module is `netlify/functions/_lib/auth-*.ts`:** `auth-supabase.ts` (verifier, `/auth/v1/user`, role read), `auth-guard.ts` (`guardConsoleRequest(req, deps, { level })`, including `checkSameOrigin` moved from `csrf.ts`), `auth-stepup.ts`. `READ_DENY` gains the backstop `/^netlify\/functions\/_lib\/[^/]*(supabase\|stepup)/`. At cutover, `_lib/auth.ts` and `_lib/csrf.ts` are deleted (`auth.ts` stays only under fallback (b)). Eero's `_lib/supabase-auth.ts` and `_lib/console-guard.ts` names are replaced | The existing `_lib/auth*` read-deny then covers them without a new rule (Bastian, Quinn) |
| **R-5** | Step-up record and Approve order (points 5 and 11, Q5) | **[Superseded in Wave D: R-25, R-26, R-30]** **(a) TOTP, single-use. Quinn's key format:** `auth/stepup/<sha256(session_id + ":" + totpTimestamp)>` = `{ usedAt }`, written with `onlyIfNew`; the reaper deletes records older than 15 min. **Approve order:** guard 1–6 (R-8) → **step-up freshness check** (the newest `amr` entry with method `totp` or `mfa/totp`; ≤ 300 s old, ≤ 60 s in the future; a `string[]` `amr` fails closed) → body (strict `{}`) → proposal (404) → pending (409) → **consume the step-up** (`onlyIfNew`; on conflict 403 `step_up_required`) → 60 s lock → policy and content re-run → commit → audit with `actorId`. A failed commit (409 stale, 422) still spends the step-up. **Fallback (b)**, the v1 step-up password, only if the build can't prove the `amr` behaviour on the real project | Quinn's key makes "one verification ⇒ at most one Approve" a single conditional create, with no read-modify-write. Quinn's order doesn't burn the code on a 404/409, and it still consumes before the lock and before GitHub, which was Bastian's requirement. A replay of the same verification hashes to the same key and is refused |
| **R-6** | JWT expiry and idle (point 6, Q12) | **[Partly superseded in Wave D (§7.2): Pro items dropped]** **JWT expiry 10 min** (dashboard). **8 h absolute** enforced by the server from the oldest `amr` timestamp. **30 min idle sign-out in the console UI** (it wipes the memory client; a UX safeguard, not a server control). Sign out uses `signOut({ scope: "global" })`, falling back to `local` when offline. On Pro, also set the time-box (8 h) and inactivity timeout (30 min) as defence in depth. Mira's notes and skill change from 15 min and `local` | 10 min is inside Supabase's recommended 5–60 min range. Nothing in the docs ties 15 min to Free. It limits how long a revoked GET-route token lives |
| **R-7** | `/me` route (point 7) | **Dropped.** The console tells the cases apart from `GET /api/console/agents`: 403 `role_required` means the not-owner screen; 403 `mfa_required` means it calls `mfa.listFactors()` and shows enrol or verify; 200 means the app | One less route and no exception level in the guard (Quinn). Tess's completeness guard covers every route anyway |
| **R-8** | Error codes and guard order (point 8) | **[Code list superseded by R-27; order rules stand]** Guard: 1 same-origin (403 `forbidden`) → 2 Bearer shape (401 `unauthorized`) → 3 local verify + post-checks (401 `unauthorized`; 401 **`session_expired`** when past 8 h) → 4 on POST, `/auth/v1/user` (401 `unauthorized`) → 5 role read (403 **`role_required`**) → 6 `aal2` (403 **`mfa_required`**) → handler. On Approve: 403 **`step_up_required`** (R-5). JWKS, Auth or REST unreachable or 5xx: 503 **`auth_unavailable`**, fail closed. Every 401 carries `WWW-Authenticate: Bearer`. **Removed:** `csrf_failed`, `login_failed` (kept under (b)). `upstream_error` keeps its v1 meaning (GitHub and Claude) | Separate `mfa_required` and `step_up_required` codes drive different screens (Quinn, Wren). `session_expired` tells the UI not to retry a refresh. `auth_unavailable` lets the runbook separate "Supabase is down or paused" (T-12) from GitHub trouble (Bastian). Role before MFA, so a non-owner never learns that MFA exists |
| **R-9** | Site URL (point 9, N-3) | **[Host and list superseded by R-22; pattern stands]** **Site URL = `https://<production-domain>/auth/callback`**, a page served by deny-listed `auth.html` (never `/`). Redirect allow-list: exactly `/auth/callback`, `/auth/confirm`, `/auth/reset-password` on the production domain. No wildcards, no preview URLs, and `localhost` only in a separate dev project | Any path on the host is a valid redirect target, so the fallback must land in reviewed code |
| **R-10** | v1 finding L-8 (point 10) | **A separate v1 fix, not part of this docs change and not waiting for v2.** Quinn: the reaper also purges expired `auth/lockout/*` (human commit to deny-listed `_lib/jobs.ts`); Tess: a test; Bastian: a short re-review. Dispatch it whenever the owner wants (owner question 15). At v2 cutover, every `auth/lockout/*` and `auth/sessions/*` record is purged anyway | It's a live v1 retention gap; folding it into a docs commit would hide a code change |
| **R-11** | Q3 role read | `GET <url>/rest/v1/profiles?select=role&id=eq.<sub>` with `apikey: <publishable>` and the user's Bearer, through `deps.fetch`, on every request. `sub` is UUID-checked before it goes into the URL. Exactly one row with `super_admin` passes. No Custom Access Token hook. A JS-side role cache is not allowed | Eero, Tess (the role-revoked test only works with a per-request read) |
| **R-12** | Q4 profiles SQL | Bastian's four corrections are final: `revoke all` then `grant select` to `authenticated` only; a `security invoker` role-guard trigger on insert and update that passes only `current_user = 'postgres'`; **`handle_new_user()` moves to a `private` schema** with `insert … values (new.id, 'user') on conflict (id) do nothing`, execute revoked, no metadata; the lint rules. Mira's fixture currently creates the function in `public` without `on conflict`, so she fixes it in B2 | Each rule closes one T-2 vector and has its own test |
| **R-13** | Q6, Q7 headers | **[Partly superseded in Wave D: one CSP per site (§7.2)]** No CSRF token; keep `Sec-Fetch-Site` and `Origin`; Bearer only, no cookie fallback, no dual mode, no CORS headers. **One site-wide CSP** = v1 with `connect-src 'self' https://<project-ref>.supabase.co`. A per-path CSP is not used (two CSP headers would intersect and the gain is small, because `guard:dist` already keeps the host to the isolated chunks). COOP `same-origin` + `Referrer-Policy: no-referrer` + `no-store` + `noindex` on `/console*`, `/auth/*`, `/login`, `/signup`, `/account` | Nell, Bastian, Kit. A simple policy is easiest to guard (Tess: `lib.mjs:637`) |
| **R-14** | Q8, Q9, Q10, Q11, Q13 | **[Sign-ups part superseded by R-31]** PKCE on `auth.html`. Confirm and recovery emails use **`token_hash` + `verifyOtp` on `/auth/confirm`**, which works in any browser context (Mira, Kit). Every response is the same whether or not the account exists. Minimum password length 12. No CAPTCHA. **Sign-ups OFF at launch** (Bastian, Dawn, Wren, Kit agree); `/signup` shows a closed state; **the public site has no Log in or Sign up link**. Custom SMTP is needed only when sign-ups go on | The owner still decides (owner question 3); the build supports both |
| **R-15** | Q14, Q16, Q18 | **[Env retirement superseded by R-28, R-29; Q16 amended by R-37]** Q14 as Quinn: every `/api/console/*` route runs the guard; `forecast` is public; the background function keeps `JOB_INVOKE_SECRET`; `actorId` on job, proposal and audit; any super_admin may view and cancel jobs. Q16 as Kit: SW bypass for `/auth/*` and for any same-origin GET with `code`, `token_hash`, `access_token`, `refresh_token`, `error`, `error_code` or `error_description`; the owner uses a normal browser tab for `/console`; installed app: email and password first, Google second. Q18: **one human cutover commit, no dual mode, 14-day soak** with `CONSOLE_PASSWORD_HASH` and `SESSION_SECRET` left set (for Instant rollback), then delete them, disable the legacy keys and purge the `auth/` keys | Eero chose 14 days, Quinn 7. Leaving two unused env vars set costs nothing, and the owner can shorten it (owner question 11) |
| **R-16** | Scope of this change | `tests/functions/agents.test.ts` (14 → 15 agents) and `knowledge/agent-console-engineer/examples/01-list-agents.mjs` were updated by the main session. **Accepted** as the one app-file exception: adding an agent changes that count. It's in the DoD (§4.1) | Otherwise the app gate goes red |
| **R-17** | Who can run checks | Mira, Eero and Wren have **no shell** (their reports say so). Tess runs the validator in Wave C; Mira reviews read-only. Granting Bash to `meta-agent` is a tool-grant change for the owner and Bastian; I don't make it here (owner question 16) | Her own validator is `03-validate-team.py` |
| **R-18** | Copy location | Auth copy can't live in proposable `src/content/copy.ts`, because `auth.html` and `console.html` may load only deny-listed code. It goes in **`src/auth/copy.ts`** (and in `src/console/**` for console text). Dawn's keys are pasted there at build time | Invariant A (ADR-009) |

### 5.3 Committed Wave A text that the rulings make stale (fixed in B2)

| File (owner) | Stale text | Becomes |
|---|---|---|
| `docs/adr/009-supabase-auth.md`, `.claude/skills/system-architecture/SKILL.md` (Eero) | `_lib/supabase-auth.ts`, `_lib/console-guard.ts`, `console-me.mts`, `GET /api/console/me`, the `me` level; `step_up_required` for aal1; `upstream_error` for Supabase; `createRemoteJWKSet`; the env fallback; the step-up only as a claim check | R-1, R-2, R-4, R-5, R-7, R-8, R-9 |
| `docs/threat-model-auth-v2.md`, `docs/04` §5.3a, the `web-app-security`, `llm-agent-security` and `privacy-pii` skills, `knowledge/security-expert/docs/supabase-auth-security.md` (Bastian) | Q1 control 1 "password, Google and TOTP all on that page" and the PKCE helper; §6.4/§6.5 env vars plus a start-up comparison; the step-up key `auth/stepup/<sha256(session_id)>` and its order; "functions read env" in web-app-security | R-1, R-3, R-5, R-8 |
| `docs/03-architecture-netlify.md` §5/§6, the `netlify-config-deploy` skill, `knowledge/netlify-engineer/docs/supabase-auth-netlify-side.md` (Nell) | `SUPABASE_URL` / `SUPABASE_PUBLISHABLE_KEY` env vars; the `/console*` rewrite target; Site URL; COOP and no-referrer | R-1, R-9, R-13, and `/console*` → `/console.html`, `/login`, `/signup`, `/auth/*`, `/account` → `/auth.html` |
| The `supabase-auth`, `supabase-rls-profiles` and `google-oauth-signin` skills, `.claude/agents/supabase-auth-engineer.md`, `knowledge/supabase-auth-engineer/**` (Mira) | 15 min JWT; `signOut` `local`; `getClaims` as the server option; `handle_new_user` in `public`; Google on the console (check); getUser on Approve and job start only | R-2, R-3, R-6, R-12 |
| `docs/plans/v2-auth-acceptance-criteria.md` (Wren) | Google described as a console sign-in option (check AL and AM); error-code mapping; `/me`; Dawn's and Kit's copy not yet in the slots | R-3, R-7, R-8, R-14, R-18 |
| Stale counts and facts (Mira) | `knowledge/orchestrator/docs/claude-code-subagents-for-orchestration.md` line 9 "the 13 specialists"; `.claude/agents/qa-engineer.md` "iPhone 15" (the repo uses iPhone 13; Tess A9); `CLAUDE.md` still has no D-009 bullet | 14 specialists; iPhone 13; the D-009 bullet |
| `docs/decisions.md`, ADR-008 (Eero) | No D-009 entry yet | The D-009 entry and the cross-reference (B2) |
| `docs/README.md` (Conrad) | "14 agents … 27 skills"; no v2 rows | **Done in B1** |

### 5.4 Owner questions after the rulings

These replace §4.2 for the owner report; §4.2 stays as the original list. *The owner answered them in §6 and §6.1; the questions still open after Wave D are in §7.5.*

1. Accept **D-009** (with D-008 reserved for your ADR-008 sign-off)?
2. **Supabase plan:**
   - Free projects pause after 7 days of low activity, which locks you out of the console until you resume them.
   - Pro never pauses, and adds session time limits and leaked-password checks.
   - The price is unverified here (about $25 a month).
3. **Client sign-ups at launch:** we all recommend **off**, with no Log in or Sign up link on the public site. Agree?
4. **Email sender:** only needed if sign-ups go on. The built-in sender reaches only your team at 2 emails an hour. Which SMTP provider and sender address?
5. **Step-up on Approve:**
   - An authenticator app (TOTP) on your phone, recommended.
   - If you lose the phone, you remove the factor in the Supabase dashboard.
   - Turn on 2FA for your Supabase organization and your Google account.
6. **Forecast and the booking form stay public;** the background job runner keeps its server secret. Agree?
7. **No Google button in the console:**
   - You sign in there with email, password and your authenticator code.
   - Google stays on the public sign-in pages.
   - If you signed up with Google, you set a password once.
8. **Signing in again:** every console reload or new tab asks you to sign in again, and 30 minutes of inactivity signs you out. Is that OK?
9. **Google Cloud project** in your name, plus the consent-screen name, logo and support email. Google's screen shows `<ref>.supabase.co` unless you buy Supabase's custom-domain add-on. Is that OK?
10. **Production domain and Supabase region:** the domain is used for the Site URL and redirect URLs. The region should be close to Netlify's Ohio functions; the exact region is unverified.
11. **Rollback window:** keep the old console password env vars for 14 days after the switch, so an instant rollback still gives you a working console?
12. **Option D:** if the same-origin isolation tests fail during the build, move the console to its own origin (a second Netlify site)?
13. **Account retention:** how long to keep accounts that haven't signed in?
14. **Lost authenticator:** confirm the plan is "remove the factor in the dashboard". We write it in the runbook at build time.
15. **The v1 L-8 fix** (old lockout records are never deleted): schedule it now as a small separate fix?
16. **Bash for Mira:** give `meta-agent` the Bash tool so she can run her own team validator? This is a tool grant, so Bastian reviews it.

## 6. Owner answers (2026-12-01) and what they reopen

The owner answered §5.4. Interpretations are in brackets; the owner can correct them.

| # | Question | Owner answer | Effect |
|---|---|---|---|
| 1 | Confirm D-009, D-008 reserved | Yes | D-009 confirmed; ADR-009 moves to Accepted (planned, not built) once rewritten per this section |
| 2 | Supabase plan | **Free** | Accept pausing after 7 days of low activity (the console is locked until the project is resumed in the dashboard). Pro-only features (session time-box, inactivity timeout, leaked-password check) are unavailable |
| 3 | Client sign-ups at launch | **On** [read as: clients may register at launch] | **Reverses R-14.** Needs custom SMTP (the default sender only reaches team addresses), the privacy-notice account section, `/signup` live, public Log in / Sign up links, account deletion handling |
| 4 | TOTP step-up for Approve | **No** | **Reverses R-5 and the aal2 rule in R-3/V2-C1.** A new step-up without TOTP is needed |
| 5 | No Google on the console | **Add Google** | **Reverses R-3's "no Google on the console".** Console token custody must survive the OAuth redirect without the BroadcastChannel leak |
| 6 | Google on public /login | Yes | Google on the public pages, as planned |
| 7 | 14-day v1 rollback soak | Yes | R-15 stands |
| 8 | Option D (separate console origin) if isolation tests fail | Maybe | Stays the fallback; the owner decides if the tests fail |
| 9 | Production domain, devices | iPhone | Device checks on a real iPhone only (no Android device: Android is covered by emulation only). Production domain still open |

Not answered yet: the L-8 lockout purge (v1) and pulling the V2-C7 deny entries into the live path policy now (Bastian F-2).

**Reopened for the redesign round (Wave D):** console sign-in with Google and without TOTP (custody, step-up, isolation), sign-ups on (SMTP, privacy, abuse limits), Free-plan limits. Every ruling not listed above stands.

### 6.1 Owner answers to the Wave D questions (2026-12-01)

Wave D (Jana, Bastian, Eero, Wren, Dawn) found that answers 4 and 5 together let any same-origin page mint a console-grade session (Bastian W-1, Jana §0). The owner then chose:

| Question | Owner answer |
|---|---|
| Console and sign-in pages on their own address (option D) | **Yes, own address** (for example `console.<domain>`): a second Netlify site from the same repo |
| What Approve asks for | **The console password** (the v1 `CONSOLE_PASSWORD_HASH`): once to unlock the console after sign-in, then again on every Approve |
| How the owner signs in to the console | **Google only** (no email and password on the console) |
| Client sessions live in memory only (sign in again after a reload) | **Yes, OK for now**; revisit when accounts gain a client feature |

Wave D reports for the reconciliation: `/tmp/.../scratchpad/wave-d/` (session scratchpad, not in the repo).

---

## 7. Wave D rulings (R-19 onward)

Conrad, 2026-12-01. Sources: the five Wave D reports (Jana, Bastian, Eero, Wren, Dawn; session scratchpad `wave-d/D-*.md`, not in the repo) and the owner's answers in §6 and §6.1, **which decide every disputed point**. Everything here is **Planned (D-009, not built)**. Where §7 and §5 differ, §7 wins. The pinned values live in `docs/plans/v2-auth-build-plan.md` §3 (V2-C1…C11); if this section and a contract ever disagree, the contract wins and this section gets fixed.

**What the owner chose:** the Supabase **Free** plan · client sign-ups **on** · **no TOTP** · the console signs in with **Google only** · **option D**, the console and the sign-in pages on their own address (a second Netlify site from the same repo) · the **console password** (v1 `CONSOLE_PASSWORD_HASH`) unlocks the console once per session after Google sign-in and is typed again on every Approve · memory-only sessions for now.

**The core finding (Bastian W-1, Jana §0, Eero §0).** `aal2` was the one thing a same-origin attacker couldn't produce. Without it, any owner session minted on a page that runs proposal-editable code is a console credential. Same-origin code can even mint one silently: Supabase accepts any `redirect_to` path on the Site URL's host, falls back to the implicit flow when there's no `code_challenge`, and passes `prompt=none` through to Google. **Option D alone doesn't fix this**: one Supabase project means one token valid everywhere (Eero). Three layers do:
1. **Placement.** The auth site serves only deny-listed code, and the Site URL host is the auth site (R-20…R-22).
2. **Custody.** Memory-only sessions on both auth-site entries, so nothing is stored or broadcast (R-23).
3. **A factor Supabase and Google can't issue.** The console password unlocks the session, bound to its `session_id`, and is asked again on every Approve (R-25, R-26). This layer also covers a token stolen or phished anywhere else.

### 7.1 Rulings

| # | Topic | Ruling | Why · source |
|---|---|---|---|
| **R-19** | Authority and how the change is recorded | `docs/decisions.md` D-009 still says TOTP, no Google on the console, and sign-ups off, and **it wins until it changes** (W-9). Eero drafts **D-009 amendment A1 (Wave D)**. It is appended to the end of D-009's section, the superseded bullets stay visible and are marked "superseded by A1", and the row's Status cell says "amended by A1". It is **not** a new D-010: the log pairs D-NNN with ADR-NNN, and the design stays in ADR-009. The owner reviews it in a human commit (the file is deny-listed). **No build wave starts before A1 is committed.** | The log's "supersede, don't edit" rule, honoured the same way D-003 → D-007 was. Bastian W-9, Wren §0, Eero §12, Jana (Handoff Report) |
| **R-20** | Option D: two Netlify sites, one repo | **Main site** `<main-host>` (the existing site) serves the public PWA (`index.html`, the main bundle, the service worker, the manifest), Netlify Forms and `/api/forecast`. **Auth site** `<auth-host>` (new; same repo, branch `main`) serves `console.html` (`/console`, `/console/*`) **and** `auth.html` (`/login`, `/signup`, `/auth/*`, `/account`). It also hosts every `/api/console/*` function, `agent-job-background`, `console-reaper` and every console secret. **Yes, the public sign-in pages move too.** | Owner §6.1 ("console and sign-in pages"). The Site URL host must serve no proposal-editable code (Jana §0 (b), F8), and the public pages need that Site URL. The same-origin guard (step 1) needs the console API on the console's origin. Moving functions and secrets leaves the main site's build with no secret (Bastian §5; shrinks ADR-008 H-1) |
| **R-21** | Auth-site invariant (Invariant A, two-site form) | (1) The auth site serves **only** output built from deny-listed sources and npm packages: no `index.html`, no main-bundle chunk, no service worker, no manifest. (2) **It never answers with a redirect to another origin, on any path.** Unknown paths get `auth.html`, which first strips any `#…` with `history.replaceState`, then shows a not-found state. (3) Both entries refuse to start unless `location.origin === AUTH_ORIGIN` and `window.opener === null`. (4) The main site never loads supabase-js, has no Supabase host and no `sb_publishable_` in `dist/`, and serves no auth page. On the main site, `/login`, `/signup`, `/account*` and `/console*` answer 301 to the same path on `<auth-host>` (main → auth only), and `/auth/*` answers 404 | Point (2) comes from merging the reports (new finding **N-10** for Bastian). A 3xx whose `Location` has no fragment inherits the request's fragment (RFC 9110 §10.2.2; *unverified: rfc-editor.org, httpwg.org and datatracker.ietf.org not reachable from this session*). So an implicit-flow `#access_token` landing on `https://<auth-host>/` would follow a redirect onto the main site. Jana §0, Bastian §5, Eero §1 |
| **R-22** | Supabase URL configuration with two origins (supersedes R-9's host and list; R-9's pattern stands) | **Site URL = `https://<auth-host>/auth/callback`.** The redirect allow-list has exactly four entries: `https://<auth-host>/auth/callback`, `/auth/confirm`, `/auth/reset-password` and `/console/callback`. **`<main-host>` appears nowhere in Supabase.** Any path on the Site URL's host is valid (F8), and R-21 is what makes that safe. **Callback path: `/console/callback`** (Bastian and Eero; Jana's `/console/auth/callback` is not used). `console.html` serves it through the existing `/console*` rewrite, so no new rewrite, header or service-worker rule is needed. Email templates build their links from `{{ .RedirectTo }}`, `token_hash` and `type`, **never** from `{{ .SiteURL }}` plus a path, because the Site URL has a path. The code always passes `redirectTo` and `emailRedirectTo` explicitly, built from `AUTH_ORIGIN`. `localhost` goes only in the dev project. Google Cloud is unchanged (its redirect URI is Supabase's callback) | Jana §0 and §2, Bastian W-R4 and §1, Eero §5, Jana's note 06 (use `{{ .RedirectTo }}` when `redirectTo` is set) |
| **R-23** | Token custody on the auth site (supersedes R-3's custody; settles stock PKCE vs our own leg) | **Both entries are memory-only:** `persistSession: false`, `autoRefreshToken: true`, `detectSessionInUrl: false`. Nothing goes in `localStorage`, IndexedDB or cookies, and there is no `BroadcastChannel`. The main site has no Supabase client at all. **Each entry is a single-page app**, so a session survives navigation inside the entry. A reload, a new tab, or moving between `auth.html` and `console.html` means signing in again (owner §6.1). **Google runs through our own PKCE leg** in `src/auth/oauth.ts`, shared by both entries: (1) generate an S256 verifier with WebCrypto and keep it in that tab's `sessionStorage` under a per-entry key (`pb-pkce-console`, `pb-pkce-public`); (2) on return, read it and **delete it before the exchange**, and refuse it if it is older than 5 min; (3) `POST <url>/auth/v1/token?grant_type=pkce` with `{ auth_code, code_verifier }`; (4) `setSession` on the memory client; (5) `replaceState` strips `code`. Fragment tokens are refused and cleared, and the code never calls `setSession` from the URL. **Not Bastian's stock supabase-js PKCE**: a stock client that survives the redirect needs `persistSession: true`, which stores the session and broadcasts it, against the owner's memory-only choice. Stock PKCE (`storage: sessionStorage`, a per-entry `storageKey`) is the **fallback**, used only if our leg fails the real-project check. Then it is acceptable, because R-21 leaves only our code on that origin, and the owner is told that a session would survive a reload in that tab. Eero's P2 (a leg client with a random `storageKey`) is rejected because it relies on library internals | Owner §6.1. Jana §2 option A, Bastian §1 (a) and W-R4, Eero §2 X1/P1. The token endpoint and body are verified in auth-js 2.120.0 and the Auth server source, **not** in the public docs, so supabase-js is pinned exactly and the leg is re-tested on every version bump |
| **R-24** | Console sign-in: Google only; no MFA anywhere (supersedes R-3's "email + password + TOTP, no Google") | `/console` offers only **Continue with Google**: no email and password form, no TOTP. **No file calls `mfa.*`, `listFactors` or `getAuthenticatorAssuranceLevel`** (Wren AG19). MFA enrolment and verification are switched off in the dashboard for every factor type. If Supabase can't switch them off, the console ignores `aal` and the unlock still gates (*unverified*). `/login` is for clients and has no "Studio sign-in" line. "Studio sign-in" is only the `<h1>` on `/console` (Wren PL-5 over Dawn's "the owner uses the same page": she doesn't any more). R-3's isolated-entry controls stand: the import-closure guard, COOP `same-origin`, `no-referrer`, the opener refusal, the 8 h limit and the 10 min JWT | Owner §6.1. Bastian W-R1 and W-R5, Wren AL-C and AG19 |
| **R-25** | The console unlock replaces `aal2` (V2-C1 step 6) | Bastian's W-R2. **`POST /api/console/unlock`** with body `{ password }` runs, in order: (1) guard steps 1–5 (`getUser` always runs); (2) the token's `amr` must have an entry with `method: "oauth"`, otherwise 403 `password_failed` with no scrypt and no lockout count; (3) a strict body, ≤ 1,024 chars; (4) the v1 IP lockout (10 failures, then 15 min); (5) scrypt against `CONSOLE_PASSWORD_HASH` with `timingSafeEqual`; (6) write `auth/unlock/<sha256(session_id)>` = `{ sub, unlockedAt, pwv }`; (7) answer **204**. `pwv` = the first 16 hex characters of HMAC(a key derived from `SESSION_SECRET` with the label `"pwv"`, `CONSOLE_PASSWORD_HASH`), so changing either env var cancels every unlock. **Step 6 on every other console route:** the record exists, its `sub` matches, `unlockedAt` is ≤ 8 h old, and `pwv` is current. Otherwise 403 **`unlock_required`**. If the record can't be read, 503 `auth_unavailable`. Unlock records are written and read with **strong consistency**: Blobs reads are eventually consistent by default, up to 60 s. **`POST /api/console/lock`** (guard 1–5) deletes the record. The console calls it on sign-out and on idle sign-out, and the reaper deletes records older than 8 h. Unlock is rate limited to 5 per 60 s per IP. The role check (step 5) runs before the `amr` check and before scrypt, so a `user` account never reaches the password or the lockout. Eero's optional "`oauth`-only `amr` pin" is met here, at unlock | Owner §6.1. Bastian W-R1, W-R2 and §2 (ranked 1st), Eero §3 (candidate pin), the Blobs consistency fact in `docs/README.md` |
| **R-26** | Approve (supersedes R-5 and V2-C2) | Bastian's W-R3. Order: (1) guard 1–6; (2) strict body `{ password }`; (3) 404; (4) 409; (5) lockout; (6) scrypt; (7) the 60 s lock; (8) the policy and content re-run; (9) the commit; (10) audit `{ …, actorId }`. A wrong password or a lockout gives 403 **`password_failed`**: it counts toward the lockout, takes no lock and makes no GitHub call. **There is no step-up record**, because every Approve carries its own proof: `auth/stepup/*` and the single-use logic go. 404 and 409 come before scrypt, so a stale proposal doesn't burn a lockout attempt. The caller is already an unlocked super_admin, so this leaks nothing. The sheet always asks (Wren AM-R R-2). **Rejected step-ups:** an email one-time code (Jana §1: her inbox is likely the same Google account, the project-wide email quota can be drained by others (W-6), and it is slow); a fresh password `amr` (a Google-only console has no password, and passwords can be phished); a fresh Google re-auth (silent minting, no Google `auth_time`, and `prompt=login` isn't a Google value: W-4); the `reauthenticate` nonce (W-3); passkeys (Supabase's paid Advanced MFA add-on, not on Free); no step-up at all (S0) | Owner §6.1. Bastian W-R3 and §2, Jana §1, Eero §4, Wren §4, Dawn §4 |
| **R-27** | Error codes, contract 2.0.0 (supersedes R-8's code list; R-8's order rules stand) | Console codes: 403 `forbidden` · 401 `unauthorized` · 401 `session_expired` · 403 `role_required` · 403 **`unlock_required`** · 403 **`password_failed`** · 503 `auth_unavailable`. Plus the v1 codes: `invalid_request`, `payload_too_large`, `unsupported_media_type`, `conflict`, `stale`, `unprocessable`, `budget_exhausted`, `rate_limited`, and `upstream_error` (GitHub and Claude only). **Removed:** `mfa_required`, `step_up_required`, `csrf_failed`, `login_failed`. A wrong password is never a 401, because 401 means "your token is bad". The console reads its state from `GET /api/console/agents`: 401 → the Google sign-in; 401 `session_expired` → sign-in with no refresh retry; 403 `role_required` → the not-owner screen; 403 `unlock_required` → the unlock screen; 200 → the app. There is still no `/me` route (R-7) | Bastian W-R2, Eero §3, Wren AE |
| **R-28** | Env and secrets per site (supersedes R-15's env retirement and V2-C4's retirement list) | `CONSOLE_PASSWORD_HASH` and `SESSION_SECRET` **stay permanently, on the auth site only.** `SESSION_SECRET` derives exactly two keys, with distinct labels: the lockout key `k_ip` and the `pwv` key. The cookie and CSRF keys retire. **Every console variable** (`ANTHROPIC_API_KEY`, `GITHUB_TOKEN`, `GITHUB_OWNER/REPO/BRANCH`, `CONSOLE_PASSWORD_HASH`, `SESSION_SECRET`, `JOB_INVOKE_SECRET`, `CLAUDE_DAILY_TOKEN_BUDGET`) is set **on the auth site only**, in Functions scope, marked secret where v1 marks it so. None of them is ever a team-shared variable. The main site keeps only what `/api/forecast` needs (`OPEN_METEO_API_KEY`, if one is bought). The console password is **new**: at least 16 random characters from a password manager, used nowhere else (W-R6). `scripts/hash-password.mjs` stays. Recommended: a **new** fine-grained PAT and a **new** Anthropic key for the auth site, so the main site's copies can be revoked after the soak. R-1 stands: no `SUPABASE_*` env vars | Bastian W-R6 and §5, Eero §4 (column S2) |
| **R-29** | Cutover, soak and rollback with two sites (amends R-15's Q18; "one human commit, no dual mode, 14 days" stands) | **Before the merge:** the auth site exists, with its domain and env (R-28). Supabase has the owner's account as `super_admin`, with sign-ups still off (R-32). **One merge to `main` deploys both sites.** The main site loses its console routes and redirects them (R-21), and the auth site goes live. There is no dual mode: after the merge, no console code runs on the main site. **Soak (14 days):** the main site keeps its v1 console env vars and its v1 `console` Blobs store, so an Instant rollback of the **main site** to the last v1 deploy brings back the v1 console at `<main-host>/console`. The owner also stops the auth site from publishing (Nell verifies how). **After the soak:** delete every console variable from the main site; revoke the old PAT and API key if new ones were made; purge `auth/*` from the main site's `console` store; disable the legacy Supabase keys; then one cleanup commit. v1 jobs, proposals and audit records are **not migrated**. They stay in the main site's store until the owner decides (§7.5) | Bastian §5 and W-R6, R-15, merging the reports |
| **R-30** | Blobs (auth site, store `console`; supersedes V2-C8 and R-5's key) | **New:** `auth/unlock/<sha256(session_id)>` = `{ sub, unlockedAt, pwv }`, read with strong consistency, deleted by `lock` and by the reaper after 8 h. **Kept:** `auth/lockout/<hmac(ip)>` (v1 format). The reaper deletes expired lockout records, so the L-8 fix is permanent in v2. **Gone:** `auth/stepup/*`. `auth/sessions/*` never exists on the auth site. **Unchanged:** `jobs/<id>.actorId`, `proposals/<id>.actorId` and `audit/*.actorId` (UUIDs, never emails). The auth site starts with an empty store and a fresh daily budget counter | Bastian W-R2 and W-R3, Eero §8, R-10 |
| **R-31** | Sign-ups on (supersedes R-14's "off at launch"; R-14's other points stand) | `/signup` is live. **Confirm email and Confirm phone** are both on, or `signUp` reveals existing accounts. Minimum password length 12; anonymous sign-ins off; **no CAPTCHA at launch.** **Custom SMTP is set before sign-ups open**, because the default sender reaches only team members at 2 per hour. Use a transactional provider sending from its own subdomain, with SPF, DKIM and DMARC; a send-only credential kept only in the Supabase dashboard; click and open tracking **off**; never her personal Gmail or Workspace SMTP. Raise the 30/h limit only as far as needed. Confirm and reset run **on a tap, not on page load**, because mail scanners burn one-time links (Wren AC-10). **Public links** are plain absolute anchors to `AUTH_ORIGIN + "/login"` and `AUTH_ORIGIN + "/signup"`, imported from the deny-listed `src/content/site-origins.ts`. The labels are **"Sign in"** and **"Create account"** (Dawn, Wren). They sit in a footer `nav` on home, the planner and About, and **not** on the booking wizard or Deposit received: Dawn's reason is that they must never look like a booking step or a confirmation, which narrows Wren's PL-1. Deletion goes by a `mailto:` request (Wren AX-7), never a Netlify form. **Launch gates before sign-ups open** (Wren's seven): custom SMTP set and its limit raised; the privacy notice published; `{privacyEmail}` and `{deletionDays}` answered; the owner is `super_admin`; Confirm email is on; the iPhone check is recorded; unconfirmed-account handling is chosen. **CAPTCHA later only with a Bastian ruling**, because a third-party script on the auth origin breaks R-21's "only our code there". His triggers: the email limit is hit, sign-up bursts appear, or a complaint arrives | Owner §6 answer 3. Jana §3, Bastian §3, Wren §1, §2 and §6, Dawn §1–3 |
| **R-32** | The first super_admin under Google-only | (1) With sign-ups off, the owner creates her user in the Supabase dashboard (Add user, auto-confirmed) with her Google address; the trigger gives it `user`. (2) She sets `super_admin` in the SQL editor (the V2-C3 statement). (3) At the cutover she signs in with Google on `/console`, which links to that user. *Unverified:* that linking works while sign-ups are off. If it doesn't, she opens sign-ups for that minute, signs in, sets the role, then continues. (4) Only then do sign-ups go on. A pre-registered, unconfirmed password identity for her address is removed by her Google sign-in (Jana, from the Auth server source), and could never unlock the console anyway (R-25's `oauth` check) | Jana §3 (sign-ups off blocks a first Google sign-in; unconfirmed identities are removed), Wren gate 4 |
| **R-33** | Dashboard settings (V2-C10) | Free plan; JWT expiry 600 s. The Pro-only items (time-box, inactivity timeout, leaked-password check, log drains) are unavailable and dropped. MFA enrolment and verification off for every factor type. Confirm email and Confirm phone on; Secure email change on; manual identity linking off. Security notification emails on (password changed, email changed, identity linked, factor added), if Free offers them (*unverified*). Custom SMTP (R-31); CAPTCHA off; anonymous sign-ins off. URL configuration per R-22. Email templates use `{{ .RedirectTo }}` + `token_hash`, with Dawn's wording. "Automatically expose new tables" off; Security Advisor clean. 2FA on the Supabase organization, her Google account (2-Step Verification, passkey preferred), her email account and the SMTP provider account | Bastian W-R5 and §4, Jana §3–4, Eero §7 (V2-C10) |
| **R-34** | What becomes moot, and what the threat model gains | **Moot:** `aal2` and `mfa_required`; the "no MFA outside `console.html`" rule (replaced by "no MFA anywhere", R-24); "public sessions are `aal1` and treated as exposed"; the TOTP freshness checks and the N-4, N-5 and N-7 tests; the TOTP-user password reset (build plan §6 item 7); `view-mfa.ts`; Sable's TOTP classes; Dawn's `auth.mfa.*` copy; the F6/F7 protections (W-2's gap is contained by R-33's settings and the unlock). **The threat model gains:** N-8, a silent `prompt=none` mint through the implicit flow onto any path of the Site URL's host (Jana §0); N-9, any `otp` session would satisfy an email step-up (the reason it was rejected); N-10, a fragment carried through a cross-origin redirect (R-21); and W-1…W-9 | Bastian W-R7, Eero §1, Wren §3 |
| **R-35** | Rate limits and the shared-IP risk | Every console function keeps its `config.rateLimit` (v1 numbers), and unlock gets 5 per 60 s per IP. With sign-ups on, a client token that reaches `/api/console/*` costs one REST call (plus one Auth call on POST) and then stops at 403 `role_required`. **W-8 build-time check:** does `GET /auth/v1/user` count toward Supabase's per-IP limit when called from Netlify's shared egress IPs? If it does, step 4 narrows to `unlock`, `approve` and job start (the original Q2 lean), and Bastian re-rules | Bastian W-8 and §4, Eero §3, Wren §3 and §5, Jana §3 |
| **R-36** | Privacy and retention | Dawn's "Your account" section is the base, for professional review (not legal advice). It names Supabase and the SMTP provider as processors and the region once chosen. It says that accounts are not bookings, and that Supabase keeps its own sign-in logs with IPs (1 day on Free; *unverified for Auth logs*). Bastian recommends a 12-month inactive retention. `{privacyEmail}`, `{retentionPeriod}`, `{deletionDays}` and the handling of unconfirmed accounts are **owner answers and launch gates**: no placeholder ships. Deleting an account doesn't delete Forms submissions unless the client asks (Dawn's sentence) | Dawn §3, Bastian §3, Wren §6 |
| **R-37** | The installed iPhone app and the auth site | The auth site has **no service worker and no manifest**, and it is not installable. The main site's service worker serves **no app shell** for navigations to `/login`, `/signup`, `/account*`, `/console*` or `/auth/*` (network-only, so the 301 or 404 happens). It keeps the OAuth-parameter bypass as a backstop. The main app's Sign in link leaves the app's scope for another origin. Where that opens on iOS (an in-app browser view or Safari) is *unverified*, and it decides Wren's AP rules: her `navigator.standalone` checks run on the main site, not on the auth pages. Device checks are on a real iPhone only; Android by emulation (owner §6 answer 9). R-15's "use a normal browser tab for `/console`" stands | Wren §7, Kit A8 (R-15), owner §6 |
| **R-38** | Netlify Free with two sites: verify before Wave 1 | Nell verifies every item in §7.4 from official Netlify pages and records the results in a new note. If any item fails (for example, a second site costs money on Free, or the functions can't be split per site), the build doesn't start and I re-rule. If the Free plan can't host the second site, that is an owner decision against D-005 | Bastian §5 (*unverified* list), Eero §10 |
| **R-39** | Copy | Dawn's Wave D keys are the base: `auth.signUp.intro` (the honest "you don't need an account" text), the link labels, the privacy section and the pause note (for the runbook). **The unlock and Approve copy talks about "your console password"**, never "your password or Google": Dawn's variant A is rewritten for it. Wren fills the slots and Dawn confirms at build time. Wren's own Wave D copy table is accepted for the slots it fills, minus every `recheck.google.*` and `recheck.email.*` key. Auth strings stay in `src/auth/copy.ts` (R-18). The footer labels and the privacy notice stay in the proposable `src/content/copy.ts` | Dawn §1–5, Wren §10 |
| **R-40** | Path policy additions for two sites (V2-C7) | `WRITE_DENY` gains: `src/content/site-origins.ts`; nested `(^\|/)netlify\.toml$`; nested `(^\|/)_(headers\|redirects)$`; the auth site's config directory (Nell names it, R-38); any second Vite config (its name must match `vite.config.*`); and the ignore-build script, if it lives outside a denied path. `RESTRICTED_HOSTS` gains `<auth-host>` → `["src/content/site-origins.ts"]`; the Supabase host → `["src/content/supabase-config.ts"]` stands. **Isolation guard:** the import closure of both entries is ⊆ `WRITE_DENY` ∪ npm packages. Inside that closure, none of `persistSession: true`, `BroadcastChannel`, `localStorage`, `indexedDB`, `document.cookie`, `cookieStore`, `postMessage`, `window.open` or `caches.` may appear, and `sessionStorage` may appear only in `src/auth/oauth.ts` (Bastian's custody proof 2). `guard:dist` runs per output, each with its own expected set | Bastian §1 (proofs 1–5). The nested config files and the origins file are new paths that D creates |

### 7.2 Earlier rulings after Wave D

| Ruling | Status |
|---|---|
| R-1 | **Stands.** R-40 adds a second deny-listed constants file, `src/content/site-origins.ts` |
| R-2 | **Stands.** Step 4 may narrow (R-35) |
| **R-3** | **Superseded:** custody by R-23, console sign-in by R-24, option D (now chosen) by R-20. **Still stands:** the isolated entries, the import-closure guard, COOP, `no-referrer`, the opener refusal, 8 h and the 10 min JWT |
| R-4 | **Stands.** `_lib/auth-unlock.ts` replaces `_lib/auth-stepup.ts` |
| **R-5** | **Superseded** by R-25, R-26 and R-30 |
| R-6 | **Partly superseded.** JWT 10 min, 8 h from the oldest `amr`, 30 min idle and sign-out `global`/`local` stand. "On Pro, also set the time-box and inactivity timeout" is dropped (Free). Idle sign-out also calls `lock` |
| R-7 | **Stands.** The state machine gains `unlock_required` (R-27) |
| R-8 | **Partly superseded.** The order rules stand (401 before 403, `WWW-Authenticate: Bearer`, role before step 6, fail closed). The code list is replaced by R-27, and step 6 is now the unlock (R-25) |
| R-9 | **Partly superseded.** The pattern stands (the Site URL is a callback page in deny-listed code; exact URLs; no wildcards; `localhost` only in dev). The host and the list are replaced by R-22 |
| R-10 | **Stands** as a v1 fix. In v2 the reaper's lockout purge is permanent (R-30) |
| R-11, R-12 | **Stand.** V2-C3 is unchanged. With sign-ups on, its metadata-escalation tests matter more |
| R-13 | **Partly superseded.** No CSRF token, Bearer only and the origin checks stand. "One site-wide CSP" becomes **one CSP per site**: the main site keeps the v1 CSP with no Supabase host; the auth site has `connect-src 'self' https://<project-ref>.supabase.co`. COOP, `no-referrer`, `no-store` and `noindex` cover the whole auth site |
| **R-14** | **Partly superseded** by R-31 (sign-ups on, public links). `token_hash` + `verifyOtp`, the same answer for every account, minimum length 12 and no CAPTCHA stand |
| R-15 | **Partly superseded.** Q14 stands (the console functions now run on the auth site). Q16 is amended by R-37. Q18's one commit, no dual mode and 14-day soak stand. **The env retirement is replaced** by R-28 and R-29 |
| R-16, R-17, R-18 | **Stand.** R-17's owner question (Bash for Mira) is still open |

### 7.3 The conflicts between reports, settled

| Conflict | Settled |
|---|---|
| Do the public sign-in pages move to the second site under D? | **Yes** (R-20): the owner said "console and sign-in pages", and the Site URL host must serve only deny-listed code |
| Bastian's stock supabase-js PKCE on the console origin vs Jana's and Eero's own PKCE leg | **Our own leg** (R-23), because the owner chose memory-only. Stock PKCE is the fallback |
| Callback path: `/console/callback` vs `/console/auth/callback` | **`/console/callback`** (R-22) |
| Are both sites' clients memory-only? | **Both auth-site entries are memory-only; the main site has no client** (R-23) |
| Unlock route and codes | **`POST /api/console/unlock`, `POST /api/console/lock`; 403 `unlock_required`, 403 `password_failed`** (R-25, R-27) |
| Does `SESSION_SECRET` stay? | **Yes**, on the auth site, for the lockout key and `pwv` only (R-28) |
| Blobs keys | `auth/unlock/*` new, `auth/lockout/*` kept, `auth/stepup/*` gone (R-30) |
| Site URL with two origins | **On the auth host only**; four exact URLs; the main host appears nowhere in Supabase (R-22) |
| Step-up method: email OTP (Jana), password or Google (Wren, Dawn), neutral (Eero), console password (Bastian) | **The console password** (owner §6.1, R-26) |
| Console sign-in: email + password + Google (Eero, Wren) vs Google only (Bastian) | **Google only** (owner §6.1, R-24) |
| "Studio sign-in" on `/login` (Dawn drops it, Wren moves it) | **Only on `/console`** (R-24) |
| Footer links on every page (Wren) vs not in the wizard or Deposit received (Dawn) | **Home, planner and About only** (R-31) |
| X1 (memory-only), X2 (second Supabase project), X3 (owner habit) | **X1 plus D.** X2 would use the second free project slot, which the dev project needs. X3 breaks Invariant A |

### 7.4 Netlify Free with two sites: what Nell verifies (R-38)

Each item is answered from an official `docs.netlify.com` page (URL and read date), or marked *Unverified* with a build-time check:

1. **Cost and credits.** Does the Free plan allow a second site at no cost? Are credits pooled per team? What does one production deploy cost? Every push to `main` builds both sites unless an ignore rule skips one.
2. **One repo, two sites.** Both sites linked to the same repo and branch `main`. How the second site gets its own config: a base or package directory with its own `netlify.toml`, or a config path. Its build command (`npm run build:auth`) and its publish directory (`dist-auth/`). Name the exact file paths, so R-40 and V2-C11 can pin them.
3. **Functions per site.** How the main site deploys only `forecast` and the auth site only the console functions, `agent-job-background` and `console-reaper` (for example, separate functions directories). Do `included_files` (`.claude/**`), background functions, scheduled functions and `config.rateLimit` work on the second site on Free?
4. **Env per site.** Site-scoped vs team-shared variables. Functions scope and the secret flag on the second site. Does `URL` on the auth site equal its primary custom domain? (Guard step 1 compares `Origin` with it.) Is no console variable visible to either site's **build**?
5. **Blobs per site.** Is the auth site's `console` store separate from the main site's? Is strong consistency available? How does the owner purge `auth/*` from the main site's store after the soak (CLI or other)?
6. **Ignore rules.** The ignore-command semantics (which exit code skips the build), the commit-ref variables, the first-build behaviour, and what happens when the command fails. Rules must **fail toward building**. The auth site's inputs include `.claude/**`, because the console functions bundle the agent files.
7. **Redirects and headers per site.** A 301 from main to auth keeps the query string. A rewrite keeps the query string (`/console/callback?code=`). The auth site's catch-all rewrite to `auth.html` causes no 3xx. Each site gets its own CSP.
8. **Custom domain and HTTPS** for the second site on Free (DNS steps, HSTS).
9. **Forms.** Form detection only on the main site; switch it off on the auth site.
10. **Rollback.** An Instant rollback of one site leaves the other untouched. How the owner stops the auth site from publishing during a rollback.
11. **No deploy previews or branch deploys** on either site (D-004).
12. **What the auth site's build runs:** only deny-listed scripts (the guards and `vite build` for the two entries; no `npm test` and no proposal-editable script).

### 7.5 Owner questions still open

1. **Domain names:** the production domain (`<main-host>`) and the auth site's address (`<auth-host>`). Clients see it on the sign-in pages, so a neutral name like `account.<domain>` may read better than `console.<domain>`. A `*.netlify.app` address is free and is its own site, but looks less like your brand.
2. **Email sender (custom SMTP, needed before sign-ups open):** which provider, which sender address (for example `no-reply@auth.<domain>`), DNS records (SPF, DKIM, DMARC), and budget.
3. **Privacy and accounts:** the privacy contact email, the days to delete an account, how long to keep unused accounts (12 months recommended), and what happens to accounts that never confirm their email.
4. **The console password:** a new one, at least 16 random characters from a password manager, used nowhere else (it unlocks the console and approves every change).
5. **Sign-in link labels:** "Sign in" and "Create account" (recommended), or the literal "Log in" and "Sign up"?
6. **Deleting an account:** should it also offer to delete that client's session requests in Netlify Forms, or only on request?
7. **The Supabase region** (US East, near Netlify's Ohio functions, is recommended; the exact list is unverified).
8. **No CAPTCHA at launch;** turned on only after abuse and a security ruling. Agree?
9. **The Free-plan pause** now also blocks client sign-in, not only the console (booking still works). Act on Supabase's warning email; no keep-alive pinger. Agree?
10. **History of the v1 console:** old jobs, proposals and audit records stay on the main site and aren't moved to the new site. Agree?
11. **New keys for the new site:** a new GitHub token and a new Anthropic key for the auth site (recommended), so the old ones can be revoked after the soak?
12. **The record form:** D-009 amendment A1 inside D-009 (my ruling, R-19), rather than a new D-010?
13. **Still unanswered from earlier:** the v1 L-8 lockout purge fix; pulling the V2-C7 deny entries into the live path policy now (Bastian F-2); Bash for Mira (R-17).
14. **To do, not to decide:** turn on Google 2-Step Verification (a passkey if possible) and 2FA on your email, Supabase and SMTP accounts. If you lose your Google account after the soak, the console stays closed until you recover it. Code changes through GitHub's website still work.

### 7.6 Facts still unverified (each has a check before the cutover)

| Fact | Who checks, when |
|---|---|
| Netlify: every §7.4 item | Nell, before Wave 1 (R-38) |
| A 3xx inherits the request's fragment (RFC 9110 §10.2.2) | Bastian (page), Wave D2; Tess E2E proves R-21 regardless |
| The Google PKCE exchange gives `amr` method `oauth` on the hosted project | Owner + Tess, dev project (build plan §6 item 9) |
| `POST /auth/v1/token?grant_type=pkce` `{ auth_code, code_verifier }` works on the hosted project (seen only in source) | Jana Wave 1 (pinned version), dev-project check |
| Supabase forwards `prompt=none`, so a silent mint completes; the implicit flow can't be switched off | Dev-project check (N-8) |
| `{{ .RedirectTo }}` when a redirect falls back to the Site URL | Jana, dev project |
| MFA enrolment and verification can be switched off; Secure email change, manual linking and security notification emails exist on Free | Jana, setup checklist |
| Linking her Google sign-in to a dashboard-created user while sign-ups are off (R-32) | Owner, dev project |
| Whether `GET /auth/v1/user` counts toward the per-IP limit from Netlify (W-8) | Tess, dev project (R-35) |
| Whether Auth-only traffic counts as activity for pausing; Auth log retention on Free; whether unconfirmed users are ever cleaned up | Jana |
| Which regions are offered; the custom-domain add-on's price on Free | Jana |
| Google: `max_age`; authorized domains on the consent screen for two hosts | Jana (Google skill) |
| iPhone: where the main app's cross-origin Sign in link opens; whether a Google return and Mail links land there | Kit, a real iPhone |
| Whether `sessionStorage` is copied into a tab opened with `noopener` | Tess E2E |
| Whether a password manager scopes the console password to the exact host, or to the whole domain | Owner + Bastian, at setup |
| That hosted Supabase runs the Auth server source Jana and Bastian read | Covered by the dev-project checks above |

### 7.7 Wave D2: apply round (parallel, one message) and D3: verify

No file appears in two rows. Conrad's three files (this plan, the build plan, `docs/README.md`) were done in this round. **Dawn** owns no doc file: her copy reaches Wren's criteria now and `src/auth/copy.ts` at build time. **Jana** owns no doc file this round: her setup checklist is a build Wave 1 file, and her notes and skills are Mira's to edit.

| Agent | Owns in D2 |
|---|---|
| **Eero** | `docs/decisions.md` (D-009 row status + amendment A1 only), `docs/adr/009-supabase-auth.md`, `docs/adr/008-build-as-gate.md` (the "Related: ADR-009 / D-009" line only), `.claude/skills/system-architecture/SKILL.md`, `knowledge/software-architect/docs/supabase-auth-architecture-facts.md` |
| **Bastian** | `docs/threat-model-auth-v2.md`, `docs/04-agent-console-and-security.md` (§5.3a only), `.claude/skills/{web-app-security,llm-agent-security,privacy-pii}/SKILL.md`, `knowledge/security-expert/docs/supabase-auth-security.md` |
| **Nell** | `docs/03-architecture-netlify.md`, `.claude/skills/netlify-config-deploy/SKILL.md`, `knowledge/netlify-engineer/docs/supabase-auth-netlify-side.md`, `knowledge/netlify-engineer/docs/two-sites-one-repo.md` (new) |
| **Mira** | `CLAUDE.md` (D-009 bullet only), `.claude/agents/supabase-auth-engineer.md`, `.claude/skills/{supabase-auth,supabase-rls-profiles,google-oauth-signin}/SKILL.md`, `knowledge/supabase-auth-engineer/**`, `knowledge/orchestrator/docs/team-routing-and-decisions.md`, `docs/expert-roster.md` |
| **Wren** | `docs/plans/v2-auth-acceptance-criteria.md` |

**D3 verify (parallel, after D2):**
- **Tess:** runs `node knowledge/run-examples.mjs`, `python3 knowledge/meta-agent/examples/03-validate-team.py`, the repo `npm ci && npm run build && npm test` (v1 counts unchanged), and `git diff --name-only` (only `docs/`, `.claude/`, `knowledge/`, `CLAUDE.md`). She greps the diff for `sb_secret_`, `service_role`, `eyJ` and real-looking hosts or refs, and greps every changed file for stale `TOTP`, `aal2`, `mfa_required`, `step_up_required` and `auth/stepup` outside history or "superseded" context. Verdict: GO / NO-GO.
- **Bastian:** reviews every changed file against §7 and V2-C1…C11: consistency, "Planned" labels, sources, no secrets. Verdict: APPROVE / APPROVE WITH NOTES / BLOCK.
- **Mira (read-only):** a team-file review.

Failures go back to the file owner; then D3 runs again for the failed checks.

### 7.8 Wave D2 prompts (copy-ready; send all five in one message)

The Wave D reports live in the session scratchpad: `/tmp/claude-0/-home-user-DB-AI-agent-team/faf1a91d-39ca-5dc5-8f55-aca97ab7ddef/scratchpad/wave-d/D-{jana,bastian,eero,wren,dawn}.md`. If that folder is gone, §7 holds everything the prompts need.

#### Shared preamble (D2)

```
You are working on PhotobookingTeam in /home/user/DB-AI-agent-team. This is the Wave D2 APPLY ROUND for the planned Supabase Auth redesign. DOCS AND TEAM FILES ONLY: nothing is built, and nothing gets built now.
1. Read your own knowledge/<your-agent-name>/ folder first and prefer it over memory. Then read CLAUDE.md, docs/decisions.md, docs/plans/supabase-auth-plan.md §6, §6.1 and §7 (the Wave D rulings R-19…R-40; §7.2 says which earlier rulings they supersede; §7.6 lists the unverified facts), and docs/plans/v2-auth-build-plan.md §3 (contracts V2-C1…C11; a contract wins over prose).
2. The owner's answers decide every disputed point:
   - Supabase Free plan; client sign-ups ON; no TOTP or other MFA.
   - The console signs in with Google ONLY.
   - Option D: the console AND the sign-in pages move to their own address, a second Netlify site from the same repo (the "auth site", <auth-host>). The existing site is the "main site", <main-host>.
   - The console password (the v1 CONSOLE_PASSWORD_HASH) unlocks the console once per session after Google sign-in, and is typed again on every Approve.
   - Memory-only sessions on both auth-site entries.
   Until Eero's "D-009 amendment A1" is committed, docs/decisions.md still shows the old D-009. Write your files to match plan §7 and cite "D-009 amendment A1 (Wave D)".
3. Edit ONLY the files listed for you below. No file is listed for two agents. Anything else that needs changing goes under "Needs from others".
4. NO APP CODE: nothing under src/, netlify/, tests/, public/, supabase/, scripts/, sites/, and not index.html, console.html, auth.html, any netlify.toml, package.json, lockfiles, vite/vitest/playwright/tsconfig configs or .env*.
5. No git, no deploys, no accounts, no SQL against any real database, no Supabase MCP tools, no `npx skills add`.
6. No secrets, real keys, real project refs, real domains, real emails or client data. Placeholders only: https://<project-ref>.supabase.co, sb_publishable_EXAMPLE, https://<main-host>, https://<auth-host>, owner@example.com, "Test Client". Never write a string shaped like a Supabase secret key or a service_role JWT.
7. Facts about Supabase, Google, Netlify or browsers come from an official page cited with its URL and read date, or from the Wave D source reads cited in plan §7 (auth-js 2.120.0 and the Supabase Auth server source, as read by Jana and Bastian). If a page can't be reached, write "*Unverified: <url> not reachable from this session*". Proxy help: /root/.ccr/README.md. Items in plan §7.6 stay unverified unless you verify them yourself.
8. Label every v2 rule "Planned (D-009, not built)". Keep the v1 descriptions: the v1 console password gate is the only gate in production until the v2 cutover.
9. In your files, rewrite or mark as superseded every stale statement:
   - TOTP, aal2, mfa_required, step_up_required, auth/stepup;
   - "no Google on the console"; console sign-in with "email, password and TOTP";
   - sign-ups off at launch; a single site; "one site-wide CSP";
   - the Site URL on the production domain; three redirect URLs;
   - CONSOLE_PASSWORD_HASH and SESSION_SECRET retiring after the soak;
   - persistSession: true or sessionStorage sessions on auth.html.
10. If you have a shell, run `node knowledge/run-examples.mjs` before and after, and report both counts. If you have no shell, say so; Tess runs it in Wave D3.
11. End with a Handoff Report in the CLAUDE.md format.
```

#### D2 · Eero (software-architect)

```
<preamble>
Your files (only these):
- docs/decisions.md: only the D-009 row's Status cell, the "superseded by A1" markers on D-009's bullets, and a new "D-009 amendment A1" block at the end of D-009's section. Don't touch any other entry. This file is deny-listed for console proposals, so this is a human-reviewed commit: name it in Changed files.
- docs/adr/009-supabase-auth.md
- docs/adr/008-build-as-gate.md: only the existing "Related: ADR-009 / D-009" line. ADR-008's status stays unchanged.
- .claude/skills/system-architecture/SKILL.md
- knowledge/software-architect/docs/supabase-auth-architecture-facts.md

1. D-009 amendment A1 (plan R-19). Don't create a D-010. Keep the superseded bullets visible and prefix each with "*Superseded by A1:*". Those bullets are: Console sign-in, the aal2/TOTP sentences of Gate, Sign-ups, What replaces v1, First super_admin, Plans, and Open for the owner. The row's Status cell gains "; amended by A1 (Wave D, 2026-12-01)". A1 states:
   - Status: accepted by the owner on 2026-12-01 (plan §6, §6.1); it closes D-009's open points.
   - Supabase Free.
   - Two Netlify sites (R-20, R-21).
   - The Site URL on the auth host (R-22).
   - Memory-only sessions with our own PKCE leg (R-23).
   - A Google-only console and no MFA anywhere (R-24).
   - The gate: steps 1–5, then the unlock bound to session_id; Approve with the console password; codes unlock_required and password_failed (R-25–R-27).
   - CONSOLE_PASSWORD_HASH and SESSION_SECRET stay, on the auth site (R-28).
   - The cutover and soak with two sites (R-29).
   - Sign-ups on, with custom SMTP and launch gates (R-31).
   - The first super_admin order (R-32).
   - Plans: Supabase Free pausing locks the console and client sign-in, not booking; Netlify Free with two sites, subject to R-38.
   - Unchanged: Data, Amends D-001, Amends D-002, Keys, the 10 min / 8 h / 30 min limits, D-008 reserved.
   Paste the final A1 text into your Handoff Report so the owner can read it there.
2. ADR-009. Status: "Accepted (owner 2026-12-01; planned, not built), amended by Wave D (plan §7)". Then:
   - §2: rewrite it for the two sites, Invariant A in its two-site form (R-21, including no cross-origin redirect from the auth site and the origin check), memory-only on both entries, our own PKCE leg with stock PKCE as the fallback, /console/callback, and the W-1 finding with why D alone isn't enough (the unlock is the third layer).
   - §3: add R-35's conditional narrowing of step 4.
   - §4: contract 2.0.0 per V2-C1 and V2-C2 (the unlock and lock routes, the codes, Approve { password }), and the Blobs per V2-C8.
   - §5: modules: auth-unlock.ts replaces auth-stepup.ts; add src/auth/oauth.ts, src/content/site-origins.ts, view-callback.ts and view-unlock.ts; remove view-mfa.ts.
   - §6: limits: scrypt per unlock and per Approve stays inside 60 s; two builds per push.
   - §7: cutover per R-29.
   - §8: owner steps per R-32 and R-33.
   - Consequences.
   - Alternatives with reasons: X2, X3, D alone, S0–S3, email OTP, stock PKCE (fallback), P2, passkeys, and Google re-auth.
3. system-architecture skill:
   - the D-009 line (with A1) and the v2 map (two sites);
   - Invariant A in its two-site form; the guard order with step 6 = unlock; Approve; sessions;
   - config (site-origins.ts); the Supabase URL config; the module table;
   - the retired list (CONSOLE_PASSWORD_HASH and SESSION_SECRET no longer retire);
   - the review-checklist lines.
4. Facts note:
   - Mark the "What these facts force" bullets that changed.
   - Add the Wave D facts, each sourced: every sign-in creates a new session; the implicit flow is used when there is no code_challenge; /authorize passes non-reserved parameters through; Google's prompt values; the CAPTCHA scope; the two-free-projects limit.
5. ADR-008's Related line:
   - the console row's "TOTP codes" becomes the console-password unlock;
   - the console and the auth pages live on a second site with only deny-listed code;
   - guard:dist runs per output;
   - residual H-1 shrinks because the main site holds no console secret.
```

#### D2 · Bastian (security-expert)

```
<preamble>
Your files (only these):
- docs/threat-model-auth-v2.md
- docs/04-agent-console-and-security.md: §5.3a only; §5.3 stays the v1 truth
- .claude/skills/web-app-security/SKILL.md, .claude/skills/llm-agent-security/SKILL.md, .claude/skills/privacy-pii/SKILL.md
- knowledge/security-expert/docs/supabase-auth-security.md
Your Wave D report (W-R1…W-R8, W-1…W-9) is the base; plan §7 records what was ruled.

1. Threat model:
   - The header's list of applied rulings.
   - §2: trust boundaries for two origins (main and auth) and one Supabase project.
   - §3: the Wave D verified facts.
   - T-1: rewrite it as the three layers from plan §7 (placement, custody, unlock) with W-1, N-8 and N-10.
   - T-5: our own PKCE leg; login CSRF into her own console is harmless (Eero).
   - T-6: Confirm phone; W-7.
   - T-7: console-password brute force; the lockout; unlock 5/60 s.
   - T-8: a fake console-password prompt on the main site; D plus a password manager scoped to the host (unverified whether managers scope to the exact host or the whole domain).
   - T-9: client accounts are real now.
   - T-11: Free, no time-box; the 8 h limit and the 8 h unlock.
   - T-12: a pause also blocks client sign-in; the R-35 shared-IP check (W-8).
   - T-13: deletion by mailto; 12-month retention recommended.
   - T-14: Auth logs (retention unverified).
   - Findings W-1…W-9, N-8, N-9, N-10.
   - §5: point Q1, Q5, Q11 and Q13 to R-23, R-26 and R-31.
   - §6: the deny additions per V2-C7 / R-40; the retired names (CONSOLE_PASSWORD_HASH stays); the host pins (plus <auth-host> → site-origins.ts); env per site (R-28).
   - §7, the S-1…S-8 statuses: S-2 password stays as the unlock and Approve factor; S-5 lockout stays; S-3 sessions and CSRF go.
   - §8: residual risks (your list of 10, plus N-10).
   - Try to confirm RFC 9110 §10.2.2 (fragment inheritance on 3xx) from an official page. If you can't reach it, keep it marked unverified. R-21's "no cross-origin redirect" stands either way.
2. docs/04 §5.3a: rewrite it to match.
3. web-app-security: the planned v2 block (two sites, CSP per site, unlock, codes, no CSRF token, Bearer only).
4. llm-agent-security: the planned v2 deny additions from V2-C7, and the review checks:
   - links to the auth site only through site-origins.ts, as plain anchors;
   - no Supabase host or auth-host literal in proposable files;
   - no password prompt anywhere except /console on the auth site;
   - no MFA calls anywhere.
   This replaces "no link to /login or /signup while sign-ups are off".
5. privacy-pii: client accounts are on; the processors (Supabase, the SMTP provider); deletion by a mailto request (never Netlify Forms); retention; Auth logs with IPs.
6. Your note: bring it in line with the above.
Needs from others: list anything that touches files outside your list.
```

#### D2 · Nell (netlify-engineer)

```
<preamble>
Your files (only these):
- docs/03-architecture-netlify.md
- .claude/skills/netlify-config-deploy/SKILL.md
- knowledge/netlify-engineer/docs/supabase-auth-netlify-side.md
- knowledge/netlify-engineer/docs/two-sites-one-repo.md (NEW)
Do not edit netlify.toml or .env.example.

1. Research first (plan R-38, checklist §7.4). Answer all 12 items from official docs.netlify.com pages, with the URL and read date for each, in the new note two-sites-one-repo.md. Mark each item "verified" or "*Unverified: …*".
   Then propose the mechanism, with exact file paths:
   - where the auth site's config file lives and how the site points at it;
   - its build command (npm run build:auth) and publish directory (dist-auth/);
   - how functions are split, so the main site deploys only forecast and the auth site only the console functions, agent-job-background and console-reaper;
   - the ignore command for each site (it must fail toward building, and .claude/** counts as an auth-site input);
   - how the owner stops the auth site from publishing during a rollback;
   - how the main site's v1 Blobs auth/* keys get purged after the soak.
   If Free can't host a second site, or the functions can't be split, say so at the top of your report. That stops the build (D-005).
2. docs/03:
   - §2: the diagram with two sites.
   - §5: the env table split per site (V2-C4 / R-28), with CONSOLE_PASSWORD_HASH and SESSION_SECRET permanent on the auth site, and the retirement table fixed.
   - §6: the planned config for both sites (V2-C6 and V2-C11: CSP per site, headers, the main → auth 301s, the auth site's catch-all with no cross-origin redirect, no SW on the auth site, Forms detection off there).
   - The Free-plan impact: two builds per push, the ignore rules, credits.
3. netlify-config-deploy skill: a "Planned (D-009, not built): two sites" section, kept short.
4. supabase-auth-netlify-side.md: fix the stale parts (Site URL, redirect URLs, env, CSP).
Report: your answer to every §7.4 item, and the proposed paths, so the orchestrator can re-pin V2-C7, V2-C9 and V2-C11.
```

#### D2 · Mira (meta-agent)

```
<preamble>
Your files (only these):
- CLAUDE.md: the D-009 bullet only. It is deny-listed, so this is a human-reviewed commit: name it.
- .claude/agents/supabase-auth-engineer.md
- .claude/skills/supabase-auth/SKILL.md, .claude/skills/supabase-rls-profiles/SKILL.md, .claude/skills/google-oauth-signin/SKILL.md
- knowledge/supabase-auth-engineer/** (the docs, and examples/03-redirects-and-pkce.mjs only if needed)
- knowledge/orchestrator/docs/team-routing-and-decisions.md: the D-009 row
- docs/expert-roster.md: the S28 line and definition

1. Replace CLAUDE.md's D-009 bullet with exactly this text:
- D-009 **Planned, not built** (amended by A1, Wave D). Accounts and roles with **Supabase Auth** (Free plan). Clients sign up and sign in with email and password or Continue with Google; sign-ups are on. `profiles.role` (`user` default, `super_admin`) under RLS decides who may use the Agent Console: **only `super_admin`**, checked by every `/api/console/*` function on every request. The console and the sign-in pages live on **their own address, a second Netlify site from this repo** that serves only deny-listed code and holds the console secrets. The owner signs in to the console with **Google only**, unlocks it with the **console password** (`CONSOLE_PASSWORD_HASH`, kept), and types it again on every Approve. No TOTP or other MFA; sessions live in memory only. The app holds **only the Supabase project URL and the publishable key**, in `src/content/supabase-config.ts` (deny-listed; no `SUPABASE_*` env vars); never a secret key or a `service_role` key. **Bookings stay in Netlify Forms** (D-002); Supabase holds account data only. **D-008 is reserved** for the owner's sign-off on ADR-008. Until the v2 cutover commit (after QA GO and security APPROVE), the v1 console password gate is the only gate in production. Plans: `docs/plans/supabase-auth-plan.md` §5 and §7, and `docs/plans/v2-auth-build-plan.md`. `CLAUDE.md` is deny-listed for console proposals, so this line changes only through a human-reviewed commit.
2. Jana's agent file (Responsibilities and Rules):
   - no MFA calls anywhere;
   - a Google-only console; memory-only clients on both auth-site entries; our own PKCE leg (src/auth/oauth.ts);
   - the auth site serves only deny-listed code;
   - the unlock and Approve password belong to agent-console-engineer, not to her;
   - keep every existing rule.
3. The three skills, in line with plan §7 and V2-C3/C4/C5/C9/C10:
   - supabase-auth: two sites, memory-only, the PKCE leg, the Site URL and the four URLs, email templates with {{ .RedirectTo }}, no MFA, sign-ups on with SMTP, rate limits, Free limits.
   - supabase-rls-profiles: R-32's first-super_admin order; the SQL is unchanged; with sign-ups on, the metadata test matters more.
   - google-oauth-signin: Google on both entries through our own leg; Google only on the console; the prompt facts (none, consent and select_account only; no Google auth_time in the Supabase JWT); the consent screen with two hosts (unverified); the installed iPhone app (R-37).
4. Jana's notes 02, 03, 05 and 06, plus any other that is stale. Add the facts she verified in Wave D, each with its source (from her report §0–§4):
   - every sign-in creates a new session;
   - reauthenticate can't serve as a step-up;
   - sign-ups off blocks a first Google sign-in;
   - the implicit flow is used without a code_challenge, and /authorize passes non-reserved parameters through;
   - no option turns off the BroadcastChannel when persistSession is true;
   - exchangeCodeForSession can't take our own verifier;
   - the rate-limit table, the OTP limits and the CAPTCHA scope;
   - Free: log retention 1 day, two projects.
5. Example 03, only if it contradicts the rulings (it does today):
   - REDIRECT_PATHS becomes the four R-22 URLs on https://<auth-host>;
   - the gate table gains "super_admin without an unlock → 403 unlock_required" and "super_admin with an unlock → 200".
   It must keep passing. You have no shell, so say so; Tess runs it in D3.
6. The routing note's D-009 row and the roster's S28 text: TOTP becomes the console-password unlock; mention the two sites.
```

#### D2 · Wren (ux-designer-apple-hig)

```
<preamble>
Your file (only this): docs/plans/v2-auth-acceptance-criteria.md
Base: your Wave D report and Dawn's Wave D report in the scratchpad (D-wren.md, D-dawn.md), as ruled in plan §7. Where they differ from §7, §7 wins:
1. Two sites (R-20, R-21, R-37):
   - The public links are absolute anchors to the auth site, in a footer nav on home, the planner and About only. They are NOT on the wizard or Deposit received (R-31 narrows your PL-1, for Dawn's reason).
   - The auth pages are outside the PWA's scope. Rewrite AP: the main app's Sign in link leaves the app, and where it opens on the iPhone is unverified (Kit's device check). Your navigator.standalone rules apply on the main site only.
2. Console sign-in (R-24): Continue with Google ONLY. No email or password fields, no "Forgot your password?", no MFA views. "Studio sign-in" is the /console h1 only; /login has no studio line.
3. New section AU, the unlock screen. GET /agents → 403 unlock_required shows:
   - one field, "Console password", autocomplete="current-password" (your call on a hidden username field for password managers);
   - primary "Unlock", secondary "Sign out";
   - one generic message for a wrong password and for a lockout (403 password_failed), with the input kept (SC 3.3.7);
   - nothing shown before a 200.
   A client account never sees this screen, because the role check runs first.
4. Approve (R-26): keep your AM-R frame (R-1…R-6) with ONE method, the console password field, always asked and always empty when it opens. Delete A2 (Google), B (emailed code) and every TOTP row. Errors:
   - 403 password_failed → an inline message, focus on the field;
   - 403 unlock_required → the unlock screen;
   - 403 role_required → AN;
   - 401 session_expired → the 8 h screen;
   - 503 → stay on the sheet.
5. AE table:
   - add unlock_required and password_failed;
   - delete mfa_required and step_up_required;
   - add the 204 from unlock and from lock;
   - idle sign-out calls lock first.
6. Keep your Wave D changes that §7 accepts:
   - AS live, with AS-9 as the closed state;
   - AC-10 confirm on tap (the recovery link too);
   - AL-3b as a conditional;
   - AN as the common case, with a plain client account;
   - AX with the mailto deletion request;
   - the gates before sign-ups open;
   - the WCAG and screen-reader deltas, minus anything about A2, B or TOTP.
7. Copy slots (§7 of your file):
   - Paste Dawn's Wave D keys: the signUp intro, the nav labels, the privacy-section pointer, auth.unavailable.booking.
   - Paste your own W table, minus the recheck.google.* and recheck.email.* keys.
   - Write the unlock and Approve slots for "your console password". Rewrite Dawn's variant A without "or sign in with Google", and mark each "Dawn confirms at build".
   - Remove the unused auth.mfa.* and studio reset keys.
8. Update the "Rulings applied" table to list R-19…R-40 where they apply. Keep the "contract wins" sentence.
```

### 7.9 Late rulings from the D2 round (orchestrator)

- **R-41 (Bastian N-11, Low):** if `<auth-host>` is a subdomain of the main domain, the two sites are same-site. Backstop: `document.domain` joins the V2-C7 isolation forbidden list, and the auth site sends `Origin-Agent-Cluster: ?1` on every response (V2-C6). A `*.netlify.app` or other unrelated auth host is also acceptable; the owner picks (plan §7.5 question 1).
- **R-42 (Bastian N-10 follow-up):** `<auth-host>` must be the auth site's **primary** domain. Netlify's automatic redirects (domain alias or `*.netlify.app` → primary, HTTP → HTTPS) must stay on the auth site's own hosts; Nell confirms in R-38, and Tess's `curl -I` test checks every auth-site host answers without a cross-origin redirect.
- **R-43:** the main site's `npm run build` stays as ADR-008 H-1 (typecheck, `guard:src`, `vite build`, `guard:dist`; no tests in the Netlify build). V2-C11 corrected.

### 7.10 R-38 result: two sites on Netlify Free (Nell, D2)

Answered from 22 official Netlify pages (`knowledge/netlify-engineer/docs/two-sites-one-repo.md`). **Viable but tight.**

- **Credits:** Free is 300 credits a month, a hard limit; running out pauses **every** project, booking included. A production deploy costs 15 credits per site; failed deploys, rollbacks, previews and forms cost nothing. A push that builds both sites costs 30. With per-site `ignore` rules from day one, docs-only pushes cost 0 and most Approves build one site.
- **Planning cap (owner decision, D-005):** about 150 deploy credits a month (about 10 single-site or 5 two-site pushes), leaving room for bandwidth. If exceeded: batch more, or move to a paid credit plan (price unverified). Batching approvals (CLAUDE.md rule) matters more than before.
- **Layout P (proposed, Eero re-pins V2-C7, V2-C9 and V2-C11 in build Wave 0):** no root `netlify.toml`; package directories `sites/main` and `sites/auth`, set in the Netlify UI; functions split into `netlify/functions/` (main: forecast only) and `netlify/functions-auth/` (console, job runner, reaper); per-site ignore scripts that fail toward building. New deny paths for Bastian: `sites/**`, the ignore scripts, `vite.config.auth.ts`, `netlify/functions-auth/**`.
- **Verified:** env vars are per site on Free (scopes and shared variables are paid), Blobs are per site, query strings survive redirects, Forms detection is per site, rollback is per site, custom subdomains work on Free, background and scheduled functions run on Free (scheduled only on published deploys).
- **Still unverified:** whether a root `netlify.toml` also applies to the second site (so it must move), bundling of imports from outside a functions directory, header precedence, HSTS, exact prices.

### 7.11 D3 security review: rulings and the pre-Wave-0 list (Bastian, APPROVE WITH NOTES)

The Wave D docs change was approved for `main`. Its verdict and full findings are in Bastian's D3 report. **No build wave starts until these are fixed and the owner has reviewed the deny-listed `docs/decisions.md` and `CLAUDE.md` diffs herself:**

- **M-1 (Medium):** old v1 deploys keep the env values they were built with. So the auth site gets a **new** GitHub token, a **new** Anthropic key, a new `SESSION_SECRET` and a new `JOB_INVOKE_SECRET` (**required**, not recommended). At the end of the soak the owner **revokes** the main site's old GitHub token and Anthropic key. Owner question §7.5 Q11 (recommended: yes). Files: build plan, R-28, ADR-009, threat model, docs/03, Nell's note.
- **M-2 (Medium):** docs/03 §6 still describes one site. Nell rewrites it with the two per-site files (the auth site's `/*` → `/auth.html` catch-all, headers on `/*`, the main site's 301 and 404 block).
- **M-3 (Medium):** pin R-41 in V2-C6 and V2-C7 (`Origin-Agent-Cluster: ?1`; `document.domain` added to the isolation list). The auth site also keeps v1's `X-Frame-Options`, `nosniff`, `Permissions-Policy` and HSTS headers.
- **M-4 (Medium):** the "host appears in no other file" rule must be scoped. The per-site `netlify.toml` files name their own hosts (pinned by the CSP and redirect guards), `dist/` may hold `https://<auth-host>` only as a bare origin and anchor targets, and `dist-auth/` may hold both hosts. Update V2-C7, ADR-008, web-app-security and llm-agent-security to match.
- **Origin check (V2-C1):** compare `Origin` with the deny-listed `AUTH_ORIGIN`, and fail closed if `process.env.URL !== AUTH_ORIGIN` (enforces R-42).
- **Blobs purge:** a Netlify personal access token kept on any site is **rejected**: it covers the whole account and on Free the build can read it. The owner purges the main site's old `auth/*` keys from her own computer (Netlify CLI logged in as herself, or the UI if it offers this; Nell verifies before the soak ends). If neither path exists, the keys are left as they are (they become inert once the old credentials are revoked, and hold no PII), but only with the owner's sign-off written into the runbook.
- **Deny paths (approved):** `/^sites\//`, `/^scripts\//`, `/(^|\/)vite\.config\./` (likewise for nested vitest, playwright and tsconfig configs), `/^netlify\//`. The read-deny follows `_lib`: `/^netlify\/functions[^/]*\/_lib\/auth/` plus the backstop `/^netlify\/functions[^/]*\/_lib\/[^/]*(supabase|stepup|unlock)/`. The server-runtime guard also scans `netlify/functions-auth/`. The auth site's ignore rules never skip a path its functions import.
- **Low items:** L-1 (README lines 17 and 46), L-3, L-4 (Nell's skill wording), L-5, L-6, L-7 (strip `[skip netlify]`-style tokens from agent commit summaries; this applies to v1 too), L-8. These are fixed in the same pre-Wave-0 round.
