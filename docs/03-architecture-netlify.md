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

**Planned (D-009, not built): Supabase Auth arrows.** The v1 diagram above stays the live design until v2 ships. Its cutover is one human commit (Q18). The network calls it adds:

```
PLANNED v2 (D-009, not built): browser and functions talk to Supabase, nothing else
Browser ──fetch (connect-src)──▶ https://<project-ref>.supabase.co/auth/v1
        sign-up, sign-in, token refresh, password reset, sign-out
Browser ──top-level redirect──▶ Supabase /auth/v1/authorize ──▶ Google sign-in ──▶ Supabase callback ──▶ /auth/callback
        (a navigation, not a fetch: the CSP needs no Google entry; see §6)
Functions ──GET──▶ https://<project-ref>.supabase.co/auth/v1/.well-known/jwks.json
        verify the access token signature (cached); no secret key is used
Functions ──GET──▶ https://<project-ref>.supabase.co/rest/v1/profiles?id=eq.<sub>&select=role
        read the caller's own role, sent with the caller's token and the publishable key (RLS applies)
```

Every `/api/console/*` function does the JWKS and role check on every request. `/api/forecast`, Netlify Forms and `agent-job-background` (which uses `JOB_INVOKE_SECRET`, Q14) don't read the user's token. Sources for the Supabase side: the plan's §2 Q2, Q3 and Q14 leans. **Unverified this session:** `supabase.com` could not be reached, so these endpoints and the JWKS path must be confirmed against the Supabase docs before the build.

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

### Planned v2 variables (D-009, not built)

| Variable | Scope | Secret | Purpose and rule |
|---|---|---|---|
| `SUPABASE_URL` | Functions | **No** | `https://<project-ref>.supabase.co`. Used for the JWKS and `profiles` REST calls. Not secret, so keep it non-secret (see the note below). Q17 (Eero): it may instead be imported from the deny-listed `src/content/supabase-config.ts`, which removes the env var entirely |
| `SUPABASE_PUBLISHABLE_KEY` | Functions | **No** | `sb_publishable_…`. Designed to be public (it is in the browser bundle too). Used only with the caller's own token, so RLS applies. Q17 as above |

**Retired at cutover (after v2 passes QA and security, Q18; not before):**

| Variable | Retire when | Why |
|---|---|---|
| `CONSOLE_PASSWORD_HASH` | At cutover | Replaced by Supabase sign-in. The step-up on Approve moves to TOTP (Q5 lean), with the password hash kept only if the fallback (b) is chosen |
| `SESSION_SECRET` | Only once **all three** keys it derives are gone | v1 derives `k_cookie` (session cookie), `k_csrf` (CSRF) and `k_ip` (login lockout) from it (`netlify/functions/_lib/auth.ts`). The cookie and CSRF go with the Bearer-token design (Q1, Q6). `k_ip` goes only if the Approve lockout is dropped. Bastian confirms |

**Never in Netlify:** no `sb_secret_…` key and no legacy `service_role` key, in any scope. D-009 gives the app only the URL and the publishable key, so functions act as the signed-in user through RLS. Admin work (roles, deleting users) happens only in the Supabase dashboard. The env var names above don't carry the `VITE_` prefix; if the browser needs the URL and key, they come from the committed config (Q17 lean b), not from Netlify build variables.

**Secret flag note.** Don't tick *Contains secret values* on the two Supabase variables. The publishable key is designed to be public, and it also appears in `dist/` through the committed browser config. Netlify's secret scanning looks for marked secret values in build output, so a marked publishable key could fail a build. This is our reading of the secrets-controller docs and is **unverified this session** (`docs.netlify.com` could not be reached). Confirm it on the first build after the change.

**Order of changes (values apply only at deploy time).** Add the new variables before the deploy that needs them. Delete the retired ones only in the cutover deploy or after it, because a rollback to a v1 deploy still needs `CONSOLE_PASSWORD_HASH` and `SESSION_SECRET`. Keep them until v2 has been stable for an agreed period.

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

Applies only at the cutover commit (Q18). `netlify.toml` is deny-listed, so a human commits it with `security-expert` review. Nothing here is live.

- **CSP (Q7).** The only change to the current `/*` policy is adding the exact Supabase host to `connect-src`:

  `default-src 'self'; connect-src 'self' https://<project-ref>.supabase.co; img-src 'self' data:; style-src 'self'; script-src 'self'; frame-ancestors 'none'; form-action 'self'; base-uri 'self'`

  - The exact host, never `*.supabase.co`. The guards pin the same host (Q7, Bastian/Eero).
  - **No Google host.** Google sign-in is a **top-level navigation** (Supabase `/authorize` redirects to Google, then back to Supabase and to `/auth/callback`). `connect-src` covers only fetch, XHR, WebSocket and EventSource, and `form-action` covers only form submissions. We use `fetch` and no form posts. `img-src` stays unchanged because we don't show Google avatars (PII minimisation, Q13). *Our analysis, not a quoted doc; check it against the CSP Level 3 spec (https://www.w3.org/TR/CSP3/) when reachable.*
  - No `style-src` change: no inline styles (the `web-app-security` rule).
- **SPA rewrites (Q8), no `force`:** `/login`, `/signup`, `/account*` and `/auth/*` → `/index.html`, status 200. Real files still win, and `/api/*` is never matched.

  ```toml
  [[redirects]]
    from = "/login"
    to = "/index.html"
    status = 200
  [[redirects]]
    from = "/signup"
    to = "/index.html"
    status = 200
  [[redirects]]
    from = "/account*"
    to = "/index.html"
    status = 200
  [[redirects]]
    from = "/auth/*"
    to = "/index.html"
    status = 200
  ```

- **Headers for `/auth/*`** (Q8, Bastian to confirm): `Cache-Control = "no-store"`, `X-Robots-Tag = "noindex"`, and **`Referrer-Policy = "no-referrer"`**. The callback URL carries `code` or `token_hash` in its query string, so the referrer should not carry it anywhere. The same `no-store` and `noindex` pair is proposed for `/login`, `/signup` and `/account*`. Netlify combines matching header blocks, and whether a later block overrides an earlier header of the same name is **unverified this session**. Check with `curl -I` on the first deploy.
- **Functions set their own headers.** Custom headers don't reach function responses (see `knowledge/netlify-engineer/docs/headers.md`). Each `/api/console/*` function sets `Cache-Control: no-store` and `Referrer-Policy` on its own responses.
- **Service worker (Kit, human-reviewed `src/sw.ts`):** `/auth/*` URLs that carry `code` or `token_hash` are never cached, and cross-origin Supabase calls are never intercepted (Q16). This doesn't change `/sw.js`'s `no-cache`.
- **Console route (Q1, open):** if the console moves to its own `console.html` page (Q1 lean B), the `/console*` rewrite and the `/console` and `/console/*` headers need to be revisited in the same commit.

**Supabase URL configuration (owner, in the Supabase dashboard; not in Netlify).** Use the Netlify production URL, or the custom domain once it's set up.

| Setting | Value | Note |
|---|---|---|
| Site URL | `https://<production-domain>` | Used as the default redirect in auth emails. Wrong here sends confirm and reset links to the wrong place |
| Additional redirect URLs | `https://<production-domain>/auth/callback`, `https://<production-domain>/auth/reset-password`, `https://<production-domain>/auth/confirm` | Exact paths, no wildcards in production (Q8) |
| Local development | `http://localhost:<port>/auth/callback` only if the owner decides to allow it | Owner decision (Q8). Don't add `localhost` to production silently |
| Deploy Previews and branch deploys | **Not added** | D-004 has no preview step for Approve, so we add no preview origins. If Netlify builds previews for pull requests, sign-in won't work there. Test sign-in on production only. Owner confirms whether previews stay on |

**Free-plan impact (D-005).** No new Netlify feature, and nothing that needs a paid plan. Each `/api/console/*` call adds an outbound JWKS lookup (cached) and, for the role, one REST read to Supabase. Function run time grows by about one network round trip per request. That is not measured, so check credit usage after cutover. The v2 browser bundle adds the Supabase client library, which uses bandwidth and is part of the app shell that the service worker precaches. Measure the bundle size before and after. Supabase has its own plan and bill (owner question, plan §4 Q2).

## 7. Deploy flow

1. Connect the GitHub repo to Netlify with continuous deployment on `main`.
2. Every push to `main` (human or Agent-Console approval) triggers a build and an atomic deploy. Failed builds don't replace the live site.
3. Agent Console approvals commit straight to `main` (D-004), so every approval is a production deploy. Batch changes to save Free-plan credits (D-005).
4. Use instant rollback in the Netlify UI if an approved change breaks production.
