// Worked example 2: min/max for <input type="date"> and the forecast hint, computed in Florida time.
// MDN: the value is always yyyy-mm-dd; min/max make out-of-range values fail validation.
// A client in another timezone must still see Florida's "tomorrow" (the shoot happens in Florida).
// Run: node knowledge/frontend-engineer/examples/02-date-input-bounds.mjs
import assert from "node:assert/strict";

const TZ = "America/New_York";
const floridaToday = (now) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(now); // en-CA gives yyyy-mm-dd
const addDays = (ymd, n) => new Date(Date.parse(`${ymd}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);

// Same month and day one year later; Feb 29 becomes Feb 28 in a non-leap year (src/lib/booking-schema.ts addYears).
// The booking max is "+1 calendar year", NOT +365 days: they differ across a leap day.
const addYears = (ymd, n) => {
  const [y, m, d] = ymd.split("-").map(Number);
  const rolledOver = new Date(Date.UTC(y + n, m - 1, d)).getUTCMonth() !== m - 1; // Feb 29 in a non-leap year
  return `${String(y + n).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(rolledOver ? 28 : d).padStart(2, "0")}`;
};

export function dateBounds(now = new Date()) {
  const today = floridaToday(now);
  return { min: addDays(today, 1), max: addYears(today, 1), lastForecastDay: addDays(today, 15) };
}
assert.equal(addYears("2027-03-01", 1), "2028-03-01"); // +365 days would give 2028-02-29
assert.equal(addYears("2028-02-29", 1), "2029-02-28");
export function forecastHint(dateValue, now = new Date()) {
  const { min, max, lastForecastDay } = dateBounds(now);
  if (dateValue < min || dateValue > max) return { valid: false, text: "Please choose a date from tomorrow up to one year ahead." };
  if (dateValue > lastForecastDay) return { valid: true, text: "Golden-hour times are ready. The forecast opens 16 days before your date." };
  return { valid: true, text: "Golden-hour times and forecast ready." };
}
export const dayLabel = (ymd) => new Date(`${ymd}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });

// 11:30 PM in Miami on Nov 30 is already Dec 1 in UTC. "Tomorrow" must still be Dec 1, not Dec 2.
const lateEvening = new Date("2026-12-01T04:30:00Z");
const b = dateBounds(lateEvening);
console.log("Bounds at 11:30 PM Miami time on Nov 30:", b);
assert.deepEqual(b, { min: "2026-12-01", max: "2027-11-30", lastForecastDay: "2026-12-15" });
console.log(`<input type="date" id="date" name="preferred_date" required min="${b.min}" max="${b.max}">`);

for (const d of ["2026-11-30", "2026-12-15", "2026-12-21", "2027-12-01"]) console.log(d, dayLabel(d), "→", forecastHint(d, lateEvening).text);
assert.equal(forecastHint("2026-11-30", lateEvening).valid, false);
assert.equal(forecastHint("2026-12-21", lateEvening).text.includes("opens 16 days"), true);
assert.equal(dayLabel("2026-12-21"), "Mon, Dec 21");
console.log("Date bounds verified.");
