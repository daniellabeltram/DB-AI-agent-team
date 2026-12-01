# Supabase Auth: team and docs plan (orchestrator)

Author: Conrad (orchestrator) · 2026-12-01 · Status: **Wave A done (HEAD `8dfb229`); Wave B1 rulings in §5; B2 and C next. Docs and team only: nothing in the app is built.**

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

| # | Topic (your point) | Ruling | Why |
|---|---|---|---|
| **R-1** | Where the URL and publishable key live (point 1, Q17) | **One deny-listed file, `src/content/supabase-config.ts`** (constants only, no imports), imported by the browser auth code **and** the server auth module. **No `SUPABASE_*` env vars at all.** This overrides my lean | One source of truth, reviewed by a human commit like `payment-links.ts`, and the guards can pin its host. The key isn't secret, so env buys nothing. Two copies would need a match check. Eero and Nell both recommend it. The file joins `SERVER_RUNTIME_SOURCES` (already ⊆ `WRITE_DENY`) |
| **R-2** | How functions verify the token (point 2, Q2) | **`jose` (exact pin), wrapped in our own checks.** `jwtVerify(token, createLocalJWKSet(jwks), { algorithms: ["ES256"], issuer: "<url>/auth/v1", audience: "authenticated", clockTolerance: 30 })`. The JWKS is fetched with the injected `deps.fetch` and cached module-wide for ≤ 10 min. An unknown `kid` triggers at most **one refetch per 60 s**. Pre-checks: one Bearer header, ≤ 4 KB, three segments, `alg` = ES256 and `kid` present before any fetch. Post-checks: `role === "authenticated"`, `sub` a UUID, `session_id` present, `is_anonymous !== true`, the 8 h absolute limit (R-6). **No `getClaims` and no supabase-js on the server.** `GET /auth/v1/user` (via `deps.fetch`) on **every POST route** | `jose` is the vetted library Supabase itself shows (Eero). The wrapper adds the checks `getClaims` skips (Quinn, Mira, Bastian T-3). The fetch-storm cap is Quinn's. The injected fetch makes it testable (Tess). It satisfies all four reports |
| **R-3** | Console token custody (point 3, Q1) | **B+, Eero's version: `console.html` with `persistSession: false` (memory only, no `BroadcastChannel`) and NO Google sign-in on the console.** The owner signs in there with **email + password + TOTP**. Bastian's other controls all apply: an isolated entry whose import closure is guard-checked; COOP `same-origin`; `Referrer-Policy: no-referrer`; refuse to run when `window.opener` is set; aal2 everywhere; 8 h absolute; 10 min JWT; single-use step-up. **Quinn's custom storage adapter is rejected**: with `persistSession: true` the session is still broadcast (N-1). **Google stays on the public `auth.html` pages** (`flowType: "pkce"`, `sessionStorage`, its own `storageKey`). Those sessions are treated as exposed: they are aal1, and the console refuses aal1. **No MFA challenge or verify ever runs outside `console.html`**, so an aal2 session never exists on a broadcasting page. That covers a TOTP user's password reset too (V2 plan §6 item 7). **Option D** (a separate console origin) is the fallback if the T-1 isolation tests fail. Option C is not used | Without a redirect leg, Bastian's custom PKCE helper is unnecessary, which means less deny-listed crypto code. The no-MFA-outside-console rule closes a hole I found while merging: a password reset with MFA on `auth.html` would have produced a broadcast aal2 session with a fresh `totp` entry. Owner impact: owner question 7 |
| **R-4** | Server module naming (point 4, Q15) | **Every server auth module is `netlify/functions/_lib/auth-*.ts`:** `auth-supabase.ts` (verifier, `/auth/v1/user`, role read), `auth-guard.ts` (`guardConsoleRequest(req, deps, { level })`, including `checkSameOrigin` moved from `csrf.ts`), `auth-stepup.ts`. `READ_DENY` gains the backstop `/^netlify\/functions\/_lib\/[^/]*(supabase\|stepup)/`. At cutover, `_lib/auth.ts` and `_lib/csrf.ts` are deleted (`auth.ts` stays only under fallback (b)). Eero's `_lib/supabase-auth.ts` and `_lib/console-guard.ts` names are replaced | The existing `_lib/auth*` read-deny then covers them without a new rule (Bastian, Quinn) |
| **R-5** | Step-up record and Approve order (points 5 and 11, Q5) | **(a) TOTP, single-use. Quinn's key format:** `auth/stepup/<sha256(session_id + ":" + totpTimestamp)>` = `{ usedAt }`, written with `onlyIfNew`; the reaper deletes records older than 15 min. **Approve order:** guard 1–6 (R-8) → **step-up freshness check** (the newest `amr` entry with method `totp` or `mfa/totp`; ≤ 300 s old, ≤ 60 s in the future; a `string[]` `amr` fails closed) → body (strict `{}`) → proposal (404) → pending (409) → **consume the step-up** (`onlyIfNew`; on conflict 403 `step_up_required`) → 60 s lock → policy and content re-run → commit → audit with `actorId`. A failed commit (409 stale, 422) still spends the step-up. **Fallback (b)**, the v1 step-up password, only if the build can't prove the `amr` behaviour on the real project | Quinn's key makes "one verification ⇒ at most one Approve" a single conditional create, with no read-modify-write. Quinn's order doesn't burn the code on a 404/409, and it still consumes before the lock and before GitHub, which was Bastian's requirement. A replay of the same verification hashes to the same key and is refused |
| **R-6** | JWT expiry and idle (point 6, Q12) | **JWT expiry 10 min** (dashboard). **8 h absolute** enforced by the server from the oldest `amr` timestamp. **30 min idle sign-out in the console UI** (it wipes the memory client; a UX safeguard, not a server control). Sign out uses `signOut({ scope: "global" })`, falling back to `local` when offline. On Pro, also set the time-box (8 h) and inactivity timeout (30 min) as defence in depth. Mira's notes and skill change from 15 min and `local` | 10 min is inside Supabase's recommended 5–60 min range. Nothing in the docs ties 15 min to Free. It limits how long a revoked GET-route token lives |
| **R-7** | `/me` route (point 7) | **Dropped.** The console tells the cases apart from `GET /api/console/agents`: 403 `role_required` means the not-owner screen; 403 `mfa_required` means it calls `mfa.listFactors()` and shows enrol or verify; 200 means the app | One less route and no exception level in the guard (Quinn). Tess's completeness guard covers every route anyway |
| **R-8** | Error codes and guard order (point 8) | Guard: 1 same-origin (403 `forbidden`) → 2 Bearer shape (401 `unauthorized`) → 3 local verify + post-checks (401 `unauthorized`; 401 **`session_expired`** when past 8 h) → 4 on POST, `/auth/v1/user` (401 `unauthorized`) → 5 role read (403 **`role_required`**) → 6 `aal2` (403 **`mfa_required`**) → handler. On Approve: 403 **`step_up_required`** (R-5). JWKS, Auth or REST unreachable or 5xx: 503 **`auth_unavailable`**, fail closed. Every 401 carries `WWW-Authenticate: Bearer`. **Removed:** `csrf_failed`, `login_failed` (kept under (b)). `upstream_error` keeps its v1 meaning (GitHub and Claude) | Separate `mfa_required` and `step_up_required` codes drive different screens (Quinn, Wren). `session_expired` tells the UI not to retry a refresh. `auth_unavailable` lets the runbook separate "Supabase is down or paused" (T-12) from GitHub trouble (Bastian). Role before MFA, so a non-owner never learns that MFA exists |
| **R-9** | Site URL (point 9, N-3) | **Site URL = `https://<production-domain>/auth/callback`**, a page served by deny-listed `auth.html` (never `/`). Redirect allow-list: exactly `/auth/callback`, `/auth/confirm`, `/auth/reset-password` on the production domain. No wildcards, no preview URLs, and `localhost` only in a separate dev project | Any path on the host is a valid redirect target, so the fallback must land in reviewed code |
| **R-10** | v1 finding L-8 (point 10) | **A separate v1 fix, not part of this docs change and not waiting for v2.** Quinn: the reaper also purges expired `auth/lockout/*` (human commit to deny-listed `_lib/jobs.ts`); Tess: a test; Bastian: a short re-review. Dispatch it whenever the owner wants (owner question 15). At v2 cutover, every `auth/lockout/*` and `auth/sessions/*` record is purged anyway | It's a live v1 retention gap; folding it into a docs commit would hide a code change |
| **R-11** | Q3 role read | `GET <url>/rest/v1/profiles?select=role&id=eq.<sub>` with `apikey: <publishable>` and the user's Bearer, through `deps.fetch`, on every request. `sub` is UUID-checked before it goes into the URL. Exactly one row with `super_admin` passes. No Custom Access Token hook. A JS-side role cache is not allowed | Eero, Tess (the role-revoked test only works with a per-request read) |
| **R-12** | Q4 profiles SQL | Bastian's four corrections are final: `revoke all` then `grant select` to `authenticated` only; a `security invoker` role-guard trigger on insert and update that passes only `current_user = 'postgres'`; **`handle_new_user()` moves to a `private` schema** with `insert … values (new.id, 'user') on conflict (id) do nothing`, execute revoked, no metadata; the lint rules. Mira's fixture currently creates the function in `public` without `on conflict`, so she fixes it in B2 | Each rule closes one T-2 vector and has its own test |
| **R-13** | Q6, Q7 headers | No CSRF token; keep `Sec-Fetch-Site` and `Origin`; Bearer only, no cookie fallback, no dual mode, no CORS headers. **One site-wide CSP** = v1 with `connect-src 'self' https://<project-ref>.supabase.co`. A per-path CSP is not used (two CSP headers would intersect and the gain is small, because `guard:dist` already keeps the host to the isolated chunks). COOP `same-origin` + `Referrer-Policy: no-referrer` + `no-store` + `noindex` on `/console*`, `/auth/*`, `/login`, `/signup`, `/account` | Nell, Bastian, Kit. A simple policy is easiest to guard (Tess: `lib.mjs:637`) |
| **R-14** | Q8, Q9, Q10, Q11, Q13 | PKCE on `auth.html`. Confirm and recovery emails use **`token_hash` + `verifyOtp` on `/auth/confirm`**, which works in any browser context (Mira, Kit). Every response is the same whether or not the account exists. Minimum password length 12. No CAPTCHA. **Sign-ups OFF at launch** (Bastian, Dawn, Wren, Kit agree); `/signup` shows a closed state; **the public site has no Log in or Sign up link**. Custom SMTP is needed only when sign-ups go on | The owner still decides (owner question 3); the build supports both |
| **R-15** | Q14, Q16, Q18 | Q14 as Quinn: every `/api/console/*` route runs the guard; `forecast` is public; the background function keeps `JOB_INVOKE_SECRET`; `actorId` on job, proposal and audit; any super_admin may view and cancel jobs. Q16 as Kit: SW bypass for `/auth/*` and for any same-origin GET with `code`, `token_hash`, `access_token`, `refresh_token`, `error`, `error_code` or `error_description`; the owner uses a normal browser tab for `/console`; installed app: email and password first, Google second. Q18: **one human cutover commit, no dual mode, 14-day soak** with `CONSOLE_PASSWORD_HASH` and `SESSION_SECRET` left set (for Instant rollback), then delete them, disable the legacy keys and purge the `auth/` keys | Eero chose 14 days, Quinn 7. Leaving two unused env vars set costs nothing, and the owner can shorten it (owner question 11) |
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

These replace §4.2 for the owner report; §4.2 stays as the original list.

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
