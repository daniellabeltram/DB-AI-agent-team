import { describe, expect, it } from "vitest";
import miami from "../fixtures/open-meteo-miami-beach-2026-11-30.json";
import westPalm from "../fixtures/open-meteo-west-palm-beach-2026-12-05.json";
import {
  ARRIVE_EARLY_MINUTES,
  SUN_ANGLES,
  addDays,
  arriveBy,
  compassPoint,
  confidenceForLead,
  daysBetween,
  eveningWindow,
  floridaIso,
  formatClock,
  isValidYmd,
  morningWindow,
  noonUtcOf,
  scoringHours,
  sunSummary,
  sunTimes,
  sunsetHint,
  todayInFlorida,
} from "../../src/lib/golden-hour";
import { LOCATIONS } from "../../src/lib/locations";

const minutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
const clock = (d: Date) => minutes(floridaIso(d).slice(11));
const at = (h: number, m: number) => h * 60 + m;

const MIA = { lat: 25.7681, lon: -80.134 };
const WPB = { lat: 26.7153, lon: -80.0534 };

// golden-hour-math skill reference values (SunCalc 1.9.0, Eastern time), +-2 min. PM times as 24 h minutes.
const REFERENCE = [
  { date: "2026-03-20", p: MIA, sunset: at(19, 32), top: at(19, 2), bottom: at(19, 46), az: 270 },
  { date: "2026-06-21", p: MIA, sunset: at(20, 16), top: at(19, 42), bottom: at(20, 31), az: 297 },
  { date: "2026-09-22", p: MIA, sunset: at(19, 18), top: at(18, 48), bottom: at(19, 32), az: 271 },
  { date: "2026-12-21", p: MIA, sunset: at(17, 35), top: at(17, 1), bottom: at(17, 51), az: 244 },
  { date: "2026-12-21", p: WPB, sunset: at(17, 33), top: at(16, 58), bottom: at(17, 48), az: 244 },
  // sun-angles-suncalc.md
  { date: "2026-11-30", p: MIA, sunset: at(17, 30), top: at(16, 56), bottom: at(17, 45), az: 246 },
] as const;

describe("angle constants", () => {
  it("uses -4..+6 golden and -8 blue", () => {
    expect(SUN_ANGLES).toEqual({ goldenTop: 6, goldenBottom: -4, blueBottom: -8 });
  });
});

describe("evening golden hour against the reference table", () => {
  for (const r of REFERENCE) {
    it(`${r.date} lat ${r.p.lat}`, () => {
      const t = sunTimes(r.date, r.p.lat, r.p.lon);
      const w = eveningWindow(t);
      expect(Math.abs(clock(t.sunset) - r.sunset)).toBeLessThanOrEqual(2);
      expect(Math.abs(clock(w.start) - r.top)).toBeLessThanOrEqual(2);
      expect(Math.abs(clock(w.end) - r.bottom)).toBeLessThanOrEqual(2);
      expect(Math.abs(t.azimuthSunset - r.az)).toBeLessThanOrEqual(2);
      const length = (w.end.getTime() - w.start.getTime()) / 60_000;
      expect(length).toBeGreaterThanOrEqual(43);
      expect(length).toBeLessThanOrEqual(51);
      // order: golden start < sunset < golden end < blue end
      expect(w.start < t.sunset && t.sunset < w.end && w.end < t.eveningBlueEnd).toBe(true);
    });
  }
});

describe("morning window", () => {
  it("brackets sunrise and lasts about 45 minutes", () => {
    const t = sunTimes("2026-12-21", MIA.lat, MIA.lon);
    const w = morningWindow(t);
    expect(w.start < t.sunrise && t.sunrise < w.end).toBe(true);
    expect(t.morningBlueStart < w.start).toBe(true);
    const length = (w.end.getTime() - w.start.getTime()) / 60_000;
    expect(length).toBeGreaterThan(40);
    expect(length).toBeLessThan(55);
    expect(t.azimuthSunrise).toBeGreaterThan(90);
    expect(t.azimuthSunrise).toBeLessThan(120);
    expect(clock(t.sunrise)).toBeGreaterThan(at(6, 30));
    expect(clock(t.sunrise)).toBeLessThan(at(7, 30));
  });
});

describe("SunCalc sunset vs the recorded Open-Meteo sunset (|delta| <= 2 min)", () => {
  it("Miami Beach fixture, three days", () => {
    const loc = MIA; // the fixture was recorded at the former Miami Beach preset
    expect(miami.daily.time).toHaveLength(3);
    miami.daily.time.forEach((date, i) => {
      const t = sunTimes(date, loc.lat, loc.lon);
      const om = (miami.daily.sunset[i] as string).slice(11);
      expect(Math.abs(clock(t.sunset) - minutes(om))).toBeLessThanOrEqual(2);
      const rise = (miami.daily.sunrise[i] as string).slice(11);
      expect(Math.abs(clock(t.sunrise) - minutes(rise))).toBeLessThanOrEqual(2);
    });
  });

  it("West Palm Beach fixture", () => {
    const loc = LOCATIONS["west-palm-beach"];
    const t = sunTimes("2026-12-05", loc.lat, loc.lon);
    expect(Math.abs(clock(t.sunset) - minutes((westPalm.daily.sunset[0] as string).slice(11)))).toBeLessThanOrEqual(2);
  });
});

describe("daylight saving days", () => {
  // 2026: DST starts Sunday March 8, ends Sunday November 1 (Florida follows Eastern time).
  it("spring forward: the clock jumps about 60 minutes between Mar 7 and Mar 8", () => {
    const a = sunTimes("2026-03-07", MIA.lat, MIA.lon);
    const b = sunTimes("2026-03-08", MIA.lat, MIA.lon);
    const jump = clock(b.sunset) - clock(a.sunset);
    expect(jump).toBeGreaterThanOrEqual(56);
    expect(jump).toBeLessThanOrEqual(64);
    expect(floridaIso(b.sunset).slice(0, 10)).toBe("2026-03-08");
    expect(floridaIso(b.eveningGoldenStart).slice(0, 10)).toBe("2026-03-08");
  });

  it("fall back: the clock drops about 60 minutes between Oct 31 and Nov 1", () => {
    const a = sunTimes("2026-10-31", MIA.lat, MIA.lon);
    const b = sunTimes("2026-11-01", MIA.lat, MIA.lon);
    const jump = clock(b.sunset) - clock(a.sunset);
    expect(jump).toBeGreaterThanOrEqual(-64);
    expect(jump).toBeLessThanOrEqual(-56);
    expect(floridaIso(b.sunset).slice(0, 10)).toBe("2026-11-01");
  });

  it("formats the same instant with the right offset on each side of the change", () => {
    expect(floridaIso(new Date("2026-03-08T06:59:00Z"))).toBe("2026-03-08T01:59"); // EST
    expect(floridaIso(new Date("2026-03-08T07:00:00Z"))).toBe("2026-03-08T03:00"); // EDT
    expect(floridaIso(new Date("2026-11-01T05:30:00Z"))).toBe("2026-11-01T01:30"); // EDT
    expect(floridaIso(new Date("2026-11-01T06:30:00Z"))).toBe("2026-11-01T01:30"); // EST, second 1:30
  });
});

describe("dates beyond the forecast horizon", () => {
  it("still get sun times", () => {
    const t = sunTimes("2027-06-21", MIA.lat, MIA.lon);
    const w = eveningWindow(t);
    expect(floridaIso(w.start).startsWith("2027-06-21T19")).toBe(true);
    expect(t.azimuthSunset).toBeGreaterThan(290);
    expect(t.azimuthSunset).toBeLessThan(300);
  });
});

describe("sunSummary (C-3 sun object)", () => {
  it("returns Florida-local ISO strings, the six contract fields and nothing else", () => {
    const s = sunSummary(sunTimes("2026-12-21", MIA.lat, MIA.lon));
    expect(Object.keys(s).sort()).toEqual(["azimuthSunset", "blueEnd", "goldenEnd", "goldenStart", "sunrise", "sunset"]);
    for (const k of ["sunrise", "sunset", "goldenStart", "goldenEnd", "blueEnd"] as const) {
      expect(s[k]).toMatch(/^2026-12-21T\d{2}:\d{2}$/);
    }
    expect(s.goldenStart < s.sunset && s.sunset < s.goldenEnd && s.goldenEnd < s.blueEnd).toBe(true);
    expect(s.azimuthSunset).toBe(244);
  });
});

describe("date helpers", () => {
  it("isValidYmd accepts real dates only", () => {
    for (const ok of ["2026-12-05", "2028-02-29", "2026-01-01"]) expect(isValidYmd(ok)).toBe(true);
    for (const bad of ["2026-02-30", "2027-02-29", "2026-13-01", "2026-00-10", "2026-12-32", "26-12-05", "2026-1-5", "2026-12-05T00:00", " 2026-12-05", "", "abcd-ef-gh"]) {
      expect(isValidYmd(bad)).toBe(false);
    }
  });

  it("addDays and daysBetween cross month, year and DST boundaries", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-07", 2)).toBe("2026-03-09");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(daysBetween("2026-03-07", "2026-03-09")).toBe(2);
    expect(daysBetween("2026-10-31", "2026-11-02")).toBe(2);
    expect(daysBetween("2026-12-05", "2026-12-01")).toBe(-4);
    expect(daysBetween("2026-11-30", "2026-11-30")).toBe(0);
  });

  it("todayInFlorida follows Florida, not UTC", () => {
    expect(todayInFlorida(new Date("2026-12-01T03:00:00Z"))).toBe("2026-11-30"); // 10 PM EST
    expect(todayInFlorida(new Date("2026-12-01T04:59:00Z"))).toBe("2026-11-30"); // 11:59 PM EST
    expect(todayInFlorida(new Date("2026-12-01T05:00:00Z"))).toBe("2026-12-01"); // midnight EST: hour is "00", not "24"
    expect(todayInFlorida(new Date("2026-07-01T03:59:00Z"))).toBe("2026-06-30"); // 11:59 PM EDT
  });

  it("formatClock uses Florida time and a plain space", () => {
    expect(formatClock(new Date("2026-12-21T22:35:00Z"))).toBe("5:35 PM");
    expect(formatClock(new Date("2026-06-21T00:16:00Z"))).toBe("8:16 PM");
    expect(formatClock(new Date("2026-12-21T12:05:00Z"))).toBe("7:05 AM");
  });

  it("noonUtcOf is the same Florida calendar day all year", () => {
    for (const d of ["2026-03-08", "2026-11-01", "2026-06-21", "2026-12-21"]) {
      expect(floridaIso(noonUtcOf(d)).slice(0, 10)).toBe(d);
    }
  });

  it("arriveBy is 15 minutes before the window", () => {
    const w = eveningWindow(sunTimes("2026-12-21", MIA.lat, MIA.lon));
    expect(w.start.getTime() - arriveBy(w).getTime()).toBe(ARRIVE_EARLY_MINUTES * 60_000);
  });

  it("scoringHours spans 30 minutes before golden start to golden end", () => {
    const w = { start: new Date("2026-12-01T21:56:00Z"), end: new Date("2026-12-01T22:45:00Z") }; // 4:56 PM to 5:45 PM EST
    expect(scoringHours(w)).toEqual({ from: "2026-12-01T16", to: "2026-12-01T17" });
    const w2 = { start: new Date("2026-12-01T22:10:00Z"), end: new Date("2026-12-01T22:50:00Z") }; // 5:10 PM to 5:50 PM
    expect(scoringHours(w2)).toEqual({ from: "2026-12-01T16", to: "2026-12-01T17" }); // 4:40 PM start still pulls in the 4 PM hour
  });
});

describe("azimuth hints", () => {
  it("names the 16 compass points and wraps", () => {
    expect(compassPoint(0)).toBe("north");
    expect(compassPoint(360)).toBe("north");
    expect(compassPoint(359)).toBe("north");
    expect(compassPoint(90)).toBe("east");
    expect(compassPoint(180)).toBe("south");
    expect(compassPoint(246)).toBe("west-southwest");
    expect(compassPoint(270)).toBe("west");
    expect(compassPoint(297)).toBe("west-northwest");
    expect(compassPoint(-90)).toBe("west");
    expect(compassPoint(450)).toBe("east");
  });

  it("warns beach presets that the sun sets behind the land", () => {
    const beach = sunsetHint(246, true);
    expect(beach).toContain("west-southwest (246°)");
    expect(beach).toContain("behind the land");
    expect(beach).toContain("sunrise");
    const inland = sunsetHint(246, false);
    expect(inland).toBe("The sun sets toward the west-southwest (246°).");
  });
});

describe("confidence by lead time", () => {
  it("steps at 3, 7 and 16 days", () => {
    const level = (d: number) => confidenceForLead(d).level;
    expect([0, 1, 3].map(level)).toEqual(["high", "high", "high"]);
    expect([4, 7].map(level)).toEqual(["medium", "medium"]);
    expect([8, 12, 15].map(level)).toEqual(["low", "low", "low"]);
    expect([16, 17, 400].map(level)).toEqual(["none", "none", "none"]);
    expect(confidenceForLead(5).note).toMatch(/closer to the date/);
    expect(confidenceForLead(10).note).toMatch(/early outlook/i);
    expect(confidenceForLead(20).note).toBe("Forecast opens 16 days before");
  });
});
