---
name: llm-cost-control
description: Keeping PhotobookingTeam's Claude API and Netlify credit spend under control - daily token budget in Blobs, per-request caps, effort and model choice per agent, prompt caching, job limits, Anthropic Console spend limits and batching approvals on the Netlify Free plan. Use when setting models or effort, adding Claude calls, or reviewing cost.
user-invocable: false
---

# LLM cost and token-budget control (S24)

Owner: `agent-console-engineer`. Shared by `orchestrator` and `security-expert`.

## Guards in the Agent Console

| Guard | Default |
|---|---|
| Daily token budget | `CLAUDE_DAILY_TOKEN_BUDGET` (env). Blobs `budget/<yyyy-mm-dd>` adds `usage.input_tokens + usage.output_tokens` after every call. When spent → 429 "Daily AI budget reached" |
| Chat | `max_tokens` 4,000, `effort: "low"`, last 20 turns of history |
| Job turn | `max_tokens` 16,000, `effort` from the agent file (default `medium`) |
| Job loop | ≤ 25 tool iterations, ≤ 13 min per run, ≤ 3 continuations |
| Rate limits | chat 20/min, jobs 5/min, login 5/min per IP |
| Anthropic Console | A dedicated API key for this app, with a workspace **spend limit** |

## Choosing model and effort per agent

- **Opus (`claude-opus-5-5`, $4/$20 per MTok):** hard reasoning and costly mistakes: Conrad (orchestrator), Eero (architect), Bastian (security), Quinn (agent console), Penny (payments), Jana (Supabase Auth, planned D-009).
- **Sonnet (`claude-sonnet-5-5`, $2/$10):** everyday engineering and design: Mira, Sol, Kit, Sable, Wren, Tess, Piper, Dawn.
- **Haiku (`claude-haiku-5-5`, $0.10/$0.50):** small, well-defined jobs: Nell (Netlify config, with human review and lint as the safety net).
- The full rationale is in `docs/agent-brains.md`.
- Before moving an agent to a bigger model, try a higher `effort` on its current model. Measure the cost per **completed task**, not per request.

## Prompt caching

The system prompt (agent body plus preloaded skills) goes first with `cache_control: { type: "ephemeral" }`. Keep tools and system text stable within a conversation, and put dates and ids in the messages, not the system prompt. Check `usage.cache_read_input_tokens > 0` on repeat calls.

## Netlify Free plan credits (D-005)

Every Approve is a production build. The orchestrator **batches** related changes into one proposal. Avoid chatty polling (2–3 s while a job runs, then stop) and cache forecasts (15 min).

## Reporting

The console shows today's tokens used versus the budget. The orchestrator's final report includes the approximate token use for big jobs.
