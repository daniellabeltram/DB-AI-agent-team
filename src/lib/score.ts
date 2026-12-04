// Shoot-day score. Rules owned by photography-domain-expert (skill: shoot-day-scoring); this file only
// implements them. Pure and deterministic: no DOM, network or env access.
//
//   rain  35  max precipitation probability: full to 20 %, zero at 70 %
//   light 25  25 - 0.25 * max(0, mean low cloud - 40); +5 bonus (cap 25) for mid/high cloud 20-70 % with low <= 40
//   wind  20  max gust (mph): full to 12, zero at 30 (beach presets: 25)
//   heat  10  mean apparent temperature (F): full to 88, zero at 100
//   haze  10  mean visibility (km): full from 10, zero at 2
//   storm cap: weather code 95/96/97/99 anywhere in the window -> value <= 30 plus a warning reason

export interface ScoreSample {
  /** % */
  cloudCoverLow: number;
  cloudCoverMid: number;
  cloudCoverHigh: number;
  /** % */
  precipitationProbability: number;
  /** mph */
  windGust: number;
  /** degrees F */
  apparentTemperature: number;
  /** kilometres (convert from Open-Meteo meters or feet before calling) */
  visibilityKm: number;
  /** WMO weather code */
  weatherCode: number;
}

export type ScoreLabel = "Great" | "Good" | "Fair" | "Poor";
/** The package ids (price list of 2026-12, PC-1). Declared here on purpose: no import, because this file runs inside a Netlify function. */
export type SessionType =
  | "headshots"
  | "headshots-rush"
  | "engagement"
  | "family"
  | "graduation"
  | "adult-birthday"
  | "baby-toddler"
  | "kids-birthday"
  | "real-estate"
  | "school-play";

/** Sessions with young children, where the heat reason suggests the earlier part of the window. */
const KID_SESSIONS: ReadonlySet<SessionType> = new Set<SessionType>(["baby-toddler", "kids-birthday"]);

export interface ScoreResult {
  value: number;
  label: ScoreLabel;
  reasons: string[];
}

export const STORM_CODES: ReadonlySet<number> = new Set([95, 96, 97, 99]);
export const MAX_POINTS = { rain: 35, light: 25, wind: 20, heat: 10, haze: 10 } as const;
/** A factor must lose MORE than this many points to produce a reason. */
export const REASON_THRESHOLD = 3;
export const STORM_CAP = 30;

/** Linear ramp: `pts` when x is at `full` (or beyond it), 0 at `zero` (or beyond), straight line between. Works in both directions. */
function ramp(x: number, full: number, zero: number, pts: number): number {
  const t = (x - zero) / (full - zero);
  return pts * Math.min(1, Math.max(0, t));
}

const mean = (values: readonly number[]): number => values.reduce((sum, v) => sum + v, 0) / values.length;

export function scoreLabel(value: number): ScoreLabel {
  if (value >= 80) return "Great";
  if (value >= 60) return "Good";
  if (value >= 40) return "Fair";
  return "Poor";
}

export function score(
  hourlyInWindow: readonly ScoreSample[],
  location: { readonly beach: boolean },
  sessionType?: SessionType,
): ScoreResult {
  if (hourlyInWindow.length === 0) throw new RangeError("score() needs at least one hour in the window");

  const rainMax = Math.max(...hourlyInWindow.map((h) => h.precipitationProbability));
  const gustMax = Math.max(...hourlyInWindow.map((h) => h.windGust));
  const low = mean(hourlyInWindow.map((h) => h.cloudCoverLow));
  const midHigh = (mean(hourlyInWindow.map((h) => h.cloudCoverMid)) + mean(hourlyInWindow.map((h) => h.cloudCoverHigh))) / 2;
  const feels = mean(hourlyInWindow.map((h) => h.apparentTemperature));
  const visKm = mean(hourlyInWindow.map((h) => h.visibilityKm));
  const stormy = hourlyInWindow.some((h) => STORM_CODES.has(h.weatherCode));

  const rain = ramp(rainMax, 20, 70, MAX_POINTS.rain);
  const bonus = midHigh >= 20 && midHigh <= 70 && low <= 40 ? 5 : 0;
  const light = Math.min(MAX_POINTS.light, 25 - 0.25 * Math.max(0, low - 40) + bonus);
  const wind = ramp(gustMax, 12, location.beach ? 25 : 30, MAX_POINTS.wind);
  const heat = ramp(feels, 88, 100, MAX_POINTS.heat);
  const haze = ramp(visKm, 10, 2, MAX_POINTS.haze);

  let value = Math.round(rain + light + wind + heat + haze);
  if (stormy) value = Math.min(value, STORM_CAP);
  value = Math.min(100, Math.max(0, value));

  const heatReason = `Feels like ${Math.round(feels)}°F${sessionType !== undefined && KID_SESSIONS.has(sessionType) ?", so the earlier part of the window is easier on kids" : ""}`;
  const lost: Array<[number, string]> = [
    [MAX_POINTS.rain - rain, `${Math.round(rainMax)}% chance of rain in your window`],
    [MAX_POINTS.light - light, "Low clouds may hide the sunset glow"],
    [MAX_POINTS.wind - wind, `Gusts up to ${Math.round(gustMax)} mph, so hair and dresses may blow`],
    [MAX_POINTS.heat - heat, heatReason],
    [MAX_POINTS.haze - haze, "Hazy, softer skies"],
  ];
  // Array.prototype.sort is stable, so equal losses keep the order above.
  const reasons = lost
    .filter(([points]) => points > REASON_THRESHOLD)
    .sort((a, b) => b[0] - a[0])
    .map(([, text]) => text);
  if (stormy) reasons.unshift("Thunderstorms forecast in your window");
  if (reasons.length === 0) reasons.push("Clear, calm and comfortable");

  return { value, label: scoreLabel(value), reasons };
}
