# Netlify Forms and email notifications (bookings, D-002 / D-003)

Sources (read 2026-11-30): https://docs.netlify.com/manage/forms/setup/ · https://docs.netlify.com/manage/forms/notifications/ · https://docs.netlify.com/manage/forms/spam-filters/ · https://docs.netlify.com/manage/forms/troubleshooting-tips/ · https://docs.netlify.com/resources/troubleshooting/troubleshooting-faq/

## Setup

1. Netlify UI → **Forms → Enable form detection**, then redeploy.
2. A form is detected from **static HTML** with `data-netlify="true"` (or `netlify`). JavaScript-rendered forms need a **hidden blueprint** form with the same `name` and **every field**, or a hidden `form-name` input in the rendered form.
3. AJAX submission (from the docs):

```js
fetch("/", {
  method: "POST",
  headers: { "Content-Type": "application/x-www-form-urlencoded" },
  body: new URLSearchParams(formData).toString(),
});
```

The body must include `form-name=<form name>`.

## Spam

- **Honeypot:** `netlify-honeypot="bot-field"` on the `<form>`, plus a hidden `bot-field` input. With AJAX, include the honeypot field (left empty) in the POST body. A filled or missing honeypot means the submission is **silently rejected**.
- reCAPTCHA 2 is optional (we don't use it: WCAG and UX cost).

## Limits and gotchas

- One file per upload field; **8 MB** maximum request; uploads time out after 30 s. Uploads with PII need extra security (Netlify recommends Very Good Security). **We collect no uploads.**
- If you **rename a field**, older submissions no longer show it in the UI. The data is still available through the API (`listFormSubmissions`). Treat field names as a contract.
- Netlify Forms submissions are **free on credit-based plans** (including Free).

## Notifications (D-003)

- **Forms → Submission notifications → Add notification**: **email**, Slack or webhook, for a specific form or for all forms.
- Notifications go out for **verified** submissions (spam isn't included).
- The email subject can be customized in the UI or from the form markup (we send a hidden `subject` field such as "New booking PB-20261221-K7Q3 (Family)"; verify the markup option against the current docs when setting it up).

Blueprint check: `examples/03-forms-blueprint-check.mjs`.
