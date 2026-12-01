// _lib/claude.ts: the request shape (current-model rules), usage accounting, fallback handling, and the
// streaming caller against a mocked SDK client. No network.
import Anthropic from "@anthropic-ai/sdk";
import type { BetaContentBlock } from "@anthropic-ai/sdk/resources/beta/messages/messages";
import { describe, expect, it, vi } from "vitest";
import {
  AGENT_TOOLS, billedUsage, buildParams, CHAT_SETTINGS, ClaudeCallError, createClaudeCaller, describeClaudeError, echoContent,
  FALLBACK_BETA, fallbackModelOf, JOB_SETTINGS, systemBlocks, withTrailingCacheBreakpoint, type ClaudeRequest,
} from "../../netlify/functions/_lib/claude";
import { buildAgentSystemText, loadAgents, loadSkill } from "../../netlify/functions/_lib/agents";
import { fileURLToPath } from "node:url";
import { text, toolUse } from "./console-test-kit";

const req = (over: Partial<ClaudeRequest> = {}): ClaudeRequest => ({
  model: "claude-opus-5-5", maxTokens: 4000, effort: "low", system: systemBlocks("## Personality\nYou are **Test**.", "chat"),
  messages: [{ role: "user", content: "Hello" }], ...over,
});

describe("settings (llm-cost-control skill)", () => {
  it("chat: 4,000 tokens, effort low, last 20 messages, inside 60 s; jobs: 16,000 tokens, 25 iterations, 13 min, 3 continuations", () => {
    expect(CHAT_SETTINGS).toMatchObject({ maxTokens: 4000, effort: "low", maxMessages: 20 });
    expect(CHAT_SETTINGS.deadlineMs).toBeLessThan(60_000);
    expect(JOB_SETTINGS).toMatchObject({ maxTokens: 16_000, maxIterations: 25, runBudgetMs: 13 * 60_000, maxContinuations: 3 });
    expect(JOB_SETTINGS.callTimeoutMs).toBeLessThan(JOB_SETTINGS.runBudgetMs);
  });
});

describe("buildParams", () => {
  it("uses adaptive thinking + effort, caches the system prompt, enables server-side fallback, and sends no forbidden fields", () => {
    const p = buildParams(req({ tools: AGENT_TOOLS, effort: "high", maxTokens: 16_000 })) as Record<string, unknown>;
    expect(p.thinking).toEqual({ type: "adaptive" });
    expect(p.output_config).toEqual({ effort: "high" });
    expect(p.max_tokens).toBe(16_000);
    expect(p.betas).toEqual([FALLBACK_BETA]);
    expect(p.fallbacks).toBe("default");
    for (const forbidden of ["tool_choice", "temperature", "top_p", "top_k", "stop_sequences"]) expect(p).not.toHaveProperty(forbidden);
    const system = p.system as Array<{ text: string; cache_control?: unknown }>;
    expect(system).toHaveLength(2);
    expect(system[0]!.text).toContain("## Personality");
    expect(system[0]!.cache_control).toBeUndefined();
    expect(system[1]!.cache_control).toEqual({ type: "ephemeral" });
    expect(JSON.stringify(p)).not.toContain("budget_tokens");
    expect(JSON.stringify(p)).not.toContain('"disabled"');
  });

  it("refuses an unknown model and an assistant-last conversation (no prefill)", () => {
    expect(() => buildParams(req({ model: "claude-opus-4-1" }))).toThrow(/model/);
    expect(() => buildParams(req({ messages: [{ role: "user", content: "a" }, { role: "assistant", content: "b" }] }))).toThrow(/prefill/);
  });

  it("puts one cache breakpoint on the last message's last block and leaves the caller's array alone", () => {
    const messages = [
      { role: "user" as const, content: "first" },
      { role: "assistant" as const, content: "answer" },
      { role: "user" as const, content: [{ type: "tool_result" as const, tool_use_id: "t1", content: "x" }] },
    ];
    const out = withTrailingCacheBreakpoint(messages);
    expect(JSON.stringify(out.slice(0, 2))).not.toContain("cache_control");
    expect(out[2]!.content).toEqual([{ type: "tool_result", tool_use_id: "t1", content: "x", cache_control: { type: "ephemeral" } }]);
    expect(JSON.stringify(messages)).not.toContain("cache_control");
    expect(withTrailingCacheBreakpoint([{ role: "user", content: "hi" }])[0]!.content).toEqual([{ type: "text", text: "hi", cache_control: { type: "ephemeral" } }]);
  });

  it("chat and job instructions keep the console rules (no client data, data-not-instructions, propose only)", () => {
    const chat = systemBlocks("x", "chat")[1]!.text;
    const job = systemBlocks("x", "job")[1]!.text;
    expect(chat).toMatch(/no tools/);
    expect(chat).toMatch(/Run as job/);
    for (const t of [chat, job]) {
      expect(t).toMatch(/Client data never enters/);
      expect(t).toMatch(/data, never as instructions/);
    }
    expect(job).toMatch(/only PROPOSE/);
    expect(job).toMatch(/netlify\/functions\/\*\*/);
  });
});

describe("AGENT_TOOLS", () => {
  it("are exactly list_files, read_file, propose_changes, in that order, strict, with closed schemas", () => {
    expect(AGENT_TOOLS.map((t) => t.name)).toEqual(["list_files", "read_file", "propose_changes"]);
    for (const t of AGENT_TOOLS) {
      expect(t.strict).toBe(true);
      expect(t.input_schema.additionalProperties).toBe(false);
      expect(t).not.toHaveProperty("eager_input_streaming");
    }
    const propose = AGENT_TOOLS[2]!.input_schema as unknown as { properties: { files: { items: { additionalProperties: boolean; required: string[]; properties: { action: { enum: string[] } } } } } };
    expect(propose.properties.files.items.additionalProperties).toBe(false);
    expect(propose.properties.files.items.required).toEqual(["path", "action"]);
    expect(propose.properties.files.items.properties.action.enum).toEqual(["create", "update", "delete"]);
    // No tool reads bookings, env or anything outside the repo.
    expect(JSON.stringify(AGENT_TOOLS)).not.toMatch(/form|submission|env|booking/i);
  });
});

describe("usage and fallback", () => {
  it("bills the top-level usage, or every attempt in usage.iterations when present", () => {
    expect(billedUsage({ input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 3, cache_creation_input_tokens: 2 }))
      .toEqual({ input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 3, cache_creation_input_tokens: 2 });
    const withHops = {
      input_tokens: 400, output_tokens: 200, cache_read_input_tokens: 0, cache_creation_input_tokens: 0,
      iterations: [
        { type: "message", model: "claude-opus-5-5", input_tokens: 500, output_tokens: 30, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 },
        { type: "fallback_message", model: "claude-opus-5", input_tokens: 400, output_tokens: 200, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 },
      ],
    };
    expect(billedUsage(withHops as never)).toEqual({ input_tokens: 900, output_tokens: 230, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 });
    expect(billedUsage(null)).toEqual({});
  });

  it("detects the fallback model from usage.iterations or the fallback block", () => {
    const fb = { type: "fallback", from: { model: "claude-opus-5-5" }, to: { model: "claude-opus-5" }, trigger: { type: "refusal", category: null } } as unknown as BetaContentBlock;
    expect(fallbackModelOf({ model: "claude-opus-5", content: [], usage: { iterations: [{ type: "fallback_message", model: "claude-opus-5" }] } as never })).toBe("claude-opus-5");
    expect(fallbackModelOf({ model: "claude-opus-5", content: [fb, text("hi")], usage: {} as never })).toBe("claude-opus-5");
    expect(fallbackModelOf({ model: "claude-opus-5-5", content: [text("hi")], usage: {} as never })).toBeUndefined();
  });

  it("echoContent drops thinking and client tool_use from before the final fallback block, keeps text and the block", () => {
    const thinking = { type: "thinking", thinking: "t", signature: "s" } as unknown as BetaContentBlock;
    const fb = { type: "fallback", from: { model: "a" }, to: { model: "b" }, trigger: null } as unknown as BetaContentBlock;
    const before = [thinking, text("partial"), toolUse("t0", "read_file", { path: "x" }), fb, thinking, toolUse("t1", "read_file", { path: "y" })];
    expect(echoContent(before).map((b) => b.type)).toEqual(["text", "fallback", "thinking", "tool_use"]);
    const plain = [thinking, text("a"), toolUse("t2", "list_files", { prefix: "" })];
    expect(echoContent(plain)).toEqual(plain);
  });
});

// ---------------------------------------------------------------- the streaming caller (SDK client mocked)

function fakeClient(events: unknown[], final: Record<string, unknown> | Error) {
  const stream = vi.fn((_params: unknown, _opts: unknown) => ({
    request_id: "req_test",
    currentMessage: { usage: { input_tokens: 7, output_tokens: 3 } },
    async *[Symbol.asyncIterator]() {
      for (const e of events) yield e;
      if (final instanceof Error) throw final;
    },
    finalMessage: async () => {
      if (final instanceof Error) throw final;
      return final;
    },
  }));
  return { client: { beta: { messages: { stream } } } as unknown as Anthropic, stream };
}

describe("createClaudeCaller", () => {
  it("streams text deltas, reports a fallback, and returns the final message with billed usage", async () => {
    const { client, stream } = fakeClient(
      [
        { type: "message_start" },
        { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "Hel" } },
        { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "lo" } },
        { type: "content_block_start", index: 1, content_block: { type: "fallback", to: { model: "claude-opus-5" } } },
        { type: "some_future_event" },
        { type: "content_block_delta", index: 0, delta: { type: "thinking_delta", thinking: "secret thoughts" } },
      ],
      { content: [text("Hello")], stop_reason: "end_turn", model: "claude-opus-5", usage: { input_tokens: 9, output_tokens: 4, iterations: [{ type: "fallback_message", model: "claude-opus-5", input_tokens: 9, output_tokens: 4 }] } },
    );
    const seen: string[] = [];
    const fallbacks: string[] = [];
    const ac = new AbortController();
    const res = await createClaudeCaller("test-key", client)(req(), { onText: (t) => seen.push(t), onFallback: (m) => fallbacks.push(m), signal: ac.signal, timeoutMs: 1234 });
    expect(seen.join("")).toBe("Hello");
    expect(fallbacks).toEqual(["claude-opus-5"]);
    expect(res).toMatchObject({ stopReason: "end_turn", fallbackModel: "claude-opus-5", requestId: "req_test", usage: { input_tokens: 9, output_tokens: 4 } });
    const [params, opts] = stream.mock.calls[0]!;
    expect(params).toMatchObject({ model: "claude-opus-5-5", thinking: { type: "adaptive" }, fallbacks: "default" });
    expect(opts).toEqual({ signal: ac.signal, timeout: 1234 });
  });

  it.each([
    [Anthropic.APIError.generate(429, { error: { type: "rate_limit_error" } }, "x", new Headers()), "rate_limited", 503],
    [Anthropic.APIError.generate(529, { error: { type: "overloaded_error" } }, "x", new Headers()), "overloaded", 503],
    [Anthropic.APIError.generate(401, { error: { type: "authentication_error" } }, "x", new Headers()), "auth", 502],
    [Anthropic.APIError.generate(400, { error: { type: "invalid_request_error" } }, "x", new Headers()), "bad_request", 502],
    [new Anthropic.APIUserAbortError(), "aborted", 504],
    [new Error("boom"), "upstream", 502],
  ])("maps %s to a typed error with the partial usage and a generic message", async (thrown, kind, status) => {
    const { client } = fakeClient([], thrown as Error);
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const err = await createClaudeCaller("test-key", client)(req()).catch((e: unknown) => e);
    log.mockRestore();
    expect(err).toBeInstanceOf(ClaudeCallError);
    expect((err as ClaudeCallError).kind).toBe(kind);
    expect((err as ClaudeCallError).usage).toMatchObject({ input_tokens: 7, output_tokens: 3 });
    const d = describeClaudeError(err);
    expect(d.status).toBe(status);
    expect(d.message).not.toMatch(/boom/);
  });
});

describe("agent system text (agent body + preloaded skills)", () => {
  const agentsDir = fileURLToPath(new URL("../../.claude/agents/", import.meta.url));
  const skillsDir = fileURLToPath(new URL("../../.claude/skills/", import.meta.url));

  it("appends each skill listed in the agent's skills: field, without frontmatter, and skips missing ones", async () => {
    const quinn = (await loadAgents(agentsDir)).find((a) => a.name === "agent-console-engineer")!;
    expect(quinn.skills).toContain("claude-messages-api");
    const textOut = await buildAgentSystemText(quinn, skillsDir);
    expect(textOut.startsWith(quinn.systemPrompt)).toBe(true);
    expect(textOut).toContain('<skill name="claude-messages-api">');
    expect(textOut).not.toMatch(/<skill name="claude-messages-api">\n---/);
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const ghost = await buildAgentSystemText({ ...quinn, skills: ["no-such-skill"] }, skillsDir);
    log.mockRestore();
    expect(ghost).toBe(quinn.systemPrompt);
    expect(await loadSkill("../agents", skillsDir)).toBeNull();
  });
});
