# Open-Meteo terms, limits and attribution

Source: https://open-meteo.com/en/terms (read 2026-11-30)

- The free / open-access API is for **non-commercial use** with fewer than **10,000 calls per day, 5,000 per hour and 600 per minute**.
- Examples of **commercial** use in the terms: websites or apps with subscriptions or ads, and **commercial products or promotional activities**. A paid photography business's booking app most likely counts. **Open owner question**: buy an API plan (Standard, Professional or Enterprise) or confirm with Open-Meteo.
- Data is licensed **CC BY 4.0**, so attribution is required. Show "Weather data by Open-Meteo.com" with a link near every forecast.
- Commercial plans use an `apikey` parameter on the customer endpoint. Keep the key in the Netlify env var `OPEN_METEO_API_KEY` (Functions scope, secret) and add it **only** inside `netlify/functions/forecast.mts`.

## How we stay well under the limits

- The browser never calls Open-Meteo. One function proxies it (`/api/forecast`).
- `Cache-Control: public, max-age=900` (15 min) on the proxy, plus an optional Blobs cache keyed by `lat,lon,date,hour-bucket`.
- The planner asks for one location × 16 days in **one** call (`forecast_days=16`), not 16 calls.
