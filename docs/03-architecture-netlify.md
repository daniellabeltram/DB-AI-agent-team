# 03 · Architecture: static Netlify site + Netlify Functions

> **Updated by [decisions.md](decisions.md):** bookings use **Netlify Forms** with an email notification (D-002, D-003), and the site runs on the **Netlify Free plan** (D-005). Where the text below describes a bookings function, a bookings Blobs store or an admin inbox, that has been replaced. §3 shows the current design.

Sources: [Netlify Functions overview](https://docs.netlify.com/build/functions/overview/), [Functions configuration and limits](https://docs.netlify.com/build/functions/configuration/), [Background Functions](https://docs.netlify.com/build/functions/background-functions/), [Netlify Blobs](https://docs.netlify.com/build/data-and-storage/netlify-blobs/), [Forms setup](https://docs.netlify.com/manage/forms/setup/), [Forms spam filters](https://docs.netlify.com/manage/forms/spam-filters/), [Environment variables and functions](https://docs.netlify.com/build/functions/environment-variables/), [Secrets Controller](https://docs.netlify.com/build/environment-variables/secrets-controller/), [Rate limiting](https://docs.netlify.com/manage/security/secure-access-to-sites/rate-limiting/), [File-based configuration](https://docs.netlify.com/build/configure-builds/file-based-configuration/), [Netlify CLI env](https://docs.netlify.com/api-and-cli-guides/cli-guides/get-started-with-cli/).

Tip for agents: any docs.netlify.com page is also available as Markdown by adding `.md` to its URL, and there is an index at `https://docs.netlify.com/llms.txt`.

---

## 1. Netlify Functions limits (official defaults table)

| Setting | Default | Configurable? |
|---|---|---|
| Region | `cmh` (US East, Ohio) | Yes (Pro/Enterprise) |
| Memory | 1024 MB | Yes, 1024–4096 MB (credit-based Pro/Enterprise) |
| **Synchronous execution limit** | **60 seconds** | No |
| Scheduled execution limit | 30 seconds | No |
| **Background execution limit** | **15 minutes** | No |
| Buffered request/response payload | 6 MB (binary bodies are Base64, so about 4.5 MB effective) | No |
| **Streamed response payload** | **20 MB** | No |
| **Background request/response payload** | **256 KB** | No |

Other facts that matter:

- **Background functions** (`config.background: true`, or a `-background` filename suffix) return an empty **`202`** right away and **can't stream**. On error, Netlify **retries after 1 minute, then again 2 minutes later**, so jobs must be idempotent. Available on Free, Personal, Pro and Enterprise credit-based plans.
- **Streaming:** the defaults table above lists only a 20 MB cap for streams. The older Lambda-compatibility page lists a **10-second** execution limit for streamed responses in that legacy format. **Design rule:** use the modern `export default async (req, context) => Response` syntax, and assume a stream must finish within the **60 s** synchronous limit. Anything longer becomes a background job ([04](04-agent-console-and-security.md) §6).
- Functions are versioned with each deploy and are **immutable**. Deploy Previews get their own copies, and instant rollback is available.
- Rate limiting can be declared per function in `config.rateLimit` (`windowLimit`, `windowSize` in seconds with a **maximum of 180**, `aggregateBy: ["ip", "domain"]`, and `action: "rewrite"` with a `to` path). It's available on all plans.

## 2. High-level design

```
┌──────────────── Browser / installed PWA ─────────────────┐
│  /            landing + booking wizard (static, Vite)    │
│  /planner     golden-hour planner                         │
│  /console     Agent Console (password-gated, no SW cache) │
│  sw.js        app-shell cache, forecast network-first    │
└───────────────┬──────────────────────────────────────────┘
                │ fetch (same origin, HTTPS)
┌───────────────▼──────── Netlify Functions (netlify/functions/*.mts) ─────────┐
│ GET  /api/forecast            → Open-Meteo proxy + score (cached)             │
│ POST /  (Netlify Forms)       → booking request stored + email notification   │
│ POST /api/console/login       → password check, HttpOnly session cookie       │
│ GET  /api/console/agents      → list agents (bundled from .claude/agents)     │
│ POST /api/console/chat        → stream Claude reply (≤ 60 s)                  │
│ POST /api/console/jobs        → start long agent job (sync, returns 202+id)   │
│      agent-job-background     → runs up to 15 min, writes progress to Blobs   │
│ GET  /api/console/jobs/:id    → poll job status/events                        │
│ POST /api/console/proposals/:id/approve → commit to GitHub (Git Data API)     │
└───────┬───────────────┬────────────────────┬───────────────────┬─────────────┘
        │               │                    │                   │
   Open-Meteo      Netlify Blobs        Claude API          GitHub REST API
   (forecast)   (console jobs,       (Messages API,      (fine-grained PAT,
                 proposals, audit)     key in env)         one repo only)
                                                                │ push to main
                                                    Netlify continuous deployment
                                                        → new build & deploy
```

**Planned (D-009, not built): Supabase Auth arrows.** The v1 diagram above stays the live design until the cutover commit (R-15, Q18). Two isolated entry pages replace the v1 `/console` login (R-3, V2-C5): `console.html` for `/console*` (Continue with Google only, then the console-password unlock; no TOTP or other MFA; session in memory only) and `auth.html` for `/login`, `/signup`, `/auth/*` and `/account*` (email and password or Google; memory-only session). *Amended by A1:* both pages live on the separate auth site (see the two-site section below). The network calls the v2 design adds:

```
PLANNED v2 (D-009, not built): the browser and the functions talk to Supabase, and to nothing else
auth.html    ──fetch (connect-src)──▶ https://<project-ref>.supabase.co/auth/v1
             sign-up, sign-in, token refresh, password reset, sign-out (memory-only session; only the PKCE verifier waits in sessionStorage, in src/auth/oauth.ts)
auth.html    ──top-level redirect──▶ Supabase /auth/v1/authorize ──▶ Google ──▶ Supabase callback ──▶ /auth/callback
             (a navigation, not a fetch: no Google entry in the CSP; see §6)
console.html ──fetch (connect-src)──▶ https://<project-ref>.supabase.co/auth/v1
             Google only (our own PKCE leg), then the console-password unlock; memory session; Bearer on each /api/console/* call
Functions    ──GET──▶ https://<project-ref>.supabase.co/auth/v1/.well-known/jwks.json
             verify the access token locally with jose (ES256); JWKS cached ≤ 10 min (R-2)
Functions    ──GET──▶ https://<project-ref>.supabase.co/auth/v1/user          (every POST route only)
             the session is still live (V2-C1 step 4)
Functions    ──GET──▶ https://<project-ref>.supabase.co/rest/v1/profiles?select=role&id=eq.<sub>
             the caller's role, on every request, with the caller's own token and the publishable key (RLS applies; R-11)
```

Every `/api/console/*` request runs the guard (V2-C1): the local JWKS check and the role read on every request, plus `/auth/v1/user` on every POST. `/api/forecast` and Netlify Forms are public and don't read the user's token. `agent-job-background` keeps `JOB_INVOKE_SECRET` and makes no Supabase calls (R-15, V2-C1). **Unverified this session:** `docs.netlify.com` and `supabase.com` were not reachable, so the Supabase paths above come from the plan (§2 Q2, §5.1) and need a check against the official docs before the build.

### Frontend stack

The recommendation is **Vite + vanilla TypeScript**, or a light framework if the team prefers, building to `dist/`. Reasons: small bundles on phones, easy code for agents to change, no SSR needed. Shared logic lives in `src/lib/` and is imported by both the browser and the functions:

- `src/lib/golden-hour.ts`: SunCalc wrapper with the angle constants
- `src/lib/score.ts`: pure scoring function (`(hourly, window, location) → { score, label, reasons[] }`)
- `src/lib/booking-schema.ts`: a single Zod schema used by both the client form and the server validation

### Repository layout (proposal)

```
/.claude/agents/*.md        agent definitions (read by the Agent Console)
/docs/                      this research
/public/                    manifest, icons, robots.txt
/src/                       app code (pages, components, lib)
/src/sw.ts                  service worker
/netlify/functions/         serverless functions (*.mts, ES modules)
/netlify/functions/_lib/    auth, rate-limit, github, claude, blobs helpers
/tests/                     unit, function, e2e (see 05)
netlify.toml
```

The Netlify docs say: *keep the functions directory outside the publish directory*. `netlify/functions` is outside `dist`, which is correct.

### Planned (D-009 amendment A1, not built): two Netlify sites from one repo

Planned only. The v1 diagram above stays the truth until the cutover commit (R-29). The auth site is a second Netlify site built from the same repo and branch `main` (R-20). Source of the Netlify facts: `knowledge/netlify-engineer/docs/two-sites-one-repo.md`.

```
Main site  <main-host>  (public PWA, Forms, forecast)
  index.html, main bundle, sw.js, manifest     NO supabase-js, NO Supabase host, NO console secret
  POST /  (Netlify Forms: booking, questionnaire, detection on)
  GET  /api/forecast
  /login /signup /account* /console*  -> 301 to <auth-host> (query string kept)
  /auth/*                            -> 404

Auth site  <auth-host>  (console and sign-in; deny-listed code only)
  /console, /console/*  -> console.html (Google sign-in, console password unlock, Approve)
  /login /signup /account /auth/* and any unknown path -> auth.html (Google, sign-up, reset)
  /api/console/*, agent-job-background, console-reaper  (functions-auth directory)
  console secrets: ANTHROPIC_API_KEY, GITHUB_TOKEN, CONSOLE_PASSWORD_HASH, SESSION_SECRET, JOB_INVOKE_SECRET
  Blobs: its own `console` store (strong reads). Forms detection off. No service worker, no manifest.

Browser on <auth-host> ── https://<project-ref>.supabase.co (Auth, the only Supabase host)
Browser on <main-host> ── never talks to Supabase
```

## 3. Where booking requests are stored → **Netlify Forms** (decision D-002)

The comparison we made (kept for the record):

| Option | Pros | Cons |
|---|---|---|
| **Netlify Forms** ✅ chosen | No backend code; honeypot spam filter; **built-in email notification** (D-003); free on credit plans, including Free (D-005); agents can't reach the data | Needs a static blueprint form; little server-side validation; 8 MB request cap; data lives in the Netlify Forms UI and API |
| Netlify Blobs via a function | Full server validation, our own schema | More code and our own inbox UI. Not needed now |
| Netlify Database | SQL | Not needed now |

### How it works

```html
<!-- index.html: hidden blueprint so Netlify detects the form at deploy time.
     It must list EVERY field the JS wizard can send. -->
<form name="booking" data-netlify="true" netlify-honeypot="bot-field" hidden>
  <input name="bot-field">
  <input name="session_type"><input name="preferred_date"><input name="backup_date">
  <input name="time_of_day"><input name="location"><input name="adults"><input name="children">
  <input name="pets"><input name="name"><input name="name_pronunciation"><input name="email">
  <input name="phone"><input name="contact_method"><input name="purpose"><textarea name="notes"></textarea>
  <input name="consent"><input name="forecast_score_shown">
</form>
```

```ts
// Wizard submit (AJAX): validate with the shared Zod schema first
const body = new URLSearchParams({ "form-name": "booking", "bot-field": "", ...validatedFields });
const res = await fetch("/", {
  method: "POST",
  headers: { "Content-Type": "application/x-www-form-urlencoded" },
  body: body.toString(),
});
// On success: navigate to the package's Stripe Payment Link with client_reference_id + prefilled_email (D-007).
// Never say "Booked" or "Confirmed" until Daniella confirms the date.
```

- **Notification:** Netlify UI → Forms → *Submission notifications* → *Add notification* → **Email notification** to the photographer.
- **Stage 2 questionnaire:** a second form, `name="questionnaire"`, with its own blueprint.
- **Retention:** delete old submissions in the Netlify UI or through the API (the `listFormSubmissions` endpoint lists them). Protect the Netlify account with 2FA, because it is now the booking inbox.
- **Don't log or copy** submissions into the repo, Blobs or agent prompts.
- **Deposit (D-007):** after the form submit succeeds, the browser goes to the package's **Stripe Payment Link** (Stripe-hosted checkout; our app has no Stripe key and never sees card data), with `client_reference_id=<booking ref>` and `prefilled_email=<email>`. Stripe then redirects back to `/booking/deposit-received`. Links live in `src/content/payment-links.ts` (human-edited only).
- Out of scope (D-003): calendar and availability.

### Blobs (Agent Console state only)

```ts
import { getStore } from "@netlify/blobs";
const jobs = getStore({ name: "console", consistency: "strong" });
await jobs.setJSON(`jobs/${id}`, { status: "queued", createdAt: new Date().toISOString() });
const job = await jobs.get(`jobs/${id}`, { type: "json" });
const { blobs } = await jobs.list({ prefix: `jobs/${id}/events/` });
```

- Default consistency is **eventual (propagation up to 60 s)**; use `consistency: "strong"` for job status and proposals.
- Limits: object ≤ 5 GB, key ≤ 600 bytes, store name ≤ 64 bytes with no `/` or `:`. Data is encrypted and has no public URL.
- Use site-wide stores (`getStore`). Deploy stores would lose data on every Approve-triggered redeploy.

## 4. Forecast proxy

`GET /api/forecast?location=miami-beach&date=2026-12-21`

1. Look up the coordinates from the server-side preset table. For custom addresses, geocode first and accept only coordinates inside a South Florida bounding box.
2. Call Open-Meteo with `timezone=America/New_York` (variables in [01](01-use-case-golden-hour-and-intake.md)).
3. Compute golden hour (SunCalc) and the score (`src/lib/score.ts`) **on the server**, and return `{ sun, hourly, score, reasons, attribution }`.
4. Cache: set `Cache-Control: public, max-age=900` (15 min) or memoize in Blobs keyed by `lat,lon,date,hour-bucket`. This keeps us far under Open-Meteo's 10k/day free limit and lowers the cost of a paid plan.
5. If the owner buys an Open-Meteo plan, add `OPEN_METEO_API_KEY` (Functions scope, secret) and switch the base URL to the customer endpoint. No client change is needed.

## 5. Environment variables and secrets

From the Netlify docs:

- Functions read variables through `process.env.NAME` (or `Netlify.env.get("NAME")`). **The variable's scope must include "Functions".**
- **Variables declared in `netlify.toml` are not available to functions.** Set secrets in the UI, CLI or API.
- Mark sensitive values as secret (UI checkbox "Contains secret values", or `netlify env:set NAME value --secret`). Netlify's **secret scanning** then checks build output for leaked values, and smart detection is on Personal, Pro and Enterprise plans.
- **Changes only apply after a new deploy.**
- In Lambda compatibility mode, all variables together are limited to **4 KB**.

| Variable | Scope | Secret | Purpose |
|---|---|---|---|
| `ANTHROPIC_API_KEY` | Functions | ✓ | Claude API (Agent Console only) |
| `GITHUB_TOKEN` | Functions | ✓ | Fine-grained PAT, this repo only, Contents read/write |
| `GITHUB_OWNER`, `GITHUB_REPO`, `GITHUB_BRANCH` | Functions | — | `daniellabeltram`, `DB-AI-agent-team`, `main` |
| `CONSOLE_PASSWORD_HASH` | Functions | ✓ | scrypt hash of the console password (never the plain password) |
| `SESSION_SECRET` | Functions | ✓ | HMAC key for session cookies, 32+ random bytes |
| `JOB_INVOKE_SECRET` | Functions | ✓ | Shared secret so only our own function can start background jobs |
| `OPEN_METEO_API_KEY` | Functions | ✓ | Optional, for a commercial plan |
| `CLAUDE_DAILY_TOKEN_BUDGET` | Functions | — | Spend guard (see 04) |

### Planned v2 variables (D-009, not built)

**No new environment variables (R-1, V2-C4).** The Supabase project URL and the **publishable** key live in one deny-listed file, `src/content/supabase-config.ts` (constants only, no imports). The browser auth code and the server auth module both import it, so the host is pinned in one reviewed place, the same way `payment-links.ts` works. The key isn't secret, so an env var would only add a second copy that has to match.

**Banned names, in any scope** (checked in `src/`, `netlify/`, `.env.example` and `netlify.toml`; V2-C4): `SUPABASE_SECRET_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SERVICE_ROLE_KEY`, `SUPABASE_JWT_SECRET` and `VITE_SUPABASE_*`. Never a `sb_secret_…` key and never the legacy `service_role` key, in Netlify or anywhere else. D-009 gives the app only the URL and the publishable key, so functions act as the signed-in user through RLS. Admin work (roles, deleting users) happens only in the Supabase dashboard.

**Per-site variables with two sites (R-28, R-29, V2-C4; verified scope facts in `knowledge/netlify-engineer/docs/two-sites-one-repo.md` item 4):**

| Variable | Main site | Auth site | Why |
|---|---|---|---|
| `CONSOLE_PASSWORD_HASH` | None. Deleted from the main site after the soak | Functions, secret. **Permanent** | Unlocks the console and checks every Approve (R-25, R-26). Changing it cancels every unlock |
| `SESSION_SECRET` | None. Deleted from the main site after the soak | Functions, secret. **Permanent** | Derives the lockout key and the `pwv` key (R-28). The cookie and CSRF keys retire |
| `ANTHROPIC_API_KEY`, `GITHUB_TOKEN`, `GITHUB_OWNER/REPO/BRANCH`, `JOB_INVOKE_SECRET`, `CLAUDE_DAILY_TOKEN_BUDGET` | None (v1 copies deleted after the soak) | Functions (as in the table above). New key and new PAT recommended | Console variables live on the auth site only, never team-shared |
| `OPEN_METEO_API_KEY` | Optional, if bought | None | Only `/api/forecast` needs it |

The soak keeps the main site's v1 console variables, so an Instant rollback of the main site to a v1 deploy still has a working console. The main-site copies are removed in the post-soak cleanup, after the soak, never at cutover (R-29).

On Free, scopes are not available (Pro only), so every variable a site holds is visible to that site's build and functions. That is why no console variable goes on the main site (verified: `environment-variables-overview`, "Scopes").

**Publishable key in the bundle.** The publishable key is public by design and appears in `dist/` through the committed browser config. It is not a leak, so the `dist/` grep checks only secret shapes (`sb_secret_`, `sk-ant-`, `github_pat_`, `ghp_`). Don't mark it as a secret, and don't put it in a Netlify variable.

**Order of changes (values apply only at deploy time).** The v2 build adds no variables, so nothing needs setting before the cutover deploy. The main site's copies of the console variables are deleted only after the 14-day soak, never earlier, because a rollback needs them. The auth site's `CONSOLE_PASSWORD_HASH` and `SESSION_SECRET` are not deleted at any point.

**Frontend rule:** Vite exposes any variable prefixed `VITE_` to the browser bundle. **Never** prefix a secret with `VITE_`. Add a CI check that greps `dist/` for `sk-ant-` and `github_pat_`.

## 6. netlify.toml (starter)

```toml
"$schema" = "https://open-api.netlify.com/netlify.schema.json"

[build]
  command = "npm run build"
  publish = "dist"

[functions]
  directory = "netlify/functions"
  node_bundler = "esbuild"
  # Ship agent definitions inside the function bundle so the console can list them
  included_files = [".claude/agents/*.md"]

[[headers]]
  for = "/*"
  [headers.values]
    X-Frame-Options = "DENY"
    X-Content-Type-Options = "nosniff"
    Referrer-Policy = "strict-origin-when-cross-origin"
    Permissions-Policy = "camera=(), microphone=(), geolocation=(self)"
    Content-Security-Policy = "default-src 'self'; img-src 'self' data:; connect-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'"

[[headers]]
  for = "/sw.js"
  [headers.values]
    Cache-Control = "no-cache"

[[headers]]
  for = "/console/*"
  [headers.values]
    Cache-Control = "no-store"
    X-Robots-Tag = "noindex"
```

`connect-src 'self'` works because the browser only talks to our own `/api/*` functions. Open-Meteo, Claude and GitHub are all called server-side. **This is the v1 starter; the v1 file on `main` is authoritative.**

### Planned v2 Netlify config (D-009, not built)

Applies only in the one cutover commit (R-29, no dual mode). `netlify.toml` files are deny-listed, so a human commits them with `security-expert` review. Nothing here is live.

**Two-site layout (R-20, R-38, V2-C11; "Proposal P", `knowledge/netlify-engineer/docs/two-sites-one-repo.md`).** Each site has a package directory set in the Netlify UI (the only place it can be set, per monorepos). The configuration file lives there. Both sites build from the repo root, so base stays unset.

| | Main site `<main-host>` | Auth site `<auth-host>` |
|---|---|---|
| Package directory (UI) | `/sites/main` | `/sites/auth` |
| Config file | `sites/main/netlify.toml` | `sites/auth/netlify.toml` |
| Build command | `npm run build` | `npm run build:auth` |
| Publish directory | `dist` | `dist-auth` |
| Functions directory | `/netlify/functions` (`forecast` only) | `/netlify/functions-auth` (every console function, `agent-job-background`, `console-reaper`) |
| Ignore | `./scripts/ignore-main-build.sh`: skip only when every changed path is auth-only | `./scripts/ignore-auth-build.sh`: skip only when every changed path is main-only. Never skip on `.claude/**` |
| `included_files` | none | `/.claude/agents/*.md`, `/.claude/skills/*/SKILL.md` |

- **No root `netlify.toml`.** A root file would apply to every site in the repo (monorepos: "Settings in a root configuration will apply to all sites"). The root file moves to `sites/main/netlify.toml` in the cutover commit. Fallback, if the owner won't move it: keep the root file and check whether it reaches the auth site. *Unverified until checked.*
- **Ignore rules are needed on both sites.** With base as root, the default builds every site on every push. The ignore command runs from the base directory, exit 0 skips, exit 1 builds (ignore-builds). The script builds on any doubt (missing refs, git errors, an empty diff).
- **Not yet verified:** whether a static import from outside the functions directory (`src/lib`) is bundled; whether a header block overrides the site-wide `/*` value; HSTS on the second site. These are in the gaps list of `two-sites-one-repo.md`.
- **Redirects and headers are global per site** (file-config), so each site's own config file sets its own CSP and headers.

- **CSP (R-13 as amended, V2-C6): one policy per site.** The auth site's policy adds the exact Supabase host to `connect-src`. The main site keeps the v1 policy with no Supabase host. The auth site's policy is:

  `default-src 'self'; connect-src 'self' https://<project-ref>.supabase.co; img-src 'self' data:; style-src 'self'; script-src 'self'; frame-ancestors 'none'; form-action 'self'; base-uri 'self'`

  - The exact host, never `*.supabase.co`. The guards pin the same host (Q7, Bastian/Eero).
  - **No Google host.** Google sign-in is a **top-level navigation** (Supabase `/authorize` redirects to Google, then back to Supabase and to `/auth/callback`). `connect-src` covers only fetch, XHR, WebSocket and EventSource, and `form-action` covers only form submissions. We use `fetch` and no form posts. `img-src` stays unchanged because we don't show Google avatars (PII minimisation, Q13). *Our analysis, not a quoted doc; check it against the CSP Level 3 spec (https://www.w3.org/TR/CSP3/) when reachable.*
  - No `style-src` change: no inline styles (the `web-app-security` rule).
- **SPA rewrites (V2-C6, no `force`, status 200):** `/console*` → `/console.html`; `/login`, `/signup`, `/account*` and `/auth/*` → `/auth.html`. Real files still win, and `/api/*` is never matched. The `/console*` rule replaces the v1 rewrite to `/index.html` in the same cutover commit (Q1 is resolved by R-3).

  ```toml
  [[redirects]]
    from = "/console*"
    to = "/console.html"
    status = 200
  [[redirects]]
    from = "/login"
    to = "/auth.html"
    status = 200
  [[redirects]]
    from = "/signup"
    to = "/auth.html"
    status = 200
  [[redirects]]
    from = "/account*"
    to = "/auth.html"
    status = 200
  [[redirects]]
    from = "/auth/*"
    to = "/auth.html"
    status = 200
  ```

- **Headers (V2-C6, R-13)** on `/console`, `/console/*`, `/login`, `/signup`, `/account*` and `/auth/*`, one `[[headers]]` block per path, all with the same four values:

  | Header | Value | Why |
  |---|---|---|
  | `Cache-Control` | `no-store` | No cached copy of a page that handles a session or a code |
  | `X-Robots-Tag` | `noindex` | Console and auth pages stay out of search |
  | `Cross-Origin-Opener-Policy` | `same-origin` | Second line of defence after the `window.opener` refusal (R-3) |
  | `Referrer-Policy` | `no-referrer` | The callback URL carries `code` or `token_hash`, which must not leak in a `Referer` |

  ```toml
  [[headers]]
    for = "/auth/*"
    [headers.values]
      Cache-Control = "no-store"
      X-Robots-Tag = "noindex"
      Cross-Origin-Opener-Policy = "same-origin"
      Referrer-Policy = "no-referrer"
  ```

  **Unverified, and a gate before cutover.** The site-wide `/*` block sets `Referrer-Policy: strict-origin-when-cross-origin`. Whether a more specific block overrides an earlier header with the same name is not confirmed (the 2026-12-01 Netlify pages do not cover header precedence). On the two-site layout, these blocks sit in `sites/auth/netlify.toml`. Run `curl -I` on all six paths after the first deploy. If the `/*` value wins, stop: the fix is a site-wide policy change, which needs a `security-expert` decision (Bastian), not a silent edit.
- **Functions set their own headers.** Custom headers don't reach function responses (see `knowledge/netlify-engineer/docs/headers.md`). Every `/api/console/*` response stays `Cache-Control: no-store` and `X-Robots-Tag: noindex` (V2-C1), set by the function itself.
- **Service worker (`src/sw.ts`, human-reviewed; V2-C6, R-15):** network-only for `/console*`, `/auth/*`, `/login`, `/signup` and `/account*`. Bypass any same-origin GET that carries `code`, `token_hash`, `access_token`, `refresh_token`, `error`, `error_code` or `error_description`. Never precache `console.html` or `auth.html`. Cross-origin Supabase calls are already bypassed. `/sw.js` keeps `Cache-Control: no-cache`.
- **Console route (R-3, resolved):** `console.html` replaces the v1 `/console*` → `/index.html` rewrite in the cutover commit. Its isolation (Invariant A) is checked by `guard:src` and tested end to end (V2-C7).
- **Deploy-day checks (unverified, run on the first deploy):** `curl -I` on each header path; a request to `/auth/callback?code=test` to confirm the rewrite passes the query string to `auth.html`; and that `/console` and `/login` (no trailing segment) get the same headers as the rewritten target.

**Supabase URL configuration (owner, in the Supabase dashboard; not in Netlify; R-22, V2-C5).**

| Setting | Value | Note |
|---|---|---|
| Site URL | `https://<auth-host>/auth/callback` | Used as the default redirect in auth emails only if the code doesn't pass `redirectTo` (R-22). It is a page on the deny-listed `auth.html` on the auth host, never `/`. `<main-host>` appears nowhere |
| Redirect allow-list | Exactly `https://<auth-host>/auth/callback`, `https://<auth-host>/auth/confirm`, `https://<auth-host>/auth/reset-password` and `https://<auth-host>/console/callback` | No wildcards. The Auth server accepts any path on the Site URL's host, so the list must stay exact, and R-21 makes that safe (R-22) |
| Local development | `localhost` only in a **separate dev Supabase project**, never added to the production project | Owner decision (R-9, unchanged) |
| Deploy Previews and branch deploys | **None** on the allow-list | D-004 has no preview step. Sign-in works on the production auth host only |

**Free-plan impact (D-005).** Two Netlify sites are documented as allowed on Free (500-project limit), but the 300-credit monthly allowance is shared, and running out pauses **every** project, including the booking site (credits-how). Production deploys cost 15 credits each, so a push that builds both sites costs 30. Without ignore rules that is about 9 pushes a month; with them, single-site pushes cost 15. The planning cap and the budget are in `knowledge/netlify-engineer/docs/two-sites-one-repo.md` ("Credit budget"). Each `/api/console/*` request adds a cached JWKS lookup, a `/auth/v1/user` call on POST routes and one role read from Supabase. Function run time grows by about one network round trip per call, which is not measured. The browser bundle grows only on the auth site, because the main site loads no Supabase client. **Supabase bills separately:** Free projects pause after 7 days of low activity, which locks out the console and client sign-in (booking still works). Paid plans never pause (plan §5.1). The tier is an owner decision (plan §5.4 Q2).

## 7. Deploy flow

1. Connect the GitHub repo to Netlify with continuous deployment on `main`.
2. Every push to `main` (human or Agent-Console approval) triggers a build and an atomic deploy. Failed builds don't replace the live site.
3. Agent Console approvals commit straight to `main` (D-004), so every approval is a production deploy. Batch changes to save Free-plan credits (D-005).
4. Use instant rollback in the Netlify UI if an approved change breaks production. Rollback is per site and free of credits, but the next Git-triggered production deploy overwrites it unless that site's auto publishing is locked (verified: deploys page).
5. **Two sites (planned, D-009 amendment A1):** each push to `main` offers the build to both sites. Each site's ignore script skips its build when none of its inputs changed. A production deploy costs 15 credits and the Free plan allows 300 a month, shared by both sites, so the budget is about 9 pushes a month if both sites always build, or about 18 if only one does. Running out pauses every project, including the booking site. Stop builds on the auth site (stop-builds) if its builds must pause. Lock auto publishing (deploys) if a build should not publish.
