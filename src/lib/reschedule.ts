// Can this deposit move to a new date? (D-007). Owner: payments-stripe-expert (Penny).
// Pure TypeScript using only Intl, so it compiles in both tsconfigs.
//
// Rules (docs/decisions.md D-007, pricing-deposit-policy skill):
// - Bad weather cancels an OUTDOOR shoot (Daniella's call): the deposit moves free. It doesn't use the one
//   move and needs no notice.
// - Otherwise the client gets ONE move, asked at least 48 hours before the session start. The 48 h are
//   measured from the session start in America/New_York to the moment the request reaches Daniella.
// - Less than 48 h (not weather), a second move, or a no-show: the deposit is forfeited.
// - The app never refunds and never moves anything by itself. This module only answers "is it eligible?"
//   for Daniella and for the client-facing wording. Refunds are a manual Stripe Dashboard action.

export const SESSION_TIME_ZONE = "America/New_York";
export const NOTICE_HOURS = 48;
export const CLIENT_MOVES_ALLOWED = 1;

const HOUR_MS = 3_600_000;

export type RescheduleOutcome = "move" | "weather-move" | "forfeit";
export type RescheduleReason =
  | "weather-outdoor" // free move, doesn't count
  | "enough-notice" // first client move with >= 48 h notice
  | "short-notice" // < 48 h, not weather
  | "move-already-used" // second client move
  | "no-show";

export interface RescheduleRequest {
  /** Session start as Florida wall-clock time, "YYYY-MM-DDTHH:mm" (e.g. "2026-12-21T16:45"). */
  readonly sessionStartLocal: string;
  /** When the request reached Daniella. */
  readonly requestedAt: Date;
  /** Client moves already used for this deposit. Weather moves are not counted. */
  readonly movesUsed: number;
  /** Daniella decided bad weather cancels the shoot. */
  readonly weatherCancelled?: boolean;
  /** The shoot is outdoors. Weather moves apply to outdoor shoots only (owner to confirm, D-007 Q4). */
  readonly outdoor?: boolean;
  /** The client didn't show up. */
  readonly noShow?: boolean;
}

export interface RescheduleDecision {
  readonly outcome: RescheduleOutcome;
  /** True when this move uses the client's one move. */
  readonly usesMove: boolean;
  readonly reason: RescheduleReason;
  /** Hours between the request and the session start (negative after the start). */
  readonly hoursNotice: number;
}

const LOCAL_DATE_TIME = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

const zoneFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: SESSION_TIME_ZONE,
  hourCycle: "h23",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

/** The zone's UTC offset in ms at instant `t` (e.g. -5 h in winter, -4 h in summer). */
function zoneOffsetMs(t: number): number {
  const p: Record<string, number> = {};
  for (const part of zoneFormatter.formatToParts(new Date(t))) {
    if (part.type !== "literal") p[part.type] = Number(part.value);
  }
  const wall = Date.UTC(p.year!, p.month! - 1, p.day!, p.hour!, p.minute!, p.second!);
  return wall - Math.floor(t / 1000) * 1000;
}

/**
 * Florida wall-clock "YYYY-MM-DDTHH:mm" to a UTC Date, correct across EST/EDT. A time that doesn't exist
 * (the spring-forward hour) moves forward an hour, and an ambiguous one (the fall-back hour) takes the
 * earlier instant, as Temporal's "compatible" option does. Sessions at 2 a.m. are unlikely anyway.
 */
export function floridaLocalToUtc(local: string): Date {
  const m = LOCAL_DATE_TIME.exec(local);
  if (!m) throw new RangeError("Session start must be YYYY-MM-DDTHH:mm");
  const [y, mo, d, h, mi] = m.slice(1).map(Number) as [number, number, number, number, number];
  const asUtc = Date.UTC(y, mo - 1, d, h, mi);
  const check = new Date(asUtc);
  if (check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d || h > 23 || mi > 59) {
    throw new RangeError("Session start must be a real date and time");
  }
  const o1 = zoneOffsetMs(asUtc);
  const t1 = asUtc - o1;
  const o2 = zoneOffsetMs(t1);
  if (o2 === o1) return new Date(t1);
  const t2 = asUtc - o2;
  return new Date(zoneOffsetMs(t2) === o2 ? t2 : t1);
}

/** The last moment a client can ask to use their one move (session start minus 48 h). */
export function moveRequestDeadline(sessionStartLocal: string): Date {
  return new Date(floridaLocalToUtc(sessionStartLocal).getTime() - NOTICE_HOURS * HOUR_MS);
}

/** Decide whether the deposit can move. Throws on malformed input; never refunds anything. */
export function rescheduleDecision(req: RescheduleRequest): RescheduleDecision {
  const requested = req.requestedAt instanceof Date ? req.requestedAt.getTime() : Number.NaN;
  if (!Number.isFinite(requested)) throw new RangeError("requestedAt must be a valid Date");
  if (!Number.isInteger(req.movesUsed) || req.movesUsed < 0) {
    throw new RangeError("movesUsed must be a whole number, 0 or more");
  }
  const noticeMs = floridaLocalToUtc(req.sessionStartLocal).getTime() - requested;
  const hoursNotice = noticeMs / HOUR_MS;

  if (req.weatherCancelled === true && req.outdoor === true) {
    return { outcome: "weather-move", usesMove: false, reason: "weather-outdoor", hoursNotice };
  }
  if (req.noShow === true) return { outcome: "forfeit", usesMove: false, reason: "no-show", hoursNotice };
  if (req.movesUsed >= CLIENT_MOVES_ALLOWED) {
    return { outcome: "forfeit", usesMove: false, reason: "move-already-used", hoursNotice };
  }
  if (noticeMs < NOTICE_HOURS * HOUR_MS) {
    return { outcome: "forfeit", usesMove: false, reason: "short-notice", hoursNotice };
  }
  return { outcome: "move", usesMove: true, reason: "enough-notice", hoursNotice };
}

/** Convenience: true when the deposit can move (with or without using the one move). */
export function canMoveDeposit(req: RescheduleRequest): boolean {
  return rescheduleDecision(req).outcome !== "forfeit";
}
