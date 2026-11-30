# Vite: env variables and keeping secrets out of the bundle

Source: https://vite.dev/guide/env-and-mode (read 2026-11-30)

- Built-ins: `import.meta.env.MODE`, `BASE_URL`, `PROD`, `DEV`, `SSR`.
- **Variables prefixed with `VITE_` are exposed in client-side source code after bundling.** Vite's warning: "`VITE_*` variables should *not* contain sensitive information such as API keys. The values of these variables are bundled into your source code at build time. For production deployments, consider a backend server or **serverless/edge functions** to properly secure secrets."
- `envPrefix` can change the prefix. Don't widen it.
- Load order: `.env` (always), `.env.local` (always, git-ignored), `.env.[mode]`, `.env.[mode].local`.

## Our rules

- The browser needs **no secrets**: it calls only `/api/*` (Netlify Functions), `POST /` (Netlify Forms), and navigates to Stripe Payment Links (public URLs).
- Allowed `VITE_` values are public only: e.g. `VITE_SITE_NAME`. Never keys or tokens.
- Payment Link URLs live in `src/content/payment-links.ts`, not env (they're public, but **human-edited only**).
- CI greps `dist/` for `sk-ant-`, `github_pat_`, `ghp_`, `sk_live_`, `rk_live_` and `whsec_`.
