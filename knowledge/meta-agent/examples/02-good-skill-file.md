# Worked example 2: what a good skill file looks like (annotated)

The real file is `.claude/skills/pricing-deposit-policy/SKILL.md`.

```markdown
---
name: pricing-deposit-policy                     # same as the directory; not a built-in name
description: Daniella Beltram Photography's price list (the eight sessions from her own site), the 20%
  non-refundable deposit math in whole cents, the balance due on the shoot day, the quote-request rule for
  School Plays, and the reschedule rules (one move with 48 hours notice, free weather move for outdoor
  shoots). Use when showing prices, computing deposits or balances, writing policy text, or
  deciding whether a deposit can be moved.       # key use case first, then "Use when…"; well under 1,536 chars
user-invocable: false                            # background knowledge: hidden from the / menu, still preloadable
---

# Pricing and deposit policy (S27)

Owner: `photography-domain-expert`. Shared by …    # matches the roster matrix row S27
Source of truth: `docs/decisions.md` **D-007**.  # cite the decision, don't restate it differently

## Price list (cents are the unit in code)       # concrete table, not prose
## Reschedule rules                              # decision table: situation → outcome
## Wording (client-facing)                       # ready-to-use text
```

## Why it's good

- **Short** (under 75 lines, far below the 500-line guidance) and **operational**: tables, formulas, exact wording.
- **One owner**, with sharers listed, matching the roster matrix.
- **Testable claims:** every amount is reproduced by `knowledge/payments-stripe-expert/examples/01-deposit-math.mjs`.
- **No `disable-model-invocation`**, so agents can preload it through `skills:`.
