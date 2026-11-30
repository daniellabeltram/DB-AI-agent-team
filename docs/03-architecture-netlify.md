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

`connect-src 'self'` works because the browser only talks to our own `/api/*` functions. Open-Meteo, Claude and GitHub are all called server-side.

## 7. Deploy flow

1. Connect the GitHub repo to Netlify with continuous deployment on `main`.
2. Every push to `main` (human or Agent-Console approval) triggers a build and an atomic deploy. Failed builds don't replace the live site.
3. Agent Console approvals commit straight to `main` (D-004), so every approval is a production deploy. Batch changes to save Free-plan credits (D-005).
4. Use instant rollback in the Netlify UI if an approved change breaks production.
