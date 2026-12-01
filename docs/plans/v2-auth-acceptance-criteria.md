# PhotobookingTeam v2 auth: flows and acceptance criteria (Wren)

**Planned (D-009, not built).** Nothing here is v1 behaviour. The v1 console password gate (`docs/plans/v1-acceptance-criteria.md` section C) runs until v2 ships and passes QA and security. These criteria are for Piper (build) and Tess (tests) later. Wave B2 pastes Dawn's copy into the `{copy.auth.*}` slots after Conrad's rulings.

Status: draft from Wave A, 2026-12-01. Sources read this session: `knowledge/ux-designer-apple-hig/` (Apple HIG Entering data and Accessibility notes, WCAG 2.2 notes, all read 2026-11-30 and 2026-12-01) and `docs/plans/supabase-auth-plan.md` §1-§2.
*Unverified: https://developers.google.com/identity/branding-guidelines not reachable from this session (host not in the allowed network). Google button rules below are limited to what the plan states; Piper and Sable must check the live page before building.*
*Unverified: https://www.w3.org/WAI/WCAG22/Understanding/accessible-authentication-minimum.html not reachable from this session. SC 3.3.8 is applied as summarised in the team's WCAG 2.2 notes (copy/paste and password managers allowed, no cognitive test).*
*Unverified: what Supabase returns for a duplicate sign-up, an unconfirmed login, or a closed sign-up toggle. Jana confirms from supabase.com/docs before build; where a criterion depends on it, it says so.*

Prefixes: **AG** auth-global, **AS** sign up, **AL** log in, **AO** log out, **AR** reset, **AC** callback, **AN** not-owner state, **AM** TOTP and step-up, **AF** offline, **AP** installed PWA, **AX** account page. "44" means at least 44×44 CSS px with a hard floor of 24 (SC 2.5.8). All sample values are synthetic (`owner@example.com`).

---

## 1. Answers to the plan's UX questions

### Q9 (UX part): reset and confirmation messages

**Recommendation:** every response that could reveal whether an account exists is **one identical message with identical timing and layout**. Specifically:

1. **Forgot password:** always "If an account exists for that email, we sent a link" (slot `{copy.auth.resetSent}`), whether or not the account exists, whether or not sign-ups are open.
2. **Sign up with an email that already has an account:** show the same "Check your email" screen as a new sign-up (`{copy.auth.confirmEmail}`). Jana verifies that Supabase's own response is also uniform; if it isn't, the client code must not branch on the difference.
3. **Log in failure:** one message for "wrong password", "no such account" and "Google-only account": `{copy.auth.errors.loginFailed}`. It always carries two links: "Reset your password" and "Resend the confirmation email". Showing both every time means the page never confirms that an unconfirmed account exists.
4. **Resend and reset buttons** have a visible cool-down (about 60 seconds, follow Supabase's real limit). Show it as static text ("You can ask again in 1 minute") and announce **once** when it ends. Never a per-second live countdown.
5. Never show raw provider errors, error codes, user ids or role names. Support needs only a short reference string, `{copy.auth.errors.reference}`, that is not derived from the account.

**Why:** a parent or the owner is on a phone, one-handed. Two links on one error screen removes the dead end, and the same message for every case closes the enumeration hole (threat-model item for Bastian).

### Q13 (UX part): what a client gains from an account today, and should the public site show "Sign up"?

**Today a client gains nothing.** Booking is request-based in Netlify Forms (D-002), payment is Stripe's hosted page (D-007), and there is no "my bookings" view because Supabase holds no bookings. An account that does nothing is friction and a privacy cost with no benefit.

**Recommendation:**

1. **The public site shows no "Log in" or "Sign up" anywhere**: not in the header, tab bar (Book, Planner), footer, home, wizard or Deposit received page. Same rule as the Console in v1 (never in the tab bar, manifest shortcuts or footer).
2. `/login` is reached by typing the address or from a bookmark. `/signup` stays built (the owner asked for it) but is **closed at launch** (plan §4 Q3 leans sign-ups off): it shows the closed state in AS-9 and nothing else.
3. When a client-facing feature exists (for example "see my deposit receipts"), re-open this question with a real reason and add one quiet "Log in" link to the footer, never a prompt in the booking path. Booking must **never require** an account, a login or a Supabase call (the booking wizard works if Supabase is down, paused or blocked).
4. Because no client can sign in, `/account` is mainly the owner's page. It is still built for any signed-in user (AX).

---

## 2. Screen map

| Route | Screen | Who sees it | In tab bar, footer or manifest |
|---|---|---|---|
| `/login` | Log in (email and password, Continue with Google) | Anyone who types the address | No |
| `/login/verify` | Authenticator code step (second step of log in) | Only users who enrolled TOTP | No |
| `/signup` | Sign up, or the closed state | Anyone who types the address | No |
| `/auth/confirm` | Email confirmation landing | Link from an email | No |
| `/auth/callback` | OAuth callback (loading, error, cancelled) | Redirect from Google through Supabase | No |
| `/auth/forgot-password` | Ask for a reset link (route name is Piper's; deny-listed with the other auth pages, Q15) | Anyone | No |
| `/auth/reset-password` | Set a new password | Link from an email | No |
| `/account` | Email, Log out, delete-request note | Signed-in users | No |
| `/console` | Agent Console, or the not-owner state | Signed-in `super_admin`; anyone else sees AN | No |

```mermaid
flowchart TD
  A["/login"] -->|email + password| B{Needs authenticator code?}
  A -->|Continue with Google| G["Google, then Supabase"] --> C["/auth/callback"]
  C -->|ok| B
  C -->|cancelled or error| A
  B -->|no| D["Destination (relative next, else /account)"]
  B -->|yes| V["/login/verify"] --> D
  A -->|Forgot password| F["/auth/forgot-password"] --> M["Check your email"] --> R["/auth/reset-password"] --> D
  S["/signup"] -->|open| E["Check your email"] --> K["/auth/confirm"] --> D
  S -->|closed| X["Closed state"]
  D -->|/console, super_admin| O["Console"]
  D -->|/console, anyone else| N["Not-owner state (AN)"]
  O -->|Approve| T["Confirm sheet + step-up (AM)"]
```

---

## 3. Global rules for every auth screen (AG)

1. All rules in `docs/plans/v1-acceptance-criteria.md` G1-G14 apply (lang, one `<h1>`, landmarks, skip link, focus ring, zoom and reflow, error pattern, live regions, motion, never "Booked" or "Confirmed" about a session).
2. **Titles:** "{Screen} · Daniella Beltram Photography", for example "Log in · Daniella Beltram Photography".
3. **Consistent help (SC 3.2.6):** "Contact Daniella" (a `mailto:` link) is in the footer at the same place as on every public page. This **changes** v1's exception for the console login: a locked-out owner needs help most on `/login`. The auth pages carry the normal footer.
4. **One primary action per screen.** The filled button is the form's submit ("Log in", "Create account", "Send reset link", "Save new password", "Verify code"). The Google button follows Google's own button specification (see AL-4) and is the only other prominent control; "Forgot password?" and "Create account" are text links.
5. **No CAPTCHA, no puzzle, no timed challenge, no "type the characters", no image selection** anywhere (SC 3.3.8). Throttling is Supabase's job (Q11 lean: no CAPTCHA at launch).
6. **Paste and password managers always work.** Never `onpaste` blocking, never `autocomplete="off"` on credential fields, never a custom keyboard, never a split code box. The password field accepts any length Supabase accepts.
7. **Field attributes (exact):**

| Field | `type` | `autocomplete` | Other |
|---|---|---|---|
| Email | `email` | `email` (log in and sign up: `username` is acceptable so managers pair it with the password; Piper picks one and tests with a manager) | `inputmode="email"`, `autocapitalize="off"`, `spellcheck="false"`, `required` |
| Password (log in) | `password` | `current-password` | `required` |
| New password (sign up, reset) | `password` | `new-password` | `required`, `aria-describedby` points at the rules text |
| Authenticator code | `text` | `one-time-code` | `inputmode="numeric"`, `pattern="[0-9]*"`, `maxlength="6"`, `autocapitalize="off"`, `spellcheck="false"`, **one field, not six boxes** |
| Console password (fallback b) | `password` | `current-password` | `required` |

8. **Show password:** every password field has a text button "Show password" / "Hide password" (visible text, `aria-pressed`, at least 44), placed right after the field in the DOM so the tab order is field, button. Because a reveal is available, **there is no "confirm password" field** on sign up or reset (no redundant entry, SC 3.3.7). Toggling never clears the value or moves focus.
9. **Password rules are shown before typing**, in text under the label (`{copy.auth.passwordRules}`), tied to the input with `aria-describedby`. The values (minimum length, any other rule) come from the Supabase project setting that Jana confirms; Piper reads them from one constant, never hard-codes two copies. Rules are never colour-only and never validated per keystroke.
10. **Errors** follow v1 G9: inline message per field (`aria-describedby`, `aria-invalid="true"`) **and** a summary at the top (`tabindex="-1"`, `<h2>`, list of links) that takes focus on a failed submit. Server-side failures that belong to no field (wrong credentials, rate limit, outage) use **only** the summary, with `role="alert"` on first appearance. Input is never cleared, including the password after a failed log in (SC 3.3.7).
11. **Submit button states:** the button is **never** disabled to enforce validity (users can't tell why). It is disabled only while a request is in flight (label becomes "Logging in…", `aria-busy="true"` on the form, a `role="status"` line says the same) and while offline (AF).
12. **Targets:** every button, link in a form, toggle and input is at least 44 px tall. Text links in running text have at least 44 px of vertical hit area through padding or a block layout.
13. **Focus management:** when a route changes inside the app, focus moves to the new `<h1>` (`tabindex="-1"`). On a full page load, don't steal focus. After a successful async action that changes the screen (check-your-email, signed out), focus goes to the new `<h1>`.
14. **No PII in the URL, titles, logs or analytics.** The email may be shown on screen (it is the user's own entry, SC 3.3.7) but is never placed in a query string. `next` is a same-origin relative path only (plan Q8; the validator is tested in `knowledge/supabase-auth-engineer/examples/03`); anything else is dropped silently and the default destination is used.
15. **Never cache or index:** `/auth/*`, `/login`, `/signup` are `noindex` and `no-store` (Nell's headers); the service worker never touches URLs carrying `code` or `token_hash` (Kit, Q16). Criteria only check the visible behaviour: reloading `/auth/callback` after use shows the expired state (AC-7), not a blank page.
16. **Status line vs alert:** progress and success use `role="status"` (polite). `role="alert"` is for failures only, once per failure. Never announce per keystroke.
17. **Reduced motion and transparency:** the same rules as v1 G12 plus `prefers-reduced-transparency` (Sable's solid fallback). Auth cards never use glass behind text that carries a password rule or error.
18. **No JavaScript:** the pages need JS (supabase-js). Show a `<noscript>` line: `{copy.auth.noscript}`.

---

## 4. Screens

### AS. Sign up (`/signup`)

States: **open**, **closed** (AS-9), submitting, check-your-email, error.

1. Focus order: skip link, header, `<h1>` "Create an account" (`{copy.auth.signUp.title}`), the Google button (AL-4), the divider text "or", Email, New password, show-password button, "Create account" (primary), text link "I already have an account" to `/login`, footer.
2. **Email** and **New password** only. No name, phone, birth date or marketing checkbox (privacy-pii: collect only what is needed). A short sentence under the button links to the Privacy page: `{copy.auth.signUp.privacy}`.
3. Validation runs on submit. Email format is also checked on blur. Errors per AG10.
4. **On success the screen replaces itself** with **Check your email** (AS-5). The same screen shows for a new email and an email that already has an account (Q9, point 2).
5. **Check your email:** `<h1>` `{copy.auth.confirmEmail.title}`; the address the user typed, shown as text; one sentence about the spam folder; secondary button "Send the email again" with the cool-down text (AG, Q9 point 4); text link "Use a different email" (returns to the form with the email still filled in, SC 3.3.7); `role="status"` announces "Email sent" once on each send. The primary action of this screen is the resend button because it is the only thing the user might need to do.
6. **Resend** stays disabled for the cool-down; when it ends one polite announcement "You can send the email again". Rate-limit failures use `{copy.auth.errors.tooMany}` and keep the cool-down text.
7. Leaving and coming back to `/signup` does **not** restore the email from storage (no PII in storage); the browser's own form restore is fine.
8. Offline: AF.
9. **Closed state** (plan Q13 lean: Supabase "Allow new users to sign up" off at launch): `<h1>` `{copy.auth.signUp.closedTitle}`; one sentence that booking does not need an account (`{copy.auth.signUp.closedBody}`); the primary action is a link-styled button "Book a session" to `/book`; secondary link "Log in". The page shows **no form**, so nothing is offered that cannot work. This copy must not tell a visitor how to get access.
10. If the owner flips the toggle later, the same route shows the open state with no other code change; the closed state is selected by a build-time or config flag Eero and Piper decide (a failed sign-up response of "signups not allowed" must also show AS-9 as a fallback, never a raw error).
11. Google sign-up on a closed project: AC-6.

### AL. Log in (`/login`)

States: idle, submitting, error, MFA step (AL-9), signed-in redirect.

1. Focus order: skip link, header, `<h1>` "Log in" (`{copy.auth.login.title}`), the Google button, divider "or", Email, Password, "Show password", "Forgot password?" (text link), "Log in" (primary), "Create an account" text link (**rendered only while sign-ups are open**, see AS-10; hidden when closed, so closed projects show no hint), footer.
2. Email and password, with attributes per AG7. A password manager can fill both with one action (the two fields are in the same `<form>` and adjacent).
3. **Failure** → summary `{copy.auth.errors.loginFailed}` plus two links (Q9 point 3). Focus goes to the summary. The email stays filled in.
4. **Continue with Google.** The button text is exactly **"Continue with Google"** (`{copy.auth.google.button}` is a fixed string, not Dawn's wording). It uses Google's official button style and logo as published in Google's branding guidelines (*Unverified this session, see the note at the top*): no recolouring, no re-drawn "G", no custom border radius beyond what Google allows, no animation of the logo. Sable does not restyle it; Piper builds it from Google's spec. Our rules on top: height at least 44 px; it keeps its visible text so the accessible name is "Continue with Google"; the G logo is `alt=""` / `aria-hidden` because the text names the control; it has the normal `:focus-visible` ring (3 px, 3:1) over Google's own border. Where `prefers-contrast: more` applies, only the surrounding ring and spacing change, never Google's artwork.
5. Tapping it starts a **top-level navigation** (plan Q7). Show `role="status"` text "Opening Google…" and disable the button for the round trip. If the user returns with the Back button, the button is enabled again (no stuck spinner, check `pageshow` with `persisted`).
6. **Forgot password?** goes to `/auth/forgot-password` with the email carried over in memory (not in the URL) if the user already typed one (SC 3.3.7).
7. A signed-in user who opens `/login` is sent to their destination (`next` or `/account`) with no flash of the form. A `role="status"` line is not needed.
8. **Session-expired variant:** when the console or `/account` loses its session, send the user to `/login?next=<relative path>` showing a status line `{copy.auth.login.sessionEnded}` above the form. Unsaved console chat text is preserved in memory and restored after login (AG10, SC 3.3.7, and see AO-5).
9. **Authenticator step** (`/login/verify`): reached only for users who enrolled TOTP (Supabase signals this; a non-enrolled user never sees it, so it reveals nothing about roles). `<h1>` `{copy.auth.mfa.verifyTitle}`; one field "6-digit code" (AG7); primary "Verify"; secondary "Use a different account" (signs out); a help line pointing at "Contact Daniella" for a lost phone (AM-9). No auto-submit when six digits are typed (one-handed users may still be correcting; the button is the action). Wrong code: `{copy.auth.errors.codeWrong}` in the summary, focus on the field, input kept.
10. Rate limit (HTTP 429 or Supabase's equivalent): `{copy.auth.errors.tooMany}`; the submit stays enabled after the stated wait with no timer.
11. Provider outage or a paused project: `{copy.auth.errors.unavailable}`, which also says booking still works and links to Book. Not a dead end.
12. Targets, keyboard (Enter submits from either field, Esc does nothing), 200% text and 320 px reflow per AG.

### AO. Log out

1. Log out is a button (not a link) named "Log out", at least 44 px, in two places only: `/account` and the console header. No confirmation dialog (one tap, reversible by logging in again).
2. On tap: clear the session on this device immediately, request a global sign-out (plan Q12 lean: `signOut({ scope: "global" })`), then go to `/login` with status `{copy.auth.loggedOut}` (`role="status"`, focus on the `<h1>`).
3. If the global request fails or the device is offline, the local session is still cleared and the status line is `{copy.auth.loggedOutLocal}` ("logged out on this device") rather than a false "logged out everywhere".
4. After log out, Back must not show a signed-in page from the history cache: protected pages re-check the session on `pageshow`.
5. **Silent expiry mid-task** (console): the console shows a modal-style sheet (focus trapped, Esc and a Close-less single action) "Your session ended" with a "Log in again" button to `/login?next=/console`. The chat draft and any open proposal id are kept in memory and restored on return (SC 3.3.7). The sheet is a `role="alertdialog"`.

### AR. Forgot password → email → reset

1. **`/auth/forgot-password`:** `<h1>` `{copy.auth.reset.title}`; Email (prefilled if known); primary "Send reset link"; text link "Back to log in".
2. On submit the screen shows **Check your email** with `{copy.auth.resetSent}` ("If an account exists for that email, we sent a link", Q9 point 1), identical for every address, with a resend button under the same cool-down rules. The wording says nothing about whether the address is registered.
3. **`/auth/reset-password`** (from the email): while the link is checked show a skeleton and `role="status"` "Checking your link…". On a valid recovery session show `<h1>` `{copy.auth.reset.newTitle}`, **New password** (autocomplete `new-password`, rules text AG9, show-password button) and primary "Save new password". One field only (AG8).
4. **Success:** the user is signed in; go to the destination (`next` or `/account`) with status `{copy.auth.reset.done}`. A user who enrolled TOTP is then sent to `/login/verify` (the recovery session is not aal2) before reaching the console.
5. **Expired, used or invalid link:** `<h1>` `{copy.auth.reset.expiredTitle}`; one sentence; primary "Send a new link" (goes to forgot-password, email carried over in memory); no technical detail.
6. A weak or rejected password shows the rule text in the summary, keeps the input, and focuses the field. A new password equal to the old one is Supabase's call; use `{copy.auth.errors.passwordRejected}`.
7. The reset email's link opens in whatever browser the mail app uses. If that is not the installed app, the flow completes in the browser and says so (AP-4).

### AC. OAuth callback (`/auth/callback`)

1. **Loading:** page title "Signing you in · Daniella Beltram Photography"; `<h1>` `{copy.auth.callback.loadingTitle}`; a spinner that is `aria-hidden` plus a `role="status"` sentence. Skeleton or text only; no layout shift. Maximum wait shown before the timeout state: 10 seconds.
2. **Success:** no intermediate success page. Go straight to the destination (`next` relative or `/account`), or to `/login/verify` when a code is required. Focus goes to the new `<h1>`.
3. **Cancelled** (user closed Google's screen or pressed Cancel; the provider returns an access-denied style error): `<h1>` `{copy.auth.callback.cancelledTitle}`; one sentence that nothing was changed; primary "Try again" (returns to `/login`); text link "Log in with email". Not styled as a failure (no red, no alert role): `role="status"`.
4. **Error** (state mismatch, code exchange failed, network): `<h1>` `{copy.auth.callback.errorTitle}`; one sentence; primary "Back to log in"; the short reference string (Q9 point 5). `role="alert"` once. Never show provider error text. Never auto-retry.
5. **Timeout** after 10 s: same as Error, with `{copy.auth.callback.slow}` ("This is taking longer than usual").
6. **Closed sign-ups with a new Google user:** Supabase refuses; show the same text as AS-9's `{copy.auth.signUp.closedBody}` under the title `{copy.auth.callback.closedTitle}` with primary "Back to the site". It must not say "your Google account was not recognised".
7. **Already used or expired code, or a reload of the callback:** `{copy.auth.callback.usedTitle}` with a "Log in" button. No blank page, no stack of redirects.
8. The callback never displays the Google name, photo or email (PII minimisation, plan Q7; avatars are not shown anywhere).
9. Never mount console code on the callback or any `/auth/*` page.

### AN. Signed in but not the studio owner (`/console`)

1. A signed-in user with any role other than `super_admin`, **or no profile row**, **or a failed role check**, sees **the same screen**: `<h1>` "This area is for the studio owner" (`{copy.auth.notOwner.title}`), one sentence (`{copy.auth.notOwner.body}`), primary "Back to the site", secondary button "Log out". Same layout, wording, status code and timing for all three cases (the server answers 403, and the screen must not branch on the reason).
2. **Must not contain:** the word "role", "admin", "super", "permission" as an explanation, "ask for access", "request access", "contact the owner to be upgraded", a link or form to request access, the owner's name or email, or any hint about how a role is granted. The standard footer "Contact Daniella" is the only contact route.
3. A signed-out visitor to `/console` is **not** shown AN; they are redirected to `/login?next=/console` (AL-1). After login, a non-owner lands on AN.
4. A network or server failure while checking is a **different** screen, because it is not about the user: `<h1>` `{copy.auth.consoleCheckFailedTitle}`, primary "Try again", `role="alert"`. It must not say "you are not allowed".
5. Console code (the chat, proposals, anything beyond the check) is not loaded for a non-owner; the page title is "Studio owner area · Daniella Beltram Photography" for both AN and the real console to avoid a signal in tab titles.
6. No agent names, job counts or any console data are present in the response a non-owner receives (Quinn and Bastian enforce this server-side; QA checks the DOM and the network responses).
7. Keyboard and screen reader: focus on the `<h1>` on load; the two actions are the only tab stops besides the skip link and footer.

### AM. Authenticator (TOTP) enrolment and the Approve step-up

**Recommendation (plan Q5 lean (a)):** Supabase TOTP MFA. The owner enrols once, then each console session needs the code (aal2), and **Approve** asks for a fresh code (verified within the last 5 minutes, checked on the server). It works for Google and password users alike. **Fallback (b)** (the v1 scrypt step-up password) is in AM-10.

**Enrolment**

1. Reached only after the server has confirmed `super_admin` and the session has no verified factor: the console shows `<h1>` `{copy.auth.mfa.enrolTitle}` ("Secure your account", copy by Dawn) instead of the chat. A non-owner never sees it (AN comes first).
2. Steps are a numbered list, in this order: install an authenticator app; scan the QR code **or** copy the setup key; type the 6-digit code. Visible step text; no step depends on the QR image alone.
3. **QR code:** an `<img>` with a real `alt` ("QR code for your authenticator app. The setup key is below if you can't scan it"). Below it, the **setup key as selectable text** in a `<code>` element with a "Copy setup key" button (44 px; announces "Setup key copied" once with `role="status"`). This lets the owner finish **on the same phone**, where she can't scan her own screen (a very likely one-handed case).
4. **Code field** per AG7 (one field, `one-time-code`, paste allowed), label "6-digit code", primary "Turn on". Wrong code: `{copy.auth.errors.codeWrong}`, input kept, focus on the field. Codes expire in about 30 seconds, so the message says to enter the new code shown.
5. **Success:** a `role="status"` message, then a state card `{copy.auth.mfa.enrolDone}` and a primary "Open the console". The setup key and QR are removed from the DOM.
6. No factor is "optional for later" for the owner once D-009 ships: the console stays closed until enrolled. No "skip".
7. Only one factor is enrolled at launch (a second device is a build-time question for Jana and Bastian, see section 7).
8. The setup key and QR are never logged, stored, put in the URL or shown after leaving the screen.
9. **Lost phone:** `/login/verify` and the enrol screen point at "Contact Daniella", which for the owner's own account means the Supabase dashboard (the app holds no secret key, plan §1.3). Recovery codes are **not** assumed; Jana confirms whether Supabase offers any and whether TOTP is available on the chosen plan before the build (open item).

**Approve step-up (D-004 and Q5)**

10. Tapping **Approve** on a proposal opens the confirm sheet. Order of content, top to bottom: the sheet title "Approve and deploy"; the warning that approving commits to `main` and **deploys the live site now** (D-004, wording from v1 and Dawn); the file list and diff link; the 6-digit code field (`{copy.auth.mfa.stepUpLabel}`); the primary button **"Approve and deploy"**; a secondary "Cancel". One primary action.
11. **When the owner already verified a code within the last 5 minutes** the field is still shown (the sheet never changes shape), but it is prefilled with nothing and the helper line says a fresh code is needed. Keep it simple: always ask on Approve.
12. On open, focus goes to the sheet's `<h2>` (not the code field), so the warning is read first; then Tab reaches the field. The sheet traps focus, closes on Esc and the Cancel button (SC 2.5.7, v1 G11), and returns focus to the Approve button.
13. Errors: a wrong or expired code → inline message at the field, focus on the field, the sheet stays open, nothing is deployed. **Server answers `403 step_up_required`** (Eero's contract) → the same sheet shows the field with `{copy.auth.mfa.stepUpNeeded}`, never a generic failure. A role loss mid-session (`403 role_required`) → close the sheet and show AN.
14. While the request is in flight: the button label becomes "Deploying…", `aria-busy`, polite status. The user can't dismiss with Cancel during the commit (the commit is atomic server-side), but Esc and Cancel work before it is sent.
15. Success keeps v1's success screen (commit link, rollback hint). Copy is unchanged apart from "Approved by you".
16. Targets and keyboard: all 44; Enter inside the code field submits Approve; the field never auto-submits.

**Fallback (b): v1 step-up password just for Approve (only if the owner chooses it)**

17. The sheet is identical except the field is "Console password" (`autocomplete="current-password"`, show-password button, paste allowed, SC 3.3.8). The warning, file list, order, focus and errors are the same. A Google-only owner has no password to re-type under (b) unless she sets one; that is a reason the plan leans to (a). The label text changes only; there is no second layout to test.
18. Under (b) there is no `/login/verify` step and no enrolment screen.

### AF. Offline

1. Auth needs a connection. **Every auth screen** with a form shows a polite banner `{copy.auth.offline}` ("You're offline. Logging in needs a connection."), and the primary button is **disabled with the reason in text** (the same pattern as the Pay button in v1, `aria-disabled` or `disabled` plus the banner tied by `aria-describedby`). The Google button is disabled the same way.
2. **There is no "save for later" for credentials.** Passwords, codes and reset requests are never written to IndexedDB, sessionStorage or the service-worker queue (privacy-pii). This is a deliberate difference from the booking form's "Save my request and send it later".
3. When the connection returns, the banner goes away, the buttons enable, and one polite announcement "You're back online" is made. Typed input is kept the whole time.
4. The **booking wizard, planner and Deposit received** pages do not depend on auth and keep their own offline behaviour (v1 O rules). A signed-in or signed-out state never blocks them.
5. **Console offline:** the app shell loads from the cache; the content shows `{copy.auth.consoleOffline}` and disables chat and Approve; it never shows cached console data from a previous session (the service worker bypasses `/console*` and `/api/console/*`, v1 rule).
6. **Log out offline** works locally (AO-3).
7. Going offline while the session is valid does not log the user out; a failed token refresh is retried when back online, and only a real rejection ends the session (AO-5).

### AP. Installed PWA (iOS Home Screen and Android WebAPK), coordinating with Q16

*Pending Kit's Q16 report. Criteria below are written for the likely outcome and are conditional.*

1. The auth routes are normal in-app navigations in the installed app for **email and password** and TOTP. This is the dependable path and must be fully usable in standalone mode.
2. **Continue with Google in the installed app may complete in the browser** (iOS Safari has separate storage from the Home Screen app, and the redirect can leave the app). Build the screen so this is not a surprise:
   - When `display-mode: standalone` (or `navigator.standalone`) is true, show a short line under the Google button, `{copy.auth.google.installedHint}`: "Google may open your browser. If you don't come back to this app, use your email and password here."
   - When the app is not standalone, show no hint.
3. After a browser-completed Google login, the browser tab is the signed-in place. The destination page in that tab shows `{copy.auth.google.finishedInBrowser}` once, with the primary action "Go to the site" and the text "To use the installed app, log in there with your email and password." (Dawn writes the words; keep it two sentences.) Do not try to detect the installed app from the browser tab.
4. **Reset and confirmation links** open in the system browser from a mail app. The page they land on completes the action and always shows a short note, `{copy.auth.emailFinishedInBrowser}`, that you are signed in in the browser and can use the installed app by logging in there. We don't try to detect whether the app is installed.
5. **No install prompt on any auth page** (v1 install rule: only on Deposit received).
6. **If Kit finds Google works end to end in standalone**, remove the hint in AP-2 and AP-3 but keep the e-mail path fully tested. If Kit finds it cannot return at all on iOS, hide the Google button in standalone on iOS and show only e-mail and password, with a one-line `{copy.auth.google.useEmailInApp}`.
7. The service worker never caches an `/auth/*` URL with `code` or `token_hash`, and never intercepts Supabase or Google calls (Kit's `src/sw.ts` change, human commit).
8. Manual device check each release: installed iPhone app (Home Screen), Safari, installed Android app (WebAPK) and Chrome, for email log in, Google log in, reset link, confirmation link.

### AX. Account page (`/account`)

1. For any signed-in user. `<h1>` "Your account"; the email as text; primary "Log out"; a short section "Delete my account" with the sentence that deletion is handled by Daniella (`{copy.auth.account.deleteInfo}`) and a "Contact Daniella" mailto link (the app holds no key to delete users, plan §1.3).
2. No role, no id, no avatar, no Google name, no provider names displayed.
3. Signed out visitors are redirected to `/login?next=/account`.
4. Not in the tab bar, footer or manifest. The owner reaches it from the console header ("Account" link).

---

## 5. WCAG 2.2 AA by success criterion

| SC | Where | Requirement |
|---|---|---|
| **1.3.1, 1.3.5** | AG7 | Real `<label>`, `<fieldset>`/`<legend>` where grouped, `autocomplete` tokens on email, passwords and code |
| **1.4.1** | AG9, AC-3 | Rules and errors are text first; never colour alone; no red-only states |
| **1.4.3, 1.4.11** | AG17, AL-4 | Text 4.5:1, UI parts and focus ring 3:1, measured over the auth card background; Google's artwork is Google's |
| **1.4.4, 1.4.10** | AG | 320 px and 200% text, no horizontal scroll; longer copy (+30%) fits |
| **2.1.1, 2.1.2** | All | Everything by keyboard; sheets trap and release focus; Esc closes |
| **2.4.1, 2.4.2, 2.4.3, 2.4.6** | AG2, AG13 | Skip link, unique titles, logical order, headings that describe the screen |
| **2.4.7, 2.4.11** | AG | Visible focus; focus never hidden behind a sticky bar or the on-screen keyboard (`scroll-padding-bottom`, `scrollIntoView` on the error summary) |
| **2.5.7** | AM-12, AO-5 | Every sheet closes with a button as well as swipe; no drag-only action |
| **2.5.8** | AG12 | 44 px, floor 24 |
| **3.2.2, 3.2.3, 3.2.4** | AG | No context change on input; same order and naming everywhere |
| **3.2.6 Consistent Help** | AG3 | "Contact Daniella" at the same footer place on every auth page |
| **3.3.1, 3.3.3, 3.3.4** | AG10 | Errors identified, with a suggestion, next to the field and in a summary; no data is lost |
| **3.3.2** | AG, AM | Labels and instructions before the field, required marked in words |
| **3.3.7 Redundant Entry** | AL-6, AS-5, AR-3, AO-5, AM-11 | Email carried between sign up, forgot password and log in in memory; no confirm-password field; chat draft survives a session end |
| **3.3.8 Accessible Authentication (Minimum)** | AG5, AG6, AG7, AM-4, AM-17 | Paste and password managers allowed; no CAPTCHA or puzzle; the code field is a single `one-time-code` field; the setup key is text, so no step depends on reading a QR image; no memory-test only path |
| **4.1.2, 4.1.3** | AG16 | Names and roles for the show-password toggle (`aria-pressed`), buttons and sheets; status messages through `role="status"` or `role="alert"` without moving focus |

---

## 6. Screen reader checks (run each release, on a real device)

Record pass or fail and the SC for each. Synthetic account only.

### VoiceOver, iPhone (Safari and the installed app)

1. **Log in:** swipe from the top. Expect: heading "Log in" (level 1), the Google button read as "Continue with Google, button", then Email "text field, email", Password "secure text field", "Show password, toggle button, off", "Forgot password?, link", "Log in, button". Activate the password manager's AutoFill from the keyboard bar: both fields fill. Submit with wrong credentials: expect the alert read once, focus on the summary heading, the email still filled.
2. **Sign up (open):** the password rules are read with the field ("Password, secure text field, {rules}"). Submit: focus lands on the "Check your email" heading; the address is read as text; "Send the email again" reads its state and, after the cool-down, one "You can send the email again" announcement.
3. **Sign up (closed):** a single heading, one sentence, the Book button. No form, no hint about access.
4. **Reset:** the "check your email" text is identical for a registered and an unregistered address. In `/auth/reset-password` one password field and "Save new password".
5. **Callback:** "Signing you in…" is announced politely. Cancelled state is not announced as an error.
6. **Not-owner state:** open `/console` signed in as a normal test user: the heading is read first; no role words anywhere (rotor through headings and links).
7. **TOTP enrolment:** the QR image alt is read; the setup key is reachable with the rotor as text; "Copy setup key" announces "Setup key copied"; the code field is one field.
8. **Approve sheet:** on open, focus is on the sheet heading, the warning is read, Tab goes to the code field then "Approve and deploy" then "Cancel". Swipe past the sheet does not reach the page behind (focus trap). Cancel returns focus to Approve.
9. **Offline:** turn on airplane mode: the banner is announced once, the primary button is read as "dimmed" with the reason linked.

### TalkBack, Android (Chrome and the installed app)

1. The same as VoiceOver 1-9, plus: the password field is announced "Edit box, double tap to edit, password"; "Show password" reads as a toggle with its state; Google Password Manager or the user's own manager can fill both fields.
2. Tab/linear navigation reaches the footer "Contact Daniella" at the same position on every auth page (SC 3.2.6).
3. The six-digit field accepts the keyboard's one-time-code suggestion where Android offers one and accepts paste.
4. Back gesture on `/auth/callback` after success does not leave a blank or stale signed-in screen (AO-4).

### Desktop keyboard and zoom

Tab order matches section 4 for each screen; Enter submits; Esc closes sheets; 200% text and 320 px width have no clipped text or horizontal scroll; `prefers-reduced-motion` and `prefers-reduced-transparency` produce solid, still screens.

### Automated

`@axe-core/playwright` with tags `wcag2a, wcag2aa, wcag21a, wcag21aa, wcag22aa` on every route in section 2 and on each state (error summary, check-your-email, closed, cancelled, not-owner, approve sheet, offline): 0 violations. Supabase and Google hosts are mocked (Tess). Automated checks do not replace the manual scripts above.

---

## 7. Copy slots (Dawn fills these; Wren fixes only the constraints)

Rules for all slots: grade-8 reading level; Spanish-ready (one file, `src/content/en.ts`, room for +30%); never "Booked" or "Confirmed" about a session; nothing that reveals whether an account exists or what roles exist; no blame ("didn't match", not "you entered the wrong").

| Slot | Used in | Constraint |
|---|---|---|
| `{copy.auth.signUp.title}` | AS-1 | Short heading |
| `{copy.auth.signUp.privacy}` | AS-2 | One sentence, links to Privacy |
| `{copy.auth.signUp.closedTitle}`, `{copy.auth.signUp.closedBody}` | AS-9, AC-6 | Says booking needs no account. No access hint, no "invite", no "later" promise |
| `{copy.auth.confirmEmail.title}`, `{copy.auth.confirmEmail.body}` | AS-5 | Same for new and existing email. Mentions the spam folder |
| `{copy.auth.login.title}`, `{copy.auth.login.sessionEnded}` | AL-1, AL-8 | |
| `{copy.auth.google.button}` | AL-4 | **Fixed: "Continue with Google"** (not editable) |
| `{copy.auth.google.installedHint}`, `{copy.auth.google.finishedInBrowser}`, `{copy.auth.google.useEmailInApp}`, `{copy.auth.emailFinishedInBrowser}` | AP | Two sentences at most each; Kit's Q16 outcome decides which stay |
| `{copy.auth.passwordRules}` | AG9 | Values from the project setting; must match exactly |
| `{copy.auth.errors.loginFailed}` | AL-3 | One message for all failure causes; no cause named |
| `{copy.auth.errors.tooMany}`, `{copy.auth.errors.unavailable}`, `{copy.auth.errors.codeWrong}`, `{copy.auth.errors.passwordRejected}`, `{copy.auth.errors.reference}` | AL, AM, AR | Each says what happened and what to do next |
| `{copy.auth.reset.title}`, `{copy.auth.resetSent}`, `{copy.auth.reset.newTitle}`, `{copy.auth.reset.done}`, `{copy.auth.reset.expiredTitle}` | AR | `resetSent` is the same string for every address and begins with the "If an account exists..." form |
| `{copy.auth.callback.loadingTitle}`, `.cancelledTitle`, `.errorTitle`, `.slow`, `.closedTitle`, `.usedTitle` | AC | Cancelled reads as calm, not as a failure |
| `{copy.auth.loggedOut}`, `{copy.auth.loggedOutLocal}` | AO | The local version must not claim every device |
| `{copy.auth.notOwner.title}`, `{copy.auth.notOwner.body}` | AN | Title is the fixed phrase "This area is for the studio owner". Body must follow the AN-2 forbidden list |
| `{copy.auth.consoleCheckFailedTitle}` | AN-4 | Not about permission |
| `{copy.auth.mfa.enrolTitle}`, `.enrolDone`, `.verifyTitle`, `.stepUpLabel`, `.stepUpNeeded` | AM | The Approve warning text (commits to `main`, deploys the live site now) stays as in v1 |
| `{copy.auth.offline}`, `{copy.auth.consoleOffline}` | AF | `offline` says logging in needs a connection and that booking still works |
| `{copy.auth.noscript}` | AG18 | One sentence |
| `{copy.auth.account.deleteInfo}` | AX-1 | Deletion is handled by Daniella; says how long (open, Dawn and the owner) |

---

## 8. Needs, open items and dependencies

1. **Jana (supabase-auth-engineer, via the orchestrator):** confirm from official docs: (a) Supabase's response when signing up with an existing email, logging in unconfirmed, and with sign-ups off (for Q9 and AS-4, AS-9, AC-6); (b) cool-down values for resend and reset; (c) the minimum password length and rules setting; (d) whether TOTP and any recovery option exist on the chosen plan, and how a lost authenticator is reset; (e) whether Google sign-in for a brand-new user is blocked by the sign-ups-off toggle; (f) whether the recovery session carries `aal1` so the TOTP step after reset is required.
2. **Kit (Q16):** final installed-PWA behaviour for Google, to confirm or remove AP-2 and AP-3.
3. **Eero:** the closed-sign-ups flag (build-time or config, AS-10); the contract names `401 unauthorized`, `403 forbidden/role_required`, `403 step_up_required` are used in AM-13 and AN-1 (the UI must treat every non-owner reason as AN-1).
4. **Bastian:** confirm the "same screen for non-owner, no profile and failed check" rule (AN-1) and the no-hint wording list (AN-2); confirm no CAPTCHA at launch (AG5); confirm a second TOTP factor is not needed at launch (AM-7).
5. **Sable:** a solid, high-contrast treatment for auth cards (AG17), the Google button spacing and ring (AL-4), the "Show password" and "Copy setup key" button styles, and the not-owner screen (a calm, non-error look).
6. **Piper and Tess:** the auth pages (`/login`, `/signup`, `/auth/*`) and the Supabase config are deny-listed for console proposals (plan Q15), so they change by human commit only; QA tests assert both the screens and the absence of "Log in" or "Sign up" links on every public page (Q13).
7. **Owner questions this raises (add to plan §4 if the orchestrator agrees):** (a) accept that the public site shows no log-in link at launch; (b) if TOTP is chosen, which authenticator app is expected and what is the plan for a lost phone; (c) the deletion-request promise on `/account` (timeframe).
