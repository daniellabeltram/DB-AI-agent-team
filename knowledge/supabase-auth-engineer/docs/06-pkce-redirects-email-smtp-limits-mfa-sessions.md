# PKCE, redirect URLs, password reset, email, SMTP, rate limits, MFA and sessions

**Planned (D-009, not built).** Answers plan Q8, Q9, Q10 and Q12 (and feeds Q5 and Q11). Updated in Wave B2 for the rulings in `docs/plans/supabase-auth-plan.md` §5: **R-3** (no MFA outside `console.html`), **R-5** (single-use TOTP step-up), **R-6** (JWT 10 min, `global` sign-out), **R-9** (Site URL is `/auth/callback`), **R-14** (`token_hash` emails, password length 12, sign-ups off at launch). Where an older paragraph below differs, the ruling wins.

## Sources (all accessed 2026-12-01)

Saved copies of supabase.com pages (supabase.com was not reachable with WebFetch):

- https://supabase.com/docs/guides/auth/sessions/pkce-flow
- https://supabase.com/docs/guides/auth/redirect-urls
- https://supabase.com/docs/guides/auth/passwords
- https://supabase.com/docs/guides/auth/sessions
- https://supabase.com/docs/reference/javascript/auth-resetpasswordforemail and https://supabase.com/docs/reference/javascript/auth-signup

Official docs source files read as raw text from https://github.com/supabase/supabase (`apps/docs/content/guides/auth/`): `auth-email-templates.mdx`, `auth-smtp.mdx`, `rate-limits.mdx`, `auth-mfa.mdx`, `auth-mfa/totp.mdx`, `password-security.mdx`, `auth-captcha.mdx`, `general-configuration.mdx`. The published pages are the same names under https://supabase.com/docs/guides/auth/.

Not reachable / not read: https://supabase.com/pricing (plan prices), the rendered rate-limit table (it is a partial component in the source), https://supabase.com/docs/guides/auth/debugging/error-codes (rendered by a component).

## PKCE (pkce-flow page)

- After verification the user is sent to `https://app/...?code=<...>`; `exchangeCodeForSession(code)` swaps it for a session. **The code is valid 5 minutes and single-use.**
- The code verifier is "created and stored locally when the Auth flow is first initiated", so the exchange must happen in the **same browser and device**. `detectSessionInUrl: true` does the exchange automatically.
- Two flows started in one browser before the first finishes overwrite each other's verifier; an experimental `appendPkceFlowIdToRedirects` option adds `sb_flow_id`. We do not enable it (one sign-in at a time).
- The `signUp` and `resetPasswordForEmail` reference pages both say they support PKCE. The passwords page says PKCE reset needs "an intermediate token exchange step".

## Redirect URLs (redirect-urls page) , Q8

- **Site URL** is the default redirect when no `redirectTo` is given; set it to production. "Critical for email confirmations and password resets."
- **Additional redirect URLs** (allow list): `redirectTo` "should match" it. Wildcards: `*` any run of non-separator characters, `**` any characters, `?` one character, `[!a-z]` classes; separators are `.` and `/`. `**` suits local and preview URLs, but "we recommend setting the exact redirect URL path for your site URL in production". A bad `redirectTo` falls back to the Site URL (search summary; the page itself does not describe the mismatch case). On failure details arrive in the URL **fragment** (`window.location.hash`).
- Email templates: when you use `redirectTo`, use `{{ .RedirectTo }}` instead of `{{ .SiteURL }}`.

**Q8 recommendation (R-9 applied).** `flowType: "pkce"` on the public client (the console has no redirect leg). **Site URL = `https://<production-domain>/auth/callback`**, a page served by deny-listed `auth.html`, never `/`: the Auth server accepts any `redirect_to` path on the Site URL's host (plan §5.1), so the fallback must land in reviewed code. Additional redirect URLs are three **exact** entries, no wildcards: `https://<site>/auth/callback`, `/auth/confirm`, `/auth/reset-password`. Add `http://localhost:<port>/auth/callback` **only** in a separate dev project, never in production. Our `next` parameter accepts only same-origin relative paths (example 03). Google redirect URI is the Supabase callback URL, not ours (note 05). Netlify deploy previews need no entry (D-004 has no previews). *Unverified: how Supabase matches an exact entry that has a trailing slash or a query string. Example 03 models our own policy, not Supabase's matcher; test the real project.*

## Password reset and email confirmation, Q9

- `resetPasswordForEmail(email, { redirectTo })` "doesn't reveal whether an account exists"; with no match it sends nothing and returns without error. `PASSWORD_RECOVERY` fires when the link is used; then `updateUser({ password })`. The reset page must be public, the change-password step needs a signed-in session. `current_password` can be passed to `updateUser` (supabase-js 2.102.0 or newer, passwords page).
- **Confirm email** is on by default for hosted projects. With it on, `signUp` returns a user and no session. Existing confirmed email: an obfuscated fake user when both Confirm email and Confirm phone are on, else the error `User already registered` (leaks existence; show one generic message).
- Email templates (types: Confirm sign up, Invite, Magic link, Change email, Reset password, Reauthentication; variables `{{ .ConfirmationURL }}`, `{{ .Token }}` (6-digit OTP), `{{ .TokenHash }}`, `{{ .SiteURL }}`, `{{ .RedirectTo }}`, `{{ .Email }}`).
- **Server-side `token_hash` pattern** (the docs do not call it PKCE): the link points to our own page with `{{ .TokenHash }}`, `type` and `{{ .RedirectTo }}`; the page calls `verifyOtp`, then redirects. The default link puts the session in the URL fragment, which a server never sees.
- **Warning:** email scanners may open links and use up `{{ .ConfirmationURL }}` (the user sees an expired token). Mitigation: a button on our own page that calls `verifyOtp`, or send the OTP. Email-provider click tracking rewrites the links and breaks them: turn it off.
- Passwords: the docs advise at least 8 characters ("anything less than 8 is not recommended") and the strongest character requirements; no default or range for the minimum is stated. **Leaked-password protection (HaveIBeenPwned) needs the Pro plan or above.**

**Q9 recommendation.** Email confirmation on. Reset and sign-up responses identical whether or not the account exists. Use the `token_hash` plus `verifyOtp` link style for confirm and reset, with the click on our own `/auth/confirm` page (scanner-safe), because it works when the email opens in another browser (also what Kit needs for the installed PWA). **R-14: minimum password length 12**; every response is the same whether or not the account exists; no CAPTCHA; sign-ups are **off at launch**. Check the dashboard for which character-class settings the Free plan lets us set. Recovery for a TOTP user must not run an MFA call on `auth.html` (R-3); the build picks and tests one way (V2 plan §6 item 7). Leaked-password protection only if the owner chooses Pro.

## Email delivery and SMTP, Q10 (auth-smtp source)

- The **default** email service "will refuse to deliver messages to addresses that are not part of the project's team". It is "best-effort only" and for non-production use (exploring, testing templates with team members, demos). The messages-per-hour value is a placeholder in the source. The saved official pages (`auth-smtp`, `auth-rate-limits`), as recorded in plan §5.1, confirm **2 emails per hour** for the built-in provider (team members only, no SLA), and 30 per hour at the start for custom SMTP.
- After you save **custom SMTP**, messages go to all addresses, with "a low rate-limit of 30 messages per hour" that you can raise on the Rate Limits page.
- Custom SMTP needs host, port, username, password and a default From address. Named providers (non-exhaustive): Resend, AWS SES, Postmark, Twilio SendGrid, ZeptoMail, Brevo. Set up DKIM, DMARC and SPF for the sending domain. Configure in the dashboard (Authentication, SMTP) or the Management API. The SMTP password lives **only in the Supabase dashboard**.

**Q10 answer.** Yes: clients' confirm and reset emails would **not arrive** on the default sender. If sign-ups are open to clients, custom SMTP is required (provider, sender address and DNS records are owner decisions and may cost money). If sign-ups are off (owner only; the owner is a team member), the default sender is enough for her own reset email at a very low volume. It touches no Netlify setting. *Unverified: whether custom SMTP is available on the Free plan.*

## Rate limits, Q11 (rate-limits source)

- Limits are in the dashboard (Authentication, Rate Limits) or the Management API (`rate_limit_email_sent`, `rate_limit_verify`, `rate_limit_token_refresh`, `rate_limit_otp`, and others). IP-based limits use a **token bucket**; most buckets hold 30 requests; the rate sets the refill. Exceeding returns **429**. The per-endpoint numbers are a partial component in the source and were **not read** (*unverified: third-party summaries cite 30 per hour per IP for sign-ups and password sign-ins on Free; do not rely on that*).
- Sign-in goes from the browser straight to Supabase, so our Netlify rate limits and IP lockout do not protect passwords any more. CAPTCHA (hCaptcha or Cloudflare Turnstile) can be added for sign-in, sign-up and password reset (captcha page; OAuth is not mentioned). It costs WCAG 3.3.8 accessibility, which v1 avoided. Recommendation: no CAPTCHA at launch; TOTP for `super_admin`; keep `config.rateLimit` on every console function; revisit on abuse.

## MFA (TOTP) and AAL (auth-mfa, totp sources)

- TOTP MFA "is free to use and is enabled on all Supabase projects by default". Phone MFA is the other factor type (not needed). No plan information is on the page for either.
- supabase-js: `mfa.enroll({ factorType: "totp" })` returns a factor id and a QR code SVG (and a secret for manual entry); `mfa.challenge({ factorId })`; `mfa.verify({ factorId, challengeId, code })` makes the factor active and upgrades the session; `mfa.listFactors()`; `mfa.getAuthenticatorAssuranceLevel()` returns `currentLevel` and `nextLevel`. A code is valid for one 30 second step, one step of clock skew allowed.
- The level is the JWT `aal` claim (`aal1` or `aal2`; no claim means `aal1`). After password then TOTP, `amr` is `[{ method: "totp", timestamp }, { method: "password", timestamp }]` (most recent first). Unenrolling downgrades only after refresh.
- "Adding MFA to your app's UI does not in-and-of-itself offer a higher level of security." Enforce on the **server** (check `aal` in the verified claims) and in the database.
- *Unverified:* that `unenroll` and `challengeAndVerify` exist with the shapes we expect; the totp page did not cover them.

**Q5 and R-5.** Require `aal2` on every console request, and for Approve a TOTP `amr` entry (method `totp` or `mfa/totp`) no older than 300 s and no more than 60 s in the future, checked on the server from the verified claims. The step-up is **single use**: Blobs `auth/stepup/<sha256(session_id + ":" + totpTimestamp)>` is written `onlyIfNew`, and a conflict is 403 `step_up_required`. Re-verifying TOTP moves the `amr` timestamp (Auth server source, per plan §5.1). Per **R-3**, every MFA enrol, challenge and verify runs only on `console.html`, so an aal2 session never exists on a page that broadcasts its session. The MFA verify limit is 15 per minute per IP (`auth-rate-limits`, plan §5.1).

## Sessions and timeouts, Q12 (sessions page)

- Access token 5 minutes to 1 hour, default 1 hour. Refresh tokens do not expire, are single-use and rotate; reuse outside a 10 second interval terminates the whole session.
- **Time-box user sessions, Inactivity timeout and Single session per user are Pro plan and up.** They are checked only when a session refreshes, so the effective limit is the setting plus the JWT lifetime.
- `signOut` revokes refresh tokens but the access token lives until it expires.

**Q12 and R-6.** Set the JWT expiry to **10 minutes (600 s)** (inside the documented 5 minute to 1 hour range; nothing in the docs ties 15 minutes to Free), so a stolen access token is short-lived and a revoked GET-route token lives less long. Enforce the 8 hour absolute limit **on the server** from the oldest `amr` timestamp (sign-in time) in the verified claims (401 `session_expired`). Sign out with `signOut({ scope: "global" })`, falling back to `local` when offline. The v1 idle timeout (30 minutes) has no Free-plan server equivalent, so the console UI signs out after **30 minutes idle** (it wipes the in-memory client; a UX safeguard, not a server control). On Pro, also set the time-box (8 h) and inactivity timeout (30 min) as defence in depth.
