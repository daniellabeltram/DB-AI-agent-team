# Weather codes in plain words (for score reasons and client copy)

Source: https://open-meteo.com/en/docs (WMO weather interpretation codes, read 2026-11-30)

| Codes | Open-Meteo | What we tell the client |
|---|---|---|
| 0, 1 | Clear sky / Mainly clear | "Clear skies: strong golden light" |
| 2 | Partly cloudy | "Some clouds: often the most colorful sunsets" |
| 3 | Overcast | "Cloudy: soft, even light, less glow" |
| 45, 48 | Fog / rime fog | "Morning fog may soften the view" |
| 51, 53, 55 | Drizzle (light → dense) | "Drizzle possible: bring a cover-up for hair" |
| 61, 63, 65 | Rain (slight → heavy) | "Rain likely: consider your backup date" |
| 80, 81, 82 | Rain showers (slight → violent) | "Passing showers: we may need to pause" |
| **95, 96, 97, 99** | Thunderstorm (97 heavy; 96/99 with hail, only from models with hail forecasts) | "**Thunderstorms forecast**: a weather move is available for outdoor sessions" |

- `precipitation_probability` = the chance of more than 0.1 mm in the **preceding hour** (30-member ensemble). Say "40% chance of rain around 5 PM", never "it will rain".
- `apparent_temperature` = feels-like (humidity, wind, sun): "Feels like 92°F: we'll take shade breaks".
- `visibility` is in **meters** by default (feet when `precipitation_unit=inch`, as the built function requests; it converts to km before scoring). Under about 2,000 m, say "hazy".
