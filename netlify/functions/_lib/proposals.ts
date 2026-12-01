// Proposal records in Blobs (`proposals/<id>`) and the view the console gets (contract C-4, docs/api.md §4.2).
// Proposals are written only by agent-job-background (status "pending") and changed only by the approve and
// reject endpoints. Banners are computed from the paths on the server every time they're shown (S-8).
import type { ConsoleDeps } from "./blobs.ts";
import { keys } from "./blobs.ts";
import { proposalRiskFlags, type FileAction, type ProposedFile } from "./paths.ts";

export type ProposalStatus = "pending" | "approved" | "rejected" | "stale" | "failed";

/**
 * Mirrors contract `ProposalBanner` (src/lib/contracts.ts 1.2.0). "server_runtime" is Wave 2 ruling 2b: a file
 * a function imports at run time (all deny-listed since H-2, so it only shows on records saved before that).
 * "console_surface" is M-1: code or CSS that loads on the same page as the console.
 */
export type BannerCode = "booking_payment_flow" | "agent_team" | "console_surface" | "server_runtime";

export interface ProposalRecord {
  id: string;
  jobId: string;
  agent: string;
  summary: string;
  files: ProposedFile[];
  /** Unified diff against baseCommitSha, computed when the proposal was saved. Shown as text only. */
  diff: string;
  baseCommitSha: string;
  status: ProposalStatus;
  createdAt: number;
  updatedAt: number;
  commitSha?: string;
  /** Set while one Approve request is committing, so a double click can't commit twice. */
  approvingUntil?: number;
  rejectReason?: string;
  /** Files that changed on main since the base (status "stale"). */
  staleFiles?: string[];
}

export interface ProposalViewBody {
  id: string;
  agent: string;
  summary: string;
  files: Array<{ path: string; action: FileAction; bytes: number }>;
  diff: string;
  baseCommitSha: string;
  status: ProposalStatus;
  banners: BannerCode[];
  /** Server-written sentence for the banner (null when no banner applies). */
  bannerText: string | null;
  createdAt: string;
  commitSha?: string;
  commitUrl?: string;
  staleFiles?: string[];
}

/** Total size of all files in one proposal (keeps the GET response far below the 6 MB buffered limit). */
export const PROPOSAL_MAX_TOTAL_BYTES = 1024 * 1024;
export const DIFF_MAX_CHARS = 2_500_000;
export const SUMMARY_MAX_CHARS = 500;
export const REJECT_REASON_MAX_CHARS = 500;
/** How long an Approve may hold the proposal before another Approve may try again. */
export const APPROVE_LOCK_MS = 60_000;

/** Proposal id derived from the job id, so a retried job overwrites instead of duplicating. */
export function proposalIdForJob(jobId: string): string {
  return `p${jobId.slice(1)}`;
}

export function bannersFor(paths: readonly string[]): { banners: BannerCode[]; bannerText: string | null } {
  const { flags, banner } = proposalRiskFlags(paths);
  const banners: BannerCode[] = [];
  if (flags.includes("payment") || flags.includes("booking")) banners.push("booking_payment_flow");
  if (flags.includes("agent-team")) banners.push("agent_team");
  if (flags.includes("console-surface")) banners.push("console_surface");
  if (flags.includes("server-runtime")) banners.push("server_runtime");
  return { banners, bannerText: banner };
}

export function toProposalView(rec: ProposalRecord, commitUrlFor?: (sha: string) => string): ProposalViewBody {
  const { banners, bannerText } = bannersFor(rec.files.map((f) => f.path));
  return {
    id: rec.id,
    agent: rec.agent,
    summary: rec.summary,
    files: rec.files.map((f) => ({ path: f.path, action: f.action, bytes: f.content === undefined ? 0 : Buffer.byteLength(f.content, "utf8") })),
    diff: rec.diff,
    baseCommitSha: rec.baseCommitSha,
    status: rec.status,
    banners,
    bannerText,
    createdAt: new Date(rec.createdAt).toISOString(),
    ...(rec.commitSha ? { commitSha: rec.commitSha, ...(commitUrlFor ? { commitUrl: commitUrlFor(rec.commitSha) } : {}) } : {}),
    ...(rec.staleFiles?.length ? { staleFiles: rec.staleFiles } : {}),
  };
}

export async function loadProposal(id: string, deps: ConsoleDeps) {
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(id)) return null;
  return deps.store.getJSON<ProposalRecord>(keys.proposal(id));
}

export interface AuditRecord {
  action: "approve" | "reject";
  proposalId: string;
  jobId: string;
  agent: string;
  at: string;
  commitSha?: string;
  files: string[];
}

/** audit/<iso-ts>-<proposalId>. Kept forever (no PII: ids, paths and a commit sha). */
export async function writeAudit(deps: ConsoleDeps, rec: Omit<AuditRecord, "at">): Promise<void> {
  const at = new Date(deps.now()).toISOString();
  await deps.store.setJSON(keys.audit(at, rec.proposalId), { ...rec, at });
}
