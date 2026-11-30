---
name: client-copywriting
description: Voice, tone and wording rules for every client-facing text in PhotobookingTeam - booking steps, golden-hour and score explanations, errors, offline states, confirmations, install prompts and the privacy notice. Use when writing or reviewing any words a client will read.
user-invocable: false
---

# Client-facing copywriting (S25)

Owner: `photography-domain-expert`. Shared by `ui-designer-apple-liquid-glass` and `ux-designer-apple-hig`.

## Voice

Warm, calm, expert, like Daniella talking to a client. Plain words, about a grade-8 reading level, short sentences, active voice. Use "you" for the client and "Daniella" or "I" consistently (pick "Daniella" in system text).

## Rules

- Lead with what the client cares about: the light, the time to arrive, what to do next.
- Numbers with units and local time: "Golden hour 5:01–5:51 PM. Arrive by 4:45 PM."
- Score reasons are specific and kind: "Gusts up to 22 mph, so hair and dresses may blow", not "Wind: bad".
- Uncertainty is honest: "Early outlook. Check again closer to the date."
- Never promise a booking: "Request received. Daniella will reply within 2 business days." (D-003)
- Errors: what happened + how to fix it, no blame: "Please add an email so Daniella can reply."
- Offline: "You're offline. Your request is saved and will send when you're back online."
- Accessibility: link text makes sense alone ("See tips for Key Biscayne", not "Click here"). Don't rely on color words ("the green score").
- Attribution where weather appears: "Weather data by Open-Meteo.com".
- Spanish-ready: keep strings in one file (`src/content/en.ts`), no text baked into images, and leave room for about 30% longer text.

## Ready-made strings

| Key | Text |
|---|---|
| score.great | Great light expected |
| score.good | Good conditions |
| score.fair | Possible, have a backup date |
| score.poor | Consider rescheduling |
| confidence.low | Early outlook. Check again closer to the date. |
| noForecast | The forecast opens 16 days before your date. Golden-hour times are ready now. |
| beachSunsetHint | This beach faces east. The sun sets behind you, so for sunrise over the ocean, choose Sunrise. |
| install.ios | Add to your Home Screen: tap Share, then "Add to Home Screen". |
| confirm.title | Request received |
