// Worked example 2: the /api/forecast contract, checked against a REAL Open-Meteo response.
// The architect owns the contract; this shows the mapping from upstream fields to our response,
// and validates the shape so browser, function and tests agree. (No dependencies: a tiny shape checker.)
// Run: node knowledge/software-architect/examples/02-forecast-contract-check.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const om = JSON.parse(readFileSync(new URL("../../api-integration-open-meteo/examples/fixtures/open-meteo-miami-beach-2026-11-30.json", import.meta.url)));

// Contract v1 (docs/api.md): GET /api/forecast?location=<preset>&date=YYYY-MM-DD
const CONTRACT = {
  location: "string", date: "date",
  sun: { sunrise: "localtime", sunset: "localtime", goldenStart: "localtime", goldenEnd: "localtime" },
  hourly: [{ time: "localtime", rainChance: "pct", lowCloud: "pct", midCloud: "pct", highCloud: "pct", gustMph: "number", feelsLikeF: "number", visibilityKm: "number", code: "int" }],
  score: { value: "int", label: "label", reasons: ["string"] },
  confidence: "confidence", attribution: "string",
};
const TYPES = {
  string: (v) => typeof v === "string" && v.length > 0, date: (v) => /^\d{4}-\d{2}-\d{2}$/.test(v),
  localtime: (v) => /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v), pct: (v) => Number.isInteger(v) && v >= 0 && v <= 100,
  number: (v) => typeof v === "number" && Number.isFinite(v), int: (v) => Number.isInteger(v),
  label: (v) => ["Great", "Good", "Fair", "Poor"].includes(v), confidence: (v) => ["High", "Medium", "Low"].includes(v),
};
function check(spec, val, path = "$") {
  if (typeof spec === "string") { assert.ok(TYPES[spec](val), `${path}: expected ${spec}, got ${JSON.stringify(val)}`); return; }
  if (Array.isArray(spec)) { assert.ok(Array.isArray(val) && val.length > 0, `${path}: expected non-empty array`); val.forEach((v, i) => check(spec[0], v, `${path}[${i}]`)); return; }
  assert.deepEqual(Object.keys(val).sort(), Object.keys(spec).sort(), `${path}: fields differ (no extra or missing fields)`);
  for (const k of Object.keys(spec)) check(spec[k], val[k], `${path}.${k}`);
}

// Mapping upstream → contract (what forecast.mts does; golden times come from SunCalc in the real code).
const day = "2026-12-02", i0 = om.hourly.time.indexOf(`${day}T16:00`);
const hours = [i0, i0 + 1].map((i) => ({
  time: om.hourly.time[i], rainChance: om.hourly.precipitation_probability[i], lowCloud: om.hourly.cloud_cover_low[i],
  midCloud: om.hourly.cloud_cover_mid[i], highCloud: om.hourly.cloud_cover_high[i], gustMph: om.hourly.wind_gusts_10m[i],
  feelsLikeF: om.hourly.apparent_temperature[i], visibilityKm: om.hourly.visibility[i] / 1000, code: om.hourly.weather_code[i],
}));
const d = om.daily.time.indexOf(day);
const response = {
  location: "miami-beach", date: day,
  sun: { sunrise: om.daily.sunrise[d], sunset: om.daily.sunset[d], goldenStart: `${day}T16:56`, goldenEnd: `${day}T17:45` },
  hourly: hours, score: { value: 95, label: "Great", reasons: ["Gusts up to 15 mph, so hair and dresses may blow"] },
  confidence: "High", attribution: "Weather data by Open-Meteo.com",
};
check(CONTRACT, response);
console.log("Contract OK for", day, JSON.stringify(response.hourly[0]));
assert.equal(om.hourly_units.visibility, "m", "upstream unit is meters → contract uses km");

// A breaking change is caught: renaming a field without bumping the contract.
const broken = structuredClone(response); broken.hourly[0].gust = broken.hourly[0].gustMph; delete broken.hourly[0].gustMph;
assert.throws(() => check(CONTRACT, broken), /fields differ/);
console.log("Renamed field detected → contract change must update browser, function and tests together.");
