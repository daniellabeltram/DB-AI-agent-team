---
name: agent-skill-authoring
description: Rules for writing and improving the team's Claude Code subagents (.claude/agents/*.md) and project skills (.claude/skills/<name>/SKILL.md), including the frontmatter fields, the Personality convention the Agent Console reads, and skill wiring. Use when creating, editing, reviewing or debugging an agent or skill file.
user-invocable: false
---

# Agent and skill authoring (S2)

Owner: `meta-agent`. Shared by `orchestrator` and `agent-console-engineer` (the console parses these files).

Sources: https://code.claude.com/docs/en/sub-agents and https://code.claude.com/docs/en/skills

## Subagent files: `.claude/agents/<name>.md`

Markdown with YAML frontmatter. Fields we use:

| Field | Required | Our rule |
|---|---|---|
| `name` | ✓ | kebab-case, matches the roster, no `:` |
| `description` | ✓ | What the agent does and **when to use it**. Specific enough to route. Add "Use proactively" only for reviewers (security, QA) |
| `tools` | — | Least privilege. **Only `orchestrator` gets `Agent(...)`**, so every handoff goes through it |
| `model` | — | `opus`, `sonnet`, `haiku`, `fable`, a full ID, or `inherit` |
| `effort` | — | `low`…`max`; use `high` for opus planners and reviewers |
| `color` | — | One of `red`, `blue`, `green`, `yellow`, `purple`, `orange`, `pink`, `cyan`. There are 15 agents and 8 colors, so related roles share one; the console shows it |
| `skills` | — | List skill **directory names**. Their full content is preloaded at startup (max 32). Missing skills are skipped with a debug warning, so check spelling. Skills with `disable-model-invocation: true` can't be preloaded, so never set it on team skills |

Body conventions (the deployed Agent Console relies on them, see `docs/04-agent-console-and-security.md` §1):

1. It **must start with `## Personality`**: 1–3 sentences. The console shows this on the agent card.
2. Then `## Mission`, `## Responsibilities`, `## Rules`, `## Output`.
3. The body is the agent's system prompt. When an agent runs as the main session (`claude --agent <name>`), it replaces Claude Code's default system prompt, so it must be complete.
4. Don't add a custom `personality:` frontmatter key.

Claude Code picks up changes to agent files within seconds; no restart needed.

The deployed console reads these files with its own strict parser (`netlify/functions/_lib/agents.ts`): every frontmatter value (`description`, `tools`) is **on one line** (a wrapped line makes the file fail and the agent vanish from the console), `skills:` is an indented `- name` list, `model` is `opus`, `sonnet` or `haiku`, an agent file is ≤ 64 KB, one SKILL.md is ≤ 64 KB, and one agent's preloaded skills together are ≤ 160 KB (later skills are skipped silently). Keep new skills short, and avoid `: ` inside a `description` (it breaks YAML).

## Skill files: `.claude/skills/<skill-name>/SKILL.md`

| Field | Our rule |
|---|---|
| `name` | Same as the directory; lowercase-hyphenated. **Don't reuse built-in names** (e.g. `claude-api`, `simplify`, `run`, `init`, `code-review`) |
| `description` | Key use case first. `description` + `when_to_use` is truncated at 1,536 chars |
| `user-invocable` | `false` for team knowledge skills (they stay out of the `/` menu but can still be preloaded) |
| `disable-model-invocation` | Never `true` on a skill an agent preloads |

Keep `SKILL.md` under 500 lines. Put long references in files next to it and link them (progressive disclosure).

## Wiring rules

- An agent's `skills:` list = the skills it **owns (★)** + those it **uses regularly (●)** in `docs/expert-roster.md` §2.1. Skip ○ skills; the agent can still load them on demand through the Skill tool.
- When you add or rename a skill, update: the skill directory, every agent's `skills:` list, the roster matrix, and the table in `CLAUDE.md`.
- When you add an agent, also add it to the orchestrator's `Agent(...)` allow-list and routing table.

## Improvement loop

After a team run, read the Handoff Reports and look for repeated confusion, missing facts, wrong routing or overlong prompts. Propose small diffs to the agent and skill files. In the deployed console, `.claude/agents/**` changes need the owner's Approve like any other change.

## Validation checklist

- [ ] YAML parses; `name` and `description` present
- [ ] Every `skills:` entry exists as `.claude/skills/<entry>/SKILL.md`
- [ ] Body starts with `## Personality`
- [ ] Specialists have no `Agent` tool; the orchestrator lists every specialist
- [ ] Facts match `docs/decisions.md`
