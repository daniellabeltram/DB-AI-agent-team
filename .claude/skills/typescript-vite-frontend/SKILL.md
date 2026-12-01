---
name: typescript-vite-frontend
description: Conventions for building the PhotobookingTeam front end with Vite and strict TypeScript - project layout, small vanilla components, shared Zod schemas, safe env usage, and Netlify Forms submission from a JS wizard. Use when writing or reviewing any page, component or front-end build config.
user-invocable: false
---

# TypeScript + Vite front end (S4)

Owner: `frontend-engineer`. Shared by `software-architect`, `mobile-pwa-expert`, `agent-console-engineer`, `qa-engineer` and `supabase-auth-engineer`.

## Stack

- Vite, strict TypeScript (`"strict": true`, `noUncheckedIndexedAccess`), ES modules. Build output in `dist/`.
- No heavy framework by default: small typed components, native elements first (`<dialog>`, `<details>`, `<input type="date">`, `<form>`).
- Zod schemas from `src/lib/booking-schema.ts`, shared with tests.
- Markdown in the Agent Console is rendered with a sanitizer (e.g. DOMPurify). **Never** set `innerHTML` from model output or form data without sanitizing.

## Layout

```
index.html                 (contains hidden Netlify Forms blueprints)
src/main.ts                router + SW registration
src/pages/{home,book,planner,questionnaire,console}.ts
src/components/            Button, Field, SegmentedControl, Sheet, ScoreBadge, GoldenHourCard
src/lib/                   pure shared logic (no DOM)
src/styles/tokens.css      design tokens from Sable
```

## Booking submit (Netlify Forms, D-002)

```ts
const parsed = bookingSchema.safeParse(values);
if (!parsed.success) return showErrors(parsed.error);     // summary + aria-describedby
const body = new URLSearchParams({ "form-name": "booking", "bot-field": "", ...toStrings(parsed.data) });
const res = await fetch("/", { method: "POST",
  headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: body.toString() });
if (!res.ok) return showSubmitError();             // never send people to pay for an unsaved request
location.assign(paymentLinkUrl(pkg, { bookingRef, email })); // Stripe-hosted deposit (D-007)
```

- Every field you send **must** exist in the hidden blueprint form in `index.html`. Netlify drops unknown fields.
- Field names are a contract (renaming hides old data in the UI). Change them only with `netlify-engineer` and `photography-domain-expert`.

## Env and secrets

- Vite exposes `VITE_*` variables to the browser. **No secret ever goes in a `VITE_` variable.** The browser needs none: it only calls `/api/*` and `POST /`.

## Code rules

- Fetch through one typed `api.ts` client with timeouts and friendly errors.
- No layout shift while the forecast loads: reserve space and use skeletons.
- Keep the initial JS small (see the `mobile-performance` skill). Lazy-load `/console`.
- Every interactive element is keyboard-reachable and labelled (see the `accessibility-wcag22` skill).
- Use Sable's CSS tokens; don't hard-code colors or radii.

## Done when

Typecheck passes, unit tests pass, axe is clean on touched pages, and it works at 320 px width and 200% text size.
