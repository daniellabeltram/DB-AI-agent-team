# Worked example 2: routing a handoff and resolving a conflict

## Incoming report (from `frontend-engineer`)

```
## Handoff Report: frontend-engineer
Task: Review & deposit step
Status: partial
Changed files: src/pages/book.ts – review step; src/lib/price.ts – cents helpers
Decisions and assumptions: Event hours sent as field "hours"
Verification: unit tests 12/12; axe not run
Needs from others (for the orchestrator to route):
- netlify-engineer – add "hours" to the blueprint form – otherwise Netlify drops it
- qa-engineer – axe + Playwright on the new step
Open questions for the owner: none
```

## What the orchestrator does

1. **Checks for conflicts:** the architect's field list (Wave 1) names it **`event_hours`**, not `hours`. Field names are a contract (renaming hides data in the Forms UI).
2. **Resolves it:** the contract wins. Send `frontend-engineer` a one-line follow-up: "Rename `hours` → `event_hours` (architect's field list, pasted below)."
3. **Routes the needs in parallel** (one message, two Agent calls), each with the context pasted in:
   - `netlify-engineer`: "Add `event_hours` to the `booking` blueprint in `index.html`. Full field list: … Run the blueprint check."
   - `qa-engineer`: "Run axe and the deposit Playwright specs against the review step at `src/pages/book.ts`; prices must match D-007 (table pasted)."
4. **Doesn't** let `frontend-engineer` call `netlify-engineer` directly (it can't: no `Agent` tool).

## Why

- Subagents only know what you give them; paste the contract, don't just refer to it.
- Parallel where independent (Netlify blueprint ‖ QA), sequential where dependent (rename before QA's final run).
