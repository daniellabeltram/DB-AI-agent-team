---
name: open-meteo-api
description: The Open-Meteo forecast API as used by PhotobookingTeam - endpoint, exact daily and hourly variable names, timezone and units, the 16-day horizon, free-tier limits, the commercial-use question, CC BY 4.0 attribution and the server-side proxy with caching. Use when calling Open-Meteo, adding a weather variable, or building /api/forecast.
user-invocable: false
---

# Open-Meteo API (S8)

Owner: `api-integration-open-meteo`. Shared by `photography-domain-expert`.

Sources: https://open-meteo.com/en/docs · https://open-meteo.com/en/terms · details in `docs/01-use-case-golden-hour-and-intake.md` §1.

## Request

`GET https://api.open-meteo.com/v1/forecast` with:

- `latitude`, `longitude` (from the server-side location table only)
- `timezone=America/New_York` (always, so times come back local)
- `temperature_unit=fahrenheit`, `wind_speed_unit=mph`, `precipitation_unit=inch`
- `start_date=YYYY-MM-DD&end_date=YYYY-MM-DD` (or `forecast_days`, default 7, **max 16**)
- `daily=sunrise,sunset,daylight_duration,sunshine_duration,uv_index_max,precipitation_probability_max,precipitation_sum,wind_speed_10m_max,wind_gusts_10m_max,weather_code,temperature_2m_max`
- `hourly=cloud_cover,cloud_cover_low,cloud_cover_mid,cloud_cover_high,precipitation_probability,wind_speed_10m,wind_gusts_10m,uv_index,visibility,is_day,weather_code,relative_humidity_2m,temperature_2m,apparent_temperature`

**Visibility unit trap:** `visibility` is in meters by default, but in **feet when `precipitation_unit=inch`** (which we send). Read `hourly_units.visibility` (`"m"` or `"ft"`), convert to km, and treat any other unit as an upstream error (502). As built: `visibilityToKm()` in `netlify/functions/_lib/open-meteo.ts`.

The response holds `utc_offset_seconds`, `timezone`, `daily_units`, `hourly_units`, and `daily`/`hourly` objects of parallel arrays keyed by `time`. `daylight_duration` and `sunshine_duration` are in **seconds**.

**First build task:** make one live call and save it as a test fixture (`tests/fixtures/open-meteo-miami-beach.json`) to confirm the names. The research session couldn't reach the API.

## Terms and limits

- Free tier: **non-commercial only**, fewer than **10,000 calls/day, 5,000/hour, 600/minute**.
- Data license **CC BY 4.0**. Show "Weather data by Open-Meteo.com" with a link near every forecast.
- ⚠️ A paid photography business's booking site probably counts as commercial use. This is an open owner question (see `docs/README.md`). Commercial plans add an `apikey` (prefix `customer-`) and a customer endpoint. Read it from `OPEN_METEO_API_KEY` in the function **only**.

## The proxy: `GET /api/forecast?location=<preset-id>&date=YYYY-MM-DD`

1. Validate `location` against `src/lib/locations.ts` and `date` against today…today+15. Beyond 16 days, return the sun times only, with `forecast: null`.
2. Fetch Open-Meteo with a 5 s timeout and one retry on 5xx.
3. Compute golden hour (the `golden-hour-math` skill) and the score (the `shoot-day-scoring` skill) with the pure functions in `src/lib`.
4. Respond with the contract in the `system-architecture` skill and `Cache-Control: public, max-age=900`. Optionally memoize in the Blobs `forecast-cache` store.
5. On upstream failure return 502 `{ error: { code: "forecast_unavailable" } }`. The UI still shows the golden-hour times (computed locally).

The browser never calls Open-Meteo directly. That keeps CSP `connect-src 'self'` and lets us add a key later without a client change.
