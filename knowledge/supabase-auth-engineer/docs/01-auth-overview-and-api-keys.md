# Supabase Auth overview and API keys

**Planned (D-009, not built).** Nothing here describes v1 behaviour. v1 uses the console password gate.

Updated in Wave B2 for the rulings in `docs/plans/supabase-auth-plan.md` §5 (R-1 to R-18) and in Wave D2 (2026-12-01) for the owner's answers and the Wave D rulings R-19 to R-40 (§6, §6.1, §7): Free plan, client sign-ups on, no TOTP, Google-only console, two Netlify sites. Where this note and a ruling differ, the ruling wins.

## Sources (all accessed 2026-12-01)

- https://supabase.com/docs/guides/api/api-keys (saved copy; it redirects to https://supabase.com/docs/guides/getting-started/api-keys)
- https://supabase.com/docs/guides/database/postgres/row-level-security (saved copy)
- https://supabase.com/docs/guides/database/postgres/custom-claims-and-role-based-access-control-rbac (saved copy; the caution about default Data API privileges)
- https://github.com/supabase/supabase/blob/master/apps/docs/content/guides/auth/general-configuration.mdx (official docs source, read as raw text; "Allow new users to sign up", "Confirm email")
- https://github.com/supabase/supabase/blob/master/apps/docs/content/guides/platform/manage-your-usage/monthly-active-users.mdx (MAU quotas)
- https://github.com/supabase/supabase/blob/master/apps/docs/content/guides/platform/free-project-pausing.mdx (pausing)
- Pricing: https://supabase.com/pricing was **not reachable** with WebFetch. *Unverified: the Pro price of about $25 per month comes only from a web-search summary of that page.*

## What Auth is (read)

- An API key says **what** is calling (a web page, a server). Supabase Auth says **who** is calling (a signed-in user). A publishable key does not make the user anonymous: the app uses the key and the user signs in separately with their own JWT.
- Every key resolves to a built-in Postgres role, and RLS policies match on that role.

## Key types (read, api-keys page)

| Key | Format | Postgres role | Where it may live |
|---|---|---|---|
| Publishable | `sb_publishable_...` (short string, **not a JWT**) | `anon` (nobody signed in) or `authenticated` (user signed in) | Anything you ship: browser, source code |
| Secret | `sb_secret_...` (not a JWT) | `service_role`, which has `BYPASSRLS` | Only backends you control. "A secret key bypasses every Row Level Security policy you have. Never put one in a browser, a shipped application, or source control" |
| Legacy `anon` | long-lived JWT (starts `eyJ`) | `anon` | Legacy version of the publishable key |
| Legacy `service_role` | long-lived JWT | `service_role` | Legacy version of the secret key |

- Creating new keys does **not** revoke legacy keys. Both work until you disable the legacy ones in the dashboard (Settings, API Keys).
- The page says Supabase is deprecating `anon` and `service_role` "in early 2027". (A web-search summary said "end of 2026". The official page above wins.)
- "Postgres evaluates table grants first, and only then applies Row Level Security. A missing grant returns a permission error ... a policy that matches no rows returns an empty result."
- Because publishable and secret keys are not JWTs, nothing about token verification (JWKS) applies to them.

## What this means for us (Planned, D-009)

- The browser and the functions hold **only** the project URL and the publishable key. **They live in one deny-listed file, `src/content/supabase-config.ts` (R-1), imported by the browser auth code and the server auth module. There are no `SUPABASE_*` env vars** (the key is not secret, so an env var buys nothing and a second copy would need a match check). The secret key and the legacy `service_role` key are never in code, env vars, docs, tests or prompts. Admin actions (change a role, delete a user) happen in the Supabase dashboard.
- The publishable key is public. Its real power is "whatever `anon` and `authenticated` may do through the Data API". So every table in an exposed schema needs RLS **and** explicit grants. The RBAC guide warns: in projects that grant Data API privileges on new tables by default, `anon` and `authenticated` can read and write `public` tables, and without RLS any signed-in user could insert a row granting themselves `admin`. Our SQL therefore always revokes first and grants only what it needs (see note 04).
- *Unverified: whether a new project today still grants new `public` tables to the API roles by default.* The guides above say "in projects that grant ... by default", so assume yes and revoke explicitly.

## Account settings that matter (read, general-configuration source)

- **Allow new users to sign up**: "If this config is disabled, only existing users can sign in." **Verified in Wave D (Auth server source, `external.go` l.366, `signup_disabled`): it also blocks a first-time Google sign-in.** So the owner's user is created in the dashboard first (R-32). *Unverified: that linking her Google sign-in to that dashboard-created user works while sign-ups are off (dev-project check).* *Unverified: that hosted Supabase runs exactly the server source Jana and Bastian read (the commit SHA could not be fetched).*
- **Confirm email**: "Users will need to confirm their email address before signing in for the first time." On by default for hosted projects (passwords page).

## Plan facts (read unless marked)

- Free projects with low activity over a 7-day period are paused; a paused project can be restored from the dashboard. Paid plans are not paused. The page text says restore within 1 year (its heading says 90 days: the two disagree, so confirm in the dashboard).
- MAU quota: Free 50,000; Pro 100,000, then $0.00325 per MAU. Social sign-ins count. A user is counted once per billing cycle.
- *Unverified (search summary only):* Pro costs about $25 per month.
- Session time-boxing, inactivity timeout and single-session-per-user are **Pro plan and up** (sessions page, note 06). Leaked-password protection is **Pro plan or above** (note 06). The owner chose **Free** (plan §6), so these are unavailable and dropped.

## Wave D facts for the Free plan (read 2026-12-01 from the saved official pages in the session scratchpad, per Jana's Wave D report §4)

- **Projects:** 2 free projects (billing page). That fits one dev project plus production, so a second Supabase project for the console is not available (plan X2).
- **Limits:** 500 MB database, 5 GB egress, 50,000 MAU. A user is counted once per cycle when they sign in or refresh, Google included (MAU page).
- **Pausing:** after 7 days of low "user database activity", with a warning email about a week before; restorable within 1 year; paid plans never pause (billing and pausing pages). With sign-ups on, a pause also blocks client sign-in and sign-up, and the console answers 503 `auth_unavailable`; booking is unaffected. *Unverified: whether Auth traffic counts as activity.*
- **Log retention:** API and database logs keep **1 day** on Free, 7 days on Pro (`observability/logs.mdx`); log drains are Pro and above. *Unverified: that Auth logs follow the same 1 day.* Auth audit logs can optionally be written to `auth.audit_log_entries`, which uses database storage and records IPs for some events.
- **JWT expiry:** 10 minutes is allowed; the docs recommend 5 to 60 minutes and name no plan limit.
- **Pro-only or paid:** time-box, inactivity timeout, single session, leaked-password check, Advanced MFA (non-TOTP factors such as passkeys), log drains. The custom-domain add-on's price and Free availability are *Unverified*.

## Owner questions this note feeds

The pause now also locks clients out of their accounts (owner question 9, plan §7.5); MAU cost; which SMTP provider (note 06).
