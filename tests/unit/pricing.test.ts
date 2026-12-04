import { describe, expect, it } from "vitest";
import {
  DEPOSIT_PERCENT,
  PACKAGE_IDS,
  PRICED_PACKAGE_IDS,
  QUOTE_PACKAGE_IDS,
  balanceCents,
  depositCents,
  formatUsd,
  isPackageId,
  isPricedPackageId,
  isQuotePackageId,
  quote,
  totalCents,
  type PricedPackageId,
} from "../../src/lib/pricing";

// docs/decisions.md D-007 amendment A1 (2026-12-03), written out by hand: [total, deposit, balance] in cents.
const D007: Record<PricedPackageId, [number, number, number]> = {
  headshots: [20000, 4000, 16000],
  "headshots-rush": [25000, 5000, 20000],
  engagement: [70000, 14000, 56000],
  family: [45000, 9000, 36000],
  graduation: [55000, 11000, 44000],
  "adult-birthday": [75000, 15000, 60000],
  "baby-toddler": [35000, 7000, 28000],
  "kids-birthday": [50000, 10000, 40000],
  "real-estate": [25000, 5000, 20000],
};

describe("D-007 A1 price table (cents)", () => {
  it.each(Object.entries(D007))("%s matches total/deposit/balance exactly", (id, [t, d, b]) => {
    const q = quote(id as PricedPackageId);
    expect([q.totalCents, q.depositCents, q.balanceCents]).toEqual([t, d, b]);
    expect(q.packageId).toBe(id);
    expect(q).not.toHaveProperty("hours");
  });

  it("the deposit is exactly 20% of every total (nothing rounds)", () => {
    for (const id of PRICED_PACKAGE_IDS) {
      const q = quote(id);
      expect(q.depositCents * 5).toBe(q.totalCents);
      expect(q.depositCents + q.balanceCents).toBe(q.totalCents);
    }
  });

  it("constants and id lists match D-007 A1", () => {
    expect(DEPOSIT_PERCENT).toBe(20);
    expect([...PRICED_PACKAGE_IDS]).toEqual(Object.keys(D007));
    expect([...QUOTE_PACKAGE_IDS]).toEqual(["school-play"]);
    expect([...PACKAGE_IDS]).toEqual([...Object.keys(D007), "school-play"]);
  });

  it("every Payment Link deposit price in the Stripe checklist is the deposit of its package", () => {
    // docs/stripe-setup-checklist.md section 3: $40, $50, $140, $90, $110, $150, $70, $100, $50
    expect(PRICED_PACKAGE_IDS.map((id) => quote(id).depositCents)).toEqual([4000, 5000, 14000, 9000, 11000, 15000, 7000, 10000, 5000]);
  });
});

describe("School Plays is a quote request", () => {
  it("has no price: quote() and totalCents() throw", () => {
    expect(() => quote("school-play" as PricedPackageId)).toThrow(RangeError);
    expect(() => totalCents("school-play" as PricedPackageId)).toThrow(RangeError);
  });
  it("is a quote id and not a priced id", () => {
    expect(isQuotePackageId("school-play")).toBe(true);
    expect(isPricedPackageId("school-play")).toBe(false);
    expect(isPackageId("school-play")).toBe(true);
  });
});

describe("deposit and balance helpers", () => {
  it("round to whole cents and always add up to the total", () => {
    for (const total of [0, 1, 2, 3, 99, 101, 17501, 33333, 999_999]) {
      const d = depositCents(total);
      expect(Number.isInteger(d)).toBe(true);
      expect(d + balanceCents(total)).toBe(total);
    }
    expect(depositCents(1)).toBe(0); // 0.2 -> 0
    expect(depositCents(3)).toBe(1); // 0.6 -> 1
    expect(depositCents(2)).toBe(0); // 0.4 -> 0
    expect(depositCents(5)).toBe(1); // 1.0 -> 1
    expect(depositCents(7)).toBe(1); // 1.4 -> 1
    expect(depositCents(8)).toBe(2); // 1.6 -> 2
  });

  it("avoid the floating-point dollar trap", () => {
    // Dollar floats drift: these are the classic cases. Integer cents never do.
    expect(0.1 + 0.2).not.toBe(0.3); // 0.30000000000000004
    expect(1.1 * 3).not.toBe(3.3); // 3.3000000000000003
    expect(10 + 20).toBe(30);
    expect(depositCents(70000)).toBe(14000);
    expect(depositCents(11000)).toBe(2200); // the $110 case from 1.1 * 3 above, exact in cents
  });

  it.each([-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 53])("reject non-cent total %s", (bad) => {
    expect(() => depositCents(bad)).toThrow(RangeError);
    expect(() => balanceCents(bad)).toThrow(RangeError);
  });
});

describe("package ids", () => {
  it("rejects unknown and removed packages", () => {
    for (const bad of ["wedding", "mini", "portrait", "couples", "event", 3, "toString", undefined]) {
      expect(isPackageId(bad)).toBe(false);
      expect(isPricedPackageId(bad)).toBe(false);
    }
    expect(() => quote("wedding" as PricedPackageId)).toThrow(RangeError);
    expect(() => quote("event" as PricedPackageId)).toThrow(RangeError);
  });
});

describe("formatUsd", () => {
  it("formats whole cents as US dollars", () => {
    expect(formatUsd(4000)).toBe("$40.00");
    expect(formatUsd(14050)).toBe("$140.50");
    expect(formatUsd(160000)).toBe("$1,600.00");
    expect(formatUsd(0)).toBe("$0.00");
  });

  it("refuses fractional cents", () => {
    expect(() => formatUsd(52.5)).toThrow(RangeError);
  });
});
