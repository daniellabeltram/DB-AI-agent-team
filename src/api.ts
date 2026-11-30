// The one typed client for /api/*. Timeouts and friendly failures live here.
import type { ForecastResponse, ForecastSun } from "./lib/contracts";
import type { LocationId } from "./lib/locations";

export const FORECAST_TIMEOUT_MS = 8000;

export type ForecastResult =
  | {
      kind: "ok";
      data: ForecastResponse;
      /** When the service worker served a cached copy: the time it was cached (ms since epoch). Otherwise null. */
      cachedAt: number | null;
    }
  | {
      kind: "error";
      /** Present when the server answered 502 with sun times. */
      sun: ForecastSun | null;
    };

export interface ForecastOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
  fetchFn?: typeof fetch;
}

function isForecast(value: unknown): value is ForecastResponse {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  const sun = v["sun"] as Record<string, unknown> | undefined;
  return (
    typeof v["location"] === "string" &&
    typeof v["date"] === "string" &&
    typeof sun === "object" &&
    sun !== null &&
    typeof sun["goldenStart"] === "string" &&
    typeof sun["goldenEnd"] === "string" &&
    Array.isArray(v["hourly"]) &&
    typeof v["confidence"] === "object"
  );
}

/** GET /api/forecast. Never throws except for an abort by the caller (then it returns kind "error" too). */
export async function getForecast(location: LocationId, date: string, opts: ForecastOptions = {}): Promise<ForecastResult> {
  const fetchFn = opts.fetchFn ?? fetch;
  const timeout = AbortSignal.timeout(opts.timeoutMs ?? FORECAST_TIMEOUT_MS);
  const signal = opts.signal ? AbortSignal.any([opts.signal, timeout]) : timeout;
  try {
    const url = `/api/forecast?${new URLSearchParams({ location, date }).toString()}`;
    const res = await fetchFn(url, { signal, headers: { accept: "application/json" } });
    const body: unknown = await res.json().catch(() => null);
    if (res.ok && isForecast(body)) {
      const stamp = Number(res.headers.get("x-sw-cached-at") ?? 0);
      return { kind: "ok", data: body, cachedAt: stamp > 0 ? stamp : null };
    }
    const sun = typeof body === "object" && body !== null ? (body as { sun?: ForecastSun }).sun : undefined;
    return { kind: "error", sun: sun && typeof sun.goldenStart === "string" ? sun : null };
  } catch {
    return { kind: "error", sun: null };
  }
}
