// Worked example 3: building the request correctly, and what to show beyond the 16-day horizon.
// Run: node knowledge/api-integration-open-meteo/examples/03-beyond-16-days.mjs
import assert from "node:assert/strict";
import { PRESETS, eveningWindow } from "./01-best-light-and-weather.mjs";

const TZ = "America/New_York";
const todayLocal = (now = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(now); // YYYY-MM-DD
const addDays = (ymd, n) => new Date(Date.parse(`${ymd}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);

export function forecastUrl({ lat, lon }, date) {
  const u = new URL("https://api.open-meteo.com/v1/forecast");
  u.search = new URLSearchParams({
    latitude: String(lat), longitude: String(lon), timezone: TZ,
    temperature_unit: "fahrenheit", wind_speed_unit: "mph", precipitation_unit: "inch",
    start_date: date, end_date: date,
    daily: "sunrise,sunset,daylight_duration,sunshine_duration,uv_index_max,precipitation_probability_max,wind_speed_10m_max,wind_gusts_10m_max,weather_code",
    hourly: "cloud_cover,cloud_cover_low,cloud_cover_mid,cloud_cover_high,precipitation_probability,wind_speed_10m,wind_gusts_10m,uv_index,visibility,is_day,weather_code,apparent_temperature",
  }).toString();
  return u.toString();
}

export function plan(date, loc, now = new Date()) {
  const today = todayLocal(now), last = addDays(today, 15); // forecast_days max 16 = today + 15
  if (date < today) return { kind: "past" };
  const sun = eveningWindow(date, loc); // SunCalc works for any date
  if (date > last) return { kind: "sun-only", sun, note: "The forecast opens 16 days before your date. Golden-hour times are ready now." };
  return { kind: "forecast", sun, url: forecastUrl(loc, date) };
}

const now = new Date("2026-11-30T15:00:00Z");
const loc = PRESETS["miami-beach"];
const inRange = plan("2026-12-15", loc, now);
const far = plan("2027-06-21", loc, now);
const fmt = (d) => d.toLocaleTimeString("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit" });

console.log("2026-12-15 →", inRange.kind, "\n ", inRange.url);
assert.equal(inRange.kind, "forecast");
assert.match(inRange.url, /timezone=America%2FNew_York/);
assert.match(inRange.url, /start_date=2026-12-15&end_date=2026-12-15/);

console.log("2026-12-16 →", plan("2026-12-16", loc, now).kind, "(last forecast day is 2026-12-15)");
assert.equal(plan("2026-12-16", loc, now).kind, "sun-only");

console.log("2027-06-21 →", far.kind, `· golden hour ${fmt(far.sun.start)}–${fmt(far.sun.end)} ·`, far.note);
assert.equal(far.kind, "sun-only");
assert.equal(plan("2026-11-29", loc, now).kind, "past");
