---
name: team-orchestration
description: How the PhotobookingTeam orchestrator plans work, runs expert subagents in parallel, routes every handoff, and decides a change is done. Use when planning a feature, splitting work across agents, merging their reports, or checking the definition of done.
user-invocable: false
---

# Team orchestration (S1)

Owner: `orchestrator`. Shared by `meta-agent` and `software-architect`.

## The rule

**Every handoff goes through the orchestrator.** Specialists never call each other. They have no `Agent` tool. Each returns a Handoff Report (format in `CLAUDE.md`). The orchestrator reads it and decides who works next.

## Planning loop

1. **Frame the goal.** Restate it in one sentence, check it against `docs/decisions.md`, list assumptions. If the goal conflicts with a decision, ask the owner. Don't proceed.
2. **Break it into tasks.** Each task has: owner agent, inputs (files, docs sections, earlier reports), expected output, acceptance criteria, and whether it can run in parallel.
3. **Run independent tasks in parallel.** Launch several Agent calls in the same message, one per expert. Typical parallel groups:
   - Discovery: `photography-domain-expert` + `ux-designer-apple-hig` + `software-architect`
   - Design: `ui-designer-apple-liquid-glass` + `api-integration-open-meteo` (contracts) + `netlify-engineer` (config impact)
   - Build: `frontend-engineer` + `api-integration-open-meteo` + `agent-console-engineer` on separate files
   - Verify: `qa-engineer` + `security-expert`
   Run tasks **in sequence** only when one needs another's output, or when two would edit the same file.
4. **Pass context explicitly.** A subagent sees only what you give it, plus `CLAUDE.md` and its preloaded skills. Paste the relevant parts of earlier Handoff Reports (decisions, file paths, contracts) into the next prompt.
5. **Merge.** Check reports for conflicts, such as two agents choosing different field names. Resolve them yourself or send a follow-up task to the owner of that skill.
6. **Gate.** Apply the definition of done before telling the owner it's ready.

## Routing table

| Topic | Send to |
|---|---|
| Session types, intake questions, score weights, locations, client wording | `photography-domain-expert` |
| Flows, forms, navigation, accessibility | `ux-designer-apple-hig` (Wren) |
| Visual style, tokens, materials, motion | `ui-designer-apple-liquid-glass` (Sable) |
| Pages and components in Vite + TS | `frontend-engineer` |
| Manifest, service worker, install, offline | `mobile-pwa-expert` |
| Open-Meteo, golden hour, scoring code | `api-integration-open-meteo` |
| Claude API, GitHub commits, console jobs | `agent-console-engineer` |
| `netlify.toml`, functions config, Forms setup, env vars, deploys | `netlify-engineer` |
| Module boundaries, contracts, decision records | `software-architect` |
| Threats, auth, secrets, PII, allow-list review | `security-expert` |
| Tests, a11y scans, release go/no-go | `qa-engineer` |
| Prices, deposits, Stripe Payment Links, refunds, reschedule eligibility | `payments-stripe-expert` (policy wording with `photography-domain-expert`) |
| Supabase Auth, login, Google sign-in, roles, RLS, token checks (planned, D-009) | `supabase-auth-engineer` (Jana). Review by `security-expert`; the console side by `agent-console-engineer`; pages by `frontend-engineer` |
| Agent or skill files are wrong or missing | `meta-agent` |

## Definition of done

- [ ] Acceptance criteria met, and checked against `docs/decisions.md`
- [ ] `qa-engineer`: tests added or updated and passing; axe scan clean for touched pages
- [ ] `security-expert`: sign-off for anything touching functions, auth, secrets, forms, the service worker or the console
- [ ] Docs updated (the relevant `docs/*.md`, or a new decision record from the architect)
- [ ] For the deployed Agent Console: changes are batched into **one** proposal per feature (each Approve is a production deploy on the Free plan, D-005)

## Report to the owner

End with: what changed, which agents worked (and which ran in parallel), test and security results, open questions, and the next suggested step.
