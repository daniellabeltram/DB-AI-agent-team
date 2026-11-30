// Worked example 3: render the price summary from cents, for display AND for screen readers.
// Intl.NumberFormat for currency; one live-region sentence; the Pay button always shows the amount.
// Run: node knowledge/frontend-engineer/examples/03-price-summary-render.mjs
import assert from "node:assert/strict";

const PACKAGES = { mini: ["Mini", 17500, "30 min · 10 photos"], portrait: ["Portrait", 30000, "1 hr · 25 photos"],
  couples: ["Couples", 32500, "1 hr · 30 photos"], family: ["Family", 37500, "1 hr · up to 6 people · 35 photos"] };
const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const money = (c) => usd.format(c / 100);

export function summary(pkg, { hours } = {}) {
  let label, total, detail;
  if (pkg === "event") {
    if (!Number.isInteger(hours) || hours < 2) throw new Error("Event: 2-hour minimum");
    label = "Event"; total = 20000 * hours; detail = `${hours} hr · $200/hr`;
  } else [label, total, detail] = PACKAGES[pkg];
  const deposit = Math.round((total * 30) / 100), balance = total - deposit;
  return {
    lines: [["Session total", `${label} · ${detail}`, money(total)], ["Deposit today (30%, non-refundable)", "", money(deposit)], ["Balance on shoot day", "", money(balance)]],
    button: `Pay ${money(deposit)} deposit with Stripe`,
    live: `${label}: deposit today ${money(deposit)}, balance ${money(balance)} on the shoot day, total ${money(total)}.`,
  };
}

for (const p of ["mini", "portrait", "couples", "family"]) {
  const s = summary(p);
  console.log(s.button.padEnd(36), "|", s.live);
}
const ev = summary("event", { hours: 3 });
console.log(ev.button.padEnd(36), "|", ev.live);
assert.equal(summary("couples").button, "Pay $97.50 deposit with Stripe");
assert.equal(summary("mini").lines[2][2], "$122.50");
assert.equal(ev.lines[1][2], "$180.00");
assert.throws(() => summary("event", { hours: 1 }), /2-hour minimum/);
// Render (DOM-free here): rows → <div class="row"><span>label</span><span>amount</span></div>, live → role="status"
const html = summary("family").lines.map(([l, d, a]) => `<div class="row"><span>${l}${d ? ` <small>${d}</small>` : ""}</span><span>${a}</span></div>`).join("");
assert.ok(html.includes("<span>$112.50</span>"));
console.log("Summary rendering verified.");
