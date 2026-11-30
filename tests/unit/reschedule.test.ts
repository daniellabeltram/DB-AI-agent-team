import { describe, expect, it } from "vitest";
import {
  CLIENT_MOVES_ALLOWED,
  NOTICE_HOURS,
  SESSION_TIME_ZONE,
  canMoveDeposit,
  floridaLocalToUtc,
  moveRequestDeadline,
  rescheduleDecision,
  type RescheduleRequest,
} from "../../src/lib/reschedule";

const START = "2026-12-21T16:45"; // EST (UTC-5) -> 21:45Z
const at = (iso: string) => new Date(iso);

describe("floridaLocalToUtc (America/New_York, EST/EDT)", () => {
  it.each([
    ["2026-12-21T16:45", "2026-12-21T21:45:00.000Z"], // EST
    ["2026-06-21T19:30", "2026-06-21T23:30:00.000Z"], // EDT
    ["2026-12-31T23:30", "2027-01-01T04:30:00.000Z"], // crosses the UTC year
    ["2026-03-08T01:30", "2026-03-08T06:30:00.000Z"], // before spring-forward (EST)
    ["2026-03-08T03:30", "2026-03-08T07:30:00.000Z"], // after spring-forward (EDT)
    ["2026-03-08T02:30", "2026-03-08T07:30:00.000Z"], // doesn't exist -> moves forward to 03:30 EDT
    ["2026-11-01T00:30", "2026-11-01T04:30:00.000Z"], // EDT
    ["2026-11-01T01:30", "2026-11-01T05:30:00.000Z"], // ambiguous -> earlier (EDT)
    ["2026-11-01T03:00", "2026-11-01T08:00:00.000Z"], // EST
    ["2026-11-01T18:00", "2026-11-01T23:00:00.000Z"], // EST
  ])("%s -> %s", (local, utc) => {
    expect(floridaLocalToUtc(local).toISOString()).toBe(utc);
  });

  it.each(["2026-12-21", "2026-12-21 16:45", "2026-12-21T16:45:00", "2026-02-30T10:00", "2026-12-21T24:00", "2026-12-21T10:60", ""])(
    "rejects %j",
    (bad) => {
      expect(() => floridaLocalToUtc(bad)).toThrow(RangeError);
    },
  );

  it("uses the Florida zone", () => {
    expect(SESSION_TIME_ZONE).toBe("America/New_York");
  });
});

describe("moveRequestDeadline", () => {
  it("is exactly 48 h before the session start", () => {
    expect(moveRequestDeadline(START).toISOString()).toBe("2026-12-19T21:45:00.000Z");
  });

  it("counts real hours across a DST change (start in EST, deadline in EDT)", () => {
    // Session Mon 2026-11-02 10:00 EST = 15:00Z; 48 h earlier is Sat 2026-10-31 15:00Z = 11:00 EDT
    expect(moveRequestDeadline("2026-11-02T10:00").toISOString()).toBe("2026-10-31T15:00:00.000Z");
  });
});

describe("rescheduleDecision (D-007)", () => {
  const cases: Array<[string, Omit<RescheduleRequest, "sessionStartLocal">, string, boolean, string]> = [
    ["3 days ahead, first move", { requestedAt: at("2026-12-18T21:45:00Z"), movesUsed: 0 }, "move", true, "enough-notice"],
    ["exactly 48 h ahead", { requestedAt: at("2026-12-19T21:45:00Z"), movesUsed: 0 }, "move", true, "enough-notice"],
    ["48 h minus 1 ms", { requestedAt: at("2026-12-19T21:45:00.001Z"), movesUsed: 0 }, "forfeit", false, "short-notice"],
    ["47 h ahead", { requestedAt: at("2026-12-19T22:45:00Z"), movesUsed: 0 }, "forfeit", false, "short-notice"],
    ["after the start", { requestedAt: at("2026-12-22T00:00:00Z"), movesUsed: 0 }, "forfeit", false, "short-notice"],
    ["second move, weeks ahead", { requestedAt: at("2026-12-10T12:00:00Z"), movesUsed: 1 }, "forfeit", false, "move-already-used"],
    ["no-show", { requestedAt: at("2026-12-21T22:00:00Z"), movesUsed: 0, noShow: true }, "forfeit", false, "no-show"],
    [
      "storm day-of, outdoor, move already used",
      { requestedAt: at("2026-12-21T18:00:00Z"), movesUsed: 1, weatherCancelled: true, outdoor: true },
      "weather-move",
      false,
      "weather-outdoor",
    ],
    [
      "storm, outdoor, 2 moves used (weather never counts)",
      { requestedAt: at("2026-12-21T18:00:00Z"), movesUsed: 2, weatherCancelled: true, outdoor: true },
      "weather-move",
      false,
      "weather-outdoor",
    ],
    [
      "storm, indoor event, day-of",
      { requestedAt: at("2026-12-21T18:00:00Z"), movesUsed: 0, weatherCancelled: true, outdoor: false },
      "forfeit",
      false,
      "short-notice",
    ],
    [
      "storm, indoor event, 3 days ahead: normal one move",
      { requestedAt: at("2026-12-18T12:00:00Z"), movesUsed: 0, weatherCancelled: true, outdoor: false },
      "move",
      true,
      "enough-notice",
    ],
    [
      "outdoor but no weather call, short notice",
      { requestedAt: at("2026-12-21T18:00:00Z"), movesUsed: 0, outdoor: true },
      "forfeit",
      false,
      "short-notice",
    ],
  ];

  it.each(cases)("%s", (_name, c, outcome, usesMove, reason) => {
    const r = rescheduleDecision({ sessionStartLocal: START, ...c });
    expect(r.outcome).toBe(outcome);
    expect(r.usesMove).toBe(usesMove);
    expect(r.reason).toBe(reason);
    expect(canMoveDeposit({ sessionStartLocal: START, ...c })).toBe(outcome !== "forfeit");
  });

  it("reports the hours of notice", () => {
    expect(rescheduleDecision({ sessionStartLocal: START, requestedAt: at("2026-12-18T21:45:00Z"), movesUsed: 0 }).hoursNotice).toBe(72);
    expect(rescheduleDecision({ sessionStartLocal: START, requestedAt: at("2026-12-22T21:45:00Z"), movesUsed: 0 }).hoursNotice).toBe(-24);
  });

  it("measures 48 h from Florida time in summer (EDT)", () => {
    const base = { sessionStartLocal: "2026-06-21T19:30", movesUsed: 0 }; // 23:30Z
    expect(rescheduleDecision({ ...base, requestedAt: at("2026-06-19T23:30:00Z") }).outcome).toBe("move");
    expect(rescheduleDecision({ ...base, requestedAt: at("2026-06-19T23:31:00Z") }).outcome).toBe("forfeit");
  });

  it("constants match D-007", () => {
    expect(NOTICE_HOURS).toBe(48);
    expect(CLIENT_MOVES_ALLOWED).toBe(1);
  });

  it.each([
    ["invalid date", { requestedAt: new Date("nope"), movesUsed: 0 }],
    ["not a Date", { requestedAt: "2026-12-18T21:45:00Z" as unknown as Date, movesUsed: 0 }],
    ["negative moves", { requestedAt: at("2026-12-18T21:45:00Z"), movesUsed: -1 }],
    ["fractional moves", { requestedAt: at("2026-12-18T21:45:00Z"), movesUsed: 0.5 }],
  ])("rejects %s", (_n, c) => {
    expect(() => rescheduleDecision({ sessionStartLocal: START, ...c })).toThrow(RangeError);
  });

  it("rejects a malformed session start", () => {
    expect(() => rescheduleDecision({ sessionStartLocal: "tomorrow", requestedAt: at("2026-12-18T21:45:00Z"), movesUsed: 0 })).toThrow(
      RangeError,
    );
  });
});
