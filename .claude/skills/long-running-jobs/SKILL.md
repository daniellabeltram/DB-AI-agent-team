---
name: long-running-jobs
description: The pattern for running multi-step Agent Console jobs within Netlify limits - sync starter, 15-minute background function, Blobs job state, polling, leases and idempotency under Netlify's automatic retries, checkpoints and continuations, cancellation and a scheduled reaper. Use when building or debugging agent jobs or any work that can exceed 60 seconds.
user-invocable: false
---

# Long-running jobs (S14)

Owner: `agent-console-engineer`. Shared by `software-architect`, `qa-engineer` and `netlify-engineer`.

Source: `docs/04-agent-console-and-security.md` §6; Netlify background functions docs.

## Limits that shape the design

Sync 60 s · background **15 min**, **256 KB** payload, **no response body** (202 at once), **retried after 1 min and again after 2 more min on error** · scheduled 30 s. All available on the Free plan.

## Flow

1. `POST /api/console/jobs { agent, task }` (sync, session plus CSRF): validate, create `jobs/<id>` `{status:"queued"}` (strong consistency), then call the background function at its own URL with `x-job-secret: JOB_INVOKE_SECRET` and body `{ jobId }` **only**. Return `202 { jobId }`.
2. `agent-job-background`:
   - Compare `x-job-secret` with `timingSafeEqual`; reject a mismatch.
   - Read the job. Exit if `done`/`failed`/`cancelled`, or if `running` with `leaseUntil > now` (a duplicate or retry).
   - Take the lease with an etag-conditional write: `status:"running", leaseOwner, leaseUntil: now + LEASE_MS`. **`LEASE_MS` is 5 min** (`netlify/functions/_lib/jobs.ts`). Renew it at the top of every iteration **and again right after `recordUsage`, before any tool runs**: one Claude call can take up to 4 min and the tools come after it, so a single renewal could let the lease lapse mid-step. The renewal throws `LeaseLost` if another run took the job, so then no tool runs. A new job starts with an already-expired lease so the reaper can catch one that never starts.
   - Load the `checkpoint` (messages) if it exists, otherwise build the first prompt.
   - Loop: Claude call (stream + `finalMessage()`) → run tools → append events `jobs/<id>/events/<seq>` → save the checkpoint → check `cancelRequested` → stop at **25 iterations** or when done.
   - At **13 min** elapsed: `status:"continuing"`, `continuations += 1`, re-invoke itself with the same `jobId`. More than **3** continuations → `failed: "too long"`.
   - On `propose_changes`: write `proposals/<pid>`, set the job `done` with `proposalId`.
3. Browser polls `GET /api/console/jobs/<id>?after=<seq>` every 2–3 s, renders the new events, and stops polling on done, failed or cancelled.
4. `console-reaper` (scheduled, `@hourly`): mark non-finished jobs whose lease expired more than 10 min ago as `failed: "stalled"` (and delete old events and checkpoints).

## Idempotency rules

- Every side effect is keyed by the jobId (event seq numbers, proposal id derived from the jobId), so a retry overwrites instead of duplicating.
- The background function **never commits to GitHub**. Only the human Approve endpoint does.
- Token usage is recorded per Claude call, before tools run.

## Cancel

`POST /api/console/jobs/<id>/cancel` sets `cancelRequested: true`. The loop checks it between iterations and sets `status: "cancelled"`.

## Tests

A duplicate invocation runs once; a crash mid-loop resumes from the checkpoint; cancel stops the loop; the continuation cap works; the reaper marks stalled jobs; a missing secret returns 401.
