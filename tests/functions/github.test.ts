// _lib/github.ts against a recorded fetch mock: headers, the atomic Approve commit (one tree + one commit +
// one ref update with force: false), stale detection with no writes, the 422 retry, reads filtered by the
// read policy, and generic errors. No network.
import { describe, expect, it, vi } from "vitest";
import {
  commitMessage, createGitHub, describeGitHubError, GITHUB_API_VERSION, GitHubError, githubConfig, READ_MAX_BYTES, type CommitPlan,
} from "../../netlify/functions/_lib/github";
import { HttpError } from "../../netlify/functions/_lib/errors";
import { BASE_SHA, githubFetch, HEAD_SHA, makeKit } from "./console-test-kit";

const cfg = { token: "test-token-not-real", owner: "example-owner", repo: "example-repo", branch: "main" };

const plan = (over: Partial<CommitPlan> = {}): CommitPlan => ({
  agent: "frontend-engineer", summary: "Clearer deposit summary", proposalId: "p-abc", baseCommitSha: BASE_SHA,
  files: [
    { path: "src/pages/book.ts", action: "update", content: "export {};\n" },
    { path: "docs/new.md", action: "create", content: "# New\n" },
    { path: "docs/old.md", action: "delete" },
  ],
  ...over,
});

const quiet = () => vi.spyOn(console, "log").mockImplementation(() => {});

describe("githubConfig", () => {
  it("reads GITHUB_* from env and fails closed (generic 500) when one is missing or malformed", () => {
    const log = quiet();
    expect(githubConfig(makeKit().deps)).toEqual(cfg);
    expect(githubConfig(makeKit({ GITHUB_BRANCH: undefined }).deps).branch).toBe("main");
    for (const bad of [{ GITHUB_TOKEN: undefined }, { GITHUB_OWNER: "bad owner" }, { GITHUB_REPO: "" }, { GITHUB_BRANCH: "a..b" }]) {
      expect(() => githubConfig(makeKit(bad).deps)).toThrow(HttpError);
    }
    expect(JSON.stringify(log.mock.calls)).not.toContain("test-token-not-real");
    log.mockRestore();
  });
});

describe("Approve commit (Git Data API)", () => {
  it("main unmoved: exactly one tree, one commit and one ref update with force: false, with the right headers", async () => {
    const gh = githubFetch();
    const out = await createGitHub(cfg, gh.fetchImpl).commitProposal(plan());
    expect(out).toMatchObject({ ok: true, headSha: BASE_SHA });
    expect(gh.calls.map((c) => `${c.method} ${c.path}`)).toEqual([
      "GET /git/ref/heads/main",
      `GET /git/commits/${BASE_SHA}`,
      "POST /git/trees",
      "POST /git/commits",
      "PATCH /git/refs/heads/main",
    ]);
    const [tree, commit, ref] = gh.writes();
    expect(tree!.body).toEqual({
      base_tree: "c".repeat(40),
      tree: [
        { path: "src/pages/book.ts", mode: "100644", type: "blob", content: "export {};\n" },
        { path: "docs/new.md", mode: "100644", type: "blob", content: "# New\n" },
        { path: "docs/old.md", mode: "100644", type: "blob", sha: null },
      ],
    });
    expect(commit!.body).toEqual({
      message: "[agent:frontend-engineer] Clearer deposit summary (proposal p-abc)\n\nApproved-in: Agent Console",
      tree: "d".repeat(40),
      parents: [BASE_SHA],
    });
    expect(ref!.body).toEqual({ sha: out.ok ? out.commitSha : "", force: false });
    for (const c of gh.calls) {
      expect(c.headers).toMatchObject({
        authorization: "Bearer test-token-not-real", accept: "application/vnd.github+json",
        "x-github-api-version": GITHUB_API_VERSION, "user-agent": "photobookingteam-console",
      });
    }
  });

  it("main moved and touched a proposed file: stale, with no write calls at all", async () => {
    const gh = githubFetch({ heads: [HEAD_SHA], compare: { status: "ahead", files: ["README.md", "SRC/pages/book.ts"] } });
    const out = await createGitHub(cfg, gh.fetchImpl).commitProposal(plan());
    expect(out).toEqual({ ok: false, reason: "stale", overlap: ["SRC/pages/book.ts"] });
    expect(gh.writes()).toEqual([]);
  });

  it("main moved on other files: commits on top of the new head", async () => {
    const gh = githubFetch({ heads: [HEAD_SHA], compare: { status: "ahead", files: ["README.md"] } });
    const out = await createGitHub(cfg, gh.fetchImpl).commitProposal(plan());
    expect(out.ok).toBe(true);
    expect((gh.writes()[1]!.body as { parents: string[] }).parents).toEqual([HEAD_SHA]);
    expect(gh.calls[1]!.path).toBe(`/compare/${BASE_SHA}...${HEAD_SHA}`);
  });

  it.each([["diverged"], ["behind"]])("a %s history (force push or rewind) counts as stale with no writes", async (status) => {
    const gh = githubFetch({ heads: [HEAD_SHA], compare: { status, files: [] } });
    expect(await createGitHub(cfg, gh.fetchImpl).commitProposal(plan())).toMatchObject({ ok: false, reason: "stale" });
    expect(gh.writes()).toEqual([]);
  });

  it("a 300-file compare page (possibly truncated) counts as stale", async () => {
    const files = Array.from({ length: 300 }, (_, i) => `docs/f${i}.md`);
    const gh = githubFetch({ heads: [HEAD_SHA], compare: { status: "ahead", files } });
    expect(await createGitHub(cfg, gh.fetchImpl).commitProposal(plan())).toMatchObject({ ok: false, reason: "stale" });
    expect(gh.writes()).toEqual([]);
  });

  it("422 on the ref update (not a fast-forward): re-checks once, then succeeds or reports stale", async () => {
    const log = quiet();
    const once = githubFetch({ refStatus: [422, 200] });
    expect((await createGitHub(cfg, once.fetchImpl).commitProposal(plan())).ok).toBe(true);
    expect(once.writes().filter((c) => c.method === "PATCH")).toHaveLength(2);
    expect(once.writes().every((c) => c.method !== "PATCH" || (c.body as { force: boolean }).force === false)).toBe(true);

    const twice = githubFetch({ refStatus: 422 });
    expect(await createGitHub(cfg, twice.fetchImpl).commitProposal(plan())).toMatchObject({ ok: false, reason: "stale" });
    expect(twice.writes().filter((c) => c.method === "PATCH")).toHaveLength(2);
    log.mockRestore();
  });

  it("401/403 throws a GitHubError; the owner message says to rotate the token and never echoes GitHub's body", async () => {
    const log = quiet();
    const gh = githubFetch({ failWith: { match: /^GET \/git\/ref/, status: 401 } });
    const err = await createGitHub(cfg, gh.fetchImpl).commitProposal(plan()).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(GitHubError);
    expect(describeGitHubError(err).message).toMatch(/rotate GITHUB_TOKEN/);
    expect(JSON.stringify(describeGitHubError(err))).not.toContain("upstream secret detail");
    expect(JSON.stringify(log.mock.calls)).not.toContain("upstream secret detail");
    expect(JSON.stringify(log.mock.calls)).not.toContain("test-token-not-real");
    expect(describeGitHubError(new GitHubError(500, "x")).message).toMatch(/Nothing was committed/);
    log.mockRestore();
  });

  it("refuses a malformed base sha before calling GitHub", async () => {
    const gh = githubFetch();
    await expect(createGitHub(cfg, gh.fetchImpl).commitProposal(plan({ baseCommitSha: "main" }))).rejects.toBeInstanceOf(GitHubError);
    expect(gh.calls).toEqual([]);
  });

  it("commit messages are one control-free summary line plus the Approved-in trailer", () => {
    const m = commitMessage({ agent: "qa-engineer", summary: "Fix\nInjected: trailer\u0000 here", proposalId: "p-1" });
    expect(m).toBe("[agent:qa-engineer] Fix Injected: trailer here (proposal p-1)\n\nApproved-in: Agent Console");
  });
});

describe("reads for agent tools", () => {
  it("listFiles returns only readable blobs (no auth helpers, env files, symlinks or directories)", async () => {
    const gh = githubFetch({
      tree: [
        { path: "src/lib/score.ts", mode: "100644", type: "blob" },
        { path: "netlify/functions/forecast.mts", mode: "100644", type: "blob" },
        { path: "netlify/functions/_lib/auth.ts", mode: "100644", type: "blob" },
        { path: ".env.production", mode: "100644", type: "blob" },
        { path: "src/link.ts", mode: "120000", type: "blob" },
        { path: "src", mode: "040000", type: "tree" },
        { path: "CLAUDE.md", mode: "100644", type: "blob" },
      ],
    });
    const out = await createGitHub(cfg, gh.fetchImpl).listFiles(BASE_SHA);
    expect(out).toEqual({ paths: ["CLAUDE.md", "netlify/functions/forecast.mts", "src/lib/score.ts"], truncated: false });
    expect(gh.calls[0]!.path).toBe(`/git/trees/${BASE_SHA}?recursive=1`);
  });

  it("readFile decodes UTF-8 at the given commit, returns null for a missing file, and refuses big, binary or denied files", async () => {
    const gh = githubFetch({
      contents: { "src/lib/score.ts": "export const x = 1; // café\n", "docs/big.md": "x".repeat(READ_MAX_BYTES + 1), "docs/bin.md": "a\u0000b" },
    });
    const client = createGitHub(cfg, gh.fetchImpl);
    expect(await client.readFile("src/lib/score.ts", BASE_SHA)).toEqual({ path: "src/lib/score.ts", text: "export const x = 1; // café\n", bytes: 29 });
    expect(gh.calls[0]!.path).toBe(`/contents/src/lib/score.ts?ref=${BASE_SHA}`);
    const log = quiet();
    expect(await client.readFile("docs/missing.md", BASE_SHA)).toBeNull();
    log.mockRestore();
    await expect(client.readFile("docs/big.md", BASE_SHA)).rejects.toThrow(/too large/);
    await expect(client.readFile("docs/bin.md", BASE_SHA)).rejects.toThrow(/text/);
    const before = gh.calls.length;
    for (const p of ["netlify/functions/_lib/auth.ts", ".env", "../etc/passwd", "/abs", "src/%2e%2e/x"]) {
      await expect(client.readFile(p, BASE_SHA)).rejects.toBeInstanceOf(HttpError);
    }
    expect(gh.calls.length).toBe(before);
  });
});
