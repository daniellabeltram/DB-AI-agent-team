# 03 · Architecture: static Netlify site + Netlify Functions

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
│ POST /api/bookings            → validate, store in Blobs, notify photographer │
│ POST /api/console/login       → password check, HttpOnly session cookie       │
│ GET  /api/console/agents      → list agents (bundled from .claude/agents)     │
│ POST /api/console/chat        → stream Claude reply (≤ 60 s)                  │
│ POST /api/console/jobs        → start long agent job (sync, returns 202+id)   │
│      agent-job-background     → runs up to 15 min, writes progress to Blobs   │
│ GET  /api/console/jobs/:id    → poll job status/events                        │
│ POST /api/console/proposals/:id/approve → commit to GitHub (Git Data API)     │
│ GET  /api/admin/bookings      → photographer's booking inbox                  │
└───────┬───────────────┬────────────────────┬───────────────────┬─────────────┘
        │               │                    │                   │
   Open-Meteo      Netlify Blobs        Claude API          GitHub REST API
   (forecast)   (bookings, jobs,     (Messages API,      (fine-grained PAT,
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

## 3. Where booking requests are stored

| Option | Pros | Cons |
|---|---|---|
| **Netlify Forms** | No backend code; spam filter, honeypot and reCAPTCHA 2; email and webhook notifications; free on credit plans | Data lives in the Netlify Forms UI and API, not in our model. Needs a static HTML "blueprint" form for detection. Limited server-side validation. 8 MB request cap. The app and agents can't easily query it |
| **Netlify Blobs via a function** ✅ | Full validation (Zod), our own schema, encrypted at rest and in transit, **no public URL** (only reachable through functions, edge functions, build plugins and the CLI), works with `netlify dev` locally | We build the inbox view and notifications ourselves. Key-value only, no SQL |
| Netlify Database (`@netlify/database`, Postgres) | SQL queries and reporting | More setup. Worth it later if bookings grow or need search and analytics |

**Recommendation:** store bookings in **Netlify Blobs**, written by `POST /api/bookings`. Optionally *also* send a notification to the photographer by email (provider API key in env) or by a webhook. Plan to move to Netlify Database if querying gets complex.

### Blobs API we will use

```ts
import { getStore } from "@netlify/blobs";

const bookings = getStore({ name: "bookings", consistency: "strong" });
// Key: bookings/<yyyy-mm>/<uuid>; list with a prefix for the monthly inbox
await bookings.setJSON(`bookings/2026-12/${id}`, record, { metadata: { status: "new" } });
const rec = await bookings.get(`bookings/2026-12/${id}`, { type: "json" });
const { blobs } = await bookings.list({ prefix: "bookings/2026-12/" });
```

- Default consistency is **eventual (propagation up to 60 s)**. Use `consistency: "strong"` for bookings, job status and proposals so a read right after a write sees the new value.
- Limits: object **≤ 5 GB**, key **≤ 600 bytes**, store name **≤ 64 bytes** with no `/` or `:`.
- Use **site-wide stores** (`getStore`) for bookings, jobs and proposals. A deploy-specific store (`getDeployStore`) would lose data on each redeploy, and the Agent Console redeploys often.
- Write a scheduled function (30 s limit) for **retention cleanup**, e.g. delete unconverted requests older than 12 months.

### Booking function sketch

```ts
// netlify/functions/bookings.mts
import type { Config, Context } from "@netlify/functions";
import { getStore } from "@netlify/blobs";
import { bookingSchema } from "../../src/lib/booking-schema";

export default async (req: Request, context: Context) => {
  const form = await req.json().catch(() => null);
  if (!form || form.company_website) return new Response(null, { status: 204 }); // honeypot: drop silently
  const parsed = bookingSchema.safeParse(form);
  if (!parsed.success) return Response.json({ errors: parsed.error.flatten() }, { status: 422 });

  const id = crypto.randomUUID();
  const month = parsed.data.preferredDate.slice(0, 7);
  await getStore({ name: "bookings", consistency: "strong" }).setJSON(
    `bookings/${month}/${id}`,
    { ...parsed.data, id, createdAt: new Date().toISOString(), status: "new" },
  );
  // Do not log PII; log only the id.
  console.log("booking stored", id);
  return Response.json({ id }, { status: 201 });
};

export const config: Config = {
  path: "/api/bookings",
  method: "POST",
  rateLimit: { windowLimit: 5, windowSize: 60, aggregateBy: ["ip", "domain"] },
};
```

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
| `NOTIFY_EMAIL_API_KEY` | Functions | ✓ | Optional, booking notification email |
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
3. PRs get **Deploy Previews**, which is useful if we later switch agent commits to PRs ([04](04-agent-console-and-security.md) §5.4).
4. Use instant rollback in the Netlify UI if an approved change breaks production.
