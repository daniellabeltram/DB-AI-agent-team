// Worked example 3: Approve → one atomic multi-file commit to main with the GitHub Git Data API,
// with stale-base detection. GitHub is mocked (no token needed); the request shapes follow
// https://docs.github.com/en/rest/git/refs, /git/commits, /git/trees and /commits (compare).
// Run: node knowledge/agent-console-engineer/examples/03-approve-commit.mjs
import assert from "node:assert/strict";

const OWNER = "daniellabeltram", REPO = "DB-AI-agent-team";
const API = `https://api.github.com/repos/${OWNER}/${REPO}`;
const HEADERS = { Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2026-03-10",
  Authorization: "Bearer <GITHUB_TOKEN from env>", "User-Agent": "photobookingteam-console" };

export async function approve(gh, proposal) {
  const get = (p) => gh("GET", `${API}${p}`);
  const head = (await get("/git/ref/heads/main")).object.sha;                         // GET a reference
  if (head !== proposal.baseCommitSha) {                                                 // someone else pushed
    const cmp = await get(`/compare/${proposal.baseCommitSha}...${head}`);
    const changed = new Set(cmp.files.map((f) => f.filename));
    const overlap = proposal.files.filter((f) => changed.has(f.path)).map((f) => f.path);
    if (overlap.length) return { status: 409, error: "stale", overlap };               // never overwrite others' work
  }
  const baseTree = (await get(`/git/commits/${head}`)).tree.sha;                        // GET a commit → tree.sha
  const tree = await gh("POST", `${API}/git/trees`, {                                   // POST a tree on top of base_tree
    base_tree: baseTree,
    tree: proposal.files.map((f) => f.action === "delete"
      ? { path: f.path, mode: "100644", type: "blob", sha: null }
      : { path: f.path, mode: "100644", type: "blob", content: f.content }),
  });
  const commit = await gh("POST", `${API}/git/commits`, {                               // POST a commit
    message: `[agent:${proposal.agent}] ${proposal.summary} (proposal ${proposal.id})\n\nApproved-in: Agent Console`,
    tree: tree.sha, parents: [head],
  });
  await gh("PATCH", `${API}/git/refs/heads/main`, { sha: commit.sha, force: false });   // fast-forward only
  return { status: 200, commitSha: commit.sha };
}

function mockGitHub({ head, changedSinceBase = [] }) {
  const calls = [];
  const gh = async (method, url, body) => {
    calls.push({ method, path: url.replace(API, ""), body });
    if (method === "GET" && url.endsWith("/git/ref/heads/main")) return { object: { sha: head } };
    if (method === "GET" && url.includes("/compare/")) return { files: changedSinceBase.map((filename) => ({ filename })) };
    if (method === "GET" && url.includes("/git/commits/")) return { tree: { sha: "tree-base" } };
    if (method === "POST" && url.endsWith("/git/trees")) return { sha: "tree-new" };
    if (method === "POST" && url.endsWith("/git/commits")) return { sha: "commit-new" };
    if (method === "PATCH") return { object: { sha: body.sha } };
    throw new Error(`unexpected ${method} ${url}`);
  };
  return { gh, calls };
}

const proposal = { id: "p_42", agent: "frontend-engineer", summary: "Clearer deposit summary", baseCommitSha: "aaa111",
  files: [{ path: "src/pages/book.ts", action: "update", content: "export {};\n" }, { path: "docs/old.md", action: "delete" }] };

// A) main hasn't moved: exactly one tree, one commit, one ref update (force: false).
const a = mockGitHub({ head: "aaa111" });
const ra = await approve(a.gh, proposal);
console.log("A:", ra, a.calls.map((c) => `${c.method} ${c.path}`).join(" → "));
assert.equal(ra.status, 200);
assert.deepEqual(a.calls.filter((c) => c.method !== "GET").map((c) => c.method), ["POST", "POST", "PATCH"]);
assert.equal(a.calls.at(-1).body.force, false);
assert.deepEqual(a.calls.find((c) => c.path === "/git/trees").body.tree[1], { path: "docs/old.md", mode: "100644", type: "blob", sha: null });

// B) main moved and touched the same file: 409 stale, NO writes.
const b = mockGitHub({ head: "bbb222", changedSinceBase: ["src/pages/book.ts"] });
const rb = await approve(b.gh, proposal);
console.log("B:", rb);
assert.equal(rb.status, 409);
assert.equal(b.calls.some((c) => c.method !== "GET"), false);

// C) main moved but on other files: commit on top of the new head.
const c = mockGitHub({ head: "ccc333", changedSinceBase: ["README.md"] });
const rc = await approve(c.gh, proposal);
assert.equal(rc.status, 200);
assert.deepEqual(c.calls.find((x) => x.path === "/git/commits").body.parents, ["ccc333"]);
console.log("C: committed on top of the new head ccc333. Headers to send:", Object.keys(HEADERS).join(", "));
