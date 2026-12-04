import { describe, expect, it } from "vitest";
import { STORM_CODES, score, scoreLabel, type ScoreSample } from "../../src/lib/score";

const BEACH = { beach: true };
const INLAND = { beach: false };

// A perfect hour: score 100.
const CLEAR: ScoreSample = {
  cloudCoverLow: 10,
  cloudCoverMid: 30,
  cloudCoverHigh: 30,
  precipitationProbability: 0,
  windGust: 8,
  apparentTemperature: 80,
  visibilityKm: 10,
  weatherCode: 1,
};
const hour = (o: Partial<ScoreSample> = {}): ScoreSample => ({ ...CLEAR, ...o });

describe("labels", () => {
  it.each([
    [100, "Great"], [80, "Great"], [79, "Good"], [60, "Good"], [59, "Fair"], [40, "Fair"], [39, "Poor"], [0, "Poor"],
  ] as const)("%i is %s", (value, label) => {
    expect(scoreLabel(value)).toBe(label);
  });
});

describe("score", () => {
  it("clear and calm is Great with one friendly reason", () => {
    expect(score([hour(), hour()], BEACH)).toEqual({ value: 100, label: "Great", reasons: ["Clear, calm and comfortable"] });
  });

  it("an empty window is a programming error", () => {
    expect(() => score([], BEACH)).toThrow(RangeError);
  });

  describe("rain uses the MAX probability", () => {
    it.each([
      [0, 35], [20, 35], [45, 17.5], [70, 0], [100, 0],
    ])("p=%i gives %d rain points", (p, pts) => {
      expect(score([hour({ precipitationProbability: p })], INLAND).value).toBe(Math.round(65 + pts));
    });
    it("looks at the worst hour, not the average", () => {
      const r = score([hour({ precipitationProbability: 10 }), hour({ precipitationProbability: 60 })], INLAND);
      expect(r.value).toBe(Math.round(65 + 35 * (10 / 50)));
      expect(r.reasons[0]).toBe("60% chance of rain in your window");
    });
    it("p=70 alone costs the whole 35 points: 65, Good, rain first", () => {
      // The skill's test list says "p = 70 -> Poor"; the formula gives 65 (Good) when everything else is perfect.
      const r = score([hour({ precipitationProbability: 70 })], INLAND);
      expect(r).toEqual({ value: 65, label: "Good", reasons: ["70% chance of rain in your window"] });
    });
  });

  describe("light uses the MEAN low cloud", () => {
    it("low cloud 100 leaves 10 of 25 light points (the Dec 1 case: 85, Great, no cap)", () => {
      const r = score([hour({ cloudCoverLow: 100 })], BEACH);
      expect(r.value).toBe(85);
      expect(r.label).toBe("Great");
      expect(r.reasons).toEqual(["Low clouds may hide the sunset glow"]);
    });
    it("averages across hours", () => {
      expect(score([hour({ cloudCoverLow: 100 }), hour({ cloudCoverLow: 0 })], BEACH).value).toBe(Math.round(100 - 0.25 * 10));
    });
    it("low = 40 loses nothing; each extra point costs 0.25", () => {
      expect(score([hour({ cloudCoverLow: 40 })], BEACH).value).toBe(100);
      expect(score([hour({ cloudCoverLow: 60 })], BEACH).value).toBe(95);
    });
    it("mid/high bonus never lifts light above 25 (cap), and does not apply when low > 40 or the band is missed", () => {
      const cases: Array<[Partial<ScoreSample>, number]> = [
        [{ cloudCoverLow: 10, cloudCoverMid: 50, cloudCoverHigh: 50 }, 100], // in band, low ok: capped at 25
        [{ cloudCoverLow: 10, cloudCoverMid: 0, cloudCoverHigh: 0 }, 100], // below band
        [{ cloudCoverLow: 10, cloudCoverMid: 90, cloudCoverHigh: 90 }, 100], // above band
        [{ cloudCoverLow: 60, cloudCoverMid: 50, cloudCoverHigh: 50 }, 95], // low too high: no bonus
        [{ cloudCoverLow: 100, cloudCoverMid: 50, cloudCoverHigh: 50 }, 85],
        [{ cloudCoverLow: 10, cloudCoverMid: 20, cloudCoverHigh: 20 }, 100], // band edge 20
        [{ cloudCoverLow: 10, cloudCoverMid: 70, cloudCoverHigh: 70 }, 100], // band edge 70
      ];
      for (const [o, expected] of cases) expect(score([hour(o)], BEACH).value).toBe(expected);
    });
  });

  describe("wind uses the MAX gust", () => {
    it("beach presets reach 0 at 25 mph", () => {
      const r = score([hour({ windGust: 25 })], BEACH);
      expect(r.value).toBe(80);
      expect(r.reasons).toEqual(["Gusts up to 25 mph, so hair and dresses may blow"]);
    });
    it("other presets still have points at 25 mph and reach 0 at 30", () => {
      expect(score([hour({ windGust: 25 })], INLAND).value).toBe(Math.round(100 - 20 + 20 * (5 / 18)));
      expect(score([hour({ windGust: 30 })], INLAND).value).toBe(80);
      expect(score([hour({ windGust: 60 })], INLAND).value).toBe(80);
    });
    it("full points at 12 mph and below", () => {
      expect(score([hour({ windGust: 12 })], BEACH).value).toBe(100);
      expect(score([hour({ windGust: 0 })], BEACH).value).toBe(100);
    });
    it("reports the strongest gust of the window", () => {
      const r = score([hour({ windGust: 5 }), hour({ windGust: 22.4 })], BEACH);
      expect(r.reasons[0]).toBe("Gusts up to 22 mph, so hair and dresses may blow");
    });
  });

  describe("heat uses the MEAN apparent temperature", () => {
    it("88 F and below is free; 100 F and above costs 10", () => {
      expect(score([hour({ apparentTemperature: 88 })], BEACH).value).toBe(100);
      expect(score([hour({ apparentTemperature: 50 })], BEACH).value).toBe(100);
      expect(score([hour({ apparentTemperature: 100 })], BEACH).value).toBe(90);
      expect(score([hour({ apparentTemperature: 120 })], BEACH).value).toBe(90);
      expect(score([hour({ apparentTemperature: 94 })], BEACH).value).toBe(95);
    });
    it("explains heat, and for baby-toddler and kids-birthday sessions suggests the earlier part of the window", () => {
      const hot = [hour({ apparentTemperature: 100 })];
      expect(score(hot, BEACH).reasons).toEqual(["Feels like 100°F"]);
      for (const id of ["headshots", "headshots-rush", "engagement", "graduation", "adult-birthday", "real-estate", "school-play"] as const) {
        expect(score(hot, BEACH, id).reasons).toEqual(["Feels like 100°F"]);
      }
      for (const id of ["baby-toddler", "kids-birthday"] as const) {
        expect(score(hot, BEACH, id).reasons).toEqual(["Feels like 100°F, so the earlier part of the window is easier on kids"]);
        expect(score(hot, BEACH, id).value).toBe(90);
      }
    });
  });

  describe("haze uses the MEAN visibility in km", () => {
    it("10 km and above is free; 2 km and below costs 10; linear between", () => {
      expect(score([hour({ visibilityKm: 24 })], BEACH).value).toBe(100);
      expect(score([hour({ visibilityKm: 10 })], BEACH).value).toBe(100);
      expect(score([hour({ visibilityKm: 6 })], BEACH).value).toBe(95);
      expect(score([hour({ visibilityKm: 2 })], BEACH).value).toBe(90);
      expect(score([hour({ visibilityKm: 0.5 })], BEACH).value).toBe(90);
      expect(score([hour({ visibilityKm: 2 })], BEACH).reasons).toEqual(["Hazy, softer skies"]);
    });
    it("averages across hours", () => {
      expect(score([hour({ visibilityKm: 10 }), hour({ visibilityKm: 2 })], BEACH).value).toBe(95);
    });
  });

  describe("storm cap", () => {
    it.each([95, 96, 97, 99])("code %i caps a perfect window at 30 with a warning first", (code) => {
      const r = score([hour(), hour({ weatherCode: code })], BEACH);
      expect(r.value).toBe(30);
      expect(r.label).toBe("Poor");
      expect(r.reasons).toEqual(["Thunderstorms forecast in your window"]);
    });
    it("is exactly the codes 95, 96, 97 and 99", () => {
      expect([...STORM_CODES].sort()).toEqual([95, 96, 97, 99]);
      for (const code of [0, 3, 45, 51, 65, 80, 82, 94, 98]) {
        expect(score([hour({ weatherCode: code })], BEACH).value).toBe(100);
      }
    });
    it("never raises a score that is already below the cap, and keeps the other reasons after the warning", () => {
      const r = score([hour({ weatherCode: 95, precipitationProbability: 90, windGust: 40, cloudCoverLow: 100, apparentTemperature: 100, visibilityKm: 2 })], BEACH);
      expect(r.value).toBe(10);
      expect(r.reasons).toEqual([
        "Thunderstorms forecast in your window",
        "90% chance of rain in your window",
        "Gusts up to 40 mph, so hair and dresses may blow",
        "Low clouds may hide the sunset glow",
        "Feels like 100\u00B0F",
        "Hazy, softer skies",
      ]);
    });
  });

  describe("reasons", () => {
    it("lists every factor that lost more than 3 points, worst first, ties in rule order", () => {
      const r = score(
        [hour({ precipitationProbability: 70, windGust: 30, cloudCoverLow: 100, apparentTemperature: 100, visibilityKm: 2 })],
        INLAND,
      );
      expect(r.value).toBe(10);
      expect(r.label).toBe("Poor");
      expect(r.reasons).toEqual([
        "70% chance of rain in your window", // 35
        "Gusts up to 30 mph, so hair and dresses may blow", // 20
        "Low clouds may hide the sunset glow", // 15
        "Feels like 100°F", // 10
        "Hazy, softer skies", // 10 (tie: after heat)
      ]);
    });
    it("a loss of exactly 3 points is not worth a reason; more than 3 is", () => {
      expect(score([hour({ cloudCoverLow: 52 })], BEACH)).toEqual({ value: 97, label: "Great", reasons: ["Clear, calm and comfortable"] });
      expect(score([hour({ cloudCoverLow: 53 })], BEACH).reasons).toEqual(["Low clouds may hide the sunset glow"]);
    });
  });

  it("is deterministic and does not mutate its input", () => {
    const input = [hour({ precipitationProbability: 40 }), hour({ windGust: 20 })];
    const copy = structuredClone(input);
    expect(score(input, BEACH)).toEqual(score(input, BEACH));
    expect(input).toEqual(copy);
  });
});
