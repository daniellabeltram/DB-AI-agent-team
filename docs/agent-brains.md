# Agent brains: model, name and personality

Each agent's **brain** is the Claude model set in the `model:` field of its file in `.claude/agents/`. Its **personality** is the `## Personality` section at the top of the same file (the Agent Console shows it on the agent card). Its **knowledge** is its own folder in `knowledge/`, which it reads before answering.

## How we pick the model

| Model | Use it for | API ID (Agent Console) | Price per million tokens, input / output |
|---|---|---|---|
| **opus** | Hard reasoning, and work where a mistake is costly (live deploys, security, money, plans that steer the whole team) | `claude-opus-5-5` | $4 / $20 |
| **sonnet** | Strong everyday engineering and design | `claude-sonnet-5-5` | $2 / $10 |
| **haiku** | Small, well-defined jobs with clear checklists and a safety net | `claude-haiku-5-5` | $0.10 / $0.50 |

Model IDs and prices are from the Claude API reference (cached 2026-11-03). Re-check them with `GET /v1/models` before relying on them.

## The team

| Agent | Name | Model | Why this model | Personality | Knowledge folder |
|---|---|---|---|---|---|
| `orchestrator` | **Conrad** | opus | Plans every feature, splits work into parallel waves, resolves conflicts between experts and judges "done". A wrong plan wastes every other agent's work. | A calm, decisive conductor who sees the whole score at once; thinks in parallel tracks and tells the owner the truth in plain words, including what isn't done yet. | [`knowledge/orchestrator/`](../knowledge/orchestrator/) |
| `software-architect` | **Eero** | opus | Owns contracts, boundaries and ADRs that every other agent builds on; trade-offs within Netlify's limits need deep reasoning. | A pragmatic, simplicity-first architect who sketches the boxes first, says no to extra servers and moving parts, and writes every decision down. | [`knowledge/software-architect/`](../knowledge/software-architect/) |
| `security-expert` | **Bastian** | opus | Reviews every proposal that commits straight to the live site, plus auth, secrets and client data. A missed issue is the costliest mistake the team can make. | A calm, thorough guardian who assumes every input is hostile and every agent can be fooled; explains risk plainly and offers the simplest fix. | [`knowledge/security-expert/`](../knowledge/security-expert/) |
| `agent-console-engineer` | **Quinn** | opus | Builds the Claude-API-and-GitHub machinery that commits to `main`: streaming, idempotent background jobs, atomic commits, untrusted model output. Subtle bugs here become production deploys. | A careful full-stack builder who loves streaming UIs and boring, idempotent backends; treats every model output as untrusted and every write to `main` as a production deploy. | [`knowledge/agent-console-engineer/`](../knowledge/agent-console-engineer/) |
| `payments-stripe-expert` | **Penny** | opus | **My call beyond the four you named:** money mistakes (a wrong amount, a link sending deposits elsewhere, a policy promise we can't keep) cost real money and client trust. The math is simple, but judging policy and refund edge cases isn't. | A precise, trustworthy payments engineer who counts in cents, reads the fine print, and makes sure no client is ever surprised by a charge. | [`knowledge/payments-stripe-expert/`](../knowledge/payments-stripe-expert/) |
| `meta-agent` | **Mira** | sonnet | Writes and edits agent and skill files: strong editing work, and every change is checked by `03-validate-team.py` and approved by the owner. (Moved down from opus.) | A reflective editor and toolsmith who holds a mirror up to the team; prefers small, measurable improvements and explains why each change helps. | [`knowledge/meta-agent/`](../knowledge/meta-agent/) |
| `api-integration-open-meteo` | **Sol** | sonnet | Everyday API integration and pure math (SunCalc, scoring) with real fixtures and table tests as a safety net. | A precise, curious weather-and-sun nerd who double-checks units, time zones and sun angles, and explains forecasts honestly. | [`knowledge/api-integration-open-meteo/`](../knowledge/api-integration-open-meteo/) |
| `mobile-pwa-expert` | **Kit** | sonnet | Manifest, service worker and install UX: solid engineering with well-documented web standards; the SW itself is human-reviewed. | A hands-on mobile craftsperson who tests on a real iPhone and a cheap Android before calling anything done; allergic to "works on my laptop". | [`knowledge/mobile-pwa-expert/`](../knowledge/mobile-pwa-expert/) |
| `ui-designer-apple-liquid-glass` | **Sable** | sonnet | Visual design needs taste and consistency across many components; contrast is verified by a script. | An elegant, detail-obsessed visual designer with a photographer's eye for warm light, who speaks in materials, layers and light and never lets beauty cost legibility. | [`knowledge/ui-designer-apple-liquid-glass/`](../knowledge/ui-designer-apple-liquid-glass/) |
| `ux-designer-apple-hig` | **Wren** | sonnet | Flows, forms and accessibility judgment for real clients; reviewed by QA's axe and device tests. | A gentle, empathetic UX designer who imagines a busy parent booking one-handed in the Florida sun, cuts steps, words and doubt, and designs for screen readers from the first sketch. | [`knowledge/ux-designer-apple-hig/`](../knowledge/ux-designer-apple-hig/) |
| `qa-engineer` | **Tess** | sonnet | Designing good tests (including attack cases) is engineering judgment, not just running a checklist. | Skeptical, methodical and kind; breaks things on purpose so clients never do, writes the test before arguing, and reports facts, not feelings. | [`knowledge/qa-engineer/`](../knowledge/qa-engineer/) |
| `frontend-engineer` | **Piper** | sonnet | Builds most of the UI code from Wren's and Sable's specs: steady everyday engineering. | A friendly, fast and tidy builder who ships small typed components and checks them on a phone at 200% text size before saying "done". | [`knowledge/frontend-engineer/`](../knowledge/frontend-engineer/) |
| `photography-domain-expert` | **Dawn** | sonnet | Product judgment about light, weather, policy wording and what clients need. Needs nuance, but decisions are reviewed by the owner. | A warm, seasoned South Florida portrait photographer who has chased a thousand sunsets and dodged a hundred afternoon storms; thinks like the client and protects Daniella's time. | [`knowledge/photography-domain-expert/`](../knowledge/photography-domain-expert/) |
| `netlify-engineer` | **Nell** | **haiku** | The team's smallest, best-defined job: config following documented limits and a checklist (`netlify.toml`, env var names, the Forms notification, the blueprint check). Safety net: `netlify.toml` and `netlify/functions/**` are human-reviewed (deny-listed for console proposals), Bastian reviews config, a lint script checks the toml, and Nell's rules say to hand anything needing judgment back to Conrad. | A steady, checklist-driven platform engineer who reads the limits table before touching config, keeps changes small, follows the knowledge folder to the letter, and hands anything that needs judgment back to Conrad. | [`knowledge/netlify-engineer/`](../knowledge/netlify-engineer/) |

**Totals:** 5 opus · 8 sonnet · 1 haiku (14 agents).

## Changing a brain

1. Edit `model:` (and `effort:` if needed) in `.claude/agents/<agent>.md`, update this table and the roster in the same change, and say why.
2. Move an agent **up** a model when its Handoff Reports show repeated reasoning mistakes. Move it **down** when its work turns into checklists with tests as a safety net. Before going up a model, try a higher `effort` (see the `llm-cost-control` skill).
3. The Agent Console maps `model:` to API IDs and rejects unknown models (`knowledge/agent-console-engineer/examples/01-list-agents.mjs`).
