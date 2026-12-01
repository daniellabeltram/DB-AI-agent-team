// Worked example 2: the /api/forecast contract (C-3 as adopted), checked against a REAL Open-Meteo response.
// The architect owns the contract; this shows the mapping from upstream fields to our response,
// and validates the shape so browser, function and tests agree. (No dependencies: a tiny shape checker.)
// Source of truth for the shape: netlify/functions/forecast.mts and src/lib/contracts.ts (ForecastResponse,
// ForecastErrorBody), with the sun, score and confidence types in src/lib/{golden-hour,score}.ts.
// Run: node knowledge/software-architect/examples/02-forecast-contract-check.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const om = JSON.parse(readFileSync(new URL("../../api-integration-open-meteo/examples/fixtures/open-meteo-miami-beach-2026-11-30.json", import.meta.url)));

// Contract C-3 (docs/api.md §3): GET /api/forecast?location=<preset>&date=YYYY-MM-DD, lead 0..15 days.
const CONTRACT = {
  location: "locationId", date: "date",
  sun: { sunrise: "localtime", sunset: "localtime", goldenStart: "localtime", goldenEnd: "localtime", blueEnd: "localtime", azimuthSunset: "degrees" },
  hourly: [{
    time: "localtime", cloudCoverLow: "pct", cloudCoverMid: "pct", cloudCoverHigh: "pct", precipitationProbability: "pct",
    windGust: "number", apparentTemperature: "number", visibilityKm: "number", weatherCode: "int",
  }],
  score: { value: "int", label: "label", reasons: ["string"] },
  confidence: { level: "level", note: "string" },
  attribution: { text: "string", url: "https", license: "license", licenseUrl: "https", commercialPlan: "boolean" },
};
const LOCATIONS = ["miami-beach", "key-biscayne", "coral-gables", "fort-lauderdale-beach", "delray-beach", "west-palm-beach"]; // C-5
const TYPES = {
  string: (v) => typeof v === "string" && v.length > 0, date: (v) => /^\d{4}-\d{2}-\d{2}$/.test(v),
  localtime: (v) => /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v), pct: (v) => Number.isInteger(v) && v >= 0 && v <= 100,
  number: (v) => typeof v === "number" && Number.isFinite(v), int: (v) => Number.isInteger(v),
  degrees: (v) => typeof v === "number" && v >= 0 && v <= 360, boolean: (v) => typeof v === "boolean",
  https: (v) => typeof v === "string" && v.startsWith("https://"), license: (v) => v === "CC BY 4.0",
  locationId: (v) => LOCATIONS.includes(v), emptyList: (v) => Array.isArray(v) && v.length === 0, null: (v) => v === null,
  label: (v) => ["Great", "Good", "Fair", "Poor"].includes(v),
  level: (v) => ["high", "medium", "low", "none"].includes(v), // lower case, as built (ConfidenceLevel)
};
function check(spec, val, path = "$") {
  if (typeof spec === "string") { assert.ok(TYPES[spec](val), `${path}: expected ${spec}, got ${JSON.stringify(val)}`); return; }
  if (Array.isArray(spec)) { assert.ok(Array.isArray(val) && val.length > 0, `${path}: expected non-empty array`); val.forEach((v, i) => check(spec[0], v, `${path}[${i}]`)); return; }
  assert.deepEqual(Object.keys(val).sort(), Object.keys(spec).sort(), `${path}: fields differ (no extra or missing fields)`);
  for (const k of Object.keys(spec)) check(spec[k], val[k], `${path}.${k}`);
}

// Visibility: meters by default, FEET when precipitation_unit=inch (which forecast.mts requests).
// Read hourly_units.visibility; an unknown unit is a 502 (netlify/functions/_lib/open-meteo.ts visibilityToKm).
const FEET_TO_KM = 0.0003048;
export function visibilityToKm(value, unit) {
  if (unit === "m") return value / 1000;
  if (unit === "ft") return value * FEET_TO_KM;
  throw new Error(`unknown visibility unit "${unit}"`);
}

// Mapping upstream → contract (what forecast.mts does; golden times come from SunCalc in the real code).
const day = "2026-12-02", i0 = om.hourly.time.indexOf(`${day}T16:00`);
const visUnit = om.hourly_units.visibility;
const hours = [i0, i0 + 1].map((i) => ({
  time: om.hourly.time[i], cloudCoverLow: om.hourly.cloud_cover_low[i], cloudCoverMid: om.hourly.cloud_cover_mid[i],
  cloudCoverHigh: om.hourly.cloud_cover_high[i], precipitationProbability: om.hourly.precipitation_probability[i],
  windGust: om.hourly.wind_gusts_10m[i], apparentTemperature: om.hourly.apparent_temperature[i],
  visibilityKm: Math.round(visibilityToKm(om.hourly.visibility[i], visUnit) * 10) / 10, // rounded to 0.1 km in the response
  weatherCode: om.hourly.weather_code[i],
}));
const d = om.daily.time.indexOf(day);
const response = {
  location: "miami-beach", date: day,
  sun: { sunrise: om.daily.sunrise[d], sunset: om.daily.sunset[d], goldenStart: `${day}T16:56`, goldenEnd: `${day}T17:45`,
    blueEnd: `${day}T18:24`, azimuthSunset: 245.6 },
  hourly: hours, score: { value: 95, label: "Great", reasons: ["Gusts up to 15 mph, so hair and dresses may blow"] },
  confidence: { level: "high", note: "Short-range forecast" },
  attribution: { text: "Weather data by Open-Meteo.com", url: "https://open-meteo.com/", license: "CC BY 4.0",
    licenseUrl: "https://open-meteo.com/en/licence", commercialPlan: false },
};
check(CONTRACT, response);
console.log("Contract OK for", day, JSON.stringify(response.hourly[0]));
assert.ok(["m", "ft"].includes(visUnit), "upstream visibility unit is meters (default) or feet (precipitation_unit=inch)");
assert.equal(visibilityToKm(10000, "m"), 10);
assert.ok(Math.abs(visibilityToKm(32808, "ft") - 10) < 0.01);
assert.throws(() => visibilityToKm(1, "mi"), /unknown visibility unit/);

// Lead 16 days or more (up to 731): sun times only. hourly [], score null, confidence none; still 200.
const far = { ...response, hourly: [], score: null, confidence: { level: "none", note: "Forecast opens 16 days before" } };
check({ ...CONTRACT, hourly: "emptyList", score: "null" }, far, "$far");
// Errors are { error: { code, message } }; a 502 forecast_unavailable also carries `sun`. Codes: invalid_location,
// invalid_date, date_in_past, date_too_far, method_not_allowed, forecast_unavailable.
const unavailable = { error: { code: "forecast_unavailable", message: "The forecast is unavailable right now." }, sun: response.sun };
check({ error: { code: "string", message: "string" }, sun: CONTRACT.sun }, unavailable, "$error");

// A breaking change is caught: renaming a field without bumping the contract.
const broken = structuredClone(response); broken.hourly[0].gust = broken.hourly[0].windGust; delete broken.hourly[0].windGust;
assert.throws(() => check(CONTRACT, broken), /fields differ/);
console.log("Renamed field detected → contract change must update browser, function and tests together.");
