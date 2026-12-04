// Worked example 3: can this deposit be moved? (D-007)
// - one client move with >= 48 h notice before the session start (America/New_York)
// - bad weather cancelling an OUTDOOR shoot: free move, doesn't use the one move, no notice needed
// - otherwise the deposit is forfeited (non-refundable)
// Run: node knowledge/payments-stripe-expert/examples/03-reschedule-eligibility.mjs
import assert from "node:assert/strict";

// Session start "2026-12-21T16:45" is local Florida time. Convert with the zone's offset for that date.
// (Simple approach: correct except within a few hours of a DST switch; use a tz library such as Temporal in the app.)
function floridaToUtc(local) {
  const guess = new Date(`${local}:00Z`);
  const tz = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", timeZoneName: "shortOffset" })
    .formatToParts(guess).find((p) => p.type === "timeZoneName").value; // e.g. "GMT-5"
  const offsetH = Number(tz.replace("GMT", "") || 0);
  return new Date(guess.getTime() - offsetH * 3600e3);
}

// Setting per package (plan PC-5, a proposal that Dawn confirms). The free weather move applies only to an
// OUTDOOR shoot. For "either" packages the questionnaire's indoor_outdoor answer is the evidence.
const SETTING = {
  "headshots": "either", "headshots-rush": "either", "engagement": "outdoor", "graduation": "outdoor",
  "adult-birthday": "either", "baby-toddler": "either", "kids-birthday": "either", "real-estate": "indoor", "school-play": "indoor",
};
export function isOutdoor(pkg, questionnaireAnswer) {
  const s = SETTING[pkg];
  if (!s) throw new Error(`unknown package ${pkg}`);
  return s === "outdoor" || (s === "either" && questionnaireAnswer === "outdoor");
}

export function canMove({ sessionStartLocal, requestedAt, movesUsed, weatherCancelled, outdoor }) {
  if (weatherCancelled && outdoor) return { ok: true, uses: 0, why: "Bad weather cancelled an outdoor shoot: free move" };
  const hours = (floridaToUtc(sessionStartLocal) - requestedAt) / 3600e3;
  if (movesUsed >= 1) return { ok: false, why: "The one move has already been used: deposit is forfeited" };
  if (hours < 48) return { ok: false, why: `Only ${hours.toFixed(1)} h notice (48 h needed): deposit is forfeited` };
  return { ok: true, uses: 1, why: `${hours.toFixed(1)} h notice: first move allowed` };
}

const start = "2026-12-21T16:45"; // EST (UTC-5) → 21:45Z
const cases = [
  ["3 days ahead, first move", { requestedAt: new Date("2026-12-18T21:45:00Z"), movesUsed: 0 }, true],
  ["exactly 48 h ahead", { requestedAt: new Date("2026-12-19T21:45:00Z"), movesUsed: 0 }, true],
  ["47 h ahead", { requestedAt: new Date("2026-12-19T22:45:00Z"), movesUsed: 0 }, false],
  ["second move", { requestedAt: new Date("2026-12-10T12:00:00Z"), movesUsed: 1 }, false],
  ["storm day-of, engagement", { requestedAt: new Date("2026-12-21T18:00:00Z"), movesUsed: 1, weatherCancelled: true, outdoor: isOutdoor("engagement") }, true],
  ["storm, kids party outdoors", { requestedAt: new Date("2026-12-21T18:00:00Z"), movesUsed: 1, weatherCancelled: true, outdoor: isOutdoor("kids-birthday", "outdoor") }, true],
  ["storm, kids party indoors", { requestedAt: new Date("2026-12-21T18:00:00Z"), movesUsed: 0, weatherCancelled: true, outdoor: isOutdoor("kids-birthday", "indoor") }, false],
  ["storm, real estate (indoor)", { requestedAt: new Date("2026-12-21T18:00:00Z"), movesUsed: 0, weatherCancelled: true, outdoor: isOutdoor("real-estate") }, false],
];
for (const [name, c, expect] of cases) {
  const r = canMove({ sessionStartLocal: start, ...c });
  console.log(`${r.ok ? "MOVE" : "NO  "} · ${name.padEnd(26)} · ${r.why}`);
  assert.equal(r.ok, expect, name);
}
// DST check: a June session is EDT (UTC-4).
assert.equal(floridaToUtc("2026-06-21T19:30").toISOString(), "2026-06-21T23:30:00.000Z");
assert.equal(floridaToUtc(start).toISOString(), "2026-12-21T21:45:00.000Z");
console.log("Reschedule rules verified (including EST/EDT).");
