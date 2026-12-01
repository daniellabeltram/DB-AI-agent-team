# `<input type="date">` for the session date

Sources (read 2026-11-30): https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/input/date · https://developer.apple.com/design/human-interface-guidelines/pickers

- `value` is always **`yyyy-mm-dd`**. The displayed format follows the browser's locale.
- `min` and `max` (yyyy-mm-dd): values outside them **fail constraint validation**. `step` is in days (default 1). `required` blocks empty submission.
- `valueAsDate` and `valueAsNumber` (ms) are available. The picker UI differs by browser and OS. There's no implicit ARIA role.
- HIG: show the picker **in context** (no view switch); a **compact** style when space is tight; predictable, ordered values.

## Our implementation

- Compute `min` (tomorrow) and `max` (**+1 calendar year**, same month and day; Feb 29 becomes Feb 28 in a non-leap year; not "+365 days", which differs across a leap day) in **Florida time** (`America/New_York`), not the device's zone. A client traveling elsewhere still books Florida dates (`examples/02-date-input-bounds.mjs`, which also checks that 11:30 PM in Miami is still "Nov 30").
- As built: `bookingDateBounds()` and `addYears()` in `src/lib/booking-schema.ts` (`BOOKING_MAX_YEARS_AHEAD`); use the same values for the `<input>` `min`/`max` and the schema check.
- After the date changes: fetch `/api/forecast` if it's within 15 days of today, otherwise show golden-hour times plus "The forecast opens 16 days before your date."
- Format labels with `toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })`. Don't hand-write weekday names (Dec 21, 2026 is a **Monday**).
