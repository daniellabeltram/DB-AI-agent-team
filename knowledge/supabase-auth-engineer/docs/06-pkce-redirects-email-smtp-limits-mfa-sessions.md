# PKCE, redirect URLs, password reset, email, SMTP, rate limits, MFA and sessions

**Planned (D-009, not built).** Answers plan Q8, Q9, Q10 and Q12 (and feeds Q5 and Q11). Updated in Wave B2 for the rulings in `docs/plans/supabase-auth-plan.md` §5: **R-3** (no MFA outside `console.html`), **R-5** (single-use TOTP step-up), **R-6** (JWT 10 min, `global` sign-out), **R-9** (Site URL is `/auth/callback`), **R-14** (`token_hash` emails, password length 12, sign-ups off at launch). Where an older paragraph below differs, the ruling wins.

**Updated in Wave D2 (2026-12-01).** The owner's answers (plan §6, §6.1) and the Wave D rulings R-19 to R-40 (§7) supersede the Wave B2 text on: **R-3** (custody; no Google on the console), **R-5** (the TOTP step-up), **R-9** (Site URL and redirect list; now R-22), **R-14** (sign-ups off; now on, R-31), and the Pro-only items in **R-6**. Each older section below is rewritten or marked "Superseded". New: the **Wave D facts** section at the end, with its sources (Jana's Wave D report §0 to §4, 2026-12-01).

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

**Q8 recommendation (R-9's pattern, R-22's host and list; supersedes the Wave B2 text).** Both auth-site entries use our own PKCE leg (R-23, notes 02 and 05). **Site URL = `https://<auth-host>/auth/callback`**, a page served by deny-listed `auth.html`, never `/`: the Auth server accepts any `redirect_to` path on the Site URL's host (`IsRedirectURLValid`, plan §5.1 and Wave D F8), so that host must serve only deny-listed code (R-21). The allow-list is four **exact** entries, no wildcards: `https://<auth-host>/auth/callback`, `/auth/confirm`, `/auth/reset-password` and `/console/callback`. **`<main-host>` appears nowhere in Supabase.** Add `http://localhost:<port>/...` **only** in a separate dev project, never in production. Our `next` parameter accepts only same-origin relative paths scoped per entry (example 03). Google's redirect URI is the Supabase callback URL, not ours (note 05). Netlify deploy previews need no entry (D-004 has no previews). Wave D (Auth server source `request.go` l.129-134): for non-wildcard entries the match is exact, **query string included**, against the URL without its fragment. *Unverified on the hosted project: trailing slashes and what `{{ .RedirectTo }}` holds when a redirect falls back to the Site URL. Example 03 models our own policy, not Supabase's matcher.*
- Email templates build their links from `{{ .RedirectTo }}`, `token_hash` and `type`, **never** from `{{ .SiteURL }}` plus a path, because the Site URL carries a path. The code always passes `redirectTo` and `emailRedirectTo` explicitly, built from `AUTH_ORIGIN`.

## Password reset and email confirmation, Q9

- `resetPasswordForEmail(email, { redirectTo })` "doesn't reveal whether an account exists"; with no match it sends nothing and returns without error. `PASSWORD_RECOVERY` fires when the link is used; then `updateUser({ password })`. The reset page must be public, the change-password step needs a signed-in session. `current_password` can be passed to `updateUser` (supabase-js 2.102.0 or newer, passwords page).
- **Confirm email** is on by default for hosted projects. With it on, `signUp` returns a user and no session. Existing confirmed email: an obfuscated fake user when both Confirm email and Confirm phone are on, else the error `User already registered` (leaks existence; show one generic message).
- Email templates (types: Confirm sign up, Invite, Magic link, Change email, Reset password, Reauthentication; variables `{{ .ConfirmationURL }}`, `{{ .Token }}` (6-digit OTP), `{{ .TokenHash }}`, `{{ .SiteURL }}`, `{{ .RedirectTo }}`, `{{ .Email }}`).
- **Server-side `token_hash` pattern** (the docs do not call it PKCE): the link points to our own page with `{{ .TokenHash }}`, `type` and `{{ .RedirectTo }}`; the page calls `verifyOtp`, then redirects. The default link puts the session in the URL fragment, which a server never sees.
- **Warning:** email scanners may open links and use up `{{ .ConfirmationURL }}` (the user sees an expired token). Mitigation: a button on our own page that calls `verifyOtp`, or send the OTP. Email-provider click tracking rewrites the links and breaks them: turn it off.
- Passwords: the docs advise at least 8 characters ("anything less than 8 is not recommended") and the strongest character requirements; no default or range for the minimum is stated. **Leaked-password protection (HaveIBeenPwned) needs the Pro plan or above.**

**Q9 recommendation (Wave D2).** Email confirmation on, **and Confirm phone on too**, or `signUp` reveals that an account exists (`js-auth-signup`). Reset and sign-up responses identical whether or not the account exists. Use the `token_hash` plus `verifyOtp` link style for confirm and reset, **on a tap** on our own `/auth/confirm` or `/auth/reset-password` page, never on page load (mail scanners burn one-time links; wording AC-10), because it works when the email opens in another browser. **R-14 stands except sign-ups: minimum password length 12**; the same response for every account; no CAPTCHA at launch; **sign-ups are on (R-31, owner answer 3), after the launch gates**. Unconfirmed users cannot sign in (general configuration). Check the dashboard for which character-class settings the Free plan lets us set. There is no TOTP, so the TOTP-user password-reset question (V2 plan §6 item 7) is moot. Leaked-password protection is Pro only, so it is dropped.

## Email delivery and SMTP, Q10 (auth-smtp source)

- The **default** email service "will refuse to deliver messages to addresses that are not part of the project's team". It is "best-effort only" and for non-production use (exploring, testing templates with team members, demos). The messages-per-hour value is a placeholder in the source. The saved official pages (`auth-smtp`, `auth-rate-limits`), as recorded in plan §5.1, confirm **2 emails per hour** for the built-in provider (team members only, no SLA), and 30 per hour at the start for custom SMTP.
- After you save **custom SMTP**, messages go to all addresses, with "a low rate-limit of 30 messages per hour" that you can raise on the Rate Limits page.
- Custom SMTP needs host, port, username, password and a default From address. Named providers (non-exhaustive): Resend, AWS SES, Postmark, Twilio SendGrid, ZeptoMail, Brevo. Set up DKIM, DMARC and SPF for the sending domain. Configure in the dashboard (Authentication, SMTP) or the Management API. The SMTP password lives **only in the Supabase dashboard**.

**Q10 answer (Wave D2).** Clients' confirm and reset emails would **not arrive** on the default sender. **Sign-ups are on (R-31), so custom SMTP is required and must be set before sign-ups open** (provider, sender address, DNS records (SPF, DKIM, DMARC) and budget are owner decisions, plan §7.5): a transactional provider sending from its own subdomain, a send-only credential kept only in the Supabase dashboard, click and open tracking off, never her personal Gmail or Workspace SMTP; raise the 30 per hour limit only as far as needed. It touches no Netlify setting. *Unverified: the page names no plan restriction for custom SMTP or the Send Email hook, and provider cost is unverified.*

## Rate limits, Q11 (rate-limits source)

- Limits are in the dashboard (Authentication, Rate Limits) or the Management API (`rate_limit_email_sent`, `rate_limit_verify`, `rate_limit_token_refresh`, `rate_limit_otp`, and others). IP-based limits use a **token bucket**; most buckets hold 30 requests; the rate sets the refill. Exceeding returns **429**. The per-endpoint numbers are a partial component in the source and were **not read** (*unverified: third-party summaries cite 30 per hour per IP for sign-ups and password sign-ins on Free; do not rely on that*).
- Sign-in goes from the browser straight to Supabase, so our Netlify rate limits and IP lockout do not protect client passwords. The console is protected by the Google-only sign-in plus the console-password unlock (our own lockout and scrypt, R-25). CAPTCHA (hCaptcha or Cloudflare Turnstile) costs WCAG 3.3.8 accessibility, which v1 avoided; its scope is in the Wave D section below. Recommendation (R-31): **no CAPTCHA at launch**; keep `config.rateLimit` on every console function and 5 per 60 s on unlock; revisit on abuse, with a security ruling.

## MFA (TOTP) and AAL (auth-mfa, totp sources) — Superseded in Wave D (R-5, R-24; no MFA anywhere)

*Kept as the record of what the docs say. We call none of this: the owner answered "No" to a TOTP step-up (plan §6, answer 4), and R-24 removes every `mfa.*`, `listFactors` and `getAuthenticatorAssuranceLevel` call. MFA enrolment and verification are switched off in the dashboard (*unverified* that they can be); if not, the console ignores `aal` and the unlock still gates. The Approve step-up is the console password (R-26). Non-TOTP factors (passkeys, WebAuthn) exist in auth-js but are the paid "Advanced MFA" add-on, not on Free (billing page).*

- TOTP MFA "is free to use and is enabled on all Supabase projects by default". Phone MFA is the other factor type (not needed). No plan information is on the page for either.
- supabase-js: `mfa.enroll({ factorType: "totp" })` returns a factor id and a QR code SVG (and a secret for manual entry); `mfa.challenge({ factorId })`; `mfa.verify({ factorId, challengeId, code })` makes the factor active and upgrades the session; `mfa.listFactors()`; `mfa.getAuthenticatorAssuranceLevel()` returns `currentLevel` and `nextLevel`. A code is valid for one 30 second step, one step of clock skew allowed.
- The level is the JWT `aal` claim (`aal1` or `aal2`; no claim means `aal1`). After password then TOTP, `amr` is `[{ method: "totp", timestamp }, { method: "password", timestamp }]` (most recent first). Unenrolling downgrades only after refresh.
- "Adding MFA to your app's UI does not in-and-of-itself offer a higher level of security." Enforce on the **server** (check `aal` in the verified claims) and in the database.
- *Unverified:* that `unenroll` and `challengeAndVerify` exist with the shapes we expect; the totp page did not cover them.

**Q5 and R-5 (superseded by R-25, R-26, R-30).** The Wave B2 text required `aal2` on every console request and a fresh single-use TOTP `amr` entry on Approve (Blobs `auth/stepup/*`). All of that is gone: `aal2`, `mfa_required`, `step_up_required` and `auth/stepup/*` no longer exist in the plan. The replacement is the console-password unlock (`auth/unlock/<sha256(session_id)>`) and the password typed on every Approve (V2-C2).

## Sessions and timeouts, Q12 (sessions page)

- Access token 5 minutes to 1 hour, default 1 hour. Refresh tokens do not expire, are single-use and rotate; reuse outside a 10 second interval terminates the whole session.
- **Time-box user sessions, Inactivity timeout and Single session per user are Pro plan and up.** They are checked only when a session refreshes, so the effective limit is the setting plus the JWT lifetime.
- `signOut` revokes refresh tokens but the access token lives until it expires.

**Q12 and R-6.** Set the JWT expiry to **10 minutes (600 s)** (inside the documented 5 minute to 1 hour range; nothing in the docs ties 15 minutes to Free), so a stolen access token is short-lived and a revoked GET-route token lives less long. Enforce the 8 hour absolute limit **on the server** from the oldest `amr` timestamp (sign-in time) in the verified claims (401 `session_expired`). Sign out with `signOut({ scope: "global" })`, falling back to `local` when offline. The v1 idle timeout (30 minutes) has no Free-plan server equivalent, so the console UI signs out after **30 minutes idle** (it calls `POST /api/console/lock`, then wipes the in-memory client; a UX safeguard, not a server control). The owner is on **Free** (plan §6), so the Pro time-box and inactivity timeout are unavailable and dropped (R-33). The unlock record also lasts at most 8 h.

## Wave D facts (sources: Jana's Wave D report §0 to §4, 2026-12-01; the Auth server source and the saved official pages named in each line)

**Sessions and step-ups (Auth server source, `internal/tokens/service.go` l.873-942, `models/refresh_token.go`, `token.go`, `verify.go`, `reauthenticate.go`, `user.go`; auth-js `GoTrueClient.ts`):**
- **Every sign-in creates a new session** (new `session_id`): `signInWithPassword` while signed in gives `aal1` and `amr` `[{password, now}]`; the PKCE exchange `[{oauth, now}]`; `signInWithOtp` + `verifyOtp` `[{otp, now}]`. The old session stays valid until signed out. Password and OAuth **never refresh a timestamp on an existing session**; only MFA verify adds a claim to an existing session (`updateMFASessionAndClaims`, `token.go` l.377+).
- `POST /verify` always issues method `otp`, whatever the type (`verify.go` l.285).
- **`reauthenticate()` cannot serve as a step-up.** `GET /reauthenticate` only emails a nonce; the nonce is checked only in the password branch of `PUT /user`, and only when "Secure password change" is on and the session is over 24 h old (`user.go` l.154-165); `updateUser` saves the same session and returns no new token (`GoTrueClient.ts` l.3426-3485).
- Rejected step-ups (R-26): email one-time code (Jana §1: her inbox is likely the same Google account, the project-wide email budget can be drained by others, it is slow); a fresh password `amr`; a fresh Google sign-in (silent minting, no Google `auth_time`); the `reauthenticate` nonce; passkeys (paid add-on); none. A fresh Google sign-in is **not** a robust step-up for the same reason.

**Implicit flow and pass-through (Auth server source):** a request without `code_challenge` gets the implicit flow (`api/pkce.go` `getFlowFromChallenge`, l.82-88) and nothing turns it off; `/authorize` passes non-reserved parameters (including `prompt`) through to Google (`api/external.go` l.71-90). See note 05 and threat N-8.

**Rate limits (`auth-rate-limits`, `observability` and config sources; per IP unless noted):**

| What | Limit |
|---|---|
| signup, recover, resend, magiclink, otp, user | 30 per 5 min, burst 30 |
| signup confirmation, password reset, OTP | 60 s per user |
| verify | 30 per 5 min |
| token (password, refresh, PKCE grants) | 150 per 5 min |
| MFA challenge and verify | 15 per min, not customizable |
| anonymous sign-ins | 30 per hour |

- The default OTP and email-link expiry is 1 h (`sbdocs/config.ts`); **Email OTP expiration also governs confirmation and recovery links**, so don't make it very short. OTPs share the Magic Link template, which must contain `{{ .Token }}` (`auth-email-passwordless.mdx`); we do not use email OTP.
- The 30-per-hour email budget is project-wide; one IP can spend it many times over and block client confirmations (a closed failure, still a denial of service). *Unverified:* whether `GET /auth/v1/user` is rate limited (see note 03).

**CAPTCHA scope (middleware l.247-308):** applies to signup, recover, resend, magiclink, otp, the password grant, web3, passkey authentication and SSO. It does **not** apply to the PKCE, refresh or id_token grants, or to `/authorize`. Turning it on would force a third-party widget onto the auth origin (the console's password sign-in and `/otp` need a token), against R-21, so no CAPTCHA at launch. Plan restriction for CAPTCHA: the page names none.

**Anonymous and unconfirmed callers (RLS, Wave D §3):** with the publishable key and no session they can call the Auth endpoints; `signUp` and `/otp` (with `create_user` true) create `auth.users` rows and our trigger inserts a `profiles` row with role `user` even before confirmation (database storage; each call can send email). They get nothing from the Data API. Anonymous sign-ins would get the `authenticated` role (`auth-anonymous`): keep them off.

**Free plan (pausing, billing, MAU, logs pages):** pausing after 7 days of low "user database activity"; 2 free projects; 500 MB database, 5 GB egress, 50,000 MAU; API and database logs 1 day (Auth logs *unverified*); JWT expiry 10 min allowed; time-box, inactivity timeout, single session, leaked-password check, log drains and Advanced MFA are Pro or paid. Detail in note 01.

**Email setup facts (`auth-smtp`):** the default sender reaches only team addresses, 2 per hour, no SLA; custom SMTP starts at 30 per hour; DKIM, DMARC and SPF are required for the sending domain.
