// GET /api/console/agents and the agent-file parser, plus the auth matrix for the Wave 1 console routes.
import { afterAll, describe, expect, it, vi } from "vitest";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadAgents, MODEL_IDS, parseAgentFile, toPublicAgent } from "../../netlify/functions/_lib/agents";
import { createSession, SESSION_ABSOLUTE_MS, SESSION_IDLE_MS } from "../../netlify/functions/_lib/auth";
import { createMemoryStore, type ConsoleDeps } from "../../netlify/functions/_lib/blobs";
import { CONSOLE_RESPONSE_HEADERS } from "../../netlify/functions/_lib/errors";
import { config as agentsConfig, handleAgents } from "../../netlify/functions/console-agents.mts";
import { handleLogout } from "../../netlify/functions/console-logout.mts";

const SITE = "https://console.example.test";
const SECRET = "test-session-secret-0123456789abcdefghijklmnop"; // synthetic
const AGENTS_DIR = fileURLToPath(new URL("../../.claude/agents/", import.meta.url));

const file = (fm: string, body = "## Personality\nYou are **Test**: a synthetic agent for tests.\n\n## Mission\nTest.") =>
  `---\n${fm}\n---\n\n${body}\n`;

describe("parseAgentFile", () => {
  it("maps opus / sonnet / haiku to the API ids and reads persona, effort and personality", () => {
    for (const [alias, id] of Object.entries(MODEL_IDS)) {
      const a = parseAgentFile(file(`name: test-agent\ndescription: d\nmodel: ${alias}\neffort: high`), "t.md");
      expect(a).toMatchObject({ name: "test-agent", persona: "Test", model: id, effort: "high" });
      expect(a.personality).toBe("You are **Test**: a synthetic agent for tests.");
      expect(a.systemPrompt).toContain("## Mission");
    }
    expect(MODEL_IDS).toEqual({ opus: "claude-opus-5-5", sonnet: "claude-sonnet-5-5", haiku: "claude-haiku-5-5" });
  });

  it("accepts a full id only when it is one of the three, and defaults effort to medium", () => {
    const a = parseAgentFile(file("name: t-x\ndescription: d\nmodel: claude-sonnet-5-5"), "t.md");
    expect(a).toMatchObject({ model: "claude-sonnet-5-5", effort: "medium" });
  });

  it.each([
    ["unknown alias", "model: gpt-9"],
    ["fable (not in the Wave 1 mapping)", "model: fable"],
    ["inherit", "model: inherit"],
    ["unlisted full id", "model: claude-opus-4-1"],
    ["missing model", ""],
  ])("rejects %s", (_label, line) => {
    expect(() => parseAgentFile(file(`name: t-x\ndescription: d\n${line}`), "t.md")).toThrow(/model/);
  });

  it("rejects bad names, missing description, bad effort, missing personality and missing frontmatter", () => {
    expect(() => parseAgentFile(file("name: Bad Name\ndescription: d\nmodel: opus"), "t.md")).toThrow(/name/);
    expect(() => parseAgentFile(file("name: x:y\ndescription: d\nmodel: opus"), "t.md")).toThrow(/name/);
    expect(() => parseAgentFile(file("name: t-x\nmodel: opus"), "t.md")).toThrow(/description/);
    expect(() => parseAgentFile(file("name: t-x\ndescription: d\nmodel: opus\neffort: turbo"), "t.md")).toThrow(/effort/);
    expect(() => parseAgentFile(file("name: t-x\ndescription: d\nmodel: opus", "## Mission\nNo personality."), "t.md")).toThrow(/Personality/);
    expect(() => parseAgentFile("## Personality\nHi", "t.md")).toThrow(/frontmatter/);
    expect(() => parseAgentFile(file("name: t-x\nname: t-y\ndescription: d\nmodel: opus"), "t.md")).toThrow(/duplicate/);
  });

  it("gives a null persona when the personality doesn't start with You are **Name**", () => {
    const a = parseAgentFile(file("name: t-x\ndescription: d\nmodel: haiku", "## Personality\nCalm and kind tester.\n## Rules\nx"), "t.md");
    expect(a.persona).toBeNull();
    expect(a.personality).toBe("Calm and kind tester.");
  });

  it("handles CRLF files", () => {
    const a = parseAgentFile(file("name: t-x\ndescription: d\nmodel: haiku").replace(/\n/g, "\r\n"), "t.md");
    expect(a.model).toBe("claude-haiku-5-5");
  });
});

describe("loadAgents on the real .claude/agents", () => {
  it("parses all 14 team agents with an allowed model, a persona and a personality", async () => {
    const agents = await loadAgents(AGENTS_DIR);
    expect(agents).toHaveLength(14);
    const allowed = new Set(Object.values(MODEL_IDS));
    for (const a of agents) {
      expect(allowed.has(a.model), a.name).toBe(true);
      expect(a.persona, a.name).toMatch(/^[A-Z][a-z]+$/);
      expect(a.personality.length, a.name).toBeGreaterThan(20);
    }
    const byName = Object.fromEntries(agents.map((a) => [a.name, a]));
    expect(byName["agent-console-engineer"]).toMatchObject({ persona: "Quinn", model: "claude-opus-5-5", effort: "high" });
    expect(byName["netlify-engineer"]).toMatchObject({ persona: "Nell", model: "claude-haiku-5-5" });
    expect(byName["qa-engineer"]).toMatchObject({ persona: "Tess", model: "claude-sonnet-5-5" });
    expect(agents.map((a) => a.name)).toEqual([...agents.map((a) => a.name)].sort());
  });

  it("skips invalid or duplicate files instead of failing the whole list", async () => {
    const dir = mkdtempSync(join(tmpdir(), "agents-test-"));
    try {
      writeFileSync(join(dir, "good.md"), file("name: good-agent\ndescription: d\nmodel: sonnet"));
      writeFileSync(join(dir, "dupe.md"), file("name: good-agent\ndescription: d\nmodel: sonnet"));
      writeFileSync(join(dir, "bad-model.md"), file("name: bad-model\ndescription: d\nmodel: gpt-9"));
      writeFileSync(join(dir, "README.txt"), "not an agent");
      const log = vi.spyOn(console, "log").mockImplementation(() => {});
      const agents = await loadAgents(dir);
      log.mockRestore();
      expect(agents.map((a) => a.name)).toEqual(["good-agent"]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

// ---- endpoint ----

function setup() {
  let now = Date.parse("2026-12-01T15:00:00Z");
  const deps: ConsoleDeps = { store: createMemoryStore(), env: (n) => ({ SESSION_SECRET: SECRET, URL: SITE })[n], now: () => now };
  return { deps, advance: (ms: number) => (now += ms) };
}

async function signedIn(deps: ConsoleDeps) {
  const { session, setCookies } = await createSession(deps);
  return { cookie: setCookies[0]!.split(";")[0]!, csrfToken: session.csrfToken };
}

const getAgents = (headers: Record<string, string> = {}) =>
  new Request(`${SITE}/api/console/agents`, { headers: { "sec-fetch-site": "same-origin", ...headers } });
const load = () => loadAgents(AGENTS_DIR);

describe("GET /api/console/agents", () => {
  it("declares its path, method and rate limit", () => {
    expect(agentsConfig).toMatchObject({ path: "/api/console/agents", method: ["GET"], rateLimit: { windowSize: 60 } });
  });

  it("returns only name, persona, model and personality for each agent", async () => {
    const { deps } = setup();
    const { cookie } = await signedIn(deps);
    const res = await handleAgents(getAgents({ cookie }), deps, load);
    expect(res.status).toBe(200);
    for (const [k, v] of Object.entries(CONSOLE_RESPONSE_HEADERS)) expect(res.headers.get(k)).toBe(v);
    const body = (await res.json()) as { agents: Record<string, unknown>[] };
    expect(Object.keys(body)).toEqual(["agents", "budget"]);
    expect(body.agents).toHaveLength(14);
    for (const a of body.agents) expect(Object.keys(a).sort()).toEqual(["model", "name", "persona", "personality"]);
    const text = JSON.stringify(body);
    expect(text).not.toContain("## Mission"); // no system prompt
    expect(text).not.toContain("skills");
    expect(body.agents.find((a) => a.name === "security-expert")).toMatchObject({ persona: "Bastian", model: "claude-opus-5-5" });
  });

  it("toPublicAgent drops server-only fields", async () => {
    const [first] = await load();
    expect(Object.keys(toPublicAgent(first!)).sort()).toEqual(["model", "name", "persona", "personality"]);
  });

  it("refuses cross-site requests (403) and other methods (405)", async () => {
    const { deps } = setup();
    const { cookie } = await signedIn(deps);
    expect((await handleAgents(getAgents({ cookie, "sec-fetch-site": "cross-site" }), deps, load)).status).toBe(403);
    expect((await handleAgents(getAgents({ cookie, origin: "https://evil.example" }), deps, load)).status).toBe(403);
    const post = new Request(`${SITE}/api/console/agents`, { method: "POST", headers: { cookie } });
    expect((await handleAgents(post, deps, load)).status).toBe(405);
  });

  it("returns a generic 500 if loading fails", async () => {
    const { deps } = setup();
    const { cookie } = await signedIn(deps);
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const res = await handleAgents(getAgents({ cookie }), deps, async () => { throw new Error("EACCES /var/task/.claude"); });
    log.mockRestore();
    expect(res.status).toBe(500);
    expect(await res.text()).not.toContain("/var/task");
  });
});

// ---- auth matrix: every Wave 1 authenticated route → 401 without / expired / idle / tampered cookie ----

describe("auth matrix (Wave 1 routes)", () => {
  const routes = [
    { name: "GET /api/console/agents", call: (deps: ConsoleDeps, h: Record<string, string>) => handleAgents(getAgents(h), deps, load) },
    {
      name: "POST /api/console/logout",
      call: (deps: ConsoleDeps, h: Record<string, string>) =>
        handleLogout(new Request(`${SITE}/api/console/logout`, { method: "POST", headers: { origin: SITE, "sec-fetch-site": "same-origin", ...h } }), deps),
    },
  ];

  afterAll(() => vi.restoreAllMocks());

  it.each(routes)("$name: 401 with no cookie, tampered, idle-expired and absolute-expired cookies", async ({ call }) => {
    const { deps, advance } = setup();
    expect((await call(deps, {})).status).toBe(401);

    const { cookie, csrfToken } = await signedIn(deps);
    const tampered = cookie.replace(/.$/, (c) => (c === "A" ? "B" : "A"));
    expect((await call(deps, { cookie: tampered, "x-csrf-token": csrfToken })).status).toBe(401);

    advance(SESSION_IDLE_MS + 1);
    expect((await call(deps, { cookie, "x-csrf-token": csrfToken })).status).toBe(401);

    const fresh = await signedIn(deps);
    for (let t = 0; t < SESSION_ABSOLUTE_MS; t += 25 * 60e3) {
      advance(25 * 60e3);
      await call(deps, { cookie: fresh.cookie }); // keep it active (logout without a token is a 403, not a logout)
    }
    expect((await call(deps, { cookie: fresh.cookie, "x-csrf-token": fresh.csrfToken })).status).toBe(401);
  });
});
