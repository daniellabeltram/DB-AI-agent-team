---
name: shoot-day-scoring
description: The deterministic 0-100 PhotobookingTeam shoot-day score - inputs from Open-Meteo hourly data, weights (rain 35, light 25, wind 20, heat 10, haze 10), the thunderstorm cap, labels, reasons text and forecast confidence by lead time. Use when implementing, tuning, testing or explaining the score.
user-invocable: false
---

# Shoot-day scoring (S10)

Owner: `photography-domain-expert` (decides the rules). Shared by `api-integration-open-meteo` (implements them) and `qa-engineer` (tests them).

Source of truth: `docs/01-use-case-golden-hour-and-intake.md` §3. This is **our heuristic**, not an industry standard. Keep it pure, deterministic and explainable: `score(hourlyInWindow, location, sessionType) → { value, label, reasons[] }` in `src/lib/score.ts`.

## Window

Use the hours that overlap the session window. Default: evening golden hour plus the 30 min before it. Sunrise sessions use the morning window. Rain and wind use the **maximum** in the window; cloud, visibility and heat use the **mean**.

## Formula

```
rain  (35): p = max precipitation_probability
            35 if p ≤ 20; linear to 0 at p = 70
light (25): start 25; minus 0.25 × max(0, cloud_cover_low − 40)
            +5 bonus (cap 25) if 20 ≤ (cloud_cover_mid + cloud_cover_high)/2 ≤ 70 and cloud_cover_low ≤ 40   ← can never change the score, see "Open items"
wind  (20): g = max wind_gusts_10m (mph); 20 if g ≤ 12; linear to 0 at 30 (beach presets: 0 at 25)
heat  (10): a = mean apparent_temperature (°F); 10 if a ≤ 88; linear to 0 at 100
haze  (10): v = mean visibility in km; 10 if v ≥ 10 km; linear to 0 at 2 km. UNIT: Open-Meteo returns METERS by default but FEET
            when precipitation_unit=inch is requested (the built forecast function does). Read hourly_units.visibility:
            "m" → ÷ 1000; "ft" → × 0.0003048; any other unit → error (502 forecast_unavailable). Never assume meters.
storm cap: any weather_code in {95, 96, 97, 99} in the window (97 = heavy thunderstorm per Open-Meteo docs) → value = min(value, 30) + a warning reason
round to an integer, clamp 0..100
```

As built: `src/lib/score.ts` (`score()`, `STORM_CODES` = 95, 96, 97, 99, `MAX_POINTS`, `STORM_CAP` = 30) and `netlify/functions/_lib/open-meteo.ts` (`visibilityToKm`). The score function takes `visibilityKm`, so the unit conversion happens before it. Both `src/lib/score.ts` and `src/lib/locations.ts` are deny-listed for console proposals, so rule changes are human commits.

| Label | Range | UI text |
|---|---|---|
| Great | 80–100 | "Great light expected" |
| Good | 60–79 | "Good conditions" |
| Fair | 40–59 | "Possible, have a backup date" |
| Poor | 0–39 | "Consider rescheduling" |

## Reasons (shown to clients; tone from the `client-copywriting` skill)

Generate one short reason for each factor that lost more than 3 points, worst first. For example: "40% chance of rain around 5 PM", "Gusts up to 22 mph, so hair and dresses may blow", "Low clouds may hide the sunset glow". If nothing lost points: "Clear, calm and comfortable".

## Confidence by lead time

Lead 0–3 days **High** · 4–7 **Medium** ("check again closer to the date") · 8–15 **Low** ("early outlook"; the 16th forecast day is lead 15) · 16 or more: no score (`score: null`, `confidence.level: "none"`), show sun times and "Forecast opens 16 days before". As built in `confidenceForLead()` (`src/lib/golden-hour.ts`) and contract C-3.

## Session-type notes

- Baby / Toddler (`baby-toddler`) and Kids Birthday (`kids-birthday`): heat matters most. The heat reason adds "so the earlier part of the window is easier on kids" (`KID_SESSIONS` in `src/lib/score.ts`, PC-6).
- Adult Birthday, Kids Birthday and School Plays: the score is informational only (the time is fixed by the event). Real Estate is indoors, so weather barely matters.
- `SessionType` is the package ids of the 2026-12 price list, declared locally in `score.ts` with no import (it runs inside `forecast.mts`). The weights don't change per session.
- Beach presets use the stricter wind curve.

## Weather reschedules (D-007)

If bad weather cancels an outdoor shoot, the deposit moves free. Daniella decides; the app shows the evidence. **Proposed guideline (owner to confirm):** offer a weather move when the session window has a thunderstorm code (95, 96, 97 or 99), **or** a max rain chance of 60% or more, **or** a score below 40. Show it as "Weather move available" with the reasons, and never refund automatically.

## Open items for `photography-domain-expert` (Dawn) and the owner

1. **The +5 mid/high cloud bonus can never change the light score as written.** The bonus needs `cloud_cover_low ≤ 40`, but then the low-cloud penalty `0.25 × max(0, low − 40)` is already 0, so light is 25 + 5 = 30 and the cap of 25 removes the bonus. In `src/lib/score.ts` the line is `Math.min(25, 25 - 0.25 * max(0, low - 40) + bonus)`. The photographic idea (some mid/high cloud makes a better sunset) is not scored at all today. Dawn and the owner should either drop the bonus line or rebalance, for example by lowering the base to 20 when there is no mid/high cloud. Until they decide, do not change the code: the build follows this skill.
2. **100% low cloud still scores high.** Real data (Miami Beach, Dec 1, 2026) scored **85 "Great"** with **100% low cloud** across the window. Proposal: if mean `cloud_cover_low` ≥ 90%, cap the label at "Good", with the reason "Overcast: soft, even light, no golden glow". **Owner default for v1 (build plan §3): this cap is NOT applied.** See `knowledge/photography-domain-expert/examples/01-weather-reschedule-decisions.md`.

## Changing the rules

Only `photography-domain-expert` changes the weights or curves, and records why in the report. `api-integration-open-meteo` updates the code, and `qa-engineer` updates the table tests **in the same proposal**.

## Test cases (minimum)

Clear and calm → Great; **p = 70 → rain 0 and, with every other factor at its best (25 + 20 + 10 + 10), a total of 65 = "Good", not Poor** (the earlier "→ Poor" was wrong: rain alone can cost at most 35 of the 100); p = 70 with other factors also bad → Fair or Poor; storm code (95, 96, **97** and 99 each) → ≤ 30; beach gusts 25 → wind 0; low cloud 100 → light 10; visibility in feet (`ft`) gives the same score as the same distance in meters; an unknown visibility unit → error; all inputs at the boundaries.
