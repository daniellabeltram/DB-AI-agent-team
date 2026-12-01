# Our team conventions (on top of the official formats)

Sources: https://code.claude.com/docs/en/sub-agents · https://code.claude.com/docs/en/skills · repo `docs/expert-roster.md`, `CLAUDE.md`, `docs/04-agent-console-and-security.md` §1

1. **Body order:** `## Personality` (first; the Agent Console card shows it) → `## Before you answer` → `## Mission` → `## Responsibilities` → `## Rules` → `## Output`.
2. **`## Before you answer`** tells the agent to read **every file in `knowledge/<agent-name>/`** (`docs/` and `examples/`) first and to **prefer it over memory**. When the knowledge disagrees with `docs/decisions.md`, the decision wins, and the agent reports the conflict.
3. **Knowledge folders:** `knowledge/<agent-name>/docs/`: reference notes taken from official documentation, **each with its source link(s) and read date**. `knowledge/<agent-name>/examples/`: **2–3** small, correct worked examples; runnable ones are executed by `knowledge/run-examples.mjs`. Fixtures go in `examples/fixtures/`.
4. **Skills wiring:** `skills:` = the agent's ★ and ● skills in the roster matrix (§2.1). A script checks this (`examples/03-validate-team.py`).
5. **Only `orchestrator` has `Agent(...)`.** Every specialist must appear in its allowlist.
6. **Never** `disable-model-invocation: true` on team skills. Use `user-invocable: false`.
7. **Don't reuse built-in skill names** (e.g. `claude-api`, `simplify`, `run`, `init`, `code-review`).
8. **Facts change:** when a skill and a knowledge note disagree, fix both in the same proposal, and cite the source.
9. **Unreachable sources:** if an official page can't be fetched, say so in the note (`*Unverified: <url> not reachable from this session*`) and mark every fact taken from a secondary source (search summary, memory) as Unverified. Never invent a limit, price or API. Notes about a planned feature are labelled "Planned (D-xxx, not built)".
10. **Console parser limits:** frontmatter values on one line; agent file ≤ 64 KB; each SKILL.md ≤ 64 KB; one agent's skills ≤ 160 KB together (`netlify/functions/_lib/agents.ts`).
