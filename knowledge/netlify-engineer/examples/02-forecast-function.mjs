// Worked example 2: a modern Netlify Function (export default + export const config), run locally
// with a real Request and a mocked fetch. Note: netlify.toml / _headers custom headers do NOT apply
// to function responses (Netlify docs), so the function sets its own headers.
// Run: node knowledge/netlify-engineer/examples/02-forecast-function.mjs
import assert from "node:assert/strict";

const PRESETS = { "miami-beach": { lat: 25.7681, lon: -80.134 }, "key-biscayne": { lat: 25.691, lon: -80.163 } };
const SECURITY = { "X-Content-Type-Options": "nosniff", "Referrer-Policy": "strict-origin-when-cross-origin" };
const json = (body, status, extra = {}) => Response.json(body, { status, headers: { ...SECURITY, ...extra } });

const handler = async (req /*: Request */, context /*: Context */) => {
  const url = new URL(req.url);
  const loc = PRESETS[url.searchParams.get("location") ?? ""];
  const date = url.searchParams.get("date") ?? "";
  if (!loc || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return json({ error: { code: "bad_request", message: "Unknown location or date" } }, 400);
  const om = new URL("https://api.open-meteo.com/v1/forecast");
  om.search = new URLSearchParams({ latitude: loc.lat, longitude: loc.lon, timezone: "America/New_York",
    start_date: date, end_date: date, daily: "sunrise,sunset", wind_speed_unit: "mph", temperature_unit: "fahrenheit" });
  const key = process.env.OPEN_METEO_API_KEY;   // only if a commercial plan is bought; never sent to the browser
  if (key) om.searchParams.set("apikey", key);
  try {
    const res = await fetch(om, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) throw new Error(`upstream ${res.status}`);
    const data = await res.json();
    return json({ location: url.searchParams.get("location"), date, sunrise: data.daily.sunrise[0], sunset: data.daily.sunset[0],
      attribution: "Weather data by Open-Meteo.com" }, 200, { "Cache-Control": "public, max-age=900" });
  } catch {
    return json({ error: { code: "forecast_unavailable", message: "Weather is unavailable right now" } }, 502); // never echo upstream bodies
  }
};
export default handler;

export const config /*: Config */ = {
  path: "/api/forecast",
  method: ["GET"],
  rateLimit: { windowLimit: 60, windowSize: 60, aggregateBy: ["ip", "domain"] }, // windowSize max 180 s
};

// ---- local run with a mocked upstream ----
const realFetch = globalThis.fetch;
let seen;
globalThis.fetch = async (u) => { seen = String(u); return Response.json({ daily: { sunrise: ["2026-12-21T07:04"], sunset: ["2026-12-21T17:35"] } }); };

const ok = await handler(new Request("https://site.example/api/forecast?location=miami-beach&date=2026-12-21"), {});
const body = await ok.json();
console.log(ok.status, ok.headers.get("cache-control"), body);
assert.equal(ok.status, 200);
assert.equal(ok.headers.get("x-content-type-options"), "nosniff");
assert.match(seen, /timezone=America%2FNew_York/);
assert.ok(!seen.includes("apikey"), "no key configured → none sent");

const bad = await handler(new Request("https://site.example/api/forecast?location=atlantis&date=2026-12-21"), {});
assert.equal(bad.status, 400);

globalThis.fetch = async () => new Response("upstream secret stack trace", { status: 500 });
const down = await handler(new Request("https://site.example/api/forecast?location=key-biscayne&date=2026-12-21"), {});
const downBody = await down.text();
console.log(down.status, downBody);
assert.equal(down.status, 502);
assert.ok(!downBody.includes("stack trace"));
globalThis.fetch = realFetch;
assert.equal(config.rateLimit.windowSize <= 180, true);
console.log("Function contract verified (200 with cache + security headers, 400 on bad input, 502 without leaking upstream).");
