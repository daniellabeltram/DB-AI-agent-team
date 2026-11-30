# Golden hour from sun angles (SunCalc)

Sources: https://github.com/mourner/suncalc (README; BSD-2-Clause; formulas from Jean Meeus, *Astronomical Algorithms*) · https://en.wikipedia.org/wiki/Golden_hour_(photography) (read 2026-11-30)

- **No single standard** (Wikipedia): planning apps use a sun altitude of 0° to 6°, 0° to 10°, or **4° below to 6° above** the horizon; timeanddate.com uses 6° below to 6° above. Blue hour is when the sun is about 3° to 10° below the horizon, depending on the definition. **We use +6° → -4° (golden) and -4° → -8° (blue).**
- `SunCalc.getTimes(date, lat, lon)` returns, among others: `sunrise`, `sunriseEnd`, `goldenHourEnd` (morning, sun reaches +6°), `solarNoon`, `goldenHour` (evening, sun drops to +6°), `sunsetStart`, `sunset`, `dusk`, `nauticalDusk`, `night`, `nadir`, `nightEnd`, `nauticalDawn`, `dawn`.
- `SunCalc.addTime(angle, riseName, setName)` adds custom angles. Call it **once** at module load: `addTime(-4, "morningGoldenStart", "eveningGoldenEnd")`.
- `SunCalc.getPosition(date, lat, lon)` returns `altitude` and `azimuth` in radians. Azimuth is measured from **south**, so `deg = azimuth * 180/π + 180` gives degrees from north.
- Pass a Date at **local noon** of the chosen day (e.g. `YYYY-MM-DDT17:00:00Z` for Florida) so `getTimes` picks the right day.

## Verified numbers (our examples, SunCalc 1.9.0)

| Date | Place | Golden +6° → -4° | Sunset (SunCalc / Open-Meteo) | Azimuth |
|---|---|---|---|---|
| 2026-11-30 | Miami Beach | 4:56–5:45 PM | 5:30 PM / 17:29 | 246° |
| 2026-12-21 | Miami Beach | 5:01–5:51 PM | 5:35 PM | 244° |
| 2026-06-21 | Miami Beach | 7:42–8:31 PM | 8:16 PM | 297° |

South Florida's evening golden window is **about 44–50 minutes** and ends about **15 minutes after sunset**. Atlantic beaches face east, so at sunset the sun is behind the land: suggest **sunrise** for ocean-horizon shots.
