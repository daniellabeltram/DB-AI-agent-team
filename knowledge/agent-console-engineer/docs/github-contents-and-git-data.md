# GitHub REST: get and update file contents, and atomic commits

Sources (read 2026-11-30): https://docs.github.com/en/rest/repos/contents · https://docs.github.com/en/rest/git/trees · https://docs.github.com/en/rest/git/commits · https://docs.github.com/en/rest/git/refs · https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api

## Repository contents API

| Endpoint | What | Fine-grained permission |
|---|---|---|
| `GET /repos/{o}/{r}/contents/{path}?ref=main` | Read a file (base64 `content`) | Contents: **read** |
| `PUT /repos/{o}/{r}/contents/{path}` | Create or update **one** file. Body: `message`, `content` (**base64**), `sha` (**required when updating**: the blob SHA being replaced), `branch`, optional `committer`/`author` | Contents: **write** (+ Workflows write for workflow files) |
| `DELETE /repos/{o}/{r}/contents/{path}` | Delete a file | Contents: **write** |

- Size limits for reading: **≤ 1 MB** works fully; **1–100 MB** only with the `raw` or `object` media types; **> 100 MB** not supported.
- GitHub warns: using **PUT and DELETE in parallel conflicts**, so call them serially. That's why multi-file proposals use the Git Data API instead.

## Git Data API: one atomic multi-file commit

1. `GET /repos/{o}/{r}/git/ref/heads/main` → head commit SHA (status 200/404/409). Permission: Contents read.
2. `GET /repos/{o}/{r}/git/commits/{sha}` → `tree.sha`.
3. `POST /repos/{o}/{r}/git/trees` with `base_tree` + `tree: [{ path, mode, type, sha | content }]` (`sha: null` deletes a path). Permission: Contents write.
4. `POST /repos/{o}/{r}/git/commits` with `message`, `tree`, `parents: [head]`. Permission: Contents write.
5. `PATCH /repos/{o}/{r}/git/refs/heads/main` with `{ sha, force: false }`. `force` false "will make sure you're not overwriting work" (fast-forward only). Status 200/409/422. Permission: Contents write.

## Headers and limits

`Accept: application/vnd.github+json`, `Authorization: Bearer <token>`, `X-GitHub-Api-Version` pinned to the version the docs show (`2026-03-10` at the time of writing), and a `User-Agent`. Secondary limits: **≤ 80 content-generating requests per minute and ≤ 500 per hour**. One approval is 3 writes.

Worked flow with stale detection: `examples/03-approve-commit.mjs`.
