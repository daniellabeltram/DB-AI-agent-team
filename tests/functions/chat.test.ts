// POST /api/console/chat (SSE) and the auth matrix for every Wave 2 console route. Claude is a scripted fake.
import { describe, expect, it, vi } from "vitest";
import { keys } from "../../netlify/functions/_lib/blobs";
import type { BudgetRecord } from "../../netlify/functions/_lib/budget";
import { ClaudeCallError, type ClaudeCaller } from "../../netlify/functions/_lib/claude";
import { CONSOLE_RESPONSE_HEADERS } from "../../netlify/functions/_lib/errors";
import { config as chatConfig, handleChat, trimHistory } from "../../netlify/functions/console-chat.mts";
import { config as jobsConfig, handleJobs } from "../../netlify/functions/console-jobs.mts";
import { config as proposalsConfig, handleProposals } from "../../netlify/functions/console-proposals.mts";
import { config as reaperConfig } from "../../netlify/functions/console-reaper.mts";
import { config as backgroundConfig } from "../../netlify/functions/agent-job-background.mts";
import { consoleReq, fakeAgent, findAgentFor, IP, makeKit, scriptedClaude, signedIn, text, turn, type Kit } from "./console-test-kit";

const agent = fakeAgent();
const rt = (claude: ClaudeCaller, extra: Record<string, unknown> = {}) => ({
  claude, findAgent: findAgentFor(agent), agentSystemText: async () => agent.systemPrompt, ...extra,
});

async function frames(res: Response): Promise<Array<{ event: string; data: unknown }>> {
  const raw = await res.text();
  return raw.split("\n\n").filter(Boolean).map((chunk) => {
    const lines = chunk.split("\n");
    return { event: lines.find((l) => l.startsWith("event: "))!.slice(7), data: JSON.parse(lines.find((l) => l.startsWith("data: "))!.slice(6)) as unknown };
  });
}

async function chat(kit: Kit, body: unknown, claude: ClaudeCaller, extra: Record<string, unknown> = {}) {
  const { cookie, csrf } = await signedIn(kit.deps);
  return handleChat(consoleReq("/api/console/chat", { method: "POST", cookie, csrf, body }), kit.deps, rt(claude, extra));
}

const budgetRecord = async (kit: Kit) => (await kit.store.getJSON<BudgetRecord>(keys.budget("2026-12-01")))?.value ?? null;
const quiet = () => vi.spyOn(console, "log").mockImplementation(() => {});

describe("POST /api/console/chat", () => {
  it("declares path, method and the 20/min rate limit", () => {
    expect(chatConfig).toMatchObject({ path: "/api/console/chat", method: ["POST"], rateLimit: { windowLimit: 20, windowSize: 60 } });
  });

  it("streams text frames then done, with the chat settings, and records usage before finishing", async () => {
    const kit = makeKit();
    const claude = scriptedClaude([
      async (_req, opts) => {
        opts.onText?.("Hello ");
        opts.onText?.("there");
        return turn("end_turn", [text("Hello there")], { usage: { input_tokens: 120, output_tokens: 30, cache_read_input_tokens: 900, cache_creation_input_tokens: 40 } });
      },
    ]);
    const log = quiet();
    const res = await chat(kit, { agent: agent.name, messages: [{ role: "user", content: "Hi" }] }, claude.caller);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toMatch(/^text\/event-stream/);
    for (const [k, v] of Object.entries(CONSOLE_RESPONSE_HEADERS)) expect(res.headers.get(k)).toBe(v);
    expect(await frames(res)).toEqual([
      { event: "text", data: "Hello " },
      { event: "text", data: "there" },
      { event: "done", data: { stopReason: "end_turn" } },
    ]);
    log.mockRestore();
    const r = claude.requests[0]!;
    expect(r).toMatchObject({ model: "claude-sonnet-5-5", maxTokens: 4000, effort: "low", messages: [{ role: "user", content: "Hi" }] });
    expect(r.tools).toBeUndefined();
    expect(r.system[1]!.text).toMatch(/chat mode/);
    expect(claude.options[0]!.signal).toBeInstanceOf(AbortSignal);
    expect(await budgetRecord(kit)).toMatchObject({ inputTokens: 120, outputTokens: 30, cacheReadTokens: 900, cacheCreationTokens: 40, calls: 1 });
  });

  it("sends only the last 20 messages, starting with a user turn", async () => {
    const kit = makeKit();
    const msgs = Array.from({ length: 20 }, (_, i) => ({ role: i % 2 === 0 ? "assistant" : "user", content: `m${i}` }));
    const claude = scriptedClaude([turn("end_turn", [text("ok")])]);
    const log = quiet();
    await (await chat(kit, { agent: agent.name, messages: msgs }, claude.caller)).text();
    log.mockRestore();
    const sent = claude.requests[0]!.messages;
    expect(sent).toHaveLength(19);
    expect(sent[0]).toEqual({ role: "user", content: "m1" });
    expect(trimHistory([{ role: "user", content: "a" }, { role: "user", content: "b" }])).toBeNull();
    expect(trimHistory([{ role: "user", content: "a" }, { role: "assistant", content: "b" }])).toBeNull();
  });

  it("a refusal ends with done { stopReason: refusal } and the usage is still counted", async () => {
    const kit = makeKit();
    const claude = scriptedClaude([turn("refusal", [], { usage: { input_tokens: 400, output_tokens: 0 } })]);
    const log = quiet();
    const out = await frames(await chat(kit, { agent: agent.name, messages: [{ role: "user", content: "x" }] }, claude.caller));
    log.mockRestore();
    expect(out).toEqual([{ event: "done", data: { stopReason: "refusal" } }]);
    expect((await budgetRecord(kit))?.inputTokens).toBe(400);
  });

  it("tells the browser when a fallback model answered", async () => {
    const kit = makeKit();
    const claude = scriptedClaude([turn("end_turn", [text("ok")], { fallbackModel: "claude-opus-5" })]);
    const log = quiet();
    const out = await frames(await chat(kit, { agent: agent.name, messages: [{ role: "user", content: "x" }] }, claude.caller));
    log.mockRestore();
    expect(out.at(-1)).toEqual({ event: "done", data: { stopReason: "end_turn", fallbackModel: "claude-opus-5" } });
  });

  it("an upstream failure becomes a generic error frame, and billed partial usage is recorded", async () => {
    const kit = makeKit();
    const claude = scriptedClaude([async () => { throw new ClaudeCallError(529, "overloaded", { input_tokens: 50, output_tokens: 5 }, "req_1"); }]);
    const log = quiet();
    const out = await frames(await chat(kit, { agent: agent.name, messages: [{ role: "user", content: "x" }] }, claude.caller));
    log.mockRestore();
    expect(out).toEqual([{ event: "error", data: { code: "rate_limited", message: "Claude is busy right now. Try again in a minute." } }]);
    expect((await budgetRecord(kit))?.inputTokens).toBe(50);
  });

  it("aborts the Claude call at the deadline and says so (60 s sync limit)", async () => {
    const kit = makeKit();
    const claude: ClaudeCaller = (_req, opts) => new Promise((_res, rej) => {
      opts?.signal?.addEventListener("abort", () => rej(new ClaudeCallError(undefined, "aborted", {})));
    });
    const log = quiet();
    const out = await frames(await chat(kit, { agent: agent.name, messages: [{ role: "user", content: "x" }] }, claude, { deadlineMs: 20 }));
    log.mockRestore();
    expect(out).toEqual([{ event: "error", data: { code: "upstream_error", message: expect.stringMatching(/took too long/) } }]);
  });

  it("budget 0 (the default) → 429 budget_exhausted before any Claude call", async () => {
    for (const env of [{ CLAUDE_DAILY_TOKEN_BUDGET: "0" }, { CLAUDE_DAILY_TOKEN_BUDGET: undefined }]) {
      const kit = makeKit(env);
      const claude = scriptedClaude([]);
      const res = await chat(kit, { agent: agent.name, messages: [{ role: "user", content: "x" }] }, claude.caller);
      expect(res.status).toBe(429);
      expect(((await res.json()) as { error: { code: string } }).error.code).toBe("budget_exhausted");
      expect(claude.requests).toHaveLength(0);
    }
  });

  it("rejects unknown agents (404), bad bodies (400/415) and a missing API key (generic 500)", async () => {
    const kit = makeKit();
    const claude = scriptedClaude([]);
    expect((await chat(kit, { agent: "nobody", messages: [{ role: "user", content: "x" }] }, claude.caller)).status).toBe(404);
    expect((await chat(kit, { agent: agent.name, messages: [] }, claude.caller)).status).toBe(400);
    expect((await chat(kit, { agent: agent.name, messages: [{ role: "user", content: "x" }], extra: 1 }, claude.caller)).status).toBe(400);
    expect((await chat(kit, { agent: agent.name, messages: [{ role: "system", content: "x" }] }, claude.caller)).status).toBe(400);
    expect((await chat(kit, { agent: agent.name, messages: [{ role: "user", content: "x".repeat(8001) }] }, claude.caller)).status).toBe(400);
    const { cookie, csrf } = await signedIn(kit.deps);
    const notJson = consoleReq("/api/console/chat", { method: "POST", cookie, csrf, body: "x", headers: { "content-type": "text/plain" } });
    expect((await handleChat(notJson, kit.deps, rt(claude.caller))).status).toBe(415);
    const log = quiet();
    const noKey = makeKit({ ANTHROPIC_API_KEY: undefined });
    const s = await signedIn(noKey.deps);
    const res = await handleChat(consoleReq("/api/console/chat", { method: "POST", ...s, body: { agent: agent.name, messages: [{ role: "user", content: "x" }] } }), noKey.deps,
      { findAgent: findAgentFor(agent), agentSystemText: async () => "x" });
    expect(res.status).toBe(500);
    expect(await res.text()).not.toMatch(/ANTHROPIC/);
    log.mockRestore();
    expect(claude.requests).toHaveLength(0);
  });
});

// ---------------------------------------------------------------- auth matrix (Wave 2 routes)

type Route = { name: string; method: "GET" | "POST"; path: string; call: (req: Request, kit: Kit) => Promise<Response> };
const JOB = "j-AAAAAAAAAAAAAAAAAAAAAA";
const ROUTES: Route[] = [
  { name: "chat", method: "POST", path: "/api/console/chat", call: (r, k) => handleChat(r, k.deps, rt(scriptedClaude([]).caller)) },
  { name: "jobs create", method: "POST", path: "/api/console/jobs", call: (r, k) => handleJobs(r, k.deps, {}, { findAgent: findAgentFor(agent), invoke: async () => true }) },
  { name: "jobs view", method: "GET", path: `/api/console/jobs/${JOB}`, call: (r, k) => handleJobs(r, k.deps, { id: JOB }) },
  { name: "jobs cancel", method: "POST", path: `/api/console/jobs/${JOB}/cancel`, call: (r, k) => handleJobs(r, k.deps, { id: JOB }) },
  { name: "proposal view", method: "GET", path: "/api/console/proposals/p-x", call: (r, k) => handleProposals(r, k.deps, { id: "p-x" }, IP) },
  { name: "approve", method: "POST", path: "/api/console/proposals/p-x/approve", call: (r, k) => handleProposals(r, k.deps, { id: "p-x" }, IP) },
  { name: "reject", method: "POST", path: "/api/console/proposals/p-x/reject", call: (r, k) => handleProposals(r, k.deps, { id: "p-x" }, IP) },
];
const bodyFor = (r: Route) => (r.method === "POST" ? { agent: agent.name, messages: [{ role: "user", content: "x" }] } : undefined);

describe("auth matrix (Wave 2 routes)", () => {
  it("every route declares a path and a rate limit; the reaper is hourly; the background function has no public path", () => {
    for (const c of [chatConfig, jobsConfig, proposalsConfig]) {
      expect(c.path).toBeTruthy();
      expect(c.rateLimit?.windowSize).toBeLessThanOrEqual(180);
    }
    expect(reaperConfig).toEqual({ schedule: "@hourly" });
    expect(backgroundConfig).not.toHaveProperty("path");
    expect(backgroundConfig.rateLimit).toBeTruthy();
  });

  it.each(ROUTES)("$name: 401 without a cookie, with a tampered cookie, and after the idle timeout", async (r) => {
    const kit = makeKit();
    const body = bodyFor(r);
    expect((await r.call(consoleReq(r.path, { method: r.method, ...(body ? { body } : {}) }), kit)).status).toBe(401);
    const { cookie, csrf } = await signedIn(kit.deps);
    const tampered = cookie.replace(/.$/, (c) => (c === "A" ? "B" : "A"));
    expect((await r.call(consoleReq(r.path, { method: r.method, cookie: tampered, csrf, ...(body ? { body } : {}) }), kit)).status).toBe(401);
    kit.advance(31 * 60 * 1000);
    expect((await r.call(consoleReq(r.path, { method: r.method, cookie, csrf, ...(body ? { body } : {}) }), kit)).status).toBe(401);
  });

  it.each(ROUTES)("$name: 403 cross-site or wrong Origin; 403 without the CSRF token on POST", async (r) => {
    const kit = makeKit();
    const { cookie, csrf } = await signedIn(kit.deps);
    const body = bodyFor(r);
    const cross = consoleReq(r.path, { method: r.method, cookie, csrf, headers: { "sec-fetch-site": "cross-site" }, ...(body ? { body } : {}) });
    expect((await r.call(cross, kit)).status).toBe(403);
    const evil = consoleReq(r.path, { method: r.method, cookie, csrf, headers: { origin: "https://evil.example" }, ...(body ? { body } : {}) });
    expect((await r.call(evil, kit)).status).toBe(403);
    if (r.method === "POST") {
      const noCsrf = await r.call(consoleReq(r.path, { method: "POST", cookie, ...(body ? { body } : {}) }), kit);
      expect(noCsrf.status).toBe(403);
      expect(((await noCsrf.json()) as { error: { code: string } }).error.code).toBe("csrf_failed");
      const wrong = await r.call(consoleReq(r.path, { method: "POST", cookie, csrf: "x".repeat(43), ...(body ? { body } : {}) }), kit);
      expect(wrong.status).toBe(403);
    }
  });
});
