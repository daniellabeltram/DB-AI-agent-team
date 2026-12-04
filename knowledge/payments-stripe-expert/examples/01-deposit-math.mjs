// Worked example 1: exact deposit and balance for every package (D-007, amended 2026-12-03), in whole cents.
// The list is the owner's own site (plan PC-1): eight fixed-price sessions plus School Plays, which is a
// quote request with no price, no deposit and no Payment Link. The deposit is 20% of the total.
// Run: node knowledge/payments-stripe-expert/examples/01-deposit-math.mjs
import assert from "node:assert/strict";

export const PACKAGES = {
  "headshots":      { label: "Professional Headshots",       totalCents: 20000, hours: 1 },
  "headshots-rush": { label: "Professional Headshots, rush", totalCents: 25000, hours: 1 },
  "engagement":     { label: "Engagement Photoshoot",        totalCents: 70000, hours: 2 },
  "graduation":     { label: "Graduation",                   totalCents: 55000, hours: 2 },
  "adult-birthday": { label: "Adult Birthday Parties",       totalCents: 75000, hours: 4 },
  "baby-toddler":   { label: "Baby / Toddler Photography",   totalCents: 35000, hours: 2 },
  "kids-birthday":  { label: "Kids Birthday Parties",        totalCents: 50000, hours: 3 },
  "real-estate":    { label: "Residential Real Estate",      totalCents: 25000, hours: 2 },
  "school-play":    { label: "School Plays",                 totalCents: null,  hours: 2 }, // quote request: no price
};
export const DEPOSIT_PERCENT = 20;
export const depositCents = (total) => Math.round((total * DEPOSIT_PERCENT) / 100);

export function quote(id) {
  const p = PACKAGES[id];
  if (!p) throw new Error(`unknown package ${id}`);
  if (p.totalCents === null) throw new Error(`${id} is a quote request: no price and no deposit`);
  const deposit = depositCents(p.totalCents);
  return { id, total: p.totalCents, deposit, balance: p.totalCents - deposit };
}

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const money = (c) => usd.format(c / 100);

// The D-007 table, reproduced as a test: id → [total, deposit, balance].
const expected = {
  "headshots":      [20000, 4000, 16000],
  "headshots-rush": [25000, 5000, 20000],
  "engagement":     [70000, 14000, 56000],
  "graduation":     [55000, 11000, 44000],
  "adult-birthday": [75000, 15000, 60000],
  "baby-toddler":   [35000, 7000, 28000],
  "kids-birthday":  [50000, 10000, 40000],
  "real-estate":    [25000, 5000, 20000],
};
for (const [id, [t, d, b]] of Object.entries(expected)) {
  const q = quote(id);
  assert.deepEqual([q.total, q.deposit, q.balance], [t, d, b], id);
  assert.equal(q.total, q.deposit + q.balance, `${id}: deposit + balance must equal the total`);
  assert.equal((q.total * DEPOSIT_PERCENT) % 100, 0, `${id}: the 20% deposit is exact, so nothing rounds`);
  console.log(`${PACKAGES[id].label.padEnd(30)} total ${money(q.total).padStart(8)} · deposit today ${money(q.deposit).padStart(8)} · balance on shoot day ${money(q.balance)}`);
}

// The table covers every priced package, and School Plays is the only one without a price.
const priced = Object.keys(PACKAGES).filter((id) => PACKAGES[id].totalCents !== null);
assert.deepEqual(priced.sort(), Object.keys(expected).sort());
assert.equal(Object.keys(PACKAGES).length - priced.length, 1);
assert.throws(() => quote("school-play"), /quote request/);
console.log(`${PACKAGES["school-play"].label.padEnd(30)} quote request: no price, no deposit, no Payment Link`);

// The removed v1 packages must not come back by accident (mini, portrait, couples, family, event + hours).
for (const old of ["mini", "portrait", "couples", "family", "event"]) assert.throws(() => quote(old), /unknown package/);

// Floating point trap the integer-cents rule avoids: dollars as floats don't add up.
assert.notEqual(0.1 + 0.2, 0.3);
console.log("\nWhy cents: 0.1 + 0.2 =", 0.1 + 0.2, "in dollars, but 10 + 20 =", 10 + 20, "in cents; depositCents(70000) =", depositCents(70000));
console.log("All D-007 amounts verified (20% deposit).");
