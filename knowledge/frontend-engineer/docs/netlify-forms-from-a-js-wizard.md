# Netlify Forms from a JavaScript wizard

Sources (read 2026-11-30): https://docs.netlify.com/manage/forms/setup/ · https://docs.netlify.com/manage/forms/spam-filters/ · https://docs.netlify.com/resources/troubleshooting/troubleshooting-faq/

- Netlify detects forms in **static HTML at deploy time**. A JS-rendered wizard needs a **hidden blueprint** `<form name="booking" data-netlify="true" netlify-honeypot="bot-field" hidden>` in `index.html` that lists **every** field. Fields missing from it are dropped.
- Submit with AJAX (pattern from the setup docs):

```js
fetch("/", {
  method: "POST",
  headers: { "Content-Type": "application/x-www-form-urlencoded" },
  body: new URLSearchParams(formData).toString(),
});
```

- Include `form-name=booking` and the **honeypot field left empty** (`bot-field=`). If the honeypot is missing or filled, Netlify **silently rejects** the submission.
- Request limit **8 MB**; no uploads in our forms.
- Renaming a field hides older values for it in the UI (the API still has them). Treat names as a contract with `netlify-engineer`.

## Sequence on the review step (D-002 + D-007)

1. Validate (shared Zod schema).
2. `POST /`. If it fails: "We couldn't send your request. Nothing was charged." Keep all inputs.
3. If OK: save `lastBookingRef` (no PII) to `sessionStorage`, then `location.assign(paymentLinkUrl(...))`.
4. Offline: Pay is disabled; show a **"Save my request and send it later"** button that stores the draft.

Implemented and run in `examples/01-wizard-submit-then-pay.mjs`. The same flow is tested in a real browser in `knowledge/qa-engineer/examples/01-booking-deposit.spec.mjs` and `03-offline-draft.spec.mjs`.
