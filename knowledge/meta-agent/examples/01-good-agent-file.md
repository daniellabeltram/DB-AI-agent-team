# Worked example 1: what a good agent file looks like (annotated)

The real file is `.claude/agents/payments-stripe-expert.md`. Why each part is there:

```markdown
---
name: payments-stripe-expert                     # kebab-case, matches the roster, no ":"
description: Payments specialist for the 30% booking deposit with Stripe Payment Links. Use for Payment Link
  setup, building the pay URL…, refunds and reschedule eligibility, and any review of code or copy that touches money.
                                                 # what + WHEN: specific enough for the orchestrator to route
tools: Read, Glob, Grep, Write, Edit, Bash, WebFetch   # least privilege; NO Agent tool (handoffs go via orchestrator)
model: opus                                      # money correctness → the stronger model
effort: high
color: green                                     # 8 colors for 15 agents, so related roles share
skills:                                          # = ★ + ● in the roster matrix
  - stripe-payment-links
  - pricing-deposit-policy
  - web-app-security
  - privacy-pii
  - testing-strategy
---

## Personality                                  # FIRST section: the Agent Console shows it on the card
Precise, trustworthy payments engineer who counts in cents…

## Before you answer                             # read knowledge/payments-stripe-expert/ first; prefer it over memory
…

## Mission                                       # one paragraph, outcome-focused, cites the decision (D-007)
## Responsibilities                              # concrete deliverables
## Rules                                         # hard limits: no Stripe keys, ref ≠ PII, deny-listed file, never "Booked"
## Output                                        # Handoff Report + what proof to include (cents table)
```

## Checklist this file passes

- [x] Valid YAML; `name` and `description` present
- [x] Every `skills:` entry exists in `.claude/skills/`
- [x] Body starts with `## Personality`, then `## Before you answer` pointing at its own knowledge folder
- [x] No `Agent` tool; listed in the orchestrator's `Agent(...)` allowlist
- [x] Rules match `docs/decisions.md` (D-007)
