# Supabase Auth: team and docs plan (orchestrator)

Author: Conrad (orchestrator) · 2026-12-01 · Status: **ready to dispatch. Docs and team only: nothing in the app is built.**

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
| **Mira** | `python3 knowledge/meta-agent/examples/03-validate-team.py`. Check that every `skills:` entry exists, only the orchestrator has `Agent(...)`, it lists all 14 specialists, and every new note has a source link | "Team is consistent", 15 agents, 30 skills |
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
- [ ] **No app files changed**; app `build` and `test` still green; no secret-shaped strings; no Supabase or Google project created
- [ ] QA **GO** · Security **APPROVE** (or WITH NOTES) on the docs
- [ ] One commit, fast-forward push to `main`; the owner report lists the open questions below

### 4.2 Open questions for the owner (to answer before the build)

1. **Accept D-009** as drafted (§1.3), with **D-008 reserved** for your sign-off on ADR-008?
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

*Empty until Wave B1. Conrad records each Q1–Q18 ruling here, with the agent reports it rests on.*
