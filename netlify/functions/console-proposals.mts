// Proposals (contract C-4; docs/04 §4; github-commits-api skill; S-4, S-7, S-8):
//   GET  /api/console/proposals/:id           → 200 view { ..., diff (text), banners[], bannerText }
//   POST /api/console/proposals/:id/approve   { password } → 200 { status: "approved", commitSha, commitUrl }
//   POST /api/console/proposals/:id/reject    { reason? }  → 200 { status: "rejected" }
// Approve: CSRF + step-up password (counts toward the login lockout) → pending check → a 60 s approve lock →
// the path policy and content scan re-run on the STORED files (never on anything the browser sends) →
// stale check → one tree + one commit + one ref update with force: false → audit record. D-004: this is the
// only code path that writes to main.
import type { Config, Context } from "@netlify/functions";
import { z } from "zod";
import { ipHmac, isLockedOut, MAX_PASSWORD_LENGTH, recordLoginFailure, verifyPassword } from "./_lib/auth.ts";
import { defaultDeps, keys, updateJSON, type ConsoleDeps } from "./_lib/blobs.ts";
import { guardConsoleRequest } from "./_lib/csrf.ts";
import { HttpError, json, jsonError, logEvent, methodNotAllowed, readJsonBody, toErrorResponse } from "./_lib/errors.ts";
import { commitUrl, createGitHub, describeGitHubError, githubConfig, type GitHubClient } from "./_lib/github.ts";
import { checkProposalFiles } from "./_lib/paths.ts";
import {
  APPROVE_LOCK_MS, loadProposal, REJECT_REASON_MAX_CHARS, toProposalView, writeAudit, type ProposalRecord,
} from "./_lib/proposals.ts";

const ApproveBody = z.strictObject({ password: z.string().min(1).max(MAX_PASSWORD_LENGTH) });
const RejectBody = z.strictObject({ reason: z.string().trim().max(REJECT_REASON_MAX_CHARS).optional() });

export interface ProposalsRuntime {
  github?: () => GitHubClient;
}

const notFound = () => jsonError(404, "not_found", "That proposal doesn't exist.");

export async function handleProposals(
  req: Request,
  deps: ConsoleDeps,
  params: Record<string, string | undefined>,
  ip: string,
  rt: ProposalsRuntime = {},
): Promise<Response> {
  try {
    const action = /\/(approve|reject)\/?$/.exec(new URL(req.url).pathname)?.[1] ?? null;
    const id = params.id ?? "";
    if (action === null) {
      if (req.method !== "GET") return methodNotAllowed(["GET"]);
      const auth = await guardConsoleRequest(req, deps);
      if (!auth.ok) return auth.response;
      const hit = await loadProposal(id, deps);
      if (!hit) return notFound();
      const cfg = safeRepo(deps);
      return json(toProposalView(hit.value, cfg ? (sha) => commitUrl(cfg, sha) : undefined));
    }
    if (req.method !== "POST") return methodNotAllowed(["POST"]);
    const auth = await guardConsoleRequest(req, deps, { stateChanging: true });
    if (!auth.ok) return auth.response;
    return action === "approve" ? await approve(req, deps, id, ip, rt) : await reject(req, deps, id);
  } catch (err) {
    return toErrorResponse(err, "console-proposals");
  }
}

/** Owner/repo for commit links on GET (no token needed); null when not configured. */
function safeRepo(deps: ConsoleDeps): { owner: string; repo: string } | null {
  const owner = deps.env("GITHUB_OWNER"), repo = deps.env("GITHUB_REPO");
  return owner && repo && /^[A-Za-z0-9-]{1,39}$/.test(owner) && /^[A-Za-z0-9._-]{1,100}$/.test(repo) ? { owner, repo } : null;
}

async function approve(req: Request, deps: ConsoleDeps, id: string, ip: string, rt: ProposalsRuntime): Promise<Response> {
  const parsed = ApproveBody.safeParse(await readJsonBody(req, 4 * 1024));
  if (!parsed.success) throw new HttpError(400, "invalid_request", "Enter your password to approve.");

  // ---- step-up password (S-4). Failures count toward the same lockout as the login form (S-5).
  const stored = deps.env("CONSOLE_PASSWORD_HASH");
  if (!stored) {
    logEvent("config_error", { missing: "CONSOLE_PASSWORD_HASH" });
    return jsonError(500, "server_error", "Something went wrong. Please try again.");
  }
  const ipKey = ipHmac(ip, deps);
  if ((await isLockedOut(ipKey, deps)) || !(await verifyPassword(parsed.data.password, stored))) {
    await recordLoginFailure(ipKey, deps);
    logEvent("approve_password_failed", { proposalId: /^[A-Za-z0-9_-]{1,128}$/.test(id) ? id : "invalid" });
    return jsonError(401, "login_failed", "That password didn't work. Nothing was committed.");
  }

  const hit = await loadProposal(id, deps);
  if (!hit) return notFound();
  if (hit.value.status !== "pending") return jsonError(409, "conflict", "This proposal isn't waiting for review any more.");

  // ---- take the approve lock (a double click or a second tab can't commit twice)
  const now = deps.now();
  if ((hit.value.approvingUntil ?? 0) > now) return jsonError(409, "conflict", "This proposal is already being approved.");
  const locked: ProposalRecord = { ...hit.value, approvingUntil: now + APPROVE_LOCK_MS, updatedAt: now };
  const lock = await deps.store.setJSON(keys.proposal(id), locked, hit.etag !== undefined ? { onlyIfMatch: hit.etag } : {});
  if (!lock.modified) return jsonError(409, "conflict", "This proposal is already being approved.");

  const setStatus = (patch: Partial<ProposalRecord>) =>
    updateJSON<ProposalRecord>(deps.store, keys.proposal(id), (cur) => {
      if (!cur) throw new Error("proposal vanished");
      const { approvingUntil: _drop, ...rest } = cur;
      return { ...rest, ...patch, updatedAt: deps.now() };
    });

  // ---- re-validate the stored files on the server (S-7): path policy, limits, UTF-8, key and bidi scan
  const check = checkProposalFiles(locked.files);
  if (!check.ok) {
    await setStatus({ status: "failed" });
    logEvent("approve_refused_policy", { proposalId: id, problems: check.errors.length });
    return json({ error: { code: "unprocessable", message: "This proposal breaks the file rules, so it can't be committed.", details: check.errors.slice(0, 20) } }, { status: 422 });
  }

  // ---- commit (stale check → tree → commit → ref with force: false)
  let github: GitHubClient;
  try {
    github = rt.github ? rt.github() : createGitHub(githubConfig(deps));
  } catch (err) {
    await setStatus({});
    throw err;
  }
  let outcome;
  try {
    outcome = await github.commitProposal({
      agent: locked.agent, summary: locked.summary, proposalId: id, baseCommitSha: locked.baseCommitSha, files: check.files,
    });
  } catch (err) {
    await setStatus({}); // release the lock; still pending
    const d = describeGitHubError(err);
    return jsonError(d.status, "upstream_error", d.message);
  }
  if (!outcome.ok) {
    await setStatus({ status: "stale", staleFiles: outcome.overlap });
    logEvent("approve_stale", { proposalId: id, overlap: outcome.overlap.length });
    return json(
      { error: { code: "stale", message: "Main changed under this proposal's files. Nothing was committed. Run the job again.", files: outcome.overlap } },
      { status: 409 },
    );
  }
  await setStatus({ status: "approved", commitSha: outcome.commitSha });
  await writeAudit(deps, {
    action: "approve", proposalId: id, jobId: locked.jobId, agent: locked.agent, commitSha: outcome.commitSha, files: check.files.map((f) => f.path),
  });
  logEvent("approved", { proposalId: id, commitSha: outcome.commitSha });
  return json({ status: "approved", commitSha: outcome.commitSha, commitUrl: commitUrl(github.config, outcome.commitSha) });
}

async function reject(req: Request, deps: ConsoleDeps, id: string): Promise<Response> {
  const parsed = RejectBody.safeParse(req.body === null ? {} : await readJsonBody(req, 4 * 1024));
  if (!parsed.success) throw new HttpError(400, "invalid_request", `Keep the reason under ${REJECT_REASON_MAX_CHARS} characters.`);
  const hit = await loadProposal(id, deps);
  if (!hit) return notFound();
  let conflict = false;
  const next = await updateJSON<ProposalRecord>(deps.store, keys.proposal(id), (cur) => {
    if (!cur) throw new Error("proposal vanished");
    if (cur.status !== "pending" || (cur.approvingUntil ?? 0) > deps.now()) {
      conflict = true;
      return cur;
    }
    return { ...cur, status: "rejected", updatedAt: deps.now(), ...(parsed.data.reason ? { rejectReason: parsed.data.reason } : {}) };
  });
  if (conflict) return jsonError(409, "conflict", "This proposal isn't waiting for review any more.");
  await writeAudit(deps, { action: "reject", proposalId: id, jobId: next.jobId, agent: next.agent, files: next.files.map((f) => f.path) });
  logEvent("rejected", { proposalId: id });
  return json({ status: "rejected" });
}

export default async (req: Request, context: Context) => handleProposals(req, defaultDeps(), context.params ?? {}, context.ip);

export const config: Config = {
  path: ["/api/console/proposals/:id", "/api/console/proposals/:id/approve", "/api/console/proposals/:id/reject"],
  method: ["GET", "POST"],
  rateLimit: { windowLimit: 20, windowSize: 60, aggregateBy: ["ip", "domain"] },
};
