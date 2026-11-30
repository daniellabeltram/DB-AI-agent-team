// Worked example 2: "Is this a weather reschedule?" (D-007: the deposit moves free when bad weather
// cancels an OUTDOOR shoot; Daniella decides, the app shows the evidence.)
// Proposed guideline (owner to confirm): thunderstorm code 95/96/97/99, OR max rain chance >= 60%,
// OR score < 40 in the session window.
// Run: node knowledge/api-integration-open-meteo/examples/02-weather-reschedule-check.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PRESETS, eveningWindow, hoursInWindow, score, STORM } from "./01-best-light-and-weather.mjs";

export function weatherMove(w, s, { outdoor }) {
  if (!outdoor) return { available: false, why: ["Indoor session: weather moves apply to outdoor shoots"] };
  const why = [];
  const codes = [...new Set(w.code.filter((c) => STORM.has(c)))];
  if (codes.length) why.push(`Thunderstorm code ${codes.join("/")} in the session window`);
  if (Math.max(...w.p) >= 60) why.push(`Rain chance up to ${Math.max(...w.p)}%`);
  if (s.value < 40) why.push(`Shoot-day score ${s.value}/100 (${s.label})`);
  return { available: why.length > 0, why };
}

const real = JSON.parse(readFileSync(new URL("./fixtures/open-meteo-miami-beach-2026-11-30.json", import.meta.url)));
const loc = PRESETS["miami-beach"];

// Case A: the real forecast for 2026-12-01 evening (overcast, light drizzle earlier in the day).
const winA = eveningWindow("2026-12-01", loc);
const wA = hoursInWindow(real, winA);
const sA = score(wA, loc);
const a = weatherMove(wA, sA, { outdoor: true });
console.log("A · 2026-12-01 evening, real data:", sA.value, sA.label, "→", a.available ? "WEATHER MOVE AVAILABLE" : "no weather move", a.why);
assert.equal(a.available, false); // drizzle at 14-15h is outside the 16-17h window; the window itself is fine

// Case B: same day, but a storm rolls into the window (we copy the real data and change two hours).
const stormy = structuredClone(real);
for (const t of ["2026-12-01T16:00", "2026-12-01T17:00"]) {
  const i = stormy.hourly.time.indexOf(t);
  stormy.hourly.weather_code[i] = 95;
  stormy.hourly.precipitation_probability[i] = 70;
  stormy.hourly.wind_gusts_10m[i] = 31;
}
const wB = hoursInWindow(stormy, winA);
const sB = score(wB, loc);
const b = weatherMove(wB, sB, { outdoor: true });
console.log("B · same evening with a thunderstorm:", sB.value, sB.label, "→", b.available ? "WEATHER MOVE AVAILABLE" : "no weather move", b.why);
assert.equal(b.available, true);
assert.ok(sB.value <= 30, "storm cap");

// Case C: the same storm, but the session is an indoor event.
const c = weatherMove(wB, sB, { outdoor: false });
console.log("C · indoor event in that storm →", c.available ? "available" : "not available", c.why);
assert.equal(c.available, false);
console.log("\nThe app only shows 'Weather move available' and the reasons. Daniella makes the call; nothing is refunded automatically.");
