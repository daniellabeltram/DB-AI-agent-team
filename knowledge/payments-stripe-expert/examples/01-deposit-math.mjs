// Worked example 1: exact deposit and balance for every package (D-007), in whole cents.
// Run: node knowledge/payments-stripe-expert/examples/01-deposit-math.mjs
import assert from "node:assert/strict";

export const PACKAGES = {
  mini:     { label: "Mini",     totalCents: 17500, minutes: 30, photos: 10 },
  portrait: { label: "Portrait", totalCents: 30000, minutes: 60, photos: 25 },
  couples:  { label: "Couples",  totalCents: 32500, minutes: 60, photos: 30 },
  family:   { label: "Family",   totalCents: 37500, minutes: 60, photos: 35, maxPeople: 6 },
  event:    { label: "Event",    perHourCents: 20000, minHours: 2, maxHours: 8 }, // max = the Payment Link's adjustable-quantity max (src/lib/pricing.ts EVENT_MAX_HOURS)
};
export const DEPOSIT_PERCENT = 30;
export const depositCents = (total) => Math.round((total * DEPOSIT_PERCENT) / 100);

export function quote(id, { hours } = {}) {
  const p = PACKAGES[id];
  if (!p) throw new Error(`unknown package ${id}`);
  let total;
  if (id === "event") {
    if (!Number.isInteger(hours) || hours < p.minHours) throw new Error("Events are booked by the hour, 2-hour minimum");
    if (hours > p.maxHours) throw new Error("Events are booked by the hour, 8-hour maximum");
    total = p.perHourCents * hours;
  } else total = p.totalCents;
  const deposit = depositCents(total);
  return { id, total, deposit, balance: total - deposit };
}

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const money = (c) => usd.format(c / 100);

// The D-007 table, reproduced as a test.
const expected = {
  mini: [17500, 5250, 12250], portrait: [30000, 9000, 21000], couples: [32500, 9750, 22750], family: [37500, 11250, 26250],
};
for (const [id, [t, d, b]] of Object.entries(expected)) {
  const q = quote(id);
  assert.deepEqual([q.total, q.deposit, q.balance], [t, d, b], id);
  console.log(`${PACKAGES[id].label.padEnd(9)} total ${money(q.total).padStart(8)} · deposit today ${money(q.deposit).padStart(7)} · balance on shoot day ${money(q.balance)}`);
}
for (const h of [2, 3, 5]) {
  const q = quote("event", { hours: h });
  assert.equal(q.deposit, 6000 * h);
  assert.equal(q.total, q.deposit + q.balance);
  console.log(`Event ${h} h   total ${money(q.total).padStart(8)} · deposit today ${money(q.deposit).padStart(7)} · balance on shoot day ${money(q.balance)}`);
}
assert.throws(() => quote("event", { hours: 1 }), /2-hour minimum/);
assert.throws(() => quote("event", { hours: 2.5 }), /2-hour minimum/);
assert.throws(() => quote("event", { hours: 9 }), /8-hour maximum/);
assert.equal(quote("event", { hours: 8 }).total, 160000);
// Floating point trap the integer-cents rule avoids. (Not 325 * 0.3: that is exactly 97.5, so it proves nothing.)
assert.notEqual(0.1 + 0.2, 0.3);
console.log("\nWhy cents: 0.1 + 0.2 =", 0.1 + 0.2, "in dollars, but 10 + 20 =", 10 + 20, "in cents; depositCents(32500) =", depositCents(32500));
// The Stripe Payment Link for events uses a $60.00 unit price and adjustable quantity with min 2.
assert.equal(depositCents(PACKAGES.event.perHourCents), 6000);
console.log("All D-007 amounts verified.");
