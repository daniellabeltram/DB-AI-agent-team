# Netlify Functions: limits, syntax, config

Sources (read 2026-11-30): https://docs.netlify.com/build/functions/configuration/ (defaults table) · https://docs.netlify.com/build/functions/overview/ · https://docs.netlify.com/build/functions/background-functions/ · https://docs.netlify.com/manage/security/secure-access-to-sites/rate-limiting/ · https://docs.netlify.com/build/functions/lambda-compatibility/

Tip: any docs.netlify.com page is available as Markdown by adding `.md` to its URL; the index is `https://docs.netlify.com/llms.txt`.

## Defaults table (official)

| Setting | Default | Configurable? |
|---|---|---|
| Region | `cmh` (US East, Ohio) | Yes, Pro/Enterprise (**not on Free**) |
| Memory | 1024 MB | Yes, 1024–4096 MB on credit-based Pro/Enterprise (**not on Free**) |
| Synchronous execution limit | **60 seconds** | No |
| Scheduled execution limit | **30 seconds** | No |
| Background execution limit | **15 minutes** | No |
| Buffered request/response payload | **6 MB** (binary bodies are Base64, about 4.5 MB effective) | No |
| Streamed response payload | **20 MB** | No |
| Background request/response payload | **256 KB** | No |

The older Lambda-compatibility page lists a **10-second** limit for streamed responses in that legacy format. Use the modern syntax and design streams to finish within 60 s.

## Modern syntax

```ts
import type { Config, Context } from "@netlify/functions";
export default async (req: Request, context: Context) => new Response("Hello, world!");
export const config: Config = { path: "/hello", method: ["GET", "POST"] };
```

- `path` supports `URLPattern` (`/item/:sku`, values in `context.params`) and arrays. A custom path **disables** the default `/.netlify/functions/<name>` URL. `excludedPath` and `preferStatic: true` are also available.
- The default directory is `netlify/functions`, which must sit **outside the publish directory**.
- Module format: `.mts`/`.mjs` = ES modules (recommended). In ESM, `__dirname` is not available; use `import.meta.url`.
- Node runtime: follows the build's Node version; override with env `AWS_LAMBDA_JS_RUNTIME` (UI/CLI only).

## Background functions

`config.background = true` (or a `-background` filename). The client gets an empty **202** right away. **No streaming.** On error Netlify **retries after 1 minute, then again 2 minutes later**, so handlers must be idempotent. Available on credit-based Free, Personal and Pro plans, and on Enterprise.

## Rate limiting (`config.rateLimit`)

`{ windowLimit, windowSize (seconds, max 180), aggregateBy: ["ip", "domain"], action?: "rewrite", to? }`. Requests over the limit get 429, or a rewrite to the `to` page. **Available on Free.**
