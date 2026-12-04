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

## Two habits that keep the console safe (2026-12-04)

These two are about where you tap and where you type. They take a minute to set up and cost nothing after that.

**R1-2: Let your password manager fill the console password only on the right address.**

- The console address is the one in your bookmark: `photobooking-beltram.netlify.app/console`.
- Your password manager should offer the console password only on that exact address.
- If it doesn't offer the password, stop. You are probably on a different site. Close it, and don't type the password there.
- Check this once when you set it up, on your phone and on your computer. Each password manager matches addresses a little differently, so we haven't verified the details for yours.

**R1-3: Open the console only from your bookmark or Home Screen icon. Never from a link in an email.**

- Booking emails contain two reply links, Accept and Decline. They open the reply page, not the console. The reply page never asks for a password.
- If an email, text or message asks you to sign in to the console, to Netlify or to Google, don't tap it. Open your bookmark instead, and tell the developer.
- Keep two-step sign-in (2FA) on for Netlify, Google and your email, as set out in "Do these now".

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

Written by Penny (`payments-stripe-expert`), 2026-12-01. Rules: [D-007](decisions.md). Stripe setup: [stripe-setup-checklist.md](stripe-setup-checklist.md). Stripe facts from docs.stripe.com (Payment Links post-payment, URL parameters, refunds), read 2026-11-30.

**All of this works on a phone:** the Stripe app (or dashboard.stripe.com), Netlify in your phone's browser, and your email. The app never confirms, moves or refunds anything by itself. You do, by email and in Stripe.

**Three things to remember**

- A request **without** a paid deposit doesn't hold a date. A paid deposit doesn't book the date either: **you** confirm it by email. Don't tell a client "Booked" until you have.
- Every booking has a **reference** like `PB-20261219-K7Q3`. It's in the Netlify email and on the Stripe payment. Match the two by this reference.
- Never paste client names, emails or phone numbers into the Agent Console or any AI chat. Describe the situation instead ("an Event paid for 2 hours, the request says 3").

### D1. Amounts at a glance

The Netlify booking email shows money **in cents**. For example, `deposit_cents: 9000` means **$90.00**. Divide by 100.

| Session | Total | Deposit (paid on Stripe) | Balance on the shoot day |
|---|---|---|---|
| Mini | $175.00 | $52.50 | $122.50 |
| Portrait | $300.00 | $90.00 | $210.00 |
| Couples | $325.00 | $97.50 | $227.50 |
| Family | $375.00 | $112.50 | $262.50 |
| Event, 2 hours | $400.00 | $120.00 | $280.00 |
| Event, 3 hours | $600.00 | $180.00 | $420.00 |
| Event, each extra hour | + $200.00 | + $60.00 | + $140.00 |

Events run 2 to 8 hours. On Stripe, an Event shows as **$60.00 × the number of hours**.

### D2. Check each new booking (when the emails arrive, or once a day)

Each booking sends you two emails: Netlify's "Booking request PB-… (package, date)" and Stripe's successful-payment email. If the client stopped on Stripe's page, the Stripe email never comes (see D3).

1. **Open the Netlify email.** Note `booking_ref`, `package`, `event_hours` (Events only), `deposit_cents` and `email`.
2. **Open the payment in Stripe.** Go to **Payments**. Open the payment that came in around the same time with the same amount. Its details show the client reference (the same `PB-…`) and the email the client confirmed on Stripe's page. Tip: on your first test-mode payment, note where Stripe shows the reference, so you know where to look later.
3. **Check:**
   - **Status is Succeeded.** If it says pending or incomplete, it isn't paid yet. Don't confirm the date.
   - **The reference matches** the email.
   - **The amount** equals `deposit_cents` ÷ 100 (table D1).
   - **Events only: hours paid = `event_hours`.** Stripe can't preset the hours, so the client picks them again on Stripe's page. Hours paid = amount ÷ $60 (or the quantity on the payment).
   - The email on Stripe usually matches the booking. The client can change it on Stripe's page, so a different email with the **same reference** is fine. Reply to the address in the booking.
4. **If an Event's hours don't match:**
   - **Paid for fewer hours.** Example: asked for 3 hours ($180.00 deposit), paid for 2 ($120.00). The deposit is $60.00 short. The simplest fix is to add it to the balance: collect **$480.00** on the shoot day instead of the $420.00 the app showed. Say so in your confirmation email. Or agree with the client to book 2 hours instead.
   - **Paid for more hours.** Example: asked for 2 hours, paid for 3 ($180.00). That's $60.00 extra. Ask the client what they want. They can book 3 hours (balance $420.00), or keep 2 hours and you take the $60.00 off the balance (collect **$220.00**). You can also refund the $60.00 (D8), but crediting it saves you the refund and the wait.
5. **Wrong amount on any other session:** don't confirm. Open that Payment Link in Stripe and check its price (Part 1, section 6).
6. **Two payments with the same reference** (the client paid twice): refund the second one in full (D8). That fixes a mistake. It isn't a deposit refund.
7. **Everything matches:** reply to the client to **confirm the date and start time**, with the reference in the subject. Keep this email thread as the record for the booking: moves, weather calls and the balance all go here. The app keeps no record.

### D3. A request with no payment

The client didn't finish on Stripe's page, or the payment is still pending. The app already told them: "If you did not finish paying, your date is not held."

1. Wait about a day, then check **Stripe → Payments** once more for the reference or their email.
2. Still nothing: **the date isn't held.** You can let it go, or send one friendly email asking if they still want the date.
3. If they want to pay now, send them the Payment Link for their session (**Stripe → Payment Links →** the link **→ copy the link**). A payment made this way has **no reference** on it, so match it by email and amount.
4. Don't confirm the date until the payment shows **Succeeded**.
5. Leave the submission in Netlify. It's deleted with the others after 12 months (D10), or sooner if they ask.

### D4. A payment with no request

This is rare. Usually the Netlify email went to your spam folder, Netlify filed the submission as spam, or the client opened a Payment Link directly (a saved or shared link, so there's no reference).

1. Search your email, **including the spam folder**, for the reference (or the client's email if there's no reference).
2. **Netlify → your site → Forms → booking:** check the spam submissions list as well as the normal one. If the request is there, handle it as in D2.
3. Still nothing: email the client at the address on the Stripe payment. Thank them, and ask for the session type, date, location and (for an Event) the hours. **Don't confirm a date yet.**
4. If they meant to book, use their reply as the request and continue with D2. If they paid by mistake, **refund in full** (D8). There was no request to hold a date for, so this isn't a deposit refund.

### D5. The one move with 48 hours' notice

**Rule (D-007):** a client can move their deposit to a new date **once**, if the request **reaches you** at least **48 hours before the session start**, counted in Florida time.

1. Note **when the request reached you**: the time on their email or text, or when they called.
2. **Count back 48 hours** from the start time you confirmed. Example: session Saturday, December 19, 2026 at 4:45 pm. The deadline is Thursday, December 17 at 4:45 pm. A request at 4:45 pm or earlier is in time. At 4:46 pm it's too late.
3. **Check the email thread:** have they already used their one move? Weather moves (D6) don't count.

| Situation | What happens |
|---|---|
| 48 hours or more, first move | **Move.** The deposit goes to the new date. This uses their one move |
| Less than 48 hours (not weather) | Deposit **forfeited** |
| A second move | Deposit **forfeited** |
| No-show | Deposit **forfeited** |

4. **Move:** agree the new date and confirm it by email: "Your deposit moves to <new date>. This uses your one move, so a later change would forfeit the deposit." Don't change anything in Stripe: the payment stays as it is, and the balance stays the same.
5. **Forfeit:** reply kindly and quote the terms they agreed to before paying. Don't change anything in Stripe. If they want to book again later, that's a new booking with a new deposit.

### D6. The free weather move (outdoor shoots only)

- When **bad weather cancels an outdoor shoot**, the deposit moves to a new date **for free**. It **doesn't use** their one move and needs **no notice**, so the same day is fine.
- **It's your call.** The planner's "Weather move available" badge and its forecast reasons are evidence you can share. They never move anything by themselves. Proposed guideline (still to confirm): a thunderstorm in the forecast, a rain chance of 60% or more, or a shoot-day score below 40 during the session.
- **Outdoor only.** Indoor sessions don't get weather moves (that's our assumption, an open question in D-007). Check the client's indoor or outdoor answer in the questionnaire, or the location.
- **Never an automatic refund.** Bad weather gets a move, not a refund.

1. The day before (and that morning), open the planner for the session's date and location.
2. If you call it off, email the client: "Because of the weather, your deposit moves to a new date for free. This doesn't use your one move." Then offer dates.
3. Write "weather move" in the email thread, so you don't count it later.
4. Don't change anything in Stripe.
5. If the **client** wants to cancel for weather and you think the shoot can go ahead, normal rules apply (D5). The weather call is yours.

### D7. When you can't take the requested date (still open)

There's no calendar, so a client can pay a deposit for a date you can't do. D-007 hasn't settled what happens then. Your options:

| Option | What you do | Good to know |
|---|---|---|
| **A (team proposal)** | Offer 2–3 other dates. If none suits, **refund in full** (D8) | Fairest to the client. Stripe keeps its fee, so it costs you that fee |
| B | Offer other dates. If none suits, keep the deposit as a **credit** for a later date (you set the time limit) | You keep the fee. The client's money is held until they rebook, so say so clearly in writing and track it in the thread |
| C | **Refund in full right away**, without offering dates | Simplest, but you may lose a booking you could have kept |

Whatever you choose:

- **Reply quickly**, so a paying client isn't left waiting.
- Choosing another date because **you** can't take theirs **doesn't use** their one move.
- Until you decide, we suggest **A**. Tell the team your choice, and we'll add it to the policy wording in the app.

### D8. Refunds in Stripe

Deposits are **non-refundable** (D-007). Refund only to fix a mistake (a double payment, extra Event hours, a payment with no request) or when you choose a refund in D7.

1. **Stripe → Payments →** open the payment. **Check the reference first.**
2. Tap **⋯ → Refund payment**.
3. It defaults to a **full** refund. For a partial refund, type the amount (for example `60.00`).
4. **Choose a reason.** "Other" needs a short note. Keep it brief, for example "Event hours overpaid, PB-20261219-K7Q3".
5. Confirm, then email the client the amount and say it takes **about 5–10 business days** to show up, depending on their bank.

**Good to know**

- **Stripe's processing fee isn't returned to you**, on full or partial refunds.
- Made a mistake? You can **cancel a card refund within 30 minutes** in the Dashboard.
- You can refund a payment more than once, but **never more than the original amount** in total.
- **If the client has opened a dispute, don't refund.** Respond to the dispute in Stripe instead, or you may pay twice.
- A refund can fail (for example, the card was closed). The money goes back to your Stripe balance, which can take up to 30 days. Then ask the client for another way to pay them back.

### D9. The balance on the shoot day (still open)

**How much:** the balance in table D1, adjusted if the Event hours didn't match (D2, step 4). The app only shows the amount. It never collects it.

**How the client pays is still open** (D-007, question 2). Your options:

| Option | Good to know |
|---|---|
| **In person** (cash, your own card reader, or another method you already use) | Nothing to set up. You give your own receipt |
| **A Stripe Payment Link for the balance**, created by you in Stripe and emailed to the client | The client pays on Stripe's page and gets Stripe's receipt. It's **not** in the app; adding it to the app would need a team change and your decision (`src/content/payment-links.ts` is human-only) |
| **A Stripe invoice** sent from the Dashboard to the client's email | Shows each client's exact amount, including adjusted Event hours. Check Stripe's pricing page for any extra invoicing fee first |

Until you decide, put **the amount and how to pay** in each confirmation email. **Never take card numbers by email, text or phone call.**

### D10. Keep records for 12 months, then delete (monthly, phone is fine)

The privacy notice tells clients: "We keep booking requests for 12 months, then delete them." (That's the owner default. Please confirm the wording.)

**Once a month** (set a calendar reminder):

1. **Netlify → your site → Forms → booking.** Open each submission **older than 12 months** and delete it. Do the same for the **questionnaire** form.
2. **Don't delete the form itself.** That would remove every submission and break new bookings.
3. **Your email:** delete the Netlify notification emails older than 12 months as well. They're copies of the same details.
4. **Stripe:** leave payment records in place. They're your accounting records. Ask your accountant how long to keep them.
5. **Too many to delete one by one?** A developer can delete them in bulk through the Netlify API. Never paste client details into a chat or an AI tool to do it.

**If a client asks you to delete their details:** find their submissions by reference (or email) in **Forms → booking** and **questionnaire**, delete them and the matching notification emails, and reply to confirm. Do it promptly.
