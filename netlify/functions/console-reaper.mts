// Scheduled (hourly, 30 s limit): marks jobs whose lease expired more than 10 min ago as failed "stalled",
// purges events and checkpoints of finished jobs older than 30 days, and deletes expired session records and
// spent login-lockout records (auth/lockout/*: lock ended and 15 min failure window passed).
// Not reachable over HTTP (scheduled functions have no path).
import type { Config } from "@netlify/functions";
import { defaultDeps, type ConsoleDeps } from "./_lib/blobs.ts";
import { logEvent } from "./_lib/errors.ts";
import { reap, type ReapResult } from "./_lib/jobs.ts";

/** Stop well inside the 30 s scheduled-function limit. */
export const REAPER_BUDGET_MS = 25_000;

export async function handleReaper(deps: ConsoleDeps): Promise<ReapResult> {
  const result = await reap(deps, deps.now() + REAPER_BUDGET_MS);
  logEvent("reaper", { ...result });
  return result;
}

export default async () => {
  await handleReaper(defaultDeps());
};

export const config: Config = {
  schedule: "@hourly",
};
