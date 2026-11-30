# Worked example 3: booking + deposit sequence (who talks to whom)

The whole client path, from choosing a date to the deposit, with **no server of ours handling money or card data**.

```mermaid
sequenceDiagram
  autonumber
  actor C as Client (PWA)
  participant F as /api/forecast (Netlify Function)
  participant OM as Open-Meteo
  participant NF as Netlify Forms (POST /)
  participant S as Stripe Payment Link (hosted)
  participant D as Daniella (email + dashboards)

  C->>F: GET /api/forecast?location=key-biscayne&date=2026-12-21
  F->>OM: /v1/forecast (timezone=America/New_York, hourly + daily)
  OM-->>F: JSON (units: mp/h, °F, visibility in m)
  F-->>C: {sun, hourly, score, confidence, attribution} (Cache-Control 15 min)
  C->>C: Review step: total, deposit 30%, balance, policy, terms checkbox
  C->>NF: POST / form-name=booking, bot-field="", booking_ref, package, cents…
  NF-->>C: 200 OK
  NF-)D: Email notification (verified submissions only)
  C->>S: navigate buy.stripe.com/…?client_reference_id=PB-…&prefilled_email=…
  S-->>C: card entry on Stripe's page (never ours)
  S-)D: Payment email + Dashboard entry (client_reference_id on the session)
  S-->>C: redirect /booking/deposit-received
  D-->>C: Email: date confirmed (or alternatives)
```

## Failure branches (designed, tested)

| Where | What happens | Test |
|---|---|---|
| Step 7 fails (offline / 500) | No redirect; "Nothing was charged"; offline → "Save my request and send it later" | `knowledge/qa-engineer/examples/01…`, `03…` |
| Step 3 fails | Function returns 502; the UI still shows golden-hour times from SunCalc | `knowledge/netlify-engineer/examples/02-forecast-function.mjs` |
| Client abandons at step 10 | Daniella has a request without a deposit and follows up by email (no auto-cancel in v1) | manual |
| Event quantity mismatch | Client chose different hours on Stripe; Daniella reconciles | manual (known gap, ADR-007) |

## Trust boundaries

- Browser ↔ our origin: CSP `connect-src 'self'`; the browser calls only `/api/*` and `POST /`.
- Function ↔ Open-Meteo: no client data sent, only coordinates and a date.
- Browser → Stripe: top-level navigation carrying only the booking ref and email.
- Client PII lives in Netlify Forms, Daniella's email and Stripe. **Never** in Blobs, logs or agent prompts.
