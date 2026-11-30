# Netlify platform constraints the architecture must respect

Sources (read 2026-11-30): https://docs.netlify.com/build/functions/configuration/ · https://docs.netlify.com/build/functions/background-functions/ · https://docs.netlify.com/build/data-and-storage/netlify-blobs/ · https://docs.netlify.com/manage/routing/headers/ · https://docs.netlify.com/build/functions/environment-variables/ · https://docs.netlify.com/manage/forms/setup/

| Constraint | Value (official) | Design consequence |
|---|---|---|
| Sync function | **60 s**, 6 MB buffered | Chat turns and approve calls only |
| Streamed response | **20 MB** | Chat SSE; assume it must finish within 60 s |
| Background function | **15 min**, **256 KB** in/out, 202 at once, **retried at +1 and +2 min** | Agent jobs with leases, checkpoints, idempotency |
| Scheduled function | **30 s** | Cleanup and reaper only, paged |
| Memory / region | 1024 MB / `cmh`, fixed on Free (D-005) | Keep functions light; fine for Florida |
| Blobs | eventual by default (≤ 60 s), `strong` optional; 5 GB object; 600-byte key; 64-byte store name; no public URL | Console state only, strong reads |
| Custom headers | **don't apply to function responses** | Functions set their own security and cache headers |
| Env vars | Functions scope; **not from netlify.toml**; applied on next deploy; 4 KB total in Lambda mode | Secrets set in the UI/CLI, marked secret |
| Forms | static blueprint needed for JS forms; 8 MB; honeypot | The blueprint check lives in CI |

## Fixed decisions to design inside

D-001 static + Functions only · D-002 Netlify Forms · D-003 email notifications, no calendar · D-004 Approve → `main` · D-005 Free plan · D-006 fine-grained token · D-007 Stripe Payment Links deposit (`docs/decisions.md`).
