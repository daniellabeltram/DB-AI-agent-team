// Golden-hour and date helpers. Pure: no DOM, network or env access (works in the browser and in Node).
// Angle definitions are owned by photography-domain-expert; change them only with that agent.
import SunCalc from "suncalc";

export const TIME_ZONE = "America/New_York";

/** Sun altitude in degrees. Golden hour is -4..+6, blue hour is -8..-4. */
export const SUN_ANGLES = { goldenTop: 6, goldenBottom: -4, blueBottom: -8 } as const;

/** The forecast covers today .. today + 15 days (Open-Meteo max 16 days). */
export const FORECAST_LAST_OFFSET_DAYS = 15;
/** Dates further out than this are rejected as nonsense (sun times work, but nobody books 2+ years ahead). */
export const MAX_PLAN_OFFSET_DAYS = 731;
/** Guests should arrive about this long before the golden window opens. */
export const ARRIVE_EARLY_MINUTES = 15;
/** The score looks at the hours from this long before golden start to golden end. */
export const SCORE_LEAD_MINUTES = 30;

// addTime edits a global table: do it once, at module load.
const sunCalc = SunCalc as unknown as {
  addTime(angle: number, morningName: string, eveningName: string): void;
  getTimes(date: Date, lat: number, lon: number): Record<string, Date>;
  getPosition(date: Date, lat: number, lon: number): { altitude: number; azimuth: number };
};
sunCalc.addTime(SUN_ANGLES.goldenBottom, "morningGoldenStart", "eveningGoldenEnd");
sunCalc.addTime(SUN_ANGLES.blueBottom, "morningBlueStart", "eveningBlueEnd");

export interface SunTimes {
  morningBlueStart: Date;
  morningGoldenStart: Date;
  sunrise: Date;
  /** Morning: sun reaches +6 degrees. */
  morningGoldenEnd: Date;
  /** Evening: sun drops to +6 degrees. */
  eveningGoldenStart: Date;
  sunset: Date;
  /** Evening: sun reaches -4 degrees. */
  eveningGoldenEnd: Date;
  /** Evening: sun reaches -8 degrees. */
  eveningBlueEnd: Date;
  /** Degrees from north (90 = east, 270 = west). */
  azimuthSunrise: number;
  azimuthSunset: number;
}

export interface Window {
  start: Date;
  end: Date;
}

const YMD = /^(\d{4})-(\d{2})-(\d{2})$/;

/** True for a real calendar date written YYYY-MM-DD (rejects 2026-02-30). */
export function isValidYmd(value: string): boolean {
  const m = YMD.exec(value);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const t = new Date(Date.UTC(y, mo - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d;
}

export function addDays(ymd: string, n: number): string {
  return new Date(Date.parse(`${ymd}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
}

/** Whole days from a to b (both YYYY-MM-DD). Negative when b is before a. */
export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000);
}

/** Local "YYYY-MM-DDTHH:MM" in America/New_York: the same format Open-Meteo returns with timezone=America/New_York. */
export function floridaIso(d: Date): string {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: TIME_ZONE,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(d)
      .map((p) => [p.type, p.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

/** Today's date in Florida, regardless of the device or server time zone. */
export function todayInFlorida(now: Date): string {
  return floridaIso(now).slice(0, 10);
}

/** "7:32 PM" in Florida time, with a plain space (newer ICU uses U+202F). */
export function formatClock(d: Date): string {
  return d
    .toLocaleTimeString("en-US", { timeZone: TIME_ZONE, hour: "numeric", minute: "2-digit" })
    .replace(/\s/g, " ");
}

/** 17:00 UTC is 12:00 EST or 13:00 EDT: always the same Florida calendar day, and SunCalc picks the right solar day. */
export function noonUtcOf(ymd: string): Date {
  return new Date(`${ymd}T17:00:00Z`);
}

function azimuthFromNorth(d: Date, lat: number, lon: number): number {
  const deg = (sunCalc.getPosition(d, lat, lon).azimuth * 180) / Math.PI + 180;
  return Math.round(deg) % 360;
}

export function sunTimes(ymd: string, lat: number, lon: number): SunTimes {
  const t = sunCalc.getTimes(noonUtcOf(ymd), lat, lon) as Record<string, Date>;
  return {
    morningBlueStart: t.morningBlueStart as Date,
    morningGoldenStart: t.morningGoldenStart as Date,
    sunrise: t.sunrise as Date,
    morningGoldenEnd: t.goldenHourEnd as Date,
    eveningGoldenStart: t.goldenHour as Date,
    sunset: t.sunset as Date,
    eveningGoldenEnd: t.eveningGoldenEnd as Date,
    eveningBlueEnd: t.eveningBlueEnd as Date,
    azimuthSunrise: azimuthFromNorth(t.sunrise as Date, lat, lon),
    azimuthSunset: azimuthFromNorth(t.sunset as Date, lat, lon),
  };
}

/** Evening golden hour: +6 degrees down to -4 degrees. */
export function eveningWindow(t: SunTimes): Window {
  return { start: t.eveningGoldenStart, end: t.eveningGoldenEnd };
}

/** Morning golden hour: -4 degrees up to +6 degrees. */
export function morningWindow(t: SunTimes): Window {
  return { start: t.morningGoldenStart, end: t.morningGoldenEnd };
}

export function arriveBy(w: Window): Date {
  return new Date(w.start.getTime() - ARRIVE_EARLY_MINUTES * 60_000);
}

/** Hour prefixes ("YYYY-MM-DDTHH") of the first and last Open-Meteo hourly stamps the score should use. */
export function scoringHours(w: Window): { from: string; to: string } {
  return {
    from: floridaIso(new Date(w.start.getTime() - SCORE_LEAD_MINUTES * 60_000)).slice(0, 13),
    to: floridaIso(w.end).slice(0, 13),
  };
}

/** The six sun fields of the /api/forecast contract (C-3), as Florida-local "YYYY-MM-DDTHH:MM". */
export interface SunSummary {
  sunrise: string;
  sunset: string;
  goldenStart: string;
  goldenEnd: string;
  blueEnd: string;
  azimuthSunset: number;
}

export function sunSummary(t: SunTimes): SunSummary {
  return {
    sunrise: floridaIso(t.sunrise),
    sunset: floridaIso(t.sunset),
    goldenStart: floridaIso(t.eveningGoldenStart),
    goldenEnd: floridaIso(t.eveningGoldenEnd),
    blueEnd: floridaIso(t.eveningBlueEnd),
    azimuthSunset: t.azimuthSunset,
  };
}

const COMPASS = [
  "north", "north-northeast", "northeast", "east-northeast", "east", "east-southeast", "southeast", "south-southeast",
  "south", "south-southwest", "southwest", "west-southwest", "west", "west-northwest", "northwest", "north-northwest",
] as const;

/** 16-point compass name for degrees from north. */
export function compassPoint(deg: number): string {
  const index = Math.round((((deg % 360) + 360) % 360) / 22.5) % 16;
  return COMPASS[index] as string;
}

/** Short hint about where the sun sets. Atlantic beaches face east, so the sunset is behind the land. */
export function sunsetHint(azimuthSunset: number, beach: boolean): string {
  const where = `The sun sets toward the ${compassPoint(azimuthSunset)} (${azimuthSunset}°).`;
  return beach ? `${where} This beach faces east, so the sun is behind the land at sunset: try sunrise for an ocean horizon.` : where;
}

export type ConfidenceLevel = "high" | "medium" | "low" | "none";

export interface Confidence {
  level: ConfidenceLevel;
  note: string;
}

/** Forecast confidence by lead time in days: 0-3 high, 4-7 medium, 8-15 low (the 16th forecast day is lead 15), beyond that none. */
export function confidenceForLead(days: number): Confidence {
  if (days <= 3) return { level: "high", note: "Short-range forecast" };
  if (days <= 7) return { level: "medium", note: "Check again closer to the date" };
  if (days <= FORECAST_LAST_OFFSET_DAYS) return { level: "low", note: "Early outlook" };
  return { level: "none", note: "Forecast opens 16 days before" };
}
