# Claude models and current API rules (for the Agent Console)

Sources: Claude API reference skill bundled with Claude Code (model table cached 2026-11-03) · https://platform.claude.com/docs/en/build-with-claude/streaming · https://code.claude.com/docs/en/sub-agents (model aliases in agent files). Re-check `GET /v1/models` when building, because models change.

## Agent file `model:` → API model ID

| Agent `model:` | API ID | $ per million tokens, input / output | Notes |
|---|---|---|---|
| `opus`, `inherit`, omitted | `claude-opus-5-5` | 4 / 20 | Default. Thinking can't be disabled; effort default **medium** |
| `sonnet` | `claude-sonnet-5-5` | 2 / 10 | Most specialists |
| `haiku` | `claude-haiku-5-5` | 0.10 / 0.50 | Cheap helpers |
| `fable` | `claude-fable-5-2` | 8 / 40 | Only if explicitly chosen |

Claude Code agent files accept `sonnet`, `opus`, `haiku`, `fable`, a full model ID, or `inherit`. The console allow-lists the IDs above and rejects anything else (`examples/01-list-agents.mjs`).

## Rules that changed recently (don't use old patterns)

- **Thinking:** `thinking: { type: "adaptive" }` or omit it. On Opus 5.5, `{ type: "disabled" }` and `budget_tokens` return **400**. Control depth with `output_config: { effort: "low" | "medium" | "high" | "xhigh" | "max" }`.
- **Forced tool choice** (`tool_choice: { type: "any" }` or `{ type: "tool", ... }`) returns **400** on Opus 5.5, Sonnet 5.5 and Fable 5.2. Use `tool_choice: auto`, `strict: true` on the tool, and an instruction in the system prompt. (The streaming docs' tool example still shows `tool_choice: any` on `claude-opus-5`, an older model; don't copy that for 5.5.)
- **No assistant prefill.** No `temperature`, `top_p` or `top_k`.
- **Refusals:** check `stop_reason === "refusal"` before using content or running tools. For Opus 5.5 / Sonnet 5.5, enable server-side fallbacks (beta `server-side-fallback-2026-07-01`, `fallbacks: "default"`) and tell the user when a fallback model answered.
- **Prompt caching:** put the agent's system prompt first with `cache_control: { type: "ephemeral" }`; keep tools stable; check `usage.cache_read_input_tokens`.

## Defaults for the console

| Call | Model | `max_tokens` | Effort |
|---|---|---|---|
| Chat turn (≤ 60 s) | the agent's model | 4,000 | `low` |
| Job turn (background, ≤ 15 min) | the agent's model | 16,000 (streamed + `finalMessage()`) | the agent's `effort` or `medium` |
