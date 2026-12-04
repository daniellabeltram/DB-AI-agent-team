// D-007 A1 price table, applied to the three places a client sees money: pricing.ts (cents), Dawn's PACKAGES strings and the
// payment-link comments. Expected values are typed out here (tests/guards/lib.mjs), not computed from the code under test.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  PACKAGES,
  PACKAGE_CARD_IDS,
  PACKAGE_IDS as COPY_IDS,
  POLICY,
  QUESTIONNAIRE_BRANCHES,
  QUOTE_REQUEST,
  WEATHER_MOVE,
  formatCents,
  packageSummaryLine,
  weatherMoveApplies,
  type PackageSetting,
} from "../../src/content/policy";
import { PACKAGE_IDS, PRICED_PACKAGE_IDS, quote, type PricedPackageId } from "../../src/lib/pricing";
import { PAYMENT_LINKS } from "../../src/content/payment-links";
import { D007, PINNED_QUESTIONNAIRE_FIELDS } from "../guards/lib.mjs";

const FIXED = Object.keys(D007.fixed) as PricedPackageId[];

describe("D-007 A1 prices in cents", () => {
  it("the guard table and pricing.ts list the same eight ids in the same order", () => {
    expect(FIXED).toEqual([...PRICED_PACKAGE_IDS]);
  });
  it.each(FIXED)("%s", (id) => {
    const want = D007.fixed[id];
    const q = quote(id);
    expect([q.totalCents, q.depositCents, q.balanceCents]).toEqual([want.total, want.deposit, want.balance]);
    expect(q.depositCents + q.balanceCents).toBe(q.totalCents);
  });
});

describe("PACKAGES dollar strings match the pricing cents", () => {
  it.each(FIXED)("%s strings match D-007 A1", (id) => {
    const want = D007.fixed[id];
    expect(PACKAGES[id].priceLine).toBe(want.price);
    expect(PACKAGES[id].depositLine).toBe(want.depositLine);
    expect(PACKAGES[id].balanceLine).toBe(want.balanceLine);
    expect(PACKAGES[id].quoteOnly).toBe(false);
  });
  it.each(PRICED_PACKAGE_IDS.map((id) => [id]))("%s strings agree with quote() through formatCents", (id) => {
    const q = quote(id);
    expect(formatCents(q.depositCents)).toBe(PACKAGES[id].depositLine);
    expect(formatCents(q.balanceCents)).toBe(PACKAGES[id].balanceLine);
    expect(formatCents(q.totalCents).replace(".00", "")).toBe(PACKAGES[id].priceLine);
  });
  it("School Plays: no amounts, a quote request", () => {
    const p = PACKAGES["school-play"];
    expect(p.quoteOnly).toBe(true);
    expect(p.depositLine).toBe("");
    expect(p.balanceLine).toBe("");
    expect(p.priceLine).not.toMatch(/\d/);
    expect(p.cta).toBe("Request a quote");
    expect(QUOTE_REQUEST.priceLine).toBe(p.priceLine);
  });
  it("every package id has copy, and nothing else has; both id lists agree", () => {
    expect(Object.keys(PACKAGES).sort()).toEqual([...PACKAGE_IDS].sort());
    expect([...COPY_IDS]).toEqual([...PACKAGE_IDS]);
  });
  it("eight cards, no rush card, School Plays last", () => {
    expect(PACKAGE_CARD_IDS).toHaveLength(8);
    expect([...PACKAGE_CARD_IDS]).not.toContain("headshots-rush");
    expect(PACKAGE_CARD_IDS[PACKAGE_CARD_IDS.length - 1]).toBe("school-play");
  });
  it("summary line", () => {
    expect(packageSummaryLine("headshots")).toBe("1 hour · $200");
    expect(packageSummaryLine("school-play")).toBe("2 hours · Price depends on your package");
  });
  it("no photo counts in any package copy", () => {
    for (const p of Object.values(PACKAGES)) expect(JSON.stringify(p)).not.toMatch(/\bedited photos?\b|\b\d+ photos\b/i);
  });
  it("removed sessions are gone", () => {
    for (const gone of ["mini", "portrait", "couples", "family", "event"]) expect(Object.keys(PACKAGES)).not.toContain(gone);
  });
});

describe("deposit policy wording (D-007 A1)", () => {
  it("states every rule before the Pay button", () => {
    for (const phrase of ["20%", "non-refundable", "at least 48 hours", "once", "bad weather", "balance is due on the day of your shoot"]) {
      expect(POLICY.full).toContain(phrase);
    }
    expect(POLICY.depositPercent).toBe(20);
  });
  it("never claims the date is booked or confirmed", () => {
    expect(POLICY.full).not.toMatch(/\b(booked|confirmed)\b/i);
  });
  it('no client-facing copy says "30%"', () => {
    const files = ["src/content/policy.ts", "src/content/copy.ts", "src/components/ui-text.ts", "src/pages/home.ts", "src/pages/book.ts", "src/pages/deposit-received.ts", "src/pages/questionnaire.ts", "src/components/resend-banner.ts", "index.html"];
    for (const f of files) {
      const text = readFileSync(new URL(`../../${f}`, import.meta.url), "utf8")
        // the only allowed "30%" is a layout-width developer comment in copy.ts
        .split("\n")
        .filter((l) => !/^\s*\/\/ Leave room for text about 30% longer/.test(l))
        .join("\n");
      expect(text, f).not.toMatch(/\b30\s?%|30 percent|thirty percent/i);
    }
    expect(JSON.stringify(POLICY)).not.toContain("30%");
  });
});

describe("payment links", () => {
  it("there is exactly one link per priced package, all on buy.stripe.com, and none for School Plays", () => {
    expect(Object.keys(PAYMENT_LINKS).sort()).toEqual([...PRICED_PACKAGE_IDS].sort());
    for (const url of Object.values(PAYMENT_LINKS)) expect(new URL(url).origin).toBe("https://buy.stripe.com");
  });
});

describe("weatherMoveApplies (PC-5)", () => {
  it("outdoor: always yes", () => {
    for (const a of [undefined, "", "indoor", "outdoor", "both"] as const) expect(weatherMoveApplies("outdoor", a)).toBe(true);
  });
  it("indoor: never", () => {
    for (const a of [undefined, "", "indoor", "outdoor", "both"] as const) expect(weatherMoveApplies("indoor", a)).toBe(false);
  });
  it("either: only when the questionnaire says outdoor or both", () => {
    expect(weatherMoveApplies("either", "outdoor")).toBe(true);
    expect(weatherMoveApplies("either", "both")).toBe(true);
    expect(weatherMoveApplies("either", "indoor")).toBe(false);
    expect(weatherMoveApplies("either", "")).toBe(false);
    expect(weatherMoveApplies("either")).toBe(false);
  });
  it("each package setting is one of the three values, and engagement/graduation are outdoor, real-estate and school-play indoor", () => {
    const ok: PackageSetting[] = ["indoor", "outdoor", "either"];
    for (const p of Object.values(PACKAGES)) expect(ok).toContain(p.setting);
    expect(PACKAGES.engagement.setting).toBe("outdoor");
    expect(PACKAGES.graduation.setting).toBe("outdoor");
    expect(PACKAGES["real-estate"].setting).toBe("indoor");
    expect(PACKAGES["school-play"].setting).toBe("indoor");
    expect(weatherMoveApplies(PACKAGES["real-estate"].setting, "outdoor")).toBe(false);
  });
  it("thresholds are the proposed guideline", () => {
    expect(WEATHER_MOVE.thresholds).toEqual({ rainChancePercent: 60, scoreBelow: 40, stormCodes: [95, 96, 97, 99] });
  });
});

describe("QUESTIONNAIRE_BRANCHES", () => {
  const optional = new Set(PINNED_QUESTIONNAIRE_FIELDS);
  it("has all nine ids and nothing else", () => {
    expect(Object.keys(QUESTIONNAIRE_BRANCHES).sort()).toEqual([...PACKAGE_IDS].sort());
    expect(Object.keys(QUESTIONNAIRE_BRANCHES)).toHaveLength(9);
  });
  it.each(PACKAGE_IDS.map((id) => [id]))("%s shows only real questionnaire fields, with no duplicates, and labels only for shown fields", (id) => {
    const b = QUESTIONNAIRE_BRANCHES[id];
    expect(b.show.length).toBeGreaterThan(0);
    expect(new Set(b.show).size).toBe(b.show.length);
    for (const f of b.show) expect(optional.has(f), `${id}: ${f} is not a pinned questionnaire field`).toBe(true);
    for (const [f, label] of Object.entries(b.labels)) {
      expect(b.show as readonly string[], `${id}: label for hidden field ${f}`).toContain(f);
      expect(label.trim().length).toBeGreaterThan(3);
    }
  });
  it("the always-shown fields are never listed as optional questions", () => {
    for (const id of PACKAGE_IDS) for (const f of QUESTIONNAIRE_BRANCHES[id].show) expect(["notes", "booking_ref", "package", "preferred_date", "location", "consent"]).not.toContain(f);
  });
  it("both headshots ids ask the same questions", () => {
    expect(QUESTIONNAIRE_BRANCHES.headshots.show).toEqual(QUESTIONNAIRE_BRANCHES["headshots-rush"].show);
  });
  it("School Plays asks for the access and timeline details, not wardrobe", () => {
    expect(QUESTIONNAIRE_BRANCHES["school-play"].show).toEqual(expect.arrayContaining(["event_timeline", "comfort_needs"]));
    expect(QUESTIONNAIRE_BRANCHES["school-play"].show).not.toContain("wardrobe");
  });
  it("kids and baby sessions ask for comfort needs", () => {
    for (const id of ["baby-toddler", "kids-birthday"] as const) expect(QUESTIONNAIRE_BRANCHES[id].show).toContain("comfort_needs");
  });
});
