---
name: claude-messages-api
description: How the Agent Console calls the Claude Messages API from Netlify Functions - TypeScript SDK, model IDs and aliases, streaming chat, client tool use with strict schemas, adaptive thinking and effort, refusal handling and server-side fallbacks, prompt caching and usage accounting. Use when writing or reviewing any Claude API call in the console.
user-invocable: false
---

# Claude Messages API for the Agent Console (S12)

Owner: `agent-console-engineer`. Shared by `meta-agent`, `security-expert` and `qa-engineer`.

Sources: https://platform.claude.com/docs/en/build-with-claude/streaming · https://platform.claude.com/docs/en/agents-and-tools/tool-use/overview · `docs/04-agent-console-and-security.md` §1–3. Models change: confirm with `GET /v1/models` when building.

## SDK and key

`npm i @anthropic-ai/sdk`; `const client = new Anthropic()` reads `ANTHROPIC_API_KEY` from `process.env` **inside functions only**. Never in the browser.

## Model mapping (agent `model:` → API ID)

| Frontmatter | API model | $/MTok in/out |
|---|---|---|
| `opus` | `claude-opus-5-5` | 4 / 20 |
| `sonnet` | `claude-sonnet-5-5` | 2 / 10 |
| `haiku` | `claude-haiku-5-5` | 0.10 / 0.50 |
| full ID | accepted only if it equals one of the three IDs above | — |

**Only `opus`, `sonnet` and `haiku` map** (`MODEL_IDS` in `netlify/functions/_lib/agents.ts`). The console **rejects `inherit`, `fable` and a missing `model:`**, even though Claude Code accepts them.

## Current-model rules (don't use old patterns)

- **Thinking:** `thinking: { type: "adaptive" }` or omit it. On Opus 5.5, `{type:"disabled"}` and `budget_tokens` return **400**. Control depth with `output_config: { effort: "low"|"medium"|"high"|"xhigh"|"max" }`. Opus 5.5 defaults to `medium`, so set it explicitly.
- **Forced tool choice** (`tool_choice` `any` or `tool`) returns **400** on Opus 5.5, Sonnet 5.5 and Fable 5.2. Use `auto` + `strict: true` on the tool + a system-prompt instruction.
- **No assistant prefill.**
- No `temperature`/`top_p`/`top_k`.
- **Refusals:** check `stop_reason === "refusal"` before using content or running tools. Enable server-side fallbacks for Opus 5.5 / Sonnet 5.5 via `client.beta.messages…` with beta `server-side-fallback-2026-07-01` and `fallbacks: "default"`, and tell the user when a fallback model answered. **Haiku 5.5 has no server-side fallback**: a Haiku refusal stays a refusal (no 400), so the refusal path must still run no tools.

## Streaming chat (sync function, must finish in 60 s)

```ts
const stream = client.messages.stream({
  model, max_tokens: 4000, output_config: { effort: "low" },
  system: [{ type: "text", text: agent.systemPrompt, cache_control: { type: "ephemeral" } }],
  messages,
});
for await (const ev of stream) {
  if (ev.type === "content_block_delta" && ev.delta.type === "text_delta") send("text", ev.delta.text);
}
const final = await stream.finalMessage(); // stop_reason, usage
```

Use the SDK helpers and typed errors (`Anthropic.RateLimitError` etc.). Don't wrap events in your own Promise.

## Tool use (jobs)

- Client tools: `list_files`, `read_file`, `propose_changes` (schemas in docs 04 §3), each with `strict: true` and `additionalProperties: false`.
- Loop: while `stop_reason === "tool_use"`, run **all** `tool_use` blocks and return **all** `tool_result` blocks in **one** user message. Use `is_error: true` for failures.
- If streaming with `eager_input_streaming: true`: validate each parsed input against its schema yourself, and don't run tools when `stop_reason` is `max_tokens` or `refusal`.
- Treat tool inputs as **untrusted**. The server re-checks paths (the `llm-agent-security` skill).
- Append the full `response.content` (not only the text) back to `messages`.

## Caching and usage

- System prompt first with `cache_control`; keep the tool list fixed and in a stable order. Check `usage.cache_read_input_tokens`.
- After each call, add input + output + cache read + cache creation tokens to the daily budget (the `llm-cost-control` skill; S-6). When a server-side fallback ran, **sum `usage.iterations`** (every attempt is billed; the top-level `usage` covers only the serving attempt), as `billedUsage()` does in `netlify/functions/_lib/claude.ts`.

## Errors

429/529/5xx → retry with backoff (the SDK retries twice by default); 400 → bug, log the request id; never return the raw upstream body to the browser.
