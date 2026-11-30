// Open-Meteo client for the forecast function. Server side only: the browser never calls Open-Meteo.
// Docs: https://open-meteo.com/en/docs  (knowledge/api-integration-open-meteo/docs/)
import { z } from "zod";
import { TIME_ZONE } from "../../../src/lib/golden-hour.ts";
import type { Location } from "../../../src/lib/locations.ts";
import type { ScoreSample } from "../../../src/lib/score.ts";

export const FREE_ENDPOINT = "https://api.open-meteo.com/v1/forecast";
/** Paid plans use the customer host plus an `apikey` parameter. */
export const CUSTOMER_ENDPOINT = "https://customer-api.open-meteo.com/v1/forecast";
export const UPSTREAM_TIMEOUT_MS = 5000;

export const HOURLY_VARIABLES = [
  "cloud_cover_low",
  "cloud_cover_mid",
  "cloud_cover_high",
  "precipitation_probability",
  "wind_gusts_10m",
  "visibility",
  "weather_code",
  "apparent_temperature",
] as const;

/** Thrown for every upstream problem. The message is for logs only and never reaches the client. */
export class UpstreamError extends Error {
  override name = "UpstreamError";
}

/** The URL never appears in logs or errors when a key is present. */
export function buildUrl(loc: Pick<Location, "lat" | "lon">, date: string, apiKey?: string): URL {
  const url = new URL(apiKey ? CUSTOMER_ENDPOINT : FREE_ENDPOINT);
  const params: Record<string, string> = {
    latitude: String(loc.lat),
    longitude: String(loc.lon),
    timezone: TIME_ZONE,
    temperature_unit: "fahrenheit",
    wind_speed_unit: "mph",
    precipitation_unit: "inch",
    start_date: date,
    end_date: date,
    hourly: HOURLY_VARIABLES.join(","),
  };
  if (apiKey) params.apikey = apiKey;
  url.search = new URLSearchParams(params).toString();
  return url;
}

const nums = z.array(z.number().nullable());
const ResponseSchema = z.object({
  timezone: z.string(),
  hourly_units: z.object({
    visibility: z.string(),
    wind_gusts_10m: z.string(),
    apparent_temperature: z.string(),
  }),
  hourly: z.object({
    time: z.array(z.string()),
    cloud_cover_low: nums,
    cloud_cover_mid: nums,
    cloud_cover_high: nums,
    precipitation_probability: nums,
    wind_gusts_10m: nums,
    visibility: nums,
    weather_code: nums,
    apparent_temperature: nums,
  }),
});

const FEET_TO_KM = 0.0003048;

/** Open-Meteo returns visibility in meters, or in feet when precipitation_unit=inch is requested. Anything else is an error. */
export function visibilityToKm(value: number, unit: string): number {
  if (unit === "m") return value / 1000;
  if (unit === "ft") return value * FEET_TO_KM;
  throw new UpstreamError(`unknown visibility unit "${unit.slice(0, 16)}"`);
}

/** One hour of upstream data. A field is null when Open-Meteo has no value for that hour. */
export interface HourRow {
  /** Florida-local "YYYY-MM-DDTHH:00" */
  time: string;
  cloudCoverLow: number | null;
  cloudCoverMid: number | null;
  cloudCoverHigh: number | null;
  precipitationProbability: number | null;
  windGust: number | null;
  apparentTemperature: number | null;
  visibilityKm: number | null;
  weatherCode: number | null;
}

/** Validates the response and converts units. Returns every hour of the requested date. */
export function parseResponse(json: unknown, date: string): HourRow[] {
  const parsed = ResponseSchema.safeParse(json);
  if (!parsed.success) throw new UpstreamError("unexpected response shape");
  const { timezone, hourly_units: units, hourly } = parsed.data;
  if (timezone !== TIME_ZONE) throw new UpstreamError("unexpected timezone");
  if (units.wind_gusts_10m !== "mp/h") throw new UpstreamError("unexpected wind unit");
  if (units.apparent_temperature !== "°F") throw new UpstreamError("unexpected temperature unit");
  const visUnit = units.visibility;
  visibilityToKm(0, visUnit); // fail early on an unknown unit, even when no hour is used
  const n = hourly.time.length;
  for (const key of HOURLY_VARIABLES) {
    if (hourly[key].length !== n) throw new UpstreamError("hourly arrays differ in length");
  }
  const rows: HourRow[] = [];
  for (let i = 0; i < n; i++) {
    const time = hourly.time[i] as string;
    if (!time.startsWith(date)) continue;
    const vis = hourly.visibility[i] as number | null;
    rows.push({
      time,
      cloudCoverLow: hourly.cloud_cover_low[i] as number | null,
      cloudCoverMid: hourly.cloud_cover_mid[i] as number | null,
      cloudCoverHigh: hourly.cloud_cover_high[i] as number | null,
      precipitationProbability: hourly.precipitation_probability[i] as number | null,
      windGust: hourly.wind_gusts_10m[i] as number | null,
      apparentTemperature: hourly.apparent_temperature[i] as number | null,
      visibilityKm: vis === null ? null : visibilityToKm(vis, visUnit),
      weatherCode: hourly.weather_code[i] as number | null,
    });
  }
  return rows;
}

/** Rows to score samples. Any missing value inside the window means we can't score honestly, so it is an upstream error. */
export function toScoreSamples(rows: readonly HourRow[]): Array<ScoreSample & { time: string }> {
  if (rows.length === 0) throw new UpstreamError("no hours in the scoring window");
  return rows.map((r) => {
    const { time, ...values } = r;
    for (const v of Object.values(values)) {
      if (v === null) throw new UpstreamError("missing value in the scoring window");
    }
    return { time, ...(values as ScoreSample) };
  });
}

export interface FetchOptions {
  apiKey?: string | undefined;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

async function attempt(url: URL, fetchImpl: typeof fetch, timeoutMs: number): Promise<{ status: number; body: unknown }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(url, { signal: controller.signal, headers: { accept: "application/json" } });
    if (res.status >= 500) return { status: res.status, body: null };
    if (!res.ok) throw new UpstreamError(`upstream status ${res.status}`);
    return { status: res.status, body: await res.json() };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Fetches one day. 5 s timeout per attempt, one retry on a 5xx, a network error or a timeout.
 * A 4xx or an unexpected response shape is not retried.
 */
export async function fetchDay(loc: Pick<Location, "lat" | "lon">, date: string, opts: FetchOptions = {}): Promise<HourRow[]> {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const timeoutMs = opts.timeoutMs ?? UPSTREAM_TIMEOUT_MS;
  const url = buildUrl(loc, date, opts.apiKey);
  let result: { status: number; body: unknown } | undefined;
  for (let tries = 0; tries < 2 && result === undefined; tries++) {
    try {
      const r = await attempt(url, fetchImpl, timeoutMs);
      if (r.status < 500) result = r;
    } catch (err) {
      if (err instanceof UpstreamError || tries === 1) throw err instanceof UpstreamError ? err : new UpstreamError("upstream request failed");
      // network error or timeout on the first try: loop once more
    }
  }
  if (result === undefined) throw new UpstreamError("upstream 5xx after retry");
  return parseResponse(result.body, date);
}
