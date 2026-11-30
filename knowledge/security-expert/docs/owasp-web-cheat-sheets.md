# OWASP cheat sheets: sessions, CSRF, password storage, logging

Sources (read 2026-11-30):
- https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html
- https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html
- https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html
- https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html

## Session management

- Session IDs need **at least 64 bits of entropy** (we use 128).
- Cookie attributes: **`Secure`**, **`HttpOnly`**, **`SameSite=Strict`** (preferred) or `Lax`; never `SameSite=None` without `Secure`. **Don't set `Domain`**; keep `Path` narrow.
- The **`__Host-` prefix** requires `Secure`, no `Domain`, and `Path=/`; it's recommended for session IDs.
- Use both **idle** and **absolute** timeouts. **Regenerate the session ID after login.** Logout must invalidate the session on both client and server. **Never put session IDs in URLs.**

## CSRF

- "Cross-Site Scripting (XSS) can defeat all CSRF mitigation techniques!" (so CSP and sanitizing come first).
- Stateful apps: the **synchronizer token** pattern. Stateless apps: the **signed double-submit cookie** (HMAC bound to the session).
- APIs without `<form>`: **custom request headers**. Defense in depth: the **SameSite** attribute, and checking the origin with standard headers (**Fetch Metadata `Sec-Fetch-Site`**).
- **Ours:** `SameSite=Strict` + an `X-CSRF-Token` header (HMAC of the session id) + an `Origin` check on approve, reject, jobs, cancel and logout.

## Password storage (recommended parameters)

| Algorithm | OWASP recommendation |
|---|---|
| Argon2id | m=19 MiB, t=2, p=1 (minimum); other equivalent sets listed |
| **scrypt** | **N=2^17 (128 MiB), r=8, p=1** (or N=2^16, r=8, p=2; …) |
| bcrypt | work factor ≥ 10 |
| PBKDF2-HMAC-SHA256 | 600,000 iterations |

Every password gets a unique **salt**; a **pepper** (secret, stored separately in a vault) is optional defense in depth. **Ours:** scrypt N=2^17, r=8, p=1 with a 16-byte salt. Node needs `maxmem` raised above its 32 MiB default (see `examples/02-password-and-session.mjs`).

## Logging

**Never log directly**; remove, mask, sanitize, hash or encrypt instead: session IDs (use a hash if needed), access tokens, **personal data / PII**, passwords, connection strings, encryption keys, **bank account or payment card data**, and data the user didn't consent to.

**Do log:** input validation failures, output validation failures, **authentication successes and failures**, and authorization failures.
