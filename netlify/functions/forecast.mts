// GET /api/forecast?location=<preset-id>&date=YYYY-MM-DD   (contract C-3)
// The browser never calls Open-Meteo: this function does, with coordinates from the server-side preset table.
// Weather data by Open-Meteo.com (CC BY 4.0). OPEN_METEO_API_KEY is optional and is read only in this file.
import type { Config } from "@netlify/functions";
import {
  FORECAST_LAST_OFFSET_DAYS,
  MAX_PLAN_OFFSET_DAYS,
  confidenceForLead,
  daysBetween,
  eveningWindow,
  isValidYmd,
  scoringHours,
  sunSummary,
  sunTimes,
  todayInFlorida,
} from "../../src/lib/golden-hour.ts";
import { getLocation } from "../../src/lib/locations.ts";
import { score } from "../../src/lib/score.ts";
import { fetchDay, toScoreSamples } from "./_lib/open-meteo.ts";

const CACHE_OK = "public, max-age=900";

/** CC BY 4.0 attribution plus the commercial-use flag (true only when a paid-plan key is configured). */
function attribution(commercialPlan: boolean) {
  return {
    text: "Weather data by Open-Meteo.com",
    url: "https://open-meteo.com/",
    license: "CC BY 4.0",
    licenseUrl: "https://creativecommons.org/licenses/by/4.0/",
    commercialPlan,
  };
}

function json(status: number, body: unknown, cacheControl: string): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": cacheControl },
  });
}

function fail(status: number, code: string, message: string, extra: Record<string, unknown> = {}): Response {
  return json(status, { error: { code, message }, ...extra }, "no-store");
}

export default async (req: Request): Promise<Response> => {
  if (req.method !== "GET" && req.method !== "HEAD") return fail(405, "method_not_allowed", "Use GET.");

  const params = new URL(req.url).searchParams;
  const location = getLocation(params.get("location"));
  if (!location) return fail(400, "invalid_location", "Unknown location.");

  const date = params.get("date") ?? "";
  if (!isValidYmd(date)) return fail(400, "invalid_date", "Use a date like 2026-12-05.");

  const today = todayInFlorida(new Date());
  const lead = daysBetween(today, date);
  if (lead < 0) return fail(400, "date_in_past", "Pick today or a later date.");
  if (lead > MAX_PLAN_OFFSET_DAYS) return fail(400, "date_too_far", "That date is too far ahead.");

  const apiKey = process.env.OPEN_METEO_API_KEY || undefined;
  const credit = attribution(apiKey !== undefined);
  const times = sunTimes(date, location.lat, location.lon);
  const sun = sunSummary(times);
  const confidence = confidenceForLead(lead);

  // Beyond the forecast horizon: sun times only (they work for any date).
  if (lead > FORECAST_LAST_OFFSET_DAYS) {
    return json(200, { location: location.id, date, sun, hourly: [], score: null, confidence, attribution: credit }, CACHE_OK);
  }

  try {
    const rows = await fetchDay(location, date, { apiKey });
    const { from, to } = scoringHours(eveningWindow(times));
    const inWindow = rows.filter((r) => {
      const hour = r.time.slice(0, 13);
      return hour >= from && hour <= to;
    });
    const samples = toScoreSamples(inWindow);
    const result = score(samples, location); // scored from unrounded values
    const hourly = samples.map((h) => ({ ...h, visibilityKm: Math.round(h.visibilityKm * 10) / 10 }));
    return json(
      200,
      {
        location: location.id,
        date,
        sun,
        hourly,
        score: result,
        confidence,
        attribution: credit,
      },
      CACHE_OK,
    );
  } catch (err) {
    // Log the kind of failure only: never the URL (it may hold the key), the upstream body or any client data.
    console.error("forecast upstream failure:", err instanceof Error ? err.name : "unknown");
    return fail(502, "forecast_unavailable", "The forecast is unavailable right now. Golden-hour times are still shown.", { sun });
  }
};

export const config: Config = {
  path: "/api/forecast",
  method: ["GET"],
  rateLimit: { windowLimit: 60, windowSize: 60, aggregateBy: ["ip", "domain"] },
};
