# Custom headers on Netlify

Source: https://docs.netlify.com/manage/routing/headers/ (read via `.md`, 2026-11-30) · https://docs.netlify.com/build/configure-builds/file-based-configuration/

- Two ways: a plain-text **`_headers`** file in the **publish directory**, or **`[[headers]]`** tables in `netlify.toml`.

```toml
[[headers]]
  for = "/*"
  [headers.values]
    X-Frame-Options = "DENY"
```

- Paths: `*` wildcards anywhere in a segment; `:placeholders` only at the start of a segment; you can't mix both in one segment.
- Multi-value headers: repeat the line in `_headers`, or use a multi-line string in TOML.
- ⚠️ **"Custom headers apply only to files Netlify serves from our own backing store."** Proxied content and URLs handled by a **function or edge function** don't get them; **the function must return its own headers.** So every `/api/*` function sets `X-Content-Type-Options`, `Referrer-Policy` and the right `Cache-Control` itself (`examples/02-forecast-function.mjs`).
- `netlify.toml` headers are global for all deploy contexts. `_headers` files are per-deploy.

Our static headers: CSP (`default-src 'self'; connect-src 'self'; script-src 'self'; frame-ancestors 'none'; …`), `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`; `/sw.js` → `Cache-Control: no-cache`; `/console/*` → `no-store` plus `X-Robots-Tag: noindex`. Linted by `examples/01-netlify-toml-check.py`.

Our analysis, not from the Netlify docs: sending the client to `buy.stripe.com` with `location.assign` is a top-level navigation. `connect-src` (which covers fetch/XHR) and `form-action` (which covers form submissions) don't govern it, so the CSP needs no Stripe entry. Re-check this if the booking form ever posts directly to Stripe.
