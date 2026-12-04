# Accept / Decline for booking requests: plan

Owner: `software-architect` (Eero) · 2026-12-04 · Status: **Proposed**. It waits for the owner to accept D-010 and the D-002/D-003 amendments in §8. Paired record: `docs/adr/010-accept-decline.md`. Security requirements: `docs/plans/accept-decline-security.md` (Bastian). **Every MUST there (R1-1…R1-17, R2-0…R2-18) is binding on this plan.** Where this plan names a contract detail, it is the detail Bastian's MUST asked me to pin. If the two ever disagree, stop and ask Bastian. Don't pick one.

**The request (owner, in chat, 2026-12-04):** Accept / Decline on booking requests. When offered two options she said "can u do both?". That approves the direction. She still has to see and accept the exact decision wording in §8 before any build wave.

**Recommendation in four lines:**

1. **Part 1 (build first): reply links.** Each booking email carries an Accept and a Decline link to an isolated page, `/reply` (its own deny-listed `reply.html`). The page writes the reply as a `mailto:` draft in Daniella's own mail app.
2. **Part 2 (recommended form, "2B"): a status board with no token.** Netlify's submission event writes a no-PII index record per booking (ref, package, session date, received time, status). The private Bookings page in the console lists it, with Accept/Decline buttons that set the status and open the same draft.
3. **Part 2A** (a Netlify personal access token to read client details) is **blocked** by Bastian until a separate owner decision and page isolation. It is designed as a later add-on to 2B, not a replacement.
4. **Email: `mailto:` drafts only.** Resend is blocked under D-003.

---

## 1. Design at a glance

```
PART 1  (no login, no function, no storage)
 Client browser ─ POST / ─► Netlify Forms "booking" (27 fields: + reply_accept, reply_decline)
                              └─ email notification (D-003) ─► Daniella's inbox
                                   reply_accept:  https://photobooking-beltram.netlify.app/reply#v=1&a=accept&r=PB-…&e=…&n=…
                                   reply_decline: https://photobooking-beltram.netlify.app/reply#v=1&a=decline&r=PB-…&e=…&n=…
 tap ─► GET /reply ─► reply.html (own entry, deny-listed src/reply/** only; strict CSP; SW bypass)
          parse #fragment (untrusted) → replaceState("/reply") → show recipient large
          [Open email draft] = <a href="mailto:<e>?subject=…&body=…"> ─► her mail app ─► she presses Send

PART 2B (recommended; no token, no client PII on our side)
 Netlify Forms ─(verified submission event)─► submission-created function
                                               copies ref, package, preferred_date, created_at only
                                               └─► Blobs "console": bookings/index/<submissionId>  {…, status:"new"}
 Console (isolated page: v1.1 console.html or the v2 auth site; R2-1)
   GET  /api/console/bookings?page=N            ─► list index records (newest first, ≤ 13 months)
   POST /api/console/bookings/:id/status {status} ─► update record + audit/<ts>-booking-<id>
   Row buttons: [Open reply draft] (same src/reply builder; no address, see §3.6) · [Mark accepted] / [Mark declined]

PART 2A (blocked; later add-on to 2B; only after its own owner decision + isolation)
   GET /api/console/bookings/:id ─► _lib/netlify-forms.ts (GET-only wrapper, NETLIFY_FORMS_TOKEN) ─► one submission's
       allow-listed details; the draft then has the client's address from the server record (R2-13), and the
       reply-link fields stop being sent (R1-17)
```

| | New server code | New secret | New data on our side | Deny-listed files touched | Verdict (Bastian) |
|---|---|---|---|---|---|
| Part 1 | none | none | none (2 new Forms fields) | `src/reply/**`, `reply.html`, `vite.config.*`, `netlify.toml`, `src/sw.ts`, `tests/guards/**`, `_lib/paths.ts` | APPROVE WITH NOTES |
| Part 2B | `submission-created` + `console-bookings.mts` + `_lib/bookings.ts` | none (one only if the event can be forged, §3.5) | `bookings/index/<id>`: ref, package, session date, times, status. **No PII** | `netlify/functions/**`, `src/console/**`, plus the isolation work | APPROVE WITH NOTES (pending the event check) |
| Part 2A | `_lib/netlify-forms.ts` + a detail route | `NETLIFY_FORMS_TOKEN` (**account-wide**) | none beyond 2B | as 2B | **BLOCK** until R2-0 and R2-1 |

D-001 holds (functions only), and so do D-004 (both parts are **human-reviewed commits**, because every part touches deny-listed files; no console Approve) and D-005 (§6).

---

## 2. Answers to the orchestrator's questions (Part 1)

**Is the reply-link idea sound?** Yes, as Bastian's option 1A, with these changes from the first sketch:

1. **The page is its own entry.** `reply.html` is built from deny-listed `src/reply/**` only: no main bundle, router, components or proposable `src/lib` (R1-12). It has a strict CSP of its own (R1-14), and the service worker bypasses it (R1-15).
2. **Two fields, one URL each**: `reply_accept` and `reply_decline`, each ≤ 600 characters (R1-4). A bare URL is what mail apps link most reliably.
3. **The link carries five keys only:** `v`, `a`, `r` (ref), `e` (email) and `n` (name) (R1-5). No package, backup date, phone or notes. The **wording lives in the app**, in deny-listed constants, and the name appears only in the greeting (R1-7). So nobody can put words in Daniella's mouth through a form field.
4. **Nothing happens without a tap.** The only action is one `<a href="mailto:…">` labelled "Open email draft" (R1-11). That tap is her review moment.
5. **The page never asks for anything and links nowhere a password is typed** (R1-1). So a page that does ask is, by definition, fake (T1-1).
6. **Fallback 1B is always there.** Netlify sets the notification's Reply-To from our `email` field (Netlify docs via search; Bastian verified it via snippet). If a link is refused or looks wrong, she taps **Reply** in her mail app and uses her saved wording (setup A5).

**Form values are attacker-controlled. How should the page treat them?** As hostile, under Bastian's R1-6…R1-10:

- A strict allow-list parse: exactly the five keys, each once, and a hash of 600 characters at most.
- The email is checked as **raw ASCII before any normalization**. The name is NFC-normalized and allow-listed.
- On any failure the page shows one generic message, **never echoes the value** and builds no draft.
- The `mailto:` is built from constants with only `subject` and `body`, both percent-encoded.
- Our own and Daniella's addresses are refused as recipients (R1-9).
- The recipient is shown large and plain, with `textContent` only.
- `history.replaceState` runs first. Nothing is stored and there is no network call at all (R1-13).

**Should the link only be built server-side?** No. Bookings POST straight to Netlify Forms (D-002) with no function in the path. Anyone can POST any value, so a server-built link would sit next to forged ones. A `submission-created` function can't change the notification email, and a signed link would need a function in the submit path, which D-002 excludes. So:

- The wizard builds the link with a deny-listed builder and a constant origin (`src/reply/link.ts`, `MAIN_ORIGIN` in `src/reply/config.ts`). The call site in the wizard stays proposable (Bastian RR-2, `booking` banner).
- **The isolated page, not the link, carries the security.**

**Will Gmail make an https URL clickable?** Usually, but it's unverified for Netlify's notification layout. **This is checked before anything is built** (step P1-0, Bastian's R1-16): a synthetic booking carries the URL inside today's `notes` field, plus HTML and bidi bait, to prove two things. (a) Her mail apps make the URL tappable. (b) Netlify renders field values as inert text. If the URL isn't tappable, 1A has no value and **1B is the design**.

**Do the links work offline, in a PWA, on iPhone Mail and Gmail?** Expected behavior; every row is a device check (P1-3, Kit):

| Where | Expected | Notes |
|---|---|---|
| iPhone Mail | Link → Safari → `/reply` → "Open email draft" → default mail app | iOS doesn't route links into Home Screen apps, and `/reply` doesn't need the PWA |
| Gmail iOS | Gmail's in-app browser, Safari or Chrome (Gmail setting) → `mailto:` → Gmail compose or Mail | Unverified: `mailto:` from the in-app browser. If it fails, "Open in Safari". Bastian (R2-15) prefers a normal browser |
| Gmail Android | Chrome → `mailto:` intent → default mail app | – |
| Gmail web | New tab. Gmail's redirector may see the full URL including the fragment | Same data Google already holds in the email (privacy ruling §2.2 of the security file, RR-3) |
| Offline | **Not supported, by design.** The SW bypasses `/reply` (R1-15), so the page needs a connection to load. The draft itself can still queue in the mail app | She's reading email, so she's online. Offline drafting can be added later only through the SW (human commit, Bastian) |

**Alternative: no new field; `/reply` takes the ref only and the owner pastes the details.**

| | 1A: links in the email (recommended if P1-0 passes) | 1B: Reply in her mail app + saved wording | Ref-only page + paste |
|---|---|---|---|
| Taps | Link → Open email draft → Send (3) | Reply → type a text-replacement shortcut → Send (3) | Open app → page → paste ref → paste address → draft → Send (7+) |
| New fields / code | 2 fields, `reply.html` | **None** | A page, no fields |
| PII in a URL | Fragment only (email, name) | None | None |
| Forged-link risk (T1-1) | Yes; mitigated by R1-1…R1-3 | None | None |
| Wording control | In the app (deny-listed), current | Her saved shortcuts | In the app |

**Pick 1A if P1-0 passes, and always set up 1B as the fallback** (it costs no code). The ref-only page is the weakest of the three: as many risks as 1B is free of, with far more taps than either.

---

## 3. Contracts

`docs/api.md` goes **1.2.0 → 1.3.0** (additive) when D-010 is accepted. Netlify Forms field names are permanent in practice (D-002).

### 3.1 C-1 change: the `booking` form gains two fields (25 → 27)

They're appended at the end, after `forecast_score_shown`. Blueprint (`index.html`) == `BOOKING_FIELDS` (`src/lib/contracts.ts`) == Zod keys (`src/lib/booking-schema.ts`) == `PINNED_BOOKING_FIELDS` (`tests/guards/lib.mjs`). Not on `questionnaire` (R1-4).

| Field | Required | Wire value | Rule keys |
|---|---|---|---|
| `reply_accept` | ✓ | `buildReplyLink("accept", { ref, email, name })` (C-8), ≤ 600 characters | `required`, `too_long`, `invalid`, `mismatch` |
| `reply_decline` | ✓ | Same, with `"decline"` | same |

- The builder lives in deny-listed `src/reply/link.ts`. It's pure, with the origin from the constant `MAIN_ORIGIN = "https://photobooking-beltram.netlify.app"` in `src/reply/config.ts`, never `location.origin`. It encodes with `URLSearchParams` (R1-4). `src/components/booking-state.ts` (`wireValues`) and `src/lib/booking-schema.ts` import it. Importing a deny-listed file from proposable code is allowed (like `payment-links.ts`).
- `mismatch` is checked in the schema's `superRefine`: each link must equal `buildReplyLink(...)` of the same submission's `booking_ref`, `email` and trimmed `name`. A link is never built for data that fails the schema (R1-4).
- If the name or email would fail C-8's stricter rules (for example digits in a name, or a non-ASCII address), the wizard **still sends the link**. The page then shows its generic "reply from your mail app" state. The booking itself never fails because of a reply link.
- Offline drafts store the body as built, links included. No change to `draft-queue.ts`.

### 3.2 C-8 (new): the reply link (fragment format v1)

```
https://photobooking-beltram.netlify.app/reply#v=1&a=<accept|decline>&r=<booking_ref>&e=<email>&n=<name>
```

| Key | Rule (Bastian R1-6; any failure → one generic message, no echo, no draft) |
|---|---|
| (whole) | `location.hash.length` ≤ 600; parsed with `new URLSearchParams(hash.slice(1))`; keys exactly `{v,a,r,e,n}`, each `getAll(k).length === 1` |
| `v` | `"1"` |
| `a` | `accept` or `decline` |
| `r` | `^PB-\d{8}-[A-Z0-9]{4}$` (a **copy** of `BOOKING_REF_PATTERN` in `src/reply/`, with a test that it equals `src/lib/booking-ref.ts`), and the 8 digits are a real date |
| `e` | Raw ASCII, no normalization first; ≤ 254; one `@`; local `^[A-Za-z0-9._+-]{1,64}$` with no leading or trailing `.` and no `..`; domain `^(?=.{1,253}$)([A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,63}$`; no `xn--` label; domain lower-cased after validation; not one of our or her addresses or domains (R1-9) |
| `n` | NFC; 1–100 characters; no Cc/Cf/Zl/Zp/Co/Cn, no whitespace except U+0020, no two spaces in a row, no digits or `@ : / < > \`, no 3+ combining marks in a row; `^[\p{L}\p{M}][\p{L}\p{M} '’.-]*$`u |

**Draft (R1-7):**

- Shape: `"mailto:" + e + "?subject=" + encodeURIComponent(subject) + "&body=" + encodeURIComponent(body)`. Only `subject` and `body`.
- The body uses CRLF line breaks before encoding. The whole `href` is ≤ 2,000 characters.
- Subject = a fixed template + `r`. Body = a fixed template with `n` **only in the greeting**.
- No URL, phone number, price or payment link in any template.

**Template keys** (Dawn writes them; Penny reviews the money wording), in deny-listed `src/reply/copy.ts`:

| Key | Gist |
|---|---|
| `accept.paid` | "your date is confirmed; the balance is due on the shoot day" |
| `accept.unpaid` | Dawn/Penny: the date is held once the deposit is paid. No link in the template (R1-7); Daniella adds one by hand if needed |
| `accept.quote` | School Plays: "I'm available on that date; my quote follows" |
| `decline.paid` | "I can't take this date; your deposit will be refunded in full", plus "if your backup date still works, reply and I'll hold it for you" |
| `decline.unpaid` | Can't take the date; nothing was charged; backup-date invitation |
| `decline.quote` | Can't take the date; backup-date invitation |

The page picks the key from the action plus **one required choice Daniella makes on the page**: "Deposit received in Stripe" / "No deposit yet" / "School Plays quote". The link no longer carries the package (R1-5), so she chooses. The choice also enforces the deposit check before a refund promise (T1-9, R1-10).

**Assumption for Bastian to confirm:** the body may also show the **session date derived from the validated `r`** (digits only, formatted by our code), for example "Saturday, December 21". It's not free text from the form. If he says no, Dawn's templates refer to "the date you requested" and the subject carries the ref.

### 3.3 The `/reply` entry (`reply.html` + `src/reply/**`)

| File (all deny-listed, R1-12) | Owns |
|---|---|
| `reply.html` | The entry; loads only `src/reply/main.ts` and `src/reply/reply.css` |
| `src/reply/main.ts` | Read hash → `replaceState(null, "", "/reply")` → parse → render states → the one `mailto:` anchor |
| `src/reply/parse.ts` | C-8 parser (pure, unit-tested, the R1-8 Unicode cases) |
| `src/reply/link.ts` | `buildReplyLink` (also used by the wizard and the console) |
| `src/reply/mailto.ts` | `buildMailto(reply, templateKey)`; `e` optional (2B, §3.6) |
| `src/reply/copy.ts` | Dawn's templates and the page copy |
| `src/reply/config.ts` | `MAIN_ORIGIN`; `OWN_ADDRESSES` and `OWN_DOMAINS` for R1-9 (her business addresses and domains, our host, `netlify.app`, `netlify.com`, `stripe.com`) |
| `src/reply/reply.css` | Its own styles (it may copy token values; it may not import `src/styles/**`) |

| State | Shows |
|---|---|
| Valid | Action, ref and the **recipient address large**; "Check this is the email in the booking (and, for a priced session, that the deposit with this reference arrived in Stripe) before you send." (R1-10); the required three-way choice; a read-only preview; **Open email draft**; "This page never asks for a password. If a reply link ever does, close it." (R1-1) |
| Invalid (any rule) | "This reply link isn't valid. Reply from your mail app instead." No value echoed |
| No fragment (reload, bookmark) | "Open the link from the booking email again." |

- There is no switch-action link, no Bookings link, no `/console` link and no clipboard action (R1-1, R1-13). To change her mind she taps the other link in the email.
- **Guards (Tess, deny-listed `tests/guards/**`):**
  - `guard:src`: the `reply.html` closure ⊆ `WRITE_DENY` ∪ npm packages, and contains none of Bastian's banned APIs (R1-12 list).
  - `guard:dist`: `reply.html` references only its own chunk.

### 3.4 Config for Part 1 (human commit)

- **`vite.config.*`:** a second input `reply.html` (Nell). It's the same multi-entry pattern the v1.1 `console.html` and the v2 auth entries need.
- **`netlify.toml`:**
  - `/reply` → `/reply.html`, status 200.
  - Headers for `/reply` and `/reply.html` per R1-14: `Content-Security-Policy: default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'none'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'`, plus `Referrer-Policy: no-referrer`, `Cache-Control: no-store`, `X-Robots-Tag: noindex` and `Cross-Origin-Opener-Policy: same-origin`.
  - Check with `curl -I` after deploy (stacking with the `/*` CSP is safe: both are enforced).
- **`src/sw.ts`** (Kit): navigations to `/reply` and `/reply.html` are `bypass` (R1-15).
- **`netlify/functions/_lib/paths.ts`** (Quinn + Bastian):
  - `WRITE_DENY` gains `^src\/reply(\.|\/)`, `(^|\/)reply\.html?$` and `^public\/reply`.
  - `BOOKING` gains `reply`.
  - Tests go in `tests/functions/paths.test.ts` and `knowledge/security-expert/examples/01-path-policy.mjs`.

### 3.5 C-9 (new): Part 2B, the booking index and console routes

**Event writer.** `netlify/functions/submission-created.mts`, a Netlify event-triggered function. **Nell verifies before the build (E-1…E-4):**

- E-1: It runs only for **verified** (non-spam) submissions.
- E-2: The payload shape (expected: `payload.id`, `payload.form_name`, `payload.created_at`, `payload.data`).
- E-3: **Whether anyone can invoke it over HTTP.**
- E-4: Netlify's retry behavior on error.

If E-3 says it's publicly callable, use a **Forms outgoing webhook** with a JWS secret (`FORMS_WEBHOOK_SECRET`, a narrow secret that only signs webhooks) and verify the `x-webhook-signature` header instead. Bastian rules on which variant.

| Step | Rule |
|---|---|
| 1 | `form_name !== "booking"` → 200, do nothing (questionnaires are ignored) |
| 2 | Shape checks: `id` `^[A-Za-z0-9]{1,64}$` (else 200 and nothing); `created_at` a valid ISO date |
| 3 | Copy **only** `booking_ref` (pattern, else `null`), `package` (a copy of `PACKAGE_IDS`, else `null`, with a test that it equals `src/lib/pricing.ts`) and `preferred_date` (`YYYY-MM-DD`, else `null`). Everything else in `data` is ignored |
| 4 | `setJSON(keys.bookingIndex(id), record, { onlyIfNew: true })`: a retry or a forged replay can never overwrite a status |
| 5 | Log only `{ event: "booking_indexed", ok, created }`. **Never the payload** (R2-11) |

**Blobs (C-10).** Store `console`, site-wide, `consistency: "strong"`:

| Key | Value | Written by | Retention |
|---|---|---|---|
| `bookings/index/<submissionId>` | `{ submissionId, ref: string\|null, package: string\|null, sessionDate: string\|null, receivedAt, status: "new"\|"accepted"\|"declined", updatedAt }`. **No name, email, phone, notes or any other field** | event function (create, `onlyIfNew`); status route (etag update) | Reaper deletes 13 months after the later of `receivedAt`/`updatedAt` (R2-16) |
| `audit/<iso-ts>-booking-<submissionId>` | `{ action: "booking_status", submissionId, from, to, at }` (`actorId` on v2) | status route | Kept, like other audit records (no PII) |

- Keyed by Netlify's **submission id**, never the client-chosen ref (R2-9, T2-8). The list flags two records that share a ref (`duplicateRef`).
- Key builder `keys.bookingIndex(id)` in `_lib/blobs.ts` checks the pattern.

**Routes.** `netlify/functions/console-bookings.mts`, on the v1 gate. On v2 the V2-C1 guard replaces the cookie and CSRF, with level `read` for the GET and `write` for the POST.

```ts
config = {
  path: ["/api/console/bookings", "/api/console/bookings/:id/status"],
  method: ["GET", "POST"],
  rateLimit: { windowLimit: 30, windowSize: 60, aggregateBy: ["ip", "domain"] },  // R2-6 asks POST ≤ 20/60 s:
}                                                                                  // two functions if Netlify can't split by method
```

Guard (R2-5):

1. Method (405).
2. `Sec-Fetch-Site: same-origin` on **every** method (403 `forbidden`).
3. `requireSession` (401).
4. On POST: `Origin` == site URL and `X-CSRF-Token` (403).
5. Strict input (R2-6).
6. Handler.

No CORS headers. Every response goes through `json()` (`no-store`, `nosniff`) and adds `Referrer-Policy: no-referrer`. No CDN cache headers (R2-8).

- **`GET /api/console/bookings?page=<1..20>`** → 200 `{ bookings: BookingIndexRow[], page, hasMore }`.
  - `BookingIndexRow = { submissionId, ref, package, sessionDate, receivedAt, status, updatedAt, duplicateRef }`.
  - Newest first, 50 per page, only `receivedAt` within 13 months.
  - Implementation: `list("bookings/index/")`, then strong gets with at most 10 in flight. Bounded at about 500 records by the reaper (≈ 2–5 s; §6).
- **`POST /api/console/bookings/:id/status`** with strict body ≤ 1 KB `{ "status": "accepted" | "declined" | "new" }` → 200 `{ submissionId, status, updatedAt }`.
  - `:id` must match `^[A-Za-z0-9]{1,64}$` (400) and the record must exist (404 `not_found`).
  - The update uses etag `updateJSON`. A repeated same status is a no-op 200 with no audit entry. Otherwise it writes the audit record.
  - `new` is the Undo. The UI calls it "Pending" (Dawn's label), so the wire value follows R2-6.
- **Errors:** v1 codes only (`invalid_request`, `unauthorized`, `forbidden`, `csrf_failed`, `not_found`, `method_not_allowed`, `payload_too_large`, `unsupported_media_type`, `server_error`). There's no upstream in 2B.
- **Read-only towards Netlify Forms** (R2-10): there is no route that deletes or edits a submission.

### 3.6 The Bookings view (2B) and the draft question

**What 2B can show:** ref, session type, requested date, when the request arrived, status, a duplicate-ref flag, and Accept / Decline / Undo.

**What 2B can't show:** the client's name, email, phone, location, group size, notes or deposit. Those stay in the notification email and the Netlify dashboard. The page says so: "Contact details are in the booking email for PB-…".

**Can 2B put the client's email into the draft at tap time, without PII at rest?** **No.** At tap time the address exists in only two places:

- **Netlify Forms**, which needs the token (that's 2A);
- **her mailbox**, which a web page can't read.

Every way around this puts personal data at rest on our side:

- Storing the reply link in Blobs is plain PII.
- Encrypting `{e, n}` in the index with a server key leaves ciphertext of personal data at rest. The server can decrypt it, so it's still PII under D-002's rule.
- A sealed box to a private key on her device is still personal data at rest, adds key custody and loss on a new phone, and is far beyond "simple".

I recommend none of them. So 2B's buttons work like this:

1. **Open reply draft (no address):** the same deny-listed builder (`src/reply/mailto.ts`) with `e` absent → `mailto:?subject=…&body=…`. The greeting is "Hi," with no name, and the same three-way choice applies. Her mail app opens with the wording and the ref, and she adds the recipient. *Bastian to confirm that an addressless draft meets R1-7/R2-13 (no client data involved).*
2. **The better path stays Part 1.** For the address, the row says "or tap Accept/Decline in the booking email for PB-…". The email link fills the address.
3. **Mark accepted / Mark declined:** a **separate tap**, labelled "Mark as …", never "Sent" (R2-14). It's offered after the draft, not before.

That's why Part 1 stays with 2B. **R1-17 (drop the link fields) applies only once 2A ships** and the draft can be built from server data.

**View rules:**

- Every value goes through `textContent` (R2-13).
- No export, print or download (R2-15). Rows are wiped from memory on lock, logout and `pagehide`, and refetched on a `pageshow` with `persisted` (R2-8).
- **No "ask an agent" control, and no booking data in chat, jobs or prompts** (R2-12). The import closures of `console-bookings`, `submission-created` and `_lib/bookings.ts` share nothing with `_lib/claude.ts`, `_lib/github.ts`, `_lib/jobs.ts` or `agent-job-background` (guard test).

**Isolation (R2-1).** Bastian's file applies R2-1 to 2B as well. So the Bookings view ships **only** in a document that loads deny-listed code:

- the **v1.1 `console.html` entry** (the open M-1 item: `/console*` → `console.html`, closure ⊆ `WRITE_DENY` ∪ npm), or
- the v2 auth site.

**Never in the current `index.html` console.**

*Open question to Bastian:* 2B renders no PII. Is the v1 `index.html` console acceptable for 2B until v1.1? If yes, 2B can ship before `console.html`. If no, v1.1 `console.html` goes first (§7). I plan for "no".

### 3.7 Part 2A (blocked; designed as an add-on to 2B)

Only after its own owner decision (§8.4) and R2-1. It adds:

- **`netlify/functions/_lib/netlify-forms.ts`** (R2-3): the only reader of `NETLIFY_FORMS_TOKEN`.
  - Constant origin `https://api.netlify.com` and a constant form id (or one forms lookup for `context.site.id`; on v2 an explicit main-site id).
  - **GET only**, `redirect: "error"`, a 10 s timeout. It exposes one call, `getBooking(submissionId)` → `GET /api/v1/submissions/{id}`. *Unverified, Nell.*
  - It never logs or returns upstream bodies. Failures → `upstream_error`.
  - A test asserts that no other file reads the variable.
- **`GET /api/console/bookings/:id`** → the allow-listed detail (R2-7): name, email, phone, contact method, location, adults, children, pets, notes, deposit amounts. Unknown fields are dropped. Same guard, `no-store`.
- **The draft with the address**, built by the same `src/reply/mailto.ts` from the server record (R2-13), after the same C-8 checks on `e` and `n`. Then **R1-17**: the wizard stops sending `reply_accept`/`reply_decline`. The names stay in the contract.
- The list stays the 2B index, so there are no bulk reads with the token. One submission is read per tap. This is narrower than listing through the API, and R2-7 permits a name in the list but doesn't require one.
- Token custody R2-2/R2-4, an incident drill R2-17, and the auth-matrix tests R2-18. Nell first checks whether Netlify offers scoped tokens or a Free-plan read-only member (Bastian §3.2). If either exists, use it.

---

## 4. Files per agent

| Agent | Part 1 | Part 2B | Part 2A (later) |
|---|---|---|---|
| **Dawn** | The six templates + page copy → `src/reply/copy.ts`; the three-way choice labels; 1B text-replacement wording for the runbook | Bookings view copy (labels incl. "Pending" for `new`; the "contact details are in the email" line; empty state) | Detail panel labels |
| **Penny** | Reviews money wording; confirms that a date Daniella offers doesn't use the client's one move; the refund steps for the runbook | – | – |
| **Wren** | `/reply` states, focus order, the large recipient, the required choice, 320 px / 200% text | Bookings view flow: newest first, draft first then Mark as, Undo, duplicate flag | Detail on tap |
| **Sable** | `src/reply/reply.css` from token values (no import of `src/styles/**`) | Console styles if needed | – |
| **Piper** | `src/reply/{main,parse,link,mailto,config}.ts`, `reply.html`; `booking-state.ts` (`wireValues`), `booking-schema.ts` (2 fields + `mismatch`), `contracts.ts` field list | – | `booking-state.ts`: stop sending the link fields (R1-17) |
| **Kit** | `src/sw.ts` bypass for `/reply`; P1-3 device matrix | – | – |
| **Nell** | `vite.config.*` second input; `netlify.toml` rewrite + headers; `index.html` blueprint (2 inputs); runbook entries R1-2/R1-3 | E-1…E-4 checks; webhook variant config if needed; runbook | Token docs check (scopes, expiry, read-only member); runbook R2-4/R2-17 |
| **Quinn** | `_lib/paths.ts` deny entries + `BOOKING` flag (with Bastian) | `submission-created.mts`, `console-bookings.mts`, `_lib/bookings.ts`, `_lib/blobs.ts` (`keys.bookingIndex`), reaper retention, `src/console/view-bookings.ts` + `main.ts`/`api.ts`/CSS (imports `src/reply/mailto.ts`); **v1.1 `console.html`** with Nell if R2-1 stands | `_lib/netlify-forms.ts`, the detail route, `KEY_PATTERNS` token shape |
| **Tess** | `tests/guards/lib.mjs` (27 fields; reply closure + banned APIs; `guard:dist`); unit (C-8 incl. every R1-8 case, R1-9, `mismatch`); E2E (`/reply` states, no network from `/reply`); axe; **P1-0 / R1-16 proof** | Unit (event allow-list copy, `onlyIfNew`, questionnaire ignored, no payload in logs); auth matrix R2-18; closure-separation test (R2-12); axe | R2-18 for the detail route; log grep for synthetic PII |
| **Bastian** | Sign-off; answers §3.2 date assumption | Rules on E-3 variant, §3.6 addressless draft and R2-1 for 2B; sign-off | R2-0/R2-1 preconditions; sign-off |
| **Eero** | `docs/api.md` 1.3.0, ADR-010 → Accepted | api.md C-9/C-10 | api.md 2A route |
| **meta-agent** | After acceptance: the `privacy-pii` and `netlify-blobs` skills ("never store booking data" gains the no-PII index exception), `llm-agent-security` deny list, `CLAUDE.md` deny sentence (human commit) | – | – |

---

## 5. Email: `mailto:` drafts vs Resend

**`mailto:` only.** Bastian blocks Resend under D-003 ("no email provider and no API key"). Even with a new decision, it would add a new processor of every client's data, a secret that can mail anyone from her domain, a verified sending domain she may not have (`*.netlify.app` can't be one), and a server path that a stolen session could use to send phishing from a trusted sender. Drafts in her own mail app give the same result and keep every message in her Sent folder. Revisit only through a new owner decision.

---

## 6. Free-plan cost and limits (D-005)

| Item | Use | Fits? |
|---|---|---|
| Production deploys (15 credits, 300 a month hard limit) | Part 1: 1 commit. Part 2B: 1 commit, or 2 if v1.1 `console.html` ships separately. Plus 1 fix deploy each. **About 45–75 credits** | Yes. Batch each part |
| Netlify Forms | Unchanged count; body < 3 KB of the 8 MB limit | Yes |
| Event function | One short call per verified booking (< 1 s, two strong Blobs ops) | Yes |
| Console calls | Owner use only, tens a day | Negligible; check the usage page after week one (no per-call credit rate in my notes) |
| Sync 60 s | GET: list + ≤ 500 strong gets at 10 in flight ≈ 2–5 s | Yes. If records ever exceed ~2,000, move to a monthly prefix (contract change) |
| Buffered 6 MB | 50 rows ≈ 10 KB | Yes |
| `rateLimit` | 30/60 s (POST 20/60 s if split); `windowSize` ≤ 180 | Yes |
| Blobs | ~200 bytes per booking; key ≤ 50 bytes (limit 600) | Yes |
| Scheduled reaper 30 s | Paged deletes of expired index records | Yes |
| Env vars (4 KB in Lambda mode) | 2B: none (or one webhook secret). 2A: one token | Yes |
| Netlify API | 2B: none. 2A: one GET per detail tap | Yes (limits unverified) |

---

## 7. Build order (Part 1 first)

**Gate 0 (owner):** read §8 and accept D-010 with the D-002/D-003 amendments in a human-reviewed commit. Part 1 alone fits D-001…D-007 (Bastian). But its decline wording promises a full refund, which closes D-007 open question 1, so **D-010 is needed before Part 1 ships**.

**Part 1: one human-reviewed commit**

| Step | Who | What | Parallel? |
|---|---|---|---|
| **P1-0** | Tess (+ owner's phone) | **R1-16 proof before building:** a synthetic booking (`Alex Example`, `alex@example.com`) whose `notes` carries a sample `https://photobooking-beltram.netlify.app/reply#…` URL, `<a href="https://example.invalid">Accept</a>`, `javascript:alert(1)` and a bidi string. Record (a) inert rendering, (b) which of her mail apps make the URL tappable. **Fail (b) → stop; 1B is the design** | first |
| P1-1 | Dawn + Penny | Templates (§3.2), choice labels, 1B wording | after P1-0, with P1-2 and P1-3 |
| P1-2 | Wren (+ Sable) | `/reply` states and CSS | with P1-1 |
| P1-3 | Kit | Device matrix with a static `mailto:` (iOS Mail, Gmail iOS and Android, `alex+photos@example.com`, CRLF, a 2,000-character `href`) | with P1-1 |
| P1-4 | Piper · Nell · Kit · Quinn · Tess | Build per §4. Owner gives her addresses and domains for `OWN_ADDRESSES`/`OWN_DOMAINS` (R1-9) first | after P1-1…3 |
| P1-5 | Tess + Bastian | QA GO (axe on `/reply`, guards green); security sign-off | parallel |
| P1-6 | Owner | Live test A4 | after deploy |

**Part 2B: one or two human-reviewed commits**

| Step | Who | What | Parallel? |
|---|---|---|---|
| P2-0 | Nell | E-1…E-4 against the official docs (`docs.netlify.com` must be reachable, or the owner runs a test) | first |
| P2-1 | Bastian | Rules: event function vs signed webhook (E-3), R2-1 for 2B, the addressless draft | after P2-0 |
| P2-2 | Quinn + Nell | **v1.1 `console.html`** isolation, if R2-1 stands for 2B (shares the multi-entry pattern from Part 1) | after P2-1 |
| P2-3 | Wren + Dawn | View flow and copy | with P2-2 |
| P2-4 | Quinn | Event writer, routes, view, reaper | after P2-2, P2-3 |
| P2-5 | Tess + Bastian | Tests (§4), sign-off | parallel |
| P2-6 | Owner | Make a test booking; see it appear as Pending; mark it; Undo | after deploy |

The index starts empty on deploy day. Earlier bookings stay in the email and the dashboard (no token, so no backfill).

**Part 2A: not scheduled.** Only if the owner accepts §8.4 after reading the token's blast radius, and after R2-1 is met and Nell's token checks are done.

---

## 8. Decision text for the owner (draft; she accepts and commits it)

Only the owner adds these to `docs/decisions.md` (deny-listed).

### 8.1 Table row

| D-010 | 2026-12-04 | **Accept / Decline for booking requests.** Part 1: each booking email carries Accept and Decline links to an isolated page on our site that writes the reply as a draft in Daniella's own mail app. Part 2: a private Bookings page in the Agent Console tracks each request's status from a booking index with **no client personal data** and **no Netlify access token**. Replies are drafts she sends herself; no email service. Amends D-002 and D-003; closes D-007 open question 1 | Proposed (owner request 2026-12-04, "can u do both?") |

### 8.2 D-010 section (Part 1 + Part 2B, recommended)

> ## D-010 · Accept / Decline for booking requests
>
> **Status:** Requested by the owner on 2026-12-04 ("can u do both?"). It takes effect when the owner reviews this text and commits it. Plan: `docs/plans/accept-decline-plan.md`. Security requirements: `docs/plans/accept-decline-security.md`. Record: `docs/adr/010-accept-decline.md`.
>
> - **Part 1: reply links in the booking email.**
>   - The booking form sends two more fields, `reply_accept` and `reply_decline`. Each holds one link to `https://photobooking-beltram.netlify.app/reply#…`.
>   - The part after `#` holds the booking reference, the client's email address and name. It stays on the phone and never reaches our server.
>   - The reply page is separate from the rest of the app and can't be changed by an Agent Console proposal. It saves nothing, sends nothing and **never asks for a password or a payment**.
>   - Daniella chooses whether a deposit arrived (or it's a School Plays quote). The page then writes an email draft in her own mail app with wording kept in the app. **She checks the address and presses Send herself.**
>   - Anyone can send a form, so the page treats everything in the link as untrusted. If a link looks wrong or the page refuses it, she uses **Reply** in her mail app.
> - **Part 2: a private Bookings page with no client details.**
>   - When Netlify accepts a booking, a function records **only** the Netlify submission id, the booking reference, the session type, the requested date, the time it arrived, and a status: **pending, accepted or declined**. It goes in Netlify Blobs. **No name, email, phone, notes or any other client detail.**
>   - Inside the Agent Console, behind the console password, the Bookings page lists these records. Her buttons set the status (each change is recorded with its time), and open the reply draft.
>   - Client details stay in the booking email and the Netlify dashboard. The page has no Netlify access token and can't read or delete submissions.
>   - It runs only on a console page that loads no Agent Console-proposable code.
> - **Replies are drafts, never automatic.** No email service (such as Resend) and no email API key. Adding one needs a new decision.
> - **When Daniella declines a date (closes D-007 open question 1).**
>   - If the client paid the deposit, she refunds it **in full** in the Stripe Dashboard, unless the client takes another date she offers.
>   - A move to a date Daniella offers **doesn't use the client's one move**.
>   - Stripe doesn't return its fee on a refunded payment, and the refund takes about 5–10 business days to reach the client. The app still holds no Stripe key (D-007).
> - **What doesn't change:** bookings live only in Netlify Forms (D-002, as amended); one email notification per booking and no calendar (D-003, as amended); no other servers (D-001); Netlify Free plan (D-005).
> - **With v2 (D-009):** the Bookings page and its functions move to the auth site with the rest of the console at the cutover. Existing status records are copied once or start fresh, as the v2 build plan decides.

### 8.3 Amendments

**D-002 (append):**

> ### D-002 amendment A1 (2026-12-04, with D-010)
>
> - The booking form gains two fields, `reply_accept` and `reply_decline` (D-010). The blueprint lists them like every field.
> - The "function subscribed to the form-submission event" named above now exists. It copies **only** the submission id, booking reference, session type, requested date and arrival time into a **booking index** in Netlify Blobs (`bookings/index/<submission id>`), with a status. **No client personal data.** Booking details otherwise stay only in Netlify Forms.
> - A private, owner-only **Bookings page** in the Agent Console shows that index. It's a status list, not the old inbox: it can't read or delete submissions. Still **no database**.

**D-003 (append):**

> ### D-003 amendment A1 (2026-12-04, with D-010)
>
> - Daniella still confirms by email or phone. The app now **writes the reply for her** as a draft in her own mail app (D-010), and she sends it herself. Still **no email provider and no API key**.
> - The status on the Bookings page is a note for Daniella, not a calendar or an availability system. Still **no calendar**.

### 8.4 Separate decision text, only if the owner later wants client details on the Bookings page (Part 2A)

Not recommended now. Blocked until it's accepted **and** the console page is isolated.

> ## D-011 · Client details on the Bookings page with a Netlify access token
>
> **Status:** Proposed, not recommended now. Requires D-010 and an isolated console page (`console.html` or the v2 auth site).
>
> - **What it adds:** tapping a booking on the Bookings page shows that one request's details (name, email, phone, location, group size, notes, deposit). The reply draft then fills in the client's address. The details are read live from Netlify Forms, **one request at a time**, and are never stored.
> - **The cost, in plain words:** this needs a **Netlify personal access token**, stored as the secret `NETLIFY_FORMS_TOKEN`. Such a token **can do everything Daniella's Netlify account can do**:
>   - publish any code to the live site without GitHub or the Approve step;
>   - read and change every secret setting;
>   - read and delete every booking;
>   - redirect booking emails;
>   - change domains, or delete the site.
>
>   We can limit **who can reach it**, not **what it can do**.
> - **Conditions:**
>   - Only one small piece of reviewed server code reads it, and only to read one booking.
>   - The shortest expiry she will keep up with (30–90 days) and a renewal reminder.
>   - Two-factor sign-in on Netlify.
>   - A tested "token leaked" checklist in `docs/runbook.md`.
>   - It lives on the auth site only after v2.
>   - Changing the Netlify password cancels it.
> - **When it ships,** the booking form stops sending the reply-link fields, and the Bookings page writes the full draft itself.

---

## 9. Owner setup steps (plain words)

**Before anything is built**

1. Read §8.1–8.3. If the wording is right, tell the team "accept D-010". The team prepares the commit; you check it and merge it.
2. Send the team **your business email address or addresses**, and your own email domain if you have one, so the reply page refuses to write to yourself. Also say whether you want a **custom domain** for the site (Bastian recommends one: a distinctive address is easier to check by eye).
3. Help with one test (P1-0): the team sends a made-up booking. Open its email on your iPhone, and tell them whether the web address inside it is blue and tappable, in each mail app you use.

**Part 1, after it's live**

- A1. If you use Gmail on iPhone, check **Settings → Apps → Default Mail App**. The draft opens in the app chosen there.
- A2. **Your rule:** the reply page **never asks you to sign in or to pay**. A real link starts with exactly `https://photobooking-beltram.netlify.app/reply`. Anything else, or any page asking for a password: close it and use **Reply** in your mail app.
- A3. Open the console **only from your bookmark or Home Screen icon**, never from a link in an email. Your password manager should fill the console password **only on the exact site**: if it doesn't fill, you're on the wrong site. (We'll check your password manager does this.)
- A4. **Live test once:** make a test booking with a made-up name and your own email. Tap Accept in the email, choose "No deposit yet", check the draft, and send it to yourself. Do the same with Decline.
- A5. **Fallback:** the team gives you the Accept and Decline wording as iPhone **Text Replacements** (Settings → General → Keyboard → Text Replacement). When a link won't work, tap Reply and type the shortcut.
- A6. Before a Decline that mentions a refund, search Stripe for the booking reference to see whether the deposit arrived.
- A7. When you do your monthly clean-up of old booking emails, also clear your browser history. The reply links contain the client's name and email.

**Part 2B, after it's live**

- B1. Nothing to set up: no token, no new password. You need the console sign-in already in place. The AI budget can stay at 0.
- B2. Open the app → **Agents** → sign in → **Bookings**. New requests appear from deploy day on. Older ones stay in your email.
- B3. Workflow: tap **Open reply draft** (or the link in the booking email, which fills in the address), send it, then tap **Mark as accepted** or **Mark as declined**. Undo sets it back to Pending.
- B4. Use a phone or laptop with a passcode or Face ID and auto-lock within 2 minutes. The page has no export or download, on purpose.

**Part 2A:** only if you later accept D-011. Its token steps are written then.

---

## 10. Risks (beyond Bastian's RR-1…RR-4) and unverified facts

| # | Risk | Mitigation | Owner |
|---|---|---|---|
| R-1 | P1-0 shows the URL isn't tappable in her mail app | 1B is the design; Part 2B still works | Tess, owner |
| R-2 | The event function is publicly callable (E-3) | `onlyIfNew`, strict copy of three fields, or the signed-webhook variant | Nell, Bastian |
| R-3 | The event is missed (an error with no retry) | The email remains the source of truth; the reaper or a "missing?" note; Nell checks E-4 | Nell, Quinn |
| R-4 | 2B drafts have no address, so a wrong recipient is possible | The email link (Part 1) is the default for the address; the view says so | Wren, Dawn |
| R-5 | R2-1 isolation delays 2B | v1.1 `console.html` shares Part 1's multi-entry work and also closes M-1 for the console password | Quinn, Nell |
| R-6 | v2 cutover: functions and Blobs move to the auth site; the event function must stay on the **main** site (Forms live there) and write into the auth site's store, or the console reads the main site's store | A v2 build-plan item: pick one (likely a signed webhook from the main site's Forms to the auth site) | Eero, Nell |
| R-7 | Index growth beyond about 2,000 records | Reaper at 13 months; contract change to a monthly prefix if ever needed | Quinn |

**Unverified** (`docs.netlify.com` and `resend.com` don't resolve from this session; the facts below come from search results quoting the docs or from secondary sources):

- the Reply-To and `subject` behavior of notification emails;
- event-function triggering, payload and invocation (E-1…E-4);
- the outgoing webhook's JWS header;
- Netlify token scopes, expiry and invalidation;
- the submission-by-id endpoint;
- how her mail apps render and link the notification.

Each one has a named check above.

Sources:
- https://docs.netlify.com/manage/forms/notifications/ (via search)
- https://answers.netlify.com/t/reply-to-senders-email-through-netlify-forms/53523
- https://docs.netlify.com/api/get-started (via search)
- https://www.netlify.com/blog/2021/12/17/handling-form-submissions-via-the-netlify-api/
- https://nhimg.org/netlify-tokens-security-guide (third-party)
- RFC 6068 (`mailto:`)
