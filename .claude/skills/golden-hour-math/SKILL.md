---
name: golden-hour-math
description: How PhotobookingTeam calculates golden hour and blue hour from sun altitude with SunCalc (+6 to -4 degrees golden, -4 to -8 blue), sun azimuth hints, reference values for South Florida, and the timezone and DST rules. Use when computing or testing golden-hour windows or showing where the sun will be.
user-invocable: false
---

# Golden-hour math (S9)

Owner: `api-integration-open-meteo`. Shared by `qa-engineer`, `frontend-engineer` and `photography-domain-expert`.

Sources: https://github.com/mourner/suncalc (BSD-2-Clause; Meeus formulas) · https://en.wikipedia.org/wiki/Golden_hour_(photography) · `docs/01-use-case-golden-hour-and-intake.md` §2.

## Definition (constants in `src/lib/golden-hour.ts`)

```ts
export const SUN_ANGLES = { goldenTop: 6, goldenBottom: -4, blueBottom: -8 } as const;
```

| Window | Sun altitude |
|---|---|
| Morning blue | -8° → -4° |
| Morning golden | -4° → +6° |
| Evening golden | +6° → -4° |
| Evening blue | -4° → -8° |

There's no single standard (apps use 0–6°, 0–10°, -4–6° or -6–6°). We chose -4–6°. Change it only with `photography-domain-expert`.

## Implementation

```ts
import SunCalc from "suncalc";
SunCalc.addTime(-4, "morningGoldenStart", "eveningGoldenEnd");
SunCalc.addTime(-8, "morningBlueStart", "eveningBlueEnd");

const t = SunCalc.getTimes(noonUtcOf(date), lat, lon);
// morning golden: t.morningGoldenStart → t.goldenHourEnd (+6°)
// evening golden: t.goldenHour (+6°) → t.eveningGoldenEnd (-4°)
const az = SunCalc.getPosition(t.sunset, lat, lon).azimuth * 180 / Math.PI + 180; // degrees from north
```

- Pass a `Date` at **local noon** of the chosen day so `getTimes` picks the right day.
- Format with `Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", ... })`. Never use the device timezone, because a client may be travelling.
- `addTime` changes a global table, so call it **once** at module load.
- Azimuth hint: 90° = east and 270° = west. Atlantic beaches face east, so **sunset is behind the land**. Suggest sunrise for ocean-horizon shots, or west-facing bay and lake spots for sunset.

## Reference values (SunCalc 1.9.0, Eastern time) for tests (±2 min)

| Date | Place | Sunset | Golden +6° | -4° | Azimuth |
|---|---|---|---|---|---|
| 2026-03-20 | Miami Beach 25.7681,-80.1340 | 7:32 PM | 7:02 PM | 7:46 PM | 270° |
| 2026-06-21 | Miami Beach | 8:16 PM | 7:42 PM | 8:31 PM | 297° |
| 2026-09-22 | Miami Beach | 7:18 PM | 6:48 PM | 7:32 PM | 271° |
| 2026-12-21 | Miami Beach | 5:35 PM | 5:01 PM | 5:51 PM | 244° |
| 2026-12-21 | West Palm Beach 26.7153,-80.0534 | 5:33 PM | 4:58 PM | 5:48 PM | 244° |

The evening golden window is **44–50 min** and runs about 15 min past sunset. The UI should say "arrive by" (about 15 min before the window starts), not just "sunset at".

## Checks

- SunCalc sunset vs Open-Meteo `daily.sunset` for the same day: |Δ| ≤ 2 min. A larger gap is a timezone bug.
- DST days (2nd Sunday of March, 1st Sunday of November) stay correct.
- Dates beyond the forecast horizon still get sun times (SunCalc works for any date).
