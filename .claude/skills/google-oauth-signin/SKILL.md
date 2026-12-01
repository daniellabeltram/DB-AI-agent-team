---
name: google-oauth-signin
description: Planned (D-009 amendment A1, not built) Continue with Google through Supabase for PhotobookingTeam on both entries of the separate auth site (the console is Google only) - our own PKCE leg with memory-only sessions, the prompt and pass-through facts, the Google Cloud Web OAuth client and consent screen, the authorized redirect URI, the three scopes (openid, email, profile), button branding rules and the installed-iPhone caveats. Use when building, configuring or reviewing Google sign-in, its redirects, its button or its owner setup steps.
user-invocable: false
---

# Google sign-in with Supabase (S30)

**Planned (D-009, not built).** No Google Cloud project or Supabase provider exists yet.

**Google is on both auth-site entries (D-009 amendment A1; R-23, R-24).** The **console** (`console.html`) signs in with **Google only** (no email and password form, no MFA), and the public pages (`auth.html`) offer Google next to email and password. Both run through **our own PKCE leg** in `src/auth/oauth.ts` with a memory-only client (`persistSession: false`), not `signInWithOAuth`, because a stock client that survives the redirect would have to persist and broadcast the session. Google never grants `super_admin`: the role comes from `public.profiles`, and the console also needs the console-password unlock. Rulings: `docs/plans/supabase-auth-plan.md` §7 (R-22 to R-24, R-31, R-37); contract V2-C5 in `docs/plans/v2-auth-build-plan.md` §3. Linking her Google sign-in to a dashboard-created user while sign-ups are off is *Unverified* (R-32). A first-time Google sign-in **is blocked** by "Allow new users to sign up = off" (`signup_disabled`, Auth server source).

Owner: `supabase-auth-engineer`. Shared by `security-expert` and `frontend-engineer`.

Sources and read dates: `knowledge/supabase-auth-engineer/docs/05-google-sign-in.md`. Official page: https://supabase.com/docs/guides/auth/social-login/auth-google . Google's web-server OAuth page (https://developers.google.com/identity/protocols/oauth2/web-server) was read by Jana in Wave D (saved copy, 2026-12-01) for the `prompt` values only. Google's branding (https://developers.google.com/identity/branding-guidelines) and consent screen (https://support.google.com/cloud/answer/10311615) pages could **not** be reached, so every rule below marked *Unverified* must be re-read before the build.

## The flow (Planned, R-23)

1. `startGoogleSignIn({ entry, next })` generates an S256 verifier, keeps `{ verifier, createdAt, next }` in that tab's `sessionStorage` (`pb-pkce-console` or `pb-pkce-public`) and navigates the whole page to `<url>/auth/v1/authorize?provider=google&redirect_to=<exact>&code_challenge=<c>&code_challenge_method=s256`. `redirect_to` is `AUTH_ORIGIN + "/console/callback"` on the console and `AUTH_ORIGIN + "/auth/callback"` on the public pages. A top-level navigation, so no Google host is needed in the CSP `connect-src`.
2. Google asks for consent. Google redirects to the **Supabase** callback `https://<project-ref>.supabase.co/auth/v1/callback`, then Supabase redirects to our `redirect_to` with `?code=`.
3. The callback page (`finishOAuthCallback`) reads the verifier and deletes it **before** the exchange (refuse it if missing or older than 5 min), posts `{ auth_code, code_verifier }` to `<url>/auth/v1/token?grant_type=pkce`, calls `setSession` on the memory client, strips the query with `history.replaceState`, and goes to a same-origin relative `next`. Fragment tokens are refused and cleared. It handles three outcomes: success, a missing verifier or failed exchange, and a cancelled or errored return (`error`, `error_description`), and shows a fallback panel instead of a blank page.
4. A first-time Google user gets a `profiles` row with role `user` from the sign-up trigger. On the console, a client account gets 403 `role_required`.
5. The unlock needs an `amr` entry with method `oauth` (R-25). *Unverified until the dev-project check:* that this exchange yields `oauth` on the hosted project.

## What Google and Supabase pass through (Planned; verified in Wave D)

- Supabase's `/authorize` **passes non-reserved query parameters through to Google**. The reserved list is `client_id, client_secret, redirect_uri, response_type, state, code_challenge, code_challenge_method, code_verifier, nonce` (`api/external.go` l.71-90). `prompt` is **not** reserved.
- Google's `prompt=none` means "Don't display any authentication or consent screens"; with no `prompt`, the user "will be prompted only the first time" (Google OAuth web-server page, saved copy). So proposal-editable code could try a silent mint with `prompt=none`; this is one reason the Site URL host serves only deny-listed code (R-21). *Unverified end to end:* that Google completes silently through Supabase (dev-project check N-8). **We never pass `prompt`, `access_type` or `login_hint`** (Google's `prompt` values are `none`, `consent` and `select_account` only, so `prompt=login` is not one: plan R-26, Bastian's finding W-4; I did not re-read Google's page for this, so treat the list as reported).
- Supabase's JWT carries **no Google `auth_time`**, so our server cannot prove Google re-prompted. That is why a fresh Google sign-in is not the Approve step-up (R-26): the console password is. Google's `max_age` is *Unverified*.
- Google sign-in creates a **new session** (new `session_id`, `amr` = `[{oauth, now}]`); it never refreshes a timestamp on an old session.

## Google Cloud setup (owner steps, Planned)

| Step | Value |
|---|---|
| Project | A Google Cloud project in the owner's name |
| Scopes (Data Access) | `openid` (add by hand), `userinfo.email`, `userinfo.profile`. **Nothing else.** Extra scopes can trigger a long Google verification |
| OAuth client | Type **Web application** |
| Authorized JavaScript origins | The **auth site's** origin `https://<auth-host>` (no path), where both entries run. Whether the main host is also needed is *Unverified* (the main site only links out; our leg is a top-level redirect). `http://localhost:<port>` only in a dev project |
| Authorized redirect URI | The Supabase callback URL shown on the dashboard's Google provider page (unchanged by the two sites). **Not** our `/auth/callback` or `/console/callback` |
| Client ID and Client secret | Pasted into the Supabase dashboard only. **The secret never enters our code, env vars, docs, tests or prompts** |
| Consent screen | App name, logo, support email. Brand verification can take a few business days. Unverified: publish the app to production, otherwise only listed test users can sign in |
| Domain on the consent screen | Users see `<project-ref>.supabase.co` unless a Supabase custom domain is set up. Supabase says that "does not inspire trust" and eases phishing. The add-on's price and Free availability are unverified. Owner decision |
| Authorized domains with two hosts | *Unverified* (Jana, Google skill): which domains the consent screen needs when the main site and the auth site are two hosts. Its home page and privacy-policy links point at the main site. Check in the Google Cloud console before the build |

Do not pass `access_type=offline`, `prompt` (any value) or `login_hint`, and do not store Google tokens: we never call Google APIs. Do not show Google's avatar or name (privacy minimisation). A per-flow `sb_flow_id` is not enabled (one sign-in at a time).

## The "Continue with Google" button (Unverified, from a search summary of Google's page)

- Allowed labels: "Sign in with Google", "Sign up with Google", "Continue with Google". Never "Google" alone. Translation is allowed. The label text lives in `src/auth/copy.ts` (R-18), not in the proposable `src/content/copy.ts`.
- The standard multicolour **G** on a white background, not recoloured, resized apart from the button, or shown alone. Themes light, neutral or dark; rectangular or pill. Light: fill `#FFFFFF`, stroke `#747775`, text `#1F1F1F`. Dark: `#131314`, stroke `#8E918F`, text `#E3E3E3`. Neutral: `#F2F2F2`, no stroke.
- At least as prominent as any other sign-in option. 44 px minimum touch target, visible focus, and an accessible name that includes the visible label (WCAG 2.2: 2.5.8, 2.5.3).
- Open point for Sable, Wren and the owner: Google's guidance differs between the Google Identity Services button and a self-built button for a server-side OAuth redirect. Read the branding page, then pick Google's pre-approved SVG assets (safe default) or the GIS button. The GIS button needs `accounts.google.com/gsi/client` in the CSP and the service worker rules, and `signInWithIdToken` with a nonce, so it is not the default.

## The installed iPhone app and the auth site (Unverified, R-37; Kit's A8 report)

The auth site has **no service worker, no manifest and is not installable**. The main app's "Sign in" link is a plain anchor that leaves the app's scope for another origin. Nobody has confirmed from an official page where that opens on iOS (an in-app browser view or Safari), where a Google return lands, or whether a Mail link lands there. Design so it does not matter:

- On the public pages, Google is **never the only way in**: email and password sit beside it. The console is Google only, so the owner signs in to `/console` from a normal browser tab (R-15).
- Sessions are memory-only (R-23): a client signs in again after a reload or a new tab, and that is the owner's accepted trade-off (§6.1). The PKCE verifier is per tab in `sessionStorage`; whether `sessionStorage` is copied into a tab opened with `noopener` is *Unverified* (Tess E2E). The console refuses to run with an opener.
- Emailed links (confirm, reset) use the `token_hash` plus `verifyOtp` style, run on a tap, so they work in any browser context.
- The main site's service worker (human commit to `src/sw.ts`) serves no app shell for navigations to `/login`, `/signup`, `/account*`, `/console*` or `/auth/*`, and keeps its bypass for any same-origin GET with `code`, `token_hash`, `access_token`, `refresh_token`, `error`, `error_code` or `error_description` as a backstop. A URL hash never reaches a service worker.
- Device checks run on a **real iPhone**; Android is covered by emulation only (owner answer 9). Kit records where the Sign in link opens before sign-ups go on (R-31 gate).

## Never

Request more scopes than the three. Put the Google client secret anywhere in the repo or Netlify. Treat the Google email as proof of anything beyond "this person controls that address". Let `next` or `redirectTo` take a value from the URL without the exact-match and same-origin checks. Pass `prompt` or any other parameter to `/authorize`. Add the Google Identity Services script or any Google host to the auth site's CSP. Use Google re-authentication as the Approve factor.
