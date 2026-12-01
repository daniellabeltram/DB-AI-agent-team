---
name: google-oauth-signin
description: Planned (D-009, not built) Continue with Google through Supabase for PhotobookingTeam - signInWithOAuth with provider google and PKCE, the Google Cloud Web OAuth client and consent screen, the authorized redirect URI, the three scopes (openid, email, profile), button branding rules and installed-PWA caveats. Use when building, configuring or reviewing Google sign-in, its redirects, its button or its owner setup steps.
user-invocable: false
---

# Google sign-in with Supabase (S30)

**Planned (D-009, not built).** No Google Cloud project or Supabase provider exists yet.

**Google is on the public `auth.html` pages only (R-3).** The console (`console.html`) has **no Google sign-in**: the owner signs in there with email, password and TOTP, because the console client keeps its session in memory (`persistSession: false`) and would lose the PKCE verifier on the redirect. The Google client is `createPublicClient()` (`flowType: "pkce"`, `sessionStorage`, `storageKey: "pb-auth-public"`); its sessions are aal1, and the console refuses aal1. No MFA call runs on these pages. Google also never grants `super_admin`. Rulings: `docs/plans/supabase-auth-plan.md` §5; contract V2-C5 in `docs/plans/v2-auth-build-plan.md` §3. With sign-ups off at launch (R-14), whether a first-time Google sign-in is also blocked is *Unverified* (test on the real project).

Owner: `supabase-auth-engineer`. Shared by `security-expert` and `frontend-engineer`.

Sources and read dates: `knowledge/supabase-auth-engineer/docs/05-google-sign-in.md`. Official page: https://supabase.com/docs/guides/auth/social-login/auth-google . Google's own pages (branding https://developers.google.com/identity/branding-guidelines , consent screen https://support.google.com/cloud/answer/10311615) could **not** be reached when the note was written, so every Google-side rule below marked *Unverified* must be re-read before the build.

## The flow (Planned)

1. The browser calls `supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo: "<site>/auth/callback" } })` with `flowType: "pkce"`. It is a **full-page redirect** (a top-level navigation), so no Google host is needed in the CSP `connect-src`.
2. Google asks for consent. Google redirects to the **Supabase** callback `https://<project-ref>.supabase.co/auth/v1/callback`, then Supabase redirects to our `redirectTo` with `?code=`.
3. Our `/auth/callback` page exchanges the code (5 minute, single use, same browser that started the flow), removes the query with `history.replaceState`, and goes to a same-origin relative `next`. It handles three outcomes: success, a missing code verifier or failed exchange, and a cancelled or errored return (`error`, `error_description`). It shows the fallback panel instead of a blank page.
4. A first-time Google user gets a `profiles` row with role `user` from the sign-up trigger. Google never grants `super_admin`.

## Google Cloud setup (owner steps, Planned)

| Step | Value |
|---|---|
| Project | A Google Cloud project in the owner's name |
| Scopes (Data Access) | `openid` (add by hand), `userinfo.email`, `userinfo.profile`. **Nothing else.** Extra scopes can trigger a long Google verification |
| OAuth client | Type **Web application** |
| Authorized JavaScript origins | Our production origin (no path). `http://localhost:<port>` only in a dev project |
| Authorized redirect URI | The Supabase callback URL shown on the dashboard's Google provider page. **Not** our `/auth/callback` |
| Client ID and Client secret | Pasted into the Supabase dashboard only. **The secret never enters our code, env vars, docs, tests or prompts** |
| Consent screen | App name, logo, support email. Brand verification can take a few business days. Unverified: publish the app to production, otherwise only listed test users can sign in |
| Domain on the consent screen | Users see `<project-ref>.supabase.co` unless a Supabase custom domain is set up. Supabase says that "does not inspire trust" and eases phishing. The add-on's price is unverified. Owner decision |

Do not pass `access_type=offline` or `prompt=consent`, and do not store Google tokens: we never call Google APIs. Do not show Google's avatar or name (privacy minimisation). A per-flow `sb_flow_id` is not enabled (one sign-in at a time).

## The "Continue with Google" button (Unverified, from a search summary of Google's page)

- Allowed labels: "Sign in with Google", "Sign up with Google", "Continue with Google". Never "Google" alone. Translation is allowed. The label text lives in `src/auth/copy.ts` (R-18), not in the proposable `src/content/copy.ts`.
- The standard multicolour **G** on a white background, not recoloured, resized apart from the button, or shown alone. Themes light, neutral or dark; rectangular or pill. Light: fill `#FFFFFF`, stroke `#747775`, text `#1F1F1F`. Dark: `#131314`, stroke `#8E918F`, text `#E3E3E3`. Neutral: `#F2F2F2`, no stroke.
- At least as prominent as any other sign-in option. 44 px minimum touch target, visible focus, and an accessible name that includes the visible label (WCAG 2.2: 2.5.8, 2.5.3).
- Open point for Sable, Wren and the owner: Google's guidance differs between the Google Identity Services button and a self-built button for a server-side OAuth redirect. Read the branding page, then pick Google's pre-approved SVG assets (safe default) or the GIS button. The GIS button needs `accounts.google.com/gsi/client` in the CSP and the service worker rules, and `signInWithIdToken` with a nonce, so it is not the default.

## Installed PWA (Unverified, from Kit's A8 report)

Nobody has confirmed from an official page where an OAuth return lands in an iOS Home Screen app or an Android WebAPK, or whether the session ends up in the app or the browser. Design so it does not matter:

- Google is **never the only way in**. In standalone mode show email and password first and Google second, with a short hint. In a browser tab keep Google first.
- The owner signs in to `/console` from a normal browser tab.
- Emailed links (confirm, reset) use the `token_hash` plus `verifyOtp` style so they work in any browser context.
- The service worker (human commit to `src/sw.ts`) bypasses `/auth/*` and any same-origin GET with `code`, `token_hash`, `access_token`, `refresh_token`, `error`, `error_code` or `error_description` in the query. Cross-origin requests are already bypassed. A URL hash never reaches a service worker.
- A person with an iPhone and an Android phone runs the device checklist in Kit's report before the build.

## Never

Request more scopes than the three. Put the Google client secret anywhere in the repo or Netlify. Treat the Google email as proof of anything beyond "this person controls that address". Let `next` or `redirectTo` take a value from the URL without the exact-match and same-origin checks.
