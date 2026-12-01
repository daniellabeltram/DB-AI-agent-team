# Open-Meteo: what the live API actually returns

Sources: https://open-meteo.com/en/docs · https://open-meteo.com/en/terms · live response captured 2026-11-30 (`knowledge/api-integration-open-meteo/examples/fixtures/open-meteo-miami-beach-2026-11-30.json`)

Facts confirmed by the live call (they matter for contracts and tests):

- **Grid snapping:** we asked for 25.7681, −80.1340 and got back **25.767982, −80.16958**. Don't use the echoed coordinates for SunCalc; use our preset.
- `timezone: "America/New_York"`, `timezone_abbreviation: "GMT-5"`, `utc_offset_seconds: -18000` in winter. Times like `2026-11-30T17:29` are **local, minute precision, no offset**.
- Units: wind **`mp/h`**, temperature `°F`, **visibility `m`** (not km; **`ft` when `precipitation_unit=inch`** is requested, as the built function does, so read `hourly_units.visibility`), precipitation probability `%`, weather code `wmo code`, durations `s`.
- `hourly.*` are parallel arrays (72 entries for 3 days); `daily.*` has one entry per day.
- `forecast_days` max **16** → the "no forecast" state beyond today + 15.
- Thunderstorm codes are **95, 96, 97, 99** (96 and 99 only from models with a hail forecast).
- Terms: free tier is non-commercial, < 10,000 calls/day; data is CC BY 4.0 (attribution required). Commercial use is an open owner question.

Contract decision: our `/api/forecast` response converts to **km** for visibility (rounded to 0.1 km) and keeps local time strings. It's verified against the real fixture in `examples/02-forecast-contract-check.mjs`, which follows the adopted C-3 shape (`netlify/functions/forecast.mts`, `src/lib/contracts.ts`): `sun` has `blueEnd` and `azimuthSunset`, hourly fields are `cloudCoverLow`…`weatherCode`, `confidence` is `{ level, note }` and `attribution` is an object.
