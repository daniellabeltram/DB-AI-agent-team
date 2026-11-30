// Worked example 1: "Show the client the best light and the weather for the date and place they picked."
// Input: a REAL Open-Meteo response for Miami Beach (fixtures/), captured 2026-11-30.
// Output: golden-hour window (SunCalc, +6° → -4°), the hours inside it, a 0-100 score with reasons.
// Run: node knowledge/api-integration-open-meteo/examples/01-best-light-and-weather.mjs
import SunCalc from "suncalc";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";

const TZ = "America/New_York";
SunCalc.addTime(-4, "morningGoldenStart", "eveningGoldenEnd"); // once, at module load

export const PRESETS = { "miami-beach": { name: "Miami Beach (South Pointe)", lat: 25.7681, lon: -80.134, beach: true } };

// Local "YYYY-MM-DDTHH:MM" in America/New_York, same format Open-Meteo uses with timezone=America/New_York
export const localIso = (d) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit",
    day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(d).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
};
const hhmm = (d) => d.toLocaleTimeString("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit" });

export function eveningWindow(date, { lat, lon }) {
  const noonUtc = new Date(`${date}T17:00:00Z`); // local noon in Florida (UTC-5/-4) → right day for getTimes
  const t = SunCalc.getTimes(noonUtc, lat, lon);
  const az = (SunCalc.getPosition(t.sunset, lat, lon).azimuth * 180) / Math.PI + 180;
  return { start: t.goldenHour, end: t.eveningGoldenEnd, sunset: t.sunset, arriveBy: new Date(t.goldenHour - 15 * 60e3), azimuth: Math.round(az) };
}

// Hourly values are for the timestamp hour. Keep the hours from 30 min before golden start to the end of the window.
export function hoursInWindow(om, { start, end }) {
  const from = localIso(new Date(start - 30 * 60e3)).slice(0, 13); // "YYYY-MM-DDTHH"
  const to = localIso(end).slice(0, 13);
  const idx = om.hourly.time.map((t, i) => [t.slice(0, 13), i]).filter(([h]) => h >= from && h <= to).map(([, i]) => i);
  const pick = (k) => idx.map((i) => om.hourly[k][i]);
  return { idx, times: idx.map((i) => om.hourly.time[i]), p: pick("precipitation_probability"), low: pick("cloud_cover_low"),
    mid: pick("cloud_cover_mid"), high: pick("cloud_cover_high"), gust: pick("wind_gusts_10m"),
    feels: pick("apparent_temperature"), vis: pick("visibility"), code: pick("weather_code") };
}

const lin = (x, good, bad, pts) => (x <= good ? pts : x >= bad ? 0 : (pts * (bad - x)) / (bad - good));
const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;
export const STORM = new Set([95, 96, 97, 99]);

// The shoot-day score from .claude/skills/shoot-day-scoring (visibility arrives in METERS).
export function score(w, { beach = false } = {}) {
  const p = Math.max(...w.p), g = Math.max(...w.gust), low = mean(w.low), midHigh = (mean(w.mid) + mean(w.high)) / 2;
  const feels = mean(w.feels), visKm = mean(w.vis) / 1000;
  const parts = {
    rain: lin(p, 20, 70, 35),
    light: Math.min(25, Math.max(0, 25 - 0.25 * Math.max(0, low - 40)) + (midHigh >= 20 && midHigh <= 70 && low <= 40 ? 5 : 0)),
    wind: lin(g, 12, beach ? 25 : 30, 20),
    heat: lin(feels, 88, 100, 10),
    haze: visKm >= 10 ? 10 : visKm <= 2 ? 0 : (10 * (visKm - 2)) / 8,
  };
  let value = Math.round(Object.values(parts).reduce((s, v) => s + v, 0));
  const reasons = [];
  if (35 - parts.rain > 3) reasons.push([35 - parts.rain, `${p}% chance of rain in your window`]);
  if (25 - parts.light > 3) reasons.push([25 - parts.light, "Low clouds may hide the sunset glow"]);
  if (20 - parts.wind > 3) reasons.push([20 - parts.wind, `Gusts up to ${Math.round(g)} mph, so hair and dresses may blow`]);
  if (10 - parts.heat > 3) reasons.push([10 - parts.heat, `Feels like ${Math.round(feels)}°F`]);
  if (10 - parts.haze > 3) reasons.push([10 - parts.haze, "Hazy, softer skies"]);
  if (w.code.some((c) => STORM.has(c))) { value = Math.min(value, 30); reasons.unshift([99, "Thunderstorms forecast"]); }
  value = Math.max(0, Math.min(100, value));
  const label = value >= 80 ? "Great" : value >= 60 ? "Good" : value >= 40 ? "Fair" : "Poor";
  return { value, label, parts, reasons: reasons.sort((a, b) => b[0] - a[0]).map(([, r]) => r) };
}

function main() {
  const om = JSON.parse(readFileSync(new URL("./fixtures/open-meteo-miami-beach-2026-11-30.json", import.meta.url)));
  const loc = PRESETS["miami-beach"];
  // Check the API really gave us what the docs promise.
  assert.equal(om.timezone, "America/New_York");
  assert.equal(om.hourly_units.visibility, "m");
  assert.equal(om.hourly_units.wind_gusts_10m, "mp/h");

  for (const date of om.daily.time) {
    const win = eveningWindow(date, loc);
    // Cross-check SunCalc against Open-Meteo's sunset (minute precision): must agree within 2 minutes.
    const omSunset = om.daily.sunset[om.daily.time.indexOf(date)];
    const sc = localIso(win.sunset).slice(11), oc = omSunset.slice(11);
    const toMin = (s) => +s.slice(0, 2) * 60 + +s.slice(3, 5);
    assert.ok(Math.abs(toMin(sc) - toMin(oc)) <= 2, `sunset mismatch ${sc} vs ${oc}`);

    const w = hoursInWindow(om, win);
    const s = score(w, loc);
    console.log(`\n${date} · ${loc.name}`);
    console.log(`  Golden hour ${hhmm(win.start)}–${hhmm(win.end)} (sunset ${hhmm(win.sunset)}, Open-Meteo says ${oc}). Arrive by ${hhmm(win.arriveBy)}.`);
    console.log(`  Sun sets toward ${win.azimuth}° (west-southwest): this beach faces east, so the sun is behind the land at sunset.`);
    console.log(`  Hours used: ${w.times.map((t) => t.slice(11)).join(", ")}`);
    console.log(`  Score ${s.value}/100 · ${s.label}${s.reasons.length ? " · " + s.reasons.join("; ") : " · Clear, calm and comfortable"}`);
    console.log(`  Weather data by Open-Meteo.com (CC BY 4.0)`);
  }
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) main();
