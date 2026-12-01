# PhotobookingTeam v2 auth: flows and acceptance criteria (Wren)

**Planned (D-009, not built).** Nothing here is v1 behaviour. The v1 console password gate (`docs/plans/v1-acceptance-criteria.md` section C) runs until v2 ships and passes QA and security. These criteria are for Piper (build) and Tess (tests) later.

Status: **Wave B2 applied, 2026-12-01.** Rulings R-3, R-6, R-7, R-8, R-14 and R-18 from `docs/plans/supabase-auth-plan.md` §5.2 and the pinned contracts V2-C1, C2, C5, C6 in `docs/plans/v2-auth-build-plan.md` §3 are applied. Dawn's copy (A6) and Kit's copy (A8) are in §7. Where this file and V2-C1…C10 disagree, the contract wins.

Sources read: `knowledge/ux-designer-apple-hig/` (Apple HIG Entering data, Accessibility, WCAG 2.2 notes, read 2026-11-30 and 2026-12-01), plan §1, §2, §5, build plan §3, Dawn's report A6, Kit's report A8, and the saved Supabase MFA TOTP page (`auth-mfa-totp.md`) and Google branding page (`google-branding-guidelines.md`, page dated 2026-07-07).

*Verified from the saved pages:* Google allows the button texts "Sign in with Google", "Sign up with Google" and "Continue with Google"; the "G" must keep its standard colours; the button may be scaled but not stretched. Supabase's TOTP flow is: sign in (aal1), `listFactors`, no factor means enrol (QR plus a plain-text secret for people who can't scan), a factor means verify.
*Unverified (each gets a build-time check, build plan §6):* what Supabase returns for a duplicate sign-up and for an unconfirmed log in; whether "Allow new users to sign up = off" also blocks a first Google sign-in; whether Supabase refuses a password change from an aal1 recovery session when the account has a verified factor (this decides the reset mechanism, AR-4); installed-PWA Google return on iOS and Android (Kit's device checklist); the Google button's exact padding and size rules (Piper checks the live page).

Prefixes: **AG** auth-global, **AS** sign up, **AL** sign in (AL-1…AL-12 the public `/login`; **AL-C** the console sign-in), **AO** sign out, **AR** reset, **AC** callback and confirm, **AE** console entry states (new in B2), **AN** not-owner, **AM** authenticator (TOTP) and Approve step-up, **AF** offline, **AP** installed PWA, **AX** account page. "44" means at least 44×44 CSS px with a hard floor of 24 (SC 2.5.8). All sample values are synthetic (`owner@example.com`).

**Wording rule from Dawn (A6):** the verb on screen is **"Sign in" / "Sign out"**, never "Log in" / "Log out". Route names (`/login`) and test ids keep "login".

## Rulings applied in this wave

| Ruling | What changed in this file |
|---|---|
| **R-3** | Console sign-in is **email, password, then authenticator code**, inside `console.html` (AL-C, AM). **No Google button on `/console`**, and no Google wording or hint there. Google appears only on `/login` and `/signup` (`auth.html`). The console session lives in memory: a reload or a new tab means signing in again (AL-C-4). Idle sign-out after 30 min (AO-6, R-6). `/login/verify` is gone, and **no MFA prompt ever appears on `/auth/*`** (AG19). A TOTP user's password reset finishes in the studio area or in the Supabase dashboard (AR-4). |
| **R-6** | 30 min idle sign-out in the console UI, with a warning (a Wren addition for SC 2.2.1, AO-6). Sign out is global, local when offline (AO-2, AO-3). 8 h absolute session (AE-3). |
| **R-7, R-8** | The console screen comes from the result of `GET /api/console/agents` (section AE). No `/me` route. Role is checked before MFA, so a non-owner never learns that MFA exists. |
| **R-14** | Sign-ups closed at launch, no public Sign in or Sign up link, `/signup` shows a closed state. **Confirmed: this matches the Wave A text** (Q13 below, AS-9, AL-1). |
| **R-18** | Every `auth.*` string lives in deny-listed `src/auth/copy.ts`; console-only strings live in `src/console/**`. Neither may be a proposable file (§7). |

---

## 1. Answers to the plan's UX questions

### Q9 (UX part): reset and confirmation messages

**Recommendation (unchanged, confirmed by R-14):** every response that could reveal whether an account exists is **one identical message with identical timing and layout**.

1. **Forgot password:** always `{copy.auth.resetSent}` ("If an account exists for that email, we sent a link..."), whether or not the account exists, whether or not sign-ups are open.
2. **Sign up with an email that already has an account** (only while sign-ups are open): the same "Check your email" screen as a new sign-up. Dawn's body already starts "If this email can be used". Jana verifies Supabase's own response is uniform; if not, the client code must not branch on the difference.
3. **Sign in failure** (public `/login` and the console): one message for "wrong password", "no such account", "Google-only account" and "not confirmed": `{copy.auth.errors.badCredentials}`. It carries a "Reset your password" link. **Dawn's `auth.errors.emailNotConfirmed` is deliberately not used**: a separate "please confirm your email" message would show that the account exists. While sign-ups are open, the same message also carries `{copy.auth.login.resendConfirm}`; while they are closed that link is not rendered (the flag is site-wide, so it reveals nothing about any account).
4. **Resend and reset buttons** have a visible cool-down (follow Supabase's real limit). Show it as static text ("You can ask again in 1 minute") and announce **once** when it ends. Never a per-second live countdown.
5. Never show raw provider errors, error codes, user ids or role names. Support needs only a short reference string, `{copy.auth.errors.reference}`, not derived from the account.

### Q13 (UX part): what a client gains from an account, and should the public site show "Sign up"?

**Today a client gains nothing.** Booking is request-based in Netlify Forms (D-002), payment is Stripe's hosted page (D-007), and there is no "my bookings" view because Supabase holds no bookings.

**Confirmed against R-14 (no change needed):**

1. The public site shows no "Sign in" or "Sign up" anywhere: not in the header, tab bar (Book, Planner), footer, home, wizard or Deposit received page. Same rule as the Console in v1 (never in the tab bar, manifest shortcuts or footer).
2. `/login` is reached by typing the address or from a bookmark. `/signup` is built (the owner asked for it) but **closed at launch**: it shows only the closed state (AS-9).
3. When a client-facing feature exists, re-open this question with a real reason. Booking must **never require** an account or a Supabase call (the wizard works if Supabase is down, paused or blocked). The main bundle never imports supabase-js (V2-C5).
4. `/account` is mainly the owner's page, and is built for any signed-in user (AX).

---

## 2. Screen map

| Route | Entry | Screen | Who sees it | In tab bar, footer or manifest |
|---|---|---|---|---|
| `/login` | `auth.html` | Sign in (Google, email and password). **No code step.** | Anyone who types the address | No |
| `/signup` | `auth.html` | Create account, or the closed state | Anyone who types the address | No |
| `/auth/confirm` | `auth.html` | Email link landing (`token_hash` + `verifyOtp`, confirm and recovery) | Link from an email | No |
| `/auth/callback` | `auth.html` | Google callback (loading, error, cancelled) | Redirect from Google through Supabase | No |
| `/auth/forgot-password` | `auth.html` | Ask for a reset link | Anyone | No |
| `/auth/reset-password` | `auth.html` | Set a new password | After the email link | No |
| `/account` | `auth.html` | Email, Sign out, delete-request note | Signed-in users | No |
| `/console`, `/console/*` | `console.html` | Studio sign-in, then (from the `GET /agents` result, AE) the console, enrol, verify, not-owner, or a failure screen | Anyone who types the address sees the sign-in form only | No |

```mermaid
flowchart TD
  L["/login (auth.html)"] -->|email + password| D["/account"]
  L -->|Continue with Google| G["Google, then Supabase"] --> C["/auth/callback"]
  C -->|ok| D
  C -->|cancelled or error| L
  L -->|Forgot your password?| F["/auth/forgot-password"] --> M["Check your email"] --> K["/auth/confirm"] --> R["/auth/reset-password"] --> D
  S["/signup"] -->|open| E["Check your email"] --> K
  S -->|closed| X["Closed state"]
  CO["/console (console.html)"] --> SI["Studio sign-in: email + password"]
  SI --> GA{"GET /agents"}
  GA -->|200| O["Console"]
  GA -->|403 role_required| N["Not-owner (AN)"]
  GA -->|403 mfa_required| LF{"listFactors"}
  LF -->|verified factor| V["Enter code (AM verify)"] --> GA
  LF -->|none| EN["Set up second check (AM enrol)"] --> GA
  GA -->|401 session_expired| T["Signed out after 8 hours"]
  GA -->|503 auth_unavailable| U["Server-failure screen"]
  O -->|Approve| AP["Confirm sheet + fresh code (AM)"]
```

The two entries never share a session. A session made on `/login` (aal1, in `sessionStorage`) is **not** a console session; the owner signs in again on `/console`.

---

## 3. Global rules for every auth screen (AG)

1. All rules in `docs/plans/v1-acceptance-criteria.md` G1-G14 apply (lang, one `<h1>`, landmarks, skip link, focus ring, zoom and reflow, error pattern, live regions, motion, never "Booked" or "Confirmed" about a session).
2. **Titles:** "{Screen} · Daniella Beltram Photography", for example "Sign in · Daniella Beltram Photography". **Every `/console` state** (sign-in, enrol, verify, not-owner, failure, the real console) uses the single title "Studio owner area · Daniella Beltram Photography", so a tab title never signals the user's role.
3. **Consistent help (SC 3.2.6):** "Contact Daniella" (a `mailto:` link) is in the footer at the same place as on every public page. This **changes** v1's exception for the console login: a locked-out owner needs help most there. The auth pages and every console screen before the console itself carry the normal footer, built inside their own entry (no import from the main bundle).
4. **One primary action per screen.** The filled button is the form's submit ("Sign in", "Create account", "Send reset link", "Save new password", "Verify"). The Google button follows Google's button specification (AL-4) and is the only other prominent control. "Forgot your password?" and "New here? Create an account" are text links.
5. **No CAPTCHA, no puzzle, no timed challenge, no "type the characters", no image selection** anywhere (SC 3.3.8). Throttling is Supabase's job (no CAPTCHA at launch, R-14).
6. **Paste and password managers always work.** Never `onpaste` blocking, never `autocomplete="off"` on credential fields, never a custom keyboard, never a split code box.
7. **Field attributes (exact):**

| Field | `type` | `autocomplete` | Other |
|---|---|---|---|
| Email | `email` | `username` on sign in (so managers pair it with the password), `email` on sign up and forgot password (Piper tests with a manager) | `inputmode="email"`, `autocapitalize="off"`, `spellcheck="false"`, `required` |
| Password (sign in, console) | `password` | `current-password` | `required` |
| New password (sign up, reset) | `password` | `new-password` | `required`, `aria-describedby` points at the rules text |
| Authenticator code | `text` | `one-time-code` | `inputmode="numeric"`, `pattern="[0-9]*"`, `maxlength="6"`, `autocapitalize="off"`, `spellcheck="false"`, **one field, not six boxes** |
| Console password (fallback b) | `password` | `current-password` | `required` |

8. **Show password:** every password field has a text button "Show password" / "Hide password" (visible text, `aria-pressed`, at least 44), right after the field in the DOM. Because a reveal exists, there is **no "confirm password" field** (SC 3.3.7). Dawn's `auth.errors.passwordMismatch` is therefore unused. Toggling never clears the value or moves focus.
9. **Password rules are shown before typing**, in text under the label: `{copy.auth.signUp.password.hint}` with `{minLength}` = **12** (V2-C10), read from one constant, never hard-coded twice. Tied to the input with `aria-describedby`. Never colour-only, never validated per keystroke.
10. **Errors** follow v1 G9: inline message per field (`aria-describedby`, `aria-invalid="true"`) **and** a summary at the top (`tabindex="-1"`, `<h2>`, list of links) that takes focus on a failed submit. Failures that belong to no field (wrong credentials, rate limit, outage) use **only** the summary, with `role="alert"` on first appearance. Input is never cleared, including the password after a failed sign in (SC 3.3.7). The one exception is a single-use authenticator code after a failed Approve (AM-13), where clearing is required for security.
11. **Submit button states:** never disabled to enforce validity. Disabled only while a request is in flight (label becomes `{copy.auth.login.working}` "Signing you in…", `aria-busy="true"` on the form, a `role="status"` line says the same) and while offline (AF).
12. **Targets:** every button, link in a form, toggle and input is at least 44 px tall. Text links in running text have at least 44 px of vertical hit area.
13. **Focus management:** when the screen changes inside the app, focus moves to the new `<h1>` (`tabindex="-1"`). On a full page load, don't steal focus.
14. **No PII in the URL, titles, logs or analytics.** The email may be shown on screen (SC 3.3.7) but is never put in a query string. `next` is a same-origin relative path (`src/auth/redirects.ts`, `safeNext`); anything else is dropped silently and the default destination (`/account`) is used. **`next` is never used for the console**: it has its own sign-in.
15. **Never cache or index:** the service worker is network-only for `/console*`, `/auth/*`, `/login`, `/signup`, `/account*` and bypasses any same-origin GET carrying `code`, `token_hash`, `access_token`, `refresh_token`, `error`, `error_code` or `error_description` (V2-C6). Criteria check only visible behaviour: reloading `/auth/callback` after use shows the used state (AC-7), not a blank page.
16. **Status line vs alert:** progress and success use `role="status"` (polite). `role="alert"` is for failures only, once per failure. Never announce per keystroke.
17. **Reduced motion and transparency:** v1 G12 plus `prefers-reduced-transparency` (Sable's solid fallback). Auth cards never use glass behind text that carries a password rule or error.
18. **No JavaScript:** the pages need JS. Show `{copy.auth.noscript}` in a `<noscript>`.
19. **No MFA outside the console (R-3).** `auth.html` never calls `mfa.*`, `listFactors`, `getAuthenticatorAssuranceLevel` or `/auth/v1/factors` and never shows a code field. Tess asserts this by intercepting network calls on every `auth.html` route.
20. **Time limits (SC 2.2.1):** the only time limits are the console's 30 min idle sign-out (with a warning, AO-6) and the 8 h session (announced on return, AE-3). Nothing else expires while the user is typing.

---

## 4. Screens

### AS. Sign up (`/signup`)

States: **closed (launch default, AS-9)**, open, submitting, check-your-email, error.

1. Open state focus order: skip link, header, `<h1>` `{copy.auth.signUp.title}`, `{copy.auth.signUp.intro}`, the Google button (AL-4), "or", Email, New password, show-password button, "Create account" (primary), `{copy.auth.signUp.haveAccount}` link to `/login`, footer. In standalone mode the Google block moves after the form, as in AL-1.
2. **Email** and **New password** only. No name, phone, birth date or marketing checkbox. The sentence `{copy.auth.signUp.consent}` (with the link `{copy.auth.signUp.privacyLink}`) sits under the button. It is a notice, not a checkbox.
3. Validation runs on submit. Email format is also checked on blur. Errors per AG10, using `auth.errors.emailRequired`, `emailInvalid`, `passwordRequired`, `passwordShort`.
4. **On success the screen replaces itself** with **Check your email**. Same screen for a new email and one that already has an account.
5. **Check your email:** `<h1>` `{copy.auth.confirmEmail.title}`; `{copy.auth.confirmEmail.body}` with the typed address shown as text; secondary button `{copy.auth.confirmEmail.resend}` with the cool-down text; text link `{copy.auth.confirmEmail.change}` (returns to the form with the email still filled in, SC 3.3.7); `role="status"` announces `{copy.auth.confirmEmail.resent}` once per send. The resend button is this screen's primary action because it is the only thing the user might need.
6. **Resend** stays disabled for the cool-down; when it ends, one polite announcement. Rate-limit failures use `{copy.auth.errors.tooManyAttempts}`.
7. Leaving and coming back does **not** restore the email from storage (no PII in storage); the browser's own form restore is fine.
8. Offline: AF.
9. **Closed state (R-14, the launch state):** `<h1>` `{copy.auth.signUp.closedTitle}`; one sentence `{copy.auth.signUp.closedBody}`; primary link-styled button `{copy.auth.common.book}` to `/book`; secondary link "Sign in" (`{copy.auth.login.title}`) to `/login`. **No form.** This copy must not tell a visitor how to get access: no "invite", no "later", no "ask Daniella".
10. If the owner turns sign-ups on later, the same route shows the open state with no other code change. The closed state is selected by a build-time or config flag (Eero and Piper decide), and a failed sign-up response of "signups not allowed" must also show AS-9, never a raw error.
11. Google sign-up on a closed project: AC-6.

### AL. Sign in (public `/login`, `auth.html`)

States: idle, submitting, error, signed-in redirect. **There is no code step on this page (R-3).**

1. Focus order in a **normal browser tab:** skip link, header, `<h1>` `{copy.auth.login.title}` ("Sign in"), the line `{copy.auth.login.studio}` ("Studio sign-in"), the Google button, `{copy.auth.login.or}`, Email, Password, "Show password", `{copy.auth.login.forgot}` (text link), "Sign in" (primary), `{copy.auth.login.noAccount}` (**rendered only while sign-ups are open**, hidden when closed), footer.
   Focus order in the **installed app (standalone)**: Email, Password, "Show password", forgot link, "Sign in", `{copy.auth.login.or}`, the Google button, its hint (AP-2), footer (R-15: email and password first, Google second). DOM order equals visual order in both cases (SC 1.3.2, 2.4.3); never reorder with CSS alone.
2. Email and password per AG7. A password manager fills both with one action.
3. **Failure** → summary `{copy.auth.errors.badCredentials}` plus the "Reset your password" link (`{copy.auth.reset.title}`). Focus goes to the summary. The email stays filled in.
4. **Continue with Google.** The visible text is exactly `{copy.auth.login.google}` = **"Continue with Google"**, one of the three texts Google allows (saved branding page). Official style and logo as published by Google: standard-colour "G", no recolouring, no re-drawn logo, no stretching. Sable does not restyle it; Piper builds it from Google's spec. Our rules on top: height at least 44 px (Google allows scaling that keeps the aspect ratio); the accessible name is its visible text; the logo is `aria-hidden`; a normal `:focus-visible` ring (3 px, 3:1) outside Google's own border. Under `prefers-contrast: more` only the surrounding ring and spacing change.
5. Tapping it starts a **top-level navigation**. Show `role="status"` text `{copy.auth.google.opening}` and disable the button for the round trip. If the user returns with Back, the button is enabled again (`pageshow` with `persisted`).
6. `{copy.auth.login.forgot}` goes to `/auth/forgot-password` with the typed email carried over in memory (not in the URL, SC 3.3.7).
7. A signed-in user who opens `/login` is sent to `next` (if a safe relative path) or `/account`, with no flash of the form.
8. **Session-ended variant:** when `/account` loses its session, send the user to `/login?next=/account` with the status line `{copy.auth.session.expired}` above the form.
9. **No second step.** Sign in on `/login` always ends at `/account` (or `next`), whether or not the account has an authenticator. A user with a verified factor is **not** asked for a code here, and the page makes no MFA call (AG19). The studio area is a separate sign-in (AL-C).
10. Rate limit (429 or Supabase's equivalent): `{copy.auth.errors.tooManyAttempts}`; the submit re-enables with no timer.
11. Provider outage or a paused project: `{copy.auth.unavailable}`, with a link `{copy.auth.common.book}` (booking never depends on Supabase). Not a dead end.
12. Targets, keyboard (Enter submits from either field, Esc does nothing), 200% text and 320 px reflow per AG.
13. **Google button while sign-ups are closed:** R-3 puts Google on `/login`, so it stays. It can only work for an account that already exists (AC-6 covers a new Google user). *Open item for Conrad and the owner: hide it while closed?* The criteria are written so one flag can hide the button, the "or" divider and the AP-2 hint together.

### AL-C. Studio sign-in (`/console`, `console.html`; R-3)

States: idle, submitting, error, checking, signed out for a reason (idle, 8 h).

1. **Where:** `/console` and `/console/*` with no session in memory show this form **in place**. No redirect to `/login`, and the URL does not change. The page makes no Supabase call until the user submits.
2. **Content, in focus order:** skip link, header, `<h1>` `{copy.auth.login.studio}` ("Studio sign-in"), a `role="status"` slot (empty, or the reason of AL-C-8), Email, Password, "Show password", `{copy.auth.login.forgot}`, "Sign in" (primary), `{copy.auth.console.reloadNote}`, footer. In standalone mode the line `{copy.auth.pwa.ownerUseBrowser}` is added under the note (AP-9).
3. **No Google button, no "or", no "Create an account", no hint that Google exists** (R-3). An owner who first signed up with Google sets a password with "Forgot your password?" (owner question 7). Tess asserts the string "Google" is absent from the rendered DOM of every console state.
4. **Reload and new tab sign in again.** The session is memory only, so a reload, a new tab or a restored tab always shows this form. `{copy.auth.console.reloadNote}` says so in plain words before the user submits, so it is not a surprise. Back and forward navigation show the form too. Nothing sensitive is in the page history (V2-C5).
5. **Submit:** email and password, AG7 and AG11. On success show `role="status"` `{copy.auth.callback.loading}` and call `GET /api/console/agents`. The screen then follows section AE. A signed-in user at aal1 gets 403 `mfa_required` and goes to AM verify or enrol without the console ever being shown.
6. **Failure:** summary `{copy.auth.errors.badCredentials}`, focus on the summary, email and password kept. Rate limit: `{copy.auth.errors.tooManyAttempts}`. Outage: AE (`auth.unavailable`). Offline: AF.
7. `{copy.auth.login.forgot}` opens `/auth/forgot-password` (a full page load on `auth.html`). Leaving the console loses nothing (nothing is held). After the reset the user comes back to `/console` and signs in with the new password (AR-4).
8. **Reason line:** after an idle sign-out, an 8 h limit or a global sign-out elsewhere, the form shows the reason in the status slot (AO-6, AE-3) and focus goes to the `<h1>`. The reason is only a status line, not an alert.
9. **Refuses to run in a window opened from another page (`window.opener` set):** show only the screen `{copy.auth.console.openerBlockedTitle}` and `{copy.auth.console.openerBlockedBody}`. No form, no Supabase call. This is a rare state and never shown to a normal visit.
10. Keyboard, targets, 200% text and 320 px as AG. Paste and password managers work (SC 3.3.8). The Authenticator code is on the next screen (AM), never on this one.

### AO. Sign out

1. Sign out is a button (not a link) named `{copy.auth.logout.button}` ("Sign out"), at least 44 px, in these places only: `/account`, the console header, the not-owner screen (AN) and the verify and enrol screens (AM). No confirmation dialog.
2. On tap: clear the session on this device immediately, then request a **global** sign-out (`signOut({ scope: "global" })`, R-6).
   - **From `/account`:** go to `/login` with status `{copy.auth.logout.done}` ("You're signed out."), focus on the `<h1>`.
   - **From the console:** the same page shows the studio sign-in (AL-C) with the same status line. No navigation, so the console's in-memory data is gone by construction.
3. **Offline, or the global request fails:** the local session is still cleared, and the status line is `{copy.auth.logout.local}` ("You're signed out on this device."), never a false "everywhere". Sign out works offline locally.
4. After sign out on `/account`, Back must not show a signed-in page: protected pages re-check the session on `pageshow`. The console has no stored session, so there is nothing to show.
5. **Silent expiry mid-task (console):** a refresh failure or 401 while the console is open shows `role="alertdialog"` with focus trapped and one action, "Sign in again", which shows the studio sign-in on the same page. The **unsent chat draft, the open job id and the open proposal id are kept in page memory** and restored after the next successful sign-in **on that page** (SC 3.3.7). A reload, a new tab or a closed tab loses them (AL-C-4).
6. **Idle sign-out (R-6).** "Idle" means no pointer, key, touch or scroll in the console for 30 min. Automatic polling and streaming don't count as activity.
   - At **28 min** show `role="alertdialog"` `{copy.auth.console.idleWarnTitle}` / `{copy.auth.console.idleWarnBody}` with a primary "Stay signed in" (`{copy.auth.console.idleStay}`) and a secondary "Sign out". Focus goes to the dialog heading. Any use of "Stay signed in" resets the timer. This warning is a Wren addition so the limit can be extended (SC 2.2.1); Bastian confirms it adds no risk.
   - At **30 min** the memory client is wiped and the console is replaced by AL-C with the status `{copy.auth.console.idleSignedOut}`. Unsent draft text and open ids stay in page memory as in AO-5. Transcript and proposal content are removed from the DOM (nobody sees them over the owner's shoulder). A job already running keeps running on the server; after signing in again the console shows its current state if the job id is in memory.
7. If the console holds unsent draft text, `beforeunload` shows the browser's own leave-page confirmation (the text is the browser's). Never when nothing is unsent.

### AR. Forgot password, email, reset

1. **`/auth/forgot-password`:** `<h1>` `{copy.auth.reset.title}`; `{copy.auth.reset.intro}`; Email (prefilled if known); primary `{copy.auth.reset.submit}` ("Send reset link"); text link "Back to sign in" (`{copy.auth.callback.backToLogin}`).
2. On submit the screen shows **Check your email** with `{copy.auth.resetSent}`, identical for every address, plus a resend button (cool-down per Q9 point 4). It says nothing about whether the address is registered. It also works for an account created with Google, which is how its owner sets a first password.
3. **The email link** opens `/auth/confirm` (`token_hash` + `verifyOtp`, works in any browser context): skeleton and `role="status"` `{copy.auth.confirm.checking}`. On success it moves to **`/auth/reset-password`** with no flash. On a valid recovery session: `<h1>` `{copy.auth.reset.new.title}`; one field `{copy.auth.reset.new.label}` (autocomplete `new-password`, rules text AG9, show-password button); primary `{copy.auth.reset.new.submit}`.
4. **Success and the TOTP rule (R-3).** The recovery session is aal1 and **`/auth/*` never asks for an authenticator code** (AG19). Two cases, and the build picks the mechanism for the second:
   - **Account without an authenticator, or the save is accepted:** the user is signed in on `auth.html`; go to `/account` with status `{copy.auth.reset.done}`.
   - **Account with an authenticator, where the save needs a second step (build-time check, see the unverified note):** the page shows **no code field and no MFA wording**. It shows `<h1>` `{copy.auth.reset.studioTitle}` and `{copy.auth.reset.studioBody}` with a primary link "Open the studio area" to `/console`, **or** (if the build chooses the dashboard route) the owner resets in the Supabase dashboard and this page never needs the case. Either way the old password stays unchanged until the change is finished. The chosen mechanism and its tests are Bastian's ruling in Wave 4 (build plan §6 item 7).
   - **Tests:** no request to an MFA endpoint on any `auth.html` route; after the finished reset the owner signs in on `/console` with the new password and a code.
5. **Expired, used or invalid link** (at `/auth/confirm` or `/auth/reset-password`): `<h1>` `{copy.auth.reset.expiredTitle}`; `{copy.auth.reset.linkExpired}`; primary `{copy.auth.reset.requestNew}` (to forgot-password, email carried over in memory); no technical detail.
6. A weak or rejected password shows the rule text in the summary, keeps the input, and focuses the field: `{copy.auth.errors.passwordShort}` for length, `{copy.auth.errors.passwordRejected}` for any other Supabase refusal.
7. The reset email's link opens in whatever browser the mail app uses; token_hash links work there, and the done and expired states show `{copy.auth.pwa.emailLinkElsewhere}` under the primary action (AP-4).

### AC. Google callback and email confirm (`/auth/callback`, `/auth/confirm`)

1. **Loading:** title "Signing you in · Daniella Beltram Photography"; `<h1>` `{copy.auth.callback.loading}` ("Finishing sign-in…"); spinner `aria-hidden` plus a `role="status"` sentence. No layout shift. Maximum wait before the timeout state: 10 seconds.
2. **Success:** no intermediate page. Go straight to `next` (safe relative) or `/account`. Focus on the new `<h1>`. **Never to `/console`** (the console has its own sign-in).
3. **Cancelled** (user closed Google's screen; an access-denied style return): `<h1>` `{copy.auth.callback.cancelledTitle}`; `{copy.auth.callback.cancelled}`; primary `{copy.auth.callback.retry}` (to `/login`). `role="status"`, not red, not an alert. The sentence already offers the email route, so it is plain text, not a second button.
4. **Error** (state mismatch, code exchange failed, missing code verifier, network): `<h1>` `{copy.auth.callback.errorTitle}`; `{copy.auth.callback.error}`; primary `{copy.auth.callback.backToLogin}`; the reference (`{copy.auth.errors.reference}`). `role="alert"` once. In standalone mode a missing verifier or failed exchange shows the installed-app panel instead (AP-3). Never show provider error text. Never auto-retry.
5. **Timeout** after 10 s: the Error screen with `{copy.auth.callback.slow}` as the first sentence.
6. **Closed sign-ups with a new Google user:** `<h1>` `{copy.auth.callback.closedTitle}` (same words as `signUp.closedTitle`), `{copy.auth.signUp.closedBody}`, primary `{copy.auth.common.book}`. It must not say "your Google account was not recognised".
7. **Already used or expired code, or a reload of the callback:** `<h1>` `{copy.auth.callback.usedTitle}` with a primary "Sign in" (`{copy.auth.login.title}`). No blank page, no redirect stack.
8. The callback never displays the Google name, photo or email.
9. Never mount console code on the callback or any `/auth/*` page (the console is a separate entry).
10. **`/auth/confirm`** (email links for confirm and recovery) uses AC-1's pattern with `{copy.auth.confirm.checking}`. Confirm success goes to `/account`; recovery success goes to `/auth/reset-password` (AR-3); an expired or used link is the AR-5 screen.

### AE. Console entry states (R-7, R-8, new in B2)

`console.html` decides which screen to show from the **result of `GET /api/console/agents`** (there is no `/me` route). Order of checks on the server is V2-C1: a 401 wins over a 403, and **the role is checked before MFA**, so a non-owner never learns that an authenticator exists.

1. **Table (Tess tests every row; zero console data may be in the DOM or in the network response for any non-200 row):**

| Result of `GET /agents` | Screen | Heading, announcement, focus | Copy |
|---|---|---|---|
| No session in memory | Studio sign-in (AL-C); no request is made | `<h1>`, no announcement | `auth.login.studio` |
| **200** | The console | console `<h1>`, focus on it | none (v1 console) |
| **403 `role_required`** | **Not-owner** (AN) | `<h1>`, focus on it | `auth.notOwner.*` |
| **403 `mfa_required`** | Call `mfa.listFactors()`. A **verified** TOTP factor: **AM verify**. None, or only an unverified one: **AM enrol** | `<h1>`, focus on it | `auth.mfa.*` |
| **401 `session_expired`** | "Signed out after 8 hours": explanation and primary "Sign in again" (to AL-C) | `<h1>`, `role="status"` | `auth.console.sessionLimitTitle`, `auth.session.expired`, `auth.console.sessionLimit` |
| **401 `unauthorized`** | Studio sign-in with the status line (a token the server no longer accepts, for example after a global sign-out elsewhere) | `<h1>`, `role="status"` | `auth.session.expired` |
| **403 `step_up_required`** | Only **Approve** can return it. The confirm sheet stays open with the code field (AM-13). On any other route treat it as the server-failure screen | in the sheet | `auth.mfa.wrongCode` |
| **503 `auth_unavailable`** | **Server-failure screen**, not the user's fault: "Try again", `role="alert"` | `<h1>`, alert once | `auth.console.checkFailedTitle`, `auth.unavailable` |
| 403 `forbidden`, 429, any other 5xx or an unexpected body | Same server-failure screen with `auth.errors.generic` (429: `auth.errors.tooManyAttempts`) | as above | as above |
| Network error, offline | Server-failure screen with `auth.errors.network`, or AF-5 if the browser reports offline | as above | |

2. **Server-failure screen:** `<h1>` `{copy.auth.console.checkFailedTitle}`; the body from the table; primary "Try again" (repeats the same call); secondary "Sign out". It **never** says "not allowed", "permission" or "access". It must look different from AN (calm error styling by Sable) so a failure is never mistaken for a refusal.
3. **8 hours:** the server ends every session after 8 h from the first sign-in factor, even while the user is active (V2-C1 step 3b). The screen says so in plain words (`auth.console.sessionLimit`), so the owner understands it is not a fault. Unsent draft text and open ids are kept in page memory (AO-5).
4. **Enrol/verify loop guard:** after a successful verify or enrol, the console calls `GET /agents` again with the new aal2 token. If it returns 403 `mfa_required` a second time, show the server-failure screen (not a third code prompt).
5. **A half-finished enrolment** (a factor created but never verified, for example after closing the tab) must not trap the owner: the enrol screen starts a fresh enrolment (the build removes the stale unverified factor first) and says nothing about the old one.
6. The screens in this table show **no navigation, agent names, job counts or any console data**. Console chat, proposals and job code load only after a 200 (AN-5).

### AN. Signed in but not the studio owner (`/console`)

1. A signed-in user with any role other than `super_admin`, **or no profile row**, **or a failed role read**, sees **the same screen** (the server answers 403 `role_required` for all three): `<h1>` `{copy.auth.notOwner.title}` ("This area is for the studio owner"), `{copy.auth.notOwner.body}`, primary `{copy.auth.notOwner.cta}` (link to `/`), secondary button `{copy.auth.logout.button}`. Same layout, wording, status code and timing for all three cases; the screen must not branch on the reason.
2. **Must not contain:** "role", "admin", "super", "permission" as an explanation, "ask for access", "request access", "contact the owner to be upgraded", a form to request access, the owner's name or email, or any hint about how a role is granted. The footer "Contact Daniella" is the only contact route. **It must not mention an authenticator, MFA or a code** (the role check comes first, R-8).
3. A signed-out visitor to `/console` is **not** shown AN; they see the studio sign-in (AL-C). After sign in, a non-owner lands on AN.
4. A network or server failure while checking is a **different** screen (AE-2), because it is not about the user.
5. Console code (chat, proposals, anything beyond the check) is not loaded for a non-owner. The page title is the single console title (AG2).
6. No agent names, job counts or console data in the response a non-owner receives (Quinn and Bastian enforce this server-side; QA checks the DOM and the network responses).
7. Focus on the `<h1>` on load; the two actions are the only tab stops besides the skip link and footer.
8. A role lost mid-session (Approve or any call returns 403 `role_required`): close any open sheet and show AN. Draft text and open ids are cleared (they belong to a console view the user may no longer see).

### AM. Authenticator (TOTP): enrol, verify, and the Approve step-up

**Recommendation (plan Q5 (a), R-5):** Supabase TOTP MFA. The owner enrols once; **every console sign-in** then asks for a code (aal2, the console refuses aal1); **Approve** asks for a fresh code (verified within the last 5 minutes, single use, checked on the server). TOTP is free and on by default (plan §5.1). **Fallback (b)** (the v1 step-up password) is AM-17.

**Enrol (shown for 403 `mfa_required` with no verified factor)**

1. Reached only after the server has confirmed the user is the owner (a non-owner gets AN first). `<h1>` `{copy.auth.mfa.enroll.title}` ("Set up a second check") with `{copy.auth.mfa.enroll.body}`, in place of the chat.
2. Steps are a numbered list, in this order: install an authenticator app; scan the QR code **or** copy the setup key; type the 6-digit code. Visible step text; no step depends on the QR image alone (SC 3.3.8).
3. **QR code:** an `<img>` with `alt` = `{copy.auth.mfa.enroll.qrAlt}`. Below it, the **setup key as selectable text** in a `<code>` element with a "Copy setup key" button (`{copy.auth.mfa.enroll.copyKey}`, 44 px; announces `{copy.auth.mfa.enroll.keyCopied}` once with `role="status"`). The owner can finish **on the same phone**, where she can't scan her own screen.
4. **Code field** per AG7 (one field, `one-time-code`, paste allowed), label `{copy.auth.mfa.code.label}`, primary `{copy.auth.mfa.submit}` ("Verify"). Wrong code: `{copy.auth.mfa.wrongCode}`, input kept, focus on the field.
5. **Success:** `role="status"` `{copy.auth.mfa.enroll.done}`, then a state card with primary "Open the studio area" (`{copy.auth.mfa.enroll.open}`); opening it runs `GET /agents` again (AE-4). The setup key and QR are removed from the DOM.
6. No factor is "optional for later" for the owner once D-009 ships: the console stays closed until enrolled. No "skip".
7. One factor is enrolled at launch (a second device is a build-time question for Jana and Bastian, section 8).
8. The setup key and QR are never logged, stored, put in the URL, or shown again after leaving the screen.
9. **Lost phone:** the screens point at "Contact Daniella" (footer); for the owner's own account the fix is removing the factor in the Supabase dashboard (owner question 14). Recovery codes are not assumed.

**Verify (shown for 403 `mfa_required` with a verified factor; replaces the old `/login/verify`)**

9a. `<h1>` `{copy.auth.mfa.verify.title}`; one field `{copy.auth.mfa.code.label}` (AG7); primary `{copy.auth.mfa.submit}`; secondary `{copy.auth.logout.button}`. No auto-submit at six digits. Wrong code: `{copy.auth.mfa.wrongCode}` in the summary, focus on the field, input kept. Rate limit (15 per minute per IP): `{copy.auth.errors.tooManyAttempts}`.
9b. The screen is part of the console page: it makes no `window.location` change, and the code never appears in a URL or storage. After success, `GET /agents` is called again and returns 200.

**Approve step-up (D-004, R-5)**

10. Tapping **Approve** opens the confirm sheet. Content, top to bottom: the sheet title "Approve and deploy" (v1); the v1 warning that approving commits to `main` and **deploys the live site now** (D-004, wording unchanged from v1); the file list and diff link; a group with legend `{copy.auth.mfa.stepUp.title}` ("Confirm it's you"), helper `{copy.auth.mfa.stepUp.body}` and the field `{copy.auth.mfa.code.label}`; the primary button **"Approve and deploy"**; secondary "Cancel". One primary action. (Dawn's helper repeats the live-site warning in softer words; Dawn may trim it, section 8.)
11. The field is **always shown and always empty**, even if the owner verified a code a minute ago: a verification is good for one Approve only (R-5), so asking is never redundant.
12. On open, focus goes to the sheet's `<h2>` so the warning is read first; then Tab reaches the field. The sheet traps focus, closes on Esc and Cancel (SC 2.5.7, v1 G11), and returns focus to the Approve button.
13. **Errors (nothing is deployed in any of them):**
    - **Wrong or expired code** (the verify call fails): inline message `{copy.auth.mfa.wrongCode}` at the field, focus on the field, sheet stays open.
    - **403 `step_up_required`** (replayed, stale or already spent): the sheet stays open, the field is **cleared** (a code is single use, an AG10 security exception), and the message is `{copy.auth.mfa.wrongCode}`. Never a generic failure.
    - **A failed commit** (409 stale, 422) **still spends the code** (V2-C2). The sheet shows the v1 error text, clears the field, and adds `{copy.auth.mfa.codeSpent}` so the owner knows to wait for the next code before trying again.
    - **403 `role_required`:** close the sheet and show AN. **401 `session_expired`:** close the sheet and show the 8 h screen (AE). **403 `mfa_required`:** close the sheet and show AM verify.
    - **503 `auth_unavailable`:** the sheet stays open with `{copy.auth.unavailable}` inline and the button re-enabled. Not marked as a failed deploy.
14. **In flight:** first the code is checked (`role="status"` `{copy.auth.login.working}` is not used here; the label becomes "Checking code…" then "Deploying…", `aria-busy`, polite status). Esc and Cancel work **until the Approve request is sent**; after that the commit is atomic server-side and Cancel is disabled with the reason in text.
15. Success keeps v1's success screen (commit link, rollback hint). Copy is unchanged apart from "Approved by you".
16. Targets and keyboard: all 44; Enter in the code field submits Approve; the field never auto-submits.

**Fallback (b): v1 step-up password just for Approve (only if the build can't prove the `amr` behaviour)**

17. The sheet is identical except the field is `{copy.auth.stepUp.password.label}` ("Studio password", `autocomplete="current-password"`, show-password button, paste allowed, SC 3.3.8). Warning, file list, order, focus and errors are the same. A Google-created owner has no password under (b) unless she sets one. Whether the console keeps its aal2 sign-in under (b) is Eero's and Bastian's call; this file only changes the field.

### AF. Offline

1. Auth needs a connection. When the connection drops **while a form is on screen** (public auth pages and the console's sign-in, verify and enrol screens), show a polite banner `{copy.auth.offline}`, and disable the primary button **with the reason in text** (the same pattern as v1's Pay button, `aria-describedby` tied to the banner). The Google button is disabled the same way.
2. **There is no "save for later" for credentials.** Passwords, codes and reset requests are never written to IndexedDB, sessionStorage, or the service-worker queue. A deliberate difference from the booking form's "Save my request and send it later".
3. When the connection returns, the banner goes away, the buttons enable, and one polite announcement "You're back online" is made. Typed input is kept the whole time.
4. The **booking wizard, planner and Deposit received** pages do not depend on auth and keep their own offline behaviour. A signed-in or signed-out state never blocks them.
5. **Cold load offline:** V2-C6 makes `/console*`, `/auth/*`, `/login`, `/signup` and `/account*` network-only, so a first load offline shows the **browser's own offline page**, not our shell. That would be a dead end. *Needs from Kit and Conrad:* serve one static offline fallback (no auth data, no console data) with `{copy.auth.console.offline}` or `{copy.auth.offline}` and a "Try again" button, without changing the network-only rule. The criteria below assume it; if it isn't built, record it as a known gap in QA's report.
6. **Console offline** with the page already open: chat and Approve are disabled, with `{copy.auth.console.offline}`. The console never shows cached console data from a previous session.
7. **Sign out offline** works locally (AO-3).
8. Going offline while the session is valid does not sign the user out. A failed token refresh is retried when back online, and only a real rejection ends the session (AO-5).

### AP. Installed PWA (iOS Home Screen and Android WebAPK), from Kit's Q16 (A8)

*Kit's platform facts are unverified (no official page reachable). The criteria are conditional on the device checklist, and the design holds whatever the platforms do: treat the Google return and every emailed link as possibly landing in a different storage context.*

1. Email and password sign in on `/login` is the dependable path and must be fully usable in standalone mode.
2. In standalone mode (`display-mode: standalone` or `navigator.standalone`) the Google block moves **after** the email form (AL-1) and shows `{copy.auth.pwa.googleStandaloneHint}` under the button. In a normal browser tab Google stays first and there is no hint.
3. **Failed return (installed app):** a missing code verifier, a failed exchange or an error return on `/auth/callback` shows a panel instead of a blank page: `{copy.auth.pwa.googleReturnFailed}`, a primary button `{copy.auth.pwa.openInBrowser}`, and a link to the email and password form. Dismissible by navigation only; reachable by keyboard; not hidden behind a banner; no timer.
4. **Emailed links** (`/auth/confirm`, reset) open in the system browser from a mail app. The done and expired states always show `{copy.auth.pwa.emailLinkElsewhere}` with its "Sign in" link. We never try to detect whether the app is installed.
5. **No install prompt on any auth or console page** (install education is only on Deposit received).
6. **If Kit's device checks show Google works end to end in standalone**, remove AP-2's hint but keep the email path fully tested. **If it can't return at all on iOS**, hide the Google button in standalone on iOS and keep only email and password.
7. The service worker never caches an `/auth/*` URL, anything with `code`, `token_hash` or `error`, and never intercepts Supabase or Google calls (Kit's `src/sw.ts` change, human commit).
8. Manual device check each release: installed iPhone app (Home Screen), Safari, installed Android app (WebAPK) and Chrome, for email sign in, Google sign in, reset link, confirmation link, and the console sign-in with a code.
9. **Studio area in the installed app:** the console sign-in shows `{copy.auth.pwa.ownerUseBrowser}` (AL-C-2). The console is not a manifest shortcut and there is no `launch_handler`. Because the session is memory only, an app restart means signing in again anyway; the hint just says a browser tab is the supported place.

### AX. Account page (`/account`)

1. For any signed-in user. `<h1>` `{copy.auth.account.title}` ("Your account"); the email as text; primary `{copy.auth.logout.button}`; a section `{copy.auth.account.deleteHeading}` with `{copy.auth.account.deleteInfo}` and a "Contact Daniella" mailto link (the app holds no key to delete users).
2. No role, no id, no avatar, no Google name, no provider names displayed. **No link to the studio area** (a link would tell every user it exists and invite a role guess).
3. Signed-out visitors are redirected to `/login?next=/account`.
4. Not in the tab bar, footer or manifest. The signed-in owner can reach it from the console header's "Account" link, and from a bookmark. (The console header is part of the console, so this link appears only after a 200.)
5. The session is in this tab's `sessionStorage` only: a new tab means signing in again. That is expected and needs no message.

---

## 5. WCAG 2.2 AA by success criterion

| SC | Where | Requirement |
|---|---|---|
| **1.3.1, 1.3.5** | AG7 | Real `<label>`, `<fieldset>`/`<legend>` where grouped, `autocomplete` tokens on email, passwords and code |
| **1.3.2, 2.4.3** | AL-1, AP-2 | DOM order equals visual order in both browser and standalone layouts |
| **1.4.1** | AG9, AC-3 | Rules and errors are text first; never colour alone; the AN and server-failure screens differ by words and layout, not colour only |
| **1.4.3, 1.4.11** | AG17, AL-4 | Text 4.5:1, UI parts and focus ring 3:1, measured over the auth card background; Google's artwork is Google's |
| **1.4.4, 1.4.10** | AG | 320 px and 200% text, no horizontal scroll; copy +30% fits |
| **2.1.1, 2.1.2** | All | Everything by keyboard; sheets and the idle dialog trap and release focus; Esc closes sheets |
| **2.2.1 Timing Adjustable** | AO-6, AE-3, AG20 | 30 min idle sign-out has a 2 min warning with "Stay signed in"; the 8 h limit is explained on return; no other time limits |
| **2.4.1, 2.4.2, 2.4.3, 2.4.6** | AG2, AG13 | Skip link, titles, logical order, headings that describe the screen |
| **2.4.7, 2.4.11** | AG | Visible focus; focus never hidden behind a sticky bar or the on-screen keyboard (`scroll-padding-bottom`, `scrollIntoView` on the error summary) |
| **2.5.7** | AM-12, AO-5, AO-6 | Every sheet and dialog closes or acts with a button; no drag-only action |
| **2.5.8** | AG12 | 44 px, floor 24 |
| **3.2.2, 3.2.3, 3.2.4** | AG | No context change on input; the same order and names everywhere |
| **3.2.6 Consistent Help** | AG3 | "Contact Daniella" at the same footer place on every auth and console screen |
| **3.3.1, 3.3.3, 3.3.4** | AG10 | Errors identified, with a suggestion, next to the field and in a summary; no data is lost |
| **3.3.2** | AG, AM | Labels and instructions before the field, required marked in words |
| **3.3.7 Redundant Entry** | AL-6, AS-5, AR-1, AO-5, AL-C-6 | Email carried between sign up, forgot password and sign in in memory; no confirm-password field; the chat draft survives a session end on the same page. A single-use code is the one cleared value (security exception) |
| **3.3.8 Accessible Authentication (Minimum)** | AG5, AG6, AG7, AM-3, AM-4, AM-17 | Paste and password managers allowed; no CAPTCHA or puzzle; one `one-time-code` field; the setup key is text so no step depends on a QR image; the code can be pasted from the authenticator app |
| **4.1.2, 4.1.3** | AG16, AE | Names and roles for the show-password toggle (`aria-pressed`), buttons, sheets and dialogs; status messages by `role="status"` or `role="alert"` without moving focus |

---

## 6. Screen reader checks (run each release, on a real device)

Record pass or fail and the SC for each. Synthetic account only.

### VoiceOver, iPhone (Safari and the installed app)

1. **Sign in (`/login`, browser tab):** heading "Sign in" (level 1), "Studio sign-in", then "Continue with Google, button", Email "text field", Password "secure text field", "Show password, toggle button, off", "Forgot your password?, link", "Sign in, button". Autofill from the keyboard bar fills both. Wrong credentials: the alert is read once, focus on the summary heading, the email still filled.
2. **Sign in (installed app):** the email and password come **before** "Continue with Google", and the hint is read after the Google button.
3. **Sign up (closed):** one heading, one sentence, the "Book a session" button. No form, no hint about access. **Sign up (open):** the password rules are read with the field; after submit the "Check your email" heading; one "Send the link again" announcement after the cool-down.
4. **Reset:** the "check your email" text is identical for a registered and an unregistered address. `/auth/reset-password` has one password field. For an owner account, **no code field is announced anywhere on `/auth/*`**.
5. **Callback:** "Finishing sign-in…" is polite. The cancelled state is not announced as an error.
6. **Studio sign-in (`/console`):** heading "Studio sign-in", email, password, "Sign in", then the reload note. The string "Google" is never read.
7. **After sign in as the owner:** the code screen's heading is read, one field "6-digit code", "Verify". Wrong code: the message is read once, focus on the field.
8. **Not-owner:** open `/console` signed in as a normal test user. The heading is read first; rotor through headings and links finds no role words and no MFA words.
9. **Server failure:** block the Supabase host. The failure heading and message are read as an alert once, and "Try again" works. Nothing says "not allowed".
10. **TOTP enrol:** the QR alt is read; the setup key is reachable with the rotor as text; "Copy setup key" announces "Setup key copied"; one code field.
11. **Approve sheet:** on open focus is on the sheet heading and the warning is read; Tab goes to the code field, "Approve and deploy", "Cancel". Swiping past the sheet does not reach the page behind. Cancel returns focus to Approve. A reused code puts focus on the field with the message read.
12. **Idle warning:** wait 28 min on a test console (or use a shortened test setting). The dialog is announced, "Stay signed in" keeps the session, and ignoring it signs out at 30 min with the studio sign-in and the status line read.
13. **Reload:** reload the console; the studio sign-in appears and the reload note was read before the session ended.
14. **Offline:** airplane mode on a form: the banner is announced once, the primary button reads as "dimmed" with the reason linked.

### TalkBack, Android (Chrome and the installed app)

1. The same as VoiceOver 1-14, plus: the password field is announced as an edit box, password; "Show password" reads as a toggle with its state; the user's own manager can fill both fields.
2. Linear navigation reaches "Contact Daniella" at the same position on every auth and console screen (SC 3.2.6).
3. The six-digit field accepts the keyboard's one-time-code suggestion where Android offers one, and accepts paste.
4. Back gesture on `/auth/callback` after success does not leave a blank or stale signed-in screen (AO-4).

### Desktop keyboard and zoom

Tab order matches section 4 for each screen; Enter submits; Esc closes sheets; 200% text and 320 px width have no clipped text or horizontal scroll; `prefers-reduced-motion` and `prefers-reduced-transparency` give solid, still screens.

### Automated

`@axe-core/playwright` with tags `wcag2a, wcag2aa, wcag21a, wcag21aa, wcag22aa` on every route in section 2 and on each state: error summary, check-your-email, closed, cancelled, callback error, studio sign-in, verify, enrol, not-owner, server-failure, 8 h screen, idle dialog, approve sheet, offline: 0 violations. Supabase and Google hosts are mocked (Tess). The AE table is a data-driven test: one case per row, asserting the screen heading, the focus target, the announcement role, and that no console data was fetched. Network assertions: no MFA call from any `auth.html` route (AG19); no Google text or button in `console.html`. Automated checks do not replace the manual scripts.

---

## 7. Copy slots, filled (Dawn A6 and Kit A8; B2)

Rules for all slots: grade-8 reading level; Spanish-ready (+30% length); never "Booked" or "Confirmed" about a session; nothing that reveals whether an account exists or what roles exist; no blame.

**Where the strings live (R-18).** Not in proposable `src/content/copy.ts`. Every `auth.*` key goes in deny-listed **`src/auth/copy.ts`**; console-only text (the idle dialog, console notes) goes in deny-listed `src/console/**`. The isolation rule lets `auth.html` and `console.html` import only deny-listed code, so **the existing v1 Approve warning, success screen and rollback hint must be reachable from there too**. *Needs from Piper and Eero:* confirm where those v1 strings live today and move or copy them if they sit in a proposable file.

Source column: **D** = Dawn (A6), **K** = Kit (A8), **W** = Wren draft because no key existed (Dawn to confirm before paste), **Fixed** = not editable.

### 7.1 Sign up

| Slot | Text | Source |
|---|---|---|
| `{copy.auth.signUp.title}` | Create your account | D |
| `{copy.auth.signUp.intro}` | An account lets you sign in to this site. You don't need one to request a session. | D |
| `{copy.auth.signUp.password.hint}` | Use at least {minLength} characters. A password manager is welcome. ({minLength} = 12.) | D |
| `{copy.auth.signUp.consent}` | By creating an account you agree to our {privacyLink}. | D |
| `{copy.auth.signUp.privacyLink}` | See how we keep your account details | D |
| `{copy.auth.signUp.haveAccount}` | Already have an account? Sign in | D |
| `{copy.auth.signUp.closedTitle}`, `{copy.auth.callback.closedTitle}` | You don't need an account here | W |
| `{copy.auth.signUp.closedBody}` | You can request a session without one. Start from the booking page. | W |
| `{copy.auth.common.book}` | Book a session | W |
| `{copy.auth.confirmEmail.title}` | Check your email | D |
| `{copy.auth.confirmEmail.body}` | If this email can be used, we sent a link to {email}. Tap it to finish setting up your account. It may take a few minutes. Check your spam folder too. | D |
| `{copy.auth.confirmEmail.resend}` | Send the link again | D |
| `{copy.auth.confirmEmail.resent}` | If this email can be used, we sent a new link. | D |
| `{copy.auth.confirmEmail.change}` | Use a different email | D |
| `{copy.auth.confirm.checking}` | Checking your link… | W |

### 7.2 Sign in, studio sign-in, sign out, session

| Slot | Text | Source |
|---|---|---|
| `{copy.auth.login.title}` | Sign in | D |
| `{copy.auth.login.studio}` | Studio sign-in | D |
| `{copy.auth.login.google}` | Continue with Google | D; **Fixed** (Google's allowed text; don't reword) |
| `{copy.auth.login.or}` | or | D |
| `{copy.auth.login.forgot}` | Forgot your password? | D |
| `{copy.auth.login.noAccount}` | New here? Create an account | D |
| `{copy.auth.login.working}` | Signing you in… | D |
| `{copy.auth.login.resendConfirm}` | Send the confirmation email again | W (only while sign-ups are open) |
| `{copy.auth.google.opening}` | Opening Google… | W |
| `{copy.auth.logout.button}` | Sign out | D |
| `{copy.auth.logout.done}` | You're signed out. | D |
| `{copy.auth.logout.local}` | You're signed out on this device. | W |
| `{copy.auth.session.expired}` | For your safety you were signed out. Please sign in again. | D |
| `{copy.auth.console.reloadNote}` | For your safety, you'll sign in again each time you open or reload this page. | W |
| `{copy.auth.console.idleWarnTitle}` | Still there? | W |
| `{copy.auth.console.idleWarnBody}` | You'll be signed out in 2 minutes because the page has been quiet. | W |
| `{copy.auth.console.idleStay}` | Stay signed in | W |
| `{copy.auth.console.idleSignedOut}` | You were signed out after 30 minutes without activity. | W |
| `{copy.auth.console.sessionLimitTitle}` | Time to sign in again | W |
| `{copy.auth.console.sessionLimit}` | Studio sessions last up to 8 hours. | W |
| `{copy.auth.console.openerBlockedTitle}` | Open this page on its own | W |
| `{copy.auth.console.openerBlockedBody}` | For your safety, this page can't run in a window opened from another page. Type the address into your browser instead. | W |
| `{copy.auth.console.checkFailedTitle}` | We couldn't open the studio area | W |

### 7.3 Reset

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
| `{copy.auth.reset.studioTitle}` | One more step | W (only if the build uses the "finish in the studio area" route, AR-4) |
| `{copy.auth.reset.studioBody}` | Your link worked. To finish changing your password, open the studio area and follow the steps there. | W (same condition; no MFA wording on purpose) |

### 7.4 Callback

| Slot | Text | Source |
|---|---|---|
| `{copy.auth.callback.loading}` | Finishing sign-in… | D |
| `{copy.auth.callback.cancelledTitle}` | Sign-in cancelled | W |
| `{copy.auth.callback.cancelled}` | You cancelled sign-in with Google. You can try again, or sign in with your email. | D |
| `{copy.auth.callback.errorTitle}` | Sign-in didn't finish | W |
| `{copy.auth.callback.error}` | We couldn't finish signing you in. Please try again. | D |
| `{copy.auth.callback.slow}` | This is taking longer than usual. | W |
| `{copy.auth.callback.usedTitle}` | This sign-in link was already used | W |
| `{copy.auth.callback.retry}` | Try again | D |
| `{copy.auth.callback.backToLogin}` | Back to sign-in | D |

### 7.5 Not the owner, failure, offline, general

| Slot | Text | Source |
|---|---|---|
| `{copy.auth.notOwner.title}` | This area is for the studio owner | D; **Fixed** phrase |
| `{copy.auth.notOwner.body}` | Planning a session? You can see golden-hour times and book from the home page. | D |
| `{copy.auth.notOwner.cta}` | Go to the home page | D |
| `{copy.auth.unavailable}` | Sign-in isn't working right now. Please try again in a few minutes. | D |
| `{copy.auth.offline}` | You're offline. Sign-in needs a connection. Please reconnect and try again. | D |
| `{copy.auth.console.offline}` | You're offline. The studio area needs a connection. | W |
| `{copy.auth.noscript}` | Signing in needs JavaScript. Please turn it on, or contact Daniella. | W |

### 7.6 Errors

| Slot | Text | Source |
|---|---|---|
| `{copy.auth.errors.badCredentials}` | That email and password don't match. Check them and try again, or reset your password. | D (also covers unconfirmed and Google-only accounts, Q9) |
| `{copy.auth.errors.emailRequired}` | Please add your email so we can reach you. | D |
| `{copy.auth.errors.emailInvalid}` | That email doesn't look right. Please check it, for example name@example.com. | D |
| `{copy.auth.errors.passwordRequired}` | Please enter your password. | D |
| `{copy.auth.errors.passwordShort}` | Your password needs at least {minLength} characters. | D |
| `{copy.auth.errors.passwordRejected}` | That password can't be used. Please choose a different one. | W |
| `{copy.auth.errors.tooManyAttempts}` | Too many tries. Please wait a few minutes and try again. | D |
| `{copy.auth.errors.codeRequired}` | Please enter the 6-digit code. | D |
| `{copy.auth.errors.generic}` | Something went wrong on our side. Please try again. | D |
| `{copy.auth.errors.network}` | We couldn't reach the server. Check your connection and try again. | D |
| `{copy.auth.errors.reference}` | Reference: {ref} | W |

*Deliberately unused Dawn keys:* `auth.errors.emailNotConfirmed` (would reveal an account, Q9), `auth.errors.passwordMismatch` (no confirm field, AG8), `auth.pwa.googleFallback` (replaced by Kit's three Google keys below).

### 7.7 Authenticator (console only)

| Slot | Text | Source |
|---|---|---|
| `{copy.auth.mfa.enroll.title}` | Set up a second check | D |
| `{copy.auth.mfa.enroll.body}` | Scan this code with an authenticator app on your phone. Then enter the 6-digit number it shows. | D |
| `{copy.auth.mfa.enroll.qrAlt}` | QR code for your authenticator app. The setup key is below if you can't scan it. | W |
| `{copy.auth.mfa.enroll.copyKey}` | Copy setup key | W |
| `{copy.auth.mfa.enroll.keyCopied}` | Setup key copied | W |
| `{copy.auth.mfa.enroll.done}` | Your second check is on. | W |
| `{copy.auth.mfa.enroll.open}` | Open the studio area | W |
| `{copy.auth.mfa.verify.title}` | Enter your code | W |
| `{copy.auth.mfa.code.label}` | 6-digit code | D |
| `{copy.auth.mfa.submit}` | Verify | D (used for both enrol and verify) |
| `{copy.auth.mfa.stepUp.title}` | Confirm it's you | D |
| `{copy.auth.mfa.stepUp.body}` | Approving a change updates the live website. Enter a fresh 6-digit code to continue. | D (the v1 Approve warning stays as its own block) |
| `{copy.auth.mfa.wrongCode}` | That code didn't work. Wait for the next code in your app and try again. | D (also for a reused code) |
| `{copy.auth.mfa.codeSpent}` | That code was used. Wait for the next code in your app to try again. | W |
| `{copy.auth.stepUp.password.label}` | Studio password | D (fallback (b) only) |

### 7.8 Installed app and email links (Kit A8)

| Slot | Text | Source |
|---|---|---|
| `{copy.auth.pwa.googleStandaloneHint}` | Google sign-in may open in your browser. If it doesn't bring you back here, use your email and password. | K |
| `{copy.auth.pwa.googleReturnFailed}` | We couldn't finish signing in with Google in this app. Use your email and password, or open the site in your browser and try again. | K |
| `{copy.auth.pwa.openInBrowser}` | Open in browser | K |
| `{copy.auth.pwa.emailLinkElsewhere}` | Opened your link in a different app? Sign in with your email and password here. | K |
| `{copy.auth.pwa.ownerUseBrowser}` | For the studio area, sign in from your browser. | K |
| `{copy.auth.pwa.offline}` | Signing in needs a connection. Try again when you're back online. | K; **duplicate of `auth.offline`** and not used in the criteria. Recommend dropping it (section 8) |

### 7.9 Account

| Slot | Text | Source |
|---|---|---|
| `{copy.auth.account.title}` | Your account | W |
| `{copy.auth.account.deleteHeading}` | Delete my account | W |
| `{copy.auth.account.deleteInfo}` | Email {privacyEmail} from the address on your account and ask us to delete it. Daniella will delete it within {deletionDays} days and tell you when it's done. Only she can do this, so please email rather than trying to delete it yourself in the app. | D (from the privacy-notice draft). `{privacyEmail}` and `{deletionDays}` are **open owner answers**; don't ship placeholders |

**Fixed UI labels without Dawn keys** (visible words used in the criteria; Dawn adds keys): "Show password", "Hide password", "Stay signed in" (above), "Cancel", "Approve and deploy" (v1 wording), "Try again", "Contact Daniella", "Account" (console header link).

---

## 8. Needs, open items and dependencies

1. **Conrad (decide):** (a) Google button on `/login` while sign-ups are closed: keep (R-3 as written) or hide with the same flag (AL-13). (b) The 28 min idle warning dialog is a Wren addition to R-6 (SC 2.2.1); confirm it with Bastian. (c) Whether the cold-load offline fallback exists (AF-5).
2. **Jana (supabase-auth-engineer):** confirm from official docs: (a) Supabase's response for a duplicate sign-up, an unconfirmed sign in, and sign-ups off (Q9, AS-4, AS-9, AC-6); (b) resend and reset cool-downs; (c) whether the Auth server refuses a password change from an aal1 recovery session when a factor is verified (decides AR-4, with Bastian); (d) how a lost authenticator is reset; (e) whether sign-ups off also blocks a first Google sign-in; (f) the stale unverified factor clean-up (AE-5).
3. **Bastian:** (a) rule on the AR-4 mechanism, and on whether the studio-route wording ("One more step") may be shown on `/auth/*` without leaking that the account has an authenticator; (b) confirm the idle warning (AO-6) and that the single-use code field clearing is fine; (c) confirm "same screen for non-owner, no profile and failed check" (AN-1) and the no-hint list (AN-2); (d) confirm a second TOTP factor isn't needed at launch (AM-7).
4. **Kit:** the device checklist outcome decides AP-2, AP-3 and AP-6; a static offline fallback for network-only auth and console routes (AF-5); drop `auth.pwa.offline` as a duplicate.
5. **Dawn:** confirm or rewrite the W drafts in §7 before paste; add keys for the fixed UI labels; consider trimming `auth.mfa.stepUp.body` to its second sentence so it doesn't repeat the Approve warning; decide whether "confirm" in `auth.confirmEmail.*` could read as a booking confirmation (her own note); the privacy contact, retention period and deletion days (owner answers).
6. **Eero and Piper:** the closed-sign-ups flag (AS-10); the contract names `401 unauthorized`, `401 session_expired`, `403 role_required`, `403 mfa_required`, `403 step_up_required`, `503 auth_unavailable` drive the AE table, and the UI must treat every non-owner reason as AN-1. Where the v1 Approve strings live (section 7 intro).
7. **Sable:** a solid, high-contrast treatment for auth cards (AG17), the Google button spacing and ring (AL-4), "Show password" and "Copy setup key" styles, a calm non-error look for the not-owner screen, and a **distinct** look for the server-failure screen (AE-2).
8. **Piper and Tess:** the auth pages and the Supabase config are deny-listed for console proposals, so they change by human commit only. QA tests assert both the screens and the absence of "Sign in" or "Sign up" links on every public page (Q13), and the AE table.
9. **Owner questions this raises (add to plan §5.4 if the orchestrator agrees):** (a) accept that the public site shows no sign-in link at launch (R-14, owner question 3 covers it); (b) the authenticator app expected and the lost-phone plan (owner question 14); (c) the deletion-request promise on `/account` (the number of days); (d) accept the idle warning and that an unsent chat draft is lost on reload (owner question 8 covers sign-in again; the draft loss is new wording for it).
