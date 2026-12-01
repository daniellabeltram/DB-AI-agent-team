# Claude Code subagent and skill file formats

Sources (read 2026-11-30): https://code.claude.com/docs/en/sub-agents · https://code.claude.com/docs/en/skills

## Subagents (`.claude/agents/<file>.md`, project scope)

Markdown with YAML frontmatter. Fields:

| Field | Required | Notes from the docs |
|---|---|---|
| `name` | ✓ | Unique, ≤ 256 characters, **no `:`**. The filename doesn't have to match |
| `description` | ✓ | When Claude should delegate. "Use proactively" encourages delegation. All descriptions share a 15,000-token budget |
| `tools` | — | Comma string or YAML list; inherits everything if omitted. `Agent(a, b)` is an allowlist of spawnable subagents |
| `disallowedTools` | — | Removes tools |
| `model` | — | `sonnet`, `opus`, `haiku`, `fable`, a full ID (e.g. `claude-opus-5-5`), or `inherit` |
| `permissionMode`, `maxTurns`, `autoCompactWindow`, `mcpServers`, `hooks`, `memory`, `background`, `omitClaudeMd`, `isolation`, `initialPrompt`, `experimental` | — | See the docs |
| `skills` | — | Preloads the **full content** of the listed skills at startup (first **32** names). Missing or disabled skills are skipped with a debug-log warning. **Skills with `disable-model-invocation: true` can't be preloaded** |
| `effort` | — | `low`…`max` (depends on model) |
| `color` | — | `red`, `blue`, `green`, `yellow`, `purple`, `orange`, `pink`, `cyan` |

Other facts: spawn depth up to 3 (but team builds need the orchestrator as the main thread, `claude --agent orchestrator`; invoked as a subagent it may have no `Agent` tool, seen 2026-11-30, `docs/plans/v1-build-plan.md` §6); changes on disk are picked up within seconds; project agents outrank user agents; `claude --agent <name>` runs an agent as the main thread (its prompt replaces the default system prompt).

## Skills (`.claude/skills/<skill-name>/SKILL.md`)

- YAML frontmatter + Markdown instructions. `name` defaults to the directory name (lowercase, hyphens). **`description` is recommended**; put the key use case first. `description` + `when_to_use` is truncated at **1,536 characters** in the listing.
- `user-invocable: false` hides a skill from the `/` menu (good for background knowledge); `disable-model-invocation: true` prevents auto-loading **and preloading**.
- Other fields: `allowed-tools`, `disallowed-tools`, `model`, `effort`, `context: fork` + `agent`, `paths`, `hooks`, `arguments`/`argument-hint`, `metadata`, `license`, `compatibility`.
- **Keep SKILL.md under 500 lines**; move long references into supporting files (progressive disclosure).
- Substitutions: `$ARGUMENTS`, `$0`, `${CLAUDE_SKILL_DIR}`, `${CLAUDE_PROJECT_DIR}`, `${CLAUDE_SESSION_ID}`, `${CLAUDE_EFFORT}`.
