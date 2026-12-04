# ADR-010: Accept / Decline for booking requests

- **Status:** Accepted (owner, 2026-12-04). Pairs with owner decision **D-010** in `docs/decisions.md`. Part 2A (D-011, Netlify token) declined by the owner.
- **Deciders:** owner. Drafted by `software-architect`, with `security-expert`'s requirements (`docs/plans/accept-decline-security.md`, R1-1…R1-17, R2-0…R2-18, binding).
- **Date:** 2026-12-04

## Context

Bookings are Netlify Forms submissions (D-002). Daniella gets one email notification per booking and confirms by email (D-003). There is no calendar and no database. On 2026-12-04 she asked for Accept / Decline on booking requests and, when offered two options, said "do both".

The constraints:

- No other servers (D-001), the Free plan (D-005), and no email provider or API key (D-003).
- Client data stays in Netlify Forms and her mailbox (D-002, `privacy-pii`).
- On v1 the console page loads proposable code (M-1).
- Every form value is attacker-controlled.

## Decision

1. **Part 1: reply links.**
   - The booking form gains `reply_accept` and `reply_decline`. Each is one URL to `https://<main-host>/reply#v=1&a=…&r=…&e=…&n=…` (data in the fragment only).
   - `/reply` is a **separate, deny-listed entry** (`reply.html`, `src/reply/**`) with a strict CSP and a service-worker bypass.
   - It parses the fragment as hostile input and builds a `mailto:` draft from constant templates. The action happens only when she taps.
   - It has no network, no storage and no credential prompt.
2. **Part 2B: a no-PII booking index and status board.**
   - A `submission-created` event function (or a signed Forms webhook, if the event can be forged) writes `bookings/index/<submissionId>` with ref, package, session date, times and status, `onlyIfNew`.
   - Owner-only console routes list it and set the status, with audit records.
   - It is rendered only in an isolated console document (v1.1 `console.html` or the v2 auth site).
   - Drafts reuse the Part 1 builder, without the address.
3. **Email: `mailto:` drafts only.** No sending service.
4. **Part 2A (a Netlify personal access token for client details) is not adopted.** It's kept as a later add-on needing its own decision (D-011 draft) and the same isolation.

## Options considered

| Option | Client PII on our side | New secret | Phishing exposure | Fit |
|---|---|---|---|---|
| 1A reply links + isolated `/reply` (**chosen**, if the mail-app check passes) | Fragment only, never sent to a server | None | The owner learns to tap links in booking emails (mitigated: the page never asks for anything) | Fits D-001…D-007 |
| 1B Reply in her mail app + saved wording (**kept as fallback**) | None | None | None | Zero code |
| Ref-only page + paste | None | None | None | Too many taps on a phone |
| 2B event index, no token (**chosen**) | None | None (or a narrow webhook secret) | – | Amends D-002 (index in Blobs) |
| 2A list/detail through a Netlify token | Read live, never stored | **Account-wide token** | – | Blocked: largest key in the system |
| Store reply data (or ciphertext of it) in Blobs so 2B can fill the address | Yes (at rest) | Maybe a key | – | Rejected: personal data at rest, against D-002 |
| Resend (or any provider) | New processor | API key + verified domain | A trusted-sender phishing path | Blocked by D-003 |

## Consequences

- **+** No new server, no account-wide secret, and no client PII stored by us. Every client message is reviewed by Daniella and kept in her Sent folder.
- **+** The multi-entry Vite pattern (`reply.html`) is reused by v1.1 `console.html` and the v2 auth site.
- **−** Part 1 touches deny-listed files (`vite.config.*`, `netlify.toml`, `src/sw.ts`, `tests/guards/**`, `paths.ts`). Each part ships as a human-reviewed commit, not a console proposal.
- **−** 2B shows no client name. The address in a 2B draft is added by hand, unless she starts from the email link.
- **−** If R2-1 applies to 2B, it waits for v1.1 `console.html`.
- **−** At the v2 cutover the event writer must stay on the main site (Forms live there), while the console moves to the auth site. That's a v2 build-plan item.
- **Residual** (Bastian RR-2…RR-4): the proposable link call site in the wizard; reply links in browser history; a polite email to a stranger if the recipient check is skipped.

## Sources

Netlify notification Reply-To and subject behavior, the Netlify API and personal access tokens: via search results quoting `docs.netlify.com`, which doesn't resolve from this session. Marked unverified in the plan, with named checks. RFC 6068 (`mailto:`).
