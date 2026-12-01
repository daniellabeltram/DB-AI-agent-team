# PhotobookingTeam v2 auth: flows and acceptance criteria (Wren)

**Planned (D-009, not built).** Nothing here is v1 behaviour. The v1 console password gate (`docs/plans/v1-acceptance-criteria.md` section C) is the only gate in production until the v2 cutover (R-29), after QA GO and security APPROVE. These criteria are for Piper (build) and Tess (tests) later.

Status: **Wave D2 applied, 2026-12-01.** Rewritten for the owner's answers (plan §6, §6.1) and the Wave D rulings R-19 to R-40 (plan §7), cited as "D-009 amendment A1 (Wave D)". Until Eero's amendment A1 is committed, `docs/decisions.md` still shows the old D-009 (TOTP, no Google on the console, sign-ups off); the decision text wins on paper until then (R-19), and **no build wave starts before A1 is committed**. Where this file and V2-C1 to V2-C11 (`docs/plans/v2-auth-build-plan.md` §3) disagree, **the contract wins**.

Sources read: `knowledge/ux-designer-apple-hig/` (Apple HIG Entering data, Accessibility, WCAG 2.2 notes, read 2026-11-30 and 2026-12-01), plan §6, §6.1 and §7, build plan §3 (V2-C1, C2, C5, C6), my Wave D report, Dawn's Wave D report, and (from Wave B2) Kit's report A8, the saved Google branding page (dated 2026-07-07).

*Verified from the saved Google page:* Google allows the button texts "Sign in with Google", "Sign up with Google" and "Continue with Google"; the "G" keeps its standard colours; the button may be scaled but not stretched.
*Unverified (each has a build-time check; plan §7.6):* what Supabase returns for a duplicate sign-up and for an unconfirmed sign-in; whether the Auth server checks the password before it reports "email not confirmed" (AL-3b); whether a first Google sign-in works while sign-ups are off (R-32); where the main app's cross-origin Sign in link opens on an iPhone Home Screen app, and where a Google return and Mail links land (Kit, a real iPhone); whether a password manager scopes the console password to the exact host (AU-3); whether `sessionStorage` is copied into a tab opened with `noopener` (Tess); the Google button's exact padding rules (Piper checks the live page); the RFC 9110 fragment rule behind R-21 (*unverified: rfc-editor.org not reachable from this session*).

Prefixes: **AG** auth-global, **PL** public links (main site), **AS** sign up, **AL** sign in (AL-1 to AL-13 the public `/login`; **AL-C** the console sign-in), **AU** the unlock screen, **AO** sign out, **AR** reset, **AC** callback and confirm, **AE** console entry states, **AN** not-owner, **AM** the Approve sheet, **AF** offline, **AP** the installed iPhone app, **AX** account page. "44" means at least 44×44 CSS px with a hard floor of 24 (SC 2.5.8). All sample values are synthetic (`owner@example.com`, "Test Client").

**Wording rule from Dawn (A6):** the verb on screen is **"Sign in" / "Sign out"**, never "Log in" / "Log out". Route names (`/login`) and test ids keep "login". The public link labels are **"Sign in"** and **"Create account"** (R-31).

## Rulings applied in this wave

| Ruling | What it does to this file |
|---|---|
| **R-19** | Cite "D-009 amendment A1 (Wave D)". No build before A1 is committed. Everything below is Planned (D-009, not built) |
| **R-20, R-21** | **Two sites.** Main site `<main-host>` (public PWA, Forms, forecast). Auth site `<auth-host>` serves `console.html` (`/console`, `/console/*`) and `auth.html` (`/login`, `/signup`, `/auth/*`, `/account`). The auth site never redirects to another origin and strips any `#...` before anything else. Main site `/login`, `/signup`, `/account*`, `/console*` answer 301 to the auth site, `/auth/*` answers 404 (screen map, PL, AP) |
| **R-22** | Redirect allow-list is four exact URLs on `<auth-host>`: `/auth/callback`, `/auth/confirm`, `/auth/reset-password`, `/console/callback`. The console's Google return lands on **`/console/callback`**, inside `console.html` (AL-C-11) |
| **R-23** | **Memory-only sessions on both auth-site entries.** A reload, a new tab, or moving between `auth.html` and `console.html` means signing in again. Our own PKCE leg keeps only the verifier in that tab's `sessionStorage` (AL-C-11, AC). Reload notes on `/account` and the console (AG21) |
| **R-24** | **Console sign-in is Continue with Google only.** No email or password fields, no "Forgot your password?", no MFA views. "Studio sign-in" is the `/console` `<h1>` only; `/login` has no studio line (PL-5, AL-C) |
| **R-25** | The console password unlocks the console once per sign-in session: `POST /api/console/unlock`, 204. **New section AU.** Sign-out and idle sign-out call `POST /api/console/lock` first (AO) |
| **R-26** | Approve asks for the console password every time (AM). The sheet is always empty on open. Errors: AM-R-5 |
| **R-27** | Error codes, contract 2.0.0. The AE table uses `unlock_required` and `password_failed`; the two MFA codes are gone |
| **R-31** | Sign-ups ON. Public links are footer anchors on home, the planner and About only, **not** on the wizard or Deposit received. Confirm and reset run on a tap. No CAPTCHA at launch. Seven gates before sign-ups open (AS) |
| **R-32** | The owner's account exists and is `super_admin` before sign-ups open (gate 4) |
| **R-33** | MFA is off for every factor type in the dashboard. No code calls `mfa.*` (AG19) |
| **R-34** | Moot and removed here: the authenticator enrol and verify screens, the step-up code, the TOTP-user reset case, `auth.mfa.*` and the studio-reset copy |
| **R-35** | Rate limits: unlock 5 per 60 s per IP. Many authenticated clients now reach `/api/console/*` and stop at 403 `role_required`; AN is the common case (AN-1) |
| **R-36** | Privacy: Dawn's "Your account" section; `{privacyEmail}` and `{deletionDays}` are owner answers and launch gates (AS gates, AX-7) |
| **R-37** | The auth site has no service worker, no manifest and is not installable. The main app's Sign in link leaves the app's scope. AP is rewritten; AF-5 changes |
| **R-39** | Copy: Dawn's Wave D keys are pasted; the unlock and Approve slots say "your console password" and are marked "Dawn confirms at build" (section 7) |
| R-6, R-7, R-8, R-13, R-14, R-18 | Stand as amended by plan §7.2: 30 min idle sign-out and 8 h limit; the console reads its state from `GET /api/console/agents` (401 before 403, role before unlock); one CSP per site; all `auth.*` strings live in deny-listed `src/auth/copy.ts`; console-only strings in `src/console/**` |

R-28 (env), R-29 (cutover), R-30 (Blobs), R-38 (Netlify) and R-40 (path policy) change no screen. The unlock record never appears in the UI.

---

## 1. Answers to the plan's UX questions

### Q9 (UX part): reset and confirmation messages

Every response that could reveal whether an account exists is **one identical message with identical timing and layout**.

1. **Forgot password:** always `{copy.auth.resetSent}`, whether or not the account exists.
2. **Sign up with an email that already has an account:** the same "Check your email" screen as a new sign-up (needs Confirm email **and** Confirm phone on, R-31). Jana verifies Supabase's own response is uniform; if not, the client code must not branch on the difference.
3. **Sign-in failure on `/login`:** one message, `{copy.auth.errors.badCredentials}`, for wrong password, no such account, Google-only account and (by default) not confirmed. It carries a "Reset your password" link and `{copy.auth.login.resendConfirm}` (sign-ups are on). **AL-3b (conditional):** if Jana confirms the Auth server verifies the password **before** it reports "email not confirmed", a correct password on an unconfirmed account may show `{copy.auth.errors.emailNotConfirmed}` plus the resend button. That reveals nothing, because the caller already holds the password, and real clients will hit it often. If it doesn't verify first, keep the single message.
4. **Resend and reset buttons** have a visible cool-down (follow Supabase's real limit). Show it as static text and announce **once** when it ends. Never a per-second countdown.
5. Never show raw provider errors, error codes, user ids or role names. A short reference string `{copy.auth.errors.reference}` is allowed, not derived from the account.
6. **The console has no such message.** It signs in with Google only, so there is no credential error to hide (AL-C-6).

### Q13 (UX part): what a client gains from an account, and the public links (reversed by the owner and R-31)

**Honest limit (stays in the product and the owner's briefing).** A client gains nothing from an account today. Bookings stay in Netlify Forms (D-002), payment is Stripe's hosted page (D-007), and there is no "my bookings" view. The `/signup` intro must keep saying "You don't need one to request a session" (Dawn's text, section 7). I can't prescribe a benefit. Sign-ups cost support time and abuse exposure without a client benefit; the owner chose to open them anyway.

- A later candidate is prefilling the booking email. It needs a new Eero decision because it breaks V2-C5 (the main bundle never imports supabase-js).
- Booking **never** requires an account or a Supabase call. The wizard has no "sign in to book" wording, and it works if Supabase is down, paused or blocked.

The public links are specified in section PL.

---

## 2. Screen map

| Route | Site and entry | Screen | Who sees it | In tab bar, header or manifest |
|---|---|---|---|---|
| `/login` | auth, `auth.html` | Sign in (Google, email and password). Clients only | Anyone | No |
| `/signup` | auth, `auth.html` | Create account (live), or the closed state if the flag is off | Anyone | No |
| `/auth/confirm` | auth, `auth.html` | Email link landing: tap "Confirm my email" (AC-10) | Link from an email | No |
| `/auth/callback` | auth, `auth.html` | Google callback for `/login` and `/signup` | Redirect from Google through Supabase | No |
| `/auth/forgot-password` | auth, `auth.html` | Ask for a reset link | Anyone | No |
| `/auth/reset-password` | auth, `auth.html` | Set a new password | After the email link | No |
| `/account` | auth, `auth.html` | Email, Book a session, Sign out, deletion request | Signed-in users | No |
| `/console`, `/console/*` | auth, `console.html` | Google sign-in, then (from the `GET /agents` result, AE) the unlock screen, the console, not-owner, or a failure screen | Anyone who types the address sees only the sign-in | No |
| `/console/callback` | auth, `console.html` | The console's Google return (AL-C-11) | Redirect from Google | No |
| `/login`, `/signup`, `/account*`, `/console*` on `<main-host>` | main | 301 to the same path on `<auth-host>` (query kept) | Anyone typing the old address | n/a |
| `/auth/*` on `<main-host>` | main | 404 | Anyone | n/a |

```mermaid
flowchart TD
  M["Main site: footer links on home, planner, About"] -->|"absolute link"| L
  L["/login (auth.html)"] -->|email + password| D["/account"]
  L -->|Continue with Google| G["Google, then Supabase"] --> C["/auth/callback"]
  C -->|ok| D
  C -->|cancelled or error| L
  L -->|Forgot your password?| F["/auth/forgot-password"] --> E1["Check your email"] --> K["/auth/confirm: tap to continue"] --> R["/auth/reset-password"] --> D
  S["/signup"] -->|open| E2["Check your email"] --> K2["/auth/confirm: Confirm my email"] --> D
  S -->|flag off| X["Closed state"]
  CO["/console (console.html)"] --> SI["Continue with Google"]
  SI --> CB["/console/callback"] --> GA{"GET /agents"}
  GA -->|200| O["Console"]
  GA -->|403 role_required| N["Not-owner (AN)"]
  GA -->|403 unlock_required| U["Unlock screen (AU)"] -->|"POST unlock: 204"| GA
  GA -->|401 session_expired| T["Signed out after 8 hours"]
  GA -->|503 auth_unavailable| V["Server-failure screen"]
  O -->|Approve| AP["Confirm sheet + console password (AM)"]
```

The two entries and the main site never share a session (R-23). A session made on `/login` is **not** a console session: the owner signs in on `/console` with Google, then unlocks. A client who signs in on `/login` and then types `/console` signs in again and lands on AN.

---

## 3. Global rules for every auth screen (AG)

1. All rules in `docs/plans/v1-acceptance-criteria.md` G1-G14 apply (lang, one `<h1>`, landmarks, skip link, focus ring, zoom and reflow, error pattern, live regions, motion, never "Booked" or "Confirmed" about a session).
2. **Titles:** "{Screen} · Daniella Beltram Photography", for example "Sign in · Daniella Beltram Photography". **Every `/console` state** (Google sign-in, callback, unlock, not-owner, failure, the real console) uses the single title "Studio owner area · Daniella Beltram Photography", so a tab title never signals the user's role.
3. **Consistent help (SC 3.2.6):** "Contact Daniella" (a `mailto:` link) is in the footer at the same place as on every public page. The auth pages and every console screen before the console itself carry the normal footer, built inside their own entry (no import from the main bundle; R-21 closed import list).
4. **One primary action per screen.** The filled button is the form's submit ("Sign in", "Create account", "Send reset link", "Save new password", "Unlock", "Approve and deploy"). The Google button follows Google's button specification (AL-4) and is the only other prominent control. "Forgot your password?" and "New here? Create an account" are text links.
5. **No CAPTCHA at launch** (R-31). **No puzzle, no timed challenge, no "type the characters", no image selection** ever (SC 3.3.8). A non-interactive check may be turned on later only after a Bastian ruling, because a third-party script on the auth origin breaks R-21's "only our code there". If it is ever on:
   - It shows no puzzle and needs no user action.
   - `role="status"` says `{copy.auth.check.running}` once. On failure the summary says `{copy.auth.check.failed}`, the input is kept, and the screen offers Try again and "Contact Daniella". It is never a dead end.
   - It never appears on the console (the console's import list stays closed) or the Approve sheet.
   - Tess runs axe, keyboard and VoiceOver on it.
   - Cheaper checks come first: email confirmation, a raised email quota, Supabase's per-IP limits. Bastian's triggers: the email limit is hit, sign-up bursts appear, or a complaint arrives.
6. **Paste and password managers always work.** Never `onpaste` blocking, never `autocomplete="off"` on credential fields, never a custom keyboard.
7. **Field attributes (exact):**

| Field | `type` | `autocomplete` | Other |
|---|---|---|---|
| Email | `email` | `username` on sign in (so managers pair it with the password), `email` on sign up and forgot password (Piper tests with a manager) | `inputmode="email"`, `autocapitalize="off"`, `spellcheck="false"`, `required` |
| Password (sign in, `/login`) | `password` | `current-password` | `required` |
| New password (sign up, reset) | `password` | `new-password` | `required`, `aria-describedby` points at the rules text |
| Console password (unlock screen and Approve sheet) | `password` | `current-password` | `required`, `autocapitalize="off"`, `spellcheck="false"`, body ≤ 1,024 characters (V2-C2). Asked in the console only (AU-3 on the hidden username field) |

8. **Show password:** every password field has a text button "Show password" / "Hide password" (visible text, `aria-pressed`, at least 44), right after the field in the DOM. Because a reveal exists, there is **no "confirm password" field** (SC 3.3.7). Toggling never clears the value or moves focus.
9. **Password rules are shown before typing**, in text under the label: `{copy.auth.signUp.password.hint}` with `{minLength}` = **12** (V2-C10), read from one constant. Tied to the input with `aria-describedby`. Never colour-only, never validated per keystroke.
10. **Errors** follow v1 G9: inline message per field (`aria-describedby`, `aria-invalid="true"`) **and** a summary at the top (`tabindex="-1"`, `<h2>`, list of links) that takes focus on a failed submit. Failures that belong to no field (wrong credentials, a wrong console password on the unlock screen, rate limit, outage) use **only** the summary, with `role="alert"` on first appearance. Input is never cleared (SC 3.3.7). The one exception is a console password after a failed commit on the Approve sheet (AM-R-5), cleared for security.
11. **Submit button states:** never disabled to enforce validity. Disabled only while a request is in flight (the label changes, `aria-busy="true"` on the form, a `role="status"` line says the same) and while offline (AF).
12. **Targets:** every button, link in a form, toggle and input is at least 44 px tall. Text links in running text have at least 44 px of vertical hit area.
13. **Focus management:** when the screen changes inside the app, focus moves to the new `<h1>` (`tabindex="-1"`). On a full page load, don't steal focus.
14. **No PII in the URL, titles, logs or analytics.** The email may be shown on screen (SC 3.3.7) but never goes in a query string. `next` is a same-origin relative path (`safeNext(raw, origin, entry)`, scoped per entry); anything else is dropped silently. **`next` is never used for the console**: it has its own sign-in.
15. **Never cache or index.** The auth site has no service worker (R-37). The main site's service worker serves no shell for `/login`, `/signup`, `/account*`, `/console*` and `/auth/*`, and bypasses any same-origin GET carrying `code`, `token_hash`, `access_token`, `refresh_token`, `error`, `error_code` or `error_description` (V2-C6). Criteria check only visible behaviour: reloading `/auth/callback` after use shows the used state (AC-7), not a blank page.
16. **Status line vs alert:** progress and success use `role="status"`. `role="alert"` is for failures only, once per failure. Never announce per keystroke.
17. **Reduced motion and transparency:** v1 G12 plus `prefers-reduced-transparency` (Sable's solid fallback). Auth cards never use glass behind text that carries a password rule or error.
18. **No JavaScript:** the pages need JS. Show `{copy.auth.noscript}` in a `<noscript>`.
19. **No MFA anywhere (R-24, R-33).** No file calls `mfa.*`, `listFactors` or `getAuthenticatorAssuranceLevel`, no route calls `/auth/v1/factors`, and no screen shows a code field. Tess asserts it by intercepting network calls on every route of both entries.
20. **Time limits (SC 2.2.1):** the only time limits are the console's 30 min idle sign-out (with a warning, AO-6) and the 8 h session (explained on return, AE-3). Nothing else expires while the user is typing. There is no countdown for the unlock or the Approve password: they have no time window.
21. **Reload note (R-23):** sessions live in memory, so a reload or new tab means signing in again. `/account` and the console sign-in say so in plain words *before* it happens (AX-5, AL-C-4). The wizard, planner and other main-site pages are unaffected.
22. **Origin and opener (R-21):** both entries refuse to run unless `location.origin === AUTH_ORIGIN` and `window.opener === null`. A link into the auth site from the main site never uses `target="_blank"`.

---

## 4. Screens

### PL. Public links on the main site (replaces Q13 points 1 to 4, R-31, R-37)

- **PL-1.** Home, the planner and About each have a footer `<nav aria-label="Account">` with two text links in this order, at least 44 px high: `{copy.nav.login}` ("Sign in") to `AUTH_ORIGIN + "/login"` and `{copy.nav.signUp}` ("Create account") to `AUTH_ORIGIN + "/signup"`.
  - They are plain absolute anchors, with the origin imported from deny-listed `src/content/site-origins.ts`. No `target="_blank"` (AG22).
  - They sit next to "Contact Daniella" in the same place on all three pages (SC 3.2.3, 3.2.6).
  - They are **not** on the booking wizard or Deposit received. Dawn's reason: they must never look like a booking step or a confirmation, so nobody reads an account as a booking. **This narrows my Wave D PL-1, which had them on every page.**
- **PL-2.** The links are static. The main bundle never imports supabase-js (V2-C5), so it can't know who is signed in. Sessions are memory-only, so a visitor who follows a link always sees the form.
- **PL-3.** The links are not in the tab bar (Book, Planner, About), not in manifest shortcuts, not in the header, and not in Deposit received. No banner, prompt or upsell about accounts appears anywhere in page content. One primary action per screen holds.
- **PL-4.** Booking never needs an account or a Supabase call. The wizard has no "sign in to book" wording.
- **PL-5.** Nothing public links to `/console`. `/login` is the client page and carries **no "Studio sign-in" line** (R-24). "Studio sign-in" is only the `<h1>` on `/console`.
- **PL-6.** Success on `/login` or `/signup` ends at `/account`, or at a safe relative `next`. Never at `/console`.
- **PL-7.** The labels are "Sign in" and "Create account" (R-31). The visible text is the accessible name: Dawn's `nav.*.aria` strings are **not used** ("Create an account" does not contain the visible words "Create account", SC 2.5.3). The footer nav's `aria-label` is `{copy.nav.account.label}` ("Account").
- **PL-8.** The main app's links leave the app's scope for another origin. Where they open in an installed iPhone app is unverified (AP-1).

### AS. Sign up (`/signup`)

States: open (the launch state, R-31), submitting, check-your-email, error, **closed (only when the config flag is off, or Supabase answers "sign-ups not allowed")**.

1. Focus order: skip link, header, `<h1>` `{copy.auth.signUp.title}`, `{copy.auth.signUp.intro}`, the Google button (AL-4), "or", Email, New password, show-password button, "Create account" (primary), `{copy.auth.signUp.haveAccount}` link to `/login`, footer.
2. **Email** and **New password** only. No name, phone, birth date or marketing checkbox. The sentence `{copy.auth.signUp.consent}` (with the link `{copy.auth.signUp.privacyLink}`) sits under the button. It is a notice, not a checkbox.
3. Validation runs on submit. Email format is also checked on blur. Errors per AG10 (`emailRequired`, `emailInvalid`, `passwordRequired`, `passwordShort`).
4. **On success the screen replaces itself** with **Check your email**. Same screen for a new email and one that already has an account.
5. **Check your email:** `<h1>` `{copy.auth.confirmEmail.title}`; `{copy.auth.confirmEmail.body}` with the typed address shown as text; secondary button `{copy.auth.confirmEmail.resend}` with the cool-down text; text link `{copy.auth.confirmEmail.change}` (back to the form, email kept, SC 3.3.7); `role="status"` announces `{copy.auth.confirmEmail.resent}` once per send. Under the body, two lines that are the same for everyone, so they reveal nothing and a client who never gets an email isn't stranded:
   - `{copy.auth.confirmEmail.noEmail}`, with "signing in" and "reset your password" as links.
   - `{copy.auth.confirmEmail.tabNote}`: the link may open in a new tab or another browser, and that is fine.
6. **Resend** stays disabled for the cool-down; when it ends, one polite announcement. Rate-limit failures use `{copy.auth.errors.tooManyAttempts}`.
7. Leaving and coming back does **not** restore the email from storage (no PII in storage); the browser's own form restore is fine.
8. Offline: AF.
9. **Closed state (flag off):** `<h1>` `{copy.auth.signUp.closedTitle}`; one sentence `{copy.auth.signUp.closedBody}`; primary `{copy.auth.common.book}` (absolute link to the main site's booking page); secondary link "Sign in" to `/login`. **No form.** It must not tell a visitor how to get access: no "invite", no "later", no "ask Daniella". The flag lets the owner close sign-ups later.
10. Google sign-up with the flag off: AC-6.
11. **AS-14.** A user who is signed in **in this tab** and navigates to `/signup` inside the app goes to `/account` with no form flash. A cold load has no session (R-23), so it always shows the form.
12. **Gates before sign-ups open (R-31, R-32; Tess and Conrad confirm each, in this order):**
    1. Custom SMTP is set and its email limit raised (Supabase's default sender reaches only team members, at 2 per hour).
    2. The privacy notice "Your account" section is published (Dawn drafts it, a professional reviews it).
    3. `{privacyEmail}` and `{deletionDays}` have owner answers. No placeholder may ship.
    4. The owner's account exists and is `super_admin` (R-32). This guards against someone pre-registering her address.
    5. "Confirm email" **and** "Confirm phone" are on.
    6. The iPhone device check (AP-8) is recorded.
    7. The owner has chosen what happens to accounts that never confirm.
13. **Abuse risk to tell the owner.** Custom SMTP defaults to about 30 emails an hour. A bot flooding sign-ups could use that up and block her own reset or confirmation emails. Nell and Jana raise the quota. The Free plan's pause (after about 7 days of low activity, *unverified*) now blocks client sign-in too. Booking is unaffected, and `auth.unavailable` links to Book.

### AL. Sign in (public `/login`, `auth.html`; clients only)

States: idle, submitting, error, signed-in redirect.

1. Focus order: skip link, header, `<h1>` `{copy.auth.login.title}` ("Sign in"), the Google button, `{copy.auth.login.or}`, Email, Password, "Show password", `{copy.auth.login.forgot}`, "Sign in" (primary), `{copy.auth.login.noAccount}` (always rendered while sign-ups are on, hidden when the flag is off), footer. **No "Studio sign-in" line** (PL-5). DOM order equals visual order (SC 1.3.2, 2.4.3); never reorder with CSS alone. The auth site cannot be installed (R-37), so there is no separate "standalone" order.
2. Email and password per AG7. A password manager fills both with one action.
3. **Failure** → summary `{copy.auth.errors.badCredentials}` plus the "Reset your password" link and `{copy.auth.login.resendConfirm}`. Focus on the summary. The email stays filled in. See Q9 point 3 for AL-3b.
4. **Continue with Google.** The visible text is exactly `{copy.auth.login.google}` = **"Continue with Google"**. Official style and logo as published by Google: standard-colour "G", no recolouring, no stretching. Sable does not restyle it; Piper builds it from Google's spec. Our rules on top: height at least 44 px; the accessible name is its visible text; the logo is `aria-hidden`; a `:focus-visible` ring (3 px, 3:1) outside Google's own border.
5. Tapping it starts a **top-level navigation**. Show `role="status"` text `{copy.auth.google.opening}` and disable the button for the round trip. On Back, `pageshow` with `persisted` enables it again.
6. `{copy.auth.login.forgot}` goes to `/auth/forgot-password` with the typed email carried over **in memory** (not in the URL, SC 3.3.7).
7. A user signed in **in this tab** who opens `/login` inside the app goes to `next` or `/account` with no form flash.
8. **Session-ended variant:** when `/account` loses its session during a visit (a failed refresh, a sign-out elsewhere), go to `/login?next=/account` with the status `{copy.auth.session.expired}` above the form. A **cold load or reload** of `/account` shows the sign-in with **no** reason line, because the visitor didn't lose anything they had.
9. Sign in always ends at `/account` (or `next`). There is no second step, no code and no unlock on this page.
10. Rate limit: `{copy.auth.errors.tooManyAttempts}`; the submit re-enables with no timer.
11. Provider outage or a paused project: `{copy.auth.unavailable}`, then `{copy.auth.unavailable.booking}`, then a link `{copy.auth.common.book}`. The same on `/signup`. Never mention the pause or the plan to clients. Not a dead end.
12. Keyboard (Enter submits from either field, Esc does nothing), targets, 200% text and 320 px reflow per AG.
13. If the sign-ups flag is ever off, the Google button, "or" divider and "New here?" line stay for existing accounts. A new Google user gets the closed state (AC-6).

### AL-C. Console sign-in (`/console`, `console.html`; R-24)

States: idle, opening Google, returning, error, signed out for a reason (idle, 8 h, signed out elsewhere).

1. **AL-C-1.** `/console` and `/console/*` with no session in memory show this screen **in place**. The URL doesn't change, and no Supabase call happens until the user taps Google.
2. **AL-C-2. Content, in focus order:** skip link, header, `<h1>` `{copy.auth.login.studio}` ("Studio sign-in"), a `role="status"` slot (empty, or the reason of AL-C-8), the Google button, `{copy.auth.console.reloadNote}`, the link `{copy.auth.console.notStudio}` ("Not the studio owner? Go to the home page"), footer. **There are no email or password fields, no "or", no "Forgot your password?", no "Create an account" and no MFA words.** The Google button spec is the same as AL-4, so muscle memory carries over (SC 3.2.4).
3. **AL-C-3.** The accessible name of the button is `{copy.auth.login.google}`. Tess's check: the Google button appears **only** in the signed-out state of the console, never on any screen after sign-in (unlock, not-owner, console, sheets).
4. **AL-C-4. Reload and new tab sign in again.** The session is memory only (R-23), so a reload, a new tab or a restored tab always shows this screen, and with Google it means a round trip, then the unlock (AU). `{copy.auth.console.reloadNote}` says so before the user taps. Back and forward show this screen too. Nothing sensitive is in the page history.
5. **AL-C-5.** After the Google return the console calls `GET /api/console/agents`. The result is 200 (the console), 403 `role_required` (AN), 403 `unlock_required` (AU) or a failure row (AE).
6. **AL-C-6.** There is no credential error here. Failures belong to Google or to the exchange (AL-C-11). Rate limit: `{copy.auth.errors.tooManyAttempts}`. Outage: AE. Offline: AF.
7. **AL-C-7.** There is no "Forgot your password?" on this screen. If she forgets the **console** password, no screen can fix it: the owner changes `CONSOLE_PASSWORD_HASH` in the auth site's environment, following the runbook (Nell and Quinn name the steps). Changing it cancels every unlock (R-25 `pwv`).
8. **AL-C-8. Reason line:** after an idle sign-out, the 8 h limit or a global sign-out elsewhere, the screen shows the reason in the status slot and focus goes to the `<h1>`. The reason is a status line, not an alert.
9. **AL-C-9.** Refuses to run in a window opened from another page (`window.opener` set): show only `{copy.auth.console.openerBlockedTitle}` and `{copy.auth.console.openerBlockedBody}`. No Google button, no Supabase call.
10. **AL-C-10.** Keyboard, targets, 200% text and 320 px as AG.
11. **AL-C-11. Google return on the console (`/console/callback`, inside `console.html`).**
    - Tapping Google shows the status `{copy.auth.google.opening}`, disables the button, and re-enables it on `pageshow` with `persisted`.
    - The return states reuse the AC strings and keep the single console title: loading, cancelled, error, slow, used, missing verifier. Each ends in this same sign-in screen (no navigation) with a primary "Try again". The cancelled and error texts here have **no "email" fallback**: `{copy.auth.console.callback.cancelled}`.
    - The PKCE verifier is the only thing stored (tab `sessionStorage`, key `pb-pkce-console`). It is read and deleted before the exchange, and refused if older than 5 min (R-23). A fragment token is refused and cleared.
    - Success calls `GET /api/console/agents` and follows the AE table. There is no intermediate page, and it never goes to `/login`.
    - Never display the Google name, photo or email.
    - A signed-in user who is not the owner lands on AN, never on an error.
    - If the sign-ups flag is off and the Google user is new, show the closed state with `callback.closedTitle`. Don't say the account wasn't recognised.

### AU. Unlock screen (`/console`, `console.html`; R-25)

Shown when `GET /api/console/agents` returns 403 `unlock_required`: the owner is signed in with Google and is `super_admin`, and has not typed the console password in this session (or the record is older than 8 h, or the password hash changed).

1. **Who sees it.** Only an already-verified `super_admin`. The role check runs before the unlock check (V2-C1 step 5 before 6), so **a client account never sees this screen**: it gets AN. Nothing from the console is shown, loaded or announced before a 200 (AE-6). The page title is the single console title.
2. **Content, in focus order:** skip link, header, `<h1>` `{copy.auth.unlock.title}`, a `role="status"` slot, `{copy.auth.unlock.body}`, **one field** `{copy.auth.unlock.label}` ("Console password"), the hint `{copy.auth.unlock.hint}` (tied with `aria-describedby`), "Show password", primary **"Unlock"** (`{copy.auth.unlock.submit}`), secondary "Sign out" (`{copy.auth.logout.button}`), footer. One primary action.
3. **Field.** `type="password"`, `autocomplete="current-password"`, `required`, paste and managers allowed (SC 3.3.8), a Show password toggle, no `maxlength` below 1,024. **Hidden username field (my call):** include one visually hidden, `readonly`, `tabindex="-1"`, `aria-hidden="true"` text input with `autocomplete="username"` and the fixed value "Studio console". It gives password managers a stable item to save and fill, and it holds no personal data. It is never read aloud and never reachable by keyboard. *Unverified:* whether managers pair it correctly and whether they scope the item to the exact host (owner and Bastian check at setup, plan §7.6). If a manager offers a client login here, remove the field and accept a password-only item.
4. **Submit** (`POST /api/console/unlock` with `{ password }`): the button reads `{copy.auth.unlock.working}` ("Unlocking…"), `aria-busy="true"`, and a polite status says the same. A **204** is followed by `GET /agents` again. A 200 shows the console and moves focus to the console `<h1>`. The password is never stored, logged, put in a URL or kept after the screen unmounts.
5. **Wrong password, lockout, and "not signed in with Google" are one outcome.** 403 `password_failed` shows **one** message, `{copy.auth.unlock.failed}`, in the summary (`role="alert"` once, focus on the summary). The input is **kept** (SC 3.3.7) and focus returns to the field from the summary link. The text never says whether the cause was a wrong password or a lockout. *Optional, Bastian confirms:* after the third failure in a row, add `{copy.auth.unlock.failedRepeat}` ("Still not working? Wait a few minutes before you try again.").
6. **Other results:**
   - 429 (unlock is 5 per 60 s per IP): `{copy.auth.errors.tooManyAttempts}`; the button re-enables with no timer.
   - 503 `auth_unavailable`: stay on this screen with `{copy.auth.unavailable}`, button re-enabled (the fault is ours, not the password).
   - 401 `session_expired`: the 8 h screen. 401 `unauthorized`: the Google sign-in with `{copy.auth.session.expired}`. 403 `role_required`: AN.
   - 403 `unlock_required` **again** after a 204 (AE-4): the server-failure screen, not a second prompt.
7. **Sign out** calls `POST /api/console/lock` first (best effort), then a **global** sign-out (local when offline), and shows AL-C with `{copy.auth.logout.done}` (AO-2).
8. The 30 min idle timer (AO-6) runs on this screen as on the console. The warning dialog and sign-out apply here too.
9. Offline: AF (the Unlock button is disabled with the reason in text, the typed value is kept).
10. Keyboard: Enter submits, Esc does nothing. 44 px targets. 200% text and 320 px as AG.

### AO. Sign out

1. Sign out is a button (not a link) named `{copy.auth.logout.button}` ("Sign out"), at least 44 px, in these places only: `/account`, the console header, the unlock screen (AU) and the not-owner screen (AN). No confirmation dialog.
2. On tap: clear the session in this tab immediately, call `POST /api/console/lock` first **when on the console** (best effort), then request a **global** sign-out (`signOut({ scope: "global" })`). A lock that fails (offline, 5xx) never blocks sign-out; the reaper deletes unlock records older than 8 h.
   - **From `/account`:** go to `/login` with status `{copy.auth.logout.done}` ("You're signed out."), focus on the `<h1>`.
   - **From the console:** the same page shows the Google sign-in (AL-C) with the same status line. No navigation, so the console's in-memory data is gone by construction.
3. **Offline, or the global request fails:** the local session is still cleared, and the status line is `{copy.auth.logout.local}` ("You're signed out on this device."), never a false "everywhere". Sign out works offline locally.
4. After sign-out on `/account`, Back must not show a signed-in page: protected pages re-check the session on `pageshow`.
5. **Silent expiry mid-task (console):** a refresh failure or 401 while the console is open shows `role="alertdialog"` with focus trapped and one action, "Sign in again", which shows the Google sign-in on the same page. The **unsent chat draft, the open job id and the open proposal id are kept in page memory** and restored after the next successful sign-in **and unlock on that page** (SC 3.3.7). A reload, a new tab or a closed tab loses them (AL-C-4).
6. **Idle sign-out (R-6).** "Idle" means no pointer, key, touch or scroll in the console for 30 min. Automatic polling and streaming don't count as activity.
   - At **28 min** show `role="alertdialog"` `{copy.auth.console.idleWarnTitle}` / `{copy.auth.console.idleWarnBody}` with a primary "Stay signed in" (`{copy.auth.console.idleStay}`) and a secondary "Sign out". Focus goes to the dialog heading. "Stay signed in" resets the timer. This warning is a Wren addition so the limit can be extended (SC 2.2.1); Bastian confirms it adds no risk.
   - At **30 min** the console calls `POST /api/console/lock` (best effort), wipes the memory client and replaces the console with AL-C and the status `{copy.auth.console.idleSignedOut}`. Unsent draft text and open ids stay in page memory as in AO-5. Transcript and proposal content are removed from the DOM. A job already running keeps running on the server; after signing in and unlocking again the console shows its current state if the job id is in memory.
7. If the console holds unsent draft text, `beforeunload` shows the browser's own leave-page confirmation. Never when nothing is unsent.

### AR. Forgot password, email, reset (clients, public pages)

1. **`/auth/forgot-password`:** `<h1>` `{copy.auth.reset.title}`; `{copy.auth.reset.intro}`; Email (prefilled if known, in memory); primary `{copy.auth.reset.submit}` ("Send reset link"); text link "Back to sign in" (`{copy.auth.callback.backToLogin}`).
2. On submit the screen shows **Check your email** with `{copy.auth.resetSent}`, identical for every address, plus a resend button (cool-down per Q9 point 4). It also works for an account created with Google, which is how its owner sets a first password.
3. **The email link** opens `/auth/confirm` or `/auth/reset-password` on `<auth-host>` (Jana picks the call order; both are on the redirect allow-list, R-22). **Nothing is consumed on page load**, because mail scanners can burn a one-time link (AC-10). The new-password form shows at once: `<h1>` `{copy.auth.reset.new.title}`; one field `{copy.auth.reset.new.label}` (`new-password`, rules text AG9, show-password button); primary `{copy.auth.reset.new.submit}`. The verify and the password update both run on submit.
4. **Success (R-34).** The recovery session is a normal one. A reset always ends on `/account` with `{copy.auth.reset.done}`, in this tab. There is no authenticator case and no "studio" step. The owner has no Supabase password for the console, so she never needs a reset to reach it.
5. **Expired, used or invalid link:** `<h1>` `{copy.auth.reset.expiredTitle}`; `{copy.auth.reset.linkExpired}`; primary `{copy.auth.reset.requestNew}` (email carried over in memory); no technical detail.
6. A weak or rejected password shows the rule text in the summary, keeps the input, and focuses the field: `{copy.auth.errors.passwordShort}` for length, `{copy.auth.errors.passwordRejected}` for any other Supabase refusal.
7. Every done and expired screen offers an in-page way out (AP-5): "Back to sign in" or "Book a session".

### AC. Google callback and email confirm (`/auth/callback`, `/auth/confirm`; the console's own return is AL-C-11)

1. **Loading:** title "Signing you in · Daniella Beltram Photography"; `<h1>` `{copy.auth.callback.loading}` ("Finishing sign-in…"); spinner `aria-hidden` plus a `role="status"` sentence. No layout shift. Maximum wait before the timeout state: 10 seconds.
2. **Success:** no intermediate page. Go straight to `next` (safe relative) or `/account`. Focus on the new `<h1>`. **Never to `/console`.**
3. **Cancelled** (user closed Google's screen): `<h1>` `{copy.auth.callback.cancelledTitle}`; `{copy.auth.callback.cancelled}`; primary `{copy.auth.callback.retry}` (to `/login`). `role="status"`, not an alert.
4. **Error** (state mismatch, code exchange failed, missing verifier, network): `<h1>` `{copy.auth.callback.errorTitle}`; `{copy.auth.callback.error}`; primary `{copy.auth.callback.backToLogin}`; the reference `{copy.auth.errors.reference}`. `role="alert"` once. Never show provider error text. Never auto-retry. If Kit's iPhone check shows a Google return can fail in an in-app view, add the secondary `{copy.auth.pwa.copyLink}` (AP-3).
5. **Timeout** after 10 s: the Error screen with `{copy.auth.callback.slow}` as the first sentence.
6. **Sign-ups flag off, new Google user:** `<h1>` `{copy.auth.callback.closedTitle}` (same words as `signUp.closedTitle`), `{copy.auth.signUp.closedBody}`, primary `{copy.auth.common.book}`. It must not say "your Google account was not recognised".
7. **Already used or expired code, or a reload of the callback:** `<h1>` `{copy.auth.callback.usedTitle}` with a primary "Sign in". No blank page, no redirect stack. A reload also finds no verifier, which is the same state.
8. The callback never displays the Google name, photo or email.
9. Never mount console code on the callback or any `/auth/*` page (a separate entry, R-21).
10. **AC-10. `/auth/confirm` must not use up a one-time link on page load alone.**
    - Show `<h1>` `{copy.auth.confirm.title}` ("Confirm your email") and a primary button `{copy.auth.confirm.button}` ("Confirm my email"). `verifyOtp` runs on the tap. The recovery link follows the same rule (AR-3).
    - On success show `{copy.auth.confirm.done}` ("Your email is confirmed. You're signed in."), then go to `/account` (AX-1). The session exists in this tab only.
    - An expired or used link shows the AR-5 screen.

### AE. Console entry states (R-7, R-8, R-25, R-27)

`console.html` decides which screen to show from the **result of `GET /api/console/agents`** (no `/me` route). The server order is V2-C1: a 401 wins over a 403, and **the role is checked before the unlock**, so a non-owner never learns the unlock exists.

1. **Table (Tess tests every row; zero console data may be in the DOM or in the network response for any non-200 row):**

| Result | Screen | Heading, announcement, focus | Copy |
|---|---|---|---|
| No session in memory | Google sign-in (AL-C); no request is made | `<h1>`, no announcement | `auth.login.studio` |
| **200** | The console | console `<h1>`, focus on it | none (v1 console) |
| **403 `role_required`** | **Not-owner** (AN) | `<h1>`, focus on it | `auth.notOwner.*` |
| **403 `unlock_required`** | **Unlock screen** (AU) | `<h1>`, focus on the field's `<h1>` first, then Tab | `auth.unlock.*` |
| **401 `session_expired`** | "Signed out after 8 hours": explanation and primary "Sign in again" (to AL-C) | `<h1>`, `role="status"` | `auth.console.sessionLimitTitle`, `auth.session.expired`, `auth.console.sessionLimit` |
| **401 `unauthorized`** | Google sign-in with the status line (for example after a global sign-out elsewhere) | `<h1>`, `role="status"` | `auth.session.expired` |
| **503 `auth_unavailable`** (the Auth server, the role read or the unlock record) | **Server-failure screen**, not the user's fault: "Try again", `role="alert"` | `<h1>`, alert once | `auth.console.checkFailedTitle`, `auth.unavailable` |
| 403 `forbidden`, 429, any other 5xx or an unexpected body | Same server-failure screen with `auth.errors.generic` (429: `auth.errors.tooManyAttempts`) | as above | as above |
| Network error, offline | Server-failure screen with `auth.errors.network`, or AF-5 if the browser reports offline | as above | |

| Result of a POST | Where it is handled |
|---|---|
| `POST /unlock` **204** | Call `GET /agents` again: 200 shows the console (AU-4) |
| `POST /unlock` 403 `password_failed` | Inline on AU (AU-5) |
| `POST /lock` **204** | Sign-out continues (AO-2). A failed lock never blocks it |
| `POST /proposals/:id/approve` 403 `password_failed` | Inline on the sheet (AM-R-5) |
| any route 403 `unlock_required` | Close any sheet, show AU. Unsent draft and open ids are kept in memory (AO-5) |
| any route 403 `role_required` | Close any sheet, show AN (AN-8) |

2. **Server-failure screen:** `<h1>` `{copy.auth.console.checkFailedTitle}`; the body from the table; primary "Try again" (repeats the same call); secondary "Sign out". It **never** says "not allowed", "permission" or "access". It must look different from AN (calm error styling by Sable) so a failure is never mistaken for a refusal.
3. **8 hours:** the server ends every session 8 h after the first sign-in factor, even while the user is active (V2-C1 step 3b). The screen says so in plain words (`auth.console.sessionLimit`). Unsent draft text and open ids are kept in page memory (AO-5).
4. **Unlock loop guard.** After a 204 from unlock, the console calls `GET /agents` again. If it returns 403 `unlock_required` a second time, show the server-failure screen, not a third password prompt (for example, a record that can't be read back).
5. The screens in this table show **no navigation, agent names, job counts or any console data**. Console chat, proposals and job code load only after a 200 (AN-5).
6. **Nothing is shown before a 200.** The unlock screen and the not-owner screen contain only their own text.

### AN. Signed in but not the studio owner (`/console`)

**This is now the common case, not a rare corner.** Every client who signs up and then types `/console` lands here. Tess tests it with a plain synthetic client account (`Test Client`).

1. A signed-in user with any role other than `super_admin`, **or no profile row**, **or a failed role read**, sees **the same screen** (the server answers 403 `role_required` for all three): `<h1>` `{copy.auth.notOwner.title}` ("This area is for the studio owner"), `{copy.auth.notOwner.body}`, primary `{copy.auth.notOwner.cta}` ("Go to the home page", an absolute link to the main site), secondary button `{copy.auth.logout.button}`. Same layout, wording, status code and timing for all three cases.
2. **Must not contain:** "role", "admin", "super", "permission" as an explanation, "ask for access", "request access", a form to request access, the owner's name or email, any hint about how a role is granted, or **any mention of a console password, an unlock, Google-only sign-in or a second step**. The footer "Contact Daniella" is the only contact route. (The role check runs before the unlock, so a client never learns the unlock exists.)
3. A signed-out visitor to `/console` is **not** shown AN: they see the Google sign-in (AL-C), which carries `{copy.auth.console.notStudio}` as a way out for a confused client. After Google, a non-owner lands on AN.
4. A network or server failure while checking is a **different** screen (AE-2), because it is not about the user.
5. Console code (chat, proposals, anything beyond the check) is not loaded for a non-owner. The page title is the single console title (AG2).
6. No agent names, job counts or console data in the response a non-owner receives (Quinn and Bastian enforce it server-side; QA checks the DOM and the network).
7. Focus on the `<h1>` on load; the two actions are the only tab stops besides the skip link and footer. A client who taps Sign out here is signed out everywhere (global sign-out). That is acceptable.
8. A role lost mid-session (any call returns 403 `role_required`): close any open sheet and show AN. Draft text and open ids are cleared.
9. **Dependency (R-35).** A flood of authenticated non-owners reaching `/api/console/*` costs REST calls on every request. Bastian's rate-limit item and the W-8 check cover it.

### AM. The Approve sheet (D-004, R-26)

The sheet asks for **one thing**: the console password. It is always asked and always empty when it opens. It is the same typed password as the unlock (AU); only the server treats them differently.

**AM-R. The sheet**

- **R-1. Content, top to bottom:**
  - Sheet title "Approve and deploy".
  - The v1 warning that approving commits to `main` and **deploys the live site now** (D-004, wording unchanged from v1).
  - The file list and diff link.
  - A group with legend `{copy.auth.recheck.title}` ("Confirm it's you"), helper `{copy.auth.recheck.body}`, and the field `{copy.auth.recheck.password.label}` ("Console password") per AG7, with a Show password toggle.
  - The primary button **"Approve and deploy"**, and a secondary "Cancel". One primary action.
- **R-2. Always asked, always empty.** A sign-in or an unlock a minute earlier never counts. Every Approve carries its own proof (R-26, V2-C2), so asking is never redundant, and a sheet that sometimes asks would confuse screen reader users.
- **R-3.** On open, focus goes to the sheet `<h2>` so the warning is read first; then Tab reaches the field. The sheet traps focus, closes on Esc and Cancel (SC 2.5.7, v1 G11), and returns focus to the Approve button.
- **R-4. In flight:** the button reads "Checking…" and then "Deploying…", `aria-busy`, with a polite status. Esc and Cancel work **until the Approve request is sent**; after that the commit is atomic on the server and Cancel is disabled with the reason in text.
- **R-5. Errors (nothing is deployed in any):**
  - **403 `password_failed`** (a wrong password, a lockout, or any other refusal): an inline message `{copy.auth.recheck.wrong}` at the field (`aria-describedby`, `aria-invalid`), focus on the field, the input **kept**. A wrong password counts toward the lockout and takes no lock and makes no GitHub call. The message never says why. A repeat line as in AU-5 is optional.
  - **403 `unlock_required`:** close the sheet and show the unlock screen. The open proposal id is kept in memory and the sheet can be reopened after unlocking.
  - **403 `role_required`:** close the sheet and show AN. Draft and ids are cleared.
  - **401 `session_expired`:** close the sheet and show the 8 h screen. **401 `unauthorized`:** show the Google sign-in.
  - **503 `auth_unavailable`:** the sheet stays open with `{copy.auth.unavailable}` inline and the button re-enabled. Not marked as a failed deploy.
  - **404 (proposal gone), 409 (stale), 422, a failed commit:** the v1 error text. The 404 and 409 checks come **before** the password check on the server, so a stale proposal doesn't burn a lockout attempt. The field is **cleared** after these (a security exception to SC 3.3.7: a verified password is not left in the page).
  - 429: `{copy.auth.errors.tooManyAttempts}`.
- **R-6.** The verification and the Approve happen in one tap, so no time window runs out under the owner.
- **R-7.** Success keeps v1's success screen (commit link, rollback hint). Copy unchanged apart from "Approved by you".
- **R-8.** Enter in the field submits Approve. The field never auto-submits. Targets are 44.
- **R-9.** Removed from earlier drafts: any code field, "Email me a code", "Confirm with Google", the "spent" message and the "leave this page" warning. Nothing leaves the page.

### AF. Offline

1. Auth needs a connection. When the connection drops **while a form is on screen** (public auth pages, the console's Google sign-in, the unlock screen), show a polite banner `{copy.auth.offline}`, and disable the primary button **with the reason in text** (`aria-describedby` tied to the banner, like v1's Pay button). The Google button is disabled the same way.
2. **There is no "save for later" for credentials.** Passwords, the console password and reset requests are never written to IndexedDB, sessionStorage, or any queue. A deliberate difference from the booking form's "Save my request and send it later".
3. When the connection returns, the banner goes away, the buttons enable, and one polite announcement "You're back online" is made. Typed input is kept the whole time.
4. The **booking wizard, planner and Deposit received** pages are on the main site, do not depend on auth, and keep their own offline behaviour. A signed-in or signed-out state never blocks them.
5. **Cold load offline (changed by R-37).** The auth site has **no service worker**, so a first load of an auth or console page offline shows the **browser's own offline page**. There is no fallback to build. This is a known gap, not a dead end that the main app causes: the main site's service worker serves no shell for these paths either, so the 301 or 404 still happens when online. Tess records it in the QA report. Revisit only if the owner wants an auth-site service worker, which needs a new Bastian ruling (R-21).
6. **Console offline** with the page already open: chat, unlock and Approve are disabled, with `{copy.auth.console.offline}`. The console never shows cached console data from a previous session.
7. **Sign out offline** works locally (AO-3).
8. Going offline while the session is valid does not sign the user out. A failed token refresh is retried when back online, and only a real rejection ends the session (AO-5).

### AP. The installed iPhone app and the auth site (rewritten; R-37)

*Kit's iPhone facts are unverified (no official page was reachable). Everything here is conditional on a recorded device check, and the design holds whatever the platform does. Device checks are on a real iPhone only. Android is covered by emulation, which can't prove an OAuth return or link capture, so no Android installed-app claim is made.*

The auth pages are **outside the PWA's scope**: a different origin, no manifest, no service worker, not installable. They are always pages in a browser view.

- **AP-1.** The main app's footer links "Sign in" and "Create account" (PL-1) **leave the app**. Where they open on an iPhone Home Screen app (an in-app browser view or Safari) is *unverified*, and the result of Kit's device check is recorded. Nothing in the app tries to detect or fix it. The links have no `target="_blank"`.
- **AP-2.** `navigator.standalone` and `display-mode: standalone` rules apply on the **main site only** (install suggestion on Deposit received, nothing else). Auth pages **never branch on standalone**: no reordered Google button, no standalone hint. The Google button stays first on `/login` and `/signup`, as AL-1.
- **AP-3. A failed Google return** (missing verifier, failed exchange, error, on `/auth/callback`) uses the AC-4 screen. *Conditional on the iPhone check:* if Google can fail inside an in-app view, the screen also offers, as a secondary button on the public pages only, `{copy.auth.pwa.copyLink}` ("Copy link to open in Safari"), which announces `{copy.auth.pwa.copied}` once. The primary there is "Use email and password" (`{copy.auth.pwa.useEmail}`). I don't assume an "Open in browser" button works. The panel has no timer and never auto-retries. On the console there is **no email fallback**, so a failed return ends at the AL-C Try again button, and the owner uses a browser tab (R-15).
- **AP-4. Email links.** On an iPhone a Mail link opens in Safari, not in the Home Screen app, and the two don't share storage. The installed app **has no sign-in at all** (the main site holds no Supabase client), so there is nothing for the user to "sign in to" back in the app. The confirm and reset screens never mention the Home Screen app and never try to detect it. Dawn's `auth.pwa.emailLinkElsewhere` and my Wave D `auth.confirm.homeScreen` are **not used**: both told the user to sign in inside the app.
- **AP-5.** Every auth screen has an in-page way out, because an in-app view may have no Back button we can rely on. Each shows a visible "Back to sign in", "Book a session" or "Use a different email" link. No auth screen is a dead end. "Book a session" is an absolute link to the main site; whether it opens inside the app or the browser view is part of the AP-1 check.
- **AP-6.** No install prompt on any auth or console page (install education is only on Deposit received). The auth site has no manifest, so none could fire.
- **AP-7.** `mailto:` (the deletion request, Contact Daniella) leaves the page. `/account` loses nothing by that, but note memory-only sessions (AG21): coming back to a reloaded tab means signing in again.
- **AP-8. Manual iPhone check each release.** The Home Screen app and Safari. For each: tap the main site's Sign in link; email sign-in; Google sign-in; the confirmation link from Mail; the reset link; the console in a Safari tab (Google, the unlock, an Approve). Record where each link and each Google return lands (the app, a sheet or Safari), and whether the session exists afterwards. Delete the old Android-device lines.
- **AP-9.** `{copy.auth.pwa.ownerUseBrowser}` is shown above the console's Google button **only if** `navigator.standalone` or `display-mode: standalone` is true there (it can't be installed, so this fires only if the device check shows an in-app view reports it; *unverified*). Otherwise the owner's runbook says: open the studio area in a normal browser tab (R-15).
- **AP-10 (keyboard and autofill).** A sign-up password field gets the iCloud Keychain suggestion. A strong suggested password must satisfy the 12-character rule. Paste always works. The unlock password field gets the manager prompt too (AU-3).

### AX. Account page (`/account`)

1. **AX-1.** `<h1>` `{copy.auth.account.title}` ("Your account"); the email as text; a **primary** link `{copy.auth.common.book}` ("Book a session", an absolute link to the main site). Clients come here to book, not to sign out. Sign out is a secondary button (AO). After email confirmation the status `{copy.auth.confirm.done}` shows above.
2. **AX-2.** No role, no id, no avatar, no Google name, no provider names displayed. **No link to the studio area** (a link would tell every user it exists and invite a role guess).
3. **AX-3.** Signed-out visitors, and any cold load or reload, go to `/login?next=/account` (AL-8).
4. **AX-4. Removed.** The console header has no "Account" link: the sessions are separate and memory-only, so it would only ask the owner to sign in twice.
5. **AX-5.** The session lives in this tab's memory. `{copy.auth.account.reloadNote}` says so under the email: "For your safety, you'll sign in again if you reload or close this page." (Reverses my earlier "expected, needs no message": with memory-only sessions on a screen clients will reload, silence would read as a bug.)
6. **AX-6. Privacy.** A link `{copy.auth.account.privacyLink}` to the "Your account" section of the privacy notice on the main site. No role, id, avatar, Google name or provider is shown.
7. **AX-7. Deletion request.**
   - The section keeps `{copy.auth.account.deleteHeading}` and `{copy.auth.account.deleteInfo}`.
   - A button-styled `mailto:` `{copy.auth.account.deleteButton}` ("Email a deletion request") opens the mail app with the subject "Delete my account" and the body "Please delete my account." No personal data is prefilled.
   - The address is also shown as text, for desktops without a mail app.
   - The app holds no key to delete users (D-009), so the owner deletes in the Supabase dashboard. **Never a Netlify form** for this: it would put account data in Forms, against the privacy-pii rule.
   - `{copy.auth.account.deleteBookings}` tells the client that deleting the account does not delete session requests already sent.
   - `{privacyEmail}` and `{deletionDays}` are owner answers and launch gates.

---

## 5. WCAG 2.2 AA by success criterion

| SC | Where | Requirement |
|---|---|---|
| **1.3.1, 1.3.5** | AG7 | Real `<label>`, `<fieldset>`/`<legend>` where grouped, `autocomplete` tokens on email and passwords |
| **1.3.2, 2.4.3** | AL-1 | DOM order equals visual order. No standalone-only reorder exists any more (AP-2) |
| **1.4.1** | AG9, AC-3, AN | Rules and errors are text first; never colour alone; AN and the server-failure screen differ by words and layout, not colour |
| **1.4.3, 1.4.11** | AG17, AL-4 | Text 4.5:1, UI parts and focus ring 3:1, measured over the auth card background; Google's artwork is Google's |
| **1.4.4, 1.4.10** | AG | 320 px and 200% text, no horizontal scroll; copy +30% fits |
| **2.1.1, 2.1.2** | All | Everything by keyboard; sheets and the idle dialog trap and release focus; Esc closes sheets |
| **2.2.1 Timing Adjustable** | AO-6, AE-3, AG20 | 30 min idle sign-out has a 2 min warning with "Stay signed in"; the 8 h limit is explained on return; the unlock and Approve password have no time limit; no other limits |
| **2.4.1, 2.4.2, 2.4.3, 2.4.6** | AG2, AG13 | Skip link, titles, logical order, headings that describe the screen |
| **2.4.7, 2.4.11** | AG | Visible focus; focus never hidden behind a sticky bar or the on-screen keyboard (`scroll-padding-bottom`, `scrollIntoView` on the error summary) |
| **2.5.3** | PL-7 | The accessible name of a link or button contains its visible text (Dawn's `nav.*.aria` strings are dropped) |
| **2.5.7** | AM-R-3, AO-5, AO-6 | Every sheet and dialog closes or acts with a button; no drag-only action |
| **2.5.8** | AG12, PL-1 | 44 px, floor 24, including the footer links, Google, Copy link, the deletion button |
| **3.2.2, 3.2.3, 3.2.4** | AG, PL-1, AL-C-2 | No context change on input; the footer links and the console Google button are in the same order and place |
| **3.2.6 Consistent Help** | AG3 | "Contact Daniella" at the same footer place on every auth and console screen |
| **3.3.1, 3.3.3, 3.3.4** | AG10, AU-5 | Errors identified, with a suggestion, next to the field or in a summary; no data is lost |
| **3.3.2** | AG, AU | Labels and instructions before the field, required marked in words |
| **3.3.7 Redundant Entry** | AL-6, AS-5, AR-1, AO-5, AU-5 | Email carried between sign up, forgot password and sign in in memory; no confirm-password field; a wrong console password is kept; the chat draft survives a session end on the same page. The one cleared value is the console password after a failed commit (security exception) |
| **3.3.8 Accessible Authentication (Minimum)** | AG5, AG6, AG7, AU-3, AM-R-1 | Paste and managers allowed; no CAPTCHA or puzzle; the owner's Google sign-in is Google's own flow; the console password is one pasteable field |
| **4.1.2, 4.1.3** | AG16, AE | Names and roles for the Show password toggle (`aria-pressed`), buttons, sheets and dialogs; status messages by `role="status"` or `role="alert"` without moving focus |

---

## 6. Screen reader checks (run each release, on a real device)

Record pass or fail and the SC for each. Synthetic accounts only. Delete the old scripts for the code screens: no authenticator exists.

### VoiceOver, iPhone (Safari, and the Home Screen app for the main-site links)

1. **Main-site footer (home, planner, About):** "Account, navigation", then the links "Sign in" and "Create account", in the same place as "Contact Daniella". They are **not** found on the wizard or Deposit received. Nothing announces an account upsell.
2. **Sign in (`/login`):** heading "Sign in" (level 1), "Continue with Google, button", Email "text field", Password "secure text field", "Show password, toggle button, off", "Forgot your password?, link", "Sign in, button", "New here? Create an account". No "Studio sign-in". Autofill from the keyboard bar fills both. Wrong credentials: the alert is read once, focus on the summary heading, the email still filled.
3. **Sign up:** the intro is read before the form; the password rules are read with the field; after submit the "Check your email" heading; the two help lines are links; one "Send the link again" announcement after the cool-down. With the flag off: one heading, one sentence, the "Book a session" button, no form.
4. **Confirm and reset:** `/auth/confirm` reads "Confirm your email" and a "Confirm my email" button, and nothing happens until it is tapped. The "check your email" text is identical for a registered and an unregistered address. `/auth/reset-password` has one password field. No code field is announced anywhere.
5. **Callback:** "Finishing sign-in…" is polite. The cancelled state is not announced as an error.
6. **Console Google sign-in (`/console`):** heading "Studio sign-in", "Continue with Google, button", the reload note, "Not the studio owner? Go to the home page, link". There is no email or password field. "Google" is read in this state and in no later console state.
7. **Unlock:** after Google, the heading "Unlock the studio area" is read, then the body, "Console password, secure text field", "Show password", "Unlock, button", "Sign out, button". The hidden username field is **not** announced and not reachable. A wrong password: the alert is read once, focus on the summary, the password still filled. Nothing says "locked out".
8. **Not-owner:** open `/console` signed in as a plain synthetic client. The heading is read first; the rotor through headings and links finds no role words and no unlock words; the primary link is "Go to the home page".
9. **Server failure:** block the Supabase host. The failure heading and message are read as an alert once, and "Try again" works. Nothing says "not allowed".
10. **Approve sheet:** on open, focus is on the sheet heading and the warning is read; Tab goes to "Console password", "Show password", "Approve and deploy", "Cancel". Swiping past the sheet does not reach the page behind. Cancel returns focus to Approve. A wrong password puts focus on the field with the message read once.
11. **Idle warning:** wait 28 min on a test console (or use a shortened test setting). The dialog is announced, "Stay signed in" keeps the session, and ignoring it signs out at 30 min with the Google sign-in and the status line read.
12. **Reload:** reload the console and `/account`; the sign-in appears, and the reload note was read before the session ended.
13. **Account:** heading "Your account", the email, the primary link "Book a session", the privacy link, "Email a deletion request" as a button-styled link, "Sign out".
14. **iPhone link check (AP-8):** record where the main app's Sign in link opens and whether the Back or Done control returns to the app.
15. **Offline:** airplane mode on a form: the banner is announced once, the primary button reads as "dimmed" with the reason linked.

### TalkBack, Android (Chrome; emulation only)

1. The same as VoiceOver 1 to 15, plus: the password field is announced as an edit box, password; "Show password" reads as a toggle with its state; the user's own manager can fill the fields.
2. Linear navigation reaches "Contact Daniella" at the same position on every auth and console screen (SC 3.2.6).
3. Back gesture on `/auth/callback` after success does not leave a blank or stale signed-in screen (AO-4).
4. Emulation can't prove an OAuth return or link capture: those stay iPhone-only manual checks.

### Desktop keyboard and zoom

Tab order matches section 4 for each screen; Enter submits; Esc closes sheets; 200% text and 320 px width have no clipped text or horizontal scroll; `prefers-reduced-motion` and `prefers-reduced-transparency` give solid, still screens.

### Automated

`@axe-core/playwright` with tags `wcag2a, wcag2aa, wcag21a, wcag21aa, wcag22aa` on every route in section 2 and on each state: error summary, check-your-email, closed (flag off), cancelled, callback error, console Google sign-in, unlock, unlock error, not-owner, server-failure, 8 h screen, idle dialog, Approve sheet, footer links on home, planner and About, offline: 0 violations. Supabase and Google hosts are mocked (Tess). The AE table is a data-driven test: one case per row, asserting the screen heading, the focus target, the announcement role, and that no console data was fetched. Network assertions:
- No call to `mfa.*`, `/auth/v1/factors` or any authenticator endpoint from any route of either entry (AG19).
- The Google button appears only in the console's signed-out state.
- No console data loads for a client account (one test with a plain synthetic client).
- The footer links appear on home, planner and About, and on **no** other main-site page.
- The main bundle imports no supabase-js.
Automated checks do not replace the manual scripts.

---

## 7. Copy slots (Dawn A6, Dawn's Wave D, Kit A8, and Wren drafts)

Rules for all slots: grade-8 reading level; Spanish-ready (+30% length); never "Booked" or "Confirmed" about a session; nothing that reveals whether an account exists or what roles exist; no blame.

**Where the strings live (R-18, R-39).** Every `auth.*` key goes in deny-listed **`src/auth/copy.ts`**; console-only text (the idle dialog, console notes) goes in deny-listed `src/console/**`. The footer labels (`nav.*`) and the privacy notice stay in the proposable `src/content/copy.ts` (R-39). The isolation rule lets `auth.html` and `console.html` import only deny-listed code, so **the existing v1 Approve warning, success screen and rollback hint must be reachable from there too**. *Needs from Piper and Eero:* confirm where those v1 strings live and move or copy them if they sit in a proposable file.

Source column: **D** = Dawn (A6), **DW** = Dawn's Wave D report, **K** = Kit (A8), **W** = Wren draft (Dawn to confirm before paste), **WU** = Wren's unlock and Approve copy for "your console password" (**Dawn confirms at build**), **Fixed** = not editable.

### 7.1 Public links (main site, `src/content/copy.ts`)

| Slot | Text | Source |
|---|---|---|
| `{copy.nav.login}` | Sign in | DW (verb is "Sign in"; the owner wrote "Log in", open question 1) |
| `{copy.nav.signUp}` | Create account | DW (not "Sign up", so the verb stays "Sign in") |
| `{copy.nav.account.label}` | Account | W (the footer nav's `aria-label`) |
| *not used* | `nav.login.aria`, `nav.signUp.aria` (SC 2.5.3), `nav.account` and `nav.signOut` (the main site has no signed-in state) | Dawn's keys, dropped |
| `{copy.privacy.accountPointer}` | How we keep your account details | DW (a link in the footer area of auth pages and AX-6 to the "Your account" section of the privacy notice) |

### 7.2 Sign up

| Slot | Text | Source |
|---|---|---|
| `{copy.auth.signUp.title}` | Create your account | D |
| `{copy.auth.signUp.intro}` | You don't need an account to request a session. An account only lets you sign in to this site. It doesn't hold your date or reserve a time, and Daniella still confirms every date by email. | DW (replaces A6's intro) |
| `{copy.auth.signUp.intro.short}` | You can request a session without an account. Having one doesn't reserve a date. Daniella confirms dates by email. | DW (only if space is tight) |
| `{copy.auth.signUp.password.hint}` | Use at least {minLength} characters. A password manager is welcome. ({minLength} = 12.) | D |
| `{copy.auth.signUp.consent}` | By creating an account you agree to our {privacyLink}. | D |
| `{copy.auth.signUp.privacyLink}` | See how we keep your account details | D |
| `{copy.auth.signUp.haveAccount}` | Already have an account? Sign in | D |
| `{copy.auth.signUp.closedTitle}`, `{copy.auth.callback.closedTitle}` | You don't need an account here | W (flag off only) |
| `{copy.auth.signUp.closedBody}` | You can request a session without one. Start from the booking page. | W |
| `{copy.auth.common.book}` | Book a session | W |
| `{copy.auth.confirmEmail.title}` | Check your email | D |
| `{copy.auth.confirmEmail.body}` | If this email can be used, we sent a link to {email}. Tap it to finish setting up your account. It may take a few minutes. Check your spam folder too. | D |
| `{copy.auth.confirmEmail.noEmail}` | No email after a few minutes? You may already have an account. Try signing in, or reset your password. | W |
| `{copy.auth.confirmEmail.tabNote}` | The link may open in a new tab or another browser. That's fine. You'll be signed in there. | W (replaces my Wave D "open the app" note) |
| `{copy.auth.confirmEmail.resend}` | Send the link again | D |
| `{copy.auth.confirmEmail.resent}` | If this email can be used, we sent a new link. | D |
| `{copy.auth.confirmEmail.change}` | Use a different email | D |
| `{copy.auth.confirm.title}` | Confirm your email | W |
| `{copy.auth.confirm.button}` | Confirm my email | W |
| `{copy.auth.confirm.done}` | Your email is confirmed. You're signed in. | W |
| `{copy.auth.check.running}`, `{copy.auth.check.failed}` | Checking that this request comes from a person… · We couldn't check this request. Please try again. If it keeps happening, contact Daniella. | W (only if a check is ever ruled in, AG5) |

### 7.3 Sign in, console sign-in, sign out, session

| Slot | Text | Source |
|---|---|---|
| `{copy.auth.login.title}` | Sign in | D |
| `{copy.auth.login.studio}` | Studio sign-in | D (the `/console` `<h1>` only; not on `/login`) |
| `{copy.auth.login.google}` | Continue with Google | D; **Fixed** (Google's allowed text; don't reword) |
| `{copy.auth.login.or}` | or | D |
| `{copy.auth.login.forgot}` | Forgot your password? | D (`/login` only) |
| `{copy.auth.login.noAccount}` | New here? Create an account | D |
| `{copy.auth.login.working}` | Signing you in… | D |
| `{copy.auth.login.resendConfirm}` | Send the confirmation email again | W |
| `{copy.auth.errors.emailNotConfirmed}` | Please confirm your email first. We can send the link again. | D (only if AL-3b is confirmed) |
| `{copy.auth.google.opening}` | Opening Google… | W |
| `{copy.auth.logout.button}` | Sign out | D |
| `{copy.auth.logout.done}` | You're signed out. | D |
| `{copy.auth.logout.local}` | You're signed out on this device. | W |
| `{copy.auth.session.expired}` | For your safety you were signed out. Please sign in again. | D |
| `{copy.auth.console.reloadNote}` | For your safety, you'll sign in again each time you open or reload this page. You'll also need your console password. | W (extends the earlier note) |
| `{copy.auth.console.notStudio}` | Not the studio owner? Go to the home page | W |
| `{copy.auth.console.idleWarnTitle}` | Still there? | W |
| `{copy.auth.console.idleWarnBody}` | You'll be signed out in 2 minutes because the page has been quiet. | W |
| `{copy.auth.console.idleStay}` | Stay signed in | W |
| `{copy.auth.console.idleSignedOut}` | You were signed out after 30 minutes without activity. | W |
| `{copy.auth.console.sessionLimitTitle}` | Time to sign in again | W |
| `{copy.auth.console.sessionLimit}` | Studio sessions last up to 8 hours. | W |
| `{copy.auth.console.openerBlockedTitle}` | Open this page on its own | W |
| `{copy.auth.console.openerBlockedBody}` | For your safety, this page can't run in a window opened from another page. Type the address into your browser instead. | W |
| `{copy.auth.console.checkFailedTitle}` | We couldn't open the studio area | W |
| `{copy.auth.console.callback.cancelled}` | You cancelled sign-in with Google. You can try again. | W (no email fallback on the console) |

### 7.4 Unlock and Approve (console password)

All keys here are **WU: Dawn confirms at build.** They say "your console password", never "your password or Google". The v1 Approve warning stays its own block; "Approve and deploy" and "Cancel" keep v1's wording.

| Slot | Text | Source |
|---|---|---|
| `{copy.auth.unlock.title}` | Unlock the studio area | WU |
| `{copy.auth.unlock.body}` | You're signed in with Google. Enter your console password to open the studio area. | WU |
| `{copy.auth.unlock.label}` | Console password | WU |
| `{copy.auth.unlock.hint}` | This is the password you chose for the console. It isn't your Google password. | WU |
| `{copy.auth.unlock.submit}` | Unlock | WU |
| `{copy.auth.unlock.working}` | Unlocking… | WU |
| `{copy.auth.unlock.failed}` | That didn't work. Check your console password and try again. | WU (one message for a wrong password, a lockout and any other refusal) |
| `{copy.auth.unlock.failedRepeat}` | Still not working? Wait a few minutes before you try again. | WU (optional, Bastian confirms) |
| `{copy.auth.recheck.title}` | Confirm it's you | DW |
| `{copy.auth.recheck.body}` | Approving a change updates the live website. To continue, enter your console password. | WU (Dawn's variant A without "or sign in with Google") |
| `{copy.auth.recheck.password.label}` | Console password | WU (same label as unlock) |
| `{copy.auth.recheck.wrong}` | That didn't work. Check your console password and try again. | WU |
| `{copy.auth.recheck.checking}` | Checking… | WU (button label; "Deploying…" is v1's) |

*Not used (Dawn's variant A keys):* `auth.recheck.google`, `auth.recheck.or`, `auth.recheck.googleDifferent`, `auth.recheck.googleCancelled`, `auth.recheck.googleReturn`, `auth.recheck.expired`, and Dawn's `auth.recheck.submit` ("Approve and update the site") and `auth.recheck.cancel` ("Not now"): the sheet keeps v1's "Approve and deploy" and "Cancel". Dawn's variant B (`auth.recheck.code.*`) and my `auth.recheck.google.*`, `auth.recheck.email.*` and `auth.recheck.spent` are also dropped (R-39).

### 7.5 Reset

| Slot | Text | Source |
|---|---|---|
| `{copy.auth.reset.title}` | Reset your password | D |
| `{copy.auth.reset.intro}` | Enter your email. If an account exists for it, we'll send a link to choose a new password. | D |
| `{copy.auth.reset.submit}` | Send reset link | D |
| `{copy.auth.resetSent}` | If an account exists for that email, we sent a link. It may take a few minutes. Check your spam folder too. | D (same string for every address) |
| `{copy.auth.reset.new.title}` | Choose a new password | D |
| `{copy.auth.reset.new.label}` | New password | D |
| `{copy.auth.reset.new.submit}` | Save new password | D |
| `{copy.auth.reset.done}` | Your password is changed. You're signed in. | D |
| `{copy.auth.reset.expiredTitle}` | This link can't be used | W |
| `{copy.auth.reset.linkExpired}` | This link has expired or was already used. Please ask for a new one. | D |
| `{copy.auth.reset.requestNew}` | Send a new reset link | D |

### 7.6 Callback

| Slot | Text | Source |
|---|---|---|
| `{copy.auth.callback.loading}` | Finishing sign-in… | D |
| `{copy.auth.callback.cancelledTitle}` | Sign-in cancelled | W |
| `{copy.auth.callback.cancelled}` | You cancelled sign-in with Google. You can try again, or sign in with your email. | D (public pages only) |
| `{copy.auth.callback.errorTitle}` | Sign-in didn't finish | W |
| `{copy.auth.callback.error}` | We couldn't finish signing you in. Please try again. | D |
| `{copy.auth.callback.slow}` | This is taking longer than usual. | W |
| `{copy.auth.callback.usedTitle}` | This sign-in link was already used | W |
| `{copy.auth.callback.retry}` | Try again | D |
| `{copy.auth.callback.backToLogin}` | Back to sign-in | D |

### 7.7 Not the owner, failure, offline, general

| Slot | Text | Source |
|---|---|---|
| `{copy.auth.notOwner.title}` | This area is for the studio owner | D; **Fixed** phrase |
| `{copy.auth.notOwner.body}` | Planning a session? You can see golden-hour times and book from the home page. | D |
| `{copy.auth.notOwner.cta}` | Go to the home page | D |
| `{copy.auth.unavailable}` | Sign-in isn't working right now. Please try again in a few minutes. | D |
| `{copy.auth.unavailable.booking}` | You can still request a session without signing in. | DW (`/login` and `/signup` only; never mention a pause or a plan) |
| `{copy.auth.offline}` | You're offline. Sign-in needs a connection. Please reconnect and try again. | D |
| `{copy.auth.console.offline}` | You're offline. The studio area needs a connection. | W |
| `{copy.auth.noscript}` | Signing in needs JavaScript. Please turn it on, or contact Daniella. | W |

### 7.8 Errors

| Slot | Text | Source |
|---|---|---|
| `{copy.auth.errors.badCredentials}` | That email and password don't match. Check them and try again, or reset your password. | D (also covers unconfirmed and Google-only accounts, unless AL-3b applies) |
| `{copy.auth.errors.emailRequired}` | Please add your email so we can reach you. | D |
| `{copy.auth.errors.emailInvalid}` | That email doesn't look right. Please check it, for example name@example.com. | D |
| `{copy.auth.errors.passwordRequired}` | Please enter your password. | D |
| `{copy.auth.errors.passwordShort}` | Your password needs at least {minLength} characters. | D |
| `{copy.auth.errors.passwordRejected}` | That password can't be used. Please choose a different one. | W |
| `{copy.auth.errors.tooManyAttempts}` | Too many tries. Please wait a few minutes and try again. | D |
| `{copy.auth.errors.generic}` | Something went wrong on our side. Please try again. | D |
| `{copy.auth.errors.network}` | We couldn't reach the server. Check your connection and try again. | D |
| `{copy.auth.errors.reference}` | Reference: {ref} | W |

*Deliberately unused Dawn keys:* `auth.errors.passwordMismatch` (no confirm field, AG8), `auth.errors.codeRequired` (no code field), `auth.pwa.googleFallback`.

### 7.9 Installed iPhone app (conditional on Kit's device check, AP)

| Slot | Text | Source |
|---|---|---|
| `{copy.auth.pwa.useEmail}` | Use email and password | W (public pages only) |
| `{copy.auth.pwa.copyLink}` | Copy link to open in Safari | W (only if the check shows it helps) |
| `{copy.auth.pwa.copied}` | Link copied. Paste it into Safari. | W |
| `{copy.auth.pwa.ownerUseBrowser}` | For the studio area, sign in from your browser. | K (AP-9, conditional) |

*Not used:* `auth.pwa.googleStandaloneHint`, `auth.pwa.openInBrowser`, `auth.pwa.emailLinkElsewhere`, `auth.pwa.offline` (a duplicate of `auth.offline`) and my `auth.confirm.homeScreen` (the installed app has no sign-in, AP-4).

### 7.10 Account

| Slot | Text | Source |
|---|---|---|
| `{copy.auth.account.title}` | Your account | W |
| `{copy.auth.account.reloadNote}` | For your safety, you'll sign in again if you reload or close this page. | W |
| `{copy.auth.account.privacyLink}` | How we keep your account details | DW |
| `{copy.auth.account.deleteHeading}` | Delete my account | W |
| `{copy.auth.account.deleteInfo}` | Email {privacyEmail} from the address on your account and ask us to delete it. Daniella will delete it within {deletionDays} days and tell you when it's done. Only she can do this, so please email rather than trying to delete it yourself in the app. | DW. `{privacyEmail}` and `{deletionDays}` are **open owner answers**; no placeholder ships |
| `{copy.auth.account.deleteButton}` | Email a deletion request | W |
| `{copy.auth.account.deleteBookings}` | Deleting your account doesn't delete session requests you already sent. If you'd like those deleted too, say so in your email. | DW |

**Removed keys (do not build):** `auth.mfa.*` (enrol, verify, code label, submit, wrong code, code spent, step-up), `auth.stepUp.password.label`, `auth.reset.studioTitle`, `auth.reset.studioBody`, `auth.recheck.google.*`, `auth.recheck.email.*`, `auth.recheck.spent`.

**Fixed UI labels without Dawn keys** (visible words used in the criteria; Dawn adds keys): "Show password", "Hide password", "Stay signed in" (above), "Cancel", "Approve and deploy" (v1 wording), "Try again", "Contact Daniella".

---

## 8. Needs, open items and dependencies

1. **Eero (and Conrad):** commit D-009 amendment A1 before any build (R-19). Confirm that `src/content/site-origins.ts` holds both `AUTH_ORIGIN` and a main-site origin, because the auth site's "Book a session" and "Go to the home page" links need the main origin (R-40 names only the auth host). Confirm where the v1 Approve warning, success screen and rollback hint live (section 7 intro).
2. **Jana:** confirm from official docs and the dev project: (a) Supabase's responses for a duplicate sign-up, an unconfirmed sign-in, and sign-ups off (Q9, AS-4, AC-6); (b) whether the Auth server verifies the password before it reports "email not confirmed" (AL-3b); (c) resend and reset cool-downs; (d) whether the confirm and recovery calls can run on submit only (AC-10, AR-3); (e) linking her first Google sign-in to a dashboard-created user while sign-ups are off (R-32); (f) that MFA can be switched off for every factor type.
3. **Bastian:** (a) confirm the 28 min idle warning adds no risk (AO-6); (b) rule on the optional `unlock.failedRepeat` line (AU-5); (c) confirm "same screen for non-owner, no profile and failed check" (AN-1) and the no-hint list (AN-2); (d) rate-limit answers for authenticated non-owners (AN-9, R-35); (e) rule before any check is added (AG5); (f) rule on an auth-site service worker if the owner ever wants an offline fallback (AF-5); (g) the hidden username field in AU-3 (a fixed non-personal value) and whether password managers scope the console password to the exact host.
4. **Kit:** the iPhone device check (AP-8): where the main app's Sign in link opens, where a Google return and Mail links land, and whether a copy-link button helps (AP-3, AP-9). Keep the main site's service worker rule: no shell for the auth paths (V2-C6).
5. **Dawn:** confirm the WU slots in section 7.4 and the W drafts before paste; decide whether "confirm" in `auth.confirmEmail.*` and `auth.confirm.*` could read as a booking confirmation; the privacy notice "Your account" section (a professional reviews it); the owner answers `{privacyEmail}`, `{retentionPeriod}` and `{deletionDays}`; the sign-in link labels (open question 1); the owner note for the Free-plan pause (runbook); the runbook line for a forgotten console password (AL-C-7).
6. **Piper and Eero:** the closed-sign-ups flag (AS-9); the contract names `401 unauthorized`, `401 session_expired`, `403 role_required`, `403 unlock_required`, `403 password_failed`, `503 auth_unavailable` drive the AE table, and the UI must treat every non-owner reason as AN-1. The auth entries keep the V2-C5 import closure: the footer, Contact Daniella and all auth strings come from deny-listed code.
7. **Sable:** a solid, high-contrast treatment for auth cards (AG17); the Google button spacing and ring on `/login`, `/signup` and `/console` (AL-4, AL-C-2); a calm non-error look for the not-owner screen; a **distinct** look for the server-failure screen (AE-2); the unlock screen and the password field in the Approve sheet; Show password styling.
8. **Tess and Piper:** the auth pages and the Supabase config are deny-listed for console proposals, so they change by human commit only. QA tests assert the screens, the footer links on exactly home, planner and About (PL), the AE table, no MFA call anywhere, and AN with a plain client. Cold-load offline on the auth site is a recorded known gap (AF-5).
9. **Nell and Quinn:** the runbook step for changing `CONSOLE_PASSWORD_HASH` (it cancels every unlock) and for the pause note; the raised email quota and SMTP before sign-ups open (AS-12).
10. **Open questions for the owner (add to plan §7.5 if the orchestrator agrees):**
    - (a) Do you accept that clients gain nothing from an account today (Q13), and that sign-ups cost support time without a benefit?
    - (b) Do you accept signing in with Google, then typing the console password, again on every reload of the studio area, and on a new tab?
    - (c) Do you accept that on an iPhone Home Screen app the Sign in link may open outside the app, and that cold-load offline shows the browser's page on the auth site?
    - (d) The privacy contact email, the days to delete an account, the retention period for unused accounts, and what happens to unconfirmed accounts.
    - (e) "Sign in" and "Create account" (recommended) or the literal "Log in" and "Sign up" (plan §7.5 question 5).
