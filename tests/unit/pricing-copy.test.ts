// D-007 price table, applied to the three places a client sees money: pricing.ts (cents), Dawn's PACKAGES strings and the
// payment-link comments. Expected values are typed out here, not computed from the code under test.
import { describe, expect, it } from "vitest";
import { PACKAGES, POLICY, eventHoursLine, formatCents } from "../../src/content/policy";
import { PACKAGE_IDS, quote } from "../../src/lib/pricing";
import { PAYMENT_LINKS } from "../../src/content/payment-links";
import { D007 } from "../guards/lib.mjs";

const FIXED = ["mini", "portrait", "couples", "family"] as const;

describe("D-007 prices in cents", () => {
  it.each(FIXED)("%s", (id) => {
    const want = D007.fixed[id];
    const q = quote(id);
    expect([q.totalCents, q.depositCents, q.balanceCents]).toEqual([want.total, want.deposit, want.balance]);
    expect(q.depositCents + q.balanceCents).toBe(q.totalCents);
  });
  it.each([2, 3, 4, 8])("event, %i hours: $60 deposit and $140 balance per hour", (h) => {
    const q = quote("event", h);
    expect(q.totalCents).toBe(20000 * h);
    expect(q.depositCents).toBe(6000 * h);
    expect(q.balanceCents).toBe(14000 * h);
  });
  it("event rejects 0, 1, fractions and non-numbers", () => {
    for (const h of [0, 1, 2.5, Number.NaN, -2]) expect(() => quote("event", h)).toThrow();
    expect(() => quote("event")).toThrow();
  });
});

describe("client-facing money strings", () => {
  it.each(FIXED)("%s strings match D-007", (id) => {
    const want = D007.fixed[id];
    expect(PACKAGES[id].priceLine).toBe(want.price);
    expect(PACKAGES[id].depositLine).toBe(want.depositLine);
    expect(PACKAGES[id].balanceLine).toBe(want.balanceLine);
  });
  it.each(FIXED)("%s strings agree with the cents math through formatCents", (id) => {
    const q = quote(id);
    expect(formatCents(q.depositCents)).toBe(PACKAGES[id].depositLine);
    expect(formatCents(q.balanceCents)).toBe(PACKAGES[id].balanceLine);
    expect(formatCents(q.totalCents).replace(".00", "")).toBe(PACKAGES[id].priceLine);
  });
  it("event strings are per hour and agree with one hour of cents", () => {
    expect(PACKAGES.event.priceLine).toBe("$200 per hour");
    expect(PACKAGES.event.depositLine).toBe(`${formatCents(6000)} per hour`);
    expect(PACKAGES.event.balanceLine).toBe(`${formatCents(14000)} per hour`);
  });
  it("every package id has copy, and nothing else has", () => {
    expect(Object.keys(PACKAGES).sort()).toEqual([...PACKAGE_IDS].sort());
  });
  it('the Event instruction reads "Choose N hours on the next screen" and never goes below 2', () => {
    expect(eventHoursLine(3)).toBe("Choose 3 hours on the next screen.");
    expect(eventHoursLine(1)).toBe("Choose 2 hours on the next screen.");
  });
});

describe("deposit policy wording (D-007)", () => {
  it("states every rule before the Pay button", () => {
    for (const phrase of ["30%", "non-refundable", "at least 48 hours", "once", "bad weather", "balance is due on the day of your shoot"]) {
      expect(POLICY.full).toContain(phrase);
    }
  });
  it("never claims the date is booked or confirmed", () => {
    expect(POLICY.full).not.toMatch(/\b(booked|confirmed)\b/i);
  });
});

describe("payment links", () => {
  it("there is exactly one link per package, all on buy.stripe.com", () => {
    expect(Object.keys(PAYMENT_LINKS).sort()).toEqual([...PACKAGE_IDS].sort());
    for (const url of Object.values(PAYMENT_LINKS)) expect(new URL(url).origin).toBe("https://buy.stripe.com");
  });
});
