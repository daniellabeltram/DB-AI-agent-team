# Claude models and current API rules (for the Agent Console)

Sources: Claude API reference skill bundled with Claude Code (model table cached 2026-11-03) · https://platform.claude.com/docs/en/build-with-claude/streaming · https://code.claude.com/docs/en/sub-agents (model aliases in agent files). Re-check `GET /v1/models` when building, because models change.

## Agent file `model:` → API model ID

| Agent `model:` | API ID | $ per million tokens, input / output | Notes |
|---|---|---|---|
| `opus` | `claude-opus-5-5` | 4 / 20 | Thinking can't be disabled; effort default **medium**. Server-side fallback available |
| `sonnet` | `claude-sonnet-5-5` | 2 / 10 | Most specialists. Server-side fallback available |
| `haiku` | `claude-haiku-5-5` | 0.10 / 0.50 | Cheap helpers. **No server-side fallback**: a Haiku refusal stays a refusal |

**Only `opus`, `sonnet` and `haiku` map to API IDs** (as built: `MODEL_IDS` in `netlify/functions/_lib/agents.ts`). Claude Code itself also accepts `fable`, a full model ID or `inherit`, but the console **rejects `inherit` and `fable`** (and a missing `model:`) with "model is not allowed". A full ID is accepted only if it equals one of the three IDs above. Claude Code agent files must therefore use `opus`, `sonnet` or `haiku` to show up in the console (`examples/01-list-agents.mjs`).

## Rules that changed recently (don't use old patterns)

- **Thinking:** `thinking: { type: "adaptive" }` or omit it. On Opus 5.5, `{ type: "disabled" }` and `budget_tokens` return **400**. Control depth with `output_config: { effort: "low" | "medium" | "high" | "xhigh" | "max" }`.
- **Forced tool choice** (`tool_choice: { type: "any" }` or `{ type: "tool", ... }`) returns **400** on Opus 5.5, Sonnet 5.5 and Fable 5.2. Use `tool_choice: auto`, `strict: true` on the tool, and an instruction in the system prompt. (The streaming docs' tool example still shows `tool_choice: any` on `claude-opus-5`, an older model; don't copy that for 5.5.)
- **No assistant prefill.** No `temperature`, `top_p` or `top_k`.
- **Refusals:** check `stop_reason === "refusal"` before using content or running tools. For Opus 5.5 / Sonnet 5.5, enable server-side fallbacks (beta `server-side-fallback-2026-07-01`, `fallbacks: "default"`) and tell the user when a fallback model answered.
- **Budget with a fallback:** when a server-side fallback ran, the top-level `usage` covers only the serving attempt. `usage.iterations` is the per-attempt billing record, so **sum `usage.iterations`** (input + output + cache read + cache creation) for the daily budget, and use the top-level `usage` only when `iterations` is absent. Source: `billedUsage()` in `netlify/functions/_lib/claude.ts`. **Haiku 5.5 has no server-side fallback**: with `fallbacks: "default"` it neither errors nor falls back, so the refusal path (no tools run) must cover it.
- **Prompt caching:** put the agent's system prompt first with `cache_control: { type: "ephemeral" }`; keep tools stable; check `usage.cache_read_input_tokens`.

## Defaults for the console

| Call | Model | `max_tokens` | Effort |
|---|---|---|---|
| Chat turn (≤ 60 s) | the agent's model | 4,000 | `low` |
| Job turn (background, ≤ 15 min) | the agent's model | 16,000 (streamed + `finalMessage()`) | the agent's `effort` or `medium` |
