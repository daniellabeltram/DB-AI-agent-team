---
name: netlify-functions
description: How to write PhotobookingTeam Netlify Functions - modern syntax, config (path, method, rateLimit, background), the official limits (60 s sync, 20 MB stream, 15 min background, 256 KB background payload, 30 s scheduled) and the Free-plan constraints. Use when creating, changing or reviewing anything in netlify/functions.
user-invocable: false
---

# Netlify Functions (S5)

Owner: `netlify-engineer`. Shared by `software-architect`, `api-integration-open-meteo`, `security-expert`, `agent-console-engineer` and `supabase-auth-engineer`.

Source: https://docs.netlify.com/build/functions/configuration/ (add `.md` to any docs.netlify.com URL for Markdown).

## Official defaults (Free plan: none of these can be changed)

| Setting | Value |
|---|---|
| Synchronous execution | **60 s** |
| Scheduled execution | **30 s** |
| Background execution | **15 min** |
| Buffered request/response | **6 MB** (binary is Base64, about 4.5 MB effective) |
| Streamed response | **20 MB** |
| Background request/response | **256 KB** |
| Memory | 1024 MB (higher needs Pro) |
| Region | `cmh` US East (choosing one needs Pro) |

## Modern syntax (ES modules, `.mts`)

```ts
import type { Config, Context } from "@netlify/functions";

export default async (req: Request, context: Context) => {
  return Response.json({ ok: true });
};

export const config: Config = {
  path: "/api/forecast",
  method: ["GET"],
  rateLimit: { windowLimit: 60, windowSize: 60, aggregateBy: ["ip", "domain"] },
};
```

- `path` supports `URLPattern` (`/api/console/jobs/:id`), and the values are in `context.params`. With a custom path, the default `/.netlify/functions/<name>` URL is not used.
- `rateLimit`: `windowSize` is in seconds (**max 180**); `aggregateBy` is `ip` and/or `domain`; `action: "rewrite"` with `to` is optional.
- **Background:** `config.background = true` (or a `-background` filename). The client gets an empty **202**. No streaming. **Netlify retries on error after 1 min and again after 2 more min, so the handler must be idempotent.**
- **Scheduled:** `config.schedule = "@daily"` (cron syntax); 30 s limit.
- **Streaming:** return `new Response(readableStream, { headers: { "content-type": "text/event-stream" } })`. Assume it must finish within 60 s.
- Env: `process.env.NAME` or `Netlify.env.get("NAME")`. Scope must include **Functions**; variables in `netlify.toml` are **not** visible to functions.
- Put the directory (`netlify/functions`) outside the publish dir. Helpers go in `netlify/functions/_lib/`.

## Our endpoints

| Path | Type | Owner |
|---|---|---|
| `/api/forecast` | sync GET | api-integration-open-meteo |
| `/api/console/login`, `/logout` | sync POST | agent-console-engineer + security |
| `/api/console/agents` | sync GET | agent-console-engineer |
| `/api/console/chat` | sync POST, streamed | agent-console-engineer |
| `/api/console/jobs`, `/jobs/:id` | sync | agent-console-engineer |
| `agent-job-background` | background | agent-console-engineer |
| `/api/console/proposals/:id/approve` and `/reject` | sync POST | agent-console-engineer + security |
| `console-reaper` | scheduled | agent-console-engineer |

Bookings have **no function**: they use Netlify Forms (D-002).

## Handler checklist

- [ ] Auth first (`requireSession`) on every `/api/console/*` route
- [ ] Validate input (Zod); return 400/422 with `{ error: { code, message } }`
- [ ] `rateLimit` set
- [ ] Never return upstream error bodies or secrets; log ids, not PII
- [ ] Fits the time and size limits; anything long becomes a background job
- [ ] Unit test calls the default export with a real `Request`
