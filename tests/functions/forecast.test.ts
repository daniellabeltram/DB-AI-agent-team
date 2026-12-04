// Function tests for GET /api/forecast. Open-Meteo is always mocked with recorded fixtures: no live network.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import handler, { config } from "../../netlify/functions/forecast.mts";
import { CUSTOMER_ENDPOINT, FREE_ENDPOINT, buildUrl, parseResponse, toScoreSamples, visibilityToKm } from "../../netlify/functions/_lib/open-meteo.ts";
import miami from "../fixtures/open-meteo-miami-beach-2026-11-30.json";
import westPalm from "../fixtures/open-meteo-west-palm-beach-2026-12-05.json";

// The test reads many fields of the JSON body; a loosely typed json() keeps the assertions readable.
declare global {
  interface Response {
    json(): Promise<any>;
  }
}

const clone = <T,>(x: T): T => structuredClone(x);
const NOW_MIAMI = "2026-11-30T15:00:00Z"; // 10:00 AM EST on 2026-11-30
const NOW_WPB = "2026-12-01T15:00:00Z";
const minutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

const call = (qs: string, init?: RequestInit) => handler(new Request(`https://example.test/api/forecast${qs}`, init));
const okJson = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(NOW_MIAMI) });
  fetchMock = vi.fn(async () => okJson(clone(miami)));
  vi.stubGlobal("fetch", fetchMock);
  delete process.env.OPEN_METEO_API_KEY;
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  delete process.env.OPEN_METEO_API_KEY;
});

describe("route config", () => {
  it("is the modern syntax: GET /api/forecast with a rate limit", () => {
    expect(config.path).toBe("/api/forecast");
    expect(config.method).toEqual(["GET"]);
    expect(config.rateLimit).toMatchObject({ windowLimit: 60, windowSize: 60 });
  });
});

describe("happy path (Boynton Beach, 2026-12-01; recorded Miami Beach fixture)", () => {
  it("returns the C-3 contract with a score and a 15 minute cache", async () => {
    const res = await call("?location=boynton-beach&date=2026-12-01");
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("public, max-age=900");
    expect(res.headers.get("content-type")).toContain("application/json");
    const body = await res.json();
    expect(Object.keys(body).sort()).toEqual(["attribution", "confidence", "date", "hourly", "location", "score", "sun"]);
    expect(body.location).toBe("boynton-beach");
    expect(body.date).toBe("2026-12-01");
    expect(Object.keys(body.sun).sort()).toEqual(["azimuthSunset", "blueEnd", "goldenEnd", "goldenStart", "sunrise", "sunset"]);
    expect(body.sun.goldenStart).toMatch(/^2026-12-01T16:\d{2}$/);
    expect(body.sun.goldenEnd).toMatch(/^2026-12-01T17:\d{2}$/);
    expect(body.sun.azimuthSunset).toBeGreaterThan(240);
    expect(body.sun.azimuthSunset).toBeLessThan(250);
    expect(body.confidence).toEqual({ level: "high", note: "Short-range forecast" });
    expect(body.attribution).toMatchObject({ text: "Weather data by Open-Meteo.com", license: "CC BY 4.0", commercialPlan: false });
    expect(body.attribution.url).toBe("https://open-meteo.com/");
    expect(body.score.value).toBeGreaterThanOrEqual(0);
    expect(["Great", "Good", "Fair", "Poor"]).toContain(body.score.label);
    expect(body.score.reasons.length).toBeGreaterThan(0);
    // Only the hours that overlap 30 min before golden start .. golden end.
    expect(body.hourly.map((h: { time: string }) => h.time)).toEqual(["2026-12-01T16:00", "2026-12-01T17:00"]);
    expect(Object.keys(body.hourly[0]).sort()).toEqual([
      "apparentTemperature", "cloudCoverHigh", "cloudCoverLow", "cloudCoverMid", "precipitationProbability",
      "time", "visibilityKm", "weatherCode", "windGust",
    ]);
  });

  it("matches the recorded Dec 1 forecast: 100% low cloud scores 85 Great (no overcast cap in v1)", async () => {
    const body = await (await call("?location=boynton-beach&date=2026-12-01")).json();
    expect(body.hourly.every((h: { cloudCoverLow: number }) => h.cloudCoverLow === 100)).toBe(true);
    expect(body.score).toMatchObject({ value: 85, label: "Great" });
    expect(body.score.reasons).toContain("Low clouds may hide the sunset glow");
  });

  it("sun sunset agrees with the recorded Open-Meteo sunset within 2 minutes", async () => {
    for (const [i, date] of miami.daily.time.entries()) {
      const body = await (await call(`?location=boynton-beach&date=${date}`)).json();
      const om = (miami.daily.sunset[i] as string).slice(11);
      expect(Math.abs(minutes(body.sun.sunset.slice(11)) - minutes(om))).toBeLessThanOrEqual(2);
    }
  });

  it("asks Open-Meteo for one day, local time and US units, using server-side coordinates", async () => {
    await call("?location=boynton-beach&date=2026-12-01&lat=1&lon=2");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const url = new URL(String(fetchMock.mock.calls[0]?.[0]));
    expect(url.origin + url.pathname).toBe(FREE_ENDPOINT);
    const q = url.searchParams;
    expect(q.get("latitude")).toBe("26.528");
    expect(q.get("longitude")).toBe("-80.06");
    expect(q.get("timezone")).toBe("America/New_York");
    expect(q.get("temperature_unit")).toBe("fahrenheit");
    expect(q.get("wind_speed_unit")).toBe("mph");
    expect(q.get("precipitation_unit")).toBe("inch");
    expect(q.get("start_date")).toBe("2026-12-01");
    expect(q.get("end_date")).toBe("2026-12-01");
    expect(q.has("apikey")).toBe(false);
    for (const v of ["cloud_cover_low", "cloud_cover_mid", "cloud_cover_high", "precipitation_probability", "wind_gusts_10m", "visibility", "weather_code", "apparent_temperature"]) {
      expect(q.get("hourly")?.split(",")).toContain(v);
    }
  });
});

describe("visibility units", () => {
  it("converts feet to km when Open-Meteo answers in ft (West Palm Beach fixture, precipitation_unit=inch)", async () => {
    vi.setSystemTime(new Date(NOW_WPB));
    fetchMock.mockImplementation(async () => okJson(clone(westPalm)));
    expect(westPalm.hourly_units.visibility).toBe("ft");
    const res = await call("?location=west-palm-beach&date=2026-12-05");
    expect(res.status).toBe(200);
    const body = await res.json();
    const hours = body.hourly as Array<{ time: string; visibilityKm: number }>;
    expect(hours.length).toBeGreaterThanOrEqual(2);
    for (const h of hours) {
      const i = westPalm.hourly.time.indexOf(h.time);
      const ft = westPalm.hourly.visibility[i] as number;
      expect(h.visibilityKm).toBeCloseTo(ft * 0.0003048, 1);
      expect(h.visibilityKm).toBeLessThan(40); // an unconverted feet value would be in the tens of thousands
    }
    expect(body.confidence.level).toBe("medium");
  });

  it("converts meters to km (Miami Beach fixture)", async () => {
    const body = await (await call("?location=boynton-beach&date=2026-12-01")).json();
    const i = miami.hourly.time.indexOf("2026-12-01T16:00");
    expect(body.hourly[0].visibilityKm).toBeCloseTo((miami.hourly.visibility[i] as number) / 1000, 1);
  });

  it("an unknown visibility unit is a 502, never a guess", async () => {
    const odd = clone(miami);
    (odd.hourly_units as Record<string, string>).visibility = "mi";
    fetchMock.mockImplementation(async () => okJson(odd));
    vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await call("?location=boynton-beach&date=2026-12-01");
    expect(res.status).toBe(502);
    expect((await res.json()).error.code).toBe("forecast_unavailable");
  });

  it("unit helper", () => {
    expect(visibilityToKm(24140, "m")).toBeCloseTo(24.14);
    expect(visibilityToKm(10000, "ft")).toBeCloseTo(3.048);
    expect(() => visibilityToKm(1, "km")).toThrow(/unknown visibility unit/);
  });
});

describe("input validation (400, no upstream call)", () => {
  const bad: Array<[string, string, string]> = [
    ["missing location", "?date=2026-12-01", "invalid_location"],
    ["unknown location", "?location=orlando&date=2026-12-01", "invalid_location"],
    ["prototype key", "?location=__proto__&date=2026-12-01", "invalid_location"],
    ["empty location", "?location=&date=2026-12-01", "invalid_location"],
    ["raw coordinates are not accepted as a location", "?location=25.7,-80.1&date=2026-12-01", "invalid_location"],
    ["missing date", "?location=boynton-beach", "invalid_date"],
    ["wrong format", "?location=boynton-beach&date=12/01/2026", "invalid_date"],
    ["not a calendar day", "?location=boynton-beach&date=2026-02-30", "invalid_date"],
    ["datetime", "?location=boynton-beach&date=2026-12-01T10:00", "invalid_date"],
    ["yesterday", "?location=boynton-beach&date=2026-11-29", "date_in_past"],
    ["far past", "?location=boynton-beach&date=2020-01-01", "date_in_past"],
    ["two years out", "?location=boynton-beach&date=2028-12-05", "date_too_far"],
  ];
  it.each(bad)("%s", async (_name, qs, code) => {
    const res = await call(qs);
    expect(res.status).toBe(400);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = await res.json();
    expect(body.error.code).toBe(code);
    expect(typeof body.error.message).toBe("string");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects methods other than GET", async () => {
    for (const method of ["POST", "PUT", "DELETE"]) {
      const res = await call("?location=boynton-beach&date=2026-12-01", { method });
      expect(res.status).toBe(405);
      expect((await res.json()).error.code).toBe("method_not_allowed");
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("uses Florida's today, not UTC's: just after 7 PM EST on Nov 30 it is already Dec 1 in UTC", async () => {
    vi.setSystemTime(new Date("2026-12-01T03:00:00Z")); // 10 PM EST, Nov 30
    expect((await call("?location=boynton-beach&date=2026-11-30")).status).toBe(200);
    vi.setSystemTime(new Date("2026-12-01T05:00:00Z")); // midnight EST, Dec 1
    expect((await call("?location=boynton-beach&date=2026-11-30")).status).toBe(400);
  });

  it("accepts HEAD", async () => {
    expect((await call("?location=boynton-beach&date=2026-12-01", { method: "HEAD" })).status).toBe(200);
  });
});

describe("forecast horizon (today .. today + 15)", () => {
  it("today + 15 gets a forecast with Low confidence", async () => {
    const day = clone(miami);
    // Re-label the recorded hours as 2026-12-15 to simulate the last forecast day.
    day.hourly.time = day.hourly.time.map((t) => t.replace(/^2026-12-01/, "2026-12-15"));
    fetchMock.mockImplementation(async () => okJson(day));
    const body = await (await call("?location=boynton-beach&date=2026-12-15")).json();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(body.confidence.level).toBe("low");
    expect(body.score).not.toBeNull();
    expect(body.hourly).toHaveLength(2);
  });

  it("today + 16 and later return sun times only, with no upstream call", async () => {
    for (const date of ["2026-12-16", "2027-06-21", "2028-11-30"]) { // 731 days is the last accepted lead
      const res = await call(`?location=wellington&date=${date}`);
      expect(res.status).toBe(200);
      expect(res.headers.get("cache-control")).toBe("public, max-age=900");
      const body = await res.json();
      expect(body.score).toBeNull();
      expect(body.hourly).toEqual([]);
      expect(body.confidence).toEqual({ level: "none", note: "Forecast opens 16 days before" });
      expect(body.sun.goldenStart.startsWith(date)).toBe(true);
      expect(body.attribution.text).toBe("Weather data by Open-Meteo.com");
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("confidence steps with lead time", async () => {
    const levels: Record<string, string> = {};
    const doc = (date: string) => {
      const d = clone(miami);
      d.hourly.time = d.hourly.time.map((t) => t.replace(/^2026-12-01/, date));
      return d;
    };
    for (const [date, expected] of [["2026-11-30", "high"], ["2026-12-03", "high"], ["2026-12-04", "medium"], ["2026-12-07", "medium"], ["2026-12-08", "low"]] as const) {
      fetchMock.mockImplementation(async () => okJson(doc(date)));
      levels[date] = (await (await call(`?location=boynton-beach&date=${date}`)).json()).confidence.level;
      expect(levels[date]).toBe(expected);
    }
  });
});

describe("upstream failures", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("two 500s: one retry, then 502 with the sun times and no cache", async () => {
    fetchMock.mockImplementation(async () => new Response("boom <secret upstream body>", { status: 500 }));
    const res = await call("?location=boynton-beach&date=2026-12-01");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(res.status).toBe(502);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const text = await res.text();
    expect(text).not.toContain("secret upstream body");
    const body = JSON.parse(text);
    expect(body.error.code).toBe("forecast_unavailable");
    expect(typeof body.error.message).toBe("string");
    expect(body.sun.goldenStart).toMatch(/^2026-12-01T16:/);
    expect(body.sun.azimuthSunset).toBeGreaterThan(200);
  });

  it("a 503 then a 200 succeeds after exactly one retry", async () => {
    fetchMock.mockResolvedValueOnce(new Response("", { status: 503 })).mockImplementation(async () => okJson(clone(miami)));
    const res = await call("?location=boynton-beach&date=2026-12-01");
    expect(res.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("a network error then a 200 succeeds after one retry", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("fetch failed")).mockImplementation(async () => okJson(clone(miami)));
    expect((await call("?location=boynton-beach&date=2026-12-01")).status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("two network errors give 502", async () => {
    fetchMock.mockRejectedValue(new TypeError("fetch failed"));
    expect((await call("?location=boynton-beach&date=2026-12-01")).status).toBe(502);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("a 4xx is not retried", async () => {
    fetchMock.mockImplementation(async () => new Response("{}", { status: 400 }));
    const res = await call("?location=boynton-beach&date=2026-12-01");
    expect(res.status).toBe(502);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("a 5 second timeout per attempt, then one retry, then 502", async () => {
    vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"], now: new Date(NOW_MIAMI) });
    const signals: AbortSignal[] = [];
    fetchMock.mockImplementation(
      (_url: unknown, init: RequestInit) =>
        new Promise((_resolve, reject) => {
          signals.push(init.signal as AbortSignal);
          (init.signal as AbortSignal).addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
        }),
    );
    const pending = call("?location=boynton-beach&date=2026-12-01");
    await vi.advanceTimersByTimeAsync(4999);
    expect(signals).toHaveLength(1);
    expect(signals[0]?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(signals[0]?.aborted).toBe(true);
    await vi.advanceTimersByTimeAsync(5000);
    const res = await pending;
    expect(signals).toHaveLength(2);
    expect(res.status).toBe(502);
  });

  it("a body that is not JSON gives 502", async () => {
    fetchMock.mockImplementation(async () => new Response("<html>", { status: 200 }));
    expect((await call("?location=boynton-beach&date=2026-12-01")).status).toBe(502);
  });

  it("a response of the wrong shape gives 502", async () => {
    fetchMock.mockImplementation(async () => okJson({ hello: "world" }));
    expect((await call("?location=boynton-beach&date=2026-12-01")).status).toBe(502);
  });

  it("each broken response is rejected", () => {
    const doc = () => clone(miami) as any;
    const date = "2026-12-01";
    expect(parseResponse(doc(), date)).toHaveLength(24);
    let d = doc(); d.timezone = "GMT"; expect(() => parseResponse(d, date)).toThrow(/timezone/);
    d = doc(); d.hourly_units.wind_gusts_10m = "km/h"; expect(() => parseResponse(d, date)).toThrow(/wind unit/);
    d = doc(); d.hourly_units.apparent_temperature = "°C"; expect(() => parseResponse(d, date)).toThrow(/temperature unit/);
    d = doc(); d.hourly.cloud_cover_low.pop(); expect(() => parseResponse(d, date)).toThrow(/length/);
    d = doc(); delete d.hourly.weather_code; expect(() => parseResponse(d, date)).toThrow(/shape/);
    expect(parseResponse(doc(), "2030-01-01")).toEqual([]);
  });

  it("a missing value inside the scoring window gives 502 (we never score on a guess)", async () => {
    const holey = clone(miami) as any;
    holey.hourly.precipitation_probability[holey.hourly.time.indexOf("2026-12-01T17:00")] = null;
    fetchMock.mockImplementation(async () => okJson(holey));
    expect((await call("?location=boynton-beach&date=2026-12-01")).status).toBe(502);
  });

  it("a missing value outside the scoring window is fine", async () => {
    const holey = clone(miami) as any;
    holey.hourly.visibility[holey.hourly.time.indexOf("2026-12-01T03:00")] = null;
    holey.hourly.weather_code[holey.hourly.time.indexOf("2026-12-01T03:00")] = null;
    fetchMock.mockImplementation(async () => okJson(holey));
    expect((await call("?location=boynton-beach&date=2026-12-01")).status).toBe(200);
  });

  it("no hours for the requested day gives 502", async () => {
    fetchMock.mockImplementation(async () => okJson(clone(westPalm))); // only 2026-12-05
    expect((await call("?location=boynton-beach&date=2026-12-01")).status).toBe(502);
    expect(() => toScoreSamples([])).toThrow(/no hours/);
  });
});

describe("storm in the window", () => {
  it("caps the score at 30 and says so", async () => {
    const stormy = clone(miami) as any;
    for (const t of ["2026-12-01T16:00", "2026-12-01T17:00"]) {
      stormy.hourly.weather_code[stormy.hourly.time.indexOf(t)] = 97;
    }
    fetchMock.mockImplementation(async () => okJson(stormy));
    const body = await (await call("?location=boynton-beach&date=2026-12-01")).json();
    expect(body.score.value).toBeLessThanOrEqual(30);
    expect(body.score.label).toBe("Poor");
    expect(body.score.reasons[0]).toBe("Thunderstorms forecast in your window");
  });
});

describe("OPEN_METEO_API_KEY (optional, read only in the function)", () => {
  const KEY = "test-key-not-real-123";

  it("without a key: free endpoint, no apikey, commercialPlan false", async () => {
    const body = await (await call("?location=boynton-beach&date=2026-12-01")).json();
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain("https://api.open-meteo.com/");
    expect(body.attribution.commercialPlan).toBe(false);
  });

  it("an empty key counts as no key", async () => {
    process.env.OPEN_METEO_API_KEY = "";
    await call("?location=boynton-beach&date=2026-12-01");
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain("https://api.open-meteo.com/");
  });

  it("with a key: customer endpoint plus apikey, flag true, and the key never reaches the response or the logs", async () => {
    process.env.OPEN_METEO_API_KEY = KEY;
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const logs = vi.spyOn(console, "log").mockImplementation(() => {});
    const res = await call("?location=boynton-beach&date=2026-12-01");
    const text = await res.text();
    const url = new URL(String(fetchMock.mock.calls[0]?.[0]));
    expect(url.origin + url.pathname).toBe(CUSTOMER_ENDPOINT);
    expect(url.searchParams.get("apikey")).toBe(KEY);
    expect(JSON.parse(text).attribution.commercialPlan).toBe(true);
    expect(text).not.toContain(KEY);

    // failure path
    fetchMock.mockRejectedValue(new Error(`request to ${url} failed`));
    const failed = await (await call("?location=boynton-beach&date=2026-12-01")).text();
    expect(failed).not.toContain(KEY);
    expect(JSON.stringify([errors.mock.calls, logs.mock.calls])).not.toContain(KEY);
    // sun-only path
    const far = await (await call("?location=boynton-beach&date=2027-03-01")).text();
    expect(far).not.toContain(KEY);
    expect(JSON.parse(far).attribution.commercialPlan).toBe(true);
  });

  it("buildUrl only adds apikey when given", () => {
    expect(buildUrl({ lat: 1, lon: 2 }, "2026-12-01").searchParams.has("apikey")).toBe(false);
    expect(buildUrl({ lat: 1, lon: 2 }, "2026-12-01", "k").searchParams.get("apikey")).toBe("k");
  });
});
