# Worked example 1: plan for "Add the 30% deposit to booking" (D-007)

**Goal (one sentence):** after the booking form is saved in Netlify Forms, clients pay a 30% non-refundable deposit on a Stripe Payment Link and see a clear "Deposit received" page; no card data or Stripe key in our app.
**Checked against decisions:** D-002 ✓ (Forms stays the record), D-003 ✓ (no calendar), D-005 ✓ (no new paid feature), D-007 ✓.

## Wave 1: discovery and design (parallel, one message, 4 Agent calls)

| Agent | Task | Output |
|---|---|---|
| `photography-domain-expert` | Final price-list copy, policy sentence, "Deposit received" wording | Copy table |
| `payments-stripe-expert` | Five Payment Links spec + the owner's Dashboard checklist; `paymentLinkUrl()` and the cents helpers | Spec + helper code + tests |
| `ux-designer-apple-hig` (Wren) | Review & deposit step, offline state, deposit-received page | Flow + acceptance criteria |
| `software-architect` | ADR-007; where the links live (`src/content/payment-links.ts`, deny-listed); blueprint fields | ADR + field list |

## Wave 2: build (parallel; separate files)

| Agent | Files |
|---|---|
| `ui-designer-apple-liquid-glass` (Sable) | `src/styles/tokens.css`, price-card spec (gets Wren's flow + domain copy pasted in) |
| `frontend-engineer` | `src/pages/book.ts`, `src/pages/deposit-received.ts`, `src/lib/price.ts` (gets payments helpers, Wren's criteria, Sable's tokens) |
| `netlify-engineer` | Blueprint fields in `index.html`; the Forms email notification checklist |

## Wave 3: verify (parallel)

| Agent | Task |
|---|---|
| `qa-engineer` | Playwright: deposit hand-off, failure path, offline save, axe; unit tests for cents |
| `security-expert` | Review: no Stripe key, no PII in `client_reference_id`, URL not logged, deny-list entry present |

## Sequence constraints

- Wave 2 starts only after Wave 1's copy and field list are merged (frontend needs the exact field names).
- `src/content/payment-links.ts` and `index.html` blueprint changes are human-reviewed commits (deny-list / `netlify.toml` adjacent), not console proposals.

## Definition of done

QA GO · security APPROVE · `docs/decisions.md` unchanged (or new owner decisions recorded) · one proposal for the console (batched, Free plan).
