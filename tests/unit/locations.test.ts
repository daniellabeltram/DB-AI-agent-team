import { describe, expect, it } from "vitest";
import { LOCATIONS, LOCATION_IDS, getLocation, isLocationId } from "../../src/lib/locations";

// Contract C-5
const EXPECTED: Record<string, [number, number]> = {
  "port-st-lucie": [27.293, -80.35],
  "wellington": [26.659, -80.241],
  "boynton-beach": [26.528, -80.06],
  "coral-springs": [26.271, -80.271],
  "fort-lauderdale-beach": [26.122, -80.104],
  "delray-beach": [26.462, -80.073],
  "west-palm-beach": [26.715, -80.053],
};

describe("locations (C-5)", () => {
  it("has exactly the seven pinned presets with the pinned coordinates", () => {
    expect([...LOCATION_IDS].sort()).toEqual(Object.keys(EXPECTED).sort());
    for (const [id, [lat, lon]] of Object.entries(EXPECTED)) {
      const loc = getLocation(id);
      expect(loc?.lat).toBe(lat);
      expect(loc?.lon).toBe(lon);
      expect(loc?.id).toBe(id);
      expect(loc?.verifyBeforeLaunch).toBe(true);
      expect(loc?.name.length).toBeGreaterThan(2);
    }
    expect(Object.keys(LOCATIONS)).toHaveLength(7);
  });

  it("flags the Atlantic beach presets for the stricter wind curve", () => {
    expect(LOCATION_IDS.filter((id) => LOCATIONS[id].beach).sort()).toEqual(
      ["boynton-beach", "delray-beach", "fort-lauderdale-beach"],
    );
  });

  it("rejects anything that is not an own preset id", () => {
    for (const bad of ["", "Boynton-Beach", "__proto__", "constructor", "toString", "boynton-beach ", null, undefined, 5, {}]) {
      expect(isLocationId(bad)).toBe(false);
      expect(getLocation(bad)).toBeUndefined();
    }
    expect(isLocationId("boynton-beach")).toBe(true);
  });
});
