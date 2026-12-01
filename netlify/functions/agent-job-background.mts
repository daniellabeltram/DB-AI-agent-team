// Background function (15 min; Netlify answers the caller 202 at once and retries on error after 1 and 3 min).
// POST /.netlify/functions/agent-job-background, header x-job-secret == JOB_INVOKE_SECRET (constant time),
// body { jobId } only. Everything else (task, history) is read from Blobs. Idempotent: see _lib/jobs.ts.
// It never commits to GitHub: the only write path to main is the owner's Approve.
import type { Config, Context } from "@netlify/functions";
import { z } from "zod";
import { buildAgentSystemText, findAgent } from "./_lib/agents.ts";
import { defaultDeps, type ConsoleDeps } from "./_lib/blobs.ts";
import { claudeFromEnv } from "./_lib/claude.ts";
import { expectedOrigin } from "./_lib/csrf.ts";
import { logEvent, readJsonBody } from "./_lib/errors.ts";
import { createGitHub, githubConfig } from "./_lib/github.ts";
import { failIdleJob, invokeBackground, JOB_SECRET_HEADER, jobSecretMatches, runJob, type JobRuntime, type RunOutcome } from "./_lib/jobs.ts";

const Payload = z.strictObject({ jobId: z.string().min(1).max(64) });

export async function handleBackground(
  req: Request,
  deps: ConsoleDeps,
  makeRuntime: (deps: ConsoleDeps) => JobRuntime = productionRuntime,
): Promise<{ status: number; outcome?: RunOutcome }> {
  try {
    if (req.method !== "POST") return { status: 405 };
    if (!jobSecretMatches(req.headers.get(JOB_SECRET_HEADER), deps.env("JOB_INVOKE_SECRET"))) {
      logEvent("job_invoke_refused");
      return { status: 401 };
    }
    const parsed = Payload.safeParse(await readJsonBody(req, 1024));
    if (!parsed.success) return { status: 400 };
    let runtime: JobRuntime;
    try {
      runtime = makeRuntime(deps);
    } catch {
      // Missing env (logged by name in the helpers): fail the job now instead of leaving it to the reaper.
      await failIdleJob(deps, parsed.data.jobId);
      return { status: 204, outcome: "failed" };
    }
    const outcome = await runJob(parsed.data.jobId, deps, runtime);
    return { status: 204, outcome };
  } catch (err) {
    logEvent("error", { where: "agent-job-background", kind: err instanceof Error ? err.name : typeof err });
    return { status: 500 };
  }
}

function productionRuntime(deps: ConsoleDeps): JobRuntime {
  const origin = expectedOrigin(deps);
  return {
    claude: claudeFromEnv(deps),
    github: createGitHub(githubConfig(deps)),
    findAgent,
    agentSystemText: (agent) => buildAgentSystemText(agent),
    continueJob: async (jobId) => (origin ? invokeBackground(deps, origin, jobId) : false),
  };
}

// Background functions have no response body (Netlify returns 202 to the caller).
export default async (req: Request, _context: Context) => {
  const { status } = await handleBackground(req, defaultDeps());
  return new Response(null, { status });
};

// No custom path: it's reached only at /.netlify/functions/agent-job-background, with the secret.
// The "-background" file name makes it a background function.
export const config: Config = {
  method: ["POST"],
  rateLimit: { windowLimit: 30, windowSize: 60, aggregateBy: ["ip", "domain"] },
};
