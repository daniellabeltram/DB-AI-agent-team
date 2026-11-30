// Prices, deposit and balance in whole cents (D-007, contract C-2). Owner: payments-stripe-expert (Penny).
// Pure TypeScript, no imports and no DOM or Node APIs, so it compiles in both tsconfigs.
//
// Source of truth: docs/decisions.md D-007. tests/unit/pricing.test.ts reproduces that table exactly.
// Never compute money in floating-point dollars. Display strings come from formatUsd() or
// src/content/policy.ts; logic only ever uses the integer cents below.

export const PACKAGE_IDS = ["mini", "portrait", "couples", "family", "event"] as const;
export type PackageId = (typeof PACKAGE_IDS)[number];

/** Deposit taken at booking, as a whole-number percent of the session total. */
export const DEPOSIT_PERCENT = 30;

/** Event pricing: $200 per hour, 2-hour minimum. */
export const EVENT_PER_HOUR_CENTS = 20000;
export const EVENT_MIN_HOURS = 2;
/**
 * Highest hour count the Event Payment Link accepts (its adjustable-quantity maximum in the
 * Stripe Dashboard, see docs/stripe-setup-checklist.md). Keep both in step, or a client could
 * request more hours than Stripe lets them pay for.
 */
export const EVENT_MAX_HOURS = 8;

/** Fixed-price sessions, total in cents. */
export const FIXED_TOTAL_CENTS = {
  mini: 17500,
  portrait: 30000,
  couples: 32500,
  family: 37500,
} as const satisfies Record<Exclude<PackageId, "event">, number>;

export interface Quote {
  readonly packageId: PackageId;
  /** Event hours; null for fixed-price sessions. */
  readonly hours: number | null;
  readonly totalCents: number;
  /** Paid today through the package's Stripe Payment Link. */
  readonly depositCents: number;
  /** Due on the shoot day. */
  readonly balanceCents: number;
}

export function isPackageId(value: unknown): value is PackageId {
  return typeof value === "string" && (PACKAGE_IDS as readonly string[]).includes(value);
}

function assertWholeCents(totalCents: number): void {
  if (!Number.isSafeInteger(totalCents) || totalCents < 0) {
    throw new RangeError("Amounts must be a whole, non-negative number of cents");
  }
}

/** 30% of the total, rounded to the nearest whole cent: round(total × 30 / 100). */
export function depositCents(totalCents: number): number {
  assertWholeCents(totalCents);
  return Math.round((totalCents * DEPOSIT_PERCENT) / 100);
}

/** What is left to pay on the shoot day. deposit + balance always equals the total. */
export function balanceCents(totalCents: number): number {
  return totalCents - depositCents(totalCents);
}

export function isValidEventHours(hours: unknown): hours is number {
  return (
    typeof hours === "number" &&
    Number.isInteger(hours) &&
    hours >= EVENT_MIN_HOURS &&
    hours <= EVENT_MAX_HOURS
  );
}

/** Session total in cents. `hours` is required for Event and ignored otherwise. */
export function totalCents(packageId: PackageId, hours?: number): number {
  if (packageId === "event") {
    if (!isValidEventHours(hours)) {
      throw new RangeError(
        `Events are booked by the whole hour, ${EVENT_MIN_HOURS} to ${EVENT_MAX_HOURS} hours`,
      );
    }
    return EVENT_PER_HOUR_CENTS * hours;
  }
  if (!isPackageId(packageId)) throw new RangeError("Unknown package");
  return FIXED_TOTAL_CENTS[packageId];
}

/** Total, deposit and balance for one booking. Throws on an unknown package or bad Event hours. */
export function quote(packageId: PackageId, hours?: number): Quote {
  const total = totalCents(packageId, hours);
  const deposit = depositCents(total);
  return {
    packageId,
    hours: packageId === "event" ? (hours as number) : null,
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
