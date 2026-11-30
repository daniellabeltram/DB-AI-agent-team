---
name: github-commits-api
description: How the Agent Console reads the repo and commits approved proposals straight to main with the GitHub REST and Git Data APIs and a fine-grained personal access token - endpoints, atomic multi-file commits, stale-base detection, headers and rate limits. Use when implementing read_file/list_files, the approve endpoint, or anything that calls GitHub.
user-invocable: false
---

# GitHub REST / Git Data API and fine-grained token (S13)

Owner: `agent-console-engineer`. Shared by `security-expert`, `qa-engineer` and `netlify-engineer`.

Sources: https://docs.github.com/en/rest/repos/contents · https://docs.github.com/en/rest/git/trees · https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens · https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api

## Token (D-006)

Fine-grained PAT, **Only select repositories → `daniellabeltram/DB-AI-agent-team`**, **Contents: Read and write** + **Metadata: Read**, nothing else (no Workflows, Pull requests or Administration), with an expiration and a rotation reminder. Stored only as Netlify env `GITHUB_TOKEN` (Functions scope, secret).

## Headers

```
Authorization: Bearer ${GITHUB_TOKEN}
Accept: application/vnd.github+json
X-GitHub-Api-Version: 2026-03-10      (the version the docs currently show; pin it)
User-Agent: photobookingteam-console
```

## Reading (agent tools)

- `GET /repos/{o}/{r}/git/trees/{sha}?recursive=1` → `list_files` (filter by the read allow-list)
- `GET /repos/{o}/{r}/contents/{path}?ref=main` → `read_file` (base64 `content`; ≤ 1 MB fully supported; refuse larger files)

## Approve = one atomic commit to `main` (D-004)

```
1. GET   /repos/{o}/{r}/git/ref/heads/main                    → headSha
2. if headSha ≠ proposal.baseCommitSha:
     GET /repos/{o}/{r}/compare/{base}...{head}               → changed files
     any overlap with proposal files → 409 "stale", stop
3. GET   /repos/{o}/{r}/git/commits/{headSha}                 → tree.sha
4. POST  /repos/{o}/{r}/git/trees  { base_tree, tree: [
          { path, mode: "100644", type: "blob", content },   // create/update
          { path, mode: "100644", type: "blob", sha: null } ] } // delete
5. POST  /repos/{o}/{r}/git/commits { message, tree, parents: [headSha] }
6. PATCH /repos/{o}/{r}/git/refs/heads/main { sha: newCommit, force: false }
   422 (not fast-forward) → re-check from step 1 once, then 409
```

Commit message: `[agent:<name>] <summary> (proposal <id>)`, followed by a line `Approved-in: Agent Console`.

Single-file alternative: `PUT /repos/{o}/{r}/contents/{path}` with `message`, base64 `content`, and `sha` when updating. GitHub warns that parallel PUT/DELETE calls conflict, so run them serially. Prefer the Git Data flow.

## Limits and errors

- Primary limit for PATs is 5,000 requests/hour. **Secondary limit: ≤ 80 content-creating requests/min and ≤ 500/hour.** One approval is about 4 writes. Never loop on writes.
- 401/403 → token expired or missing scope: tell the owner to rotate it; never retry blindly. 404 on the repo → wrong owner/repo or the token lacks access. 409/422 → stale or not a fast-forward.
- `.github/workflows/**` writes would need the Workflows permission, which the token lacks on purpose. Those paths are deny-listed anyway.

## After the commit

Netlify deploys `main` automatically. Store `commitSha` in the proposal and audit record, and link `https://github.com/{o}/{r}/commit/{sha}` in the console.
