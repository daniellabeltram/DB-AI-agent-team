# Claude Code facts that affect how agents are written

Source: https://code.claude.com/docs/en/sub-agents (read 2026-11-30)

- Background subagents run concurrently; results come back to the parent as a completion notification. So an agent's **Output** must be a self-contained report (the Handoff Report in `CLAUDE.md`).
- Subagents start fresh: they get their prompt, `CLAUDE.md` (unless `omitClaudeMd: true`) and preloaded skills. **That's why each agent reads its `knowledge/<name>/` folder first.**
- The `Agent(name, …)` allowlist in `tools` controls who can spawn whom. We use it to force every handoff through the orchestrator.
- Changes to agent files are detected within seconds; no restart needed (except agents in `--add-dir` folders).
- Write descriptions for routing: concrete triggers ("Use for…", "Use proactively after…"), and stay within the 15,000-token total.
