# Date pickers: Apple HIG + the native HTML date input

Sources (read 2026-11-30): https://developer.apple.com/design/human-interface-guidelines/pickers · https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/input/date

## HIG: Pickers

- Use a picker for **medium-to-long lists**; for short lists prefer a pull-down button; for very large sets, a list or table.
- **Use predictable, logically ordered values.**
- **Avoid switching views to show a picker.** Show it in context, near the field being edited (bottom of the window or a popover).
- **Consider less granularity for minutes** (e.g. quarter hours: 0, 15, 30, 45).
- iOS date picker styles: **Compact** (a button that opens a modal calendar; **use when space is constrained**), **Inline** (a calendar in place), **Wheels**, **Automatic**. Modes: Date, Time, Date and time, Countdown timer.
- Values and order follow the device's language and location.

## HTML `<input type="date">` (MDN)

- The value is always **`yyyy-mm-dd`**; the **displayed** format follows the user's locale.
- **`min` / `max`** (yyyy-mm-dd) make out-of-range values fail constraint validation. `step` is in days (default 1). `required` blocks empty submits.
- `valueAsDate` and `valueAsNumber` (ms timestamp) exist in JS.
- The picker UI varies by browser and OS. On iPhone it uses the system's own date UI, which should give us iOS's familiar picker without custom code. **Verify on a real device**: this note is from experience, not from MDN.

## Our pattern

`<label for="date">Session date</label><input id="date" type="date" required min="<tomorrow>" max="<today + 1 year>">`, followed by the live Golden-hour card. For specific event times, use `<input type="time" step="900">` (15-minute steps, per the HIG's granularity tip). Don't build a custom calendar unless the native one fails a real test: a custom one must then be fully keyboard and screen-reader operable.
