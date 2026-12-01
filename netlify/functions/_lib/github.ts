// GitHub REST / Git Data API for the Agent Console (github-commits-api skill; D-004, D-006).
//
// Reads (agent tools): the recursive tree at a commit, and one file's contents at a commit.
// Writes (Approve only, never from a job): one tree + one commit + one ref update with force: false.
// The fine-grained token (Contents read/write on this one repository) comes only from env and is never
// logged or returned. Upstream bodies are never passed to the browser.
import type { ConsoleDeps } from "./blobs.ts";
import { HttpError, logEvent } from "./errors.ts";
import { checkReadPath, type ProposedFile } from "./paths.ts";

export const GITHUB_API = "https://api.github.com";
export const GITHUB_API_VERSION = "2026-03-10";
export const USER_AGENT = "photobookingteam-console";
/** read_file refuses anything larger (same as the proposal per-file limit). */
export const READ_MAX_BYTES = 200 * 1024;
/** list_files returns at most this many paths. */
export const LIST_MAX_PATHS = 2000;
const REQUEST_TIMEOUT_MS = 15_000;

export interface GitHubConfig {
  token: string;
  owner: string;
  repo: string;
  branch: string;
}

const OWNER = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;
const REPO = /^[A-Za-z0-9._-]{1,100}$/;
const BRANCH = /^[A-Za-z0-9._\/-]{1,100}$/;
export const SHA = /^[0-9a-f]{40}$/;

/** Reads GITHUB_* from env. A missing or malformed value is a generic 500 (logged by name only). */
export function githubConfig(deps: ConsoleDeps): GitHubConfig {
  const token = deps.env("GITHUB_TOKEN") ?? "";
  const owner = deps.env("GITHUB_OWNER") ?? "";
  const repo = deps.env("GITHUB_REPO") ?? "";
  const branch = deps.env("GITHUB_BRANCH") || "main";
  const missing = !token ? "GITHUB_TOKEN" : !OWNER.test(owner) ? "GITHUB_OWNER" : !REPO.test(repo) ? "GITHUB_REPO"
    : !BRANCH.test(branch) || branch.includes("..") ? "GITHUB_BRANCH" : null;
  if (missing) {
    logEvent("config_error", { missing });
    throw new HttpError(500, "server_error", "Something went wrong. Please try again.");
  }
  return { token, owner, repo, branch };
}

export function commitUrl(cfg: Pick<GitHubConfig, "owner" | "repo">, sha: string): string {
  return `https://github.com/${cfg.owner}/${cfg.repo}/commit/${sha}`;
}

/** An upstream failure. `status` is GitHub's; the message is ours and generic. */
export class GitHubError extends Error {
  override name = "GitHubError";
  constructor(readonly status: number, readonly op: string) {
    super(`github ${op} failed with ${status}`);
  }
}

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

const encodePath = (p: string) => p.split("/").map(encodeURIComponent).join("/");

export interface TreeEntry {
  path: string;
  mode: string;
  type: string;
  sha: string;
  size?: number;
}

export interface FileAtCommit {
  path: string;
  text: string;
  bytes: number;
}

export interface CommitPlan {
  agent: string;
  summary: string;
  proposalId: string;
  baseCommitSha: string;
  files: ProposedFile[];
}

export type CommitOutcome =
  | { ok: true; commitSha: string; headSha: string }
  | { ok: false; reason: "stale"; overlap: string[] };

/** One-line, control-free commit summary. */
export function commitMessage(plan: Pick<CommitPlan, "agent" | "summary" | "proposalId">): string {
  const summary = plan.summary.replace(/[\u0000-\u001f\u007f-\u009f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 200);
  return `[agent:${plan.agent}] ${summary} (proposal ${plan.proposalId})\n\nApproved-in: Agent Console`;
}

export interface GitHubClient {
  readonly config: GitHubConfig;
  headSha(): Promise<string>;
  /** Readable blob paths at `sha` (filtered by the read allow-list). */
  listFiles(sha: string): Promise<{ paths: string[]; truncated: boolean }>;
  /** A text file at `sha`, or null when it doesn't exist. Throws GitHubError / HttpError otherwise. */
  readFile(path: string, sha: string): Promise<FileAtCommit | null>;
  /** Files changed between two commits, or null when GitHub can't give a complete answer. */
  changedFiles(base: string, head: string): Promise<string[] | null>;
  /** The Approve flow: stale check, tree, commit, fast-forward ref update (retried once on 422). */
  commitProposal(plan: CommitPlan): Promise<CommitOutcome>;
}

export function createGitHub(cfg: GitHubConfig, fetchImpl: FetchLike = fetch): GitHubClient {
  const repoUrl = `${GITHUB_API}/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}`;

  async function call(op: string, method: string, path: string, body?: unknown, okStatuses: number[] = [200, 201]): Promise<{ status: number; data: unknown }> {
    const res = await fetchImpl(`${repoUrl}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${cfg.token}`,
        accept: "application/vnd.github+json",
        "x-github-api-version": GITHUB_API_VERSION,
        "user-agent": USER_AGENT,
        ...(body === undefined ? {} : { "content-type": "application/json" }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    const requestId = res.headers.get("x-github-request-id");
    if (!okStatuses.includes(res.status)) {
      // Drain without reading the body into logs or responses.
      await res.body?.cancel().catch(() => undefined);
      logEvent("github_error", { op, status: res.status, requestId });
      throw new GitHubError(res.status, op);
    }
    const data = res.status === 204 ? null : ((await res.json()) as unknown);
    return { status: res.status, data };
  }

  const obj = (v: unknown): Record<string, unknown> => (typeof v === "object" && v !== null ? (v as Record<string, unknown>) : {});
  const shaOf = (v: unknown, op: string): string => {
    if (typeof v !== "string" || !SHA.test(v)) throw new GitHubError(502, op);
    return v;
  };

  const branchRef = encodePath(`heads/${cfg.branch}`);

  async function headSha(): Promise<string> {
    const { data } = await call("get_ref", "GET", `/git/ref/${branchRef}`);
    return shaOf(obj(obj(data).object).sha, "get_ref");
  }

  async function changedFiles(base: string, head: string): Promise<string[] | null> {
    const { data } = await call("compare", "GET", `/compare/${shaOf(base, "compare")}...${shaOf(head, "compare")}`);
    const d = obj(data);
    // Only a straight line of new commits on top of the base is trustworthy; anything else counts as stale.
    if (d.status !== "ahead" && d.status !== "identical") return null;
    const files = Array.isArray(d.files) ? d.files : [];
    // GitHub lists at most 300 files per compare; a full page may be truncated.
    if (files.length >= 300) return null;
    const out: string[] = [];
    for (const f of files) {
      const r = obj(f);
      if (typeof r.filename === "string") out.push(r.filename);
      if (typeof r.previous_filename === "string") out.push(r.previous_filename);
    }
    return out;
  }

  return {
    config: cfg,
    headSha,
    changedFiles,

    async listFiles(sha) {
      const { data } = await call("get_tree", "GET", `/git/trees/${shaOf(sha, "get_tree")}?recursive=1`);
      const d = obj(data);
      const entries = Array.isArray(d.tree) ? (d.tree as unknown[]) : [];
      const paths: string[] = [];
      for (const e of entries) {
        const r = obj(e);
        if (r.type !== "blob" || typeof r.path !== "string") continue;
        if (r.mode !== "100644" && r.mode !== "100755") continue; // no symlinks or submodules
        if (!checkReadPath(r.path).ok) continue;
        paths.push(r.path);
      }
      paths.sort();
      return { paths, truncated: d.truncated === true };
    },

    async readFile(path, sha) {
      const verdict = checkReadPath(path);
      if (!verdict.ok) throw new HttpError(422, "unprocessable", `Path refused: ${verdict.reason}`);
      let data: unknown;
      try {
        ({ data } = await call("get_contents", "GET", `/contents/${encodePath(verdict.path)}?ref=${shaOf(sha, "get_contents")}`));
      } catch (err) {
        if (err instanceof GitHubError && err.status === 404) return null;
        throw err;
      }
      const d = obj(data);
      if (d.type !== "file") throw new HttpError(422, "unprocessable", "Not a regular file.");
      const size = typeof d.size === "number" ? d.size : Number.POSITIVE_INFINITY;
      if (size > READ_MAX_BYTES || typeof d.content !== "string" || d.encoding !== "base64") {
        throw new HttpError(422, "unprocessable", "File is too large to read in the console (over 200 KB).");
      }
      const bytes = Buffer.from(d.content.replace(/\n/g, ""), "base64");
      let text: string;
      try {
        text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      } catch {
        throw new HttpError(422, "unprocessable", "Not a UTF-8 text file.");
      }
      if (/[\u0000-\u0008\u000e-\u001f]/.test(text)) throw new HttpError(422, "unprocessable", "Not a text file.");
      return { path: verdict.path, text, bytes: bytes.length };
    },

    async commitProposal(plan) {
      if (!SHA.test(plan.baseCommitSha)) throw new GitHubError(422, "base_sha");
      const proposed = new Set(plan.files.map((f) => f.path.toLowerCase()));
      for (let attempt = 0; attempt < 2; attempt++) {
        // 1-2. Where is main now, and did anything we touch change since the proposal's base?
        const head = await headSha();
        if (head !== plan.baseCommitSha) {
          const changed = await changedFiles(plan.baseCommitSha, head);
          if (changed === null) return { ok: false, reason: "stale", overlap: [] };
          const overlap = [...new Set(changed.filter((p) => proposed.has(p.toLowerCase())))].sort();
          if (overlap.length) return { ok: false, reason: "stale", overlap };
        }
        // 3. The head commit's tree.
        const { data: commitData } = await call("get_commit", "GET", `/git/commits/${head}`);
        const baseTree = shaOf(obj(obj(commitData).tree).sha, "get_commit");
        // 4. One tree with every change (sha: null deletes).
        const { data: treeData } = await call("create_tree", "POST", "/git/trees", {
          base_tree: baseTree,
          tree: plan.files.map((f) =>
            f.action === "delete"
              ? { path: f.path, mode: "100644", type: "blob", sha: null }
              : { path: f.path, mode: "100644", type: "blob", content: f.content ?? "" },
          ),
        });
        const tree = shaOf(obj(treeData).sha, "create_tree");
        // 5. One commit on top of the head.
        const { data: newCommit } = await call("create_commit", "POST", "/git/commits", {
          message: commitMessage(plan),
          tree,
          parents: [head],
        });
        const commitSha = shaOf(obj(newCommit).sha, "create_commit");
        // 6. Fast-forward only. 422 = main moved between steps 1 and 6: re-check once, then stale.
        try {
          await call("update_ref", "PATCH", `/git/refs/${branchRef}`, { sha: commitSha, force: false });
          return { ok: true, commitSha, headSha: head };
        } catch (err) {
          if (err instanceof GitHubError && (err.status === 422 || err.status === 409) && attempt === 0) continue;
          if (err instanceof GitHubError && (err.status === 422 || err.status === 409)) return { ok: false, reason: "stale", overlap: [] };
          throw err;
        }
      }
      return { ok: false, reason: "stale", overlap: [] };
    },
  };
}

/** Owner-facing error for a GitHub failure (never the upstream body). */
export function describeGitHubError(err: unknown): { status: number; message: string } {
  if (err instanceof GitHubError) {
    if (err.status === 401 || err.status === 403) {
      return { status: 502, message: "GitHub refused the console's token. It may have expired: rotate GITHUB_TOKEN." };
    }
    if (err.status === 404) return { status: 502, message: "GitHub couldn't find the repository or branch. Check GITHUB_OWNER, GITHUB_REPO and the token's access." };
    if (err.status === 429) return { status: 503, message: "GitHub is rate limiting the console. Try again in a few minutes." };
  }
  return { status: 502, message: "GitHub didn't respond as expected. Nothing was committed. Please try again." };
}
