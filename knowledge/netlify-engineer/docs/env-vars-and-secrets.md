# Environment variables and secrets

Sources (read 2026-11-30): https://docs.netlify.com/build/functions/environment-variables/ · https://docs.netlify.com/build/environment-variables/secrets-controller/ · https://docs.netlify.com/api-and-cli-guides/cli-guides/get-started-with-cli/ · https://docs.netlify.com/build/configure-builds/file-based-configuration/ · https://vite.dev/guide/env-and-mode

- Functions read variables with `process.env.NAME` (or `Netlify.env.get("NAME")`). The variable's **scope must include Functions**.
- **Variables declared in `netlify.toml` are not available to functions.** Set them in the UI, CLI or API.
- In Lambda compatibility mode, the **total size of all environment variables can't exceed 4 KB** (an AWS limit).
- **Values apply at deploy time.** To use a new value, **create a new deploy**.
- Built-in read-only variables include `URL`, `SITE_NAME` and `SITE_ID`.
- CLI: `netlify env:set API_KEY someValue --scope functions --context production branch-deploy`, and `--secret` to mark a value as secret. `env:list` doesn't show unmasked secret values except for the `dev` context.
- **Secrets Controller:** mark values with *Contains secret values* (UI), `--secret` (CLI) or `is_secret: true` (API). **Secret scanning** searches the build output for secret values longer than 4 characters (plain, base64 and URI-encoded). **Smart detection** (no manual setup) is on Personal, Pro and Enterprise plans only, **not Free** (D-005), so we add our own grep in CI.
- **Vite:** variables prefixed `VITE_` are **bundled into client code**, so they must never hold secrets (Vite docs: "`VITE_*` variables should not contain sensitive information such as API keys").

## Our variables (Functions scope, secret unless noted)

`ANTHROPIC_API_KEY`, `GITHUB_TOKEN`, `CONSOLE_PASSWORD_HASH`, `SESSION_SECRET`, `JOB_INVOKE_SECRET`, `CLAUDE_DAILY_TOKEN_BUDGET` (not secret), `GITHUB_OWNER`/`GITHUB_REPO`/`GITHUB_BRANCH` (not secret), and optional `OPEN_METEO_API_KEY`. **No Stripe key** (Payment Links are public URLs, D-007).
