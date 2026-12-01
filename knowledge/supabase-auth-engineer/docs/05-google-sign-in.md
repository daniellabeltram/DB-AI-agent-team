# Continue with Google (Supabase provider, Google Cloud, branding)

**Planned (D-009, not built).**

**Updated in Wave D2 (2026-12-01), superseding the Wave B2 text (R-3):** the owner chose **Google only for the console**. Google now runs on **both entries of the auth site** (`console.html` and `auth.html`), through **our own PKCE leg** in `src/auth/oauth.ts` with memory-only clients (`persistSession: false`), not through `signInWithOAuth` (R-23, R-24). The earlier `createPublicClient()` with `sessionStorage` and `persistSession: true` is the stock-PKCE *fallback* only. There is no email and password form and no TOTP on the console, and no MFA call anywhere. Google never grants `super_admin`: the role comes from `profiles`, and the console also needs the console-password unlock (R-25), which requires an `oauth` `amr` entry. The two sites, the Site URL on the auth host and the four redirect URLs are in R-20 to R-22.

## Sources (all accessed 2026-12-01)

- https://supabase.com/docs/guides/auth/social-login/auth-google (saved copy; the saved text is cut off partway through the nonce step, so the tail of the page was not read)
- https://supabase.com/docs/reference/javascript/auth-signinwithoauth (saved copy)
- https://supabase.com/docs/guides/auth/sessions/pkce-flow (saved copy)
- Google Sign-In branding: https://developers.google.com/identity/branding-guidelines , **not reachable** with WebFetch. *Unverified: everything about button rules below comes from a web-search summary of that page and of https://developers.google.com/identity/gsi/web/guides/offerings.*
- Google consent screen and verification: https://support.google.com/cloud/answer/10311615 and https://support.google.com/cloud/answer/13461325 , **not reachable**. *Unverified: web-search summary only.*
- Google OAuth web server flow: https://developers.google.com/identity/protocols/oauth2/web-server , **not reachable in Wave B2 (no facts taken then). Read by Jana in Wave D (saved copy, 2026-12-01)** for the `prompt` parameter only (see "What Google and Supabase pass through").
- Supabase Auth server source `api/external.go`, `custom_oauth_admin.go`, `api/pkce.go`, `gotrue/request.go` (raw `supabase/auth` master, read 2026-12-01 in Wave D). *Unverified: that hosted Supabase runs exactly this code (the commit SHA could not be fetched).*
- Installed-PWA behaviour: Kit's A8 report says no official page for iOS Home Screen or Android WebAPK behaviour could be reached. **Treat every platform claim as unverified until a person tests on a real iPhone and Android phone.**

## Setup (Supabase guide, read)

1. Google Cloud project, then the Google Auth Platform console: **Audience**, **Data Access (Scopes)**, **Branding**, **Verification**.
2. Scopes: `openid` (add manually), `.../auth/userinfo.email` and `.../auth/userinfo.profile` (added by default). Extra scopes, "especially those on the sensitive or restricted list", may need Google verification "which may take a long time". We use only these three and request no others.
3. Create an OAuth client of type **Web application**.
   - **Authorized JavaScript origins**: the **auth site's** origin `https://<auth-host>` (where both entries run; the Supabase guide's example is a site origin with no path). *Unverified: whether the main host must also be listed, and which authorized domains the consent screen needs with two hosts (Jana, Google skill).* Add `http://localhost:<port>` only while developing and remove it before production.
   - **Authorized redirect URI**: the **Supabase project's callback URL** (shown on the Google provider page in the dashboard; of the form `https://<project-ref>.supabase.co/auth/v1/callback`). It is not our own `/auth/callback`.
4. Put the Client ID and **Client Secret** on the Google provider page in the Supabase dashboard. **The secret stays in the dashboard only.** It never goes in our code, env vars, docs or prompts.
5. Consent screen: users see `<project-ref>.supabase.co` unless a Supabase custom domain is set up (the guide strongly recommends one, for example `auth.example.com`, because the raw domain "does not inspire trust and can make your application more susceptible to successful phishing"). Brand verification (logo and name) "is not automatic and may take a few business days".
6. *Unverified (search summary):* a Google Cloud project whose publishing status is **Testing** allows only listed test users to sign in; the owner must **Publish app** to "In production" for everyone. Apps that request only `openid`, email and profile do not need the full sensitive-scope verification. Check the consent-screen page in the Cloud console.
7. *Unverified:* the price of Supabase's custom-domain add-on.

## The sign-in call (Supabase reference, read) and our own leg (R-23)

```js
// Reference only (the stock call, our fallback):
await supabase.auth.signInWithOAuth({
  provider: "google",
  options: { redirectTo: "https://<auth-host>/auth/callback" }, // must be in the redirect allow list
});
```

- The stock call redirects the browser to Google (a top-level navigation, not a `fetch`), then to the Supabase callback, then to our `redirectTo` with `?code=...` (PKCE). The code is valid 5 minutes and single-use; the code verifier is stored in the browser that started the flow, so the exchange must happen there (pkce page). **Planned (D-009, not built): we do not use it.** A memory-only stock client loses the verifier on the redirect, and a client that keeps it persists and broadcasts the session (note 02).
- **Our own leg** (`src/auth/oauth.ts`, plan R-23): an S256 verifier (WebCrypto; example 03 tests the RFC 7636 vector) is kept in that tab's `sessionStorage` (`pb-pkce-console` or `pb-pkce-public`); navigate to `<url>/auth/v1/authorize?provider=google&redirect_to=<exact>&code_challenge=<c>&code_challenge_method=s256`; on `/console/callback` or `/auth/callback` read and delete the verifier, then `POST <url>/auth/v1/token?grant_type=pkce` with `{ auth_code, code_verifier }` and `setSession` on the memory client. Verified in auth-js 2.120.0 and the server source, **not** in the public docs.
- Do not pass `queryParams` `access_type=offline` or `prompt` (any value): `access_type=offline` and `prompt=consent` only exist to get a Google refresh token, which we do not need, and `prompt` is a pass-through (below). We never store Google tokens.
- We show no Google avatar or name (privacy minimisation, plan Q7).
- Alternative the guide documents: Google's pre-built button, One Tap, via `https://accounts.google.com/gsi/client` and `signInWithIdToken({ provider: "google", token, nonce })`. It adds a third-party script and a Google host to the CSP, so it is **not** our default. A raw nonce goes to Supabase and its SHA-256 hex to Google.

## Branding rules for the "Continue with Google" button (Unverified, search summary of Google's page)

- Allowed labels: "Sign in with Google", "Sign up with Google", "Continue with Google" (translation is allowed). Do not use the word "Google" alone as the label.
- The Google "G" must be the standard multicolour G on a white background, unaltered, never alone, never monochrome.
- Themes: light, neutral, dark; shapes: rectangular or pill. Light theme: fill `#FFFFFF`, stroke `#747775`, text `#1F1F1F`; dark: fill `#131314`, stroke `#8E918F`, text `#E3E3E3`; neutral: fill `#F2F2F2`, no stroke, text `#1F1F1F`; text Google Sans Medium 14/20.
- Show it at least as prominently as other third-party sign-in options.
- **Open point:** the summary also says buttons "generated by the Google Identity Services JavaScript library" are required for the GIS flow, and that older guidance allowed self-built buttons for the server-side OAuth flow. Which applies to a redirect flow started by `signInWithOAuth` is **unresolved**. Before building the button, a person reads https://developers.google.com/identity/branding-guidelines and decides between Google's pre-approved SVG/PNG assets (safe default for a self-hosted button) and the GIS button.

## What Google and Supabase pass through (Wave D, read 2026-12-01)

- **`/authorize` passes non-reserved query parameters through to Google.** The reserved list is `client_id, client_secret, redirect_uri, response_type, state, code_challenge, code_challenge_method, code_verifier, nonce` (Auth server `api/external.go` l.71-90; `custom_oauth_admin.go` l.765). `prompt` is **not** reserved.
- **Google's `prompt=none`** means "Don't display any authentication or consent screens"; without a `prompt`, the user "will be prompted only the first time" (Google OAuth web-server page, saved copy, read by Jana). Google's `prompt` values are `none`, `consent` and `select_account` (plan R-26, Bastian W-4; not re-read by me); `prompt=login` is not one.
- **A request without `code_challenge` gets the implicit flow** (tokens in the URL fragment; `api/pkce.go` l.82-88), and any path on the Site URL's host is a valid `redirect_to` (`request.go`, `IsRedirectURLValid`). Together: code on a page the Site URL host serves could navigate to `/auth/v1/authorize?provider=google&prompt=none&redirect_to=<any path on that host>` and get the owner's full session back, possibly with no click (threat N-8). *Unverified end to end: that Google completes silently through Supabase; dev-project check.* This is why the Site URL host is the auth site, which serves only deny-listed code (R-21, R-22).
- **No Google `auth_time` in Supabase's JWT**, so the server cannot prove Google re-prompted. Not usable as a step-up (R-26). Google `max_age` is *Unverified*.
- The allow-list is matched exactly for non-wildcard entries, query string included, against the URL without its fragment (`request.go` l.129-134).
- **Sign-ups off blocks a first Google sign-in** (`external.go` l.366, `signup_disabled`). A Google sign-in for an unconfirmed address removes that user's other unconfirmed identities (around l.441), which stops pre-account takeover.

## The installed iPhone app and the auth site (R-37; Kit, unverified)

- The auth site has no service worker and no manifest, so it is not installable. The main app's Sign in link leaves the app's scope. Where it opens on iOS (an in-app browser view or Safari), and where a Google return or a Mail link lands, is **unverified**; a person checks on a real iPhone (Android by emulation only, owner answer 9).
- On the public pages, email and password sit beside Google. The console is Google only and is used from a normal browser tab.
- The callback pages handle success, a missing code verifier or failed exchange, and a cancelled or errored return (`error`, `error_description`), and strip the query with `history.replaceState` after the exchange.
- The main site's service worker serves no app shell for navigations to `/login`, `/signup`, `/account*`, `/console*` and `/auth/*`, and bypasses any same-origin GET with `code`, `token_hash`, `access_token`, `refresh_token`, `error`, `error_code` or `error_description` as a backstop. This is a human commit to `src/sw.ts` (deny-listed). A hash fragment never reaches a service worker; PKCE puts `code` in the query, which does.

## Owner steps (for the build plan)

A Google Cloud project in the owner's name; Web OAuth client with the auth host as the authorized JavaScript origin; consent-screen app name, logo and support email (and, *unverified*, the authorized domains for two hosts); publish the app; paste Client ID and Secret into the Supabase dashboard; add the Supabase callback URL as the authorized redirect URI; decide on a custom domain. Turn on Google 2-Step Verification, a passkey if possible: after the soak her Google account is the console's only sign-in, so losing it keeps the console closed until she recovers it (code changes through GitHub's website still work).
