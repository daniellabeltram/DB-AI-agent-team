// Long-running agent jobs (long-running-jobs skill; docs/04 §6; contract C-4).
//
//   console-jobs (sync)     creates jobs/<id> {queued} and invokes agent-job-background with { jobId } only
//   agent-job-background    takes a lease (etag-conditional write), resumes from jobs/<id>/checkpoint, runs
//                           the Claude tool loop, appends jobs/<id>/events/<seq>, saves a checkpoint after
//                           every iteration, checks cancelRequested between iterations, hands off to a
//                           continuation before 13 min, and stops at 25 iterations or 3 continuations
//   console-reaper          marks jobs whose lease expired more than 10 min ago as failed "stalled", and
//                           deletes old finished jobs, expired sessions and spent login-lockout records
//
// Idempotency: every side effect is keyed by the job id (event seq numbers come from the job record, the
// proposal id is derived from the job id), so a Netlify retry overwrites instead of duplicating. Jobs never
// commit to GitHub. Token usage is recorded after every Claude call and before any tool runs.
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import type { BetaContentBlock, BetaContentBlockParam, BetaMessageParam, BetaToolResultBlockParam } from "@anthropic-ai/sdk/resources/beta/messages/messages";
import type { AgentDefinition } from "./agents.ts";
import { LOCKOUT, type LockoutRecord } from "./auth.ts";
import { keys, updateJSON, type ConsoleDeps } from "./blobs.ts";
import { getBudgetStatus, recordUsage } from "./budget.ts";
import {
  AGENT_TOOLS, ClaudeCallError, echoContent, JOB_SETTINGS, systemBlocks, type ClaudeCaller, type ClaudeResult,
} from "./claude.ts";
import { unifiedDiff } from "./diff.ts";
import { HttpError, logEvent } from "./errors.ts";
import { GitHubError, type GitHubClient } from "./github.ts";
import { checkProposalFiles, checkReadPath, LIMITS, type ProposedFile } from "./paths.ts";
import {
  DIFF_MAX_CHARS, PROPOSAL_MAX_TOTAL_BYTES, proposalIdForJob, SUMMARY_MAX_CHARS, type ProposalRecord,
} from "./proposals.ts";

// ---------------------------------------------------------------- records

export type JobStatus = "queued" | "running" | "continuing" | "done" | "failed" | "cancelled";
export const TERMINAL: ReadonlySet<JobStatus> = new Set(["done", "failed", "cancelled"]);
/** Generic failure reasons shown to the owner. */
export type JobError = "too long" | "stalled" | "budget" | "error" | "refused";

export interface JobRecord {
  jobId: string;
  agent: string;
  /** The owner's task text (never client data; the UI says so). */
  task: string;
  status: JobStatus;
  createdAt: number;
  updatedAt: number;
  /** A run holds the job while now < leaseUntil. Expired (or never taken) when leaseUntil <= now. */
  leaseUntil: number;
  leaseOwner: string | null;
  continuations: number;
  /** Claude calls so far, across runs. */
  iterations: number;
  /** The next event sequence number. */
  nextSeq: number;
  cancelRequested: boolean;
  proposalId?: string;
  error?: JobError;
}

export type JobEventType = "info" | "tool" | "text" | "error";

export interface JobEventRecord {
  seq: number;
  t: string;
  type: JobEventType;
  text: string;
}

export interface Checkpoint {
  baseCommitSha: string;
  messages: BetaMessageParam[];
}

export const LEASE_MS = 5 * 60 * 1000;
/** The reaper fails a non-finished job whose lease expired more than this long ago. */
export const STALL_AFTER_MS = 10 * 60 * 1000;
export const EVENT_TEXT_MAX = 4000;
export const EVENTS_PER_POLL = 100;
/** Job starts allowed per rolling minute (Netlify's rateLimit is per function, and polling shares it). */
export const JOB_STARTS_PER_MINUTE = 5;
const MIN_CALL_MS = 60_000;

const JOB_ID = /^j-[A-Za-z0-9_-]{22}$/;
export const isJobId = (id: string) => JOB_ID.test(id);
export const newJobId = () => `j-${randomBytes(16).toString("base64url")}`;

export async function loadJob(deps: ConsoleDeps, jobId: string) {
  if (!isJobId(jobId)) return null;
  return deps.store.getJSON<JobRecord>(keys.job(jobId));
}

/** Creates `jobs/<id>` as queued. The lease starts expired so the reaper can catch a job that never starts. */
export async function createJob(deps: ConsoleDeps, agent: string, task: string): Promise<JobRecord> {
  const now = deps.now();
  const job: JobRecord = {
    jobId: newJobId(), agent, task, status: "queued", createdAt: now, updatedAt: now, leaseUntil: now,
    leaseOwner: null, continuations: 0, iterations: 0, nextSeq: 0, cancelRequested: false,
  };
  const res = await deps.store.setJSON(keys.job(job.jobId), job, { onlyIfNew: true });
  if (!res.modified) throw new Error("job id collision");
  return job;
}

/** Sliding one-minute window of job starts. Returns false when the limit is reached. */
export async function allowJobStart(deps: ConsoleDeps): Promise<boolean> {
  const now = deps.now();
  let allowed = false;
  await updateJSON<{ starts: number[] }>(deps.store, keys.rateWindow("job-starts"), (cur) => {
    const starts = (cur?.starts ?? []).filter((t) => now - t < 60_000);
    allowed = starts.length < JOB_STARTS_PER_MINUTE;
    return { starts: allowed ? [...starts, now] : starts };
  });
  return allowed;
}

// ---------------------------------------------------------------- the polling view (GET /jobs/:id)

export interface JobViewBody {
  jobId: string;
  agent: string;
  status: JobStatus;
  createdAt: string;
  updatedAt: string;
  events: JobEventRecord[];
  lastSeq: number;
  cancelRequested: boolean;
  proposalId?: string;
  error?: JobError;
}

export async function jobView(deps: ConsoleDeps, job: JobRecord, after: number): Promise<JobViewBody> {
  const events: JobEventRecord[] = [];
  const from = Math.max(0, after + 1);
  const to = Math.min(job.nextSeq, from + EVENTS_PER_POLL);
  const hits = await Promise.all(
    Array.from({ length: Math.max(0, to - from) }, (_, i) => deps.store.getJSON<JobEventRecord>(keys.jobEvent(job.jobId, from + i))),
  );
  for (const h of hits) if (h) events.push(h.value);
  const lastSeq = events.length ? events[events.length - 1]!.seq : Math.max(after, -1);
  return {
    jobId: job.jobId, agent: job.agent, status: job.status,
    createdAt: new Date(job.createdAt).toISOString(), updatedAt: new Date(job.updatedAt).toISOString(),
    events, lastSeq, cancelRequested: job.cancelRequested,
    ...(job.proposalId ? { proposalId: job.proposalId } : {}),
    ...(job.error ? { error: job.error } : {}),
  };
}

/** POST /jobs/:id/cancel. A job no run holds right now is cancelled at once; a running one at its next check. */
export async function requestCancel(deps: ConsoleDeps, jobId: string): Promise<"ok" | "finished" | "missing"> {
  if (!(await loadJob(deps, jobId))) return "missing";
  let result: "ok" | "finished" = "ok";
  await updateJSON<JobRecord>(deps.store, keys.job(jobId), (cur) => {
    if (!cur) throw new Error("job vanished");
    if (TERMINAL.has(cur.status)) {
      result = "finished";
      return cur;
    }
    const now = deps.now();
    const idle = cur.leaseUntil <= now; // queued, continuing, or a crashed run
    return { ...cur, cancelRequested: true, updatedAt: now, ...(idle ? { status: "cancelled" as const, leaseOwner: null } : {}) };
  });
  return result;
}

/** Fails a job that no run holds (used when a run can't even start, e.g. missing env). */
export async function failIdleJob(deps: ConsoleDeps, jobId: string): Promise<void> {
  if (!isJobId(jobId) || !(await loadJob(deps, jobId))) return;
  await updateJSON<JobRecord>(deps.store, keys.job(jobId), (cur) => {
    if (!cur) throw new Error("job vanished");
    if (TERMINAL.has(cur.status) || cur.leaseUntil > deps.now()) return cur;
    return { ...cur, status: "failed", error: "error", leaseOwner: null, updatedAt: deps.now() };
  });
}

// ---------------------------------------------------------------- background invocation

export const JOB_SECRET_HEADER = "x-job-secret";
export const BACKGROUND_PATH = "/.netlify/functions/agent-job-background";

/** Constant-time check of the internal invocation secret (hashing first makes the lengths equal). */
export function jobSecretMatches(given: string | null, expected: string | undefined): boolean {
  if (!expected || expected.length < 32 || !given) return false;
  const a = createHash("sha256").update(given).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

/** Calls agent-job-background with { jobId } only (256 KB payload limit; the task lives in Blobs). */
export async function invokeBackground(deps: ConsoleDeps, origin: string, jobId: string, fetchImpl: FetchLike = fetch): Promise<boolean> {
  const secret = deps.env("JOB_INVOKE_SECRET");
  if (!secret || secret.length < 32) {
    logEvent("config_error", { missing: "JOB_INVOKE_SECRET" });
    return false;
  }
  try {
    const res = await fetchImpl(`${origin}${BACKGROUND_PATH}`, {
      method: "POST",
      headers: { "content-type": "application/json", [JOB_SECRET_HEADER]: secret },
      body: JSON.stringify({ jobId }),
      signal: AbortSignal.timeout(10_000),
    });
    await res.body?.cancel().catch(() => undefined);
    if (res.status !== 202 && res.status !== 200) {
      logEvent("job_invoke_failed", { jobId, status: res.status });
      return false;
    }
    return true;
  } catch (err) {
    logEvent("job_invoke_failed", { jobId, kind: err instanceof Error ? err.name : "unknown" });
    return false;
  }
}

// ---------------------------------------------------------------- tool input schemas (server-side re-check)

const ListFilesInput = z.strictObject({ prefix: z.string().max(LIMITS.maxPathLength) });
const ReadFileInput = z.strictObject({ path: z.string().min(1).max(LIMITS.maxPathLength) });
const ProposeInput = z.strictObject({
  summary: z.string().trim().min(1).max(SUMMARY_MAX_CHARS),
  files: z.array(z.unknown()).min(1).max(LIMITS.maxFiles),
});

// ---------------------------------------------------------------- the runner

export interface JobRuntime {
  claude: ClaudeCaller;
  github: GitHubClient;
  findAgent: (name: string) => Promise<AgentDefinition | undefined>;
  agentSystemText: (agent: AgentDefinition) => Promise<string>;
  /** Re-invokes agent-job-background for the same job (a continuation). */
  continueJob: (jobId: string) => Promise<boolean>;
}

export type RunOutcome =
  | "skipped" // finished already, or another run holds the lease
  | "done"
  | "failed"
  | "cancelled"
  | "continuing"
  | "lease_lost";

class LeaseLost extends Error {
  override name = "LeaseLost";
}

const clip = (s: string, max = EVENT_TEXT_MAX) => (s.length > max ? `${s.slice(0, max - 1)}…` : s);

/** Runs one background invocation for `jobId`. Never throws for expected failures; returns the outcome. */
export async function runJob(jobId: string, deps: ConsoleDeps, rt: JobRuntime): Promise<RunOutcome> {
  if (!isJobId(jobId)) return "skipped";
  const runId = randomBytes(9).toString("base64url");
  const runStart = deps.now();
  const jobKey = keys.job(jobId);

  // ---- 1. take the lease (conditional on the etag we read)
  const hit = await deps.store.getJSON<JobRecord>(jobKey);
  if (!hit) return "skipped";
  const first = hit.value;
  if (TERMINAL.has(first.status) || first.leaseUntil > runStart) {
    logEvent("job_skip", { jobId, status: first.status });
    return "skipped";
  }
  const taken: JobRecord = { ...first, status: "running", leaseOwner: runId, leaseUntil: runStart + LEASE_MS, updatedAt: runStart };
  const lease = await deps.store.setJSON(jobKey, taken, hit.etag !== undefined ? { onlyIfMatch: hit.etag } : { onlyIfNew: true });
  if (!lease.modified) {
    logEvent("job_skip", { jobId, status: "lease_race" });
    return "skipped";
  }
  let job = taken;

  /** Read-modify-write that fails if another run took the job. Merges concurrent cancel requests. */
  const update = async (fn: (cur: JobRecord) => JobRecord): Promise<JobRecord> => {
    job = await updateJSON<JobRecord>(deps.store, jobKey, (cur) => {
      if (!cur || cur.leaseOwner !== runId) throw new LeaseLost();
      return { ...fn(cur), updatedAt: deps.now() };
    });
    return job;
  };

  /** Event at the next seq (written first, then the counter: a crash in between just rewrites the same seq). */
  const event = async (type: JobEventType, text: string) => {
    const seq = job.nextSeq;
    await deps.store.setJSON(keys.jobEvent(jobId, seq), { seq, t: new Date(deps.now()).toISOString(), type, text: clip(text) });
    await update((cur) => ({ ...cur, nextSeq: Math.max(cur.nextSeq, seq + 1) }));
  };

  const finish = async (status: "done" | "failed" | "cancelled", extra: Partial<JobRecord> = {}): Promise<RunOutcome> => {
    await update((cur) => ({ ...cur, ...extra, status, leaseOwner: null, leaseUntil: deps.now() }));
    logEvent("job_finished", { jobId, status, error: extra.error ?? null, iterations: job.iterations });
    return status;
  };

  const fail = async (error: JobError, message: string) => {
    await event("error", message);
    return finish("failed", { error });
  };

  try {
    if (job.cancelRequested) {
      await event("info", "Cancelled.");
      return await finish("cancelled");
    }
    const agent = await rt.findAgent(job.agent);
    if (!agent) return await fail("error", "That agent isn't available any more.");

    // ---- 2. resume from the checkpoint, or start
    const cpKey = keys.jobCheckpoint(jobId);
    let checkpoint = (await deps.store.getJSON<Checkpoint>(cpKey))?.value ?? null;
    if (!checkpoint) {
      const baseCommitSha = await rt.github.headSha();
      checkpoint = {
        baseCommitSha,
        messages: [{
          role: "user",
          content:
            `Task from the owner (Agent Console job ${jobId}, ${new Date(runStart).toISOString().slice(0, 10)}):\n` +
            `<task>\n${job.task}\n</task>\n\n` +
            `The repository is at commit ${baseCommitSha} on main. list_files and read_file read that commit, ` +
            "and your proposal is diffed against it.",
        }],
      };
      await deps.store.setJSON(cpKey, checkpoint);
      await event("info", `Started ${agent.persona ?? agent.name} on main at ${baseCommitSha.slice(0, 7)}.`);
    } else {
      await event("info", job.continuations > 0 ? `Resumed (continuation ${job.continuations} of ${JOB_SETTINGS.maxContinuations}).` : "Resumed from the last checkpoint.");
    }
    const base = checkpoint.baseCommitSha;
    const system = systemBlocks(await rt.agentSystemText(agent), "job");
    const tools = new ToolRunner(rt.github, base, deps, job, agent);

    // ---- 3. the loop
    for (;;) {
      job = await update((cur) => ({ ...cur, leaseUntil: deps.now() + LEASE_MS }));
      if (job.cancelRequested) {
        await event("info", "Cancelled.");
        return await finish("cancelled");
      }
      if (job.iterations >= JOB_SETTINGS.maxIterations) {
        return await fail("too long", `Stopped after ${JOB_SETTINGS.maxIterations} steps without a proposal.`);
      }
      const elapsed = deps.now() - runStart;
      const callBudget = Math.min(JOB_SETTINGS.callTimeoutMs, JOB_SETTINGS.runBudgetMs - elapsed);
      if (callBudget < MIN_CALL_MS) {
        if (job.continuations >= JOB_SETTINGS.maxContinuations) {
          return await fail("too long", "Stopped: the job ran out of time (4 runs of 13 minutes).");
        }
        await event("info", "Handing over to a fresh run (time limit per run).");
        await update((cur) => ({ ...cur, status: "continuing", continuations: cur.continuations + 1, leaseOwner: null, leaseUntil: deps.now() }));
        // The lease is released: from here this run writes nothing except a failure if the hand-off fails.
        const ok = await rt.continueJob(jobId);
        logEvent("job_continuing", { jobId, continuations: job.continuations, invoked: ok });
        if (!ok) {
          await updateJSON<JobRecord>(deps.store, jobKey, (cur) => {
            if (!cur) throw new Error("job vanished");
            if (cur.status !== "continuing" || cur.leaseOwner !== null) return cur;
            return { ...cur, status: "failed", error: "error", updatedAt: deps.now() };
          });
          return "failed";
        }
        return "continuing";
      }
      const budget = await getBudgetStatus(deps);
      if (budget.exhausted) return await fail("budget", "Daily AI budget reached. The job stopped; nothing was proposed.");

      let result: ClaudeResult;
      try {
        result = await rt.claude(
          { model: agent.model, maxTokens: JOB_SETTINGS.maxTokens, effort: agent.effort, system, messages: checkpoint.messages, tools: AGENT_TOOLS },
          { timeoutMs: callBudget },
        );
      } catch (err) {
        if (err instanceof ClaudeCallError) {
          await recordUsage(deps, err.usage);
          const busy = err.kind === "rate_limited" || err.kind === "overloaded";
          return await fail("error", busy ? "Claude is busy right now. Try the job again in a few minutes." : "The agent call failed. Nothing was proposed.");
        }
        throw err;
      }
      // Usage first, before any tool runs (long-running-jobs skill).
      await recordUsage(deps, result.usage);
      // L-2: renew the lease here too, not only at the top of the loop. The Claude call can take up to 4 min
      // and the tools (up to 20 reads at 15 s each for propose_changes) come after it, so one renewal per
      // iteration could let the lease lapse mid-step. `update` throws LeaseLost if another run took the job
      // during the call, so then no tool runs.
      job = await update((cur) => ({ ...cur, iterations: cur.iterations + 1, leaseUntil: deps.now() + LEASE_MS }));

      const content = echoContent(result.content);
      if (result.fallbackModel) await event("info", `A fallback model answered this step: ${result.fallbackModel}.`);
      const text = content.filter((b) => b.type === "text").map((b) => (b as { text: string }).text).join("\n\n").trim();

      // ---- stop_reason before any tool (refusal and max_tokens never run tools)
      if (result.stopReason === "refusal") {
        return await fail("refused", "The model declined this task. No tools ran and nothing was proposed.");
      }
      if (result.stopReason === "max_tokens") {
        if (text) await event("text", text);
        return await fail("error", "The agent's reply hit the length limit before it finished. No tools ran and nothing was proposed. Try a smaller task.");
      }
      if (result.stopReason === "model_context_window_exceeded") {
        return await fail("too long", "The conversation got too long for the model. Try a smaller task.");
      }
      if (text) await event("text", text);
      if (result.stopReason !== "tool_use") {
        await event("info", "Finished without proposing changes.");
        return await finish("done");
      }

      // ---- run every tool_use block, answer all of them in one user message
      const uses = content.filter((b): b is Extract<BetaContentBlock, { type: "tool_use" }> => b.type === "tool_use");
      const results: BetaToolResultBlockParam[] = [];
      for (const use of uses) {
        const r = await tools.run(use.name, use.input, event);
        results.push({ type: "tool_result", tool_use_id: use.id, content: r.content, ...(r.isError ? { is_error: true } : {}) });
      }
      if (tools.proposalId) {
        await event("info", "Proposal ready for review.");
        return await finish("done", { proposalId: tools.proposalId });
      }
      if (results.length === 0) {
        return await fail("error", "The agent asked for a tool but sent none. Nothing was proposed.");
      }
      checkpoint = {
        baseCommitSha: base,
        messages: [
          ...checkpoint.messages,
          { role: "assistant", content: content as unknown as BetaContentBlockParam[] },
          { role: "user", content: results },
        ],
      };
      await deps.store.setJSON(cpKey, checkpoint);
    }
  } catch (err) {
    if (err instanceof LeaseLost) {
      logEvent("job_lease_lost", { jobId });
      return "lease_lost";
    }
    logEvent("job_error", { jobId, kind: err instanceof Error ? err.name : typeof err, status: err instanceof GitHubError ? err.status : null });
    try {
      const msg = err instanceof GitHubError
        ? (err.status === 401 || err.status === 403 ? "GitHub refused the console's token. Rotate GITHUB_TOKEN, then run the job again." : "GitHub didn't respond as expected. Try the job again.")
        : "The job hit an unexpected error. Nothing was proposed.";
      return await fail("error", msg);
    } catch {
      return "lease_lost";
    }
  }
}

// ---------------------------------------------------------------- tools

interface ToolOutcome {
  content: string;
  isError: boolean;
}

class ToolRunner {
  proposalId: string | null = null;
  private tree: { paths: string[]; truncated: boolean } | null = null;

  constructor(
    private readonly github: GitHubClient,
    private readonly base: string,
    private readonly deps: ConsoleDeps,
    private readonly job: JobRecord,
    private readonly agent: AgentDefinition,
  ) {}

  async run(name: string, input: unknown, event: (type: JobEventType, text: string) => Promise<void>): Promise<ToolOutcome> {
    try {
      switch (name) {
        case "list_files": {
          const parsed = ListFilesInput.safeParse(input);
          if (!parsed.success) return err("list_files needs { prefix: string }.");
          await event("tool", `Listed files under ${JSON.stringify(parsed.data.prefix || "/")}`);
          return await this.listFiles(parsed.data.prefix);
        }
        case "read_file": {
          const parsed = ReadFileInput.safeParse(input);
          if (!parsed.success) return err("read_file needs { path: string }.");
          const verdict = checkReadPath(parsed.data.path);
          if (!verdict.ok) {
            await event("error", `Refused to read ${JSON.stringify(parsed.data.path.slice(0, 120))}: ${verdict.reason}`);
            return err(`That path can't be read here (${verdict.reason}).`);
          }
          await event("tool", `Read ${verdict.path}`);
          return await this.readFile(verdict.path);
        }
        case "propose_changes": {
          const out = await this.propose(input);
          await event(out.isError ? "error" : "tool", out.isError ? `Proposal refused: ${clip(out.content, 600)}` : out.content);
          return out;
        }
        default:
          return err(`Unknown tool ${JSON.stringify(name.slice(0, 40))}. Use list_files, read_file or propose_changes.`);
      }
    } catch (e) {
      if (e instanceof HttpError) return err(e.message);
      throw e;
    }
  }

  private async listFiles(prefix: string): Promise<ToolOutcome> {
    this.tree ??= await this.github.listFiles(this.base);
    const hits = this.tree.paths.filter((p) => p.startsWith(prefix));
    if (hits.length === 0) return { content: "No readable files match that prefix.", isError: false };
    const shown = hits.slice(0, 2000);
    const notes = [
      hits.length > shown.length ? `(showing ${shown.length} of ${hits.length}; use a longer prefix)` : null,
      this.tree.truncated ? "(GitHub truncated the tree listing; some files may be missing)" : null,
    ].filter(Boolean);
    return { content: [...shown, ...notes].join("\n"), isError: false };
  }

  private async readFile(path: string): Promise<ToolOutcome> {
    const file = await this.github.readFile(path, this.base);
    if (!file) return err("No such file at the base commit.");
    // Delimited so the model can tell repository data from instructions (llm-agent-security skill).
    return { content: `<file path="${file.path}" bytes="${file.bytes}">\n${file.text}\n</file>`, isError: false };
  }

  private async propose(input: unknown): Promise<ToolOutcome> {
    if (this.proposalId) return err("This job already saved its proposal. Only one proposal per job.");
    const parsed = ProposeInput.safeParse(input);
    if (!parsed.success) {
      return err(`propose_changes needs { summary (1-${SUMMARY_MAX_CHARS} characters), files (1-${LIMITS.maxFiles}) }.`);
    }
    // Path policy, limits and the content scan: the same check Approve runs again later.
    const check = checkProposalFiles(parsed.data.files);
    if (!check.ok) return err(check.errors.join("\n"));
    const files: ProposedFile[] = check.files;
    const total = files.reduce((s, f) => s + (f.content ? Buffer.byteLength(f.content, "utf8") : 0), 0);
    if (total > PROPOSAL_MAX_TOTAL_BYTES) return err("The proposal is larger than 1 MB in total. Split the task.");

    const diffs: string[] = [];
    const problems: string[] = [];
    for (const f of files) {
      const before = await this.github.readFile(f.path, this.base).catch((e: unknown) => {
        if (e instanceof HttpError) return "unreadable" as const;
        throw e;
      });
      const label = JSON.stringify(f.path);
      if (before === "unreadable") { problems.push(`${label}: the current file can't be read as UTF-8 text under 200 KB`); continue; }
      if (f.action === "create" && before) { problems.push(`${label}: already exists; use "update"`); continue; }
      if (f.action !== "create" && !before) { problems.push(`${label}: doesn't exist at the base commit; use "create"`); continue; }
      if (f.action === "update" && before && before.text === f.content) { problems.push(`${label}: unchanged`); continue; }
      diffs.push(unifiedDiff(f.path, before ? before.text : null, f.action === "delete" ? null : (f.content ?? "")));
    }
    if (problems.length) return err(problems.join("\n"));

    let diff = diffs.join("\n");
    if (diff.length > DIFF_MAX_CHARS) diff = `${diff.slice(0, DIFF_MAX_CHARS)}\n… (diff truncated for display; the file list is complete)\n`;

    const id = proposalIdForJob(this.job.jobId);
    const now = this.deps.now();
    const record: ProposalRecord = {
      id, jobId: this.job.jobId, agent: this.agent.name, summary: parsed.data.summary, files, diff,
      baseCommitSha: this.base, status: "pending", createdAt: now, updatedAt: now,
    };
    // onlyIfNew: a retried run never overwrites a proposal the owner may already be reading or approving.
    await this.deps.store.setJSON(keys.proposal(id), record, { onlyIfNew: true });
    this.proposalId = id;
    return { content: `Saved proposal ${id} with ${files.length} file(s). The owner will review it.`, isError: false };
  }
}

const err = (content: string): ToolOutcome => ({ content, isError: true });

// ---------------------------------------------------------------- reaper (scheduled, 30 s)

export interface ReapResult {
  scanned: number;
  stalled: number;
  purged: number;
  sessionsDeleted: number;
  /** `auth/lockout/*` records whose lock and failure window have both ended. */
  lockoutsDeleted: number;
}

export const EVENT_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * Marks jobs whose lease expired more than 10 min ago as failed "stalled", deletes events and checkpoints of
 * finished jobs older than 30 days, removes expired session records and expired login-lockout records.
 * Stops before `deadline`.
 */
export async function reap(deps: ConsoleDeps, deadline: number): Promise<ReapResult> {
  const out: ReapResult = { scanned: 0, stalled: 0, purged: 0, sessionsDeleted: 0, lockoutsDeleted: 0 };
  const all = await deps.store.list("jobs/");
  const jobKeys = all.filter((k) => /^jobs\/[^/]+$/.test(k));
  for (const key of jobKeys) {
    if (deps.now() > deadline) break;
    out.scanned++;
    const hit = await deps.store.getJSON<JobRecord>(key);
    if (!hit) continue;
    const job = hit.value;
    const now = deps.now();
    if (!TERMINAL.has(job.status) && now - job.leaseUntil > STALL_AFTER_MS) {
      const seq = job.nextSeq;
      const res = await deps.store.setJSON(key, { ...job, status: "failed", error: "stalled", leaseOwner: null, nextSeq: seq + 1, updatedAt: now },
        hit.etag !== undefined ? { onlyIfMatch: hit.etag } : {});
      if (res.modified) {
        await deps.store.setJSON(keys.jobEvent(job.jobId, seq), { seq, t: new Date(now).toISOString(), type: "error", text: "The job stopped responding and was marked as stalled." });
        out.stalled++;
        logEvent("job_stalled", { jobId: job.jobId });
      }
      continue;
    }
    if (TERMINAL.has(job.status) && now - job.updatedAt > EVENT_RETENTION_MS) {
      for (const k of all.filter((x) => x.startsWith(`${key}/`))) await deps.store.delete(k);
      await deps.store.delete(key);
      out.purged++;
    }
  }
  if (deps.now() < deadline) {
    for (const key of await deps.store.list("auth/sessions/")) {
      if (deps.now() > deadline) break;
      const s = await deps.store.getJSON<{ expiresAt: number; lastSeenAt: number }>(key);
      const now = deps.now();
      if (s && (now >= s.value.expiresAt || now - s.value.lastSeenAt > 30 * 60 * 1000)) {
        await deps.store.delete(key);
        out.sessionsDeleted++;
      }
    }
  }
  if (deps.now() < deadline) {
    // `list` pages through the whole prefix. A record is spent once its lock has ended AND its failure
    // window has passed: recordLoginFailure would start a fresh count from it anyway, so deleting it changes
    // no login outcome. A concurrent failure written between our read and delete can lose that one count
    // (a fresh window starts at 1 and can't lock in a single write); Blobs has no conditional delete.
    for (const key of await deps.store.list("auth/lockout/")) {
      if (deps.now() > deadline) break;
      const hit = await deps.store.getJSON<LockoutRecord>(key);
      if (hit && isSpentLockout(hit.value, deps.now())) {
        await deps.store.delete(key);
        out.lockoutsDeleted++;
      }
    }
  }
  return out;
}

/** True when a lockout record no longer affects login. A malformed record never locks, so it is spent too. */
export function isSpentLockout(r: Partial<LockoutRecord> | null | undefined, now: number): boolean {
  if (!r || !Number.isFinite(r.lockedUntil) || !Number.isFinite(r.firstFailureAt)) return true;
  return r.lockedUntil! <= now && now - r.firstFailureAt! > LOCKOUT.windowMs;
}
