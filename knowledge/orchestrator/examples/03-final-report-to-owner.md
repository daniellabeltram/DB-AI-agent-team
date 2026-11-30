# Worked example 3: the final report to the owner

```
## Handoff Report: orchestrator
Task: Add the 30% deposit to booking (D-007)
Status: done, ready for your Approve in the Agent Console (1 proposal, 9 files)

What changed (plain words):
- Clients now see the price, "Deposit today (30%, non-refundable)" and the balance before paying.
- After the request is saved, they pay on Stripe's own page; we never see card details.
- A "Deposit received" page explains the balance and that you'll confirm the date.

Who worked: domain expert, payments, Wren and architect in parallel → Sable, frontend and Netlify in parallel → QA and security in parallel.

Verification:
- QA: GO. 14/14 Playwright tests on iPhone and Pixel profiles; axe 0 violations; amounts match D-007 for every package.
- Security: APPROVE WITH NOTES. No Stripe key; booking ref has no personal data; the Payment Link file is deny-listed.

Needs you (outside the app):
1. Create the 5 Payment Links in Stripe (checklist attached) and send me the URLs. I'll put them in through a reviewed commit.
2. Turn on Stripe emails for successful payments (Dashboard → Personal details).

Open questions for you:
- If you can't take a requested date: full refund, or move only?
- How will clients pay the balance on the day?
- Event hours can't be preset on Stripe's page: is a reminder line enough?

Next step I suggest: the Stage 2 questionnaire form.
```

Rules shown: plain language for the owner; who ran in parallel; real test numbers; actions only the owner can take; open questions kept separate from what's done.
