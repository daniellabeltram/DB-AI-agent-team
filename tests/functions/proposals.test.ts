// GET /api/console/proposals/:id, POST .../approve and .../reject. GitHub is the real client over a recorded
// fetch mock, so the exact Git Data calls are asserted. Synthetic password and data only.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, posix, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { hashPassword, ipHmac, type LockoutRecord } from "../../netlify/functions/_lib/auth";
import { keys } from "../../netlify/functions/_lib/blobs";
import { diffLines, unifiedDiff } from "../../netlify/functions/_lib/diff";
import { createGitHub } from "../../netlify/functions/_lib/github";
import { isDenied, proposalRiskFlags, SERVER_RUNTIME_SOURCES, type ProposedFile } from "../../netlify/functions/_lib/paths";
import { bannersFor, type AuditRecord, type ProposalRecord } from "../../netlify/functions/_lib/proposals";
import { handleProposals } from "../../netlify/functions/console-proposals.mts";
import { BASE_SHA, consoleReq, githubFetch, HEAD_SHA, IP, makeKit, signedIn, type GhMockOptions, type Kit } from "./console-test-kit";

const PASSWORD = "synthetic owner passphrase 42"; // synthetic
let HASH = "";
beforeAll(async () => {
  HASH = await hashPassword(PASSWORD);
}, 30_000);

const ID = "p-AAAAAAAAAAAAAAAAAAAAAA";
const FILES: ProposedFile[] = [
  { path: "src/pages/planner.ts", action: "update", content: "export const title = \"Golden-hour planner\";\n" },
  { path: "docs/planner.md", action: "create", content: "# Planner\n" },
];

async function seed(kit: Kit, over: Partial<ProposalRecord> = {}): Promise<ProposalRecord> {
  const now = kit.deps.now();
  const rec: ProposalRecord = {
    id: ID, jobId: "j-AAAAAAAAAAAAAAAAAAAAAA", agent: "frontend-engineer", summary: "Clearer planner title", files: FILES,
    diff: "diff --git a/src/pages/planner.ts b/src/pages/planner.ts\n", baseCommitSha: BASE_SHA, status: "pending", createdAt: now, updatedAt: now, ...over,
  };
  await kit.store.setJSON(keys.proposal(rec.id), rec);
  return rec;
}

function kitWithHash(env: Record<string, string | undefined> = {}) {
  return makeKit({ CONSOLE_PASSWORD_HASH: HASH, ...env });
}

async function call(kit: Kit, action: "view" | "approve" | "reject", body?: unknown, gh: GhMockOptions = {}, id = ID) {
  const { cookie, csrf } = await signedIn(kit.deps);
  const mock = githubFetch(gh);
  const path = action === "view" ? `/api/console/proposals/${id}` : `/api/console/proposals/${id}/${action}`;
  const req = consoleReq(path, action === "view" ? { cookie } : { method: "POST", cookie, csrf, body: body ?? {} });
  const res = await handleProposals(req, kit.deps, { id }, IP, { github: () => createGitHub({ token: "test-token-not-real", owner: "example-owner", repo: "example-repo", branch: "main" }, mock.fetchImpl) });
  return { res, mock, json: async () => (await res.json()) as Record<string, unknown> };
}

const stored = async (kit: Kit) => (await kit.store.getJSON<ProposalRecord>(keys.proposal(ID)))!.value;
const quiet = () => vi.spyOn(console, "log").mockImplementation(() => {});

describe("GET /api/console/proposals/:id", () => {
  it("returns the view with sizes, the text diff and server-computed banners (never file content outside the diff)", async () => {
    const kit = kitWithHash();
    await seed(kit, { files: [...FILES, { path: "src/lib/score.ts", action: "update", content: "export {};\n" }, { path: ".claude/agents/qa-engineer.md", action: "delete" }] });
    const { res, json } = await call(kit, "view");
    expect(res.status).toBe(200);
    const v = await json();
    expect(v).toMatchObject({
      id: ID, agent: "frontend-engineer", summary: "Clearer planner title", status: "pending", baseCommitSha: BASE_SHA,
      files: [
        { path: "src/pages/planner.ts", action: "update", bytes: 44 },
        { path: "docs/planner.md", action: "create", bytes: 10 },
        { path: "src/lib/score.ts", action: "update", bytes: 11 },
        { path: ".claude/agents/qa-engineer.md", action: "delete", bytes: 0 },
      ],
      banners: ["agent_team", "server_runtime"],
    });
    expect(v.bannerText).toMatch(/agent team's instructions/);
    expect(v.bannerText).toMatch(/Runs on the server, next to secrets/);
    expect(v.diff).toBe("diff --git a/src/pages/planner.ts b/src/pages/planner.ts\n");
    expect(JSON.stringify(v)).not.toContain("Golden-hour planner");
    expect((await call(kit, "view", undefined, {}, "p-missing")).res.status).toBe(404);
    expect((await call(kit, "view", undefined, {}, "../auth")).res.status).toBe(404);
  });

  it("banners: booking/payment, agent team, console surface and server runtime come from paths only", () => {
    expect(bannersFor(["docs/a.md"])).toEqual({ banners: [], bannerText: null });
    expect(bannersFor(["src/pages/book.ts"]).banners).toEqual(["booking_payment_flow"]);
    expect(bannersFor(["src/lib/pricing.ts"]).banners).toEqual(["booking_payment_flow"]);
    expect(bannersFor(["knowledge/x/docs/y.md"]).banners).toEqual(["agent_team"]);
    for (const p of SERVER_RUNTIME_SOURCES) expect(bannersFor([p]).banners).toContain("server_runtime");
    // M-1: code and CSS that load on the same page as the console.
    for (const p of ["src/components/dom.ts", "src/styles/base.css"]) expect(bannersFor([p]).banners).toEqual(["console_surface"]);
    for (const p of ["index.html", "src/main.ts"]) expect(bannersFor([p]).banners).toEqual(["booking_payment_flow", "console_surface"]);
    expect(bannersFor(["src/styles/app.css", "src/lib/pricing.ts", ".claude/agents/x.md"]).banners).toEqual(["booking_payment_flow", "agent_team", "console_surface"]);
    expect(bannersFor(["src/components/sheet.ts"]).bannerText).toMatch(/also runs on the console and on the sign-in pages, where you and your clients type passwords/);
    expect(proposalRiskFlags(["src/lib/score.ts"])).toEqual({
      flags: ["server-runtime"],
      banner: "Runs on the server, next to secrets: it changes code that a server function runs. Read every line before you approve; Approve deploys to the live site.",
    });
  });

  it("SERVER_RUNTIME_SOURCES covers every proposable file a function imports at run time (walks the real import graph)", () => {
    const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
    const walk = (dir: string): string[] => readdirSync(dir).flatMap((f) => {
      const p = join(dir, f);
      return statSync(p).isDirectory() ? walk(p) : /\.(m?ts)$/.test(f) ? [p] : [];
    });
    const valueImports = (file: string): string[] => {
      const src = readFileSync(file, "utf8");
      const out: string[] = [];
      for (const m of src.matchAll(/^\s*(?:import|export)\s+(?!type\b)([\s\S]*?)\s+from\s+["']([^"']+)["']/gm)) {
        // `import { type A, type B }` is type-only too.
        const names = m[1]!;
        if (/^\{[\s\S]*\}$/.test(names.trim()) && names.replace(/[{}]/g, "").split(",").every((n) => n.trim() === "" || n.trim().startsWith("type "))) continue;
        if (m[2]!.startsWith(".")) out.push(m[2]!);
      }
      for (const m of src.matchAll(/^\s*import\s+["']([^"']+)["']/gm)) if (m[1]!.startsWith(".")) out.push(m[1]!);
      return out;
    };
    const resolveTs = (from: string, spec: string) => {
      const base = join(dirname(from), spec);
      for (const c of [base, `${base}.ts`, `${base}.mts`, join(base, "index.ts")]) {
        try { if (statSync(c).isFile()) return c; } catch { /* next */ }
      }
      return null;
    };
    const reached = new Set<string>();
    const queue = walk(join(root, "netlify/functions"));
    const seen = new Set(queue);
    while (queue.length) {
      const f = queue.pop()!;
      for (const spec of valueImports(f)) {
        const target = resolveTs(f, spec);
        if (!target || seen.has(target)) continue;
        seen.add(target);
        queue.push(target);
        const rel = relative(root, target).split("\\").join(posix.sep);
        if (rel.startsWith("src/")) reached.add(rel);
      }
    }
    expect([...reached].sort()).toEqual([...SERVER_RUNTIME_SOURCES].sort());
    // H-2: SERVER_RUNTIME_SOURCES ⊆ the deny-list, so nothing a function runs is proposable.
    for (const rel of reached) expect(isDenied(rel), `${rel} runs in a function but is proposable`).toBe(true);
  });
});

describe("POST /api/console/proposals/:id/approve", () => {
  it("re-validates, makes one tree + one commit + one ref update (force: false), marks it approved and writes the audit record", async () => {
    const kit = kitWithHash();
    await seed(kit);
    const log = quiet();
    const { res, mock, json } = await call(kit, "approve", { password: PASSWORD });
    log.mockRestore();
    expect(res.status).toBe(200);
    const body = await json();
    expect(body).toMatchObject({ status: "approved", commitSha: expect.stringMatching(/^[0-9a-f]{40}$/) });
    expect(body.commitUrl).toBe(`https://github.com/example-owner/example-repo/commit/${body.commitSha as string}`);
    const writes = mock.writes().map((c) => `${c.method} ${c.path}`);
    expect(writes).toEqual(["POST /git/trees", "POST /git/commits", "PATCH /git/refs/heads/main"]);
    expect(mock.writes()[2]!.body).toEqual({ sha: body.commitSha, force: false });
    expect((mock.writes()[1]!.body as { message: string }).message).toBe(
      `[agent:frontend-engineer] Clearer planner title (proposal ${ID})\n\nApproved-in: Agent Console`,
    );
    const rec = await stored(kit);
    expect(rec).toMatchObject({ status: "approved", commitSha: body.commitSha });
    expect(rec.approvingUntil).toBeUndefined();
    const [auditKey] = await kit.store.list("audit/");
    expect(auditKey).toMatch(/^audit\/2026-12-01T15:00:00\.000Z-p-/);
    expect((await kit.store.getJSON<AuditRecord>(auditKey!))!.value).toEqual({
      action: "approve", proposalId: ID, jobId: "j-AAAAAAAAAAAAAAAAAAAAAA", agent: "frontend-engineer", commitSha: body.commitSha,
      files: ["src/pages/planner.ts", "docs/planner.md"], at: "2026-12-01T15:00:00.000Z",
    });
    // A second Approve on the same proposal is a conflict, with no GitHub calls.
    const again = await call(kit, "approve", { password: PASSWORD });
    expect(again.res.status).toBe(409);
    expect(again.mock.calls).toEqual([]);
  });

  it("step-up password: a wrong one → 401 login_failed, no GitHub calls, and it counts toward the lockout", async () => {
    const kit = kitWithHash();
    await seed(kit);
    const log = quiet();
    const { res, mock, json } = await call(kit, "approve", { password: "wrong synthetic password" });
    log.mockRestore();
    expect(res.status).toBe(401);
    expect(((await json()).error as { code: string }).code).toBe("login_failed");
    expect(mock.calls).toEqual([]);
    expect((await stored(kit)).status).toBe("pending");
    const lock = await kit.store.getJSON<LockoutRecord>(keys.lockout(ipHmac(IP, kit.deps)));
    expect(lock!.value.failures).toBe(1);
    expect((await call(kit, "approve", {})).res.status).toBe(400);
    expect((await call(kit, "approve", { password: PASSWORD, files: [] })).res.status).toBe(400);
  });

  it("during a login lockout even the right password is refused", async () => {
    const kit = kitWithHash();
    await seed(kit);
    await kit.store.setJSON(keys.lockout(ipHmac(IP, kit.deps)), { failures: 10, firstFailureAt: kit.deps.now(), lockedUntil: kit.deps.now() + 60_000 });
    const log = quiet();
    const { res, mock } = await call(kit, "approve", { password: PASSWORD });
    log.mockRestore();
    expect(res.status).toBe(401);
    expect(mock.calls).toEqual([]);
  });

  it("stale base: main changed one of the files → 409 stale, NO commit calls, proposal marked stale", async () => {
    const kit = kitWithHash();
    await seed(kit);
    const log = quiet();
    const { res, mock, json } = await call(kit, "approve", { password: PASSWORD }, { heads: [HEAD_SHA], compare: { status: "ahead", files: ["src/pages/planner.ts"] } });
    log.mockRestore();
    expect(res.status).toBe(409);
    expect(await json()).toEqual({ error: { code: "stale", message: expect.stringMatching(/Nothing was committed/), files: ["src/pages/planner.ts"] } });
    expect(mock.writes()).toEqual([]);
    expect(await stored(kit)).toMatchObject({ status: "stale", staleFiles: ["src/pages/planner.ts"] });
  });

  it.each([
    ["netlify.toml (prompt injection in the stored proposal)", { path: "netlify.toml", action: "update", content: "[build]\n" }, /deny-listed/],
    ["a function file", { path: "netlify/functions/console-proposals.mts", action: "update", content: "export {};\n" }, /deny-listed/],
    ["the payment links", { path: "src/content/payment-links.ts", action: "update", content: "export {};\n" }, /deny-listed/],
    ["a server-run file saved before H-2", { path: "src/lib/score.ts", action: "update", content: "export {};\n" }, /deny-listed/],
    ["the console loader saved before M-1", { path: "src/pages/console.ts", action: "update", content: "export {};\n" }, /deny-listed/],
    ["a nested node_modules shadowing a dependency", { path: "src/node_modules/suncalc/index.js", action: "create", content: "export default {};\n" }, /deny-listed/],
    ["a secret in the content", { path: "docs/x.md", action: "create", content: `github_pat_${"A".repeat(40)}` }, /looks like a secret/],
    ["zero-width characters", { path: "docs/x.md", action: "create", content: "a​b" }, /hidden bidi/],
    ["an encoded traversal", { path: "src/%2e%2e/netlify.toml", action: "create", content: "x" }, /URL-encoded/],
  ] as const)("refuses %s with 422 and makes no GitHub call at all", async (_label, bad, why) => {
    const kit = kitWithHash();
    await seed(kit, { files: [FILES[0]!, bad as ProposedFile] });
    const log = quiet();
    const { res, mock, json } = await call(kit, "approve", { password: PASSWORD });
    log.mockRestore();
    expect(res.status).toBe(422);
    const err = (await json()).error as { code: string; details: string[] };
    expect(err.code).toBe("unprocessable");
    expect(err.details.join("\n")).toMatch(why);
    expect(mock.calls).toEqual([]);
    expect((await stored(kit)).status).toBe("failed");
  });

  it("another Approve in progress → 409, no GitHub calls", async () => {
    const kit = kitWithHash();
    await seed(kit, { approvingUntil: kitWithHash().deps.now() + 30_000 });
    const log = quiet();
    const { res, mock } = await call(kit, "approve", { password: PASSWORD });
    log.mockRestore();
    expect(res.status).toBe(409);
    expect(mock.calls).toEqual([]);
  });

  it("a GitHub failure → 502 with a generic message; the proposal stays pending and unlocked", async () => {
    const kit = kitWithHash();
    await seed(kit);
    const log = quiet();
    const { res, json } = await call(kit, "approve", { password: PASSWORD }, { failWith: { match: /^POST \/git\/trees/, status: 403 } });
    log.mockRestore();
    expect(res.status).toBe(502);
    const text = JSON.stringify(await json());
    expect(text).toMatch(/rotate GITHUB_TOKEN/);
    expect(text).not.toContain("upstream secret detail");
    const rec = await stored(kit);
    expect(rec.status).toBe("pending");
    expect(rec.approvingUntil).toBeUndefined();
  });
});

describe("POST /api/console/proposals/:id/reject", () => {
  it("rejects a pending proposal with an optional reason, writes the audit record, then 409", async () => {
    const kit = kitWithHash();
    await seed(kit);
    const log = quiet();
    const r = await call(kit, "reject", { reason: "Keep the old title." });
    expect(r.res.status).toBe(200);
    expect(await r.json()).toEqual({ status: "rejected" });
    expect(r.mock.calls).toEqual([]);
    expect(await stored(kit)).toMatchObject({ status: "rejected", rejectReason: "Keep the old title." });
    const [auditKey] = await kit.store.list("audit/");
    expect((await kit.store.getJSON<AuditRecord>(auditKey!))!.value).toMatchObject({ action: "reject", proposalId: ID });
    expect((await call(kit, "reject", {})).res.status).toBe(409);
    log.mockRestore();
  });

  it("400 for a reason over 500 characters or unknown fields; 404 for a missing proposal", async () => {
    const kit = kitWithHash();
    await seed(kit);
    expect((await call(kit, "reject", { reason: "x".repeat(501) })).res.status).toBe(400);
    expect((await call(kit, "reject", { reason: "ok", status: "approved" })).res.status).toBe(400);
    expect((await call(kit, "reject", {}, {}, "p-missing")).res.status).toBe(404);
    expect((await stored(kit)).status).toBe("pending");
  });
});

describe("unified diff (_lib/diff.ts)", () => {
  it("shows changed lines with 3 lines of context; hunks merge when 6 or fewer lines apart (like git)", () => {
    const L = "abcdefghijklmnop".split("");
    const before = L.join("\n") + "\n";
    const after = L.map((l) => (l === "d" ? "D" : l)).concat("q").join("\n") + "\n";
    expect(unifiedDiff("docs/x.md", before, after)).toBe([
      "diff --git a/docs/x.md b/docs/x.md", "--- a/docs/x.md", "+++ b/docs/x.md",
      "@@ -1,7 +1,7 @@", " a", " b", " c", "-d", "+D", " e", " f", " g",
      "@@ -14,3 +14,4 @@", " n", " o", " p", "+q", "",
    ].join("\n"));
    const near = "abcdefghij".split("");
    const merged = unifiedDiff("docs/y.md", near.join("\n") + "\n", near.map((l) => (l === "d" ? "D" : l)).concat("k").join("\n") + "\n");
    expect(merged.match(/^@@/gm)).toHaveLength(1);
    expect(merged).toContain("@@ -1,10 +1,11 @@");
  });

  it("handles create, delete, no-change and a missing final newline", () => {
    expect(unifiedDiff("docs/n.md", null, "one\ntwo\n")).toBe("diff --git a/docs/n.md b/docs/n.md\nnew file mode 100644\n--- /dev/null\n+++ b/docs/n.md\n@@ -0,0 +1,2 @@\n+one\n+two\n");
    expect(unifiedDiff("docs/o.md", "x\n", null)).toBe("diff --git a/docs/o.md b/docs/o.md\ndeleted file mode 100644\n--- a/docs/o.md\n+++ /dev/null\n@@ -1,1 +0,0 @@\n-x\n");
    expect(unifiedDiff("docs/s.md", "same\n", "same\n")).toBe("");
    expect(unifiedDiff("docs/e.md", "a\nb", "a\nb\n")).toContain("-b\n\\ No newline at end of file\n+b\n");
  });

  it("agrees with a brute-force check on random edits (every hunk line count adds up)", () => {
    let seed = 7;
    const rnd = (n: number) => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) % n);
    for (let round = 0; round < 50; round++) {
      const a = Array.from({ length: rnd(30) }, () => `l${rnd(8)}`);
      const b = a.filter(() => rnd(4) !== 0).flatMap((l) => (rnd(5) === 0 ? [l, `n${rnd(8)}`] : [l]));
      const text = (x: string[]) => (x.length ? `${x.join("\n")}\n` : "");
      const ops = diffLines(text(a), text(b));
      expect(ops.filter((o) => o.kind !== "+").map((o) => o.line)).toEqual(a);
      expect(ops.filter((o) => o.kind !== "-").map((o) => o.line)).toEqual(b);
    }
  });
});
