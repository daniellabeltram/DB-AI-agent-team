# 04 · Agent Console: design, security and long-running jobs

> **Updated by [decisions.md](decisions.md):** Approve commits **straight to `main`** (D-004); fine-grained token (D-006); Netlify Free plan (D-005); bookings live in **Netlify Forms** and no function or agent reads them (D-002).

The Agent Console is a page inside the deployed app (`/console`) that:

1. **lists every agent** in `.claude/agents/` with its name, model and personality
2. **lets the photographer chat** with any agent. The Claude API is called **only from a Netlify Function**, with the key in an environment variable
3. lets an agent **propose code changes**, which are **committed to GitHub only after the user clicks Approve**. The commit to `main` triggers a Netlify redeploy

Sources: [Claude Code subagents](https://code.claude.com/docs/en/sub-agents), [Claude streaming](https://platform.claude.com/docs/en/build-with-claude/streaming), [Claude tool use](https://platform.claude.com/docs/en/agents-and-tools/tool-use/overview), the Claude API reference skill (model table cached 2026-11-03), [GitHub contents API](https://docs.github.com/en/rest/repos/contents), [GitHub Git trees API](https://docs.github.com/en/rest/git/trees), [GitHub fine-grained PATs](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens), [GitHub REST rate limits](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api), [OWASP Top 10 for LLM Applications 2025](https://genai.owasp.org/llm-top-10/), plus the Netlify sources in [03](03-architecture-netlify.md).

---

## 1. Reading agents from `.claude/agents`

Agents use the Claude Code subagent format: **Markdown with YAML frontmatter**, stored in `.claude/agents/` in the project.

| Frontmatter field | Required | Console use |
|---|---|---|
| `name` | ✓ | Card title and id (≤ 256 chars, no `:`) |
| `description` | ✓ | Card subtitle: "when to use this agent" |
| `model` | — | `sonnet`, `opus`, `haiku`, `fable`, a full model ID such as `claude-opus-5-5`, or `inherit`. If omitted, it inherits the parent's model |
| `tools`, `disallowedTools` | — | Shown as badges. The console grants only its own tools (§4), not Claude Code tools |
| `effort` | — | `low` / `medium` / `high` / `xhigh` / `max`, passed as `output_config.effort` |
| `color` | — | Card accent (`red`, `blue`, `green`, `yellow`, `purple`, `orange`, `pink`, `cyan`) |
| body (Markdown) | — | The agent's **system prompt** |

**Personality.** There is no `personality` frontmatter field. **Convention for our team:** every agent body starts with a `## Personality` section of 1–3 sentences. The console shows that section on the card, and the whole body is used as the system prompt. Unknown frontmatter keys may not be safe in Claude Code, so don't add a custom `personality:` key.

```markdown
---
name: golden-hour-analyst
description: Tunes the shoot-day score and golden-hour logic. Use for weather, light and scoring questions.
model: sonnet
effort: medium
color: orange
---

## Personality
Calm, data-driven outdoor photographer who explains light in plain language.

## Responsibilities
...
```

**How the function reads them:** `netlify.toml` → `[functions] included_files = [".claude/agents/*.md"]` bundles the files into the function, which parses them with a YAML frontmatter parser (e.g. `gray-matter`). Agent definitions only change through commits, and each commit redeploys, so the bundled copy is always current.

**Model alias → Claude API model ID** (from the Claude API reference; pricing per million input/output tokens):

| Alias | API model ID | Price in / out | Notes |
|---|---|---|---|
| `opus`, `inherit`, omitted | `claude-opus-5-5` | $4 / $20 | Default. Thinking always on; effort default **medium** |
| `sonnet` | `claude-sonnet-5-5` | $2 / $10 | Good default for most team agents (cheaper, fast) |
| `haiku` | `claude-haiku-5-5` | $0.10 / $0.50 | Classification, summaries, cheap checks |
| `fable` | `claude-fable-5-2` | $8 / $40 | Only if explicitly chosen; long turns |
| full ID | as written | — | Validate against an allow-list of known IDs |

API details the team must know (current models):

- **Forced `tool_choice` (`any` / `tool`) returns a 400** on Opus 5.5, Sonnet 5.5 and Fable 5.2. Use `tool_choice: {type: "auto"}`, tell the agent in the system prompt when to call `propose_changes`, and set `strict: true` on the tool.
- **Thinking:** use `thinking: {type: "adaptive"}` (or omit it). On Opus 5.5, `{type: "disabled"}` and `budget_tokens` return 400. Control depth with `output_config: {effort: ...}`.
- **No assistant prefill** on these models.
- **Refusals:** always check `stop_reason === "refusal"` before reading content. For Opus 5.5 and Sonnet 5.5, enable server-side fallbacks (`client.beta.messages…` with beta `server-side-fallback-2026-07-01` and `fallbacks: "default"`) and show the user if a fallback model answered.
- **Prompt caching:** put the agent's system prompt first and mark it `cache_control: {type: "ephemeral"}`. Every chat turn re-sends it, so caching cuts cost.

## 2. Chat (streaming, synchronous function)

`POST /api/console/chat` with `{ agent: "golden-hour-analyst", messages: [...] }` returns a stream of Server-Sent Events.

```ts
// netlify/functions/console-chat.mts  (sketch, not final code)
import Anthropic from "@anthropic-ai/sdk";
import type { Config, Context } from "@netlify/functions";
import { requireSession } from "./_lib/auth";
import { loadAgent } from "./_lib/agents";
import { checkBudget, recordUsage } from "./_lib/budget";

const client = new Anthropic(); // reads ANTHROPIC_API_KEY from process.env (server only)

export default async (req: Request, context: Context) => {
  await requireSession(req);            // 401 if no valid session cookie
  const { agent: agentName, messages } = await req.json();
  const agent = loadAgent(agentName);   // 404 if unknown
  await checkBudget();                  // 429 if daily token budget spent

  const stream = client.messages.stream({
    model: agent.apiModel,
    max_tokens: 4000,
    output_config: { effort: agent.effort ?? "low" },
    system: [{ type: "text", text: agent.systemPrompt, cache_control: { type: "ephemeral" } }],
    messages,
  });

  const enc = new TextEncoder();
  const body = new ReadableStream({
    async start(controller) {
      const send = (event: string, data: unknown) =>
        controller.enqueue(enc.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      try {
        for await (const ev of stream) {
          if (ev.type === "content_block_delta" && ev.delta.type === "text_delta") send("text", ev.delta.text);
        }
        const final = await stream.finalMessage();
        await recordUsage(final.usage);
        send("done", { stop_reason: final.stop_reason });
      } catch (err) {
        send("error", { message: "Agent request failed" }); // never echo keys or raw upstream errors
      } finally {
        controller.close();
      }
    },
  });
  return new Response(body, { headers: { "content-type": "text/event-stream", "cache-control": "no-store" } });
};

export const config: Config = {
  path: "/api/console/chat",
  method: "POST",
  rateLimit: { windowLimit: 20, windowSize: 60, aggregateBy: ["ip", "domain"] },
};
```

The browser reads the stream with `fetch()` plus a `ReadableStream` reader, not `EventSource`, because this is a POST. It renders the Markdown **after sanitizing** it (OWASP LLM05 *Improper Output Handling*).

**Time budget.** A chat turn must finish inside the **60 s synchronous limit**. Use `effort: "low"` for chat, a modest `max_tokens`, and trim history to the last N turns. If the user asks for real work ("refactor the planner page"), the UI suggests **"Run as job"** (§6).

The chat history lives in the browser (`sessionStorage`) and is sent with each request. Alternatively, keep it in Blobs under `chats/<sessionId>/` so it survives reloads. Either way, don't store client PII in chats (§7.6).

## 3. Change proposals (agent tools)

Agents never write to GitHub. They get exactly these **client tools**, which our function implements:

| Tool | What it does | Guardrails |
|---|---|---|
| `list_files(prefix)` | Lists repo paths (GitHub Git trees API, recursive) | Results filtered by the read allow-list |
| `read_file(path)` | Reads a file at `main` HEAD (contents API, read) | Path allow-list; files ≤ 1 MB; text only |
| `propose_changes({ summary, files[] })` | Saves a **proposal**; it does **not** commit | Validated server-side (§5.2); stored as `pending` |

`propose_changes` input schema (`strict: true`, `additionalProperties: false`):

```json
{
  "summary": "string, ≤ 500 chars: what and why",
  "files": [
    { "path": "src/lib/score.ts", "action": "update", "content": "full new file text" },
    { "path": "docs/scoring.md", "action": "create", "content": "..." },
    { "path": "src/old.ts", "action": "delete" }
  ]
}
```

On each `tool_use`, validate the parsed input against the schema before running anything. If you stream with `eager_input_streaming: true`, the API no longer validates tool input for you, so check `stop_reason` for `max_tokens` and `refusal` first. If validation fails, return an `is_error: true` tool result so the agent can retry.

The proposal is saved to Blobs (`proposals/<id>`) with `{ agent, summary, files, baseCommitSha, status: "pending", createdAt }`. The function computes a **unified diff** against `baseCommitSha` and the console shows it as escaped text with a file list. Nothing is rendered as HTML.

## 4. Approve → commit → redeploy

`POST /api/console/proposals/:id/approve` (session cookie and CSRF token required):

1. Load the proposal and check that `status === "pending"`.
2. **Re-validate every path and size on the server** (§5.2). Never trust the earlier check or anything the browser sends.
3. Get `main`: `GET /repos/{o}/{r}/git/ref/heads/main`. If the head moved since `baseCommitSha` *and* any proposed file changed in between, mark the proposal **stale** and ask the agent to redo it. Never overwrite someone else's change.
4. Make **one atomic multi-file commit** with the Git Data API:
   - `POST /git/trees` with `base_tree` = the head commit's tree, and entries `{ path, mode: "100644", type: "blob", content }`. For a delete, use `sha: null`.
   - `POST /git/commits` with `{ message, tree, parents: [head] }`. Message: `"[agent:golden-hour-analyst] <summary> (proposal <id>)"`
   - `PATCH /git/refs/heads/main` with `{ sha, force: false }`
   The contents API (`PUT /repos/{o}/{r}/contents/{path}`, which needs `message`, base64 `content`, and the blob `sha` when updating) works for **single-file** changes. GitHub warns that parallel PUT and DELETE calls conflict, so they must run one after another. Git Data is safer for multi-file proposals.
5. Mark the proposal `approved` with `commitSha`, and write an **audit record** (`audit/<timestamp>`: who, when, agent, proposal id, commit SHA, file list).
6. Netlify continuous deployment sees the push to `main` and builds and deploys. The console can show "Deploying…" and link to the commit.

The **Reject** button sets `status: "rejected"`, and the console can send the reason back to the agent.

## 5. Security model

### 5.1 Threats (OWASP Top 10 for LLM Apps, 2025)

| OWASP | Risk here | Main controls |
|---|---|---|
| LLM01 Prompt Injection | Repo files, or later booking notes, contain "ignore your instructions and commit X" | Human approval of every diff; server-side path allow-list; agents can't read bookings |
| LLM02 Sensitive Info Disclosure | Agent leaks client contact info or secrets | No PII or secret tools; secrets never in prompts; files like `.env*` denied |
| LLM05 Improper Output Handling | Agent text rendered as HTML (XSS in console) | Sanitize Markdown; show diffs as text; CSP |
| LLM06 Excessive Agency | Agent pushes code directly or edits its own guardrails | Agents only *propose*; approve endpoint is fixed code; guardrail files are deny-listed |
| LLM07 System Prompt Leakage | Agent prompts are visible | They're in the repo anyway; never put secrets in prompts |
| LLM10 Unbounded Consumption | Loops or abuse run up the Claude bill | Rate limits, token budget, max tool iterations, job timeout |

### 5.2 Path allow-list (enforced in `_lib/paths.ts`, unit-tested)

Normalize first: reject any path that is absolute, contains `..`, `\`, `%2e`, NUL or control characters, or a leading `.git/`. Use POSIX `path.normalize` and compare the result to the input. **Deny wins over allow.**

```
ALLOW (write):  src/**  public/**  docs/**  tests/**  index.html  .claude/agents/**  .claude/skills/**  knowledge/**
DENY  (always): netlify/functions/**  netlify.toml  _headers  _redirects  public/_headers  public/_redirects
                **/package.json  **/package-lock.json  pnpm-lock.yaml  .npmrc  vite.config.*  tsconfig*.json
                .github/**  .env*  .claude/settings*.json  CLAUDE.md  **/*.pem  **/*.key
                src/content/payment-links.ts (Stripe Payment Link URLs: changing it could redirect client payments)
                src/sw.ts  public/sw.js (service worker: can hijack every request; human edits only)
                src/console/**  src/pages/console.ts (console UI and its loader: the owner types the password there)
                tests/guards/** (build guard scripts)  docs/decisions.md (owner decisions)
                src/lib/score.ts  src/lib/golden-hour.ts  src/lib/locations.ts (run inside forecast.mts, next to secrets)
                **/node_modules/** (a nested copy would shadow a real dependency)
                also: yarn.lock, npm-shrinkwrap.json, vitest.config.*, playwright.config.*, nested CLAUDE.md
READ:           everything in ALLOW plus netlify/functions/** (read only, minus _lib/auth*), README.md, CLAUDE.md
                (never .env*, *.pem, *.key, .claude/settings*)
LIMITS:         ≤ 20 files per proposal, ≤ 200 KB per file, UTF-8 text only, no binary, no symlinks (mode 120000)
```

Why deny `netlify/functions/**`: those files *are* the gate (auth, approve, commit). If an agent could change them, one approved but subtly malicious diff could remove the human-approval step. Why deny `package.json` and lockfiles: supply-chain risk (OWASP LLM03). A human makes those changes in a normal PR. `.claude/agents/**` and `.claude/skills/**` are allowed so the `meta-agent` can improve the team, and every change is still approved by a human. `CLAUDE.md` is denied because it steers every agent; the canonical policy is the `llm-agent-security` skill.

**Banners.** The server computes the proposal banners from the paths (S-8), never from the model. There are four: `booking_payment_flow` (booking or payment files), `agent_team` (`.claude/**`, `knowledge/**`), `console_surface` (`index.html`, `src/main.ts`, `src/pages/console.ts`, `src/components/**`, `src/styles/**`: code or CSS that also loads on `/console`) and `server_runtime` (`src/lib/{golden-hour,locations,score}.ts`; dormant in v1 because those files are deny-listed). Source: `netlify/functions/_lib/paths.ts` (`proposalRiskFlags`) and `_lib/proposals.ts` (`bannersFor`); contract `ProposalBanner` in `src/lib/contracts.ts`.

### 5.3 Password gate and sessions

- **One owner password.** Store only `CONSOLE_PASSWORD_HASH` (Node `crypto.scrypt` with a random salt) and check with `crypto.timingSafeEqual`.
- `POST /api/console/login` sets an **HttpOnly; Secure; SameSite=Strict; Path=/** cookie containing a signed session (`HMAC-SHA256` with `SESSION_SECRET`, an expiry of about 8 h, and a session id). Logout deletes the cookie, and rotating `SESSION_SECRET` logs everyone out.
- **Every** `/api/console/*` function calls `requireSession()` first. Static hiding of `/console` alone doesn't count as protection.
- Brute force: `rateLimit` on the login function (e.g. 5 per 60 s per IP), plus a failure counter in Blobs that locks out for 15 min after 10 failures.
- CSRF: `SameSite=Strict`, plus a CSRF token header on state-changing requests (approve, reject, start job), plus an `Origin` check.
- Accessibility: allow paste and password managers on the login field (WCAG 2.2 **3.3.8 Accessible Authentication**).
- No Netlify site password: it's plan-dependent and we're on Free (D-005). The function-level gate above is the protection.

### 5.3a Planned (D-009, not built): Supabase Auth replaces the password gate

> **Planned (D-009, not built).** §5.3 above is what runs today. It stays the only gate in production until v2 passes QA and security and one human cutover commit switches over (no dual mode, 14-day soak; R-29).
> - Authority: **D-009 amendment A1 (Wave D)** in `docs/decisions.md`, which wins over this section.
> - Full analysis, sources and the facts behind each rule: [`threat-model-auth-v2.md`](threat-model-auth-v2.md).
> - Rulings: `docs/plans/supabase-auth-plan.md` §5 (R-1…R-18) as amended by §7 (Wave D, R-19…R-40; §7 wins).
> - Pinned contracts: `docs/plans/v2-auth-build-plan.md` §3 (V2-C1…C11). **If this list and those contracts disagree, the contracts win.**
> - Design: `docs/adr/009-supabase-auth.md`.

- **Identity:** Supabase Auth on the **Free** plan. Clients sign up and sign in with email and password or Continue with Google; **sign-ups are on** (R-31). The **console signs in with Google only**, then the owner unlocks it with the **console password** (R-24, R-25). **No TOTP or other MFA anywhere**: no file calls `mfa.*`, `listFactors` or `getAuthenticatorAssuranceLevel`, and MFA enrolment is off in the dashboard. Role changes and user deletion happen only in the Supabase dashboard.
- **Two Netlify sites, one repo (option D; R-20, R-21):**
  - **Main site `<main-host>`:** the public PWA, Netlify Forms and `/api/forecast`. It never loads supabase-js and has no Supabase host or `sb_publishable_` in `dist/`. `/login`, `/signup`, `/account*` and `/console*` answer 301 to the same path on `<auth-host>`; `/auth/*` is 404. Its footer (home, planner, About) has plain anchors to `AUTH_ORIGIN + "/login"` and `"/signup"`, imported from the deny-listed `src/content/site-origins.ts`.
  - **Auth site `<auth-host>`:** serves **only** deny-listed code: `console.html` (`/console`, `/console/*`, `/console/callback`) and `auth.html` (`/login`, `/signup`, `/auth/*`, `/account` and every other path, as a not-found state). It hosts every `/api/console/*` function, `agent-job-background`, `console-reaper` and every console secret. No service worker, no manifest. **It never answers with a redirect to another origin, on any path** (a fragment would follow it; threat model N-10).
  - Both entries refuse to start unless `location.origin === AUTH_ORIGIN` and `window.opener === null`.
- **Keys (R-1):** only the project URL and the **publishable** key, in the deny-listed `src/content/supabase-config.ts` (constants, no imports, in `SERVER_RUNTIME_SOURCES`), imported by the browser auth code and by `_lib/auth-supabase.ts`. **No `SUPABASE_*` or `VITE_SUPABASE_*` env vars.** No Supabase secret key, legacy `service_role` key or JWT secret anywhere.
- **Token custody (R-23):** both auth-site entries are **memory-only** (`persistSession: false`, `detectSessionInUrl: false`): nothing in `localStorage`, IndexedDB or cookies, and no `BroadcastChannel`. A reload or a new tab means signing in again. Google runs through **our own PKCE leg** (`src/auth/oauth.ts`): an S256 verifier in that tab's `sessionStorage` (`pb-pkce-console` / `pb-pkce-public`), deleted before the exchange, refused after 5 min; `POST /auth/v1/token?grant_type=pkce`; `setSession` on the memory client; `replaceState` strips `code`. Fragment tokens are refused and cleared. Stock supabase-js PKCE is the fallback only if our leg fails the real-project check.
- **Supabase URL configuration (R-22):** Site URL = `https://<auth-host>/auth/callback`. Allow-list: exactly `https://<auth-host>/auth/callback`, `/auth/confirm`, `/auth/reset-password` and `/console/callback`. `<main-host>` appears nowhere in Supabase. No wildcards, no preview URLs; `localhost` only in the dev project. Supabase accepts any path on the Site URL's host, which is safe only because every path there is deny-listed code.
- **Headers (R-13 as amended, V2-C6): one CSP per site.**
  - Main: the v1 CSP unchanged (`connect-src 'self'`, no Supabase host).
  - Auth: the v1 policy with `connect-src 'self' https://<project-ref>.supabase.co` (exact host; never `*.supabase.co` or a Google host), plus on every path `Cross-Origin-Opener-Policy: same-origin`, `Referrer-Policy: no-referrer`, `Cache-Control: no-store` on HTML, `X-Robots-Tag: noindex` and HSTS.
- **Every `/api/console/*` request (V2-C1, contract 2.0.0),** in this order:
  1. `Sec-Fetch-Site: same-origin` and `Origin ==` the auth site's URL (403 `forbidden`). A main-site page is `same-site` and fails.
  2. One `Authorization: Bearer`, ≤ 4 KB, `alg` ES256 and `kid` checked before any fetch (401 `unauthorized`). Never a token from a cookie, query or body.
  3. `jose` verify: ES256 only, exact `iss`, `aud` = `authenticated`, `clockTolerance` 30 s, `requiredClaims` `exp`, `iat`, `sub`, `session_id`; `iat` not in the future; `role` = `authenticated`; `sub` and `session_id` UUIDs; not anonymous (401 `unauthorized`). `aal` is never authorized on. No `getClaims` and no supabase-js on the server.
  4. The 8 h absolute limit from the oldest `amr` timestamp (401 `session_expired`).
  5. On every POST: `GET /auth/v1/user` (401 `unauthorized`). It may narrow to unlock, Approve and job start if the shared-IP check (W-8) fails (R-35).
  6. The role from `public.profiles` with the user's own token under RLS: exactly one `super_admin` row, else 403 `role_required`.
  7. **The unlock:** `auth/unlock/<sha256(session_id)>` exists (strong read), its `sub` matches, it is ≤ 8 h old and its `pwv` is current, else 403 `unlock_required`.
  8. Handler.

  JWKS, Auth, REST or the unlock record unavailable gives 503 `auth_unavailable` (fail closed). Every 401 carries `WWW-Authenticate: Bearer`. `upstream_error` stays GitHub and Claude only. Modules (R-4): `_lib/auth-supabase.ts`, `_lib/auth-guard.ts`, `_lib/auth-unlock.ts`.
- **Unlock and lock (R-25, V2-C2):** `POST /api/console/unlock { password }`: the guard up to the role check (steps 1–6 above; V2-C1 steps 1–5), then an `amr` entry with method `oauth` (otherwise 403 `password_failed`, no scrypt, no lockout count) → strict body → the v1 IP lockout → scrypt against `CONSOLE_PASSWORD_HASH` (`timingSafeEqual`) → write `{ sub, unlockedAt, pwv }` → 204. `pwv` is a 16-hex HMAC of `CONSOLE_PASSWORD_HASH` under a key derived from `SESSION_SECRET`, so changing either cancels every unlock. Rate limit 5 per 60 s per IP. `POST /api/console/lock` deletes the record; the console calls it before sign-out and idle sign-out, and the reaper deletes records older than 8 h.
- **Approve (R-26):** the full guard (steps 1–7 above; V2-C1 steps 1–6) → strict body `{ password }` → proposal (404) → pending (409) → lockout → scrypt (a wrong password or a lockout gives 403 `password_failed`: counted, no lock, no GitHub call) → 60 s lock → policy and content re-run → commit → audit with `actorId`. The console password is asked on **every** Approve; there is no step-up record.
- **Codes (R-27):** `forbidden`, `unauthorized`, `session_expired`, `role_required`, `unlock_required`, `password_failed`, `auth_unavailable`, plus the v1 codes. A wrong password is never a 401. **Removed:** `mfa_required`, `step_up_required`, `csrf_failed`, `login_failed`, and the `login`/`logout` routes. No `/me` route.
- **CSRF:** the `X-CSRF-Token` scheme and `csrf_failed` retire (a bearer token from memory isn't ambient). `Sec-Fetch-Site` and `Origin` stay, in `_lib/auth-guard.ts`. No cookie fallback, no CORS headers on console routes.
- **Brute force:** the console password is guarded by our lockout (10 failures in 15 min lock the IP for 15 min), the unlock rate limit, and the guard order: only a `super_admin` token with an `oauth` sign-in ever reaches the password check. Client passwords are guarded by Supabase's per-IP limits; minimum length 12; no leaked-password check on Free. `config.rateLimit` stays on every function. No CAPTCHA at launch; adding one later needs a security ruling, because it puts a third-party script on the auth site.
- **Sessions (R-6 as amended):** JWT expiry 10 min; 8 h absolute on the server; the 8 h unlock; 30 min idle → `lock`, then sign out; sign-out `global`, `local` offline. Free has no time-box or inactivity timeout.
- **Sign-ups on (R-31):** Confirm email **and** Confirm phone on (otherwise `signUp` reveals existing accounts); custom SMTP before sign-ups open (tracking off, own subdomain, send-only credential in the dashboard); anonymous sign-ins off. Deletion requests by `mailto:`, never Netlify Forms.
- **Roles:** `profiles` has RLS, select-own-row only, no write policies, `revoke all` then `grant select` to `authenticated`, a role-guard trigger that only the dashboard's `postgres` role passes, and a sign-up trigger in the `private` schema that always inserts `'user'` and never reads user metadata. With sign-ups on, it runs for every client.
- **Env per site (R-28):** every console variable lives **on the auth site only**, Functions scope, never team-shared. **`CONSOLE_PASSWORD_HASH` (a new password, ≥ 16 random characters, used nowhere else) and `SESSION_SECRET` stay permanently** there; `SESSION_SECRET` derives only the lockout key and the `pwv` key. The main site keeps only `OPEN_METEO_API_KEY` if one is bought.
- **Cutover and retirement (R-29, R-30):**
  - Retired: the `console-login` and `console-logout` functions, `_lib/csrf.ts`, the session parts of `_lib/auth.ts` (scrypt and the lockout move to `_lib/auth-unlock.ts`), the `__Host-session` and `__Host-csrf` cookies, Blobs `auth/sessions/*`.
  - Kept: `auth/lockout/*` (the reaper now purges expired records, fixing L-8 for good). New: `auth/unlock/*`.
  - Soak (14 days): the main site keeps its v1 console env and Blobs store, so an Instant rollback of the main site brings back the v1 console. Afterwards the owner deletes the main site's console variables, revokes the old PAT and API key if new ones were made, purges `auth/*` from the main site's store and disables the legacy Supabase keys.
- **v1 gap found while planning (L-8):** the v1 reaper never purges `auth/lockout/*`. R-10 makes it a separate small v1 fix in a human commit; see the threat model.

*Superseded by Wave D (history):* the B2 design had a same-origin `console.html` signing in with email, password and TOTP, `aal2` on every route, a single-use TOTP step-up on Approve, sign-ups off, one site-wide CSP, the Site URL on the production domain with three redirect URLs, `sessionStorage` sessions on `auth.html`, and `CONSOLE_PASSWORD_HASH` and `SESSION_SECRET` retiring after the soak. None of it is planned any more.

### 5.4 GitHub token (fine-grained PAT)

Create it at GitHub → Settings → Developer settings → Fine-grained tokens:

- **Resource owner:** `daniellabeltram`. **Repository access:** *Only select repositories* → `DB-AI-agent-team`
- **Permissions:** **Contents: Read and write**, and **Metadata: Read** (always included). Nothing else: no Workflows (so agents can't change `.github/workflows`, which needs Workflows write), no Administration, no Actions, no Pull requests unless the PR flow below is enabled
- **Expiration:** set one (e.g. 90 days) and a calendar reminder to rotate it. GitHub recommends minimal access, an expiration, and deleting unused tokens
- Store it only in Netlify as `GITHUB_TOKEN` (Functions scope, secret)
- Send `Accept: application/vnd.github+json` and pin `X-GitHub-Api-Version` (the docs currently show `2026-03-10`)
- Rate limits: secondary limits are **≤ 80 content-generating requests/min and ≤ 500/hour**. One approval is 3–4 writes, so this is fine, but don't loop
- **Decided (D-004): commit straight to `main`.** Still protect `main` with a ruleset (no force push, no deletion). The PR and Deploy Preview flow was considered and not chosen; it would need **Pull requests: write**. The undo is Netlify instant rollback plus a revert commit.

### 5.5 No secrets in the browser

- The Claude key, GitHub token, password hash and session secret live **only** in Netlify env vars (Functions scope, marked secret). The browser talks only to `/api/*`.
- No `VITE_`-prefixed secrets. A CI test greps `dist/` for `sk-ant-` and `github_pat_`, and Netlify secret scanning adds a second check.
- Functions never return upstream error bodies verbatim, because they may echo headers. Log error codes, not request bodies.
- CSP `connect-src 'self'` stops injected scripts from sending data to other origins.

### 5.6 Rate limits and spend control

| Control | Setting (starting values) |
|---|---|
| Netlify `rateLimit` on chat | 20 req / 60 s per IP |
| Netlify `rateLimit` on job start | 5 req / 60 s |
| Netlify `rateLimit` on login | 5 req / 60 s |
| Bookings | Netlify Forms honeypot + spam filter (no function, D-002) |
| Daily token budget | `CLAUDE_DAILY_TOKEN_BUDGET`, counted in Blobs from `usage.input_tokens` + `usage.output_tokens`; return 429 when spent |
| Per-request caps | `max_tokens` (chat 4k, jobs 16k per turn), ≤ 25 tool iterations per job, ≤ 14 min wall clock per background run |
| Anthropic Console | Set a workspace **spend limit** for the key used here; use a dedicated key for this app |

### 5.7 Protecting client contact info

- Bookings live in **Netlify Forms** (D-002). **No function and no agent tool can read them.** The Netlify account (2FA on) is the only inbox. Booking free text is attacker-controlled (anyone can submit the form), so it must never enter an agent's context, where it could act as a prompt injection.
- If an agent needs realistic data, use **synthetic fixtures** in `tests/fixtures/`.
- Never log PII. Log booking ids only.
- Retention: delete old submissions in the Netlify Forms UI or through the API on a schedule the owner sets.
- Publish a short privacy notice (what's collected, why, how long it's kept, how to request deletion). This is not legal advice; have it reviewed.

## 6. Long agent jobs within Netlify's time limits

| Mechanism | Limit | Use for |
|---|---|---|
| Sync function, buffered | 60 s, 6 MB | Short API calls, approve/commit |
| Sync function, streamed | 20 MB; assume the 60 s limit | Chat turns |
| **Background function** | **15 min, 256 KB in/out, no response, auto-retry at +1 min and +2 min** | Multi-step agent jobs (read files → think → propose) |
| Scheduled function | 30 s | Cleanup, stale-job reaper |

### Job pattern

```
Browser                 console-jobs (sync)                agent-job-background (15 min)        Blobs
  │ POST /api/console/jobs {agent, task}                                                            
  │──────────────────────▶ create jobId, write jobs/<id> {status:"queued"} ─────────────────────────▶│
  │                       fetch(`${URL}/.netlify/functions/agent-job-background`,                   │
  │                             {headers:{x-job-secret}, body:{jobId}})  ──▶ 202                      │
  │◀── 202 {jobId}                                                                                  │
  │                                                     check lease, set status "running" ─────────▶│
  │                                                     tool loop with Claude:                       │
  │                                                       append events jobs/<id>/events/<seq> ─────▶│
  │ GET /api/console/jobs/<id>?after=<seq> (poll every 2–3 s)                                        │
  │◀── {status, events[]}  ◀──────────────────────────────────────────────────────────────── read ──│
  │                                                     propose_changes → proposals/<pid> ─────────▶│
  │                                                     status "done" {proposalId}                   │
```

Rules:

- **Payload ≤ 256 KB:** pass only `jobId`. The task text and history live in Blobs.
- **Authenticate the internal call:** the background function rejects requests without `x-job-secret === JOB_INVOKE_SECRET`, compared with `timingSafeEqual`.
- **Idempotency under retries:** on start, read `jobs/<id>`. If `status` is `running` and the lease is fresh, exit. If it's `done`, exit. Write a lease with an expiry (`leaseUntil`). Use Blobs conditional writes (etag / `onlyIfMatch`, `onlyIfNew`; check the exact option names in the Blobs API reference) so two runs can't both proceed.
- **Checkpoints:** after each tool iteration, save `messages` to Blobs. If wall clock passes about 13 min, set `status: "continuing"` and invoke the background function again with the same `jobId` (a **continuation**). It resumes from the checkpoint, and a hard cap (e.g. 3 continuations) stops runaway jobs.
- **Use streaming inside the job** (`client.messages.stream(...).finalMessage()`) so long Claude responses don't hit HTTP timeouts. Set `max_tokens` per turn.
- **Polling, not streaming,** to the browser. Use `consistency: "strong"` reads so new events show up right away. A scheduled reaper marks jobs whose lease expired long ago as `failed`.
- Cancel button → `jobs/<id>.cancelRequested = true`. The loop checks it between iterations.

**Alternative:** Claude **Managed Agents** (beta) is Anthropic-hosted. It runs the agent loop and a sandbox per session, with no 15-minute limit, and is billed for session runtime on top of tokens. It's worth evaluating if jobs regularly outgrow the background-function pattern. Commits would still go through our approve endpoint.

## 7. Console UI checklist

- Agent cards: name, description, model badge (alias → ID), personality, color. Large tap targets
- Chat: `role="log"` and `aria-live="polite"`. Announce "Response complete" instead of every token
- Proposal view: file list, unified diff, **Approve** and **Reject** buttons, and a confirm dialog ("This will commit 3 files to main and redeploy the live site")
- Jobs list: status, elapsed time, Cancel, link to the proposal
- Audit page: approvals with commit links
- Show the token budget used today
