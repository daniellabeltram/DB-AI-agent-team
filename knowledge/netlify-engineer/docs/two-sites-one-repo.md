# Two Netlify sites from one repo (planned, D-009 amendment A1, not built)

Status: **Planned (D-009, not built).** Written 2026-12-01 (Wave D2, Nell) for `docs/plans/supabase-auth-plan.md` §7.4 (R-38). Rulings used: R-20 (two sites), R-21 (auth-site invariant), R-22 (Site URL on the auth host), R-28 (env per site), R-29 (cutover and soak), R-40 (path policy). Pins: `docs/plans/v2-auth-build-plan.md` V2-C11.

## Gate result

**All 12 items are answered from official Netlify pages (read 2026-12-01). Items are verified unless marked *Unverified* with the reason.** Gate R-38 is passed for the questions in §7.4, with three caveats that still need a decision or a check:

1. **Credits are the binding constraint, not the number of sites.** Two sites fit the Free plan's limits (500 projects), but the 300-credit hard limit is shared, and running out pauses every project, including the booking site. See "Credit budget" below.
2. **Layout:** the configuration of the two sites must be split by package directory, with no root `netlify.toml` (item 2). Eero must confirm before V2-C11 is pinned.
3. **Functions split:** the split is by functions directory (item 3), which is documented. Whether a static import from outside that directory is bundled is still *Unverified*.

## Sources (read 2026-12-01)

The pages were read as Markdown versions of the official URLs (saved copies, session-scratch; the URLs below are the durable references):

| Short name | Source URL |
|---|---|
| monorepos | https://docs.netlify.com/build/configure-builds/monorepos/ |
| build-overview | https://docs.netlify.com/build/configure-builds/overview/ |
| file-config | https://docs.netlify.com/build/configure-builds/file-based-configuration/ |
| ignore | https://docs.netlify.com/build/configure-builds/ignore-builds/ |
| env-overview | https://docs.netlify.com/build/environment-variables/overview/ |
| env-build | https://docs.netlify.com/build/configure-builds/environment-variables/ |
| env-functions | https://docs.netlify.com/build/functions/environment-variables/ |
| fn-config | https://docs.netlify.com/build/functions/configuration/ |
| fn-overview | https://docs.netlify.com/build/functions/overview/ |
| scheduled | https://docs.netlify.com/build/functions/scheduled-functions/ |
| background | https://docs.netlify.com/build/functions/background-functions/ |
| blobs | https://docs.netlify.com/build/data-and-storage/netlify-blobs/ |
| credits-plans | https://docs.netlify.com/manage/accounts-and-billing/billing/billing-for-credit-based-plans/credit-based-pricing-plans/ |
| credits-how | https://docs.netlify.com/manage/accounts-and-billing/billing/billing-for-credit-based-plans/how-credits-work/ |
| redirects | https://docs.netlify.com/manage/routing/redirects/redirect-options/ |
| domains-multi | https://docs.netlify.com/manage/domains/manage-domains/manage-multiple-domains/ |
| domain-alias | https://docs.netlify.com/manage/domains/configure-domains/add-a-domain-alias/ |
| external-dns | https://docs.netlify.com/manage/domains/configure-domains/configure-external-dns/ |
| forms | https://docs.netlify.com/manage/forms/setup/ |
| deploys | https://docs.netlify.com/deploy/manage-deploys/manage-deploys-overview/ |
| stop-builds | https://docs.netlify.com/build/configure-builds/stop-or-activate-builds/ |
| previews | https://docs.netlify.com/deploy/deploy-types/deploy-previews/ |

Not read (no page in the set): the pricing page (https://www.netlify.com/pricing/), the rate-limiting page, dependency management, HSTS.

---

## The 12 items (§7.4)

### 1. Cost and credits: verified (one exception)

- **Free plan:** "300 credits/month with credit hard limit" and "no recharge option" (credits-plans, Free column; credits-how, "Free: 300 credits/month, Hard limit").
- **Pause rule:** "Once your credit balance is completely used up, all of your web projects (sites/apps) are paused and visitors ... will find a `Site not available` page" (credits-how). **All projects pause together.**
- **Shared balance:** one balance per account: the pause rule applies to all web projects, so the 300 credits are shared by both sites (credits-how).
- **Production deploy:** "each successful production deploy consumes 15 credits" (credits-how; credits-plans: "Production Deployments ... 15 credits"). **Failed deploys and rollbacks to a previous production deploy cost nothing** (credits-how).
- **Previews and branch deploys:** 0 credits (credits-how).
- **Locked deploys:** "If you have locked your project to an older production deploy, only published production deploys will still cost 15 credits" (credits-plans). So a locked, built-but-unpublished production deploy is not charged the 15 credits (read as written; the exact billing of a locked build is not spelled out further).
- **Skipped builds:** no production deploy is produced, so no 15 credits. *Inferred from credits-how; no page states it for skipped builds.*
- **Project limit on Free:** 500 projects (credits-plans, "Project count limit"). Two sites are two projects, within the limit. No per-site charge is listed.
- **Concurrent builds on Free:** 1 (credits-plans). Both sites' builds run one at a time, so a push that builds both sites is queued behind itself.
- **Forms:** free and unlimited on all credit plans (credits-how, credits-plans). **Blobs:** included on Free (credits-plans: "Netlify Database and Blob storage").
- **Free plan price:** "You'll never be charged for the Free plan" (credits-plans, Free plan section). *Unverified: the exact dollar prices for Personal and Pro, and any bandwidth cap, because the pricing page was not read.*
- **Usage rates (credits-how, same for all plans):** compute 10 credits per GB-hour (functions, scheduled and background functions); bandwidth 20 credits per GB; web requests 2 credits per 10,000 requests.

### 2. One repo, two sites: verified (layout proposed)

- **Package directory** is the UI field for "where the site's files and netlify.toml are". It "can only be set in the Netlify UI" (monorepos). It is **not** a netlify.toml key.
- **Lookup order for the configuration file:** package directory, then base directory, then root (monorepos, "How Netlify finds your configuration files").
- **Base directory:** the build's install and build root, root by default (monorepos). **Recommended:** leave base as root and set only the package directory (monorepos, "Recommended monorepo setup").
- **Publish directory** is relative to the base directory; if you don't set it, Netlify looks for output in the package directory (monorepos, "Set the package directory").
- **Risk found in the docs:** "Settings in a root configuration will apply to all sites in your monorepo" (monorepos, "Use a Netlify configuration file"). So a root `netlify.toml` could also affect the auth site. The page does not say whether the root file is merged when a package directory has its own file. *Unverified: the merge behaviour.*
- **Proposal (P, recommended):** no root `netlify.toml`. Both sites set a package directory, and both run from the root:
  - Main site, package directory `/sites/main`: file `sites/main/netlify.toml`. Build `npm run build`, publish `dist`, functions `/netlify/functions`.
  - Auth site, package directory `/sites/auth`: file `sites/auth/netlify.toml`. Build `npm run build:auth`, publish `dist-auth`, functions `/netlify/functions-auth`.
  - The root `netlify.toml` moves to `sites/main/netlify.toml` in the one cutover commit (R-29). Tess updates `examples/01-netlify-toml-check.py` to the new path.
- **Fallback (if the owner won't move the main file):** keep the root file for main and check whether it reaches the auth site. Until verified, don't rely on it. The auth site would then need every root setting to be harmless or overridden.
- **Path rules:** netlify.toml paths are "absolute paths relative to the base directory" (monorepos; file-config, `included_files`). With base as root, `/netlify/functions-auth` is the functions path.
- **Deny-listed paths:** `sites/*/netlify.toml` matches the nested netlify.toml rule (R-40). `sites/**` and the ignore scripts need Bastian's review.

### 3. Functions per site: verified for directory split; one gap

- **Functions directory** is per site: "custom absolute path to your functions. The default location is `YOUR_BASE_DIRECTORY/netlify/functions`" (file-config, `[functions]`; fn-config, "Directory"). It can be set in the UI or in netlify.toml, and "Settings in netlify.toml override settings in the Netlify UI" (fn-config).
- **Consequence:** each site deploys the functions in its own directory. The main site: `/netlify/functions` containing `forecast` only. The auth site: `/netlify/functions-auth` containing every `console-*` function, `agent-job-background` and `console-reaper`. The console code is then not deployed on the main site.
- **Path change:** `_lib/` (console-only) moves to `netlify/functions-auth/_lib/`, if `forecast` does not import it. Every deny path that names `netlify/functions/_lib/` changes (V2-C7). Eero and Bastian re-pin.
- **`included_files`:** "Paths are absolute paths relative to the base directory" (file-config). Auth site: `included_files = ["/.claude/agents/*.md", "/.claude/skills/*/SKILL.md"]`. Verified for paths. Note that `.claude/**` is an input to the auth site only.
- **Bundling:** "Although our build system includes statically referenced files ... by default" (fn-config). So a static import of `src/lib` from a function is included by default. *Unverified: that an import from outside the functions directory is bundled. Test it in the first auth-site build.*
- **Gap: deploying only some functions.** No official page documents an include or exclude list per site. The directory split above is the documented way to achieve it.
- **Background functions on Free:** available (background; credits-plans, "Credit-based plans, including Free").
- **Scheduled functions:** available on all plans (scheduled, "This feature is available on all pricing plans"). Two rules matter for `console-reaper`: it runs "only on their schedule for published deploys", and it has a 30 s limit (scheduled). **So if the auth site's auto-publishing is locked, the reaper stops too.** Cron is UTC.
- **Rate limits (`config.rateLimit`):** *Unverified this session* (no page in the 2026-12-01 set). The 2026-11-30 note said it is available on Free. Not re-checked.

### 4. Env per site: verified

- **Shared (team) variables** are Pro/Enterprise only: "Shared environment variables: Free N/A" (credits-plans; env-overview). **On Free, every variable is site-level.** Each site holds its own copies, which matches R-28.
- **Scopes** are "available on the Pro plan and above" (env-overview, "Scopes", pricing note; env-functions). **On Free, every variable applies to all scopes**, including builds and functions. So a console variable set on the auth site is also visible to the auth site's build. That is why R-28 keeps every console variable off the main site.
- **Functions access:** the scope must include Functions, and on Free every variable does (env-functions). **Variables declared in netlify.toml are not available to functions** (env-functions: "Environment variables declared in a Netlify configuration file (`netlify.toml`) are not available to serverless functions"; env-overview table: the configuration-file column has no "Available to Functions" entry).
- **Values apply at deploy time:** "To apply updated environment variable values, create a new deploy" (env-functions).
- **Build visibility of console variables on the main site:** with scopes off on Free, a variable set on the main site is visible to its build. So the main site must hold no console variable (R-28). The residual H-1 risk is not zero, but it is now limited to the auth site's own build (which runs only deny-listed code).
- **`URL`:** a read-only variable for functions: "the URL representing the main address for your site ... either a Netlify subdomain or your own custom domain" (env-functions). Verified. *Design note:* the Origin check uses `AUTH_ORIGIN` from `src/content/site-origins.ts` (V2-C4), so `URL` is not needed.
- **Precedence:** "Environment variables set in netlify.toml override environment variables set with the same key name using the Netlify UI" (env-overview). Keep console variable names out of every netlify.toml.

### 5. Blobs per site: verified (purge option *Unverified*)

- **Per site:** "Each blob belongs to a single site" (blobs). The auth site's `console` store is separate from the main site's (V2-C11). Verified.
- **Site-wide store:** `getStore` "persists on new deploys, available on all deploy contexts and accessible from Functions" (blobs). Verified.
- **Consistency:** default is eventual, "propagated to all edge locations within 60 seconds"; `consistency` is an option on `get` and `getWithMetadata` (blobs, Consistency). So `strong` is available per call. Verified.
- **Cross-site access:** "You can also set the `siteID` to the ID of another site you own to access its blobs via the `getStore` method", and `token` is "a Netlify Personal Access Token that grants access to Blobs on the given site" (blobs, `getStore` parameters). **So a function on the auth site could read and delete the main site's `auth/*` keys, if it were given the main site ID (the Project ID) and a token.** That needs a new secret on the auth site. It is a design decision for Bastian (R-29 purge).
- **Purge options:**
  - (a) A one-off script with `siteID` (the main site's Project ID) and a PAT, run locally or from the auth site. The PAT becomes a secret. *Unverified: whether a blob delete through the CLI is supported; the CLI blob commands are not in the pages.*
  - (b) Leave the keys. They are inert after cutover, because no code reads them. They hold a session hash with an expiry, a lockout hash and a daily budget (no email, token or IP). Bastian decides whether that is acceptable.
- **Free:** Blob storage is included on Free (credits-plans).

### 6. Ignore rules: verified (script to be written)

- **Exit codes:** "An exit code of `1` indicates the contents have changed and the build process continues ... An exit code of `0` indicates that there are no changes and the build should stop" (ignore). Any other code is not documented.
- **Where it runs:** "This setting ... specify a Node.js or Bash command that runs from the base directory" (ignore). With base as root, the paths are relative to the root. The ignore command in `sites/auth/netlify.toml` runs at the root.
- **Separate script:** "If the command references a separate file, the file path must start with `./`" (ignore). Use `ignore = "./scripts/ignore-auth-build.sh"`.
- **Default is not enough:** the default compares the base directory, "By default, any changes in the base directory (the repository root, by default) trigger a build of all connected sites" (monorepos). With base as root, every push builds both sites, so an ignore rule is required on each site.
- **Hooks:** "The `ignore` command won't cancel a build triggered by a build hook" (ignore). Nothing in the console uses hooks.
- **Proposal (fail toward building):**
  - Build by default. Skip (exit 0) only when all three hold: both refs are set, the diff succeeds, and every changed path is in the skip set below.
  - Any other case, including a missing ref, a git error, an empty diff or an unknown exit code, exits **1**.
  - **Auth site skips only when every changed path is main-only** (for example `index.html`, `public/**`, `src/sw.ts`, `src/main.ts`, `src/components/**`, `src/pages/` other than the auth pages, `netlify/functions/**`). **`.claude/**` is never a skip path** for the auth site (V2-C11).
  - **Main site skips only when every changed path is auth-only** (`sites/auth/**`, `netlify/functions-auth/**`, `src/auth/**`, `src/console/**`, `console.html`, `auth.html`, `.claude/**`).
  - **Shared inputs build both sites:** `src/lib/**`, `src/content/**` (except the two auth-only constants), `package.json`, lockfiles, `vite.config.*`, `tests/guards/**`, and the netlify.toml files.
  - **Docs and knowledge (`docs/**`, `knowledge/**`) change no output.** A push that touches only them can skip both sites. The owner can also use `[skip netlify]` in a human commit message (manage-deploys). Agent Console commits must not carry `[skip netlify]`, because that would hide a build.
- **Owner shorthand:** `git diff --quiet` already exits 1 for a change and 0 for none, so the script can wrap it with `|| exit 1` for every error path.

### 7. Redirects and headers per site: verified (one gap)

- **Query strings:** "our service automatically passes on all query string parameters to destination paths for redirects with `200`, `301`, and `302` HTTP status" (redirects, "Query parameters"). So `/console?x=1` → `https://<auth-host>/console?x=1` with 301, and `/auth/callback?code=` → `auth.html` with 200. Verified.
- **Redirects to another origin:** `[[redirects]]` with a full URL `to` is the documented form, e.g. `to = "https://mycustomdomain.com"` (file-config). So main → auth 301s are supported syntax.
- **Redirects and headers are global** per site: "Redirects and headers are GLOBAL for all builds ... no matter where you define them in the file" (file-config). Per-site CSP therefore comes from each site's own file.
- **Real files and functions:** *Unverified* whether a `/*` rewrite to `auth.html` takes precedence over `/api/*` functions. Keep the function paths explicit, and test `/api/console/*` on the auth site after the first deploy.
- **Gap: fragment on 3xx.** The docs do not address fragments. The RFC 9110 §10.2.2 rule is still *Unverified* (the rfc-editor site is not in the set). Risk is limited: Supabase's Site URL is the auth host (R-22), so no sign-in redirect lands on the main site.
- **Gap: whether a more specific `[[headers]]` overrides the site-wide `/*` value.** Not in the pages (carried over; *Unverified*). The `curl -I` check on the first deploy stays.
- **`/` on the auth site** (no `index.html`) falls through to `auth.html` (R-21). Build check.

### 8. Custom domain and HTTPS on Free: verified (HSTS *Unverified*)

- **Custom domains with SSL:** "Custom domains with SSL support: Yes" on Free (credits-plans).
- **Subdomain DNS:** "A subdomain points to a site with a CNAME to `<site>.netlify.app`" (external-dns). Apex domains use ALIAS or A records, and assigning an apex or `www` adds both (external-dns; domains-multi). The auth host is a subdomain, so no apex pairing.
- **Aliases:** multiple domains per site, one primary and the rest aliases (domain-alias).
- **Domain purchases** are paid add-ons: "Optional add-ons ... such as domain registrations & renewals" (credits-plans). The auth host is a subdomain of the owner's domain, so nothing is bought from Netlify.
- **Gap: HSTS** for the second site. Not in the pages. *Unverified.*

### 9. Forms: verified

- **Per site:** "Form detection is enabled or disabled per site" (forms, Enable / Disable form detection: Forms > Form detection). Verified. The auth site has no forms, so detection is off there.
- **Disabling:** "Disabling form detection will reduce post processing and may speed up deploys" (forms).
- **Forms are free** on credit plans (credits-how).

### 10. Rollback: verified

- **Per site:** the Publish Deploy button is on each site's own deploy list (deploys). "Rollbacks are instantaneous" and "doesn't trigger a new deploy" (deploys, Rollbacks). Rolling back the auth site does not touch the main site.
- **Credit cost:** a rollback costs nothing (credits-how).
- **Gotcha:** "If your Netlify site is connected to a Git repository and has auto publishing turned on, any new Git-triggered production deploys will overwrite the previously rolled back version" (deploys, Rollbacks). **A rolled-back auth site is overwritten by the next Approve unless auto publishing is locked.**
- **Stop the auth site from publishing during an incident:** two options, both per site:
  - **Lock to stop auto publishing:** "Lock to stop auto publishing" on the Deploys list. Builds still run and are ready to publish (deploys, Locked deploys).
  - **Stop builds:** "When builds are stopped, Netlify will never build your site." This also blocks Deploy Previews and branch deploys. Manual CLI deploys still work (stop-builds, "Tip"). Relinking the repository reactivates builds (stop-builds).
- **Scheduled reaper:** when auto publishing is locked, the reaper does not run (scheduled: "only ... for published deploys"). Note this in the runbook.
- **Soak issue (for Eero and Bastian):** R-29 relies on an Instant rollback of the main site to a v1 deploy. Environment values are fixed at deploy time (env-functions), so the rolled-back deploy's values are not updated. The soak plan keeps the main site's v1 variables unchanged, so this does not matter during the soak.

### 11. No deploy previews or branch deploys: verified

- **Turn off:** "Go to **Project configuration > Developer settings > Continuous deployment > Branches and deploy contexts**, and select **Configure**" (previews, step 1). Do this on both sites.
- **Credit cost:** previews and branch deploys cost 0 credits (credits-how), so turning them off saves no credits. It is for D-004 and to avoid an unreviewed build.
- **`X-Robots-Tag: noindex`** is added to previews (previews). Not relied on.

### 12. What the auth site's build runs: proposal (our design); Netlify side verified

- **Build command and publish directory** are set in the auth site's netlify.toml (`[build] command`, `publish`) or in the UI (monorepos, "Set the build command"; file-config, `[build]`). Verified.
- **Proposed `npm run build:auth`** (V2-C11):
  1. `guard:src`;
  2. `vite build` of the two entries (`console.html`, `auth.html`) with `vite.config.auth.ts`. The name matches `vite.config.*`, so R-40 denies it;
  3. output to `dist-auth/`;
  4. `guard:dist` on `dist-auth/`.
  - No `npm test`, no proposal-editable script. `package.json` is deny-listed; Eero and Bastian add the script in a human commit.
- **Install step:** *Unverified: whether the install runs dependency lifecycle scripts on Netlify (dependency management page not in the set).* The pins are in V2-C5.

---

## Credit budget (Free plan, 300 credits/month)

Inputs (all from credits-how and credits-plans): production deploy 15 credits; a push builds both sites (30) unless an ignore rule skips one; skipped builds 0 (inferred); previews, rollbacks, failed deploys and forms 0; compute 10 credits per GB-hour; bandwidth 20 credits per GB; requests 2 credits per 10,000.

**Deploy cost per push:**

| Push | Sites built | Credits |
|---|---|---|
| Shared input (`src/lib`, `package.json`, `tests/guards`, both netlify.toml) | both | 30 |
| Main-only (`src/components`, `index.html`, `public/`, `netlify/functions/forecast*`) | main | 15 |
| Auth-only (`netlify/functions-auth`, `src/console`, `src/auth`, `.claude`) | auth | 15 |
| Docs or knowledge only | none (with the proposed rule) | 0 |
| No ignore rule (today's default with base as root) | both | 30 |

**Non-deploy usage (assumptions, labelled):** a forecast call uses 1024 MB for about 0.3 s, so about 0.0008 credits per call (10 × 1 GB × 0.3 s / 3600 s). Bandwidth is the driver: at about 1 MB per visit (*assumption; the Supabase client adds to this, so measure it*), each visit is about 0.02 credits.

- 1,000 visits and 5,000 forecast calls: about 20 (bandwidth) + 4 (compute) + 2 (requests) ≈ **26 credits**.
- Break-even on traffic alone: about **10,000 visits at 1 MB** ≈ 200 credits, which leaves almost nothing for deploys.

**Pushes per month (300 hard limit, minus about 30 for traffic):**

- Every push builds both sites (no ignore rule): 270 / 30 ≈ **9 pushes**.
- Every push builds one site: 270 / 15 ≈ **18 pushes**.
- A realistic mix (for example 8 Approves of one site, 3 shared pushes, 4 docs pushes): 8 × 15 + 3 × 30 + 0 = 210, plus 26 usage = **236**, under the limit.

**Viability verdict:** two sites on Free are **viable, but tight.** The plan's limits allow two projects, and the credit model works. The budget only holds if:

1. both sites have the ignore rules from day one (without them, two sites halve the deploy budget);
2. Approves are batched, and shared-input pushes are rare;
3. usage is watched on the Netlify usage page (the monitoring page is linked from credits-how but was not read);
4. the owner keeps a planning cap, for example **150 credits of deploys a month** (half the limit), to leave room for traffic. That is about 10 single-site pushes or 5 double-site pushes.

**The hard risk:** running out pauses the booking site too (credits-how), and bookings are the revenue path. Options if the budget is exceeded: a paid credit plan (Personal: 1,000 credits/month; price on the pricing page, *Unverified*), or fewer pushes. Either is an **owner decision against D-005**.

**Concurrency:** one build at a time on Free (credits-plans). A two-site push builds one site after the other, so the console's "deployed" status takes longer.

---

## Needs from others

| Agent | What | Why |
|---|---|---|
| Eero (software-architect) | Confirm layout P (package directories, no root netlify.toml) and the functions split (`_lib/` move). Re-pin V2-C7, V2-C9 and V2-C11 | Items 2 and 3 |
| Bastian (security-expert) | The Blobs purge option: a PAT as a secret on the auth site (item 5a), or leave the keys (5b). The ignore-script paths in WRITE_DENY. The main site's build visibility (item 4). The soak assumption (item 10) | Secrets and path policy |
| Tess (qa-engineer) | Move the netlify.toml check to `sites/main/netlify.toml`. Add `guard:dist` checks (no `data-netlify` on auth output). Add `curl -I` and a query-string test on the first deploy | Items 2, 7, 9 |
| Owner | Set package directories in the UI (`/sites/main`, `/sites/auth`). Turn off previews on both sites (item 11). Choose the auth host (§7.5 Q1). Decide the credit cap and the plan path if it is exceeded (owner decision against D-005). Read the monitor-usage page | Items 1, 2, 11 |

## Still unverified (real gaps)

- Whether a root `netlify.toml` also applies to a site with its own package directory (monorepos says "apply to all sites"). Avoided by layout P.
- Whether an import from outside the functions directory (`src/lib`) is bundled (fn-config says statically referenced files are included).
- Whether a more specific `[[headers]]` overrides the site-wide `/*` (carried over).
- Fragment inheritance on a 3xx (RFC 9110 §10.2.2; not in the pages).
- HSTS on the second site.
- Rate-limit configuration (not in the 2026-12-01 set).
- Dependency lifecycle scripts on install.
- Whether form posts are rejected while the project is paused (credits-how says visitors see "Site not available"; the forms page does not say).
- Whether a blob delete is possible from the CLI (the purge option 5a needs a token).
- Exact dollar prices, and any bandwidth cap (the pricing page was not read).
- Exit codes other than 0 and 1 for `ignore` (the script normalizes them).
