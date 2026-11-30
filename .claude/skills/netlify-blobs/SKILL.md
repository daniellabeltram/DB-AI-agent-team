---
name: netlify-blobs
description: How PhotobookingTeam uses Netlify Blobs for Agent Console state only (jobs, events, proposals, audit, lockouts, token budget) - getStore API, strong vs eventual consistency, key layouts, limits and conditional writes. Use when reading or writing Blobs or designing console data. Bookings are NOT in Blobs (Netlify Forms, D-002).
user-invocable: false
---

# Netlify Blobs data design (S6)

Owner: `netlify-engineer`. Shared by `software-architect`, `api-integration-open-meteo` (optional forecast cache), `security-expert` and `agent-console-engineer`.

Source: https://docs.netlify.com/build/data-and-storage/netlify-blobs.md

## API

```ts
import { getStore } from "@netlify/blobs";

const store = getStore({ name: "console", consistency: "strong" });
await store.setJSON("jobs/abc", { status: "queued" }, { metadata: { agent: "qa-engineer" } });
const job = await store.get("jobs/abc", { type: "json" });          // or "text" | "blob" | "stream" | "arrayBuffer"
const meta = await store.getMetadata("jobs/abc");
const { blobs } = await store.list({ prefix: "jobs/abc/events/" });
await store.delete("jobs/abc");
```

- **Consistency:** the default is `eventual` (changes can take up to **60 s** to show everywhere). Use `"strong"` for job status, events, proposals, lockouts and budget.
- Use a **site-wide store** (`getStore`). A deploy store (`getDeployStore`) is wiped by every redeploy, and every Approve redeploys.
- Conditional writes (etag, `onlyIfMatch`, `onlyIfNew`) for leases. Check the exact option names in the Blobs API reference before relying on them.
- Limits: object ≤ **5 GB**; key ≤ **600 bytes**; store name ≤ **64 bytes** with no `/` or `:`.
- Encrypted at rest and in transit. **No public URL**: only functions, edge functions, build plugins and the CLI can read it. `netlify dev` gives a local sandbox.

## Stores and keys

| Store | Key | Value |
|---|---|---|
| `console` | `jobs/<jobId>` | `{ agent, task, status, leaseUntil, continuations, createdAt, proposalId? }` |
| `console` | `jobs/<jobId>/events/<seq 6-digit>` | `{ t, type, text }` progress lines for polling |
| `console` | `jobs/<jobId>/checkpoint` | Claude `messages` array for continuation |
| `console` | `proposals/<id>` | `{ agent, summary, files[], baseCommitSha, status, diff }` |
| `console` | `audit/<ISO timestamp>-<id>` | `{ action, proposalId, commitSha, files[] }` |
| `console` | `auth/lockout/<ip-hash>` | failure counter + until |
| `console` | `budget/<yyyy-mm-dd>` | `{ inputTokens, outputTokens }` |
| `forecast-cache` (optional) | `<lat>,<lon>,<date>,<hour-bucket>` | Open-Meteo response, at most 15 min old |

## Never store

Booking or questionnaire data (it stays in Netlify Forms), secrets, raw session tokens, or full IP addresses (hash them).

## Retention

A scheduled function (30 s limit, so page through `list`) deletes job events older than 30 days. Audit records are kept.
