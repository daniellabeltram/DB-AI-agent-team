# Agent knowledge

Each agent in `.claude/agents/` has its own folder here, and its `## Before you answer` section tells it to **read every file in its folder first and prefer it over memory**.

```
knowledge/<agent-name>/
  docs/       reference notes taken from official documentation; each note lists its source link(s) and read date
  examples/   2–3 small, correct worked examples of what good looks like (runnable ones are executed below)
              fixtures/ holds data the examples use (e.g. a real Open-Meteo response)
```

## Run every example

```bash
cd knowledge && npm install && npm run examples
```

`run-examples.mjs` runs every `*.mjs` with Node, every `*.py` with Python, and all `*.spec.mjs` Playwright tests (`playwright.config.mjs`: iPhone 13 and Pixel 7 profiles on Chromium, `--trace off`). The last run (2026-11-30) passed everything; see the commit message for the counts.

Dependencies are pinned in `package.json`: `suncalc@1.9.0`, `@playwright/test@1.63.0` (matches the browsers installed in our cloud sessions), `@axe-core/playwright@4.11.1` and `@electric-sql/pglite@0.5.16` (an in-memory Postgres in WASM, published 2026-11-09, used only by `supabase-auth-engineer/examples/02-profiles-rls.mjs`; the other two Supabase examples use plain Node and need no dependency). The Python validator needs PyYAML.

## What's where

| Agent | docs (sources) | examples |
|---|---|---|
| `api-integration-open-meteo` | Open-Meteo forecast API, weather codes, terms and limits, SunCalc sun angles | Best light + weather from a **real** Miami Beach response; weather-reschedule check; request building and the 16-day horizon |
| `payments-stripe-expert` | Stripe Payment Links, URL parameters, after payment, refunds, keys and PCI | Deposit math in cents; Payment Link URL after the form submit; reschedule eligibility (48 h, once, weather) |
| `mobile-pwa-expert` | MDN and web.dev installability, install prompt, service worker; Capacitor and App Review 4.2 | Manifest check; service worker routing; Android/iOS install UI |
| `agent-console-engineer` | Claude streaming, models and current rules, tool use; GitHub contents and Git Data APIs | Agent list from the real `.claude/agents`; SSE accumulator on the docs' stream; atomic approve commit with stale detection |
| `security-expert` | OWASP LLM Top 10, OWASP session/CSRF/password/logging, GitHub fine-grained token, Stripe security, protecting client contact info | Path policy fuzzing; scrypt + `__Host-` session cookie; contact-info protection (logs, Stripe hand-off, prompts) |
| `netlify-engineer` | Functions limits and config, Forms and notifications, env and secrets, Blobs, headers | `netlify.toml` lint; a modern function run locally; Forms blueprint check |
| `ui-designer-apple-liquid-glass` (Sable) | HIG Materials/Liquid Glass, Color and Typography, MDN `backdrop-filter` and `prefers-reduced-transparency`, HIG payment summaries | Tokens; contrast check incl. glass over worst-case photos; price summary card |
| `ux-designer-apple-hig` (Wren) | HIG Entering data, Pickers, Accessibility + WCAG 2.2, price/deposit clarity | Booking flow with deposit; review-and-deposit step (axe-tested); reschedule request flow |
| `qa-engineer` | Playwright emulation, mocking, accessibility, service workers | Deposit hand-off spec; axe spec (and proof it catches problems); offline draft spec |
| `frontend-engineer` | Vite env, Netlify Forms from JS, Stripe hand-off, `<input type="date">` | Wizard submit-then-pay; date bounds in Florida time; price summary rendering |
| `photography-domain-expert` | NOAA/NWS seasons, golden hour and light, weather codes for clients, intake and pricing | Weather-move decisions on real data; price and policy wording; location and light advice |
| `software-architect` | Netlify constraints, Stripe Payment Links architecture, Open-Meteo live contract | ADR-007; forecast contract check on real data; booking + deposit sequence |
| `orchestrator` | Claude Code subagents for orchestration; routing and decisions | Plan for the deposit feature (parallel waves); routing a handoff; final report |
| `meta-agent` | Subagent and skill formats; team conventions; orchestration facts | Annotated agent file; annotated skill file; team validator |
| `supabase-auth-engineer` (Jana, **planned, D-009, not built**) | Supabase Auth and API keys; supabase-js auth API and what `getClaims` checks; JWT signing keys, JWKS and claims; RLS, the profiles table and role escalation; Google sign-in; PKCE, redirect URLs, email, SMTP, rate limits, MFA and sessions | Verify an access token offline (ES256, JWKS mock, 16 rejection cases); the profiles SQL in an embedded Postgres with negative controls; PKCE, exact redirects, safe `next` and the super_admin gate table |

## Findings these examples surfaced (already fed back into skills and docs)

1. Open-Meteo returns **visibility in meters** (not km; **feet** when `precipitation_unit=inch`, so read `hourly_units.visibility`) and wind as `mp/h`; it **snaps coordinates** to its grid.
2. Thunderstorm codes include **97** (heavy thunderstorm). Our storm cap now uses 95/96/97/99.
3. With the only submit button disabled offline, **Enter can't submit**: the offline draft needs its own "Save my request and send it later" button.
4. Stripe Payment Links **can't prefill the event's hours**: the client re-picks the quantity on Stripe's page.
5. A fully overcast window (100% low cloud) still scores **85 "Great"**: a tuning proposal for the domain expert (owner default for v1: no cap). Also open: the +5 mid/high cloud bonus can never change the light score as written (see the `shoot-day-scoring` skill).
6. Node's `crypto.scrypt` needs `maxmem` raised to use OWASP's N=2^17 parameters.
7. Dec 21, 2026 is a **Monday**: format dates with `Intl`, never by hand.
