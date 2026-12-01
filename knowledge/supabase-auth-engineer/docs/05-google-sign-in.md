# Continue with Google (Supabase provider, Google Cloud, branding)

**Planned (D-009, not built).**

Updated in Wave B2 (ruling **R-3**): Google sign-in runs **only on the public `auth.html` pages** (`createPublicClient()`: `flowType: "pkce"`, `sessionStorage`, `storageKey: "pb-auth-public"`). **The console (`console.html`) has no Google button**: its client keeps the session in memory (`persistSession: false`) and would lose the PKCE verifier on the redirect, and a Google session is aal1, which the console refuses. The owner signs in on the console with email, password and TOTP; if she first signed up with Google she sets a password once. Google never grants `super_admin`. No MFA call runs on `auth.html`.

## Sources (all accessed 2026-12-01)

- https://supabase.com/docs/guides/auth/social-login/auth-google (saved copy; the saved text is cut off partway through the nonce step, so the tail of the page was not read)
- https://supabase.com/docs/reference/javascript/auth-signinwithoauth (saved copy)
- https://supabase.com/docs/guides/auth/sessions/pkce-flow (saved copy)
- Google Sign-In branding: https://developers.google.com/identity/branding-guidelines , **not reachable** with WebFetch. *Unverified: everything about button rules below comes from a web-search summary of that page and of https://developers.google.com/identity/gsi/web/guides/offerings.*
- Google consent screen and verification: https://support.google.com/cloud/answer/10311615 and https://support.google.com/cloud/answer/13461325 , **not reachable**. *Unverified: web-search summary only.*
- Google OAuth web server flow: https://developers.google.com/identity/protocols/oauth2/web-server , **not reachable** (no facts taken from it).
- Installed-PWA behaviour: Kit's A8 report says no official page for iOS Home Screen or Android WebAPK behaviour could be reached. **Treat every platform claim as unverified until a person tests on a real iPhone and Android phone.**

## Setup (Supabase guide, read)

1. Google Cloud project, then the Google Auth Platform console: **Audience**, **Data Access (Scopes)**, **Branding**, **Verification**.
2. Scopes: `openid` (add manually), `.../auth/userinfo.email` and `.../auth/userinfo.profile` (added by default). Extra scopes, "especially those on the sensitive or restricted list", may need Google verification "which may take a long time". We use only these three and request no others.
3. Create an OAuth client of type **Web application**.
   - **Authorized JavaScript origins**: our site origin (for example `https://example.com` for an app at `https://example.com/app`). Add `http://localhost:<port>` only while developing and remove it before production.
   - **Authorized redirect URI**: the **Supabase project's callback URL** (shown on the Google provider page in the dashboard; of the form `https://<project-ref>.supabase.co/auth/v1/callback`). It is not our own `/auth/callback`.
4. Put the Client ID and **Client Secret** on the Google provider page in the Supabase dashboard. **The secret stays in the dashboard only.** It never goes in our code, env vars, docs or prompts.
5. Consent screen: users see `<project-ref>.supabase.co` unless a Supabase custom domain is set up (the guide strongly recommends one, for example `auth.example.com`, because the raw domain "does not inspire trust and can make your application more susceptible to successful phishing"). Brand verification (logo and name) "is not automatic and may take a few business days".
6. *Unverified (search summary):* a Google Cloud project whose publishing status is **Testing** allows only listed test users to sign in; the owner must **Publish app** to "In production" for everyone. Apps that request only `openid`, email and profile do not need the full sensitive-scope verification. Check the consent-screen page in the Cloud console.
7. *Unverified:* the price of Supabase's custom-domain add-on.

## The sign-in call (Supabase reference, read)

```js
await supabase.auth.signInWithOAuth({
  provider: "google",
  options: { redirectTo: "https://<our-site>/auth/callback" }, // must be in the redirect allow list
});
```

- The browser is redirected to Google (a top-level navigation, not a `fetch`), then to the Supabase callback, then to our `redirectTo` with `?code=...` (PKCE, `flowType: "pkce"`). Our `/auth/callback` calls `exchangeCodeForSession(code)` (or relies on `detectSessionInUrl`). The code is valid 5 minutes and single-use; the code verifier is stored in the browser that started the flow, so the exchange must happen there (pkce page).
- Do not pass `queryParams` `access_type=offline` or `prompt=consent`: those only exist to get a Google refresh token, which we do not need. We never store Google tokens.
- We show no Google avatar or name (privacy minimisation, plan Q7).
- Alternative the guide documents: Google's pre-built button, One Tap, via `https://accounts.google.com/gsi/client` and `signInWithIdToken({ provider: "google", token, nonce })`. It adds a third-party script and a Google host to the CSP, so it is **not** our default. A raw nonce goes to Supabase and its SHA-256 hex to Google.

## Branding rules for the "Continue with Google" button (Unverified, search summary of Google's page)

- Allowed labels: "Sign in with Google", "Sign up with Google", "Continue with Google" (translation is allowed). Do not use the word "Google" alone as the label.
- The Google "G" must be the standard multicolour G on a white background, unaltered, never alone, never monochrome.
- Themes: light, neutral, dark; shapes: rectangular or pill. Light theme: fill `#FFFFFF`, stroke `#747775`, text `#1F1F1F`; dark: fill `#131314`, stroke `#8E918F`, text `#E3E3E3`; neutral: fill `#F2F2F2`, no stroke, text `#1F1F1F`; text Google Sans Medium 14/20.
- Show it at least as prominently as other third-party sign-in options.
- **Open point:** the summary also says buttons "generated by the Google Identity Services JavaScript library" are required for the GIS flow, and that older guidance allowed self-built buttons for the server-side OAuth flow. Which applies to a redirect flow started by `signInWithOAuth` is **unresolved**. Before building the button, a person reads https://developers.google.com/identity/branding-guidelines and decides between Google's pre-approved SVG/PNG assets (safe default for a self-hosted button) and the GIS button.

## Installed PWA (Kit, unverified)

- Treat the OAuth return and every emailed link as possibly landing in a different storage context from the one that started it. In the installed app show email and password first and Google second with a short hint; in a normal tab keep Google first.
- The `/auth/callback` page handles success, a missing code verifier or failed exchange, and a cancelled or errored return (`error`, `error_description`). It strips the query with `history.replaceState` after the exchange.
- The service worker must bypass `/auth/*` and any same-origin GET with `code`, `token_hash`, `access_token`, `refresh_token`, `error`, `error_code` or `error_description` in the query. It already bypasses cross-origin requests. This is a human commit to `src/sw.ts` (deny-listed).
- A hash fragment never reaches a service worker; PKCE puts `code` in the query, which does.

## Owner steps (for the build plan)

A Google Cloud project in the owner's name; Web OAuth client; consent-screen app name, logo and support email; publish the app; paste Client ID and Secret into the Supabase dashboard; add the Supabase callback URL as the authorized redirect URI; decide on a custom domain.
