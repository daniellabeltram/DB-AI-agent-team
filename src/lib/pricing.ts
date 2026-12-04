// Prices, deposit and balance in whole cents (D-007 as amended by A1, 2026-12-03; contract C-2).
// Owner: payments-stripe-expert (Penny).
// Pure TypeScript, no imports and no DOM or Node APIs, so it compiles in both tsconfigs.
//
// Source of truth: docs/decisions.md D-007 amendment A1. tests/unit/pricing.test.ts reproduces that table exactly.
// Never compute money in floating-point dollars. Display strings come from formatUsd() or
// src/content/policy.ts; logic only ever uses the integer cents below.
//
// Every package has one fixed price. There are no hours or quantities: each priced package has its own
// Stripe Payment Link with quantity fixed at 1 (src/content/payment-links.ts). Rush headshots are their own
// package (`headshots-rush`) with their own link, so no link ever needs a quantity or a price choice.
// School Plays has no fixed price: it is a quote request with no online deposit and no Payment Link.

/** Packages with a fixed price, an online 20% deposit and their own Payment Link. Display order. */
export const PRICED_PACKAGE_IDS = [
  "headshots",
  "headshots-rush",
  "engagement",
  "family",
  "graduation",
  "adult-birthday",
  "baby-toddler",
  "kids-birthday",
  "real-estate",
] as const;
export type PricedPackageId = (typeof PRICED_PACKAGE_IDS)[number];

/** Packages that are a quote request: no price, no deposit, no Payment Link, never sent to Stripe. */
export const QUOTE_PACKAGE_IDS = ["school-play"] as const;
export type QuotePackageId = (typeof QUOTE_PACKAGE_IDS)[number];

/** Every package id (the wire value of `package` and of `/book?package=`), in display order. */
export const PACKAGE_IDS = [...PRICED_PACKAGE_IDS, ...QUOTE_PACKAGE_IDS] as const;
export type PackageId = (typeof PACKAGE_IDS)[number];

/** Deposit taken at booking, as a whole-number percent of the session total. */
export const DEPOSIT_PERCENT = 20;

/** Session totals in cents. One entry per priced package; School Plays has none by type. */
export const FIXED_TOTAL_CENTS = {
  headshots: 20000,
  "headshots-rush": 25000,
  engagement: 70000,
  family: 45000, // owner request 2026-12-04: Family Photos, 2 hours
  graduation: 55000,
  "adult-birthday": 75000,
  "baby-toddler": 35000,
  "kids-birthday": 50000,
  "real-estate": 25000,
} as const satisfies Record<PricedPackageId, number>;

export interface Quote {
  readonly packageId: PricedPackageId;
  readonly totalCents: number;
  /** Paid today through the package's Stripe Payment Link. */
  readonly depositCents: number;
  /** Due on the shoot day. */
  readonly balanceCents: number;
}

export function isPackageId(value: unknown): value is PackageId {
  return typeof value === "string" && (PACKAGE_IDS as readonly string[]).includes(value);
}

/** True for a package with a fixed price, an online deposit and a Payment Link. */
export function isPricedPackageId(value: unknown): value is PricedPackageId {
  return typeof value === "string" && (PRICED_PACKAGE_IDS as readonly string[]).includes(value);
}

/** True for a quote-request package (School Plays): no amounts, no terms checkbox, no Stripe. */
export function isQuotePackageId(value: unknown): value is QuotePackageId {
  return typeof value === "string" && (QUOTE_PACKAGE_IDS as readonly string[]).includes(value);
}

function assertWholeCents(totalCents: number): void {
  if (!Number.isSafeInteger(totalCents) || totalCents < 0) {
    throw new RangeError("Amounts must be a whole, non-negative number of cents");
  }
}

/** 20% of the total, rounded to the nearest whole cent: round(total × 20 / 100). */
export function depositCents(totalCents: number): number {
  assertWholeCents(totalCents);
  return Math.round((totalCents * DEPOSIT_PERCENT) / 100);
}

/** What is left to pay on the shoot day. deposit + balance always equals the total. */
export function balanceCents(totalCents: number): number {
  return totalCents - depositCents(totalCents);
}

/** Session total in cents. Throws for School Plays (a quote request) or any unknown id. */
export function totalCents(packageId: PricedPackageId): number {
  if (!isPricedPackageId(packageId)) throw new RangeError("No fixed price for this package");
  return FIXED_TOTAL_CENTS[packageId];
}

/** Total, deposit and balance for one booking. Throws for School Plays or any unknown id. */
export function quote(packageId: PricedPackageId): Quote {
  const total = totalCents(packageId);
  const deposit = depositCents(total);
  return {
    packageId,
    totalCents: total,
    depositCents: deposit,
    balanceCents: total - deposit,
  };
}

const USD = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

/** Whole cents to "$1,234.50" for display. The division happens only here, never in logic. */
export function formatUsd(cents: number): string {
  if (!Number.isSafeInteger(cents)) throw new RangeError("Amounts must be whole cents");
  return USD.format(cents / 100);
}
