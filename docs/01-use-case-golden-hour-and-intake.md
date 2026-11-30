# 01 · Use case: golden hour, shoot-day scoring and the intake form

**Product:** PhotobookingTeam, a booking and intake app for Daniella Beltram Photography (South Florida).

> **Updated by [decisions.md](decisions.md) D-007:** sessions and prices are Mini $175 (30 min, 10 photos), Portrait $300 (1 h, 25), Couples $325 (1 h, 30), Family $375 (1 h, up to 6 people, 35) and Event $200/h (2 h minimum). A 30% non-refundable deposit is paid at booking through Stripe Payment Links. The intake form adds the package, a booking reference and acceptance of the deposit terms. A live API call confirmed the Open-Meteo variable names: `visibility` is in **meters** and wind in `mp/h`.
**Who uses it:** clients book portrait, couples, family or event sessions. The photographer reviews requests and uses the Agent Console (see [04](04-agent-console-and-security.md)).
**Core promise:** when a client picks a date and location, the app shows the golden-hour window and a forecast-based "shoot-day score", so outdoor sessions land in the best light.

---

## 1. Open-Meteo forecast API (what we can rely on)

Source: [Open-Meteo docs](https://open-meteo.com/en/docs), [Open-Meteo terms](https://open-meteo.com/en/terms). It is listed in the [Vibe Coding API Directory](https://mcp-api.netlify.app/) as a no-key API.

| Item | Value |
|---|---|
| Endpoint | `https://api.open-meteo.com/v1/forecast` |
| Auth | None on the free tier. Commercial plans use an `apikey` parameter (key with a `customer-` prefix) |
| Key params | `latitude`, `longitude`, `daily`, `hourly`, `timezone`, `forecast_days` (default 7, **max 16**), `start_date`/`end_date`, `timeformat`, `temperature_unit`, `wind_speed_unit`, `precipitation_unit`, `models` |
| Daily vars we use | `sunrise`, `sunset`, `daylight_duration` (seconds), `sunshine_duration` (seconds), `uv_index_max`, `precipitation_probability_max`, `precipitation_sum`, `wind_speed_10m_max`, `wind_gusts_10m_max`, `weather_code`, `temperature_2m_max` |
| Hourly vars we use | `cloud_cover`, `cloud_cover_low`, `cloud_cover_mid`, `cloud_cover_high`, `precipitation_probability`, `wind_speed_10m`, `wind_gusts_10m`, `uv_index`, `visibility`, `is_day`, `weather_code`, `relative_humidity_2m` (add `temperature_2m`/`apparent_temperature` for heat) |
| Response metadata | `utc_offset_seconds`, `daily_units`, `hourly_units` |
| Free-tier limits | **under 10,000 calls/day, 5,000/hour, 600/minute**, non-commercial only |
| License | Data is **CC BY 4.0**, so the app must show attribution, e.g. "Weather data by Open-Meteo.com" with a link |

Always send `timezone=America/New_York` so `sunrise`/`sunset` and hourly times come back in local time. Use `wind_speed_unit=mph` and `temperature_unit=fahrenheit` for US clients.

Example request (Miami Beach, one day):

```
https://api.open-meteo.com/v1/forecast?latitude=25.7681&longitude=-80.1340
  &daily=sunrise,sunset,daylight_duration,sunshine_duration,uv_index_max,precipitation_probability_max,wind_speed_10m_max,wind_gusts_10m_max,weather_code
  &hourly=cloud_cover,cloud_cover_low,cloud_cover_mid,cloud_cover_high,precipitation_probability,wind_speed_10m,wind_gusts_10m,uv_index,visibility,apparent_temperature,weather_code
  &timezone=America%2FNew_York&wind_speed_unit=mph&temperature_unit=fahrenheit
  &start_date=2026-12-21&end_date=2026-12-21
```

> ⚠️ **Decision needed: commercial use.** Open-Meteo's terms list "commercial products or promotional activities" and sites with subscriptions or ads as commercial use, which the free tier does not cover. A booking app for a paid photography business probably counts. Before launch, the owner should either subscribe to an Open-Meteo API plan or confirm with Open-Meteo that this use is allowed. The architecture in [03](03-architecture-netlify.md) proxies every call through one Netlify Function, so adding the key later is a one-line, server-side change and the key never reaches the browser.

> Note: this research session could not call `api.open-meteo.com` directly (sandbox network). The variable names above come from the official docs page and should be confirmed with one live call during the build.

---

## 2. Calculating golden hour

### 2.1 Definition we will use

There is no single standard. [Wikipedia](https://en.wikipedia.org/wiki/Golden_hour_(photography)) notes that planning apps use sun altitudes of 0° to 6°, 0° to 10°, **-4° to +6°**, or (timeanddate.com) -6° to +6°. Blue hour is when the sun is roughly 3° to 10° below the horizon, depending on the definition.

**Our definition (keep it in one constants file so the team can tune it):**

| Window | Sun altitude |
|---|---|
| Morning blue hour | -8° → -4° |
| Morning golden hour | -4° → +6° |
| Evening golden hour | +6° → -4° |
| Evening blue hour | -4° → -8° |

### 2.2 Why we can't use only `sunset` minus 60 minutes

Open-Meteo gives `sunrise` and `sunset` but **not the sun's altitude**. Golden hour depends on how steeply the sun crosses the horizon. South Florida is at about 25–27°N, so the sun sets steeply and the window is shorter than "an hour" and changes through the year.

### 2.3 Recommended method

Use [SunCalc](https://github.com/mourner/suncalc) (BSD-2-Clause, tiny, formulas from Meeus' *Astronomical Algorithms*):

- `SunCalc.getTimes(date, lat, lon)` returns `sunrise`, `sunset`, `goldenHourEnd` (morning, sun at +6°), `goldenHour` (evening, sun at +6°), `dawn`, `dusk`, and other times.
- `SunCalc.addTime(-4, 'morningGoldenStart', 'eveningGoldenEnd')` adds our -4° boundary. Add -8° the same way for blue hour.
- `SunCalc.getPosition(date, lat, lon)` returns `altitude` and `azimuth` (radians). We use azimuth to tell the client where the sun will be ("sun sets to the west-southwest").

Then **cross-check** SunCalc's sunrise and sunset against Open-Meteo's `sunrise`/`sunset` in a unit test. A difference over 2 minutes means a timezone bug.

SunCalc also works for dates more than 16 days out, when there is no forecast yet. The app can still show the golden-hour window for any future date.

### 2.4 Real numbers for South Florida (computed with SunCalc 1.9.0, times in Eastern)

| Date | Place | Sunset | Evening golden hour (+6° → -4°) | Length | Sunset azimuth |
|---|---|---|---|---|---|
| 2026-03-20 | Miami Beach | 7:32 PM | 7:02 → 7:46 PM | 44 min | 270° (due west) |
| 2026-06-21 | Miami Beach | 8:16 PM | 7:42 → 8:31 PM | 49 min | 297° (WNW) |
| 2026-09-22 | Miami Beach | 7:18 PM | 6:48 → 7:32 PM | 44 min | 271° |
| 2026-12-21 | Miami Beach | 5:35 PM | 5:01 → 5:51 PM | 50 min | 244° (WSW) |
| 2026-12-21 | West Palm Beach | 5:33 PM | 4:58 → 5:48 PM | 50 min | 244° |

What this means for the product:

- The usable warm light is about **45–50 minutes**, and roughly a third of it is *after* sunset. The UI should say "arrive by 4:45 PM" rather than just "sunset 5:35 PM".
- **Atlantic beaches face east.** At sunset the sun is behind the land, so there is no sun over the ocean. Ocean-horizon shots need a **sunrise** session, or a spot that looks west across Biscayne Bay or a lake. The location picker should show this hint using the sunrise and sunset azimuth.

---

## 3. Scoring a "good shoot day"

This is our own heuristic, not an industry standard. Keep it **deterministic, explainable and unit-tested**. Show the score *and* the reasons ("Light rain risk 40% at 5 PM, gusts 22 mph").

### 3.1 Inputs

Average or take the maximum of the hourly values for the hours that overlap the chosen session window. The default window is evening golden hour plus 30 minutes before it.

| Factor | API fields | Why it matters |
|---|---|---|
| Rain | `precipitation_probability` (max in window), `weather_code` | Cancels outdoor sessions; wet hair and gear |
| Thunderstorms | `weather_code` 95, 96, 97, 99 | Safety, which overrides everything |
| Light quality | `cloud_cover_low`, `cloud_cover_mid`, `cloud_cover_high`, `cloud_cover` | Low cloud on the horizon blocks golden light. Some mid or high cloud often gives colorful skies. Full overcast gives flat but even light |
| Wind | `wind_speed_10m`, `wind_gusts_10m` | Hair, dresses, veils, sand, reflectors |
| Heat and comfort | `apparent_temperature`, `relative_humidity_2m` | Families with kids and long sessions in South Florida humidity |
| Haze | `visibility` | Soft, low-contrast skies |
| UV | `uv_index` / `uv_index_max` | Matters for midday or long sessions, not much at golden hour. Show as info |

### 3.2 Proposed formula (0–100)

```
rain      (35 pts): 35 if p ≤ 20%; linear down to 0 at p = 70%
light     (25 pts): start 25; minus 0.25 × max(0, low_cloud − 40)   // horizon blocked
                    plus up to 5 bonus if 20% ≤ (mid+high) ≤ 70% and low_cloud ≤ 40 (color potential)
                    clamp to 0..25
wind      (20 pts): 20 if gusts ≤ 12 mph; linear to 0 at 30 mph (beach locations: 0 at 25 mph)
heat      (10 pts): 10 if apparent temp ≤ 88°F; linear to 0 at 100°F
haze      (10 pts): 10 if visibility ≥ 10 km; linear to 0 at 2 km   // API returns meters: divide by 1000
thunderstorm code (95/96/97/99) in window → cap total at 30 and show a warning
```

| Label | Score | UI wording |
|---|---|---|
| Great | 80–100 | "Great light expected" |
| Good | 60–79 | "Good conditions" |
| Fair | 40–59 | "Possible, have a backup date" |
| Poor | 0–39 | "Consider rescheduling" |

### 3.3 Forecast confidence

Forecast skill drops with lead time. Show a confidence chip next to the score. This is our heuristic, to tune later:

- Days 0–3: "High confidence"
- Days 4–7: "Medium, check again closer to the date"
- Days 8–16: "Low, early outlook only"
- More than 16 days out: no forecast. Show the golden-hour window only, with the note "Forecast available 16 days before".

### 3.4 South Florida context to put in the UI copy

These are general climate facts. Verify the wording before publishing.

- **Atlantic hurricane season runs June 1 – November 30.**
- In the **wet season (roughly late May to mid-October)** afternoon thunderstorms are common. Evening sessions may clear after the storms, and morning sessions are often the safer pick.
- Encourage booking a **backup date** for outdoor sessions, and make it a field in the intake form.

---

## 4. Session types and South Florida locations

### 4.1 Session types

| Type | Default length | Light preference | Notes |
|---|---|---|---|
| Portrait | 45–60 min | Evening golden hour | Headshots and branding can be any time; offer open shade |
| Couples | 60 min | Golden hour, sunrise for beaches | Ask about engagement or anniversary |
| Family | 45–60 min | Earlier golden hour (kids' bedtimes) | Heat matters most; shorter is better |
| Event | Per event | Set by the event timeline | Golden-hour score is only informational; mostly indoor or fixed time |

### 4.2 Location presets (first draft)

Coordinates are **approximate**. Verify each one and each venue's **photo-permit rules** before launch. Many parks, gardens and historic sites require permits or fees for professional sessions.

| Preset | Lat, Lon | Faces | Best for |
|---|---|---|---|
| Miami Beach (South Pointe) | 25.768, -80.134 | Ocean east, Government Cut | Sunrise ocean; sunset city/channel |
| Key Biscayne | 25.691, -80.163 | Ocean east, bay west | Sunrise beach; sunset over the bay toward the city |
| Coral Gables | 25.722, -80.268 | Inland | Architecture, gardens |
| Fort Lauderdale Beach | 26.122, -80.104 | Ocean east | Sunrise |
| Delray Beach | 26.462, -80.073 | Ocean east | Sunrise |
| West Palm Beach (waterfront) | 26.715, -80.053 | Lake Worth Lagoon (east) | Sunrise over the lagoon |
| Custom | client enters an address | — | Geocode server-side; store coordinates only |

---

## 5. What the intake form should collect

Sources: [oto.photo client questionnaire guide (2026)](https://oto.photo/guides/photography-client-questionnaire), [Iris Works: family portrait questionnaire](https://www.iris-works.com/questions-portrait-questionnaire), [Rebecca Rice Photo: client questionnaire](https://rebeccaricephoto.com/2026/05/08/photography-client-questionnaire-family-sessions/), [Slagter Photography family questionnaire](https://www.slagterphotography.com/family-session-questionnaire).

The oto.photo guide gives three useful rules:

1. **Ask only what changes your plan.** About ten questions, one screen, about five minutes, with optional ones marked.
2. **Prefill what you already know** (date, place, session type) and ask the client to confirm it, rather than type it again. This also satisfies WCAG 2.2 SC 3.3.7 *Redundant Entry*.
3. **Send the detailed questionnaire after the booking is confirmed** (contract and deposit), not with the first inquiry. For portrait, family and couples sessions, send it about two weeks before. For events, send a short version at booking and the full one 6–8 weeks before.

So the app has **two stages.**

### Stage 1: Booking request (public, short)

| Field | Required | Notes |
|---|---|---|
| Session type | ✓ | Radio group: portrait / couples / family / event |
| Preferred date | ✓ | Native `<input type="date">`, with the golden-hour panel and score shown live |
| Backup date | optional | Strongly encouraged for outdoor sessions |
| Time of day | ✓ | Sunrise golden / evening golden / flexible / specific time (events) |
| Location | ✓ | Preset or custom address |
| Group size | ✓ | Number of adults, number of children, pets (yes/no) |
| Name | ✓ | Ask "How do you pronounce it?" as an optional field |
| Email | ✓ | |
| Phone | optional | With preferred contact method |
| What are the photos for? | optional | e.g. holiday card, engagement, branding |
| Anything else? | optional | Free text (**untrusted input**, see [04](04-agent-console-and-security.md)) |
| Consent | ✓ | "I agree to be contacted about this request" plus a link to the privacy notice |
| Honeypot | hidden | Spam control |

### Stage 2: Pre-session questionnaire (private link after confirmation)

- Everyone in the photos: names, how to say them, children's ages, pets
- The 3–5 must-have shots
- Anything to avoid: angles, topics, family dynamics, people who should not be photographed together
- Wardrobe plan and outfit changes (offer a style guide link)
- Accessibility and comfort needs: walking distance, seating, breaks, nap and feeding times
- What worries them about the session (Slagter); anything special to know about the family (Rebecca Rice)
- Events: event name, venue, start and end, timeline of key moments, venue contact, indoor or outdoor, VIP list
- Deadlines: for example, a launch date or card print deadline

### Data minimization (privacy by design)

- Do **not** collect dates of birth, home address (unless that is the shoot location), payment card data (use a payment provider's hosted page), or government IDs.
- Children's names belong only in the Stage 2 questionnaire, which only the photographer reads.
- Set a retention policy, e.g. delete booking requests that never convert after 12 months. See storage in [03](03-architecture-netlify.md).
