# Netlify Blobs (Agent Console state only)

Source: https://docs.netlify.com/build/data-and-storage/netlify-blobs/ (read via the `.md` version, 2026-11-30)

- API: `getStore(name)` or `getStore({ name, consistency })`, `getDeployStore()`, `set(key, value, { metadata })`, `setJSON`, `get(key, { type: "json" | "text" | "blob" | "stream" | "arrayBuffer", consistency })`, `getWithMetadata`, `getMetadata`, `list({ prefix, directories, paginate })`, `delete`, and `listStores()`.
- **Consistency:** `eventual` by default, with changes taking up to **60 seconds** to propagate; `strong` reads see the latest write.
- **Site-wide** stores persist across deploys; **deploy-specific** stores belong to one deploy. Agent Console state must be site-wide, because every Approve redeploys.
- **Limits:** object up to **5 GB**; key up to **600 bytes**; store names can't contain `/` or `:` and can't exceed **64 bytes**.
- Encrypted at rest and in transit. **No public URL**: accessible from functions, edge functions, build plugins and the CLI. Works locally with `netlify dev`.
- Example from the Functions overview: `const uploads = getStore("uploads"); await uploads.set(crypto.randomUUID(), await req.blob());`

**Bookings are not stored in Blobs** (Netlify Forms, D-002). Blobs holds jobs, events, proposals, audit records, lockouts and the token budget.
