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

Source of truth: `docs/api.md` §4.3 (the C-4 key list) and the key builders in `netlify/functions/_lib/blobs.ts` (`keys`). Store `console`, site-wide, `consistency: "strong"`. Ids match `^[A-Za-z0-9_-]{1,128}$`; session and lockout keys take a 64-hex hash.

| Key | Value | Written by | Retention |
|---|---|---|---|
| `auth/sessions/<sha256(sid)>` | Session record (never the raw session id) | login; logout deletes | Reaper deletes expired ones |
| `auth/lockout/<hmac(ip)>` | Failure counter + until (login and approve step-up) | login, approve | 15 min lockout |
| `jobs/<id>` | `{ jobId, agent, task, status, leaseOwner, leaseUntil, continuations, iterations, nextSeq, cancelRequested, createdAt, updatedAt, proposalId?, error? }` | jobs, background, reaper | 30 days after it finishes |
| `jobs/<id>/events/<seq 000000>` | `JobEvent` progress line for polling | background, reaper | Same as the job |
| `jobs/<id>/checkpoint` | `{ baseCommitSha, messages }`: the Claude messages, for resume and continuation | background | Same as the job |
| `proposals/<id>` | Proposal record: files with content, diff, status, `staleFiles?` (the id is derived from the job id) | background (`onlyIfNew`), approve, reject | Kept |
| `audit/<iso-ts>-<id>` | `{ action, proposalId, jobId, agent, at, commitSha?, files[] }` | approve, reject | Kept |
| `budget/<YYYY-MM-DD, Florida>` | `{ inputTokens, outputTokens, cacheReadTokens, cacheCreationTokens, calls }` for the day | every Claude call | Kept |
| *Planned (D-009 A1, not built):* `auth/unlock/<sha256(session_id)>` | `{ sub, unlockedAt, pwv }` console-password unlock bound to one Supabase session (auth site's store) | `POST /api/console/unlock`; `lock` deletes | Reaper deletes after 8 h |
| `ratelimit/<name>` | `{ starts: number[] }`: epoch-ms timestamps in a sliding 60 s window. v1 has one name, `job-starts` (5 job starts per minute, site-wide). **Timestamps only: no IP, no session id, no PII** | `POST /api/console/jobs` | Rewritten on every attempt; entries older than 60 s are dropped |

Optional second store, not built in v1: `forecast-cache`, key `<lat>,<lon>,<date>,<hour-bucket>`, Open-Meteo response at most 15 min old.

A checkpoint holds the owner's task text, repo file contents and model replies. Tell the owner not to paste client data into a task.

## Never store

Booking or questionnaire data (it stays in Netlify Forms), secrets, raw session tokens, or full IP addresses (hash them).

## Retention

A scheduled function (30 s limit, so page through `list`) deletes job events older than 30 days. Audit records are kept.
