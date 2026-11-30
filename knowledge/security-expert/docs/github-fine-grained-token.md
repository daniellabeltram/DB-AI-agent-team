# GitHub fine-grained personal access token (D-006)

Sources (read 2026-11-30): https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens · https://docs.github.com/en/rest/repos/contents · https://docs.github.com/en/rest/git/refs · https://docs.github.com/en/rest/git/trees · https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api

## How fine-grained tokens differ from classic (GitHub)

- Each token is limited to resources owned by **one user or organization**, and can be limited to **specific repositories**.
- It gets **specific permissions** instead of broad scopes. Classic tokens reach every repo the user can access.
- Organization owners can require **approval**; a pending token can read only public resources.
- Limitations: fine-grained tokens can't contribute to public repos where the user isn't a member, can't access multiple organizations at once, Packages, the Checks API, or user-owned Projects.

## Our token

| Setting | Value |
|---|---|
| Repository access | **Only select repositories** → `daniellabeltram/DB-AI-agent-team` |
| Contents | **Read and write**: needed by `PUT contents`, `POST git/trees`, `POST git/commits` and `PATCH git/refs` |
| Metadata | Read (always included) |
| Workflows | **None**. Writing `.github/workflows/**` would need "Contents write **and** Workflows write", so leaving it off blocks agents from CI changes |
| Everything else | None |
| Expiration | Set one (e.g. 90 days) and rotate. Infinite lifetimes may be blocked by org policy |

## GitHub's advice on keeping tokens secure

Treat tokens like passwords. Prefer a more secure method when one exists. Store the token as a secret. Choose the **minimal repository access and permissions**. **Add an expiration.** **Delete tokens you no longer need.**

## Abuse limits to remember

Secondary rate limits: **≤ 80 content-generating requests per minute and ≤ 500 per hour** (one Approve is about 4 writes).

## Review checklist for anything that uses `GITHUB_TOKEN`

- [ ] It's read only from `process.env` in `netlify/functions/_lib/github.ts`
- [ ] The ref update uses `force: false`
- [ ] Paths are checked by the server-side policy before any write
- [ ] Errors never echo the `Authorization` header
