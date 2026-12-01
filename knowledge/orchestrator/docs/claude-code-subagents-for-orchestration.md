# Running the team with Claude Code subagents

Source: https://code.claude.com/docs/en/sub-agents (read 2026-11-30)

## Facts that shape how you orchestrate

- **Spawning:** a subagent can spawn subagents of its own, **up to three layers below the main conversation**. At the limit, Claude Code withholds the `Agent` tool (forks keep it, but it errors). The env var `CLAUDE_CODE_MAX_SUBAGENT_SPAWN_DEPTH` changes the limit.
- **Team builds need the orchestrator as the main thread** (`claude --agent orchestrator`); invoked as a subagent it may have no `Agent` tool. Observed 2026-11-30: the orchestrator ran as a subagent and its tool list had no `Agent` tool, so it couldn't dispatch the team (source: `docs/plans/v1-build-plan.md` §6). If you have no `Agent` tool, say so in your report and stop; the owner or a main session dispatches the prompts instead.
- **Restricting who can be spawned:** `tools: Agent(worker, researcher), Read, Bash` is an **allowlist**. Only those subagents can be spawned. **Ours:** only `orchestrator` has `Agent(...)`, listing the 14 specialists, so every handoff goes through you.
- **Running as the main thread:** `claude --agent orchestrator` (or `agent` in `.claude/settings.json`) makes the main session take on the agent's tools and model. A custom agent's prompt **replaces** Claude Code's default system prompt.
- **Parallel and background:** background subagents run **concurrently**. Their results arrive as a **completion notification in a later turn**, and you wait for it before reporting results. Permission prompts from a background subagent surface in the main session, naming the subagent. → **Launch independent experts in the same message**, then merge their reports when the notifications arrive.
- **Skills:** each agent's `skills:` list injects the **full content** of those skills at startup (max 32). It doesn't limit which skills the agent can use later through the Skill tool.
- **Name conflicts:** priority is managed settings > the `--agents` flag > `.claude/agents/` (project) > `~/.claude/agents/` > plugins.
- **Editing agents:** changes on disk are picked up within seconds; no restart needed.
- **Routing quality:** descriptions decide delegation. "Use proactively" encourages it. The combined descriptions must stay within the **15,000-token** description budget.

## Consequences for your plans

1. Subagents see **only** what you pass in the prompt, plus `CLAUDE.md` and their preloaded skills (and their own `knowledge/<name>/` folder, which they read first). Paste file paths, contracts and decisions explicitly.
2. Parallelize discovery and verification, and serialize edits to the same file.
3. Keep depth shallow: you → specialist. Specialists have no `Agent` tool.
