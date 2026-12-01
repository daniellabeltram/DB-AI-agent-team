# Runbook: PhotobookingTeam

For Daniella (the owner). Plain steps you can follow on a phone. Each section says when you need a computer.

- **Incidents:** written by Bastian (`security-expert`), 2026-12-01.
- **Deposits and reconciliation:** written by Penny (`payments-stripe-expert`), at the end of this file.

**Ground rules**

- This file never contains a password, key or token, and nothing you write about an incident should either. Refer to secrets by their names (`GITHUB_TOKEN`, …). Never paste a value into a chat, an email, an issue, or the Agent Console.
- Never paste client names, emails or phone numbers into the Agent Console or any AI chat. Describe the problem instead ("3 booking emails showed up in the function logs on 12 Dec").
- Button names on Netlify, GitHub, Stripe and Anthropic change from time to time. If a name below doesn't match exactly, look for the closest one.
- **Netlify applies environment-variable changes only with a new deploy.** Every "change a variable" step ends with a deploy.

---

# Part 1: Incidents (security-expert)

## Bookmarks to keep on your phone

| What | Where |
|---|---|
| Netlify (site, deploys, env vars, forms, logs) | app.netlify.com → your site |
| GitHub (code, commits, tokens) | github.com → the `DB-AI-agent-team` repository |
| Anthropic (Claude API key, usage, spend limit) | the Claude/Anthropic Console where the app's key was created → **API keys** |
| Stripe (payments, Payment Links, payouts) | dashboard.stripe.com, or the Stripe app |
| Your password manager | Generates new secrets, and stores the console password |

## Do these now (before anything goes wrong)

1. 2FA on **Netlify, GitHub, Stripe, Anthropic and your email**. Save the recovery codes in your password manager.
2. In GitHub, `main` has a ruleset that **blocks force pushes and deletion** (D-004).
3. The GitHub token has an **expiry date** (e.g. 90 days) and you have a calendar reminder to rotate it (D-006).
4. The Anthropic workspace for this app has a **monthly spend limit**.
5. In Netlify, check **Site configuration → Environment variables**: is a secret's scope set to **Functions only** (not Builds)? If your plan offers scopes, use them for every secret. If it doesn't, tell the team (security review H-1/H-3).
6. Keep **`CLAUDE_DAILY_TOKEN_BUDGET` at `0`** until the security review says the console can be turned on.
7. Know who you'll call: the developer who helps you with the repo, and (for client-data questions) a lawyer.

## Which section do I need?

| What you see | Go to |
|---|---|
| Something strange in the Agent Console (a proposal you didn't ask for, a login you didn't make, unexpected AI cost) | **1. Lock the console** |
| A key or password may have leaked (seen in a screenshot, a chat, a public page, a commit, a file like `assets/environ-…` on the site) | **1**, then **2. Rotate secrets** |
| The live site is broken or behaves strangely after a deploy | **3. Roll back**, then **4. Revert** |
| An Approve put a bad change on `main` | **3**, then **4** |
| Client names, emails or phones may have reached someone else | **5. Client-data leak** |
| A client paid but the money isn't in Stripe, or the payment page looked wrong | **6. Stripe link tampering** |

---

## 1. Lock the Agent Console now

Goal: nobody can chat, run jobs or Approve, including someone who has your password or a logged-in session.

**Fastest switches (work in seconds, no deploy needed). Do these first if you think someone is actively misusing the console:**

1. **GitHub → your profile picture → Settings → Developer settings → Personal access tokens → Fine-grained tokens** → the console's token → **Revoke**. Approve can no longer commit anything.
2. **Anthropic Console → API keys** → the app's key → **Disable** (or **Delete**). The console can no longer call Claude, and costs stop.

(You'll create new ones in section 2.)

**Then lock it fully (Netlify, phone is fine):**

3. **Netlify → your site → Site configuration → Environment variables.**
4. `CLAUDE_DAILY_TOKEN_BUDGET` → **Edit** → set it to `0`. No chat or job can call Claude.
5. `SESSION_SECRET` → **Edit** → paste a **new random value** from your password manager's generator: **at least 40 characters, letters and digits only**. This logs everyone out, you included.
6. `CONSOLE_PASSWORD_HASH` → **Edit**:
   - On a phone: set it to the word `disabled`. Nobody can log in or Approve, including you. That's what you want for now. (The console checks the format and refuses anything that isn't a real hash.)
   - On a computer: make a new hash for a **new** password (section 2, step 5).
7. **Deploys → Trigger deploy → Deploy site.** The changes apply only after this deploy finishes.
   - **If the code on `main` is the problem**, this deploy would publish it again. Do section 3 (roll back and stop auto publishing) **first**. Until the fixed code is deployed, the revoked GitHub token and the disabled Anthropic key are what keep the console harmless.
8. Check: open `/console` in a private browser tab. Your old session is gone, and a login attempt fails.

A background job that was already running stops at its next Claude call (key disabled or budget 0). Any proposal it creates can't be approved while the password is `disabled`.

**To unlock later:** set a real `CONSOLE_PASSWORD_HASH`, put the budget back, and deploy. Do this only after the cause is understood and fixed.

---

## 2. Rotate each secret

Secrets live **only** in Netlify environment variables (Site configuration → Environment variables). For each one: **Edit → paste the new value → keep "Contains secret values" on → scope Functions (if offered) → Save.**

**Order during an incident.** Most dangerous first: revoke the old value at its source first, then create the new one.

| # | Variable | Why it matters | Where to make the new value | Phone? |
|---|---|---|---|---|
| 1 | `GITHUB_TOKEN` | Can write any file on `main`, including the protected ones. The most powerful secret | GitHub → Settings → Developer settings → Personal access tokens → **Fine-grained tokens**. **Revoke** the old one. **Generate new token**: Repository access **Only select repositories → `DB-AI-agent-team`**; Permissions **Contents: Read and write** and **Metadata: Read**, nothing else (no Workflows, no Pull requests, no Administration); **Expiration** 90 days. Copy it once and paste it into Netlify | Yes |
| 2 | `ANTHROPIC_API_KEY` | Costs money | Anthropic Console → **API keys**: disable or delete the old key, then **Create key** in the same workspace (the one with the spend limit). Check **Usage** for spending you don't recognize | Yes |
| 3 | `SESSION_SECRET` | Signs console logins. Changing it logs everyone out | Password manager generator: **≥ 40 characters, letters and digits**. The console refuses anything shorter than 32 | Yes |
| 4 | `JOB_INVOKE_SECRET` | Lets the console start background jobs | Same as above, a **different** value | Yes |
| 5 | `CONSOLE_PASSWORD_HASH` | Your console password, stored as a hash | **Computer needed.** Pick a new password in your password manager (≥ 12 characters, never reused). In the repo folder run `node scripts/hash-password.mjs`. It asks for the password twice and shows nothing while you type. It prints **one line** starting with `scrypt$`. Paste that line into Netlify. Never type the password on the command line itself. On a phone, set it to `disabled` until you're at a computer | Partly |
| 6 | `OPEN_METEO_API_KEY` | Only if you bought an Open-Meteo plan | Open-Meteo customer page | Yes |

7. **Deploy:** **Deploys → Trigger deploy → Clear cache and deploy site.** During an incident, use "Clear cache": it throws away anything a bad build may have left in Netlify's cache. If `main` is still bad, revert it first (section 4).
8. **Check:**
   - The booking page and planner load.
   - `/console` accepts the **new** password (only after you set a real hash).
   - With a small budget, one chat message gets an answer.
   - Netlify → **Logs → Functions** shows no repeated `config_error` lines. Those mean a variable is missing or too short.
9. Put `CLAUDE_DAILY_TOKEN_BUDGET` back to its normal value only when the cause is fixed, then deploy again.

**Routine rotation (no incident, e.g. the GitHub token is about to expire):** create the new value first → paste it into Netlify → **Deploy site** → check the console works → *then* revoke the old one. That way the console never breaks.

Never put any of these in the code, in `netlify.toml`, in a `VITE_…` variable, in docs, or in a chat.

---

## 3. Netlify instant rollback (and "Clear cache and deploy")

Use this the moment the live site is wrong. It takes seconds, costs no build, and doesn't touch GitHub.

1. **Netlify → your site → Deploys.**
2. Find the **last deploy you know was good**. Console commits look like `[agent:<name>] <summary> (proposal <id>)`. Pick the deploy **just before** the bad one.
3. Tap it → **Publish deploy** → confirm. The live site switches back right away.
4. **Stop new deploys from going live** while you sort things out: on the Deploys page, tap **Stop auto publishing** (some screens call it **Lock to stop auto publishing**). Otherwise the next push to `main` (or an Approve) goes live again.
5. Check the site on your phone: home, booking, planner.

**Good to know**

- A rollback brings back that deploy's pages **and functions**. It does **not** undo environment-variable changes, Netlify Forms submissions, or console data in Blobs.
- Don't count on a rollback to pick up new environment variables. Those need a fresh deploy (section 1, step 7).
- A rollback is only the first aid. **Fix `main` next** (section 4). Then:
  - **Deploys → Trigger deploy → Clear cache and deploy site.** The build cache can keep files from a bad build (for example tampered packages). Use "Clear cache" after any incident.
  - When that deploy is finished and checked, tap **Publish deploy** on it if needed, and then **Start auto publishing** again.

---

## 4. Revert a bad Approve commit on `main`

The site is safe once you've rolled back (section 3). This step fixes the code so the next deploy is good. **Never force-push `main`.**

**Find the commit**

- In the console, the approved proposal links to its commit. Or: GitHub → the repository → **Commits** (branch `main`). Console commits start with `[agent:<name>]` and end with `(proposal <id>)`, and the message has the line `Approved-in: Agent Console`.

**Revert it (computer, or a developer you trust)**

GitHub's website has no "revert" button for a commit that wasn't a pull request, so this is done with git:

```
git checkout main
git pull
git revert <commit-sha>          # creates a new commit that undoes it; no force-push
git push origin main
```

- Several bad commits in a row: `git revert --no-edit <oldest-bad-sha>^..<newest-bad-sha>`, then `git push origin main`.
- A Claude Code session can run this for you. Read what it did before it pushes.
- Then: **Clear cache and deploy site**, check, and **Start auto publishing** (section 3).

**Phone only, for now:** leave the rollback in place and auto publishing stopped. The site keeps serving the good version until you or your developer can revert.

**Look wider if any of these is true:**

- A changed file is one the console can't touch: `netlify/functions/**`, `netlify.toml`, `package.json`, `vite.config.ts`, `src/sw.ts`, `src/content/payment-links.ts`, `CLAUDE.md`, `.github/**`.
- You see a commit **you didn't make** that has **no** `Approved-in: Agent Console` line.

Then someone may have your GitHub login or the GitHub token. Do sections 1 and 2 (GitHub token first). Also check GitHub → Settings → **Sessions**, **SSH and GPG keys** and **Personal access tokens** for anything you don't recognize. Then review **every** commit since the last good deploy, not just one.

---

## 5. Suspected client-data leak

Client contact details may only be in three places: **Netlify Forms**, **your email inbox** (the booking notifications) and **Stripe**. Anywhere else counts as a leak. Examples: function logs, the GitHub repo, an Agent Console chat, a public web page, another website, or someone else getting into one of your accounts.

**Contain (first 15 minutes)**

1. If a recent deploy might be sending booking data somewhere: **roll back** (section 3) and **lock the console** (section 1).
2. If an account might be compromised (Netlify, email, GitHub, Stripe): change its password, check that 2FA is on, and sign out other sessions where the site offers it.

**Check (in this order)**

1. **Netlify → Forms → booking → Form notifications.** Only **your** email should be there. A new email or webhook notification is a direct leak channel: delete it.
2. **Netlify → Team / Members:** only you. Remove anyone else.
3. **Netlify → Deploys:** what changed recently? Open those commits. Look for changes to `src/pages/book.ts`, `src/offline/`, `src/api.ts` and `index.html`, any new web address, and any new form field.
4. **Netlify → Logs → Functions:** logs should show only ids and codes. If you see a name, an email or a phone number, that's a bug. Note the time and the function name (not the data) and tell the team.
5. **GitHub:** has real client data been committed (in tests, docs or examples)? If yes, don't just delete it in a new commit: it stays in the history. Ask your developer; removing it from history is a separate, careful job.
6. **Agent Console:** if client details were pasted into a chat, they were sent to Anthropic and saved with the job in Netlify Blobs. Ask your developer to delete that job's records. They are under `jobs/<job id>` in the `console` store, and the Netlify CLI can delete them.
7. **Email:** check forwarding rules and filters you didn't create, and the account's recent sign-in activity.
8. **Stripe:** **Settings → Team**: only you. Check for any API key or webhook you didn't create (the app uses none). Also do section 6.

**Who to tell**

- **The affected clients.** Tell them in plain words: what happened, which details (name, email, phone, notes), when, what you've done, and what they can do (watch for phishing that uses your name). Don't put other clients' details in the message.
- **A lawyer, before you decide whether you must notify.** Florida's breach law (Florida Statutes § 501.171) sets **30-day** deadlines to notify affected Floridians. It also requires notifying the **Florida Department of Legal Affairs** when **500 or more** Floridians are affected. It covers certain kinds of data, for example an email address together with an account password. Names, emails and phones alone may not trigger it. Clients from other states may have their own state's rules. Source: [Florida Statutes § 501.171](https://www.flsenate.gov/Laws/Statutes/2025/501.171). *This is not legal advice.*
- **The platform**, if the leak came through it: Netlify, GitHub, Stripe or Anthropic support.
- **The team:** start a session with the orchestrator and describe what happened **without** pasting any client data.

**Afterwards**

- Delete copies you control (a chat job, a stray file, a test fixture). Fix the cause. Rotate secrets if any account or key was involved (section 2).
- Write a short private note: the date, what happened, which clients were affected (count only), who you told and when. No client details in the note.

---

## 6. Stripe Payment Link tampering

The five Payment Link addresses are in `src/content/payment-links.ts`. The console can **never** change that file, so a change there came from a human push or from a stolen GitHub token. The site also checks that every payment address starts with `https://buy.stripe.com`. But a bad change to the booking page could still send clients somewhere else.

**Signs**

- A client says the payment page showed a **different business name** or amount.
- A client says they paid, but there's **no matching payment in Stripe** (match by booking reference, `PB-…`).
- GitHub shows a recent change to `src/content/payment-links.ts` that you didn't make.

**Check (phone is fine)**

1. **GitHub → `src/content/payment-links.ts` → History.** Every change should be yours. Then open the file and compare each address with **Stripe → Payment Links →** each link → copy the link. They must match exactly.
2. Open each Payment Link from the Stripe Dashboard. It should show **your business name**, the right product (e.g. "Deposit · Family session") and the right amount ($52.50 / $90.00 / $97.50 / $112.50, or $60 per hour for events with at least 2 hours).
3. **Stripe → Settings → Business → bank account for payouts:** it must be **your** account. A changed payout account is the classic Stripe takeover.
4. **Stripe → Settings → Team:** only you.

**If something is wrong**

1. **Netlify: roll back** to a deploy from before the change, and stop auto publishing (section 3).
2. **Lock the console** (section 1). **Rotate `GITHUB_TOKEN`** (section 2). Secure your GitHub account (sessions, SSH keys, tokens) as in section 4.
3. **If Stripe itself was changed** (a link, the payout account, a team member): change your Stripe password, check 2FA, deactivate the altered links, create new ones, fix the payout account, and contact **Stripe support**.
4. **Put the correct addresses back** with a human-reviewed commit to `src/content/payment-links.ts`, never through the console. Then **Clear cache and deploy site**, check, and **Start auto publishing**.
5. **Clients who booked during the bad window:** list the Netlify Forms bookings from that time and match each to a Stripe payment by booking reference and email (see Penny's section below). Contact anyone with a booking but no payment:
   - Ask them **not to pay again** until you've confirmed.
   - Ask what business name is on their receipt.
   - If they paid someone else, they should contact their card issuer; tell Stripe as well.
6. Write the short private note from section 5 (no client details).

---

## Deposits and reconciliation (payments-stripe-expert)

_Placeholder: Penny (`payments-stripe-expert`) adds the deposit reconciliation section here._
