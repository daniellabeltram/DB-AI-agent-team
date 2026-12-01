// Agent jobs (contract C-4; long-running-jobs skill):
//   POST /api/console/jobs              { agent, task }  → 202 { jobId }   (CSRF; ≤ 5 starts per minute; budget)
//   GET  /api/console/jobs/:id?after=N  → 200 { jobId, agent, status, createdAt, updatedAt, events[], lastSeq, ... }
//   POST /api/console/jobs/:id/cancel   → 200 { jobId, cancelRequested: true }   (CSRF; 409 when finished)
// The background run is started by calling agent-job-background with { jobId } and x-job-secret.
// Netlify's rateLimit is per function and the browser polls every 2-3 s, so the limit here covers polling;
// job starts have their own 5/min window in Blobs.
import type { Config, Context } from "@netlify/functions";
import { z } from "zod";
import { findAgent, type AgentDefinition } from "./_lib/agents.ts";
import { defaultDeps, keys, type ConsoleDeps } from "./_lib/blobs.ts";
import { checkBudget } from "./_lib/budget.ts";
import { JOB_SETTINGS } from "./_lib/claude.ts";
import { expectedOrigin, guardConsoleRequest } from "./_lib/csrf.ts";
import { HttpError, json, jsonError, logEvent, methodNotAllowed, readJsonBody, toErrorResponse } from "./_lib/errors.ts";
import { allowJobStart, createJob, invokeBackground, isJobId, jobView, loadJob, requestCancel, type JobRecord } from "./_lib/jobs.ts";

const CreateBody = z.strictObject({
  agent: z.string().min(1).max(64),
  task: z.string().trim().min(1).max(JOB_SETTINGS.maxTaskChars),
});

export interface JobsRuntime {
  findAgent?: (name: string) => Promise<AgentDefinition | undefined>;
  invoke?: (origin: string, jobId: string) => Promise<boolean>;
}

export async function handleJobs(req: Request, deps: ConsoleDeps, params: Record<string, string | undefined>, rt: JobsRuntime = {}): Promise<Response> {
  try {
    const url = new URL(req.url);
    const id = params.id;
    const isCancel = /\/cancel\/?$/.test(url.pathname);

    if (id === undefined) {
      if (req.method !== "POST") return methodNotAllowed(["POST"]);
      return await createJobRoute(req, deps, rt);
    }
    if (isCancel) {
      if (req.method !== "POST") return methodNotAllowed(["POST"]);
      const auth = await guardConsoleRequest(req, deps, { stateChanging: true });
      if (!auth.ok) return auth.response;
      if (!isJobId(id)) return jsonError(404, "not_found", "That job doesn't exist.");
      const r = await requestCancel(deps, id);
      if (r === "missing") return jsonError(404, "not_found", "That job doesn't exist.");
      if (r === "finished") return jsonError(409, "conflict", "That job has already finished.");
      logEvent("job_cancel_requested", { jobId: id });
      return json({ jobId: id, cancelRequested: true });
    }
    if (req.method !== "GET") return methodNotAllowed(["GET"]);
    const auth = await guardConsoleRequest(req, deps);
    if (!auth.ok) return auth.response;
    const hit = isJobId(id) ? await loadJob(deps, id) : null;
    if (!hit) return jsonError(404, "not_found", "That job doesn't exist.");
    const afterRaw = url.searchParams.get("after");
    const after = afterRaw !== null && /^-?\d{1,6}$/.test(afterRaw) ? Number(afterRaw) : -1;
    return json(await jobView(deps, hit.value, after));
  } catch (err) {
    return toErrorResponse(err, "console-jobs");
  }
}

async function createJobRoute(req: Request, deps: ConsoleDeps, rt: JobsRuntime): Promise<Response> {
  const auth = await guardConsoleRequest(req, deps, { stateChanging: true });
  if (!auth.ok) return auth.response;
  const parsed = CreateBody.safeParse(await readJsonBody(req, 32 * 1024));
  if (!parsed.success) throw new HttpError(400, "invalid_request", `Describe the task in 1 to ${JOB_SETTINGS.maxTaskChars} characters.`);
  const agent = await (rt.findAgent ?? findAgent)(parsed.data.agent);
  if (!agent) return jsonError(404, "not_found", "That agent doesn't exist.");
  const over = await checkBudget(deps);
  if (over) return over;
  if (!(await allowJobStart(deps))) return jsonError(429, "rate_limited", "Too many jobs started in the last minute. Wait a moment and try again.");

  const origin = expectedOrigin(deps);
  if (!origin) throw new HttpError(500, "server_error", "Something went wrong. Please try again.");
  const job = await createJob(deps, agent.name, parsed.data.task);
  const invoked = await (rt.invoke ?? ((o, j) => invokeBackground(deps, o, j)))(origin, job.jobId);
  if (!invoked) {
    const failed: JobRecord = { ...job, status: "failed", error: "error", updatedAt: deps.now() };
    await deps.store.setJSON(keys.job(job.jobId), failed);
    return jsonError(502, "upstream_error", "The job couldn't be started. Please try again.");
  }
  logEvent("job_created", { jobId: job.jobId, agent: agent.name });
  return json({ jobId: job.jobId }, { status: 202 });
}

export default async (req: Request, context: Context) => handleJobs(req, defaultDeps(), context.params ?? {});

export const config: Config = {
  path: ["/api/console/jobs", "/api/console/jobs/:id", "/api/console/jobs/:id/cancel"],
  method: ["GET", "POST"],
  rateLimit: { windowLimit: 60, windowSize: 60, aggregateBy: ["ip", "domain"] },
};
