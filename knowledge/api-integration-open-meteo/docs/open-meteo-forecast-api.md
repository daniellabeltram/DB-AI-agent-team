# Open-Meteo Forecast API: what PhotobookingTeam uses

Sources: https://open-meteo.com/en/docs (read 2026-11-30) · a live response captured 2026-11-30 (`../examples/fixtures/open-meteo-miami-beach-2026-11-30.json`)

**Goal:** show a client the best light and the weather for the date and South Florida location they pick, so outdoor shoots are booked at a good time, and so weather reschedules (D-007) are easy to judge.

## Endpoint and parameters

`GET https://api.open-meteo.com/v1/forecast`. No key on the free tier.

| Parameter | Our value | Notes from the docs |
|---|---|---|
| `latitude`, `longitude` | from the server-side preset table | The API snaps to its model grid: we asked for 25.7681,-80.1340 and got back `25.767982,-80.16958` |
| `timezone` | `America/New_York` | Times in `hourly.time` and `daily.sunrise/sunset` are then local. The response echoes `timezone` and `utc_offset_seconds` (-18000 in winter, EST) |
| `temperature_unit` | `fahrenheit` | |
| `wind_speed_unit` | `mph` | The unit string comes back as **`mp/h`** |
| `precipitation_unit` | `inch` | |
| `start_date`, `end_date` | the chosen date | Or `forecast_days` (default 7, **max 16**) |
| `daily` | `sunrise,sunset,daylight_duration,sunshine_duration,uv_index_max,precipitation_probability_max,wind_speed_10m_max,wind_gusts_10m_max,weather_code` | |
| `hourly` | `cloud_cover,cloud_cover_low,cloud_cover_mid,cloud_cover_high,precipitation_probability,wind_speed_10m,wind_gusts_10m,uv_index,visibility,is_day,weather_code,apparent_temperature` | |

## Variable meanings (quoted or condensed from the docs)

| Variable | Meaning | Unit seen live |
|---|---|---|
| `precipitation_probability` | Probability of precipitation of more than 0.1 mm in the **preceding hour**, from 30 ensemble members at about 27 km | % |
| `cloud_cover_low` | Low clouds and fog **up to 3 km** | % |
| `cloud_cover_mid` | Mid clouds **3–8 km** | % |
| `cloud_cover_high` | High clouds **from 8 km** | % |
| `visibility` | Viewing distance in **meters**, influenced by low clouds, humidity and aerosols | **m** (divide by 1000 for km) with default units. **Feet (`ft`) when `precipitation_unit=inch` is requested**, which the built function does: always read `hourly_units.visibility`, convert `m` or `ft` to km, and fail (502) on any other unit (`netlify/functions/_lib/open-meteo.ts` `visibilityToKm`) |
| `apparent_temperature` | Feels-like temperature combining wind chill, humidity and solar radiation | °F |
| `is_day` | 1 if the time step has daylight, 0 at night | — |
| `sunshine_duration` | Seconds per day with direct normal irradiance > 120 W/m² (WMO); always less than daylight duration | s |
| `daylight_duration` | Seconds of daylight per day | s |
| `sunrise`, `sunset` | Local ISO time, **minute precision** (e.g. `2026-11-30T17:29`) | iso8601 |

## Response shape (live)

```json
{ "latitude": 25.767982, "longitude": -80.16958, "utc_offset_seconds": -18000, "timezone": "America/New_York",
  "hourly_units": { "visibility": "m", "wind_gusts_10m": "mp/h", "weather_code": "wmo code", "...": "..." },
  "hourly": { "time": ["2026-11-30T00:00", "..."], "cloud_cover_low": [33, "..."], "...": [] },
  "daily_units": { "daylight_duration": "s", "...": "..." },
  "daily": { "time": ["2026-11-30"], "sunrise": ["2026-11-30T06:49"], "sunset": ["2026-11-30T17:29"], "...": [] } }
```

The arrays are parallel: index `i` of every hourly array belongs to `hourly.time[i]`.

## What the app does with it

1. The golden-hour window comes from **sun angles** (SunCalc). Open-Meteo has sunrise and sunset but not the sun's altitude. See `sun-angles-suncalc.md`.
2. Take the hourly values from 30 min before golden start to the end of golden hour, then score them (`.claude/skills/shoot-day-scoring`).
3. Cross-check: SunCalc sunset vs `daily.sunset` within **2 minutes** (live check: 5:30 PM vs 17:29).
4. More than 16 days ahead: no forecast; show the golden-hour times only.
