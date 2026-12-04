# Worked example 1: three weather-move decisions

Rules: D-007 (free move when bad weather cancels an **outdoor** shoot; Daniella decides) and the proposed guideline (thunderstorm code 95/96/97/99, or rain chance ≥ 60%, or score < 40 in the session window). The numbers come from `knowledge/api-integration-open-meteo/examples/02-weather-reschedule-check.mjs`, which runs on a **real** Open-Meteo forecast for Miami Beach captured on 2026-11-30.

## Case A: Tue, Dec 1, 2026, Engagement (outdoor), Miami Beach, evening golden 4:56–5:45 PM

- Forecast in the window (4 PM and 5 PM): **low cloud 100%** (plus mid cloud 100% at 4 PM and high cloud 100%), rain chance 10% and 9%, gusts 7.6 mph, feels like 83–84°F. Drizzle (codes 51 and 55) at 2–3 PM, **outside** the window.
- App: **85/100 Great**; reason "Low clouds may hide the sunset glow". **No weather move offered.**
- **Decision:** go ahead. Tell the couple: "Soft light, little sunset color. Lovely for faces."
- **Finding (tuning proposal for the domain expert):** with low cloud at **100%** for the whole window, the formula still says **85 "Great"**, because light can lose only 15 of its 25 points. To a photographer, a fully blocked sun isn't "great golden light". Proposal: when mean `cloud_cover_low` ≥ 90% in the window, cap the label at **"Good"** and say "Overcast: soft, even light, no golden glow". The formula only changes when the domain expert decides; then `api-integration-open-meteo` updates `score.ts` and `qa-engineer` updates the table tests in the same proposal.

## Case B: the same evening, but a thunderstorm moves into the window

- Window hours show code **95**, rain chance **70%**, gusts **31 mph**.
- App: **30/100 Poor** (storm cap); reasons "Thunderstorms forecast; 70% chance of rain; gusts up to 31 mph". **Weather move available.**
- **Decision:** offer the free move. It doesn't use their one move, and no 48 h notice is needed. Suggest a morning golden-hour session on a drier day ("Sunrise over the ocean"; the app shows the exact window for the new date).

## Case C: the same storm, Kids Birthday (indoor party), 3 hours

- Kids Birthday is an "either" package (plan PC-5), so the pre-session questionnaire's `indoor_outdoor` answer says which it is. Here the answer is **indoor**.
- Weather moves are for outdoor shoots only (owner to confirm this reading). The app says "Weather moves apply to outdoor shoots" and offers no move.
- **Decision:** the party goes ahead indoors. If the parents wanted outdoor photos, plan covered spots. (Residential Real Estate and School Plays are always indoor, so they never get a weather move.)

## What I tell Daniella

- The app gives the **evidence**; she makes the **call**. She can offer a weather move below the guideline (e.g. 50% rain with a toddler) or decline one above it (e.g. a brief storm forecast to clear by golden hour).
- Every decision goes in her reply email with the forecast reasons, so the client sees it's fair.
