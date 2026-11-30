import { describe, expect, it } from "vitest";
import {
  DEPOSIT_PERCENT,
  EVENT_MAX_HOURS,
  EVENT_MIN_HOURS,
  EVENT_PER_HOUR_CENTS,
  PACKAGE_IDS,
  balanceCents,
  depositCents,
  formatUsd,
  isPackageId,
  isValidEventHours,
  quote,
  totalCents,
  type PackageId,
} from "../../src/lib/pricing";

// docs/decisions.md D-007 and plan contract C-2, written out by hand: [total, deposit, balance] in cents.
const D007: Record<Exclude<PackageId, "event">, [number, number, number]> = {
  mini: [17500, 5250, 12250],
  portrait: [30000, 9000, 21000],
  couples: [32500, 9750, 22750],
  family: [37500, 11250, 26250],
};

describe("D-007 price table (cents)", () => {
  it.each(Object.entries(D007))("%s matches total/deposit/balance exactly", (id, [t, d, b]) => {
    const q = quote(id as PackageId);
    expect([q.totalCents, q.depositCents, q.balanceCents]).toEqual([t, d, b]);
    expect(q.hours).toBeNull();
    expect(q.packageId).toBe(id);
  });

  it.each([2, 3, 4, 5, 6, 7, 8])("event %i h: $200/h total, $60/h deposit, $140/h balance", (h) => {
    const q = quote("event", h);
    expect(q).toEqual({ packageId: "event", hours: h, totalCents: 20000 * h, depositCents: 6000 * h, balanceCents: 14000 * h });
  });

  it("event 2 h minimum is $400 / $120 / $280", () => {
    expect(quote("event", 2)).toMatchObject({ totalCents: 40000, depositCents: 12000, balanceCents: 28000 });
  });

  it("constants match D-007", () => {
    expect(DEPOSIT_PERCENT).toBe(30);
    expect(EVENT_PER_HOUR_CENTS).toBe(20000);
    expect(EVENT_MIN_HOURS).toBe(2);
    expect(EVENT_MAX_HOURS).toBe(8); // must equal the Event Payment Link's maximum quantity
    expect(depositCents(EVENT_PER_HOUR_CENTS)).toBe(6000); // the Event link's unit price
    expect([...PACKAGE_IDS]).toEqual(["mini", "portrait", "couples", "family", "event"]);
  });

  it("every Payment Link unit price is the deposit of its package", () => {
    // mini $52.50, portrait $90.00, couples $97.50, family $112.50, event $60.00 per hour
    expect(PACKAGE_IDS.map((id) => (id === "event" ? depositCents(EVENT_PER_HOUR_CENTS) : quote(id).depositCents))).toEqual([
      5250, 9000, 9750, 11250, 6000,
    ]);
  });
});

describe("deposit and balance helpers", () => {
  it("round to whole cents and always add up to the total", () => {
    for (const total of [0, 1, 2, 3, 99, 101, 17501, 33333, 999_999]) {
      const d = depositCents(total);
      expect(Number.isInteger(d)).toBe(true);
      expect(d + balanceCents(total)).toBe(total);
    }
    expect(depositCents(1)).toBe(0); // 0.3 -> 0
    expect(depositCents(2)).toBe(1); // 0.6 -> 1
    expect(depositCents(5)).toBe(2); // 1.5 -> 2 (half rounds up)
  });

  it("avoid the floating-point dollar trap", () => {
    // Dollar floats drift: these are the classic cases. Integer cents never do.
    expect(0.1 + 0.2).not.toBe(0.3); // 0.30000000000000004
    expect(1.1 * 3).not.toBe(3.3); // 3.3000000000000003
    expect(10 + 20).toBe(30);
    expect(depositCents(32500)).toBe(9750);
    expect(depositCents(11000)).toBe(3300); // the $110 case from 1.1 * 3 above, exact in cents
  });

  it.each([-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 53])("reject non-cent total %s", (bad) => {
    expect(() => depositCents(bad)).toThrow(RangeError);
    expect(() => balanceCents(bad)).toThrow(RangeError);
  });
});

describe("event hours and package ids", () => {
  it.each([1, 0, -2, 2.5, 9, Number.NaN, undefined])("rejects event hours %s", (h) => {
    expect(isValidEventHours(h)).toBe(false);
    expect(() => quote("event", h)).toThrow(/2 to 8 hours/);
  });

  it("rejects non-number hours", () => {
    expect(isValidEventHours("3")).toBe(false);
  });

  it("ignores hours for fixed-price sessions", () => {
    expect(quote("family", 5).totalCents).toBe(37500);
    expect(totalCents("mini")).toBe(17500);
  });

  it("rejects unknown packages", () => {
    expect(isPackageId("wedding")).toBe(false);
    expect(isPackageId(3)).toBe(false);
    expect(isPackageId("toString")).toBe(false);
    expect(() => quote("wedding" as PackageId)).toThrow(/Unknown package/);
  });
});

describe("formatUsd", () => {
  it("formats whole cents as US dollars", () => {
    expect(formatUsd(5250)).toBe("$52.50");
    expect(formatUsd(11250)).toBe("$112.50");
    expect(formatUsd(160000)).toBe("$1,600.00");
    expect(formatUsd(0)).toBe("$0.00");
  });

  it("refuses fractional cents", () => {
    expect(() => formatUsd(52.5)).toThrow(RangeError);
  });
});
